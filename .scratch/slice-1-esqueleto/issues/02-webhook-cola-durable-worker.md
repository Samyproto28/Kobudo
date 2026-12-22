# 02: Webhook firmado, cola durable y worker persistente

**Contexto:** `.scratch/slice-1-esqueleto/architecture.md` (contrato de diseño) y `.scratch/slice-1-esqueleto/spec.md` (alcance). Leer también `GLOSSARY.md` y los ADRs referidos por la arquitectura.

**What to build:** El primer tramo vertical de servidor: endpoint de webhook en `apps/web`, tabla de jobs en Postgres/Drizzle, worker persistente en `apps/worker`, validación de env y logger seguro. El webhook valida firma y payload, deduplica el encolado por repositorio + PR + head SHA y responde rápido; el worker reclama y completa el job de ingreso sin leer diff ni publicar en GitHub. Los reintentos/backoff con idempotencia de efectos y el guard de head viejo quedan para el ticket 05.

**Blocked by:** 01.

**Status:** ready-for-agent

**Test/seam:** Seam 2, fase de ingreso — webhook firmado → `jobs` → una pasada del worker con Postgres de prueba, sin GitHub real.

- [ ] `apps/web` recibe `pull_request` (`opened`, `synchronize`, `reopened`); eventos o acciones no soportados responden rápido y se ignoran sin encolar.
- [ ] Firma `X-Hub-Signature-256` ausente, malformada o inválida se rechaza con 4xx, sin job, sin pedir token y sin llamar a GitHub; el secreto no se loguea.
- [ ] El handler válido solo valida y encola metadatos (instalación, repo, PR, head SHA, acción) y responde 2xx; no lee diff, no ejecuta reglas, no publica comentario ni Check y no hace trabajo largo en el request.
- [ ] El encolado tiene dedupe por repositorio + PR + head SHA con clave única en la tabla de jobs: una entrega repetida devuelve `created: false` y no crea otro job. Esta responsabilidad no se repite en el ticket 05.
- [ ] El worker persistente hace polling, reclama un job con lease, ejecuta un paso acotado de ingreso y lo completa en el camino feliz; no hay todavía lectura de PR/diff ni escritura en GitHub.
- [ ] La validación de env falla rápido ante configuración requerida faltante sin imprimir valores; el logger seguro solo acepta campos allowlist/códigos y no strings libres con código, diff, tokens o secretos.
- [ ] El Seam 2 (fase ingreso) prueba: firma inválida sin job, webhook válido encola una sola vez, duplicado no crea job, evento ignorado no encola, y una pasada del worker completa el job; la base/logs no contienen código, diff, tokens ni secretos.
