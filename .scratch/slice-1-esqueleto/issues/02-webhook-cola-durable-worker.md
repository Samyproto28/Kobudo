# 02: Webhook firmado, cola durable y worker persistente

**Contexto:** `.scratch/slice-1-esqueleto/architecture.md` (contrato de diseño) y `.scratch/slice-1-esqueleto/spec.md` (alcance). Leer también `GLOSSARY.md` y los ADRs referidos por la arquitectura.

**What to build:** El primer tramo vertical de servidor: endpoint de webhook en `apps/web`, tabla de jobs en Postgres/Drizzle, worker persistente en `apps/worker`, validación de env y logger seguro. El webhook valida firma y payload, deduplica el encolado por repositorio + PR + head SHA y responde rápido; el worker reclama y completa el job de ingreso sin leer diff ni publicar en GitHub. Los reintentos/backoff con idempotencia de efectos y el guard de head viejo quedan para el ticket 05.

**Blocked by:** 01.

**Status:** resolved

**Test/seam:** Seam 2, fase de ingreso — webhook firmado → `jobs` → una pasada del worker con Postgres de prueba, sin GitHub real.

- [x] `apps/web` recibe `pull_request` (`opened`, `synchronize`, `reopened`); eventos o acciones no soportados responden rápido y se ignoran sin encolar.
- [x] Firma `X-Hub-Signature-256` ausente, malformada o inválida se rechaza con 4xx, sin job, sin pedir token y sin llamar a GitHub; el secreto no se loguea.
- [x] El handler válido solo valida y encola metadatos (instalación, repo, PR, head SHA, acción) y responde 2xx; no lee diff, no ejecuta reglas, no publica comentario ni Check y no hace trabajo largo en el request.
- [x] El encolado tiene dedupe por repositorio + PR + head SHA con clave única en la tabla de jobs: una entrega repetida devuelve `created: false` y no crea otro job. Esta responsabilidad no se repite en el ticket 05.
- [x] El worker persistente hace polling, reclama un job con lease, ejecuta un paso acotado de ingreso y lo completa en el camino feliz; no hay todavía lectura de PR/diff ni escritura en GitHub.
- [x] La validación de env falla rápido ante configuración requerida faltante sin imprimir valores; el logger seguro solo acepta campos allowlist/códigos y no strings libres con código, diff, tokens o secretos.
- [x] El Seam 2 (fase ingreso) prueba: firma inválida sin job, webhook válido encola una sola vez, duplicado no crea job, evento ignorado no encola, y una pasada del worker completa el job; la base/logs no contienen código, diff, tokens ni secretos.

## Comments

- **2026-12-23** — Resuelto en `slice-1-esqueleto` (merge `3818e8d`, feature `e2e8c9b`; ajustes de code review en `169347a`). Ingreso por webhook firmado en `apps/web/app/webhook/route.ts`, dedupe de encolado por repo + PR + head SHA con clave única en Drizzle (`drizzle-job-queue.ts`) y worker persistente con lease y polling (`worker-loop.ts`, `worker-main.ts`). Validación de env fail-fast y logger seguro allowlist. Evidencia: Seam 2 de ingreso en `ingress-flow.test.ts` (firma inválida sin job, webhook válido encola una vez, duplicado `created: false`, evento ignorado no encola, una pasada del worker completa el job, sin código/diff/tokens/secretos en base ni logs); reglas 18 tests y worker 60 tests, `pnpm typecheck`, `pnpm build`, `pnpm smoke` PASS (migraciones desde PGlite limpio, health 200, poll del worker). Revisión de código en dos ejes completada y correcciones mergeadas en `169347a`.
