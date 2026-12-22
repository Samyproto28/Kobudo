# 04: Check de Kobudo básico, estados honestos e `inconcluso`

**Contexto:** `.scratch/slice-1-esqueleto/architecture.md` (contrato de diseño) y `.scratch/slice-1-esqueleto/spec.md` (alcance). Leer también `GLOSSARY.md` y los ADRs referidos por la arquitectura.

**What to build:** El Check de Kobudo básico de cada Revisión de PR: un Check por head SHA, con estado + resumen legible + enlace al Comentario único (o al PR si todavía no existe), sin JSON ni acciones para agentes. Incluye los estados `en curso`, `sin hallazgos`, `hallazgos` e `inconcluso` con motivo visible y el upsert idempotente por `check_external_id`/ID. Los reintentos/backoff con idempotencia de efectos quedan para el ticket 05.

**Blocked by:** 03.

**Status:** ready-for-agent

**Test/seam:** Seam 2, resultado del Check — una pasada del worker con `GitHubGateway` fake, Postgres de prueba y clock controlado; sin llamadas a GitHub real.

- [ ] Cada head SHA tiene un Check de Kobudo con `check_external_id` determinista; el Check se crea en `in_progress` y se completa/actualiza sin duplicarse para el mismo head SHA usando el ID persistido o el `external_id` si falta.
- [ ] `sin hallazgos` se presenta como conclusión de éxito; `hallazgos` como conclusión neutral e informativa, no bloqueante; `inconcluso` como conclusión neutral con título “Inconcluso” y motivo visible.
- [ ] El Check muestra estado, resumen y enlace al contexto (URL del Comentario único cuando existe; URL del PR si no existe) y no publica JSON, esquema, acciones ni `output` estructurado para máquinas.
- [ ] Un fallo permanente de lectura/adaptador deja el Check del head SHA en `inconcluso` con motivo visible y nunca publica un falso `sin hallazgos`; no se persiste ni loguea cuerpo de comentario, código, diff ni token.
- [ ] El Seam 2 verifica el Check para un PR con Hallazgos, un PR sin Hallazgos y un PR con fallo permanente; también verifica que un segundo procesamiento del mismo head SHA actualiza el mismo Check y no crea otro.
- [ ] Los reintentos con backoff, la recuperación de lease vencido y la idempotencia de efectos ante caídas no forman parte de este ticket: se completan en el 05.
