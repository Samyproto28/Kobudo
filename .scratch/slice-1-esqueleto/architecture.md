# Architecture — Slice 1: Esqueleto vertical

Spec: `.scratch/slice-1-esqueleto/spec.md`
Estado: Forma B aprobada por el dueño del sprint (22-dic-2026); lista para `/to-tickets`
Fuentes: `GLOSSARY.md`, `docs/adr/0001`, `0002`, `0003`, `0005`, `0007`, `0012`.

## 1. Las dos formas

### Forma A — Pipeline de jobs por etapas (`fetch_pr → analyze_diff → publish_result`), descartada

Un webhook encola `fetch_pr`; el worker obtiene el PR y encola `analyze_diff`; al terminar encola `publish_result`; cada etapa tiene su estado y sus reintentos. El resultado de cada etapa se guarda en un snapshot de revisión (`ReviewPipelineState` / `ReviewRunFinding`) para alimentar la siguiente.

```ts
type JobKind = "fetch_pr" | "analyze_diff" | "publish_result";

interface ReviewPipelineState {
  readonly runId: string;
  readonly ref: RepoPullRequestRef;
  readonly headSha: string;
  readonly stage: JobKind;
  readonly lastPublishedCommentId: string | null;
}
```

Ventajas: reintentos granulares por etapa y un lugar natural para una generación IA larga en Slice 4. Desventajas para Slice 1:

- Necesita tres tipos de job y más estados/owners para un cálculo determinista que corre en un solo paso local.
- Para pasar el diff de `fetch_pr` a `analyze_diff` hay que persistirlo (contradice ADR-0007) o volver a pedirlo a GitHub (duplica lecturas y tokens on-demand).
- El snapshot de hallazgos por etapa duplica estado que ya vive en `Finding`; aparecen dos formas de publicar y más carreras para head SHA viejo.
- Multiplica caminos de falla y la matriz del seam 2 sin beneficio para la revisión determinista sin LLM.

Se descarta para Slice 1; el encadenado de jobs queda disponible si una slice posterior con LLM/Fix PR lo necesita.

### Forma B — Caso de uso `ReviewPullRequest` en una pasada acotada, elegida

Un único job `review_pull_request` por repositorio + PR + head SHA. El worker hace una pasada acotada: lee el PR/diff, ejecuta `packages/rules`, reconcilia Hallazgos con identidad estable y publica/actualiza el Comentario único y el Check de Kobudo. Las decisiones de dominio son funciones puras; la persistencia, GitHub y analítica son puertos chicos.

Por qué se elige:

- **Un owner por estado:** `Job` es dueño de la cola/lease; `ReviewRun` del resultado y Check de un head SHA; `PullRequestState` del Comentario único por PR; `Finding` de la vida de cada Hallazgo.
- **Una sola manera por tarea:** una función pura de reglas, una de reconciliación, una de formatter de comentario, una de formatter de Check, un adaptador de GitHub y un store Drizzle.
- **Callers con contexto mínimo:** el webhook solo ve firma + `JobQueue`; el worker ve puertos; `apps/web` no conoce reglas, Drizzle ni GitHub API.
- **Sin diff persistido ni estado intermedio:** el diff vive solo en memoria durante la pasada; los reintentos son idempotentes porque los IDs de Hallazgo son estables y las escrituras externas usan marcador/`external_id`.
- **Encaja con los dos seams confirmados:** `packages/rules` se prueba solo; el flujo completo se prueba con webhook firmado + una pasada del worker con dobles.

## 2. Módulos y límites

Monorepo pnpm con TypeScript estricto. Solo se agrega el paquete `packages/rules`; no se crea un tercer paquete de servidor.

