# 03: Primera Revisión de PR con Hallazgos y Comentario único

**Contexto:** `.scratch/slice-1-esqueleto/architecture.md` (contrato de diseño) y `.scratch/slice-1-esqueleto/spec.md` (alcance). Leer también `GLOSSARY.md` y los ADRs referidos por la arquitectura.

**What to build:** La primera Revisión de PR completa sobre un PR abierto: el worker obtiene el PR y los archivos/diff vía el adaptador de GitHub con token on-demand, normaliza el patch en memoria, ejecuta `analyzeDiff`, calcula huella HMAC-SHA256 e ID estable de Hallazgo, persiste solo metadatos (`review_runs`, `pull_request_states`, `findings`) y publica el Comentario único agrupado por severidad o breve sin Hallazgos. Todavía no publica Check de Kobudo.

**Blocked by:** 01, 02.

**Status:** resolved

**Test/seam:** Seam 2, primera revisión — webhook firmado → job → una pasada del worker con `GitHubGateway` fake, Postgres/Drizzle de prueba y clock controlado.

- [x] El adaptador de GitHub pide el token de instalación on-demand, lo mantiene solo en memoria durante la pasada y no lo persiste ni loguea; lee PR, head SHA y archivos/patches en memoria.
- [x] El normalizador convierte patches de GitHub en `DiffInput` (solo líneas agregadas) y `analyzeDiff` produce los Hallazgos; el descriptor canónico nunca se persiste en claro.
- [x] Cada Hallazgo se persiste solo con metadatos: ID estable derivado de repo + PR + regla + archivo + HMAC + `occurrence`, regla, archivo, línea, severidad, `fingerprint_hex`, estado, head SHA de primera/última vez y timestamps. Sin código, diff, patrón crudo ni cuerpo de comentario.
- [x] `reconcileFindings` se usa desde la primera pasada con estado existente vacío y crea los Hallazgos activos sin duplicados; la base no guarda el diff ni el patrón normalizado.
- [x] El Comentario único se crea/actualiza en su lugar con marcador oculto estable y `commentId` persistido en `pull_request_states`; muestra Hallazgos agrupados por severidad con ícono/texto, explicación, impacto y ubicación, o un comentario breve de “sin hallazgos” cuando corresponde. No incluye acciones de fix, links de feedback, botón de agente ni JSON.
- [x] El Seam 2 verifica el camino feliz de un PR en `opened` con y sin Hallazgos, un solo Comentario único publicado y metadata sin código/diff/patrón crudo/token; los duplicados de encolado ya fueron cubiertos por el ticket 02.

## Comments

- **2026-12-23** — Resuelto en `slice-1-esqueleto` (merge `7e9478b`, feature `19a554b`; ajustes de code review en `169347a`). Primera Revisión de PR con `GitHubGateway` y token on-demand, normalizador de patches a `DiffInput` (`diff-normalizer.ts`), huella HMAC-SHA256 (`fingerprint-hmac.ts`), ID estable (`finding-identity.ts`), `reconcileFindings` desde estado vacío y persistencia solo de metadatos (`review_runs`, `pull_request_states`, `findings`). El Comentario único con marcador oculto y `commentId` persistido agrupa Hallazgos por severidad o muestra el breve sin Hallazgos. Evidencia: `review-first-pass.test.ts` (PR con y sin Hallazgos, un solo Comentario único, metadata sin código/diff/patrón crudo/token), reglas 18 tests y worker 60 tests, `pnpm typecheck`, `pnpm build`, `pnpm smoke` PASS (migraciones desde PGlite limpio, health 200, poll del worker). Revisión de código en dos ejes completada y correcciones mergeadas en `169347a`.
