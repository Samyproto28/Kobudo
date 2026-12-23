# 06: AnalyticsPort tipado, NoopAnalytics y auditoría de privacidad del flujo completo

**Contexto:** `.scratch/slice-1-esqueleto/architecture.md` (contrato de diseño) y `.scratch/slice-1-esqueleto/spec.md` (alcance). Leer también `GLOSSARY.md` y los ADRs referidos por la arquitectura.

**What to build:** El seam de eventos de embudo PostHog tipado y no-op, más la verificación de privacidad de todo el flujo de Revisión de PR y Re-chequeo. La validación de env y el logger seguro ya pertenecen al ticket 02 y se asumen entregados. En este ticket no se agregan call sites de eventos de embudo inventados: solo el puerto tipado, la implementación no-op cableada y la auditoría del flujo completo.

**Blocked by:** 05.

**Status:** resolved

**Test/seam:** Seam 2, flujo completo con `AnalyticsPort` recorder y auditoría de base/logs/llamadas al gateway; no se agregan seams nuevos.

- [x] Existe `AnalyticsPort` tipado con el catálogo del embudo (`scan_page_view`, `scan_valid`, `signup`, `app_install`, `first_finding`, `first_fix`, `pql`, `paid`) y propiedades anónimas de allowlist (`ref`, `scanId` aleatorio, UTM, plan); el tipo no admite PII, `repositoryId`, `installationId`, `prNumber`, `headSha`, login, código, diff ni tokens.
- [x] `NoopAnalytics` es la implementación cableada en producción durante Slice 1: no importa SDK de PostHog, no usa API keys, no hace red, cookies, replay/autocapture, IP ni GeoIP; no se renombran eventos ni se inventan nombres fuera del catálogo.
- [x] La auditoría del Seam 2 sobre la revisión completa y un re-chequeo confirma que base, logs capturados, llamadas al `GitHubGateway` y eventos de analítica no contienen código, diff, prompts, tokens, secretos, cuerpo de comentario ni PII/identificadores de GitHub en eventos.
- [x] Se verifica que el Hallazgo persistido guarda solo la huella HMAC-SHA256 y metadatos (nunca patrón normalizado ni código), que el token de instalación se obtiene on-demand y no se persiste ni loguea, y que el cuerpo del comentario no se guarda en base ni logs.
- [x] El recorder de analítica en tests acepta solo eventos del catálogo tipado con propiedades allowlist y rechaza/registra cualquier clave prohibida; el cableado de producción sigue siendo no-op.

## Comments

- **2026-12-23** — Resuelto en `slice-1-esqueleto` (merge `bc0c5f1`, feature `beb4f50`; ajustes de code review en `169347a`). `AnalyticsPort` tipado con catálogo del embudo y propiedades allowlist (`ports/analytics-port.ts`, `domain/analytics-types.ts`), `NoopAnalytics` cableado en producción (`infrastructure/analytics/noop-analytics.ts`) sin SDK de PostHog ni red, y recorder de tests que rechaza claves prohibidas. Auditoría de privacidad sobre Revisión de PR y Re-chequeo en `privacy-audit.test.ts`: base, logs, llamadas al `GitHubGateway` y eventos sin código, diff, prompt, tokens, secretos, cuerpo del comentario ni PII/identificadores de GitHub; el Hallazgo persiste solo huella HMAC-SHA256 y metadatos. Evidencia: `analytics-contract.test.ts` y `privacy-audit.test.ts`, reglas 18 tests y worker 60 tests, `pnpm typecheck`, `pnpm build`, `pnpm smoke` PASS (migraciones desde PGlite limpio, health 200, poll del worker). Revisión de código en dos ejes completada y correcciones mergeadas en `169347a`.
