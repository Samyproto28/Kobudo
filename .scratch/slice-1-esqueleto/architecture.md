# Architecture — Slice 1: Esqueleto vertical (original + extensión determinista)

Spec: `.scratch/slice-1-esqueleto/spec.md`
Estado: Forma B original aprobada por el dueño del sprint (22-dic-2026), construida y verificada en staging (`20261224021914-a254`, evidencia en `verification/evidence/slice-1-esqueleto/`); reabierta 24-dic-2026 para extensión determinista Python/PHP + SQL/PostgreSQL/Supabase estático, pendiente de implementación.
Fuentes: `GLOSSARY.md`, `docs/adr/0001`, `0002`, `0003`, `0005`, `0007`, `0012`, `WORKFLOW-KOBUDO-V1.md`, `PRD-Kobudo-Security.md`, `06-fix-pr-v1.md`.

## 1. Las dos formas

> **Extensión 24-dic-2026:** la Forma B sigue vigente sin cambios de forma. La extensión mantiene un único job `review_pull_request`, una pasada acotada, los mismos puertos, tablas y estados; solo amplía `packages/rules` con parsers/reglas deterministas y su cobertura de tests/verify. No agrega LLM, agente, conexión a BD, Fix Engine ni escritura nueva.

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

### 2.1 Extensión 24-dic-2026 — módulos nuevos (todos puros en `packages/rules`)

La extensión no crea paquetes, apps, puertos ni tablas nuevas. Todo el análisis determinista nuevo vive dentro de `packages/rules` y sigue siendo puro/isomorfo (sin APIs de Node, red, fs, env, reloj, aleatoriedad, secretos ni ejecución de código):

```text
packages/rules/src/
  parsers/
    python-tokenizer            # comentarios, strings/triple/f-strings, continuación, contexto multiline
    php-tokenizer               # comentarios, strings, variables, interpolación
    sql-lexer + sql-parser      # subset SQL: statements, comentarios, strings, dollar-quotes, identificadores, roles
  rules/
    python-dynamic-code-execution
    python-command-injection
    php-dynamic-code-execution
    php-command-injection
    sql-table-without-rls
    sql-permissive-rls-policy
    sql-excessive-privilege-grant
    sql-security-definer-search-path
    sql-migration-rls-removal
    client-exposed-privileged-credential
```

- `analyzeDiff` conserva su firma y contrato; despacha las reglas existentes más las nuevas según extensión/path del archivo (`.ts/.tsx/.js/.jsx/.mjs/.cjs`, `.py`, `.php`, `.sql`/migraciones).
- `apps/worker/domain/diff-normalizer.ts` mantiene la misma salida `DiffInput` (`path` + `addedLines`); solo se refuerzan sus casos borde y tests property/fuzz. No se agrega parser de diff al servidor ni se persiste el diff.
- Los parsers son subconjuntos puros propios (tokenización Python/PHP; lexer/parser de statements SQL con dólar-quoted como bloque opaco). No hay parser SQL completo, no hay ejecución de SQL/código, no hay conexión a BD y PL/pgSQL dinámico se deja opaco/contextual para Slice 2.
- No hay módulos nuevos en `apps/web` ni en `apps/worker/ports`; no hay cambios en el esquema Drizzle.

## 3. Tipos y firmas

> **Línea base histórica:** las subsecciones 3.1–3.6 documentan los contratos originales construidos y verificados. La extensión 24-dic-2026 agrega IDs de regla y contratos de análisis en 3.7; el resto de los tipos, puertos y casos de uso no cambia.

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

`analyzeDiff` es la única entrada pública: filtra por extensión TS/JS, ejecuta `RULES`, deduplica por `(ruleId, file, normalizedPattern, line)`, ordena por archivo/línea/regla y asigna `occurrence` estable. No calcula HMAC: el descriptor en claro queda en memoria y el servidor lo convierte en huella. (Nota 24-dic-2026: este contrato y union `RuleId` son la línea base original; la extensión agrega IDs y reglas en 3.7 sin cambiar la firma de `analyzeDiff`.)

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

