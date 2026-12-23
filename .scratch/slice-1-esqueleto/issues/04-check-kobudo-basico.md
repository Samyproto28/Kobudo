# 04: Check de Kobudo básico, estados honestos e `inconcluso`

**Contexto:** `.scratch/slice-1-esqueleto/architecture.md` (contrato de diseño) y `.scratch/slice-1-esqueleto/spec.md` (alcance). Leer también `GLOSSARY.md` y los ADRs referidos por la arquitectura.

**What to build:** El Check de Kobudo básico de cada Revisión de PR: un Check por head SHA, con estado + resumen legible + enlace al Comentario único (o al PR si todavía no existe), sin JSON ni acciones para agentes. Incluye los estados `en curso`, `sin hallazgos`, `hallazgos` e `inconcluso` con motivo visible y el upsert idempotente por `check_external_id`/ID. Los reintentos/backoff con idempotencia de efectos quedan para el ticket 05.

**Blocked by:** 03.

**Status:** resolved

**Test/seam:** Seam 2, resultado del Check — una pasada del worker con `GitHubGateway` fake, Postgres de prueba y clock controlado; sin llamadas a GitHub real.

- [x] Cada head SHA tiene un Check de Kobudo con `check_external_id` determinista; el Check se crea en `in_progress` y se completa/actualiza sin duplicarse para el mismo head SHA usando el ID persistido o el `external_id` si falta.
- [x] `sin hallazgos` se presenta como conclusión de éxito; `hallazgos` como conclusión neutral e informativa, no bloqueante; `inconcluso` como conclusión neutral con título “Inconcluso” y motivo visible.
- [x] El Check muestra estado, resumen y enlace al contexto (URL del Comentario único cuando existe; URL del PR si no existe) y no publica JSON, esquema, acciones ni `output` estructurado para máquinas.
- [x] Un fallo permanente de lectura/adaptador deja el Check del head SHA en `inconcluso` con motivo visible y nunca publica un falso `sin hallazgos`; no se persiste ni loguea cuerpo de comentario, código, diff ni token.
- [x] El Seam 2 verifica el Check para un PR con Hallazgos, un PR sin Hallazgos y un PR con fallo permanente; también verifica que un segundo procesamiento del mismo head SHA actualiza el mismo Check y no crea otro.
- [x] Los reintentos con backoff, la recuperación de lease vencido y la idempotencia de efectos ante caídas no forman parte de este ticket: se completan en el 05.

## Comments

- **2026-12-23** — Resuelto en `slice-1-esqueleto` (merge `8a054dd`, feature `f93c6a1`; ajustes de code review en `169347a`). Check de Kobudo con `check_external_id` determinista y upsert idempotente (`review-formatters.ts`, `github-app-gateway.ts`, `drizzle-review-store.ts`): `in_progress`, `sin hallazgos`, `hallazgos` e `Inconcluso` con motivo visible y enlace al Comentario único o al PR, sin JSON ni `output` estructurado. Un fallo permanente deja el Check en `Inconcluso` y nunca publica un falso `sin hallazgos`; un segundo procesamiento del mismo head SHA actualiza el mismo Check. Evidencia: `review-check.test.ts` (PR con Hallazgos, sin Hallazgos, fallo permanente y reprocesamiento del mismo head SHA), reglas 18 tests y worker 60 tests, `pnpm typecheck`, `pnpm build`, `pnpm smoke` PASS (migraciones desde PGlite limpio, health 200, poll del worker). Reintentos, backoff, leases e idempotencia de efectos quedaron en el ticket 05. Revisión de código en dos ejes completada y correcciones mergeadas en `169347a`.
