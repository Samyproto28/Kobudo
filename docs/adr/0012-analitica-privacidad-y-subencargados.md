# Analítica, privacidad y subencargados

V1 necesita analítica de embudo sin PII y una lista honesta de subencargados para el Trust Center básico. PostHog se enciende recién en Slice 7 y la app solo integra Polar, no Stripe directo.

## Decisión

- PostHog Cloud EU (Frankfurt, AWS eu-central-1), con eventos anónimos server-side, sin cookies de tracking, sin session replay ni autocapture, IP descartada, GeoIP deshabilitado, sin PII ni identificadores de GitHub. El seam tipado es no-op desde Slice 1 y se enciende en Slice 7.
- No existe una cuenta PostHog US previa. Se creará una cuenta/proyecto nuevo en PostHog Cloud EU cuando se active en Slice 7, sin migrar datos ni compartir API keys entre regiones.
- Subencargados V1 publicados en el Trust Center: Railway, Supabase, Polar, GitHub, Anthropic y PostHog. Vercel queda fuera.
- OpenAI se agrega como subencargado condicional (“solo si se habilita el fallback de LLM”), no activo hasta que se use. El proveedor de email se suma cuando se elija, probablemente antes de Slice 7 para nudges y resumen de valor.
- El Trust Center lista a Polar como Merchant of Record y aclara que Polar procesa los pagos con Stripe. Kobudo no integra Stripe directamente ni necesita API keys, productos o webhooks de Stripe; checkout, facturación y payouts se manejan desde Polar. En el onboarding de Polar pueden aparecer Stripe Connect Express o Stripe Identity para payout y verificación, y es normal.
- La documentación y el Trust Center aclaran que no hay integración directa con Stripe y que Polar procesa los pagos con Stripe; Kobudo no necesita API keys, productos ni webhooks de Stripe.

## Considered Options

- PostHog Cloud US o reutilizar una cuenta US: descartado; se elige EU por privacidad y no se comparten datos ni claves entre regiones.
- Listar a Vercel como subencargado: descartado, no se usa en V1.
- Ocultar a Stripe: descartado; aunque la app no integra Stripe, el Trust Center debe explicar que Polar lo usa para procesar pagos.

## Consequences

La analítica de Slice 7 no usa cookies ni PII y solo envía eventos anónimos server-side. El Trust Center y el DPA mantienen la lista de subencargados actualizada; OpenAI queda condicional y el proveedor de email se agrega al elegirse. Polar sigue siendo la única integración de cobro de la app.