```text
packages/rules/                    # puro e isomorfo, sin Node, red, env, reloj ni aleatoriedad
  types/                           # Severity, RuleId, DiffInput, RuleFinding, PatternDescriptor
  rules/                           # 3 reglas deterministas y su metadata de presentación
  analyzeDiff                      # única entrada pública de análisis

apps/worker/                       # servidor: dominio + aplicación + infraestructura + proceso worker
  domain/
    review-types                   # PullRequestRef, ReviewRun, Finding, estados
    finding-identity               # HMAC-SHA256, ID estable de Hallazgo, checkExternalId
    diff-normalizer                # patch de GitHub -> DiffInput (solo en memoria)
    reconcile-findings             # plan puro create/keep/resolve/ignore
    review-formatters              # renderReviewComment + renderReviewCheck
    analytics-types                # catálogo tipado de eventos de embudo
  application/
    handle-github-webhook          # valida firma/payload y encola; nunca procesa
    process-review-job             # caso de uso ReviewPullRequest de una pasada
    worker-loop                    # polling / claim / lease / backoff
  ports/
    job-queue                      # enqueue/claim/complete/retry/fail
    review-store                   # estado de PR, ReviewRun, Hallazgos
    github-gateway                 # PR/diff, upsert de comentario y Check
    analytics-port                 # capture tipado; no-op en Slice 1
    clock                          # tiempo inyectable
    fingerprint-service            # HMAC de patrón + ID estable
    safe-logger                    # solo campos allowlist, nunca code/diff/tokens
  infrastructure/
    db/                            # esquema Drizzle + implementación ReviewStore/JobQueue
    github/                        # GitHub App auth on-demand, REST/API de comentarios y Checks
    analytics/                     # NoopAnalytics
    config/                        # lectura y validación de env (secretos server-only)
  entrypoints/
    worker-main                    # proceso persistente Railway
    ingress                        # export acotado para que apps/web monte el handler

apps/web/                          # Next.js App Router en Railway (servicio web)
  app router + route handler HTTP de webhook
  importa solo el ingress de apps/worker; no importa reglas, Drizzle ni GitHub
```

Dirección de dependencias: `packages/rules` ← `apps/worker` ← `apps/web`. `apps/worker` es el paquete de servidor compartido y el ejecutable del worker; `apps/web` es un adaptador HTTP delgado. No se agrega `packages/server` ni otra librería compartida para respetar ADR-0001.

## 3. Tipos y firmas

### 3.1 Contrato puro de `packages/rules`

```ts
export type Severity = "high" | "medium" | "low";

export type RuleId =
  | "js-dynamic-code-execution"
  | "js-command-injection"
  | "js-unsafe-html-sink";

export interface AddedLine {
  readonly line: number;       // 1-based en el archivo nuevo
  readonly text: string;       // solo en memoria
}

export interface DiffFileInput {
  readonly path: string;
  readonly addedLines: readonly AddedLine[];
}

export interface DiffInput {
  readonly files: readonly DiffFileInput[];
}

export interface RuleMatch {
  readonly ruleId: RuleId;
  readonly severity: Severity;
  readonly title: string;
  readonly file: string;
  readonly line: number;
  readonly explanation: string;
  readonly impact: string;
  readonly normalizedPattern: string; // token canónico, sin fuente cruda
}

export interface PatternDescriptor {
  readonly ruleId: RuleId;
  readonly normalized: string;
  readonly occurrence: number; // ordinal entre coincidencias idénticas del mismo archivo
}

export interface RuleFinding extends Omit<RuleMatch, "normalizedPattern"> {
  readonly pattern: PatternDescriptor;
}

export interface Rule {
  readonly id: RuleId;
  readonly severity: Severity;
  evaluate(input: DiffInput): readonly RuleMatch[];
}

export const RULES: readonly Rule[];
export function analyzeDiff(input: DiffInput): readonly RuleFinding[];
```

`analyzeDiff` es la única entrada pública: filtra por extensión TS/JS, ejecuta `RULES`, deduplica por `(ruleId, file, normalizedPattern, line)`, ordena por archivo/línea/regla y asigna `occurrence` estable. No calcula HMAC: el descriptor en claro queda en memoria y el servidor lo convierte en huella.

### 3.2 Tipos de dominio de servidor

