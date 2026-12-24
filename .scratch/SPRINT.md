# Sprint Kobudo V1 — estado

Actualizado: 24-dic-2026 (decisiones V1 de arquitectura y cobertura ampliada).

## Arquitectura y cobertura V1 (24-dic-2026)

Arquitectura 4 híbrida, de un solo agente, sin multiagentes: workflows determinísticos + Repository Context read-only + Single Security Agent + Harness + skills internas versionadas + tools/analyzers/parsers + Fix Engine + verificador estático independiente (Independent Verification Engine) + GitHub Writer (único componente con escritura; rama `kobudo/fix/<pr>-<batch>` y PR draft contra la rama head del PR original tras verificación superada y confirmación humana) + reporting/cobertura.

- Cobertura V1 (cuatro verticales): JS/TS, Python, PHP y SQL/PostgreSQL/Supabase estático (sin conexión a BD, sin `anon key probe`, sin dashboard/RLS en vivo).
- Detección, autofix y verificación son capacidades separadas; se declaran por tecnología/lenguaje × clase × estado × verificación y solo se activan las que pasan evals.
- El Fix PR aplicado es la única remediación: no hay `Copiar fix`, `Ver fix` ni `Apply suggestion`. Sin auto-merge y sin escritura del agente.
- Privacidad: el agente puede leer el repo bajo demanda vía tools read-only; contexto mínimo al LLM; no se persiste código, diff, prompts, respuestas LLM, comentarios ni tokens; sin índice persistente en V1.
- Verificación visible: tarjeta, Check, cuerpo del PR y confirmación muestran `Verificación estática (no ejecuta tests ni build)`; verificación funcional solo en sandbox de expansión 2.
- Permisos y credenciales (ADR-0005): el GitHub Writer es el único que recibe tokens de instalación de vida corta on-demand (en memoria, nunca persistidos/logueados); el agente/Harness/Fix Engine/verificación no acceden a tokens; threat model de backend/clave comprometidos en Fundaciones y tests/formales en Slice 3; pantalla previa/Trust Center explican `contents: write` y se mide fricción de permisos sin PII.
- Precisión/FP (ADR-0015): `< 2%` es guardrail de `tasa_fp_publicada`; gates por lenguaje × clase con `tasa_fp_pipeline = FP/(TP+FP)` sobre corpus etiquetado con verdad humana independiente, `recall = TP/(TP+FN)`, `likely`/`unverified` fuera de TP y reportados aparte, gate doble FP+recall+volumen, conteos/intervalos y anti-gaming por volumen/recall; corpus versionado con positivos/negativos, hold-out y sin datos de clientes.

## Expansiones post-V1 actualizadas (fuera del sprint)

Las expansiones del PRD §8 no se implementan en V1; quedan condicionadas por señales y, cuando corresponda, flags/evals/ADR:

- **Expansión 1 — cobertura, autofix y contexto de repositorio avanzados:** más lenguajes/motores/frameworks, SCA/dependencias, Docker, Kubernetes, Terraform/IaC, scanners externos; cobertura de **autofix/Fix PR** para los lenguajes/clases nuevos con las mismas plantillas/skills, políticas de diff, verificación estática independiente, matrices y evals; **Repository Context** con índice persistente/incremental, análisis completo inicial/periódico, hallazgos históricos fuera del PR, contexto cross-PR/entre repos de la misma organización con aislamiento por tenant y Repository-wide Context & Dataflow Engine (con ADR de privacidad/retención antes de activar; conserva Single Security Agent bajo Harness y tools read-only).
- **Expansión 2 — sandbox y automatización de Fix PR:** sandbox de ejecución funcional opt-in (tests/build/scripts, aislado y con presupuesto); auto-Fix PR opt-in sin clic por repo (solo PR draft, merge humano; flags/cupos/tope global/auditoría/evals); el único Security Agent bajo Harness que corrige CI/conflictos; Check bloqueante configurable; **Fix PR para forks/ramas fork** (instalación explícita o escritura al repo origen del fork, nunca la rama del autor, mismas reglas de confirmación/verificación/límites/GitHub Writer); reubicar/reevaluar prompt injection beta si falla el gate.
- **Expansión 3 — agent-native kit:** Spec 07/E-Fix, `AGENTS.md`, `use-kobudo`, `/for-agents`, Check JSON, botón “Copiar instrucción para mi agente”, CLI, MCP, marketplaces y API; no cambia la arquitectura interna V1 ni da escritura al Security Agent.
- **Expansión 7 — Trust Center completo:** métricas públicas de precisión/FP con metodología y matrices por tecnología/lenguaje × clase y detección/autofix/verificación, VDP, plan de respuesta a incidentes y Founding Benchmark; sin exponer código/diff. En V1 solo Trust Center básico actualizado.
- **Expansión de precisión y falsos positivos (post-V1):** supresiones ampliadas (repo/organización/patrón) y sugeridas con confirmación write/triage, calibración por repo/equipo y analítica/aprendizaje de FP solo con metadatos; mantiene `confirmed` como único publicado y `false_positive` con evidencia; sin persistir código/diff/prompts/respuestas LLM ni entrenar modelos con datos de clientes sin ADR/Trust Center/contrato nuevo. Cualquier métrica pública sigue en expansión 7.

## Gates

Las fechas originales (8-ene, 15-ene, 3-feb-2027, 5-feb-2027 y 9-feb-2027) son referencia histórica, no criterios de gate. El alcance y la arquitectura ampliados requieren re-baseline explícito usando el colchón; la evidencia decide cada gate. No se recorta V1 en silencio.

- [ ] Gate 8-ene (referencia): núcleo + Fix PR + onboarding/cobro E2E en staging
- [ ] Gate 15-ene (referencia): V1 feature-complete en staging/privado con evidencia
- [ ] Gate 30 (referencia): 3-feb-2027
- [ ] Go/no-go (referencia): 5-feb-2027
- [ ] Lanzamiento (referencia): 9-feb-2027
- [ ] Gate pre-producción separado de slices: checklist legal, Polar live, restore drill, rotación de secretos, kill switches/tope de gasto, entorno prod separado, flags off + allowlist, frontera de tokens/Writer-only y visibilidad de verificación estática en verde, fricción de permisos revisada, revisión externa/pentest o sustituto explícito (decide el fundador).

## Slices