### 3.7 Extensión 24-dic-2026 — reglas y parsers deterministas

`RuleId` se extiende sin cambiar `DiffInput`, `RuleFinding`, `PatternDescriptor` ni la firma de `analyzeDiff`:

```ts
export type RuleId =
  | "js-dynamic-code-execution"
  | "js-command-injection"
  | "js-unsafe-html-sink"
  | "py-dynamic-code-execution"
  | "py-command-injection"
  | "php-dynamic-code-execution"
  | "php-command-injection"
  | "sql-table-without-rls"
  | "sql-permissive-rls-policy"
  | "sql-excessive-privilege-grant"
  | "sql-security-definer-search-path"
  | "sql-migration-rls-removal"
  | "client-exposed-privileged-credential";
```

Todas las reglas nuevas son deterministas, con severidad orientativa `high` en el catálogo inicial, y devuelven `RuleMatch` con `normalizedPattern` canónico (nunca código crudo). `analyzeDiff` sigue siendo la única entrada pública y conserva dedupe, orden y `occurrence`.

| Regla | Input | Detecta | No marca (negativos mínimos) |
|---|---|---|---|
| `py-dynamic-code-execution` | `.py` | llamadas agregadas a `eval`, `exec`, `compile` builtin | métodos homónimos (`re.compile`, `model.eval`), comentarios, strings/docstrings |
| `py-command-injection` | `.py` | `os.system`, `os.popen`, `subprocess.*` con `shell=True` y comando no literal | comando literal, lista con `shell=False`, comentarios/strings |
| `php-dynamic-code-execution` | `.php` | `eval(...)` agregado | comentarios, strings |
| `php-command-injection` | `.php` | `shell_exec`, `system`, `exec`, `passthru`, `popen`, `proc_open` con argumento no literal | literales, comentarios/strings |
| `sql-table-without-rls` | `.sql`/migraciones | `CREATE TABLE` en `public`/sin calificar sin `ENABLE ROW LEVEL SECURITY` en el SQL agregado del diff | tabla con enable en el mismo diff, tablas existentes fuera del diff (contexto Slice 2), comentarios/strings |
| `sql-permissive-rls-policy` | `.sql`/migraciones | `CREATE`/`ALTER POLICY` con `USING (true)`, `WITH CHECK (true)` o equivalente trivial para `anon`/`authenticated`/`PUBLIC`/sin `TO` | política con predicado real, comentarios/strings |
| `sql-excessive-privilege-grant` | `.sql`/migraciones | `GRANT ALL`, `ON ALL TABLES/SEQUENCES/FUNCTIONS`, privilegios de escritura/DDL o `ALTER DEFAULT PRIVILEGES` a `PUBLIC`/`anon`/`authenticated` sobre tablas/vistas/funciones/secuencias | `GRANT SELECT` acotado, grants a `service_role`, comentarios/strings |
| `sql-security-definer-search-path` | `.sql`/migraciones | `CREATE FUNCTION`/`PROCEDURE` con `SECURITY DEFINER` sin `SET search_path` fijo y endurecido (sin `pg_temp`/`$user`) | `SET search_path = pg_catalog, public` o equivalente seguro |
| `sql-migration-rls-removal` | `.sql`/migraciones | `ALTER TABLE ... DISABLE ROW LEVEL SECURITY`, `DROP POLICY ...` agregados | `ENABLE ROW LEVEL SECURITY`, `CREATE POLICY`, comentarios/strings |
| `client-exposed-privileged-credential` | código cliente soportado y declaraciones de entorno público versionadas en el diff (`.env.example`/similares) | `service_role`, credenciales privilegiadas o connection strings en `NEXT_PUBLIC_*`/`VITE_*` o código de navegador | `NEXT_PUBLIC_SUPABASE_URL`/anon key, `SUPABASE_SERVICE_ROLE_KEY`/`DATABASE_URL` server-side, comentarios/strings |

Descripción de parsers (puros, sin dependencias de Node/red/fs/env/reloj/random, sin ejecutar código ni SQL):

