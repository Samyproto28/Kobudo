# 05: Re-chequeo en cada push, ID estable e idempotencia del worker

**Contexto:** `.scratch/slice-1-esqueleto/architecture.md` (contrato de diseño) y `.scratch/slice-1-esqueleto/spec.md` (alcance). Leer también `GLOSSARY.md` y los ADRs referidos por la arquitectura.

**What to build:** El Re-chequeo en cada push (`synchronize`/`reopened`) con reconciliación de Hallazgos por ID estable, actualización del mismo Comentario único y nuevo Check por head SHA, más la idempotencia del worker ante reintentos/caídas y la protección contra jobs de head viejo. El dedupe de encolado por repositorio + PR + head SHA ya es propiedad del ticket 02 y no se reimplementa acá.

**Blocked by:** 03, 04.

**Status:** resolved

**Test/seam:** Seam 2, ciclo de vida completo — secuencia de pushes (`opened` → `synchronize` → `synchronize`) y reintentos/caídas con `GitHubGateway` fake que hace cumplir unicidad de comentario/Check, Postgres de prueba y clock controlado.

- [x] En un push nuevo, `reconcileFindings` conserva el mismo ID de un Hallazgo que sigue presente aunque cambie de línea, actualiza línea/severidad/`lastSeenHeadSha` y lo mantiene activo; no genera Hallazgos para líneas eliminadas, código fuera del diff ni extensiones no soportadas.
- [x] Un Hallazgo abierto que ya no aparece en el diff actual pasa a `resolved`, sale de los activos del Comentario único y no se repite; un Hallazgo `resolved` nunca se reabre ni se lista aunque el patrón vuelva a aparecer.
- [x] El mismo Comentario único se actualiza en su lugar (incluso cuando un push resuelve todo y queda el comentario breve sin Hallazgos activos); no se crea un segundo comentario y el Check se actualiza/crea para el head SHA nuevo sin borrar el resultado de heads anteriores.
- [x] El worker implementa reintentos con backoff, recuperación de leases vencidos tras reinicio y agotamiento de intentos; al agotar un fallo transitorio el Check queda `inconcluso` con motivo y nunca `sin hallazgos`.
- [x] La ejecución de un job es idempotente ante reintentos y caídas parciales: un crash después de crear/actualizar comentario o Check y antes de persistir IDs no duplica Comentario único, Check ni Hallazgos; repetir el procesamiento del mismo repositorio + PR + head SHA + Hallazgo converge al mismo resultado sin duplicados.
- [x] Un job de un head SHA anterior a uno ya procesado para el mismo PR devuelve `skipped_stale` y no pisa el estado, Comentario único ni Check del head más nuevo.
- [x] El Seam 2 prueba la secuencia completa de pushes, resolución sin reaparición, línea movida con mismo ID, reintento tras caída sin duplicación y job obsoleto; las pruebas de dedupe de webhook/encolado pertenecen al ticket 02 y no se duplican acá.

## Comments

- **2026-12-23** — Resuelto en `slice-1-esqueleto` (merge `d6e3bfb`, feature `4ef587b`; correcciones de code review en `7bf7a8f`/`169347a`). Re-chequeo en cada push con `reconcileFindings` por ID estable (línea movida conserva ID; Hallazgo ausente pasa a `resolved` y no se reabre), actualización en el mismo Comentario único y Check por head nuevo sin borrar heads anteriores. El worker aplica backoff, recuperación de leases vencidos, agotamiento de intentos con `Inconcluso`, idempotencia ante caídas y fence `skipped_stale` para heads viejos (`review-supersession.ts`, `process-review-job.ts`, `drizzle-job-queue.ts`). Evidencia: `recheck-lifecycle.test.ts` y `worker-retries-idempotency.test.ts` (secuencia `opened` → `synchronize` → `synchronize`, reintento tras caída sin duplicados, job obsoleto), reglas 18 tests y worker 60 tests, `pnpm typecheck`, `pnpm build`, `pnpm smoke` PASS (migraciones desde PGlite limpio, health 200, poll del worker). Revisión de código en dos ejes completada y correcciones mergeadas en `169347a`.
