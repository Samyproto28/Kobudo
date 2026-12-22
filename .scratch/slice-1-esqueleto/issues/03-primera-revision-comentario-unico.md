# 03: Primera Revisión de PR con Hallazgos y Comentario único

**Contexto:** `.scratch/slice-1-esqueleto/architecture.md` (contrato de diseño) y `.scratch/slice-1-esqueleto/spec.md` (alcance). Leer también `GLOSSARY.md` y los ADRs referidos por la arquitectura.

**What to build:** La primera Revisión de PR completa sobre un PR abierto: el worker obtiene el PR y los archivos/diff vía el adaptador de GitHub con token on-demand, normaliza el patch en memoria, ejecuta `analyzeDiff`, calcula huella HMAC-SHA256 e ID estable de Hallazgo, persiste solo metadatos (`review_runs`, `pull_request_states`, `findings`) y publica el Comentario único agrupado por severidad o breve sin Hallazgos. Todavía no publica Check de Kobudo.

**Blocked by:** 01, 02.

**Status:** ready-for-agent

**Test/seam:** Seam 2, primera revisión — webhook firmado → job → una pasada del worker con `GitHubGateway` fake, Postgres/Drizzle de prueba y clock controlado.

- [ ] El adaptador de GitHub pide el token de instalación on-demand, lo mantiene solo en memoria durante la pasada y no lo persiste ni loguea; lee PR, head SHA y archivos/patches en memoria.
- [ ] El normalizador convierte patches de GitHub en `DiffInput` (solo líneas agregadas) y `analyzeDiff` produce los Hallazgos; el descriptor canónico nunca se persiste en claro.
- [ ] Cada Hallazgo se persiste solo con metadatos: ID estable derivado de repo + PR + regla + archivo + HMAC + `occurrence`, regla, archivo, línea, severidad, `fingerprint_hex`, estado, head SHA de primera/última vez y timestamps. Sin código, diff, patrón crudo ni cuerpo de comentario.
- [ ] `reconcileFindings` se usa desde la primera pasada con estado existente vacío y crea los Hallazgos activos sin duplicados; la base no guarda el diff ni el patrón normalizado.
- [ ] El Comentario único se crea/actualiza en su lugar con marcador oculto estable y `commentId` persistido en `pull_request_states`; muestra Hallazgos agrupados por severidad con ícono/texto, explicación, impacto y ubicación, o un comentario breve de “sin hallazgos” cuando corresponde. No incluye acciones de fix, links de feedback, botón de agente ni JSON.
- [ ] El Seam 2 verifica el camino feliz de un PR en `opened` con y sin Hallazgos, un solo Comentario único publicado y metadata sin código/diff/patrón crudo/token; los duplicados de encolado ya fueron cubiertos por el ticket 02.