- **Python tokenizer:** comentarios `#`, strings incluidas triple y prefijos (`f`, `r`, `b`), continuaciones; estado multiline se resetea en huecos de líneas agregadas; las llamadas se reconocen sobre tokens, no sobre regex de texto crudo.
- **PHP tokenizer:** comentarios `//`, `#`, `/* */`, strings simples/dobles/heredoc/nowdoc e interpolación; `eval` y funciones de ejecución se reconocen como llamadas/constructos, no dentro de comentarios/strings.
- **SQL lexer/parser subset:** keywords case-insensitive, comentarios `--`/`/* */`, strings, identificadores citados, esquemas calificados, listas de roles, statements separados por `;`, dollar-quoted tratado como bloque opaco (PL/pgSQL dinámico no se analiza en Slice 1; queda contextual en Slice 2). Un statement truncado por un hueco de líneas agregadas no se interpreta como completo ni genera Hallazgo. No es un parser SQL completo ni valida sintaxis de servidor.
- **Diff normalizer:** mismo `normalizePullRequestDiff` con salida `DiffInput`; se cubren bordes/property/fuzz sin persistir diff ni agregar un parser nuevo al worker.

Privacidad de descriptores: cada `normalizedPattern` es un token canónico por regla (p. ej. `py:eval:call`, `php:shell_exec:dynamic-command`, `sql:table-public:no-rls`, `sql:policy:using-true:anon`, `sql:grant:all:authenticated`, `sql:security-definer:search-path-missing`, `sql:migration:disable-rls`, `client:env:service-role`). Nunca incluye el argumento, código, identificadores de valores, secretos, credenciales ni connection strings; el `Finding` persistido sigue guardando solo la huella HMAC-SHA256 del descriptor y metadatos.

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

### 4.4 Extensión 24-dic-2026 — persistencia, flujo y privacidad

- **Sin cambios de esquema ni puertos:** siguen las mismas tablas (`jobs`, `review_runs`, `pull_request_states`, `findings`), los mismos puertos y los mismos estados de Check. La columna `rule_id` admite los IDs nuevos y `fingerprint_hex` sigue siendo el HMAC-SHA256 del descriptor canónico; no se agregan columnas, tablas, índices persistentes ni jobs.
- **Mismo flujo del worker:** en el paso de análisis, `diff-normalizer` produce el mismo `DiffInput` y `analyzeDiff` despacha reglas JS/TS, Python, PHP y SQL/PostgreSQL/Supabase sobre líneas agregadas en memoria. Reconciliación, ID estable, Comentario único, Check y re-chequeo no cambian; los Hallazgos nuevos se agrupan por severidad y muestran explicación/impacto/ubicación sin copiar código, SQL crudo ni valores.
- **Privacidad sin cambios:** no se persiste ni loguea código, diff, SQL crudo, parches, prompts, respuestas, secretos, credenciales, connection strings, tokens ni cuerpo de comentario. El parser SQL no abre conexiones/red ni lee `process.env`; no hay `anon key probe`, dashboard/RLS en vivo, DAST ni configuración runtime de BD. Tampoco se leen `.env` locales del checkout: la regla de exposición cliente solo mira líneas agregadas del diff (código cliente y declaraciones de entorno público versionadas) y nunca copia el valor.
- **Evidencia y fixtures:** las pruebas usan fixtures sintéticos; verify/evidence guarda solo metadatos, IDs, SHAs, aserciones y enlaces, nunca código crudo, secretos ni connection strings. Los errores inesperados de parser siguen el camino existente de reintento/`inconcluso` con códigos allowlist, nunca con texto de código.
- **Sin LLM/agente:** la extensión no agrega proveedor, prompts, tools, Repository Context, Fix Engine, applier ni escritura GitHub; `AnalyticsPort` sigue no-op en producción.

## 5. Seams de prueba (exactamente dos)

### Seam 1 — `packages/rules`

Se testea la única entrada pública `analyzeDiff` con fixtures de `DiffInput` normalizado:

- Regla positiva/negativa de las 3 reglas, extensiones soportadas/no soportadas, líneas eliminadas vs. agregadas, dedupe y orden determinista.
- Mismo diff → mismos `RuleFinding`, mismos `pattern.normalized` y `occurrence`.
- El paquete corre en entorno browser-like/ESM sin imports de Node ni acceso a env/fs/net/reloj/random.
- No se testea HMAC ni persistencia acá.

**Cobertura de la extensión 24-dic-2026 (mismo seam, sin seam nuevo):**

- `analyzeDiff` recibe fixtures normalizados de `.py`, `.php` y `.sql`/migraciones (además de JS/TS) y cubre positivos/negativos de las 10 reglas nuevas con unit tests y fixtures por regla; mismas garantías de dedupe, orden, `occurrence` y determinismo.
- Negativos explícitos: comentarios/strings/docstrings, métodos homónimos (`re.compile`, `model.eval`), comandos literales, `shell=False` con listas, `NEXT_PUBLIC_SUPABASE_URL`/anon key, `service_role` server-side, RLS habilitada, políticas con predicado real, `GRANT SELECT` acotado, `SECURITY DEFINER` con `search_path` endurecido, extensiones no soportadas, líneas eliminadas/contexto y statements truncados por huecos.
- Parsers puros Python/PHP/SQL a través del contrato público: multiline (comentarios, strings, dollar quotes) se resetea en huecos; SQL con mayúsculas/minúsculas, comillas, esquemas calificados y statements múltiples; ningún `pattern.normalized` contiene código crudo, valores, secretos ni connection strings.
- Property/fuzz: `DiffInput` arbitrario (Unicode, entradas truncadas, comentarios/literales sin cerrar, líneas desordenadas/con huecos, SQL malformado) nunca lanza, es determinista, mantiene orden/dedupe/`occurrence` y no marca comentarios/strings literales.
- Golden/approval deterministas de Hallazgos por fixture y corrida browser-like/ESM para todas las reglas/parsers nuevos. `applier allowlist` no aplica en Slice 1 (no existe Fix Engine; se cubre en Slice 3/4).

### Seam 2 — Flujo webhook firmado → job → una pasada del worker

Se ejecuta `handleGitHubWebhook` con body/header firmados y se inspecciona la tabla `jobs`; después se ejecuta `processNextReviewJob` una vez contra el store de prueba y un `GitHubGateway` fake que respeta marcador/`external_id` y registra llamadas, más un `AnalyticsPort` recorder. No se llama a la API real de GitHub.

Cobertura mínima:

- Firma inválida/ausente → 401 sin job, sin token, sin llamadas al gateway; payload inválido/evento no soportado → sin job; firma válida → un job y el handler no ejecuta reglas, no lee diff ni escribe GitHub.
- Duplicado del mismo `repositoryId + prNumber + headSha` → `created: false`, un solo job; reintentar la pasada del worker no duplica `Finding`, Comentario único ni Check; el fake falla si se intenta crear un segundo comentario/Check para el mismo PR/head.
- Push `synchronize` con el patrón movido de línea conserva el mismo `FindingId` y actualiza la línea; el push que corrige deja el Hallazgo `resolved`, actualiza el mismo comentario a “sin hallazgos” y un push posterior no lo reabre; líneas eliminadas/código fuera del diff no generan Hallazgo.
- Escritura del comentario/Check y fallos: crash después de crear comentario/Check antes de guardar ID no duplica al reintentar (marcador/`external_id`); error de GitHub agotando intentos deja el Check `inconcluso` con motivo y no `sin hallazgos`; job de head viejo devuelve `skipped_stale` y no pisa el estado del head nuevo.
- Privacidad: la base de prueba, los logs capturados, las llamadas al gateway y los eventos de analítica no contienen código, diff, prompts, tokens, secretos ni cuerpo de comentario; `Finding` persistido tiene `fingerprint_hex` HMAC-SHA256 y nunca `normalizedPattern`; el token de instalación no aparece en ningún registro fuera del adaptador.
- PostHog: producción inyecta `NoopAnalytics` (sin red/SDK/keys); el recorder solo acepta eventos del catálogo tipado y propiedades anónimas, rechazando PII/identificadores de GitHub/código/diff.