```ts
export type InstallationId = number;
export type RepositoryId = number;
export type PullRequestNumber = number;
export type HeadSha = string;
export type CommentId = string;
export type CheckRunId = string;
export type FindingId = string;
export type FingerprintHex = string;
export type ReviewRunId = string;
export type JobId = string;

export interface RepoPullRequestRef {
  readonly installationId: InstallationId;
  readonly repositoryId: RepositoryId;
  readonly repoFullName: string;
  readonly prNumber: PullRequestNumber;
}

export interface PullRequestSnapshot {
  readonly ref: RepoPullRequestRef;
  readonly headSha: HeadSha;
  readonly htmlUrl: string;
  readonly files: readonly { readonly path: string; readonly patch: string | null }[];
}

export type FindingStatus = "open" | "resolved";
export type ReviewRunStatus = "in_progress" | "completed" | "inconclusive";
export type ReviewOutcome = "no_findings" | "findings";

export interface PullRequestState {
  readonly ref: RepoPullRequestRef;
  readonly commentId: CommentId | null;
  readonly commentUrl: string | null;
  readonly latestReviewedHeadSha: HeadSha | null;
  readonly updatedAt: Date;
}

export interface ReviewRun {
  readonly id: ReviewRunId;
  readonly ref: RepoPullRequestRef;
  readonly headSha: HeadSha;
  readonly status: ReviewRunStatus;
  readonly outcome: ReviewOutcome | null;
  readonly checkRunId: CheckRunId | null;
  readonly checkExternalId: string;
  readonly failureReason: string | null;
  readonly startedAt: Date;
  readonly finishedAt: Date | null;
}

export interface FindingIdentity {
  readonly repositoryId: RepositoryId;
  readonly prNumber: PullRequestNumber;
  readonly ruleId: RuleId;
  readonly file: string;
  readonly fingerprintHex: FingerprintHex;
  readonly occurrence: number;
}

export interface FindingRecord {
  readonly id: FindingId;
  readonly ref: RepoPullRequestRef;
  readonly ruleId: RuleId;
  readonly file: string;
  readonly line: number;
  readonly severity: Severity;
  readonly fingerprintHex: FingerprintHex;
  readonly occurrence: number;
  readonly status: FindingStatus;
  readonly firstSeenHeadSha: HeadSha;
  readonly lastSeenHeadSha: HeadSha;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly resolvedAt: Date | null;
}

export interface ObservedFinding {
  readonly id: FindingId;
  readonly identity: FindingIdentity;
  readonly ruleId: RuleId;
  readonly severity: Severity;
  readonly title: string;
  readonly file: string;
  readonly line: number;
  readonly explanation: string;
  readonly impact: string;
}
```

### 3.3 Identidad estable, HMAC y reconciliación

```ts
export interface FingerprintService {
  // HMAC-SHA256(FINDING_HMAC_SECRET, descriptor.normalized) en hex
  fingerprint(descriptor: Pick<PatternDescriptor, "normalized">): FingerprintHex;
  // derivado opaco y determinista de la identidad completa; no incluye línea ni head SHA
  findingId(identity: FindingIdentity): FindingId;
  checkExternalId(ref: RepoPullRequestRef, headSha: HeadSha): string;
}

export interface ReconcilePlan {
  readonly create: readonly ObservedFinding[];
  readonly keep: readonly { readonly id: FindingId; readonly line: number; readonly severity: Severity }[];
  readonly resolve: readonly FindingId[];
  readonly ignoreResolved: readonly FindingId[];
  readonly activeForComment: readonly ObservedFinding[];
}

export function reconcileFindings(input: {
  readonly existing: readonly FindingRecord[];
  readonly observed: readonly ObservedFinding[];
  readonly headSha: HeadSha;
}): ReconcilePlan;
```

Reglas de `reconcileFindings`:

- `observed` llega deduplicado por `FindingId` y ordenado.
- `Finding` existente `open` presente en `observed` → `keep`; actualiza línea, severidad, `lastSeenHeadSha`.
- `Finding` existente `open` ausente en `observed` → `resolve`.
- `Finding` existente `resolved` presente o ausente → `ignoreResolved`; nunca vuelve a `open` ni se lista en el comentario.
- `Finding` no existente → `create`.
- `activeForComment` contiene solo los `observed` cuyo ID no está resuelto.

