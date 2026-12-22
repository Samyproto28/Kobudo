# 06: AnalyticsPort tipado, NoopAnalytics y auditoría de privacidad del flujo completo

**Contexto:** `.scratch/slice-1-esqueleto/architecture.md` (contrato de diseño) y `.scratch/slice-1-esqueleto/spec.md` (alcance). Leer también `GLOSSARY.md` y los ADRs referidos por la arquitectura.

**What to build:** El seam de eventos de embudo PostHog tipado y no-op, más la verificación de privacidad de todo el flujo de Revisión de PR y Re-chequeo. La validación de env y el logger seguro ya pertenecen al ticket 02 y se asumen entregados. En este ticket no se agregan call sites de eventos de embudo inventados: solo el puerto tipado, la implementación no-op cableada y la auditoría del flujo completo.

**Blocked by:** 05.

**Status:** ready-for-agent

**Test/seam:** Seam 2, flujo completo con `AnalyticsPort` recorder y auditoría de base/logs/llamadas al gateway; no se agregan seams nuevos.

- [ ] Existe `AnalyticsPort` tipado con el catálogo del embudo (`scan_page_view`, `scan_valid`, `signup`, `app_install`, `first_finding`, `first_fix`, `pql`, `paid`) y propiedades anónimas de allowlist (`ref`, `scanId` aleatorio, UTM, plan); el tipo no admite PII, `repositoryId`, `installationId`, `prNumber`, `headSha`, login, código, diff ni tokens.
- [ ] `NoopAnalytics` es la implementación cableada en producción durante Slice 1: no importa SDK de PostHog, no usa API keys, no hace red, cookies, replay/autocapture, IP ni GeoIP; no se renombran eventos ni se inventan nombres fuera del catálogo.
- [ ] La auditoría del Seam 2 sobre la revisión completa y un re-chequeo confirma que base, logs capturados, llamadas al `GitHubGateway` y eventos de analítica no contienen código, diff, prompts, tokens, secretos, cuerpo de comentario ni PII/identificadores de GitHub en eventos.
- [ ] Se verifica que el Hallazgo persistido guarda solo la huella HMAC-SHA256 y metadatos (nunca patrón normalizado ni código), que el token de instalación se obtiene on-demand y no se persiste ni loguea, y que el cuerpo del comentario no se guarda en base ni logs.
- [ ] El recorder de analítica en tests acepta solo eventos del catálogo tipado con propiedades allowlist y rechaza/registra cualquier clave prohibida; el cableado de producción sigue siendo no-op.