**Cobertura de la extensión 24-dic-2026 (mismo seam, sin seam nuevo):**

- Snapshots sintéticos de PR con `.py`, `.php` y `.sql`/migraciones para los positivos y negativos de la extensión; los negativos (parametrizado, ORM/query builders, `service_role` solo server-side, RLS/grants correctos) no generan Hallazgos.
- Re-chequeo extendido: un Hallazgo Python/PHP/SQL se resuelve en el push correctivo, el mismo comentario se actualiza sin duplicarse ni reabrirse y mover el patrón de línea conserva el ID; los estados del Check siguen siendo `inconcluso`/`sin hallazgos`/`hallazgos`.
- Parser de diff/normalizador de patch: property/fuzz con patches sintéticos (CRLF, `\ No newline`, hunks sin conteo/malformados, archivos nuevos/renombrados/borrados/binarios/sin patch, líneas `+`/`-`/contexto, huecos) verificando `DiffInput` determinista, solo líneas agregadas y sin persistir diff/código.
- Privacidad extendida: la base, los logs capturados, la analítica y la evidencia no contienen código, SQL crudo, diff, secretos, credenciales ni connection strings; el Hallazgo de credenciales guarda solo `fingerprint_hex` HMAC y descriptor canónico; no hay conexión a BD, `anon key probe`, red externa ni tablas/columnas nuevas; el recorder de analítica sigue rechazando PII/IDs/código/diff.
- El applier allowlist no aplica en Slice 1 (no hay Fix Engine ni parche aplicado); se cubrirá con property/fuzz en Slice 3/4.
- Verify staging: la actualización del verify skill/mapa y harness y la re-verificación con nueva evidencia son paso pendiente de esta planificación; el gate original (`20261224021914-a254`) queda como historial y la nueva evidencia se exige antes de Slice 2.

Prior art: no hay tests ni seams previos al contrato original; esta arquitectura fija el patrón de tests puros en `packages/rules` y de integración con dobles en `apps/worker`. La extensión 24-dic-2026 refuerza esos mismos dos seams con fixtures multi-lenguaje/SQL, property/fuzz y auditoría de privacidad, sin agregar seams.

## 6. Decisiones de arquitectura y consecuencias

- **Un solo job acotado.** El worker procesa un `review_pull_request` por pasada; el pipeline por etapas se descarta en Slice 1. Si Slice 4 u otra slice necesita un paso LLM largo, se agrega un job nuevo y se encadena sin cambiar la identidad de `Finding` ni el Comentario único.
- **Identidad estable antes que snapshot.** `Finding` es el único agregado de vida del Hallazgo; `review_runs` y `jobs` tienen claves únicas por head SHA y la reconciliación pura evita duplicados/reaperturas.
- **Escrituras externas idempotentes.** Marcador oculto de comentario y `external_id` de Check permiten reintentos seguros aun si el proceso cae entre la llamada a GitHub y la persistencia local.
- **Datos mínimos.** El diff y las líneas de código existen solo en memoria durante la pasada; nunca se persisten ni se pasan a logs/analítica. La huella HMAC y los IDs opacos son lo único que identifica un patrón persistido.
- **Sin paquetes extra.** `apps/worker` concentra servidor/dominio/adaptadores y `apps/web` solo monta el ingreso HTTP; `packages/rules` queda puro e isomorfo para el escáner futuro.

### 6.1 Decisiones de la extensión 24-dic-2026