El `normalizedPattern` que produce una regla es un token canónico del patrón (por ejemplo, tipo de sink y argumento dinámico), nunca un fragmento de código crudo. `findingId` se deriva de `repositoryId + prNumber + ruleId + file + fingerprintHex + occurrence`; la huella HMAC sí usa el secreto del servidor, el ID no necesita exponer código.

### 3.4 Formatters y estados del Check

```ts
export type KobudoCheckState =
  | { readonly kind: "in_progress" }
  | { readonly kind: "no_findings"; readonly filesReviewed: number }
  | { readonly kind: "findings"; readonly total: number; readonly bySeverity: Readonly<Record<Severity, number>>; readonly filesReviewed: number }
  | { readonly kind: "inconclusive"; readonly reason: string };

export interface CheckPresentation {
  readonly status: "in_progress" | "completed";
  readonly conclusion?: "success" | "neutral";
  readonly title: string;
  readonly summary: string;
  readonly detailsUrl: string;
}

export interface CommentPresentation {
  readonly marker: string; // comentario HTML oculto, estable por PR
  readonly body: string;
}

export function renderReviewComment(input: {
  readonly headSha: HeadSha;
  readonly filesReviewed: number;
  readonly activeFindings: readonly ObservedFinding[];
}): CommentPresentation;

export function renderReviewCheck(input: {
  readonly state: KobudoCheckState;
  readonly detailsUrl: string;
}): CheckPresentation;
```

`renderReviewComment` agrupa por severidad con ícono y texto, incluye explicación, impacto y ubicación, y nunca copia código, diff ni valores secretos. Con cero Hallazgos activos devuelve el comentario breve de “sin hallazgos”. El marcador oculto es el único texto no visible y sirve para recuperar el Comentario único si el proceso cae después de crearlo y antes de guardar su ID.

`renderReviewCheck`: `in_progress` → estado en curso; `no_findings` → `success`; `findings` → `neutral` con resumen y conteo por severidad; `inconclusive` → `neutral` con título “Inconcluso” y motivo visible. No publica JSON ni acciones para agentes. El `detailsUrl` es el del Comentario único cuando existe; si no, el `htmlUrl` del PR construido por el adaptador.

### 3.5 Puertos

