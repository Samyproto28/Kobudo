# 07: Empaquetado de despliegue web + worker, migraciones y smoke local/CI

**Contexto:** `.scratch/slice-1-esqueleto/architecture.md` (contrato de diseño) y `.scratch/slice-1-esqueleto/spec.md` (alcance). Leer también `GLOSSARY.md` y los ADRs referidos por la arquitectura.

**What to build:** El empaquetado reproducible de los dos servicios (`web` y `worker`) para Railway, las migraciones Drizzle, un health endpoint y un smoke verificable localmente/CI. Este ticket no incluye instalar manualmente la GitHub App en el repo de prueba, desplegar a staging ni correr el recorrido E2E con evidencia: esos pasos pertenecen al Paso 2 (wizard), Paso 3 (merge a `main`) y Paso 4 (`/create-verification-skill` + `verify`) del workflow.

**Blocked by:** 06.

**Status:** ready-for-agent

**Test/seam:** Smoke de empaquetado local/CI (build de artefactos, aplicación de migraciones sobre Postgres limpio, arranque de web con health y arranque/poll del worker) + regresión de Seams 1 y 2 existentes. No agrega seams nuevos.

- [ ] Existen start scripts/build reproducible e independientes para el servicio `web` y el servicio `worker` desde el mismo repo, compatibles con Railway; no se introducen dependencias de Vercel ni serverless.
- [ ] Las migraciones Drizzle se generan y aplican desde cero sobre un Postgres limpio de prueba y son repetibles/idempotentes en el smoke local/CI; no contienen datos ni secretos.
- [ ] El health endpoint de `web` responde un estado verificable sin exponer secretos ni datos de la base; el worker arranca, conecta con la base y hace al menos un ciclo de polling/claim vacío en el smoke.
- [ ] El smoke local/CI corre sin credenciales reales de GitHub, sin GitHub App instalada y sin red externa obligatoria; deja evidencia clara de build + migraciones + health + arranque del worker.
- [ ] No hay secretos commiteados y la configuración de entorno tiene un ejemplo seguro sin valores reales; el empaquetado no rompe los tests/Seams 1 y 2 existentes.
- [ ] Quedan explícitamente fuera de este ticket: instalación manual de la GitHub App, deploy a staging, PR sembrado real y evidencia E2E (Paso 2/3/4 del workflow).
