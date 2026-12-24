# Stack base, hosting y monorepo

El sprint solo-dev necesita un stack gestionado y aburrido, con un worker persistente para trabajo largo. Se reemplaza el default Vercel + Neon + Stripe directo por Railway + Supabase + Polar.

## Decisión

- TypeScript estricto y Next.js (App Router) como app Node estándar en Railway: servicio `web` y servicio `worker` persistente separado, en el mismo repo.
- Postgres gestionado en Supabase con Drizzle ORM server-side para todo el acceso a datos de la aplicación. Sin consultas directas a tablas desde el navegador con anon key; RLS no es el control de acceso principal.
- Supabase Auth con GitHub para identidad y sesión, según ADR-0003.
- Polar como Merchant of Record para checkout, portal, suscripciones y trials, según ADR-0004. Sin integración directa con Stripe; Polar procesa los pagos con Stripe.
- GitHub App única como integración de código y escritura, según ADR-0005.
- LLM con salida estructurada detrás de un adaptador; proveedor inicial Anthropic Claude con modelo único pinned por snapshot exacto en env, según ADR-0008.
- Arquitectura funcional V1 híbrida de agente único: workflows deterministas + Repository Context read-only + Single Security Agent + Harness + skills internas + tools/analyzers/parsers + Fix Engine + Independent Verification Engine + GitHub Writer + reporting/coverage, según ADR-0014. Sin multiagentes ni agente con escritura.
- Monorepo pnpm con `apps/web` y `packages/rules` puro e isomorfo desde Slice 1, sin dependencias de Node ni código de servidor, reutilizado por la verificación estática y `/scan/local`. Vitest + Playwright.
- PostHog Cloud EU (Frankfurt, AWS eu-central-1) con eventos anónimos server-side, sin cookies de tracking, sin session replay ni autocapture, IP descartada, GeoIP deshabilitado y sin PII ni identificadores de GitHub; seam no-op tipado desde Slice 1 y se enciende en Slice 7 (ADR-0012).

## Considered Options

- Vercel + Neon: descartado porque el hosting con worker persistente en Railway evita depender de primitives serverless.
- Stripe directo: reemplazado por Polar como Merchant of Record, que cubre impuestos, checkout, portal y suscripciones.
- Más paquetes en el monorepo: se evitan; solo se separa `packages/rules` por el requisito isomorfo.
- PostHog Cloud US: descartado por privacidad; se usa EU y no se comparten claves ni datos entre regiones.

## Consequences

Railway despliega web y worker desde `main`; el worker corre independientemente de los requests. No se usan Vercel Cron, KV, Blob, Edge Config ni `maxDuration`. Las reglas deterministas no se reescriben para el navegador ni para el servidor. Subencargados V1: Railway, Supabase, Polar, GitHub, Anthropic y PostHog; OpenAI condicional solo si se activa el fallback de LLM; el proveedor de email se suma cuando se elija (ADR-0012). Los cambios de stack se aplican también a `PRD-Kobudo-Security.md` y `WORKFLOW-KOBUDO-V1.md`.