```ts
export type JobAction = "opened" | "synchronize" | "reopened";
export type ReviewJobKind = "review_pull_request";

export interface ReviewJob {
  readonly id: JobId;
  readonly kind: ReviewJobKind;
  readonly ref: RepoPullRequestRef;
  readonly headSha: HeadSha;
  readonly action: JobAction;
  readonly attempts: number;
  readonly maxAttempts: number;
}

export interface JobQueue {
  enqueueReview(input: {
    readonly ref: RepoPullRequestRef;
    readonly headSha: HeadSha;
    readonly action: JobAction;
    readonly now: Date;
  }): Promise<{ readonly job: ReviewJob; readonly created: boolean }>;

  claimNext(input: { readonly owner: string; readonly now: Date; readonly leaseMs: number }): Promise<ReviewJob | null>;
  complete(jobId: JobId, now: Date): Promise<void>;
  scheduleRetry(input: { readonly jobId: JobId; readonly availableAt: Date; readonly errorCode: string }): Promise<void>;
  markFailed(input: { readonly jobId: JobId; readonly now: Date; readonly errorCode: string }): Promise<void>;
}

export interface GitHubGateway {
  fetchPullRequest(input: { readonly ref: RepoPullRequestRef }): Promise<PullRequestSnapshot>;

  upsertReviewComment(input: {
    readonly ref: RepoPullRequestRef;
    readonly existingCommentId: CommentId | null;
    readonly presentation: CommentPresentation;
  }): Promise<{ readonly commentId: CommentId; readonly url: string }>;

  upsertReviewCheck(input: {
    readonly ref: RepoPullRequestRef;
    readonly headSha: HeadSha;
    readonly checkExternalId: string;
    readonly existingCheckRunId: CheckRunId | null;
    readonly presentation: CheckPresentation;
  }): Promise<{ readonly checkRunId: CheckRunId }>;
}

export interface ReviewStore {
  getPullRequestState(ref: RepoPullRequestRef): Promise<PullRequestState | null>;
  listFindings(ref: RepoPullRequestRef): Promise<readonly FindingRecord[]>;
  beginReviewRun(input: { readonly ref: RepoPullRequestRef; readonly headSha: HeadSha; readonly checkExternalId: string; readonly now: Date }): Promise<ReviewRun>;
  applyReconcilePlan(input: {
    readonly ref: RepoPullRequestRef;
    readonly runId: ReviewRunId;
    readonly headSha: HeadSha;
    readonly plan: ReconcilePlan;
    readonly now: Date;
  }): Promise<void>;
  saveCommentRef(input: { readonly ref: RepoPullRequestRef; readonly commentId: CommentId; readonly commentUrl: string; readonly now: Date }): Promise<void>;
  saveCheckRun(input: { readonly runId: ReviewRunId; readonly checkRunId: CheckRunId; readonly now: Date }): Promise<void>;
  completeReviewRun(input: { readonly runId: ReviewRunId; readonly outcome: ReviewOutcome; readonly now: Date }): Promise<void>;
  markReviewRunInconclusive(input: { readonly runId: ReviewRunId; readonly reason: string; readonly checkRunId?: CheckRunId; readonly now: Date }): Promise<void>;
}

export type FunnelEventName =
  | "scan_page_view" | "scan_valid" | "signup" | "app_install"
  | "first_finding" | "first_fix" | "pql" | "paid";

export interface AnonymousFunnelProps {
  readonly ref?: "scan" | "partner" | "creator" | "agent" | "indie" | "self_reported";
  readonly scanId?: string; // ID aleatorio del reporte, nunca un ID de GitHub
  readonly utmSource?: string;
  readonly utmMedium?: string;
  readonly utmCampaign?: string;
  readonly plan?: "indie" | "pro" | "team" | "repo";
}

export interface FunnelEventPropsMap {
  readonly scan_page_view: AnonymousFunnelProps;
  readonly scan_valid: AnonymousFunnelProps;
  readonly signup: AnonymousFunnelProps;
  readonly app_install: AnonymousFunnelProps;
  readonly first_finding: AnonymousFunnelProps;
  readonly first_fix: AnonymousFunnelProps;
  readonly pql: AnonymousFunnelProps;
  readonly paid: AnonymousFunnelProps;
}

export interface AnalyticsPort {
  capture<E extends FunnelEventName>(name: E, props: FunnelEventPropsMap[E]): void;
}
```

`AnalyticsPort` solo admite las propiedades de `AnonymousFunnelProps` (refs/UTM/plan/scanId), nunca `repositoryId`, `installationId`, `prNumber`, `headSha`, `login`, código, diff, tokens ni PII; el recorder del seam 2 verifica también en runtime que no entren claves fuera de la allowlist. En Slice 1 se cablea `NoopAnalytics`, que no importa SDK ni hace red. El puerto se inyecta en el caso de uso para poder espiarlo en tests; no hay call sites de embudo inventados en esta slice (el catálogo queda listo para Slice 7).

El gateway de GitHub esconde la obtención del token de instalación: usa la private key de la App para pedir un token on-demand dentro de cada instancia de job, lo guarda solo en memoria durante esa ejecución y no lo expone en tipos, respuestas ni logs. `upsertReviewComment` busca por `marker` cuando no hay `existingCommentId`; `upsertReviewCheck` actualiza por `existingCheckRunId` o busca por `checkExternalId`/nombre antes de crear. Así los reintentos no duplican comentario ni Check.

### 3.6 Casos de uso

