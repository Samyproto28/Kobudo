# Analítica, privacidad y subencargados

V1 necesita analítica de embudo sin PII y una lista honesta de subencargados para el Trust Center básico. PostHog se enciende recién en Slice 7 y la app solo integra Polar, no Stripe directo.

## Decisión

- PostHog Cloud EU (Frankfurt, AWS eu-central-1), con eventos anónimos server-side, sin cookies de tracking, sin session replay ni autocapture, IP descartada, GeoIP deshabilitado, sin PII ni identificadores de GitHub. El seam tipado es no-op desde Slice 1 y se enciende en Slice 7.
- No existe una cuenta PostHog US previa. Se creará una cuenta/proyecto nuevo en PostHog Cloud EU cuando se active en Slice 7, sin migrar datos ni compartir API keys entre regiones.
- Subencargados V1 publicados en el Trust Center: Railway, Supabase, Polar, GitHub, Anthropic y PostHog. Vercel queda fuera.
- Anthropic recibe contexto mínimo del repo obtenido por el agente mediante tools read-only, bajo las mismas condiciones de no-entrenamiento y ZDR que el diff, verificadas antes de habilitar cualquier path LLM de producción (no solo `fix_pr_llm`); no se agrega un nuevo subprocesador. No se guarda código, índice, diff, prompts ni respuestas. Si ZDR/no-training no está verificado, producción corre solo deterministas + fallback honesto y el Trust Center no lo afirma.
- OpenAI se agrega como subencargado condicional (“solo si se habilita el fallback de LLM”), no activo hasta que se use. El proveedor de email se suma cuando se elija, probablemente antes de Slice 7 para nudges y resumen de valor.
- El Trust Center lista a Polar como Merchant of Record y aclara que Polar procesa los pagos con Stripe. Kobudo no integra Stripe directamente ni necesita API keys, productos o webhooks de Stripe; checkout, facturación y payouts se manejan desde Polar. En el onboarding de Polar pueden aparecer Stripe Connect Express o Stripe Identity para payout y verificación, y es normal.
- La documentación y el Trust Center aclaran que no hay integración directa con Stripe y que Polar procesa los pagos con Stripe; Kobudo no necesita API keys, productos ni webhooks de Stripe.
- El Trust Center básico declara la lectura de repo por el agente, que solo se envía contexto mínimo al LLM, que no se persiste código/índice/diffs/prompts/respuestas y las condiciones de no-entrenamiento/ZDR de los proveedores cuando estén verificadas y activas.
- **Excepción dev-only de staging (no producción):** para construir/probar con el repo fixture sintético puede usarse un proveedor LLM dev-only (`LLM_PROVIDER=openrouter_dev`) según ADR-0008; no recibe datos de clientes, no es subencargado de producción, no se publica en el Trust Center y la config de producción debe rechazarlo. El Trust Center y la lista de subencargados de producción no cambian por esta excepción; si algún día se usara en producción, requiere ADR y actualización del Trust Center.
- **Fricción de instalación por permisos (eventos anónimos agregados):** se miden solo agregados server-side, sin cookies, PII, identificadores de GitHub ni IDs que correlacionen personas:
  - `permissions_viewed`: se emite al renderizar/vista de la pantalla previa de permisos y privacidad.
  - `permission_help_opened`: se emite cuando el usuario abre explícitamente la ayuda o explicación de por qué se pide `contents: write`.
  - `install_redirected`: se emite al hacer clic en el enlace de instalación que redirige a GitHub.
  - `install_completed`: conteo agregado de instalación completada; corresponde al evento de embudo `app_install` ya definido en Slice 1 (sin renombrar el embudo) y puede incluir instalaciones orgánicas ajenas al flujo de permisos.
  - Son conteos de eventos, no personas únicas. `(install_redirected - install_completed) / install_redirected` es una estimación direccional de abandono, no una tasa exacta de conversión, y puede subestimarlo porque `install_completed` puede incluir instalaciones orgánicas.
  - Ventana rolling de 90 días desde el lanzamiento público (con analítica activa en Slice 7), evaluada en cortes mensuales, con muestra mínima de 100 vistas de permisos y 50 redirecciones a GitHub.
  - Señal material para abrir un ADR post-V1 de reevaluación de write opt-in o segunda App: `permission_help_opened / permissions_viewed >= 15%` o `(install_redirected - install_completed) / install_redirected >= 25%`. La señal solo dispara reevaluación; no cambia V1 ni implementa nada automáticamente.
  - Las definiciones de eventos y privacidad se registran en esta ADR; las specs de Slice 5a y Slice 7 implementan su emisión y evaluación.

## Considered Options

- PostHog Cloud US o reutilizar una cuenta US: descartado; se elige EU por privacidad y no se comparten datos ni claves entre regiones.
- Listar a Vercel como subencargado: descartado, no se usa en V1.
- Ocultar a Stripe: descartado; aunque la app no integra Stripe, el Trust Center debe explicar que Polar lo usa para procesar pagos.
- Listar OpenRouter free como subencargado de producción: descartado; solo es un proveedor dev-only de staging con fixtures sintéticos, fuera del camino de datos de clientes y del Trust Center.
- Agregar un nuevo subprocesador por la lectura de repo: descartado; Anthropic ya está listado y recibe únicamente contexto mínimo bajo las mismas condiciones de no-entrenamiento/ZDR.
- Medir fricción de permisos con cookies, IDs de flujo o identificadores de GitHub: descartado; solo se usan conteos agregados server-side y eventos anónimos sin PII.
- Tratar la resta de eventos agregados como tasa exacta de abandono: descartado; es una estimación direccional que puede subestimar el abandono porque la finalización puede incluir instalaciones orgánicas.

## Consequences

La analítica de Slice 7 no usa cookies ni PII y solo envía eventos anónimos server-side. La medición de fricción de permisos usa los eventos agregados, ventana y umbrales de esta ADR; una señal material solo abre una reevaluación post-V1 con ADR. El Trust Center y el DPA mantienen la lista de subencargados de producción actualizada; OpenAI queda condicional y el proveedor de email se agrega al elegirse. OpenRouter free dev-only queda fuera de esa lista y solo puede recibir fixtures sintéticos de staging. La lectura de repo por el agente no suma subprocesadores ni persistencia de código o índice. Polar sigue siendo la única integración de cobro de la app.
