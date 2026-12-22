# 05: Re-chequeo en cada push, ID estable e idempotencia del worker

**Contexto:** `.scratch/slice-1-esqueleto/architecture.md` (contrato de diseño) y `.scratch/slice-1-esqueleto/spec.md` (alcance). Leer también `GLOSSARY.md` y los ADRs referidos por la arquitectura.

**What to build:** El Re-chequeo en cada push (`synchronize`/`reopened`) con reconciliación de Hallazgos por ID estable, actualización del mismo Comentario único y nuevo Check por head SHA, más la idempotencia del worker ante reintentos/caídas y la protección contra jobs de head viejo. El dedupe de encolado por repositorio + PR + head SHA ya es propiedad del ticket 02 y no se reimplementa acá.

**Blocked by:** 03, 04.

**Status:** ready-for-agent

**Test/seam:** Seam 2, ciclo de vida completo — secuencia de pushes (`opened` → `synchronize` → `synchronize`) y reintentos/caídas con `GitHubGateway` fake que hace cumplir unicidad de comentario/Check, Postgres de prueba y clock controlado.

- [ ] En un push nuevo, `reconcileFindings` conserva el mismo ID de un Hallazgo que sigue presente aunque cambie de línea, actualiza línea/severidad/`lastSeenHeadSha` y lo mantiene activo; no genera Hallazgos para líneas eliminadas, código fuera del diff ni extensiones no soportadas.
- [ ] Un Hallazgo abierto que ya no aparece en el diff actual pasa a `resolved`, sale de los activos del Comentario único y no se repite; un Hallazgo `resolved` nunca se reabre ni se lista aunque el patrón vuelva a aparecer.
- [ ] El mismo Comentario único se actualiza en su lugar (incluso cuando un push resuelve todo y queda el comentario breve sin Hallazgos activos); no se crea un segundo comentario y el Check se actualiza/crea para el head SHA nuevo sin borrar el resultado de heads anteriores.
- [ ] El worker implementa reintentos con backoff, recuperación de leases vencidos tras reinicio y agotamiento de intentos; al agotar un fallo transitorio el Check queda `inconcluso` con motivo y nunca `sin hallazgos`.
- [ ] La ejecución de un job es idempotente ante reintentos y caídas parciales: un crash después de crear/actualizar comentario o Check y antes de persistir IDs no duplica Comentario único, Check ni Hallazgos; repetir el procesamiento del mismo repositorio + PR + head SHA + Hallazgo converge al mismo resultado sin duplicados.
- [ ] Un job de un head SHA anterior a uno ya procesado para el mismo PR devuelve `skipped_stale` y no pisa el estado, Comentario único ni Check del head más nuevo.
- [ ] El Seam 2 prueba la secuencia completa de pushes, resolución sin reaparición, línea movida con mismo ID, reintento tras caída sin duplicación y job obsoleto; las pruebas de dedupe de webhook/encolado pertenecen al ticket 02 y no se duplican acá.