- **Mismo esqueleto, más reglas puras.** La extensión no cambia jobs, tablas, puertos, reconciliación, Comentario único ni Check; agrega parsers/reglas deterministas en `packages/rules` y cobertura de tests. Cualquier necesidad de contexto cross-file, base de datos o LLM queda para Slice 2 o posterior.
- **Parsers propios, sin regex ingenuas.** Python/PHP/SQL usan tokenizers/parser subset puros en TS; SQL reconoce statements y comentarios/strings/dollar-quotes sin full SQL dialect ni PL/pgSQL dinámico. Entrada truncada por huecos no genera Hallazgo.
- **Alta señal y negativos primero.** Solo reglas deterministas con evidencia y casos negativos claros; XSS Python/PHP y SQL dinámico PL/pgSQL quedan contextuales en Slice 2 (XSS determinista solo si el corpus lo justifica). No se promete paridad determinista.
- **Privacidad invariante.** Sin conexión a BD, `anon key probe`, dashboard/RLS live ni DAST; sin guardar código/diff/SQL/secretos/connection strings en DB, logs, analítica o evidencia; el descriptor canónico reemplaza cualquier valor sensible; `.env` local no se lee.
- **Verify antes de Slice 2.** Actualizar verify skill/mapa, sembrar PRs/fixtures y re-verificar staging con nueva evidencia conservando la evidencia original; el gate de extensión se cumple junto con Fundaciones/guardrails antes de Slice 2.

## 7. Contexto para `/to-tickets`

Los tickets verticales deben respetar estos puntos de diseño y referenciar este archivo como contrato:

1. Base del monorepo y `packages/rules` puro con las 3 reglas y seam 1.
2. Persistencia Drizzle/Postgres: `jobs`, `review_runs`, `pull_request_states`, `findings`, con constraints de dedupe y sin columnas de código/diff/tokens.
3. Ingress webhook firmado → `JobQueue`, con rechazo de firma inválida, dedupe por head SHA y handler sin procesamiento.
4. Worker persistente con lease, backoff, `fetchPullRequest` fakeeable, normalización de patch en memoria, HMAC/ID estable, reconciliación y estados del Check.
5. Formatters de Comentario único y Check de Kobudo + `GitHubGateway` real (token on-demand, marcador/`external_id`) y fake para seam 2.
6. Cableado de `NoopAnalytics` tipado, env/secretos, deploy Railway web+worker y configuración de staging con GitHub App manual.
7. Pruebas del seam 2 y preparación de `/create-verification-skill`/`verify` para el Gate de Slice 1.

### 7.1 Extensión 24-dic-2026 — contexto para `/to-tickets`

Tickets verticales de la extensión, referenciando este archivo y `.scratch/slice-1-esqueleto/spec.md`:

1. Extender `RuleId`/`analyzeDiff` y agregar parsers puros Python/PHP/SQL en `packages/rules` con documentación de reglas (ID, severidad orientativa, evidencia, descriptor canónico, positivos/negativos) y tests del Seam 1 (unitarios, fixtures, golden, property/fuzz, browser-like/ESM).
2. Implementar reglas deterministas Python y PHP (ejecución dinámica y command injection no literal) con fixtures positivos/negativos y casos de comentarios/strings/métodos homónimos.
3. Implementar reglas estáticas SQL/PostgreSQL/Supabase (tablas sin RLS, políticas permisivas, privilegios excesivos, `SECURITY DEFINER` sin `search_path` endurecido, migraciones que desactivan RLS/eliminan políticas, credenciales/connection strings en cliente) con los negativos acordados; sin conexión a BD ni anon probe.
4. Reforzar `diff-normalizer` y tests property/fuzz del parser de diff; extender el Seam 2 con snapshots PR Python/PHP/SQL, re-chequeo y auditoría de privacidad/logs/evidencia (sin tablas, puertos ni jobs nuevos).
5. Sembrar fixtures/PRs positivos y negativos en staging para las nuevas verticales; actualizar verify skill/mapa y harness (paso pendiente, fuera de esta planificación) y correr re-verificación staging generando nueva evidencia sin pisar la evidencia original.
6. Cerrar el Gate de la extensión antes de Slice 2, después de la fase de Fundaciones/guardrails del sprint; el gate original `20261224021914-a254` permanece como historial.

No hay decisiones de producto abiertas ni seams nuevos; cualquier cambio de forma debe registrarse como desviación aceptada respecto de este sketch antes de tocar código.