| Slice | Planificación | Construcción | Verify staging | Gate | Notas |
|---|---|---|---|---|---|
| 1. Esqueleto (original) | [x] | [x] | [x] | [x] | Historial: verify staging PASS `20261224021914-a254` (evidencia en `verification/evidence/slice-1-esqueleto/`). Gate cerrado; no cubre la extensión. |
| 1. Esqueleto — extensión | [ ] | [ ] | [ ] | [ ] | Reabierta 24-dic-2026: reglas deterministas Python/PHP y SQL/PostgreSQL/Supabase estático, fixtures/PRs sembrados, property/fuzz, verify skill/mapa y nueva evidencia staging antes de Slice 2. Sin LLM/agente. |
| Fundaciones/guardrails | [ ] | [ ] | [ ] | [ ] | Fase acotada antes de Slice 2: CI obligatorio (instalación congelada, lint, typecheck, tests, build, `pnpm smoke`, secret scan, import boundaries, dead code, branch protection), `CONSTRAINTS.md`, threat model/STRIDE + data flows (compromiso de backend/clave de App, abuso de token de instalación, frontera Writer/token broker), matriz permisos/tenant, idempotencia/retry/rate-limit, clasificación de datos (tokens solo en memoria, no persistidos/logueados), presupuestos costo/perf, backup/restore, observabilidad segura sin tokens, flags/kill switches, esqueleto de evals con casos positivos/negativos etiquetados/adjudicados, hold-out y métricas/gates de ADR-0015. Consume colchón y se registra; no recortar en silencio. |
| 2. Inteligencia híbrida | [ ] | [ ] | [ ] | [ ] | Workflow contextual + Single Security Agent + Harness + Repository Context read-only + skills V1 iniciales + pipeline de falsos positivos/estados + validación selectiva + login/sesión GitHub + feedback/supresión + eval harness/corpus etiquetado con positivos/negativos/hold-out y gate doble ADR-0015 (`tasa_fp_publicada`, `tasa_fp_pipeline`, recall, `likely`/`unverified` fuera de TP, conteos/intervalos, anti-gaming) + suite prompt injection + prompt injection beta gateada. Sin escritura de agente ni índice persistente; mantiene comentario único/Check/re-chequeo. |
| 3. Fix PR base aplicado | [ ] | [ ] | [ ] | [ ] | Plantillas determinísticas + GitHub Writer + confirmación autenticada por lote (POST/CSRF/token single-use, authz write) + rama `kobudo/fix/...` + PR draft contra rama del PR original + límites/dedupe/auditoría + flags/kill switch + tokens de instalación de vida corta exclusivos del Writer/token broker (no persistidos/logueados, no accesibles al agente/otros módulos) + threat model de backend/clave comprometidos + verificación formal de garantías de escritura y credenciales + `Verificación estática (no ejecuta tests ni build)` visible en tarjeta/Check/PR/confirmación + explicación de `contents: write` y medición de fricción de permisos. Elimina Copy/View/Apply suggestion como remediación; fallback hallazgo/acción humana. Sin IA generativa. |
| 4. Fix PR híbrido con IA | [ ] | [ ] | [ ] | [ ] | Security Agent propone parche cuando no hay plantilla + Fix Engine en copia efímera con parser puro/allowlist + verificador estático independiente (reglas + segunda pasada contextual + políticas diff/sintaxis); máximo 1 reintento; fallo no crea PR; SQL/DB solo plantilla segura/verificable; “Fix verificado” = estático y `Verificación estática (no ejecuta tests ni build)` visible; evals ADR-0015 por clase con corpus etiquetado, gate doble FP+recall+volumen y anti-gaming; sin sandbox funcional. |
| 5a. Onboarding/confianza | [ ] | [ ] | [ ] | [ ] | Onboarding existente + pantalla previa/Trust Center básico actualizado (por qué `contents: write`, qué no hace la App, tokens de instalación de vida corta no persistidos exclusivos del Writer, lectura de repo por agente, contexto enviado al LLM, no persistencia de código, retención/ZDR, `Verificación estática (no ejecuta tests ni build)` visible); onboarding scan no indexa todo el repo; medición de fricción de permisos sin PII. |
| 5b. Cobro/cupos | [ ] | [ ] | [ ] | [ ] | Existente + unidad de validación con agente/costos, re-baseline con medición real, cupos/límites, sin Copy/Apply fallback; verificación formal de trial único/cupos/gracias/webhooks. |
| 6. Escáner público/local | [ ] | [ ] | [ ] | [ ] | Determinista sin LLM/agente, sin Copy fix; detección + explicación + CTA instalar/obtener Fix PR; mismas reglas deterministas incluyendo DB/SQL; contextuales fuera; reporte enmascarado/TTL/noindex. |
| 7. Lanzamiento V1 | [ ] | [ ] | [ ] | [ ] | Existente + cobertura/matrices detección/autofix, métricas/gates ADR-0015 (`tasa_fp_publicada < 2%`, `tasa_fp_pipeline`, recall por clase/capacidad, `likely`/`unverified` fuera de TP, conteos/intervalos, anti-gaming), gating de clases activas, fricción de permisos sin PII, checklist pre-producción separado; flags `fix_pr`, `fix_pr_llm`, `billing`, `scanner` apagadas por defecto en prod. |
| Hardening | [ ] | [ ] | [ ] | [ ] | Corpus 50–100 etiquetado/adjudicado por lenguaje × clase con positivos/negativos y hold-out; métricas/gates ADR-0015; evals y verificación formal mantenidas; visibilidad de verificación estática y frontera de tokens/Writer-only verificadas; flags off en prod separado + allowlist. |

## Bloqueos de hoy
-