```ts
export type WebhookHandlingResult =
  | { readonly kind: "accepted"; readonly jobId: JobId; readonly duplicate: boolean }
  | { readonly kind: "ignored"; readonly reason: "unsupported_event" | "unsupported_action" }
  | { readonly kind: "rejected"; readonly httpStatus: 400 | 401; readonly reason: "invalid_signature" | "invalid_payload" };

export async function handleGitHubWebhook(input: {
  readonly rawBody: Uint8Array;
  readonly signatureSha256: string | null;
  readonly eventName: string | null;
}, deps: {
  readonly webhookSecret: string;
  readonly jobs: JobQueue;
  readonly clock: Clock;
}): Promise<WebhookHandlingResult>;

export type WorkerTickResult =
  | { readonly kind: "idle" }
  | { readonly kind: "skipped_stale"; readonly jobId: JobId }
  | { readonly kind: "completed"; readonly jobId: JobId; readonly reviewRunId: ReviewRunId; readonly outcome: ReviewOutcome }
  | { readonly kind: "retried"; readonly jobId: JobId }
  | { readonly kind: "inconclusive"; readonly jobId: JobId; readonly reviewRunId: ReviewRunId; readonly reason: string };

export async function processNextReviewJob(deps: {
  readonly jobs: JobQueue;
  readonly reviews: ReviewStore;
  readonly github: GitHubGateway;
  readonly fingerprints: FingerprintService;
  readonly analytics: AnalyticsPort;
  readonly clock: Clock;
  readonly log: SafeLogger;
}): Promise<WorkerTickResult>;
```

`handleGitHubWebhook` no recibe `GitHubGateway` ni `ReviewStore` en sus dependencias: por construcción no puede leer el diff ni procesar. `processNextReviewJob` reclama como máximo un job y hace una pasada acotada; si no hay job devuelve `idle`.

## 4. Persistencia y ownership del estado

Drizzle sobre Postgres de Supabase, solo desde `apps/worker` (el web no consulta tablas).

| Estado | Owner único | Datos persistidos |
|---|---|---|
| Cola y lease | Tabla `jobs` (`JobQueue`) | `dedupe_key = repositoryId:prNumber:headSha` único; kind, ref, head SHA, acción, status, intentos, `available_at`, `lease_owner`, `lease_until`, `last_error_code`, timestamps |
| Resultado de una revisión por head SHA | Tabla `review_runs` (`ReviewStore`) | ref, head SHA, status, outcome, `check_run_id`, `check_external_id`, `failure_reason`, timestamps; único `(repository_id, pr_number, head_sha)`; `check_external_id` determinista |
| Comentario único y último head procesado | Tabla `pull_request_states` (`ReviewStore`) | ref, `comment_id`, `comment_url`, `latest_reviewed_head_sha`, `updated_at`; única fila por repositorio + PR |
| Ciclo de vida del Hallazgo | Tabla `findings` (`ReviewStore`) | id estable, ref, regla, archivo, línea, severidad, `fingerprint_hex`, `occurrence`, status, `first_seen_head_sha`, `last_seen_head_sha`, timestamps; única `(repository_id, pr_number, rule_id, file, fingerprint_hex, occurrence)` |

No hay columnas ni tablas para código, diff, patch, cuerpo de comentario, prompts, tokens, request/response bodies. No hay tabla puente de Hallazgos por corrida: la identidad estable + la unicidad de `review_runs` y `findings` ya garantizan el dedupe por repositorio + PR + head SHA + Hallazgo en reintentos; el `ReconcilePlan` es la única vía de escritura del ciclo de vida.

### 4.1 Flujo del webhook

1. El route handler de `apps/web` lee el body crudo y los headers mínimos (`x-hub-signature-256`, `x-github-event`) y llama a `handleGitHubWebhook`.
2. Se verifica la firma HMAC-SHA256 en tiempo constante contra `GITHUB_WEBHOOK_SECRET`; ausente o inválida → `rejected` 401, sin tocar la cola. Payload inválido → 400.
3. `pull_request` en `opened`/`synchronize`/`reopened` se reduce a ref, head SHA y acción; se llama `jobs.enqueueReview` con `dedupe_key`; la unicidad de la tabla devuelve `created: false` para duplicados.
4. Se responde 202/200. No hay token, diff, reglas, Drizzle de revisión ni escritura a GitHub en este request.

### 4.2 Pasada del worker (`processNextReviewJob`)

1. `jobs.claimNext` toma un job con lease (`FOR UPDATE SKIP LOCKED` o equivalente Drizzle) y lo marca `leased`; si no hay, `idle`.
2. `github.fetchPullRequest(job.ref)` trae PR actual, head SHA y archivos/patches en memoria. Si `snapshot.headSha !== job.headSha` (el PR ya avanzó) se completa el job como obsoleto sin escribir comentario, Check ni Hallazgos; no pisa el head más nuevo.
3. `reviews.beginReviewRun` crea o reutiliza el `ReviewRun` de `(ref, headSha)` y su `checkExternalId`; `github.upsertReviewCheck` muestra el Check en `in_progress` con link al PR.
4. `diff-normalizer` convierte `snapshot.files` en `DiffInput` (solo líneas agregadas, en memoria) y `analyzeDiff` devuelve `RuleFinding[]`; cada descriptor se convierte en huella HMAC y en `ObservedFinding` con `FindingId` estable, deduplicado por ID.
5. `reviews.listFindings` + `reconcileFindings` calculan el `ReconcilePlan`; `reviews.applyReconcilePlan` persiste en transacción creates/keeps/resolves y actualiza los metadatos de Hallazgos. Nunca reabre un `resolved`.
6. `renderReviewComment` arma el comentario con `plan.activeForComment`; `github.upsertReviewComment` usa `commentId` de `PullRequestState` o busca por marcador, crea/actualiza y devuelve ID/URL; `reviews.saveCommentRef` lo persiste.
7. `renderReviewCheck` arma el Check final con `detailsUrl` del comentario y `KobudoCheckState` (`findings` si hay activos; `no_findings` si no hay); `github.upsertReviewCheck` completa el mismo Check y `reviews.saveCheckRun`/`completeReviewRun` persisten el resultado. `jobs.complete`.
8. Un fallo transitorio de GitHub o de persistencia se captura como código seguro (sin mensaje con código/diff); si quedan intentos, `jobs.scheduleRetry` con backoff. Al agotar intentos, `reviews.markReviewRunInconclusive` con motivo allowlist y `github.upsertReviewCheck` en `inconclusive`; nunca se publica `sin hallazgos` por un fallo. `jobs.markFailed`.

La transacción de reconciliación es serializada por PR en el store; el chequeo de `headSha` contra GitHub y `latest_reviewed_head_sha` evitan que un job viejo pise uno nuevo. Todos los pasos externos son upserts idempotentes: reintentar el mismo job converge al mismo comentario, mismo Check y mismos IDs de Hallazgo.

### 4.3 Reglas de importación y privacidad

- `packages/rules` no importa Node, red, env, reloj ni aleatoriedad; no conoce HMAC ni Drizzle.
- `apps/worker/domain` no importa Next.js ni SDK de GitHub; recibe puertos.
- `log` solo acepta eventos estructurados con IDs opacos y códigos de error; no acepta strings libres con contenido de PR. La private key, el webhook secret y `FINDING_HMAC_SECRET` viven en config/env de servidor.
- `AnalyticsPort` por defecto es `NoopAnalytics`; no se importa SDK de PostHog ni se leen keys en Slice 1. Los tests pueden inyectar un recorder que verifica la allowlist de propiedades anónimas.

## 5. Seams de prueba (exactamente dos)

### Seam 1 — `packages/rules`

Se testea la única entrada pública `analyzeDiff` con fixtures de `DiffInput` normalizado:

- Regla positiva/negativa de las 3 reglas, extensiones soportadas/no soportadas, líneas eliminadas vs. agregadas, dedupe y orden determinista.
- Mismo diff → mismos `RuleFinding`, mismos `pattern.normalized` y `occurrence`.
- El paquete corre en entorno browser-like/ESM sin imports de Node ni acceso a env/fs/net/reloj/random.
- No se testea HMAC ni persistencia acá.

### Seam 2 — Flujo webhook firmado → job → una pasada del worker

Se ejecuta `handleGitHubWebhook` con body/header firmados y se inspecciona la tabla `jobs`; después se ejecuta `processNextReviewJob` una vez contra el store de prueba y un `GitHubGateway` fake que respeta marcador/`external_id` y registra llamadas, más un `AnalyticsPort` recorder. No se llama a la API real de GitHub.

Cobertura mínima:

- Firma inválida/ausente → 401 sin job, sin token, sin llamadas al gateway; payload inválido/evento no soportado → sin job; firma válida → un job y el handler no ejecuta reglas, no lee diff ni escribe GitHub.
- Duplicado del mismo `repositoryId + prNumber + headSha` → `created: false`, un solo job; reintentar la pasada del worker no duplica `Finding`, Comentario único ni Check; el fake falla si se intenta crear un segundo comentario/Check para el mismo PR/head.
- Push `synchronize` con el patrón movido de línea conserva el mismo `FindingId` y actualiza la línea; el push que corrige deja el Hallazgo `resolved`, actualiza el mismo comentario a “sin hallazgos” y un push posterior no lo reabre; líneas eliminadas/código fuera del diff no generan Hallazgo.
- Escritura del comentario/Check y fallos: crash después de crear comentario/Check antes de guardar ID no duplica al reintentar (marcador/`external_id`); error de GitHub agotando intentos deja el Check `inconcluso` con motivo y no `sin hallazgos`; job de head viejo devuelve `skipped_stale` y no pisa el estado del head nuevo.
- Privacidad: la base de prueba, los logs capturados, las llamadas al gateway y los eventos de analítica no contienen código, diff, prompts, tokens, secretos ni cuerpo de comentario; `Finding` persistido tiene `fingerprint_hex` HMAC-SHA256 y nunca `normalizedPattern`; el token de instalación no aparece en ningún registro fuera del adaptador.
- PostHog: producción inyecta `NoopAnalytics` (sin red/SDK/keys); el recorder solo acepta eventos del catálogo tipado y propiedades anónimas, rechazando PII/identificadores de GitHub/código/diff.

Prior art: no hay tests ni seams previos en el repo; esta arquitectura fija el patrón de tests puros en `packages/rules` y de integración con dobles en `apps/worker`.

## 6. Decisiones de arquitectura y consecuencias

- **Un solo job acotado.** El worker procesa un `review_pull_request` por pasada; el pipeline por etapas se descarta en Slice 1. Si Slice 4 u otra slice necesita un paso LLM largo, se agrega un job nuevo y se encadena sin cambiar la identidad de `Finding` ni el Comentario único.
- **Identidad estable antes que snapshot.** `Finding` es el único agregado de vida del Hallazgo; `review_runs` y `jobs` tienen claves únicas por head SHA y la reconciliación pura evita duplicados/reaperturas.
- **Escrituras externas idempotentes.** Marcador oculto de comentario y `external_id` de Check permiten reintentos seguros aun si el proceso cae entre la llamada a GitHub y la persistencia local.
- **Datos mínimos.** El diff y las líneas de código existen solo en memoria durante la pasada; nunca se persisten ni se pasan a logs/analítica. La huella HMAC y los IDs opacos son lo único que identifica un patrón persistido.
- **Sin paquetes extra.** `apps/worker` concentra servidor/dominio/adaptadores y `apps/web` solo monta el ingreso HTTP; `packages/rules` queda puro e isomorfo para el escáner futuro.

## 7. Contexto para `/to-tickets`

Los tickets verticales deben respetar estos puntos de diseño y referenciar este archivo como contrato:

1. Base del monorepo y `packages/rules` puro con las 3 reglas y seam 1.
2. Persistencia Drizzle/Postgres: `jobs`, `review_runs`, `pull_request_states`, `findings`, con constraints de dedupe y sin columnas de código/diff/tokens.
3. Ingress webhook firmado → `JobQueue`, con rechazo de firma inválida, dedupe por head SHA y handler sin procesamiento.
4. Worker persistente con lease, backoff, `fetchPullRequest` fakeeable, normalización de patch en memoria, HMAC/ID estable, reconciliación y estados del Check.
5. Formatters de Comentario único y Check de Kobudo + `GitHubGateway` real (token on-demand, marcador/`external_id`) y fake para seam 2.
6. Cableado de `NoopAnalytics` tipado, env/secretos, deploy Railway web+worker y configuración de staging con GitHub App manual.
7. Pruebas del seam 2 y preparación de `/create-verification-skill`/`verify` para el Gate de Slice 1.

No hay decisiones de producto abiertas ni seams nuevos; cualquier cambio de forma debe registrarse como desviación aceptada respecto de este sketch antes de tocar código.
