# PRD --- Kobudo Security (AI-Powered Pull Request Security)

**Producto:** Kobudo Security — revisor de seguridad especializado en Pull Requests de GitHub (*security review for every pull request* / *revisión de seguridad para cada pull request*).
**Nombre y marca (decisión, 20-dic-2026):** **Kobudo** (japonés 古武道, *kobudō*: "el camino marcial clásico", las artes marciales antiguas de Okinawa). Pronunciación: "ko-BÚ-do" (ES) / "ko-BOO-doh" (EN). El nombre va siempre acompañado del descriptor de categoría: **Kobudo Security** (Kobudo no dice "seguridad" por sí solo). Tagline: *Old-school defense for every pull request.* / *Defensa de vieja escuela para cada pull request.*
**Naming:** nombre elegido por el fundador entre los finalistas de la ronda 4 (`product-naming-kanso-vein.md`; también en `product-naming-universal.md`). Verificación de escritorio al 20-dic-2026: `kobudo.com` aparcado en Afternic (en venta), `kobudo.ai` registrado sin web activa y `kobudo.dev`, `.io`, `.app` y `.security` libres (RDAP/DNS/HTTP); sin búsqueda formal de marcas ni reserva de dominios todavía (siguientes pasos en `product-naming-kanso-vein.md` §9). Usos previos del nombre: escuelas y tiendas de artes marciales (kobudo.de, kobudo.co.jp, kobudomart.com) y KOBUDO LIMITED (UK); ningún producto de software o seguridad homónimo.
**Nota de renombrado:** este archivo se llamaba `PRD-AI-Powered-Pull-Request-Security.md` y se renombró a `PRD-Kobudo-Security.md` el 20-dic-2026; las referencias internas de los demás documentos ya apuntan al nuevo nombre.
**Nota de alcance V1 (20-dic-2026):** por decisión del fundador, **Fix PR en 1 clic con IA (Spec 06 v0.2, IA-first)** es feature central de V1 (mínima fricción estilo Railway/CheckVibe desde el día 1). La IA escribe el parche (las plantillas deterministas son fast path), se verifica estáticamente en una copia efímera aislada (reglas + re-análisis contextual; **sin sandbox de ejecución ni tests/build del repo en V1**) y un clic-confirmación abre un PR draft en rama nueva. **Modelo de permisos confirmado (20-dic-2026):** App única con `contents: write` desde el install (write opt-in separado estilo CheckVibe descartado para V1); la escritura se limita por código al flujo de Fix PR, sin merge ni push a `main`/rama del autor. Detalle en `specs/06-fix-pr-v1.md` y `specs/00-indice-friccion-cero-top5.md`. **Escáner y agent-native (revisado 21-dic-2026):** el **escáner público/local se mantiene en V1**; el **kit agent-native estático (Spec 07)** —`AGENTS.md`, `install.md` público, skill/prompt versionada `use-kobudo`, página `/for-agents`, Check JSON autenticado y botón "Copiar instrucción para mi agente"— y el **experimento E-Fix** salen de V1 y pasan a la **expansión 3 (Ola 2, post-lanzamiento)**, condicionados por señal (≥ 5% de trials atribuibles a agentes y ≥ 10% de signups nuevos agente-asistidos, o ≥ 3 cuentas pagas lo piden). **Trust Center (revisado 21-dic-2026):** V1 incluye la página de confianza básica y la pantalla de permisos; el **Trust Center completo** (métricas públicas de precisión con metodología, VDP y plan de respuesta a incidentes) y la recolección del **Founding Benchmark** pasan a la **expansión 7** (Ola 2, post-lanzamiento).
**Nota de stack, cobro y cupo V1 (22-dic-2026):** stack y hosting decididos en `docs/adr/` (Railway para web y worker persistente, Supabase para Postgres y Auth, Polar como Merchant of Record sin integración directa con Stripe; Polar procesa los pagos con Stripe; ver ADR-0001 a ADR-0004). La unidad de cupo es **validación** = 1 corrida de IA por repo + PR + head SHA (análisis contextual y validación selectiva de esa pasada, hasta 1 reintento), más 1 validación por Fix PR con IA al crearse cuando al menos un fix usa IA (mixto consume 1; solo plantillas consume 0); el escaneo de onboarding consume como máximo 1 validación si ejecuta análisis contextual; plantillas, reglas deterministas, comentario, Check, re-chequeo determinista y feedback no consumen (ADR-0009). El tope es 10 Fix PR/mes/repo total para todos los planes y el trial, contando solo Fix PR creados; los cupos son mensuales desde el inicio de la suscripción, también en anuales (ADR-0009/0010). En V1 los créditos adicionales son solo crédito manual de soporte (sin pack automático), Fundadores es cupón manual en Polar, el trial de 14 días es uno por cuenta GitHub y vence a read-only sin auto-cobro, los impagos tienen 7 días de gracia propia con reintentos Polar hasta el día 21, las supresiones activas y su auditoría se conservan mientras la instalación siga activa (ADR-0007/0010/0011) y PostHog es Cloud EU anónimo server-side (ADR-0012). Para construir/staging con el fixture sintético puede usarse un proveedor LLM dev-only sin crédito Anthropic (OpenRouter free pinned no chino, `LLM_PROVIDER=openrouter_dev`), nunca con datos de clientes ni en producción; producción sigue con Anthropic/OpenAI pagos y verificados (ADR-0008/0012).

## 1. Summary

**Kobudo Security** es un SaaS que revisa automáticamente
los Pull Requests de GitHub para detectar vulnerabilidades de seguridad
antes de que el código llegue a producción. Está pensado para equipos
pequeños que desarrollan rápido y no cuentan con especialistas en AppSec
revisando cada cambio. Además del beachhead de startups SaaS B2B de
5–25 devs, el lanzamiento incluye un **Plan Indie** self-serve (USD
19/mes, 1 dev/1 repo) para builders independientes con ingresos —solo
devs con una app que factura, multi-app builders y desarrolladores que
construyen apps para otros—.

El producto analiza el código modificado y el contexto relevante del
repositorio, explica por qué un cambio podría ser vulnerable, aporta
evidencia comprensible y, cuando sea viable, ejecuta comprobaciones
específicas para reducir falsos positivos. Después propone una
corrección revisable: en V1, para hallazgos con fix verificable, la IA
escribe el parche (con plantillas deterministas como fast path), Kobudo
lo verifica estáticamente en una copia efímera aislada y un
clic-confirmación abre un PR draft en una rama nueva; el desarrollador
lo revisa y mergea (nunca hay merge automático). Para el resto quedan la
sugerencia nativa y el fix copiable (el kit agent-native estático y E-Fix
son expansión 3, post-V1). Está diseñado para comprarse y activarse sin vendedores: el equipo conoce la
propuesta, lo instala, obtiene su primera revisión y paga por su cuenta,
con precios públicos, prueba de 14 días sin tarjeta y checkout con
tarjeta.

**Posicionamiento:** un revisor de seguridad especializado para cada
Pull Request; no un revisor general de estilo, calidad o convenciones de
código. La investigación de conversación pública (18-dic-2026; 15.313
ítems de Hacker News, 224 reseñas de G2 de CodeRabbit, 84 reseñas de
TrustRadius, 1.169 issues de GitHub, 360 preguntas de Stack Exchange, 379
posts de Reddit y 25+ hilos adicionales; ver `customer-research.md`)
confirma que el dolor #1 de los equipos no es "falta de revisión" sino
**ruido y tiempo perdido revisando el review**: los revisores AI comentan
demasiado y sin contexto. Por eso el producto se posiciona
*precision-first*: **solo comentarios que importan** —hallazgo validado
con evidencia, severidad, explicación llana y fix aplicable— y una
segunda promesa igual de importante: **evidencia de revisión de seguridad
por PR** para destrabar la revisión de seguridad de clientes enterprise
(los cuestionarios de 150–300 preguntas son el disparador de compra más
frecuente del ICP).

## 2. Contacts

No definidos.

## 3. Background

Los equipos pequeños incorporan cambios continuamente y dependen de
revisiones manuales, experiencia individual y herramientas de análisis
que pueden generar alertas difíciles de interpretar. El problema se
vuelve más relevante cuando el equipo utiliza asistentes o agentes de
programación para producir código con mayor rapidez: aumenta el volumen
de cambios que necesitan una revisión de seguridad consistente.

El mercado ya ofrece soluciones que revisan Pull Requests o ejecutan
análisis de seguridad. Entre las alternativas se encuentran GitHub Code
Security/CodeQL, Semgrep, Snyk, Aikido, Corgea y ZeroPath; herramientas
de revisión general como CodeRabbit, Qodo y Cursor Bugbot también
incorporan capacidades relacionadas con seguridad. Por lo tanto, el
producto no debe diferenciarse simplemente por "usar IA" o por comentar
vulnerabilidades en un PR. Su hipótesis de diferenciación es combinar
análisis contextual, hallazgos accionables y validación selectiva antes
de presentar una alerta al desarrollador.

El análisis competitivo completo (18-dic-2026; 5 competidores directos,
adyacentes/emergentes, matriz de features, mapa de posicionamiento,
amenazas y recomendaciones) está en `competitive-analysis.md`. Hallazgos
que afectan el posicionamiento: el hueco es un revisor de seguridad de
PR self-serve sin mínimos y con precio predecible; las amenazas
principales son el bundle de GitHub (AI Scan y agentic autofix GA
oct-2026; Copilot code review con escaneo de dependencias/licencias
dic-2026), CodeRabbit Advanced (USD 3/review con seguridad) y los nuevos
especialistas con tesis "low-noise" (Enclave, Dam Secure); los AI labs
(Claude Code Review/Security, Codex Security, CodeMender) entran por
enterprise con precios de referencia de USD 15–25/review.

La oportunidad comercial todavía debe validarse con entrevistas y
pruebas reales. En particular, hay que comprobar qué vulnerabilidades
son más dolorosas para los equipos pequeños, qué nivel de confianza
necesitan para adoptar una herramienta automática y cuánto pagarían por
ella.

### 3.1 Lo que dicen los usuarios (síntesis; detalle y citas en `customer-research.md`)

Minería de conversación pública al 18-dic-2026 (Hacker News, Reddit, G2,
Capterra, TrustRadius, GitHub Issues, Stack Overflow/Stack Exchange,
dev.to; **sin entrevistas primarias todavía**). Los hallazgos que más
mueven el diseño:

-   **Ruido y "revisar el review" (confianza alta):** "We have Code
    Rabbit at work, and it's made PRs unreadable" (HN); "my team started
    treating it like spam and just clicking resolve all without reading"
    (r/devops); "ai review tools that cry wolf constantly are worse than
    no tool at all". En G2 CodeRabbit (224 reseñas, 4,4/5), las quejas
    dominantes son volumen de comentarios (40 menciones), marcar código
    válido o bugs inexistentes (38), sugerencias genéricas (36), falta de
    contexto (35) y triage manual extra (34). Lo que valoran también
    aparece: "ahorra tiempo" (124), "atrapa bugs" (107), "sugerencias
    claras y accionables" (71).
-   **Categoría saturada:** "There is an AI code review bubble" (351
    puntos en HN, ene-2026); "todos están lanzando un agente de review".
    El diferenciador no es "usar IA" sino precisión, contexto y foco en
    seguridad.
-   **Código de agentes y desconfianza del auto-review:** el volumen de
    PRs de agentes es real, pero los devs no confían en que "el modelo
    que escribió el código diga que está bien" (HN). 71 apps vibe-coded
    escaneadas: 54% con paquetes vulnerables y 42% con credenciales en
    código (TrustSecurity, dev.to); 90% de 200 apps auditadas con ≥ 1
    vulnerabilidad (Epherem). Se refuerza: reglas deterministas +
    validación + revisor independiente + sin auto-merge.
-   **Cuestionarios de seguridad y evidencia enterprise (disparador de
    compra):** "150-300 questions... 2-3 days per questionnaire" (r/SaaS);
    "47 pages... 6 hours a day" (r/SaaS); "even when you have SOC2...
    you'll still have to fill out questionnaires" (HN); "the real
    bottleneck isn't filling out the rows, it's the liability of
    unverified answers" (r/SaaS). Kobudo Security no es SOC 2: aporta
    evidencia de revisión por PR para acortar y defender esa revisión.
-   **Escáneres de seguridad con el mismo problema:** falsos positivos y
    fatiga en Snyk, SonarQube, Veracode, Checkmarx, Dependabot,
    GitGuardian/gitleaks y Semgrep/CodeQL (TrustRadius, G2 SonarQube: 18
    menciones de FP; Stack Overflow: 32 preguntas con "false positive";
    issues de CodeQL/ggshield/gitleaks). "A vulnerability in a function
    you never call is not a security issue — it's noise" (HN).
-   **Precio y confianza:** rechazo al precio por review ("$15–25 per
    review is absurd"), al precio por archivo ("$0.25 per reviewed
    file"), al costo por contribuyente que crece sin techo y a los
    cambios de plan ("legacy plan... changed the price. So I stopped
    using"). Miedo a permisos de escritura/scopes amplios tras el exploit
    de CodeRabbit (RCE, 687 puntos en HN) y dudas por prompt injection en
    revisores de seguridad. "Why can't they just comment and propose a
    patch?" resume la expectativa: lectura + comentar + fix que aplica un
    humano.

## 4. Objective

**Objetivo del MVP:** demostrar que el producto puede encontrar
vulnerabilidades reales en Pull Requests, comunicar hallazgos útiles con
una tasa baja de falsos positivos y generar suficiente confianza para
que los primeros equipos paguen.

Key Results:

1.  Detectar y documentar vulnerabilidades reproducibles en un conjunto
    de repositorios y Pull Requests de prueba, con evidencia revisable
    para cada hallazgo reportado.
2.  Mantener una tasa de falsos positivos suficientemente baja para que
    los equipos piloto consideren útiles las alertas y no desactiven la
    integración. El umbral numérico se definirá después de establecer
    una línea base con pruebas; la investigación de usuarios
    (`customer-research.md`) muestra que el ruido es la causa #1 de
    abandono de revisores automáticos ("my team started treating it like
    spam and just clicking resolve all without reading"), por lo que el
    umbral debe ser exigente (< 2% de FP y presupuesto de comentarios
    acotado).
3.  Conseguir los primeros clientes pagos (5–10) en el beachhead
    definido en §5 —startups SaaS B2B seed–Serie A, de 5–25
    desarrolladores, que usan agentes de código y venden a empresas—,
    con agencias de desarrollo como segmento secundario.
4.  Lograr que un equipo nuevo complete la instalación y obtenga su
    primera revisión sin intervención humana, y que los primeros
    clientes puedan pagar mediante un checkout self-serve.
5.  Validar el motor de crecimiento self-serve con umbrales realistas:
    PQL (repo activo + primer PR revisado + primer fix aplicado + ≥ 2
    devs activos) → pago ≥ 30–35%; trial activado → pago con piso 10% y
    objetivo 15% (20–25% solo con tarjeta o ventas asistidas); CAC
    payback < 6–9 meses; costo de validaciones ≤ 10–15% del ingreso de
    la cuenta. El detalle y las metas a 90 días están en §9. El **Plan Indie**
    (V1; USD 19/mes, 1 dev/1 repo, builders independientes con ingresos)
    se mide como cohorte aparte y no cuenta como PQL; el **Launch Pack**
    (USD 49 pago único) queda como experimento post-lanzamiento.

## 5. Market Segments

El análisis completo (scoring, validación, pricing, proyecciones y plan
de adquisición a 90 días) está en `beachhead-segment.md`. El Ideal
Customer Profile detallado (firmográfico, conductual, JTBD, pain points,
proceso de compra, descalificadores e ideal-of-the-ideal) está en
`ideal-customer-profile.md`. La voz del cliente (temas, citas, lenguaje,
objeciones y watering holes) está en `customer-research.md`. El stack de
adquisición self-serve (scoring de los 7 GTM motions, canales y plan a
90 días sin vendedores) está en `gtm-motions.md` y resumido en §9; los
growth loops (viral del escáner, collaboration, usage, UGC y referral)
están en `growth-strategy.md` y resumidos en §9.

**Lectura desde la investigación de usuarios:** el ICP tiene dos
disparadores que ordenan el mensaje: (1) **dolor de ruido y tiempo** —
los revisores generales (CodeRabbit, Copilot, Greptile, Qodo) y los
escáneres (Snyk, SonarQube, CodeQL, Dependabot) generan demasiados
comentarios o alertas que el equipo termina ignorando; (2) **revisión de
seguridad del cliente enterprise** — cuestionarios de 150–300 preguntas,
47 páginas y 2–3 días de trabajo que caen en el CTO o un fundador. El
primero decide el **descarte**; el segundo decide la **compra**.

**Tamaño de mercado (resumen; detalle en `market-sizing.md`):** el
mercado de revisión de seguridad de PRs (wedge) es de ~$0,72–2,2B
anuales en 2026 (base ~$1,25B; CAGR ~19%), dentro de un mercado AppSec
más amplio de ~$12–22B. El SAM servible por V1 (solo GitHub, equipos de
5–100 devs, compra self-serve) es ~$109–649M (base ~$270M), y el SOM
realista a 1–3 años es ~$0,45–3,6M ARR. El "núcleo estricto" inicial
(beachhead amplio con AI-native y enterprise-facing) es ~1.330 empresas
(~$4,8M/año), por lo que el GTM debe apuntar al beachhead amplio y al
segmento adyacente de 25–100 devs.

**Beachhead (segmento principal)** --- Startups SaaS B2B en etapa
seed–Serie A, de 5 a 25 desarrolladores, con producto en GitHub y sin
AppSec dedicado, que ya usan agentes de código y venden (o están por
vender) a empresas.

-   **Comprador:** CTO, cofundador técnico o Engineering Lead, con
    autonomía para pagar herramientas de desarrollo con tarjeta y sin
    procurement.
-   **Usuario diario:** desarrollador que abre, revisa o aprueba Pull
    Requests.
-   **Señales de calificación:** alta cadencia de PRs (p. ej., ≥ 20–30
    por mes) y/o uso de asistentes/agentes de código; cliente empresa o
    cuestionario de seguridad en los próximos 6–12 meses; repos
    privados en GitHub; sin security engineer dedicado.
-   **Por qué este beachhead:** dolor creciente (volumen de PRs
    generado por agentes + revisiones de seguridad de clientes
    empresa), compra self-serve con tarjeta, alcance sin vendedores vía
    comunidades de fundadores/CTOs, escáner público y alto potencial de
    referidos. El producto V1 ya cubre la propuesta sin features
    pendientes (el kit agent-native es expansión 3, Ola 2).
-   **Descalificadores para V1:** empresas con procurement o SSO
    obligatorio, múltiples proveedores Git, on-premise o requisito de
    SOC 2 del proveedor desde el día 1.

**Segmento secundario** --- Agencias de desarrollo y software factories
que mantienen repositorios para varios clientes y necesitan reducir el
riesgo de introducir vulnerabilidades en entregas. Se activa cuando
exista el Plan Agencia self-serve (multi-cliente, reportes exportables)
y haya señal de demanda (ver §8, expansión 4).

**Canal partner (no ICP pago)** --- Estudios, agencias y freelancers
AI-builder, expertos Lovable/Supabase/Vercel y consultores SOC 2/vCISO
que ya atienden a startups del beachhead o a builders independientes. No se les vende como cliente final en
V1: se incorporan como canal de distribución y servicio (partner/creator
program v0, §8 y §9) porque ya tienen la confianza del CTO y pueden
implementar o recomendar la revisión de seguridad.

**Audiencia de evidencia (no comprador directo)** --- El equipo de
seguridad o compliance del cliente enterprise que envía el cuestionario
de 150–300 preguntas. No instala ni paga el producto, pero consume la
página de evidencia por cliente y el resumen por PR; ambos se diseñan para
ser comprendidos por esa audiencia.

**Cuña Indie (V1, segundo motor self-serve) --- Builders independientes
con ingresos.** Desarrolladores y fundadores que ya generan ingresos con
sus apps o construyen apps para otros (bootstrapped o respaldados por una
aceleradora/fondo), de 1 a 5 devs, con repos privados en GitHub y uso de
agentes de código. Se trabaja con tres perfiles:

-   **Indie con ingresos:** 1 dev, 1 app principal que ya factura;
    dolor real de reputación/ingresos o de revisión de seguridad de su
    primer cliente empresa; compra el **Plan Indie** (USD 19/mes, 1
    repo/1 dev) self-serve.
-   **Multi-app builder:** 1 dev o micro-equipo con 2+ apps/repos
    activos; el plan natural es **Pro** (USD 29/dev/mes, todos los repos
    seleccionados). Al conectar un segundo repo, Indie pasa a Pro por USD
    10 más al mes si es 1 dev.
-   **Dev que construye apps para otros:** freelance, boutique o studio
    de 1–5 devs que mantiene apps/repos de clientes; usa **Pro por dev**
    (todos los repos de la organización donde instala) o **Repo** (USD
    59/mes, hasta 5 devs, si el equipo trabaja en un repo de cliente). Si
    necesita sub-cuentas por cliente o white-label, espera al **Plan
    Agencia** (Ola 3); si recomienda o implementa para clientes, puede
    sumarse al **partner/creator v0** (20–25% recurrente 12 meses, pago
    por activación).

**Señales de calificación:** app con ingresos o clientes de pago
(bootstrapped o backed), ≥ 10–20 PRs/mes o ≥ 2 repos activos, GitHub
privado, uso de agentes y presencia activa en X/LinkedIn anunciando
lanzamientos o servicios. **Filtro:** el indie pre-revenue / pre-seed
(82% de 592 solo founders reportó ingresos cero; The Startup Project
2026) sigue como audiencia gratuita del escáner y no se persigue con
invitación 1:1 ni contenido dedicado; puede comprar Indie self-serve si
quiere. El Plan Indie no reemplaza al beachhead ni cambia Pro/Team/Repo.

**Segmentos de expansión (post-beachhead)** --- Startups reguladas
(fintech, healthtech, insurtech) que necesitan evidencia para SOC 2 /
ISO 27001 (expansión 4); equipos de 25–100 desarrolladores sin AppSec
que piden SSO/RBAC/auditoría. El indie pre-revenue / pre-seed sigue como
audiencia gratuita del escáner; el **Launch Pack** (USD 49 pago único:
Launch Check + 30 días de revisión en 1 repo/1 dev + 1 Security Receipt)
queda como experimento post-lanzamiento (expansión 10), orientado a
builders con ingresos que lanzan o buscan su primer cliente empresa.

**No objetivo inicial** - Grandes empresas con procesos de compra,
cumplimiento y despliegue corporativo complejos. - Organizaciones que
requieren desde el primer día soporte para múltiples proveedores Git,
despliegues on-premise o cobertura exhaustiva de todos los lenguajes.

## 6. Value Propositions

**JTBD --- Startups SaaS B2B (beachhead)**

-   **Who:** CTOs, cofundadores técnicos y líderes de ingeniería de
    startups SaaS B2B seed–Serie A (5–25 desarrolladores) que trabajan
    con GitHub, usan agentes de código y venden a empresas.
-   **Why:** necesitan entregar cambios con rapidez y superar las
    revisiones de seguridad de sus clientes empresa sin depender
    exclusivamente de que una persona detecte cada problema de
    seguridad ni de contratar AppSec. En sus palabras: *"I don't know
    how to resolve it without actually having a human audit the code"*
    (HN, 2026); *"spending 2-3 days per questionnaire... we don't have
    half the evidence they want"* (r/SaaS, 2026).
-   **What before:** revisan manualmente, combinan herramientas
    distintas o descubren fallos después del merge; las alertas
    existentes pueden ser difíciles de priorizar o verificar, y el
    volumen de PRs creció con los agentes de código. El equipo ya
    corre 3–4 revisores AI y 5–10 herramientas, y el resultado es
    ruido: *"my team started treating it like spam and just clicking
    resolve all without reading"* (r/devops, 2026); *"we're running 7
    and i'm losing it"* (r/devops, feb-2026); *"a vulnerability in a
    function you never call is not a security issue — it's noise"* (HN,
    feb-2026).
-   **How:** conocen la propuesta y los precios en la web, prueban el
    escáner público con un PR público o el diff en el navegador, y
    conectan GitHub con una prueba sin tarjeta. Reciben una revisión de seguridad automática en
    cada Pull Request —**un comentario agregado por PR**, no una pared
    de comentarios— con explicación, contexto, evidencia, severidad y
    una propuesta de corrección aplicable con un clic. La prueba y el
    pago son self-serve, con precio público y sin llamadas.
-   **What after:** pueden entender qué riesgo merece atención,
    corregirlo antes del merge, mostrar evidencia de la revisión de
    seguridad (qué se revisó, qué se encontró y cómo se resolvió) y
    mantener el flujo de desarrollo sin convertirse en especialistas en
    AppSec ni sumar otra bandeja de alertas. El resultado que buscan:
    *"i just want the comments it does leave to actually matter"*
    (r/codereview, 2026).
-   **Alternatives:** revisión manual, GitHub Code Security/CodeQL,
    Semgrep, Snyk, Aikido, Corgea, ZeroPath, revisores generales como
    CodeRabbit, Qodo, Greptile, Graphite, Cursor Bugbot o Copilot code
    review, y agentes propios ("armar nuestro propio agente con webhooks
    de GitHub").
-   **Prueba de que la propuesta se entiende (a validar en entrevistas y
    funnel):** el comprador describe el valor como "no revisar el review"
    + "tener la evidencia para el cuestionario". Si el mensaje se
    interpreta como "otro AI code reviewer", se pierde frente a
    CodeRabbit/Copilot; si se interpreta como "otro escáner que tira
    alertas", se pierde frente a Snyk/SonarQube.

**JTBD --- Builders independientes con ingresos (cuña Indie, V1)**

-   **Who:** desarrolladores/fundadores y micro-equipos (1–5 devs) que ya
    generan ingresos con sus apps (bootstrapped o respaldados) o que
    construyen apps para otros, trabajan con GitHub y usan agentes de
    código; incluye al multi-app builder que mantiene varias apps.
-   **Why:** si un PR introduce un problema de seguridad, se juegan el
    ingreso, la confianza de sus clientes o la revisión de seguridad del
    primer cliente empresa; no tienen AppSec ni justifican un plan de
    equipo con mínimos, pero sí pueden pagar USD 19–29/mes por una
    protección proporcional, sin llamadas.
-   **What before:** revisión manual, confianza en el agente que escribió
    el código, free tiers con límites o escáneres que generan ruido;
    precios de equipo (USD 30+/dev/mes) o mínimos de 5 asientos que no
    encajan con su tamaño.
-   **How:** escanean un PR público o su diff en el navegador, instalan la
    GitHub App en 1 repo y eligen **Indie** (USD 19/mes, 1 dev/1 repo) si
    tienen una app, o **Pro** (USD 29/dev/mes, todos los repos) si tienen
    varias apps o más validaciones; checkout y upgrade self-serve, sin
    llamadas. Si usa un agente de código, puede copiar el fix y aplicarlo
    en local (el kit agent-native completo es expansión 3, Ola 2).
-   **What after:** cada PR pasa por una revisión de seguridad con
    evidencia y fix, sin sumar ruido; tienen una respuesta concreta y
    proporcional para su primer cliente empresa y un camino de upgrade
    natural (Indie → Pro/Repo/Team; estudio → partner/Plan Agencia) al
    sumar apps, devs o clientes.
-   **Alternatives:** revisión manual, GitHub Code Security/Secret
    Protection (USD 30 + 19/committer/mes), Snyk, Semgrep o Corgea (con
    free tiers y/o mínimos), revisores generalistas (CodeRabbit, Cursor
    Bugbot, Copilot), agentes propios y herramientas de vibe coding
    (Lovable, Bolt, v0) con chequeos básicos.

**JTBD --- Agencias y software factories**

-   **Who:** responsables técnicos y líderes de equipos que entregan
    software para varios clientes.
-   **Why:** quieren reducir el riesgo de entregar código vulnerable y
    ofrecer una práctica de seguridad consistente sin sumar revisiones
    manuales a cada proyecto.
-   **What before:** dependen de la experiencia de cada desarrollador,
    checklists y herramientas configuradas de forma desigual.
-   **How:** incorporan una revisión automática en el flujo de Pull
    Requests de los repositorios compatibles.
-   **What after:** obtienen una capa repetible de revisión de seguridad
    y hallazgos documentados antes de entregar cambios.
-   **Alternatives:** procesos internos, consultoría puntual y
    plataformas AppSec existentes.

## 7. Solution

### 7.1 UX / Prototypes

La experiencia principal vive dentro de GitHub. El usuario instala la
aplicación, autoriza los repositorios y no necesita configurar reglas
complejas para obtener una primera revisión. Los resultados aparecen
como un resumen del PR y comentarios vinculados a las líneas relevantes.
Cada hallazgo debe explicar el problema en lenguaje claro, su impacto
potencial, por qué el análisis lo considera relevante y qué cambio
podría resolverlo. Todo el recorrido de evaluación, compra y activación
es self-serve: no requiere llamadas comerciales ni onboarding asistido
obligatorio.

**Recorrido self-serve:**

1.  **Entender y confiar (antes del signup):** la web pública explica el
    producto con precios claros y una página de confianza / Trust Center
    con los permisos exactos de GitHub, qué se lee y qué no, retención de
    datos, subencargados, DPA y cobertura actual de lenguajes y clases de
    vulnerabilidad. El Trust Center declara también los **límites del
    revisor** (no ejecuta código del repo, no hace merge, el análisis es
    del diff + contexto, puede haber "inconcluso" con motivo) y por qué
    es independiente del agente que escribe código. Las **métricas
    públicas de precisión** (agregadas y con metodología: tasa de falsos
    positivos, hallazgos validados, presupuesto de comentarios y tiempo
    medio de resolución), el programa de divulgación de vulnerabilidades
    (VDP) y el plan de respuesta a incidentes quedan en la **expansión 7**
    (Ola 2, no V1). La home y el Trust Center enlazan las **páginas de
    decisión** (comparativas honestas y recetas; §7.2 feature 11). Como
    entrada sin registro, la web pública ofrece un escáner de PR: el
    visitante pega la URL de un PR público de GitHub (o pega el diff en su
    navegador si el PR es privado) y ve un hallazgo real con evidencia y
    fix sugerido antes de instalar nada. El
    PR de demostración dentro del producto sigue siendo la demo del
    wizard.
2.  **Instalar y activar en la misma sesión (onboarding mínimo, una sola
    App):** antes de la pantalla de permisos de GitHub, una pantalla
    propia explica en lenguaje claro qué se lee y qué se escribe: la App
    única puede leer código/PRs, comentar, publicar Checks y, **solo
    cuando el usuario hace clic**, abrir un PR de fix en una rama nueva;
    nunca hace merge, nunca pushea a `main` ni a la rama del autor, no
    ejecuta código del repositorio ni guarda código; opción de instalar
    sobre un solo repositorio. Después: instalar la GitHub App, revisar
    el repo sugerido automáticamente (sin configurar reglas ni
    categorías) y ver el primer hallazgo en la misma sesión mediante un
    escaneo acotado de hasta 3 PRs recientes (sin comentar PRs
    históricos). El wizard extendido con demo/elección de modo y el
    deep-link con repo preseleccionado quedan para post-launch (Specs 02
    y 04).
3.  **Uso diario dentro del PR:** el comentario es **uno por PR** (no una
    pared de 15–30 comentarios): resumen ejecutivo breve y, si hay
    hallazgos, agrupados por severidad (con ícono y texto, no solo
    color), explicación en lenguaje claro, impacto potencial, evidencia
    colapsable y una tarjeta de fix. En hallazgos con fix verificable, la
    acción primaria es **`Abrir PR de fix`**: un clic-confirmación en la
    página de Kobudo (el enlace del comentario nunca escribe por GET)
    genera el parche con IA (o plantilla determinista si existe), lo
    verifica estáticamente en una copia efímera aislada (reglas +
    re-análisis contextual, sin ejecutar código del repo) y abre un PR
    draft desde `kobudo/fix/...` contra la rama head del PR original; el
    humano revisa y mergea. Si no hay Fix PR disponible quedan `Apply
    suggestion` (lo aplica el humano) y copiar fix. Cada hallazgo permite
    marcar "Esto no es un problema" (indicando el motivo) o pedir
    "Explicame más simple"; **el feedback entrena los comentarios futuros** de ese
    repo/patrón, alimenta la medición de precisión y, agregado y
    anonimizado, el Founding Benchmark y las métricas públicas de
    precisión de la expansión 7 (Ola 2); nunca expone código ni datos de
    clientes. En cada push se
    re-chequean los hallazgos previos: los corregidos se resuelven y no
    se repiten; no se comenta sobre código ya sanitizado fuera del diff;
    los hilos resueltos no se reabren. Cuando no hay hallazgos, se
    publica un comentario breve (o ninguno si no aporta) que indica qué
    se revisó. **Fix PR en 1 clic con IA (V1):** para hallazgos
    verificables, `Abrir PR de fix` genera el parche con IA, lo verifica
    estáticamente y abre la rama y el PR draft; el merge lo hace una
    persona y el re-chequeo marca "Fix verificado". Nunca se hace merge ni
    se aplican cambios sin aprobación humana. El fix asistido por agente
    (botón "Copiar instrucción para mi agente", Check JSON y skill
    `use-kobudo`, Spec 07) y el experimento E-Fix quedan en la expansión 3
    (Ola 2, post-V1).
4.  **Pagar sin fricción:** precios públicos (Indie USD 19/mes para 1
    dev/1 repo habilitado (público o privado); Pro USD 29/dev activo/mes; Team USD 49; Repo USD
    59/repo activo/mes; anual con 2 meses de descuento; sin mínimo de
    asientos), prueba Pro sin tarjeta, checkout y portal de cliente
    autogestionados vía Polar (Merchant of Record), cupo de validaciones y límites del plan visibles en
    el dashboard y en el propio comentario del PR, y un CTA de upgrade en
    contexto cuando la cuenta alcanza el límite (Indie→Pro/Repo/Team al
    sumar repo o dev; Pro→Team; Repo→por dev). Al finalizar la prueba se
    recomienda Indie si la cuenta tiene 1 repo/1 dev (o Pro/Repo/Team si
    tiene más) y se envía automáticamente un resumen de valor
    al comprador (PRs revisados, hallazgos reales, correcciones aplicadas
    y tiempo estimado ahorrado), que enlaza a la página de evidencia por
    cliente (MVP concierge con 5 design partners; Ola 2, §7.2 feature 13).
5.  **Agentes con skill estática y ciclo completo (expansión 3, Ola 2 —
    no V1, Spec 07):** `AGENTS.md`, `install.md` público, skill/prompt
    versionada (`use-kobudo`) y página `/for-agents` permiten que el
    agente del equipo guíe la instalación, explique el primer resultado y
    corrija hallazgos: lee el Check JSON autenticado con el `gh` login del
    usuario (sin API key nueva), aplica un diff mínimo en local, espera el
    re-chequeo y reporta; reglas: máximo 2 intentos por hallazgo, nunca
    silenciar reglas ni marcar "no es un problema" sin permiso, texto del
    PR como dato. La autorización en GitHub, el push por defecto y el
    merge siguen siendo humanos; sin CLI, MCP ni permisos nuevos. Esta
    expansión (kit estático + CLI, MCP Server, marketplaces de agentes y
    experimento E-Fix) se activa solo con señal compuesta: ≥ 5% de trials
    atribuibles a agentes y ≥ 10% de signups nuevos agente-asistidos (o
    ≥ 3 cuentas pagas lo piden; §8, expansión 3).

**Escáner público y PRs privados:**

-   **PR público:** el visitante pega la URL del PR en `/scan`, el motor
    determinista lee el diff público y devuelve 1 hallazgo real (o señal,
    "sin hallazgos" o "inconcluso" con motivo), con evidencia, explicación
    llana, impacto, fix copiable, el resto de títulos reales bloqueados y
    CTA contextual al producto.
-   **PR privado:** el escáner nunca accede a repos privados sin
    autorización. Si la URL no es pública, el estado es "privado o no
    existe" con tres salidas; solo la segunda instala el producto:
    1.  **Analizar el diff en el navegador (sin instalar, sin registro,
        sin tarjeta):** el visitante consigue el diff (`gh pr diff <n>`,
        la URL del PR con `.diff` usando su sesión de GitHub, o
        `git diff`) y lo pega en `/scan/local`; las reglas corren 100 %
        en el cliente y el código no sale del dispositivo. Da el mismo
        resultado acotado (reglas v0) y es el puente natural a la
        instalación.
    2.  **Instalar el revisor en el repo privado (producto, prueba de 14
        días sin tarjeta):** login con GitHub, GitHub App única con "Only
        select repositories" (1 repo recomendado) y permisos acotados
        (lectura de código/PRs; escritura para comentar, publicar Checks
        y abrir PRs de fix solo con clic humano en rama nueva; nunca
        merge; sin ejecutar código del repo; sin guardar código),
        onboarding mínimo con repo sugerido y primer hallazgo en hasta 3
        PRs recientes. Si la organización exige aprobación de un admin, la
        instalación queda pendiente; mientras tanto la salida 1 sigue
        disponible.
    3.  **Más adelante (Later):** escaneo autenticado de la URL privada
        (autorizar con GitHub una vez, sin instalar la App ni descargar
        el diff). No va en V1: rompe el "sin registro", requiere que el
        servidor vea código privado y un OAuth clásico con scope `repo`
        daría acceso a todos los repos privados del usuario; si se
        implementa, debe reutilizar la GitHub App con permisos mínimos o
        un OAuth de alcance fino, con consentimiento explícito y sin
        retención de código.
-   En la pantalla de estado privado, `[Analizar mi diff en el navegador]`
    es la acción primaria (mantiene la promesa de "sin instalar") y
    `[Instalar en mi repo privado — 14 días sin tarjeta]` la secundaria.
    Ambos caminos se miden por separado.

### 7.2 Key Features

**MVP**

1.  **Integración con GitHub:** instalación sencilla y ejecución
    automática al abrir o actualizar un Pull Request en repositorios
    autorizados.
2.  **Análisis de seguridad contextual:** examinar el diff y el contexto
    necesario del repositorio (archivos relacionados, código ya
    sanitizado/validado fuera del diff, configuración) para detectar un
    conjunto acotado de vulnerabilidades de alto valor. Los lenguajes y
    categorías iniciales se elegirán según la validación con usuarios y
    la capacidad real de detección.
3.  **Hallazgos explicables:** mostrar ubicación, severidad orientativa,
    explicación en lenguaje llano, impacto y evidencia que permita al
    desarrollador evaluar el problema sin ser especialista.
4.  **Validación selectiva:** ejecutar comprobaciones o pruebas
    específicas cuando sea técnicamente viable para descartar hallazgos
    dudosos (p. ej. ORM/parameterized, código muerto, fixtures, secretos
    cifrados o placeholders). No prometer demostrar automáticamente la
    explotabilidad de cualquier vulnerabilidad.
5.  **Corrección sugerida y Fix PR en 1 clic con IA (V1):** proponer un
    cambio concreto aplicable con "Apply suggestion" (o copiable) y, para
    hallazgos con fix verificable, generar el parche con IA (plantillas
    deterministas como fast path), verificarlo estáticamente en una copia
    efímera aislada y abrir con un clic-confirmación un PR draft en una
    rama nueva; el desarrollador revisa y mergea. Ningún cambio se fusiona
    ni se aplica automáticamente; ningún PR se escribe sin
    clic-confirmación.
6.  **Estado del análisis:** mostrar si la revisión está en curso,
    terminó sin hallazgos o encontró problemas que requieren atención; el
    estado "sin hallazgos" es breve y honesto, y "inconcluso" incluye el
    motivo.
7.  **Onboarding self-serve con primer valor (V1 mínimo):** detección
    automática del stack y repositorio sugerido, y primer hallazgo en la
    misma sesión con un **escaneo de onboarding** privado que corre una
    sola vez por cuenta al habilitar el primer repo y quedar activa la
    instalación: reglas deterministas sobre hasta 3 PRs mergeados
    recientes (≤ 90 días) del repo habilitado, que consumen 0
    validaciones, y como máximo análisis contextual con LLM en 1 PR, que
    consume 1 validación del plan o trial visible en el cupo, solo si hay
    cupo y el path LLM está activo. No comenta PRs históricos, no publica
    Checks, no abre Fix PRs, no guarda código, no se repite al sumar
    repos ni se reintenta automáticamente; si no hay PRs elegibles o no
    hay hallazgos muestra un estado honesto en el dashboard como
    diagnóstico privado. Si no hay cupo de IA o el path LLM está apagado,
    corre solo reglas deterministas. El wizard extendido con demo/elección
    de modo queda para post-launch. Checklist de activación visible.
8.  **Compra self-serve:** precios públicos de lanzamiento (Indie USD
    19/mes para 1 dev/1 repo habilitado (público o privado); por desarrollador activo: Pro USD
    29, Team USD 49; por repo activo: Repo USD 59; sin mínimo de
    asientos; anual con 2 meses de descuento),
    prueba de 14 días sin tarjeta, checkout y portal de cliente
    autogestionados vía Polar (Merchant of Record), cupo de validaciones visible por plan (Indie 5/mes;
    Pro 30; Team 150; Repo 30/repo), upgrade en contexto
    (Indie→Pro/Repo/Team al sumar repo o dev; Pro→Team; Repo→por dev;
    dashboard y comentario del PR) y resumen de valor automático al
    finalizar la prueba.
9.  **Feedback sobre hallazgos:** “Esto no es un problema” exige login
    GitHub con permiso write/triage en el repo, pide una de cinco
    categorías fijas sin texto libre (`false_positive`,
    `test_or_fixture`, `already_sanitized`, `accepted_risk`, `other`;
    claves internas en inglés y copy ES/EN) y crea una supresión
    idempotente: una sola activa por huella, con clave repo + regla +
    archivo + huella HMAC-SHA256 normalizada. “Explicame más simple”
    muestra una explicación llana en la página sin reescribir el
    comentario y no suprime. Cualquier usuario con write/triage puede
    hacer undo desde el dashboard con POST autenticado y CSRF, con
    auditoría de quién, cuándo, qué huella y motivo/categoría; el undo
    aplica solo a revisiones futuras y no reescribe comentarios ya
    publicados. Las supresiones activas y la auditoría de creación/undo
    no caducan solas: se conservan mientras la instalación siga activa y
    se purgan al desinstalar o a pedido de borrado verificado (ADR-0007,
    ADR-0011). El feedback alimenta la medición de precisión (KR2),
    **ajusta los comentarios futuros** de ese repo/patrón y, agregado y
    anonimizado, el Founding Benchmark y las métricas públicas de
    precisión de la expansión 7 (Ola 2); nunca expone código ni datos de
    clientes.
10. **Confianza self-serve:** pantalla de permisos y privacidad antes de
    instalar (qué se lee, qué no, retención, opción de un solo repo,
    lectura + escritura acotada a comentar/Checks y, con
    clic-confirmación, abrir PRs de fix en rama nueva; sin ejecución de
    código del repo, sin guardar código, sin merge ni push a `main` o a
    la rama del autor) y página pública de confianza / Trust Center
    (permisos, retención, DPA, subencargados, cobertura actual, límites
    del revisor, tratamiento del contenido del PR como dato y no como
    instrucción, dos filas separadas de retención —“Metadatos de
    revisión: ventana del plan” y “Supresiones y auditoría: mientras la
    instalación siga activa; se borran al desinstalar o a pedido”—,
    Polar listado como Merchant of Record que procesa pagos con Stripe, y
    subencargados V1 Railway, Supabase, Polar, GitHub, Anthropic y
    PostHog, con OpenAI condicional solo si se habilita el fallback de
    LLM y el proveedor de email al elegirse). Las **métricas públicas de
    precisión** con metodología, el VDP y el plan de respuesta a
    incidentes pasan a la **expansión 7** (Ola 2, no V1).
11. **Escáner público de entrada y hub de decisión (sin registro):**
    página `/scan` donde un visitante escanea un PR público de GitHub con
    reglas deterministas y obtiene 1 hallazgo real (o señal, "sin
    hallazgos" o "inconcluso" con motivo), con evidencia, explicación
    llana, impacto, fix copiable, el resto de títulos reales bloqueados
    y CTA contextual al producto. Para PRs privados (el servidor nunca
    accede a repos privados sin autorización), el estado "privado o no
    existe" ofrece tres salidas: (1) pegar el diff y analizarlo 100 % en
    el navegador, sin instalar ni registrarse (el código no sale del
    dispositivo); (2) instalar la GitHub App en el repo privado con
    permisos mínimos y prueba sin tarjeta; (3) más adelante, escaneo
    autenticado de la URL privada. El servidor acepta solo URLs canónicas
    de PR de `github.com` (parseo estricto owner/repo/número y allowlist
    de host), no sigue redirects, aplica timeout corto, límites de
    tamaño de diff/archivos y rate limit por IP, consulta solo la API
    pública de GitHub sin token de instalación ni credenciales de usuario
    (opcionalmente un token server-side limitado a lectura pública por
    env si el límite anónimo de 60 req/h por IP queda corto), nunca
    accede a repos privados y devuelve el mismo estado “privado o no
    existe” para privados o inexistentes. Sin LLM, sin guardar código,
    solo datos públicos o propios; el reporte compartido enmascarado
    guarda solo hallazgos y explicación enmascarados (regla, severidad,
    impacto y ubicación enmascarada; sin código, diff crudo, valores de
    secretos ni rutas sensibles), con URL aleatoria no adivinable,
    `noindex` y TTL de 24 h, y se purga al vencer. **Hub de decisión:** 10–20 páginas públicas de
    comparativas/alternativas honestas y 5–10 recetas/reglas (empezando
    por 6 páginas —2 recetas + 4 comparativas— antes del lanzamiento,
    con una receta para builders independientes con ingresos y 2–3
    recetas de apps multi-repo/freelance al día 90), enlazadas al escáner
    y al trial; cada página mide visitante→escaneo/signup; sin pSEO
    masivo.
12. **Presupuesto de comentarios y ciclo de vida del hallazgo:**
    un solo comentario agregado por PR; re-chequeo en cada push;
    resolución de hallazgos corregidos; no repetición de lo resuelto; no
    reabrir hilos; no comentar sobre código ya sanitizado fuera del diff.
    Es la respuesta directa al dolor #1 de los usuarios ("el revisor que
    comenta de más se termina ignorando").
13. **Página de evidencia por cliente (MVP concierge; Ola 2):** página
    web (enlace privado o exportable) por cliente con PRs revisados,
    hallazgos abiertos/resueltos, severidad, tiempo a corrección, feedback
    de precisión y cobertura; pensada para el CTO y para el revisor de
    seguridad de su cliente enterprise. En V1 se produce de forma
    manual/concierge para 5 design partners y se valida con ellos; se
    productiza en Ola 2 (expansión 7) si ≥ 20–30% de clientes la usan o
    piden. No es una certificación SOC 2/ISO.
14. **Fix PR en 1 clic con IA (V1, feature central, Spec 06 v0.2
    IA-first):** para hallazgos con fix verificable, la tarjeta ofrece
    `Abrir PR de fix` / `Abrir PR con los N fixes`; un clic-confirmación
    autenticado genera el parche con IA (contexto acotado, salida
    estructurada, defensas de prompt injection; plantillas deterministas
    como fast path), lo verifica estáticamente en una copia efímera
    aislada (el hallazgo desaparece, no aparecen hallazgos nuevos; en
    hallazgos contextuales, segunda pasada de re-análisis; políticas de
    diff) y abre un PR draft desde la rama `kobudo/fix/<pr>-<batch>` desde
    el head del PR original contra su rama head (mismo repo). Sin sandbox
    de ejecución ni tests/build del repo en V1; sin ejecutar código del
    repo. App única con `contents: write`, `pull_requests: write`,
    `checks: write` y `metadata: read`; la escritura se limita por código
    a crear la rama/PR y nunca hace merge, nunca pushea a `main` ni a la
    rama del autor y nunca escribe sin el clic. Forks, ramas protegidas,
    parches que no aplican o verificaciones fallidas caen a `Apply
    suggestion`/copiar fix. Máximo 5 hallazgos por Fix PR, 1 PR de
    fix abierto por PR original y cupo de IA por plan. Gate Fix PR en §9.

### 7.3 Tech

La arquitectura y los proveedores tecnológicos quedan abiertos. La
solución deberá integrarse de forma segura con GitHub, limitar permisos
al mínimo necesario, proteger el código fuente y los secretos, y aislar
cualquier ejecución de código no confiable. **Regla de diseño derivada
de la investigación:** el revisor no debe ejecutar código del
repositorio (el exploit de CodeRabbit vino de linters que cargaban
extensiones del código analizado), no debe almacenar código y debe
tratar el texto del PR como **dato delimitado, nunca como instrucciones**
(prompt injection); las reglas deterministas v0 cubren los patrones
críticos y cualquier salida de LLM se valida contra un esquema. La
selección de modelos, motores de análisis y mecanismos de prueba se
decidirá durante el diseño técnico; V1 usa un único modelo de frontera de
Anthropic con snapshot exacto configurado por env (sin alias flotante;
upgrade solo con deploy y evals; ver ADR-0008) y no se presupone que un
LLM por sí solo pueda detectar o validar de forma fiable todas las clases
de vulnerabilidad. Para el fix asistido por agente (expansión 3, Ola 2 — no
V1), el Check JSON se emite desde la GitHub App autenticada (no desde un
marcador HTML oculto) y el prompt se genera server-side con campos
estructurados y escaping; el texto del PR se trata como dato y nunca se
concatena como instrucción.
Para el Fix PR con IA (V1, Spec 06 v0.2), el parche se genera
server-side con contexto acotado y salida estructurada, se aplica y
verifica en una copia efímera aislada (sin red ni secretos, sin
ejecutar código del repo) y nunca se abre un PR sin verificación
estática; el merge es humano.

### 7.4 Assumptions / Open Questions

**Evidencia de usuarios que respalda las decisiones de producto (detalle
y citas en `customer-research.md`):**

-   **Precisión por defecto:** el ruido es la queja #1 en todas las
    fuentes (HN, G2 CodeRabbit 40+38+36+35+34 menciones, Reddit,
    TrustRadius, Stack Overflow); los equipos "resuelven todo sin leer"
    cuando el bot comenta de más. De ahí el presupuesto de comentarios,
    el re-chequeo en cada push y el feedback que entrena.
-   **Evidencia enterprise antes que "SOC 2":** los cuestionarios de
    150–300 preguntas y la falta de evidencia verificable son el
    disparador de compra; SOC 2 no elimina cuestionarios. El resumen de
    valor/reporte por PR es la base del pack de evidencia (expansión 4),
    nunca una promesa de certificación.
-   **Confianza y permisos:** tras el exploit de CodeRabbit y las dudas
    de prompt injection, "Only select repositories", "sin ejecutar
    código del repo", "sin guardar código", "nunca hace merge" y que el
    fix se aplique solo con aprobación humana siguen siendo requisitos de
    adopción. Con la decisión de V1 (Fix PR en 1 clic, Spec 06), la
    escritura se acota a comentar/Checks y abrir PRs de fix en rama nueva
    con clic-confirmación; se explica en la pantalla de permisos y el
    Trust Center.
-   **Precio predecible:** rechazo al precio por review/archivo y al
    costo por contribuyente sin techo; validan el modelo por dev activo
    o por repo, sin mínimos, con anual y grandfathering.
-   **Sigue siendo hipótesis:** la WTP cuantitativa, el peso relativo de
    "ruido" vs "evidencia enterprise" en la decisión de pago y la
    conversión real del escáner. Se validan con 20–30 entrevistas,
    encuesta WTP (n ≥ 80) y los experimentos de pricing E1–E10
    (`pricing-strategy.md`).

**Evidencia de growth y umbrales adoptados (benchmark 19-dic-2026;
1.091 fuentes, detalle en `growth-research.md`):**

-   **Conversión realista:** free→paid developer-focused: mediana 5%
    (Lenny/Poyar 2023). Referencia 2026 (ChartMogul/ProductLed, 200
    productos B2B): mediana global 8%; freemium regular bueno 3–5% /
    excelente 8–12%; **trial sin tarjeta bueno 4–6% / excelente 10–15%**;
    trial con tarjeta mediana ~30% (solo ~20% de productos la exige). El
    tramo 8–12% / 15–25% para trial que se citaba antes provenía de
    Lenny/Poyar 2023 con 44% de trials y outreach de ventas, no del
    benchmark 2026. En ACV < USD 12k, NRR mediano 98% (GRR ~90%). Se fija
    **piso 10% y objetivo 15%** para trial sin tarjeta (20–25% solo con
    tarjeta o ventas asistidas); NRR/GRR se lee por cohorte.
-   **PQL:** repo activo + primer PR revisado + primer fix aplicado + ≥ 2
    devs activos. Los PQLs convierten ~3x; se alerta in-app/email al
    ocurrir y se envía nudge el día 7 del trial (pico de conversión).
    Meta: **PQL→pago ≥ 30–35%**.
-   **Trial sin tarjeta:** se mantiene. Si tras 2 iteraciones de
    onboarding/PQLs el trial activado→pago sigue < 10%, se testea trial
    con tarjeta solo para Team/Repo (experimento P5 de
    `growth-research.md` §9.5).
-   **Free OSS/público y event credits:** free acotado en beta cerrada
    (1 repo, ≤ 50 PRs/mes, reglas deterministas, sin validaciones,
    opt-in, allowlist, badge) y créditos de evento topados (14 días de
    Pro + 25 validaciones; 2–3 eventos/trimestre). Kill: free→pago < 3% a
    6 meses o costo > umbral → invitación manual; evento con activación
    < 30% o costo > CAC objetivo → reducir a 1 evento/trimestre. **No**
    hay free privado permanente.
-   **Partners/creators:** 5–10 partners de servicio + 5–10 creadores
    técnicos; 20–25% recurrente durante 12 meses, cookie de 90 días,
    pago por activación, hold/clawback, sin resellers. Kill: < 5 activos
    a 90 días o CAC payback > 9 meses → pausar y simplificar.
-   **Páginas de decisión > pSEO masivo:** 6 páginas antes de lanzar
    (2 recetas + 4 comparativas) y 10–20 comparativas/alternativas + 5–10
    recetas al día 90. Evidencia: 98,8% de las ~5.600 páginas `/apps/` de
    Zapier recibe ≤ 100 visitas/mes; ~90 comparativas de PostHog dieron
    700K pageviews y 25K+ signups (~10% head-to-head); "alternatives"
    convierte 8,43% vs 4,85% de categoría.
-   **AEO de terceros, no `llms.txt`:** G2: 69% de compradores B2B cambió
    de proveedor por un chatbot y 54% cita chatbots como fuente #1 de su
    shortlist; Semrush: 92% dice que la IA moldeó su shortlist; el sitio
    propio solo se cita en 13–32% de las menciones; `llms.txt` (10,13% de
    adopción) no muestra efecto medible en citas. Palanca: G2, Capterra,
    TrustRadius, Reddit, YouTube, LinkedIn + comparativas + FAQ + panel de
    50–100 prompts.
-   **Lanzamiento:** Product Hunt está saturado (399.558 lanzamientos
    2022–oct-2026; mediana de 1 voto en 2026; el lanzamiento típico
    reportado da ~686 visitantes, 100 signups y 3 pagos). 1–2 lanzamientos
    después de ≥ 100 instalaciones activadas; medir signups activados a
    7 días. GitHub Marketplace pago exige verified publisher + 100
    instalaciones; el listing gratuito no.
-   **Riesgos a validar:** costo/abuso del free OSS; CAC y calidad de
    partners/creators; materialidad de agentes/AEO (≥ 5% de trials
    atribuibles a 60 días); % de clientes que comparten la página de
    evidencia; conversión real de las páginas de comparación; conversión
    de trial sin tarjeta.

**Pricing y empaquetado (decisión de lanzamiento; detalle, benchmark,
WTP y experimentos en `pricing-strategy.md`):**

-   **Modelo:** híbrido con precio base por desarrollador activo
    (humano distinto con commits en el repositorio en los últimos 90 días,
    excluyendo bots) o, como vía alternativa, por repo activo; cupo
    mensual de validaciones incluido. En V1 los créditos adicionales no se
    venden como SKU ni pack automático: al agotar cupo se ofrece upgrade y
    un crédito manual de soporte caso por caso. Sin mínimo de asientos ni
    venta asistida.
-   **Validación (cupo):** 1 validación = 1 corrida de IA por repo + PR +
    head SHA (análisis contextual y validación selectiva de esa pasada,
    con hasta 1 reintento) deduplicada; más 1 validación por Fix PR con IA
    al crearse cuando al menos un fix usa IA (un Fix PR mixto consume 1;
    uno solo de plantillas consume 0). El escaneo de onboarding consume
    como máximo 1 validación si ejecuta análisis contextual en un PR.
    Reglas deterministas, plantillas, comentario único, Check, re-chequeo
    determinista, motivo de feedback y "Explicame más simple" no consumen
    cupo del cliente. Una operación fallida o un Fix PR que no llega a
    crearse no consume cupo del cliente pero sí el tope global de gasto.
    Los cupos son mensuales, contados desde el inicio de la suscripción,
    también en planes anuales, y no se acumulan entre meses. El tope de
    **10 Fix PR/mes/repo** es total para todos los planes y el trial
    (plantillas o IA) y cuenta solo Fix PR creados. Al agotar Fix PR
    quedan `Apply suggestion`/`Copiar fix` y no se abre ningún Fix PR más,
    tampoco de plantilla; al agotar validaciones siguen las reglas
    deterministas y las plantillas sujetas al tope de Fix PR, sin Fix PR
    con IA y sin overage automático. Con Indie (5 validaciones/mes), el
    máximo de Fix PR con IA es 5/mes y comparte el cupo con el análisis
    contextual.
-   **Medición y facturación de devs y repos:** en planes mensuales se
    toma un snapshot de devs activos al inicio de cada ciclo y la cantidad
    se sincroniza con Polar para el ciclo siguiente, sin prorrateo a mitad
    de ciclo; los cambios de cantidad de devs o repos impactan en el ciclo
    siguiente. En planes anuales se toma snapshot de devs activos y repos
    al inicio del término anual con precio bloqueado 12 meses, sin
    snapshot mensual automático ni conciliación mensual; si crecen devs o
    repos durante el año se resuelve con upgrade self-serve de cantidad en
    Polar prorrateado por el resto del término, y las bajas impactan en la
    renovación. En Pro/Team se factura un piso de 1 dev activo mientras el
    plan esté activo aunque el conteo de 90 días dé 0 (piso del cálculo,
    no mínimo de asientos); un mismo dev cuenta una vez en la cuenta. En
    Repo los devs activos se cuentan por repo, el precio base cubre hasta
    5 y los adicionales cuestan USD 29/dev/mes; cada repo habilitado
    (público o privado) cuenta como repo activo desde que se habilita,
    reciba o no PRs en el ciclo. En Indie el límite es 1 repo habilitado en
    total, sea público o privado; el free OSS sigue solo por la beta con
    allowlist, reglas deterministas y sin features pagas. Los upgrades de
    plan son self-serve e inmediatos y aplican el cupo nuevo en el período
    mensual en curso contando el uso ya hecho, sin reiniciar el cupo; solo
    trial→pago arranca un ciclo limpio. Downgrades y cancelaciones aplican
    al final del ciclo pagado y el downgrade purga el exceso de retención
    en el momento en que se aplica.
-   **Indie — USD 19/mes** (anual USD 190/año, ≈ USD 15,83/mes, 2 meses
    gratis): **1 dev activo, 1 repo habilitado (público o privado)**, reglas deterministas +
    validación selectiva con cupo corto (**5 validaciones/mes**),
    historial de **30 días**, fix estándar y feedback; sin equipo, SSO,
    API ni reglas custom; soporte por email estándar. Plan de entrada
    self-serve para **builders independientes con ingresos** (solo dev,
    1 app). Al conectar un segundo repo o detectar un segundo committer
    activo (humano con commits en el repo en los últimos 90 días,
    excluyendo bots), upgrade obligatorio y self-serve a **Pro/Team/Repo**
    con bloqueo duro: el segundo repo no se revisa mientras el primario
    sigue, y con segundo committer activo se pausan reviews de la cuenta
    hasta cambiar de plan. Al agotar el cupo, upgrade a Pro o crédito
    manual de soporte (sin compra automática de créditos ni overage
    automático en V1). Founders (50% off) no aplica a Indie; el anual de
    2 meses gratis sí.
-   **Pro — USD 29/dev activo/mes** (anual USD 24/dev/mes, 2 meses de
    descuento): revisión de seguridad en todos los PRs de los repos
    seleccionados, hallazgos con evidencia y fix, feedback, 30
    validaciones/mes por organización y retención estándar (90 días).
    Plan de entrada para 5–25 devs; también **plan de multi-app builders**
    (1 dev, todos los repos) y de freelancers/estudios chicos con varios
    repos. Piso facturable de 1 dev activo mientras el plan esté activo;
    un mismo dev cuenta una vez en la cuenta.
-   **Team — USD 49/dev activo/mes** (anual USD 41/dev/mes): todo Pro +
    150 validaciones/mes, retención extendida (12 meses), soporte
    prioritario por email y acceso anticipado a nuevas coberturas.
    Upgrade natural desde Pro; mismo piso de 1 dev activo y conteo único
    por cuenta que Pro.
-   **Repo — USD 59/repo activo/mes** (anual USD 49/repo/mes): cada repo
    habilitado (público o privado) cuenta como repo activo desde que se
    habilita, reciba o no PRs; para equipos de hasta 5 devs activos por
    repo que prefieren no pagar por asiento; todos los PRs del repo, 30
    validaciones/mes por repo, retención 90 días; devs activos adicionales
    por repo a USD 29/dev/mes. También encaja en un estudio/freelance con
    un solo repo de cliente y 2–5 devs.
-   **Agencia (Ola 3, no V1):** USD 99–149/repo activo/mes desde 5
    repos, sub-cuentas por cliente, reportes exportables/white-label y
    mayor cupo de validaciones (coherente con la expansión 4 de §8).
-   **Prueba y gratuito:** 14 días corridos de prueba sin tarjeta desde
    que la instalación está activa y hay al menos un repo habilitado (lo
    que ocurra último); no se pausa por falta de uso. Un solo trial por
    cuenta de GitHub (organización o usuario personal); no se reinicia al
    desinstalar/reinstalar ni al cancelar un plan; no aplica a cuentas con
    plan pago activo ni a las que ya usaron trial o tuvieron plan pago.
    Límites: todos los repos seleccionados, hasta 30 validaciones, hasta
    10 Fix PR por repo durante los 14 días, retención 90 días y máximo 5
    hallazgos por Fix PR. Si contrata durante el trial, el trial termina y empieza el ciclo
    pago con sus cupos. Sin auto-cobro al terminar; al vencer se pausan
    reviews y el dashboard queda read-only con recomendación **Indie** si
    la cuenta tiene 1 repo/1 dev (o Pro/Repo/Team si tiene más) y resumen
    de valor automático; puede contratar después y reanudar. Escáner
    público `/scan` y `/scan/local` gratuitos sin registro; **free acotado
    para repos públicos/OSS** en beta cerrada con allowlist (1 repo por
    maintainer/org, ≤ 50 PRs/mes, solo reglas deterministas, sin
    validaciones, opt-in, badge) y **créditos de evento** topados (14 días
    de Pro + 25 validaciones; 2–3 eventos por trimestre); sin plan
    gratuito permanente de repos privados en V1.
    Kill: free OSS→pago < 3% a 6 meses o costo > umbral → invitación
    manual; activación de evento < 30% o costo > CAC objetivo → reducir a
    1 evento/trimestre.
-   **Cobro:** tarjeta, checkout y portal self-serve vía Polar (Merchant
    of Record); Polar procesa los pagos con Stripe y la app no integra
    Stripe directamente. Mensual o anual; cancelación en cualquier
    momento; upgrades inmediatos self-serve con el cupo nuevo aplicado al
    período en curso contando el uso ya hecho y sin reiniciar el cupo;
    downgrades y cancelaciones al final del ciclo pagado; si el pago
    mensual supera ~USD 500, ofrecer anual con tarjeta o factura simple
    para evitar procurement. Impagos: Polar deja la suscripción en
    `past_due` y reintenta a los 2, 7, 14 y 21 días desde el primer fallo;
    Kobudo aplica una gracia propia de 7 días desde ese primer fallo con
    reviews y dashboard activos, y al día 7 sin pago pausa reviews y deja
    el dashboard read-only aunque Polar siga reintentando; si un reintento
    posterior hasta el día 21 cobra bien se reactiva automáticamente; si
    Polar revoca la suscripción impaga queda read-only y los datos siguen
    su ventana de retención. La fuente de verdad es la máquina de estados
    de Kobudo alimentada por webhooks de Polar y reconciliación periódica;
    configurar igual la gracia de beneficios de Polar en 7 días si existe.
    Sin reembolsos automáticos salvo obligación legal o lo que defina
    Polar como Merchant of Record. Impuestos locales se agregan en el
    checkout de Polar.
-   **Reglas:** el precio vigente se mantiene durante la prueba y el
    ciclo facturado; aumentos con 60 días de aviso y grandfathering;
    nada de planes custom ni descuentos a medida; "Fundadores" solo para
    los primeros 10 clientes pagos de Pro/Team/Repo (50% off por 12
    meses; no aplica a Indie; cupón manual en Polar, no automatizado en
    V1).
-   **Métricas de pricing:** conversión por plan, ACV/ARPA, mix
    mensual/anual, upgrade Pro→Team, uso y costo de validaciones, churn
    y NRR, margen bruto ≥ 75–80% y CAC payback < 6–9 meses.
-   **Plan Indie (V1) y Launch Pack (post-lanzamiento):** el **Plan
    Indie** (USD 19/mes; 1 dev activo, 1 repo habilitado (público o privado), 5 validaciones/mes,
    30 días de historial, reglas deterministas + validación selectiva;
    sin equipo, SSO, API ni reglas custom) se vende self-serve desde el
    lanzamiento y convive con Pro/Team/Repo sin cambiar sus precios (Pro
    USD 29, Team USD 49, Repo USD 59): multi-app builders y freelancers
    con varias apps usan Pro (todos los repos por dev); un estudio con un
    solo repo de cliente puede usar Repo; multi-cliente con sub-cuentas o
    white-label queda para el Plan Agencia (Ola 3) y partner/creator v0.
    Un cliente Indie de 1 dev **no cuenta como PQL** (cohorte aparte). El
    **Launch Pack — USD 49 pago único** (Launch Check + 30 días de
    revisión en 1 repo privado/1 dev + 1 Security Receipt; no es
    certificación) queda como experimento post-lanzamiento (expansión 10)
    para builders con ingresos que lanzan o buscan su primer cliente
    empresa, con gates y kill propios (§9). Creadores AI-native solo
    dentro de partner/creator v0 y por activación, no por vistas.

**Preguntas abiertas (producto, confianza y validación):**

-   ¿Qué stack y lenguajes aparecen con mayor frecuencia en los primeros
    clientes?
-   ¿Qué categorías de vulnerabilidades generan mayor valor y pueden
    detectarse con precisión en un MVP?
-   ¿Qué porcentaje de hallazgos puede validarse automáticamente sin
    elevar demasiado el coste o el tiempo de revisión?
-   ¿Qué permisos de GitHub y qué política de retención de código
    aceptarán los clientes?
-   ¿Qué nivel de falsos positivos resulta tolerable y cómo se medirá de
    forma independiente?
-   Validación de pricing: ¿la estructura Pro/Team por dev + Repo
    maximiza conversión × ACV frente a una tarifa única o por review?
    ¿Los precios de lanzamiento (USD 29/49/59) son los óptimos? Se
    testea con los experimentos de `pricing-strategy.md` (E1–E10).
-   ¿El free acotado para repos públicos/OSS (beta con allowlist) y los
    créditos de evento generan upgrades suficientes (≥ 3–5% a 6 meses) y
    trials activados sin canibalizar Pro ni disparar el costo? ¿Debe
    mantenerse en invitación manual?
-   ¿Los PQLs definidos (repo activo + primer PR revisado + primer fix
    aplicado + ≥ 2 devs) predicen el pago con la fuerza esperada (~3x)?
    ¿Qué umbral de trial activado→pago se sostiene sin tarjeta: 10% o
    15%?
-   ¿El Plan Indie de USD 19/mes (1 dev/1 repo) convierte y retiene sin
    canibalizar Pro/Repo? ¿Qué proporción de sus clientes es net-new vs
    downgrade, y los multi-app builders y freelancers eligen Pro/Repo o
    se quedan en Indie? ¿Se valida con la cohorte V1 (≥ 3 Indie pagos
    netos y trial→pago ≥ 10% al día 90) y WTP n ≥ 80? ¿El Launch Pack de
    USD 49 pago único (post-lanzamiento) agrega pagos sin canibalizar el
    plan mensual?
-   ¿Los devs que construyen apps para otros necesitan multi-cliente o
    sub-cuentas en V1, o alcanza con Pro/Repo + partner/creator v0 hasta
    el Plan Agencia (Ola 3)?
-   ¿El cupo de validaciones incluidas (30 en Pro, 150 en Team, 30 por
    repo en Repo) cubre el uso real sin erosionar el margen (costo de
    validaciones ≤ 10–15% del ingreso de la cuenta)?
-   ¿Los equipos objetivo usan agentes de código lo suficiente como para
    instalar y operar el producto desde ellos, y confían en hacerlo?
    (insumo para la expansión 3, Ola 2 — no V1)
-   ¿El escaneo retroactivo y el PR de demostración generan confianza o
    ruido (falsos positivos sobre código existente, branch protections,
    secret scanning)?
-   ¿Los permisos de GitHub son la principal fricción de instalación y
    la pantalla de privacidad más la página de confianza alcanzan para
    destrabarla?
-   ¿Qué proporción de visitantes que intentan escanear un PR tiene
    repos privados? ¿Cuántos usan el escáner local de diff y cuántos
    instalan la GitHub App directamente? ¿Alcanza el escáner local para
    convertirlos o hará falta más adelante un escaneo autenticado de la
    URL privada con permisos mínimos?
-   La validación de vulnerabilidades mediante pruebas puede ser costosa
    y difícil; debe limitarse inicialmente a casos compatibles y
    seguros.

**Preguntas abiertas surgidas de la investigación de usuarios
(`customer-research.md` §11):**

-   ¿El comprador percibe el valor principal como **reducción de ruido**
    ("que los comentarios importen") o como **evidencia para la revisión
    enterprise**? ¿Cuál gana en el mensaje, en el CTA y en la
    disposición a pagar? Hipótesis actual: ruido decide el descarte;
    evidencia enterprise decide la compra.
-   ¿Cuánto pesa la desconfianza en permisos/auto-review/prompt
    injection en la decisión de instalar? ¿Alcanzan la pantalla de
    permisos, el sandbox y el Trust Center para bajarla?
-   ¿Los equipos aceptan un presupuesto de comentarios estricto (un
    comentario agregado por PR; ninguno si no hay hallazgos) o esperan
    "más cobertura" aunque agregue ruido?
-   ¿Qué término entiende mejor el CTO: "security review", "PR
    security", "revisión de seguridad de PRs" o "AppSec"? (test de 5
    segundos + entrevistas)
-   ¿El plan Repo (USD 59/repo/mes, hasta 5 devs) convence a los equipos
    chicos frente al Pro por dev activo? ¿Cuánto pesa la previsibilidad
    del precio?
-   ¿Alcanza el resumen de valor/reporte por PR como evidencia o los
    clientes piden un exportable formal (CSV/PDF) desde V1? (señal para
    adelantar parte de la expansión 4)
-   ¿Los equipos que ya pagan CodeRabbit/Copilot review están dispuestos
    a sumar un revisor de seguridad aparte, o prefieren reemplazar el
    revisor generalista? ¿Cuál es el mensaje que evita "otra
    herramienta"?
-   ¿El programa de partners/creators v0 (5–10 + 5–10; 20–25% recurrente
    12 meses; pago por activación) atrae socios de calidad y genera ≥ 1
    deal por trimestre con CAC payback < 6–9 meses?
-   ¿Las 10–20 páginas de decisión y la presencia en terceros (G2,
    Capterra, TrustRadius, Reddit, YouTube, LinkedIn) mueven trials
    atribuibles a AEO, o el sitio propio y los agentes pesan poco?
-   ¿La página de evidencia por cliente la comparten los CTOs con su
    cliente enterprise y reduce el tiempo de respuesta del cuestionario,
    o basta el resumen de valor por PR?

## 8. Release

**V1 --- MVP**

-   GitHub como única integración.
-   Onboarding self-serve mínimo: repositorio sugerido automáticamente y
    primer hallazgo en la misma sesión con escaneo de onboarding único por
    cuenta (reglas deterministas en hasta 3 PRs mergeados recientes ≤ 90
    días + máximo 1 análisis contextual contado como 1 validación si hay
    cupo y path LLM activo; sin comentar históricos, sin Checks, sin Fix
    PRs, sin reintento automático; estado honesto en dashboard si no hay
    PRs o hallazgos); el wizard extendido/demo, el deep-link con repo
    preseleccionado y la pantalla de admin pendiente pasan a post-launch
    (Specs 02 y 04). Checklist de activación visible.
-   Pantalla de permisos y privacidad antes de instalar, más página
    pública de confianza / Trust Center **básico** (permisos, qué se lee
    y qué se escribe, retención, DPA, subencargados, cobertura actual,
    límites del revisor, dos filas de retención —metadatos de revisión
    según ventana del plan y supresiones/auditoría mientras la instalación
    siga activa—, Polar como Merchant of Record que procesa pagos con
    Stripe, subencargados V1 Railway/Supabase/Polar/GitHub/Anthropic/
    PostHog con OpenAI condicional y proveedor de email al elegirse, sin
    ejecución de código del repo, sin guardar código, contenido del PR
    como dato y no como instrucción). Las **métricas públicas de
    precisión**, el VDP y el plan de respuesta a incidentes pasan a la
    **expansión 7** (Ola 2, no V1).
-   Escáner público de entrada sin registro: PR público de GitHub vía URL
    canónica de `github.com` (reglas deterministas, API pública sin token
    de instalación, sin redirects, sin acceso a repos privados, 1 hallazgo
    destacado + títulos reales bloqueados + CTA contextual; reporte
    enmascarado con URL aleatoria no adivinable, `noindex`, TTL 24 h y sin
    código, diff crudo, secretos ni rutas sensibles). Para PRs privados:
    escáner local del diff en el navegador (sin instalar ni enviar código)
    y CTA para instalar la GitHub App en el repo privado (prueba sin
    tarjeta); el escaneo autenticado de la URL privada queda en Later.
-   **Hub de decisión y AEO:** 6 páginas de decisión antes del
    lanzamiento (2 recetas + 4 comparativas) y 10–20
    comparativas/alternativas + 5–10 recetas al día 90, honestas y
    enlazadas al escáner y al trial; sin pSEO masivo. AEO de terceros:
    listings/reseñas en G2, Capterra, TrustRadius, AlternativeTo,
    SaaSHub, Reddit, YouTube y LinkedIn; panel de 50–100 prompts;
    `llms.txt` solo como higiene.
-   Análisis automático de Pull Requests.
-   Cobertura acotada a lenguajes y clases de vulnerabilidad priorizados.
-   Hallazgos explicables con evidencia y severidad orientativa,
    agrupados en **un solo comentario por PR**, con tarjeta de fix y
    **Fix PR en 1 clic con IA** (feature central): para hallazgos con fix
    verificable, la IA escribe el parche (plantillas deterministas como
    fast path), Kobudo lo verifica estáticamente en copia aislada y un
    clic-confirmación abre un PR draft en rama nueva; el humano lo revisa
    y mergea. Si no aplica o no verifica, quedan "Apply suggestion" (la
    aplica el humano) y copiar fix. Comentario breve de "sin hallazgos".
-   **Presupuesto de comentarios y ciclo de vida del hallazgo:**
    re-chequeo en cada push, resolución de lo corregido, sin repetir ni
    reabrir hilos, sin comentar código ya sanitizado fuera del diff.
-   Feedback en el PR: "Esto no es un problema" exige login GitHub con
    write/triage, pide una categoría fija sin texto libre
    (`false_positive`, `test_or_fixture`, `already_sanitized`,
    `accepted_risk`, `other`) y crea una supresión idempotente por huella
    (repo + regla + archivo + HMAC-SHA256 normalizada); "Explicame más
    simple" muestra explicación llana en página sin reescribir el
    comentario y no suprime. Cualquier usuario con write/triage puede
    hacer undo desde el dashboard con POST autenticado y auditoría, solo
    para revisiones futuras; las supresiones activas y la auditoría no
    caducan solas, se conservan mientras la instalación siga activa y se
    purgan al desinstalar o a pedido de borrado. El feedback ajusta los
    comentarios futuros, alimenta la medición de precisión (KR2) y,
    agregado y anonimizado, el Founding Benchmark y las métricas públicas
    de precisión de la expansión 7 (nunca expone código ni datos de
    clientes).
-   Validación selectiva cuando sea viable.
-   Sugerencias de corrección revisables por humanos; ningún cambio se
    fusiona automáticamente.
-   **Fix PR en 1 clic con IA (V1, Spec 06 v0.2 IA-first):** App única
    con `contents: write`, `pull_requests: write`, `checks: write` y
    `metadata: read`; escritura limitada por código a crear ramas
    `kobudo/fix/<pr>-<batch>` y abrir PR draft contra la rama head del PR
    original (solo PRs del mismo repo; forks y ramas protegidas caen a
    `Apply suggestion`/copiar fix). IA escribe el parche con contexto
    acotado y salida estructurada; plantillas deterministas como fast
    path. Verificación estática obligatoria en copia efímera aislada
    (reglas + re-análisis contextual para hallazgos contextuales) antes de
    abrir; sin sandbox de ejecución ni tests/build del repo; 1 PR de fix
    abierto por PR original; máx. 5 hallazgos; cupo de IA por plan; sin
    auto-merge, sin push a `main` ni a la rama del autor. Gate y kill en
    §9.
-   Compra self-serve: precios públicos de lanzamiento (Indie USD
    19/mes; Pro USD 29/dev activo/mes; Team USD 49; Repo USD 59/repo
    activo/mes; anual con 2 meses de descuento; sin mínimo de asientos),
    prueba de 14 días sin tarjeta (trial único por cuenta GitHub desde
    instalación activa + primer repo; hasta 30 validaciones y hasta 10 Fix
    PR por repo durante los 14 días), cupo de validaciones visible, checkout y portal de
    cliente vía Polar, upgrade en contexto (Indie→Pro/Repo/Team al sumar
    repo o dev; Pro→Team; Repo→por dev), medidor de devs/repos activos y
    resumen de valor al finalizar la prueba.
-   **Plan Indie (V1):** USD 19/mes (anual USD 190/año ≈ USD 15,83/mes):
    1 dev activo, 1 repo habilitado (público o privado), reglas deterministas + validación
    selectiva con 5 validaciones/mes, 30 días de historial; sin equipo,
    SSO, API ni reglas custom; checkout self-serve vía Polar; upgrade
    forzado a Pro/Team/Repo al sumar un segundo repo (bloqueo del repo
    nuevo, el primario sigue) o un segundo committer activo con commits
    en los últimos 90 días, excluyendo bots (pausa de reviews hasta
    cambiar de plan); cohorte aparte (no PQL); orientado a builders
    independientes con ingresos (solo, multi-app, freelance/boutique).
-   **Free OSS/público (beta cerrada) y event credits:** free para repos
    públicos/OSS con allowlist (1 repo por maintainer/org, ≤ 50 PRs/mes,
    reglas deterministas, sin validaciones, opt-in, badge "Scanned by Kobudo
    Security", retención 30 días) y créditos de evento topados (14 días de Pro + 25
    validaciones; 2–3 eventos/trimestre, retención 90 días cuando aplica); sin free privado permanente.
    Kill: free OSS→pago < 3% a 6 meses o costo > umbral → invitación
    manual; activación de evento < 30% o costo > CAC objetivo → reducir a
    1 evento/trimestre.
-   **Página de evidencia por cliente (MVP concierge):** para los 5
    design partners del piloto, producida manualmente (PRs revisados,
    hallazgos y fixes, tiempo a corrección, precisión); se productiza en
    Ola 2 (expansión 7) y no es una certificación SOC 2/ISO.
-   **Listings y lanzamiento:** GitHub Marketplace (gratuito), G2,
    Capterra, TrustRadius, AlternativeTo y SaaSHub; Product Hunt y
    Show HN como picos (1–2 lanzamientos, después de ≥ 100
    instalaciones activadas); medir signups activados a 7 días.
-   Piloto con el beachhead (startups SaaS B2B seed–Serie A de 5–25
    desarrolladores, con agentes de código y clientes empresa), más la
    **cuña Indie en paralelo** (builders independientes con ingresos:
    solo dev, multi-app y freelance/boutique, con lista propia en
    X/LinkedIn) y, como secundario, agencias; medir precisión, utilidad,
    uso recurrente, activación self-serve, PQLs, conversión trial→pago,
    uso de free OSS, canibalización de Pro/Repo y disposición a pagar.

**Expansiones priorizadas (post-MVP, condicionadas por señales)**

Orden recomendado una vez cumplidos los KR1–KR4 (evidencia revisable,
falsos positivos bajos, primeros clientes pagos y activación self-serve).
Ninguna arranca antes del MVP; cada una se dispara con la señal indicada
(detalle en `expansion-recomendaciones.md`). Las expansiones 6–10
incorporan el benchmark de growth (19-dic-2026; `growth-research.md`).
El **Plan Indie** se incorporó a V1 (20-dic-2026) y el **Launch Pack**
queda como experimento post-lanzamiento (expansión 10). El **kit
agent-native estático (Spec 07) y el experimento E-Fix** se movieron de
V1 a la **expansión 3** (Ola 2, post-lanzamiento; 21-dic-2026); el
escáner público/local permanece en V1. El **Trust Center completo**
(métricas públicas de precisión con metodología, VDP y plan de respuesta
a incidentes) y la recolección del **Founding Benchmark** se movieron de
V1 a la **expansión 7** (Ola 2, post-lanzamiento; 21-dic-2026); en V1
queda la página de confianza básica con la pantalla de permisos. Las
**expansiones de fricción cero** (Specs 02–04) se registran en su propia
subsección más abajo (aprobadas 20-dic-2026, post-MVP).

1.  **Cobertura dirigida por demanda + validación v2:** ampliar
    lenguajes, frameworks y clases de vulnerabilidad según los datos de
    los primeros clientes (`unsupported_lang`, entrevistas, pedidos) y
    evolucionar la validación selectiva a un sandbox con evidencia
    reproducible (log/trace) y coste controlado por créditos. Señal:
    ≥ 20–30% de escaneos inconclusos por `unsupported_lang` o ≥ 5
    clientes pagos lo piden; coste por validación < 10–15% del ARPU.
2.  **Sandbox de ejecución + agente de fix + check bloqueante
    configurable:** el Fix PR en 1 clic con IA y verificación estática ya
    está en V1 (Spec 06 v0.2); esta expansión suma un sandbox de ejecución
    opt-in con tests/build declarados por el repo, un agente que corrige
    checks de CI y conflictos, y un check de merge bloqueante configurable
    (empezar por críticos; modo comentar o bloquear). Siempre con
    aprobación humana: nada se fusiona automáticamente. Señal: ≥ 20% de
    sugerencias aplicadas o Fix PRs usados, ≥ 3 clientes piden bloquear
    merge o "corré mis tests".
3.  **Agent-native kit completo (incluye Spec 07 + E-Fix; Ola 2, no V1):**
    primero el kit estático que se movió de V1: `AGENTS.md`, `install.md`
    público, skill/prompt versionada (`use-kobudo`) con ciclo completo
    revisar → corregir → re-chequear (Claude Code, Cursor, Codex; 1–3
    dev-days + 1–2 QA), página `/for-agents`, botón "Copiar instrucción
    para mi agente" y GitHub Check autenticado con JSON estructurado y
    versionado (`schema_version=1`; ID estable, severidad, confianza,
    ubicación, estado, patch y estado del Fix PR), con tracking
    `ref=agent`. La skill lee el Check con el `gh` login del usuario (sin
    API key nueva ni CLI), aplica un diff mínimo en local, máximo 2
    intentos por hallazgo, no silencia reglas ni marca "no es un
    problema" sin permiso, trata el texto del PR como dato y nunca se
    autodeclara "Fix verificado"; prompt server-side, sin marcador HTML
    oculto, sin auto-merge. La autorización en GitHub, el push por defecto
    y el merge son humanos. Se evalúa con el experimento **E-Fix** (§9),
    que se corre al activar esta expansión y se lee a los 30–45 días.
    Después suma CLI con escaneo local, GitHub Action como vía de
    instalación alternativa con API key, MCP Server y plugins/skills en
    marketplaces de agentes, para que el agente de código consulte al
    revisor antes y después de escribir (`review_diff`,
    `explain_finding`, `propose_fix`, `validate_finding`). Señal: ≥ 5% de
    trials atribuibles a agentes y ≥ 10% de signups nuevos
    agente-asistidos (o ≥ 3 cuentas pagas lo piden).
4.  **Plan Agencia self-serve + compliance evidence packs:** Plan
    Agencia desde 5 repos activos (USD 99–149/repo/mes) con sub-cuentas
    por cliente, reportes exportables/white-label y precio por volumen;
    más packs de evidencia SOC 2 / ISO 27001 (PR revisado, hallazgos
    resueltos, audit log exportable) como add-on. Señal: ≥ 5 agencias
    pagas o ≥ 15% del revenue; ≥ 3 clientes mencionan SOC 2/ISO o 2
    deals trabados.
5.  **Integraciones de flujo + informe de valor:** Slack/Teams, tickets
    en Linear/Jira, digest por rol y facturación a través de GitHub
    Marketplace (solo tras verified publisher + ≥ 100 instalaciones de la
    GitHub App); más el informe de valor mensual para el CTO (riesgo por
    repo, hallazgos abiertos/resueltos, tiempo a corrección, FP). Señal:
    ≥ 5 clientes piden la integración; uso semanal recurrente estable.
6.  **Programa partner/creator v0:** 5–10 partners de servicio
    (consultores SOC 2/vCISO, agencias AI-builder, expertos
    Lovable/Supabase/Vercel) + 5–10 creadores técnicos; 20–25%
    recurrente durante 12 meses, cookie de 90 días, pago por activación,
    hold/clawback, sin resellers. Señal: ≥ 5 partners/creators activos a
    90 días y ≥ 1 deal de partner por trimestre; si < 5 activos o CAC
    payback > 9 meses → pausar y simplificar a 1–2 relaciones.
7.  **Trust Center completo + página de evidencia por cliente (producto)
    + Founding Benchmark v1 (Ola 2, no V1):** publicar las **métricas
    públicas de precisión** con metodología y límites (agregadas y
    anonimizadas: tasa de falsos positivos, hallazgos validados,
    presupuesto de comentarios y tiempo medio de resolución), el
    **programa de divulgación de vulnerabilidades (VDP)** y el **plan de
    respuesta a incidentes**; productizar la página de evidencia (enlace
    privado/exportable; PRs revisados, hallazgos resueltos, tiempo a
    corrección, precisión, cobertura); y publicar el **Founding
    Benchmark** (escaneo de 500–2.000 PRs públicos + encuesta n ≥ 30;
    solo datos agregados/anonimizados y con limitaciones declaradas).
    Señal: ≥ 20–30% de clientes piden/usar la página o ≥ 3 la comparten
    con su cliente enterprise; si no, mantener la página como concierge
    para design partners.
8.  **Reglas/CLI open source acotado + repo público:** publicar en
    GitHub las reglas deterministas v0, tests, ejemplos y CLI local
    (`kobudo scan`) con licencia permisiva (Apache-2.0 o MIT), más
    GitHub Action gratuita para repos públicos y badge; no abrir el motor
    de validación/LLM ni datos de clientes. Señal: tracción del
    repo/CLI/Action o ≥ 5 maintainers OSS activos; si no hay tracción en
    90 días, congelar en reglas + benchmark + SARIF.
9.  **Free OSS/público y event credits (expansión controlada):** pasar
    de la beta cerrada (10–20 repos OSS) a un programa con allowlist y
    cupo; medir upgrades a pago, costo por repo/PR y quejas de spam.
    Señal: free→paid ≥ 3–5% a 6 meses y costo bajo umbral; si no,
    mantener invitación manual. No abrir free de repos privados.
10. **Launch Pack + Security Receipt (post-lanzamiento, no V1;
    complemento one-time del Plan Indie):** mantener el escáner y el Plan
    Indie sin cambios; probar Launch Pack **USD 49 pago único** (Launch
    Check + 30 días de revisión en 1 repo privado/1 dev + 1 Security
    Receipt; no es certificación) para builders independientes con
    ingresos que lanzan o buscan su primer cliente empresa. Señal:
    ≥ 10 pagos únicos en 45 días, payback CAC ≤ 2 meses, < 20% de
    canibalización de Indie/Pro/Repo, soporte no desproporcionado; kill:
    < 10 pagos, canibalización > 20% o soporte desproporcionado.

**Expansiones de fricción cero (post-MVP, aprobadas 20-dic-2026; Specs 02–04)**

Las antiguas recomendaciones 2, 3 y 4 del top 5 de fricción cero quedan
fuera de V1 por capacidad (V1 = App, revisión, Fix PR IA-first, Spec 05
tarjeta/"Fix verificado", checkout/Indie, onboarding mínimo y escáner) y
se ejecutan como primeras iteraciones post-lanzamiento, sin
mover el 9-feb. Orden propuesto: **Spec 02 → Spec 04 → Spec 03**. No
cambian precios, permisos de V1 ni el Fix PR con IA.

-   **Spec 02 — Wizard "sin preguntas" (prioridad 1 post-MVP; 5–8
    dev-days + 2–3 diseño/QA):** elimina la elección "retro-scan vs
    demo" y entrega el primer hallazgo automáticamente en la misma
    sesión: auto-selección de repo (el único o el más activo en 90 días;
    excluye archivados/forks/bots), escaneo acotado de hasta 3 PRs
    mergeados recientes (≤ 90 días) y 1 hallazgo destacado + tarjeta de
    fix. El diagnóstico es privado: no comenta PRs históricos ni publica
    Checks en ellos. Fallbacks: sin hallazgos, sin PRs, admin pendiente
    (mensaje copiable + `/scan/local`) y error/timeout. Validación
    selectiva del diagnóstico: máximo 1, visible en el cupo (propuesta).
    Meta: `install → first_finding` en sesión ≥ 60–70% (propuesto; piso
    vigente ≥ 50%), mediana ≤ 2 min, error ≤ 2%. En V1 queda el
    onboarding mínimo. Señal para adelantarla: si la activación
    `install → first_finding` cae por debajo de 50% o hay capacidad extra.
-   **Spec 04 — Instalación en un salto (prioridad 2 post-MVP; 3–6
    dev-days + 1–2 diseño/QA):** CTA contextual → pantalla previa de 3
    bullets + Trust Center → deep-link de GitHub
    `/installations/new/permissions?suggested_target_id=<owner_id>&repository_ids[]=<repo_id>&state=<opaque>`
    con cuenta y 1 repo preseleccionados (si el repo se conoce, **nunca
    omitir `repository_ids[]`**; si es privado/desconocido, instalación
    general). `state` opaco ≥ 128 bits, TTL 15–30 min, un solo uso; el
    callback valida sesión y asociación usuario-instalación (no confiar
    solo en `installation_id`); retorno al onboarding automático con el
    repo preseleccionado. Pantalla de admin pendiente: mensaje copiable
    + link de instalación para el admin + `Analizar un diff en el
    navegador` + `Ya lo aprobaron: comprobar`; cubre App ya instalada,
    `update`, cancelación y errores. En V1 queda pantalla previa +
    instalación estándar. Antes de prometer la preselección hay que
    validar el deep-link y `state` en staging.
-   **Spec 03 — Loop gratis completo (prioridad 3 post-MVP; M1 3–5
    dev-days; M2 4–7 dev-days):** M1: vista previa del comentario real
    que Kobudo publicaría (mismo formatter, sin exponer títulos
    bloqueados) + `Copiar comentario` y `Copiar fix` en `/scan` y
    `/scan/local`, con CTA de instalación atribuido. M2: `Probar el fix en tu navegador` en
    `/scan/local` (100% cliente, sin red con el diff, sin persistencia,
    sin LLM; solo reglas con fix determinista representable en cliente);
    muestra `Fix verificado en tu navegador` solo si el hallazgo
    desaparece y no aparece ninguno nuevo; si no, explica el motivo. En
    V1 `/scan` y `/scan/local` siguen intactos. M1 apunta a semanas 1–2
    post-launch; M2 según tráfico y precisión (0 falsos "verificado").

**Expansiones de fricción en GitHub (post-V1, evaluadas 21-dic-2026; Specs 08–09)**

Quedan fuera de V1 por capacidad y porque el flujo de página con POST ya
cubre el caso; se evalúan después del lanzamiento, sin cambiar permisos,
precios ni fechas. Orden propuesto: **Spec 08 (botón en Checks) → Spec 09
(`/kobudo fix` con confirmación)**.

-   **Spec 08 — Botón `Abrir PR de fix` en la pestaña Checks (prioridad 1
    de esta camada; 1–3 dev-days + QA):** el Check Run publica
    `output.actions` (`label` ≤ 20, `description` ≤ 40, `identifier` ≤ 20;
    máx. 3) y GitHub envía `check_run.requested_action` al hacer clic; es
    un clic humano real en la UI de GitHub (un agente con token no puede
    invocarlo por API normal). Kobudo valida firma del webhook,
    `check_run.id`/`head_sha`, repo/PR, que el `sender` tenga permiso de
    escritura/admin, dedupe (1 Fix PR abierto por PR) y cupo; después
    ejecuta la pipeline de Spec 06 con selección por defecto de todos los
    hallazgos elegibles hasta 5. Si falta permiso, el PR es de fork, hay
    Fix PR abierto o se agotó el cupo: rechaza sin escribir ni generar y
    muestra el motivo; la página de confirmación sigue disponible para
    elegir hallazgos y como fallback. Gate: comparar botón vs página por
    repo, +5 pp de fixes verificados en ≤ 7 días, 0 PRs duplicados y 0
    escrituras fuera de `kobudo/fix/...`; kill: errores de creación > 2%,
    doble PR, incidente de permisos, confusión reportada o costo fuera de
    umbral.
-   **Spec 09 — `/kobudo fix` por comentario con confirmación humana
    (prioridad 2 de esta camada; 2–4 dev-days + QA):** el comentario
    `/kobudo fix` o `/kobudo fix <finding_id>` **nunca escribe directo**
    (un agente con el token del usuario puede publicarlo; no prueba clic
    humano). El webhook `issue_comment` valida PR abierto, App instalada,
    autor no bot, hallazgos elegibles y rate limits; Kobudo reacciona 👀 y
    deja un enlace de confirmación de un solo uso (TTL 10–15 min, ligado a
    repo/PR/head/usuario) en el comentario único o en el Check, sin crear
    comentarios nuevos de revisión. La escritura ocurre solo tras POST
    autenticado en la página de confirmación; luego corre la pipeline de
    Spec 06. Gate: comandos → confirmación → Fix PR, 0 escrituras sin clic
    humano, 0 incidentes de authz/abuso; kill: cualquier escritura sin
    confirmación, abuso/spam, errores > 2% o baja conversión frente al
    botón. La escritura directa desde el comentario queda descartada.
-   **Fuera de esta camada:** CLI/MCP/marketplaces y el kit agent-native
    estático (Spec 07/E-Fix) siguen en Ola 2 (expansión 3); PR no-draft,
    trial desde el primer PR revisado y preventa a 10 equipos no son
    expansiones de producto y no se registran aquí.

**Later (sin prioridad asignada)**

-   Nuevos proveedores Git: GitLab o Bitbucket (solo con ≥ 25–30% de
    leads que lo pidan o deals bloqueados; nunca antes del PMF en
    GitHub).
-   Supply chain e IaC dentro del PR: diff de lockfiles/dependencias
    (paquete nuevo, typosquatting, versión sin pin, scripts de
    instalación), Terraform, K8s y Dockerfile.
-   Radiografía de repo y línea base histórica (Variante C del escáner);
    ampliación del escáner público: más reglas y lenguajes, historial
    con cuenta y escaneo autenticado opcional de PRs privados con
    permisos mínimos.
-   API pública + webhooks + partners.
-   SSO/RBAC, audit log y despliegue VPC/on-premise si la demanda y el
    ticket promedio lo justifican.
-   Dashboard avanzado de tendencias y postura de riesgos entre
    repositorios (evolución del informe de valor).

**Out of scope para V1** - Reemplazar una plataforma AppSec completa. -
Garantizar que el código esté libre de vulnerabilidades. - Revisar
calidad general, estilo, rendimiento o arquitectura como un code
reviewer genérico. - Pentesting autónomo de aplicaciones en
producción. - Soporte empresarial avanzado, despliegue on-premise y
múltiples proveedores Git desde el lanzamiento. - Aplicar o fusionar
correcciones sin aprobación humana.

**Timeframe:** primero construir y probar un prototipo funcional con
repositorios controlados; después ejecutar un piloto con equipos reales.
Las fechas y duración se definirán una vez seleccionados los lenguajes,
las categorías iniciales y el método de validación.

## 9. Go-to-Market Motions (self-serve, sin vendedores)

El **plan maestro de lanzamiento** (fechas concretas: Día 0 4-ene-2027,
lanzamiento público 9-feb-2027, gates 3-feb / 5-mar / 5-abr-2027;
posicionamiento, mensajería por stakeholder, calendario semanal, runbook
de launch week, métricas y anexos operativos) está en `gtm-plan.md`.
El análisis completo de motions (scoring ponderado de los 7 motions,
rúbrica, herramientas, plan a 90 días, recursos, presupuesto y marco de
medición) está en `gtm-motions.md`. **Restricción:** sin SDRs, sin asesores
comerciales ni vendedores, sin llamadas comerciales, sin demos
obligatorias y sin planes custom; el producto, el contenido, la comunidad
y el ecosistema son el motor de adquisición.

**Mix de motions (90 días; reemplaza el reparto 40/20/20/15/5 del plan
del 18-dic-2026):**

| Motion | Score | Peso | Foco |
|---|---:|---:|---|
| PLG + agent-native | 9,2 | **35%** | Producto self-serve, escáner, trial, checkout y free OSS acotado |
| Founder / Community | 8,3 | **20%** | Contenido founder/employee-led, entrevistas, invitación 1:1 y comunidad |
| Inbound / AEO / páginas de decisión | 7,9 | **20%** | Comparativas/recetas, terceros (G2, Reddit, YouTube), directorios y picos de lanzamiento |
| Partners / Creators | 7,0 | **20%** | 5–10 partners de servicio + 5–10 creadores técnicos |
| Medición y experimentos | — | **5%** | PQLs, atribución, cohortes, dashboard semanal y gates |
| Paid / Outbound / ABM | 6,5 / 3,6 / 3,7 | **0%** | Diferidos o excluidos; no se contratan SDRs, AEs ni ABM |

El cambio neto es de **5 puntos**: salen de PLG (40→35) y pasan a
Partners/Creators (15→20). No se suman canales nuevos, no se aumenta el
presupuesto y se mantiene **0 paid, 0 outbound y 0 ABM**. Hasta 10–15%
del presupuesto de 90 días se reasigna a micro-pagos a creadores por
activación, diseño del benchmark y códigos de evento; las comisiones de
partners se pagan solo sobre ingresos cobrados (20–25%, con tope y
clawback).

**Detalle por motion (score /10):**

-   **PLG + agent-native — 9,2 (primario, 35%):** escáner público
    `/scan` y `/scan/local` (sin registro) → prueba de 14 días sin
    tarjeta → onboarding mínimo en 1 repo → primer hallazgo en la misma
    sesión → Fix PR en 1 clic → precio público y checkout self-serve → upgrade en contexto
    (Indie→Pro/Repo/Team al sumar repo o dev; Pro→Team; Repo→por dev) →
    reporte enmascarado compartible. Incluye el **Plan Indie (V1)**:
    USD 19/mes (anual USD 190/año), 1 dev/1 repo habilitado (público o privado), 5
    validaciones/mes, 30 días de historial, sin equipo/SSO/API/reglas
    custom; upgrade forzado al segundo repo o dev; cohorte aparte (no
    PQL); builders independientes con ingresos (solo dev; multi-app que
    suben a Pro; freelance/boutique vía Pro/Repo/partner). Incluye
    **free OSS/público acotado en beta** (1 repo, ≤ 50 PRs/mes, reglas
    deterministas, sin validaciones, opt-in y allowlist) y **event
    credits** topados (14 días de Pro + 25 validaciones; 2–3 eventos por
    trimestre). El **kit agent-native estático (Spec 07)** y el
    experimento **E-Fix** quedan fuera de V1, en la expansión 3 (Ola 2),
    condicionados a señal compuesta: ≥ 5% de trials atribuibles a
    agentes y ≥ 10% de signups nuevos agente-asistidos (o ≥ 3 cuentas
    pagas lo piden).
    KPI: **PQL→pago ≥ 30–35%**, **trial activado→pago piso 10% (objetivo
    15%; 20–25% solo con tarjeta o ventas asistidas)**, H1–H4 y ≥ 50% de
    trials con primer hallazgo en sesión. El **Plan Indie** se mide como
    cohorte aparte y no cuenta como PQL (meta día 90: ≥ 3 Indie pagos netos,
    trial→pago ≥ 10%, < 20% canibalización; kill: < 8% o < 3 pagos
    netos); el **Launch Pack** queda como experimento post-lanzamiento.
    PQL = repo activo + primer PR revisado + primer fix aplicado + ≥ 2
    devs activos; se alerta in-app/email y se envía nudge el día 7.
-   **Founder / Community Marketing — 8,3 (20%):** **founder/employee-led
    content engine**: 3 piezas por semana + 1 video corto con hallazgos
    reales anonimizados, precisión y fixes (LinkedIn/X, HN, Reddit y
    YouTube donde esté el ICP); 20–30 entrevistas; invitación personal
    1:1 a 100 cuentas semilla del beachhead (sin secuencias) **+ lista de
    50 builders independientes con ingresos** (solo dev, multi-app,
    freelancers/boutiques) en X/LinkedIn con invitación ligera, sin
    llamadas ni secuencias; presencia en 3–5 comunidades de
    fundadores/CTOs, aceleradoras, SaaS LatAm/España y agentes de código;
    contenido de build-in-public y recetas para builders con ingresos en
    X y LinkedIn, reutilizando las piezas de la semana; "review clinic"
    mensual; 3–5 alianzas con aceleradoras/fondos. Medir piezas
    publicadas, visitas cualificadas y trials atribuidos por lista
    (`ref=founder` / `ref=indie`, self-reported). El UGC pasa de P2 a
    **P1**.
-   **Inbound / AEO / páginas de decisión — 7,9 (20%):** **6 páginas de
    decisión antes de lanzar** (2 recetas + 4 comparativas; una receta
    para builders independientes con ingresos) y **10–20
    comparativas/alternativas + 5–10 recetas al día 90** (2–3 recetas
    para apps multi-repo, Lovable/Supabase/Next.js y entrega a clientes);
    comparativas honestas vs CodeRabbit/Copilot/CodeQL/Snyk, etc.; cada
    página mide visitante→escaneo/signup. **AEO de terceros:** reseñas y
    presencia en G2, Capterra, TrustRadius, AlternativeTo, SaaSHub,
    Reddit, YouTube, LinkedIn y X; panel de 50–100 prompts en
    ChatGPT/Claude/Perplexity; `llms.txt` como higiene, sin esperar citas
    medibles.
    Listings: GitHub Marketplace (gratuito), directorios y awesome
    lists; el cobro vía GitHub Marketplace queda para cuando se cumpla
    verified publisher + ≥ 100 instalaciones. **Product Hunt y Show HN:**
    1–2 lanzamientos, después de ≥ 100 instalaciones activadas, y se
    miden signups activados a 7 días; son picos, no motor. **Sin pSEO
    masivo.**
-   **Partners / Creators — 7,0 (20%):** **partner/creator program v0**
    con **5–10 partners de servicio** (consultores SOC 2/vCISO, agencias
    AI-builder, expertos Lovable/Supabase/Vercel, y estudios/freelancers
    que construyen apps para otros) + **5–10 creadores técnicos**
    (AppSec/DevSecOps educators, CTOs de startups AI-native, creadores de
    agentes y builders/educadores de X/LinkedIn que enseñan a crear apps
    con agentes, Lovable, Bolt, v0 o Supabase). Condiciones: **20–25%
    recurrente durante 12 meses**, cookie de 90 días, **pago por
    activación** (instalación + primer PR escaneado; nunca por vistas),
    hold/clawback y pago tras cobro; sin resellers ni channel sales.
    Invitación 1:1, recetas y co-marketing; códigos
    `ref=partner:<id>` y `ref=creator:<id>`. Medir partners activos,
    deals, CAC payback y calidad; kill si < 5 activos a 90 días o payback
    > 9 meses.
-   **Medición y experimentos — 5%:** un solo dashboard semanal (PostHog
    + Polar + Search Console) con el embudo `scan_page_view` →
    `scan_valid` → `signup` → `app_install` → `first_finding` →
    `first_fix` → `pql` → `paid`; scorecard por motion; atribución con
    `ref=scan&scan_id=`, UTM, `ref=partner`, `ref=creator`, `ref=agent`,
    `ref=indie` y self-reported "¿cómo nos conociste?" con opciones
    IA/agente/creador/partner/build in public; cohortes de trial→pago,
    NRR/GRR, costo de validaciones y cohorte Indie separada (no PQL).
    Revisiones de gate a los días 30, 60 y 90; revisión trimestral del
    mix.
-   **Paid Digital — 6,5 (0%, diferido):** no en los primeros 90 días;
    solo tras PMF y CAC payback probado.
-   **Outbound Sales — 3,6 (0%, excluido)** y **ABM — 3,7 (0%,
    excluido):** contradicen "sin asesores" y la economía de ACV bajo;
    la lista de 100 cuentas semilla y la lista de 50 builders con ingresos
    son tácticas de PLG/community, no un motion de ventas. No se usan
    SDRs, secuencias, cold email, llamadas comerciales ni plataformas
    ABM.

**Dónde están y qué resuena (evidencia en `customer-research.md` §8–§9):**

-   **Watering holes observados:** Hacker News (hilos de 100–700 puntos
    sobre revisores AI, Dependabot, Sonar, SOC 2), r/devops (ruido,
    Snyk/SonarQube, "7 herramientas"), r/SaaS / r/startups (cuestionarios
    de seguridad y primer deal enterprise), r/ExperiencedDevs /
    r/codereview / r/EngineeringManagers (calidad del review AI),
    r/cybersecurity / r/devsecops (falsos positivos), G2/Capterra/
    TrustRadius (reseñas de CodeRabbit, Snyk, SonarQube, Veracode),
    GitHub Issues de Semgrep/CodeQL/gitleaks/TruffleHog/Trivy, Stack
    Overflow y dev.to.
-   **Cuña Indie (hipótesis a validar, sin VOC propia todavía):** X y
    LinkedIn (build-in-public, indie hackers con ingresos, builders de
    Lovable/Bolt/v0/Supabase/Cursor/Claude Code, freelancers y boutiques
    que construyen apps para otros); creadores/educadores y comunidades
    de agentes. Validar con 10–15 conversaciones y la lista de 50
    builders; usar solo información pública, sin scraping ni
    automatización.
-   **Ángulos de contenido con más dolor:** (1) ruido y "revisar el
    review"; (2) cuestionarios de seguridad con evidencia de PRs; (3)
    seguridad del código de agentes sin auto-merge; (4) confianza y
    permisos del revisor (post-CodeRabbit RCE); (5) comparativas
    honestas vs CodeRabbit/Copilot/CodeQL/Snyk con foco en precisión;
    (6) builders con ingresos: proteger la app que factura, pasar la
    revisión del primer cliente empresa y entregar apps para otros; (7)
    multi-app: una suscripción Pro para todas las apps vs un plan por
    app.
-   **Lenguaje que usar:** "solo comentarios que importan", "sin ruido",
    "evidencia", "fix aplicable", "sin llamadas", "un clic y PR de fix",
    "vos mergeás, Kobudo no hace merge", "no es SOC 2: es evidencia de
    revisión". **Evitar:**
    "revisión de código con IA" genérico, "más reglas", "sin falsos
    positivos" absoluto, "certificación".

**AEO y agentes (evidencia del benchmark 19-dic-2026):** los compradores
B2B moldean su shortlist con asistentes de IA (G2: 69% cambió de
proveedor por un chatbot; Semrush: 92% dice que la IA moldeó su
shortlist); el sitio propio solo se cita en 13–32% de las menciones, por
lo que la palanca está en terceros (G2, Capterra, TrustRadius, Reddit,
YouTube, LinkedIn) + comparativas honestas + FAQ + panel de 50–100
prompts. Publicar `llms.txt` es higiene, no estrategia: no tiene efecto
medible en citas.

**Plan a 90 días (resumen; detalle operativo en `gtm-motions.md` §5,
`beachhead-segment.md` §8 y `growth-research.md` §10):**

1.  **Días 0–30 — Fundamentos, activos y validación:** escáner público
    y local, onboarding mínimo, Fix PR en 1 clic, prueba sin tarjeta,
    pricing con Indie/Pro/Team/Repo, página de confianza / Trust Center
    básico (permisos, retención, DPA, subencargados, límites), checkout y
    analítica del funnel/PQLs (`ref=scan&scan_id=`, `ref=indie`);
    **6 páginas de decisión** (2 recetas + 4
    comparativas; una receta para builders con ingresos); **3
    piezas/semana + 1 video corto** del fundador; 20–30 entrevistas;
    lista de 100 cuentas semilla con scorecard ICP **+ lista de 50
    builders independientes con ingresos** (X/LinkedIn; 20 solo dev con
    ingresos, 15 multi-app, 15 freelance/boutique); **10–15
    conversaciones con partners/creadores**; beta cerrada de free OSS con
    allowlist (10–20 repos) y créditos de evento topados; listings en
    GitHub Marketplace (gratuito), G2, Capterra, TrustRadius,
    AlternativeTo y SaaSHub.
2.  **Días 31–60 — Lanzar y activar:** lanzamiento coordinado en la
    ventana del 9-feb (Product Hunt, Show HN, GitHub Marketplace y
    directorios), con el objetivo de ≥ 100 instalaciones
    activadas antes del pico y 1–2 lanzamientos; invitación 1:1 del
    fundador a las 100 cuentas semilla + olas de builders en X/LinkedIn
    (20 en launch week + 15 siguientes); onboarding de 5–10 partners y
    5–10 creadores (incluye estudios/freelancers y builders-educadores de
    X/LinkedIn); 2–3 mini casos de estudio; página de evidencia por
    cliente en formato concierge para 5 design partners; contenido y
    presencia semanal; panel de prompts AEO y primeras reseñas en
    G2/Capterra/TrustRadius; medir signups activados a 7 días.
3.  **Días 61–90 — Convertir y duplicar:** duplicar solo los 1–2 canales
    con mejor CAC payback; publicar el hub de
    **10–20 comparativas/alternativas + 5–10 recetas**; ≥ 5
    partners/creators activos y ≥ 1 deal de partner/trimestre; revisar
    free OSS→pago y costo por repo; leer la cohorte Indie (≥ 3 pagos
    netos, trial→pago ≥ 10%, canibalización < 20%); 3–5 casos de
    estudio/referencias; loop de reporte compartido y referidos; iterar
    onboarding, PQLs y pricing con `pricing-strategy.md` (E1–E10);
    revisión go/iterate/pivot.

**Después del día 90 (condicional):** si el escáner, el Plan Indie y el
free OSS muestran señal (sin canibalización), evaluar el **Launch Pack**
(§7.4; expansión 10) como oferta one-time complementaria; mantener el
escáner gratuito y sin cambiar Indie/Pro/Team/Repo.

**Metas a 90 días** (alineadas con `beachhead-segment.md` §9,
`feature-escaner-publico.md` y `growth-research.md` §10):
2.000–4.000 visitas cualificadas; 600–1.200 escaneos válidos (H1 ≥ 40%
inician); 60–120 instalaciones o trials; 30–60 trials activados con
primer hallazgo en la misma sesión; **5–10 clientes pagos**; **trial
activado→pago piso 10% (objetivo 15%; 20–25% solo con tarjeta o ventas
asistidas)**; **PQL→pago ≥ 30–35%**; 3–5 casos de estudio/referencias;
**≥ 5 partners/creators activos y ≥ 1 deal de partner/trimestre**; free
OSS en beta con 10–20 repos y señal de upgrade ≥ 3–5% a 6 meses
(seguimiento desde el día 90); ≥ 50% de clientes nuevos por orgánico,
referidos o escáner; **CAC payback < 6–9 meses**; **costo de
validaciones ≤ 10–15% del ingreso de la cuenta**; **FP < 2%**. Señal de
agente/AEO: ≥ 5% de trials atribuibles a agentes/AEO a 60 días; si no,
posponer la expansión 3 (kit agent-native estático, CLI/MCP/marketplaces).
El **Plan Indie (V1)** se mide como cohorte aparte (no PQL): meta **≥ 3 cuentas
Indie pagas netas**, **trial→pago Indie ≥ 10%** (kill < 8%), **≥ 10–15
trials desde la lista de 50 builders**, **≥ 70% de clientes Indie
net-new**, **< 20% de canibalización** (downgrades de Pro/Repo), **costo
de validaciones ≤ 10–15%** del ingreso Indie y **soporte por cuenta
≤ 1.5× el promedio**; si no cumple, se pausa la lista de 50 y la
promoción de la cuña (el plan sigue self-serve). El **Launch Pack** queda
fuera de las metas de 90 días (experimento post-lanzamiento).

**Medición:** North Star de GTM = clientes pagos self-serve con primer
hallazgo en la misma sesión. Un solo dashboard semanal (PostHog + Polar
+ Search Console) con el embudo `scan_page_view` → `scan_valid` →
`signup` → `app_install` → `first_finding` → `first_fix` → `pql` →
`paid`; scorecard por motion (PLG, founder/community, inbound/AEO,
partners/creators, medición) y atribución (`ref=scan&scan_id=`, UTM,
`ref=partner`, `ref=creator`, `ref=agent`, `ref=indie`, self-reported
"¿cómo nos conociste?" con opciones IA/agente/creador/partner/build
in public). PQL = repo activo +
primer PR revisado + primer fix aplicado + ≥ 2 devs activos; alerta
in-app/email al ocurrir y nudge el día 7 del trial. Cohortes de
trial→pago, NRR/GRR por cohorte (mediana de referencia en ACV < USD 12k:
NRR 98%), uso y costo de validaciones. **Fix PR (V1):** % de hallazgos
elegibles con Fix PR ofrecido → PR abierto, merge rate a 7 días, % de
hallazgos resueltos vía Fix PR, tiempo a "Fix verificado", generador
(IA vs plantilla), verificación al primer intento, latencia/costo por fix,
PRs de fix cerrados sin merge y errores/incidentes de escritura. **Plan Indie (V1):** cohorte separada (no PQL);
medir escáner→pago, lista de 50 builders→trial, trial→pago, % net-new vs
downgrade de Pro/Repo, upgrade a Pro/Repo/Team, churn, costo de
validaciones y soporte; **Launch Pack** se mide aparte si se activa
post-90. Revisión de gate a los días 30, 60 y 90; revisión trimestral del
mix.

**Experimento E-Fix — Fix asistido por agente y skill estática (expansión
3, Ola 2 — no V1; flag por repo/PR al activarse):**
hipótesis: agregar prompt/patch copiable + GitHub Check autenticado con
JSON + skill estática `use-kobudo` (Spec 07) (vs "Apply suggestion" solo)
sube ≥ 5–10 pp los hallazgos re-chequeados como resueltos en ≤ 7 días sin
más feedback negativo. Método: 5–10 design partners; 8–10 tareas con
Claude Code/Cursor/Codex (5 agente vs 5 humano) sobre PRs sembrados +
test de inyección; re-chequeo obligatorio. Medición: % de hallazgos
resueltos vía agente, % de prompts/skills copiados y usados, % de fixes
que pasan re-chequeo a 7 días, intentos por hallazgo, incidencias de
inyección/parseo y feedback negativo/FP. Éxito: ≥ 20% de hallazgos
resueltos vía agente, ≥ 5/10 tareas sin ayuda, lift ≥ 5 pp en fix rate a
7 días. Kill: lift < 5 pp o < 30% de prompts usados; inyección/parseo >
5% → dejar solo botón copiable o apagar bloque; feedback negativo +2 pp
→ revertir. Esfuerzo: 1–2 semanas dev + diseño (E-Fix base) + 1–3
dev-days + 1–2 QA de la skill estática (Spec 07); leer a los 30–45 días
de activada la expansión 3.

**Gate Fix PR — Fix PR en 1 clic con IA (V1, feature central, flags
`fix_pr` global/por repo y `fix_pr_llm` para el path IA):** hipótesis:
para hallazgos con fix verificable, generar el parche con IA, verificarlo
estáticamente y abrir un PR draft con un clic-confirmación sube ≥ 5 pp la
tasa de fixes verificados en ≤ 7 días frente a `Apply suggestion`/copiar
fix y reduce el tiempo a fix. Medición: cohortes por repo/PR (flag o
antes/después) desde el día 1; leer a 14–30 días post-launch. Éxito: ≥ 40%
de hallazgos elegibles con Fix PR abierto, errores de creación ≤ 2%,
merge rate ≥ 40–50% en ≤ 7 días, adopción ≥ 30% de los fixes elegibles,
costo por fix con IA y latencia dentro de umbral, 0 falsos "Fix
verificado". Kill/pausa: merge rate < 30% en los primeros 20 PRs de fix,
3 PRs de fix cerrados sin merge en fila por repo, cualquier escritura
fuera de `kobudo/fix/...` o incidente de permisos, falso "Fix
verificado", incidente de prompt injection/escape de políticas, costo por
fix fuera de umbral, o feedback negativo +2 pp → pausar `fix_pr_llm` (o
`fix_pr`) y volver a plantillas/`Apply suggestion`/copiar fix; no
insistir con escritura.

**Growth loops (resumen; detalle en `growth-strategy.md`):** cinco loops
evaluados (viral, collaboration, usage, UGC y referral). Loop primario:
**viral del escáner** (escaneo → reporte enmascarado compartido → vistas
del par → nuevo escaneo → instalación/trial; share rate ≥ 3%,
vistas→escaneo ≥ 10%, k_escáner ≈ 0,10: amplificador, no auto-sostenible
por sí solo). Loop secundario: **collaboration** (comentario en el PR →
revisores del equipo → invitar al equipo y sumar repos → upgrade;
multiplicador 1,5–2× de repos/devs a 60 días). Le siguen **usage**
(evidencia + feedback → precisión → retención/NRR; P1) y **UGC**
(biblioteca pública de hallazgos reales; el Founding Benchmark queda en
la expansión 7; pasa de P2 a **P1**); **referral** (pares/CTOs con
recompensa acreditada tras el pago del referido, P2). Se suman tres flywheels: **prueba/evidencia**
(cada revisión y página de evidencia reduce fricción y alimenta el
benchmark), **equipo/evidencia enterprise** (CTO → revisores → cliente
enterprise) y **ecosistema** (partners/creadores + reglas/OSS acotado).
North Star de growth: **WART — equipos activos que revisan al menos 1 PR
por semana**; guardrail: CAC payback < 6–9 meses y CAC < 1/3 del LTV. El
detalle de coeficientes, experimentos S1–S13, CAC por canal y plan a 90
días está en `growth-strategy.md`.

**Guardrails:** no contratar SDRs, ejecutivos de venta (AEs), sales
engineers ni ABM; no outbound masivo, ads significativos antes de
validar conversión y payback, eventos con stand, descuentos a medida ni
promesas de compliance; no escalar tráfico hasta que H1/H2 y la
activación funcionen. No hacer pSEO masivo, rage-bait, clippers pagados
por vistas ni métricas infladas; no prometer `llms.txt` como canal ni
abrir un free tier privado permanente; free OSS y event credits tienen
tope, allowlist y kill (free OSS→pago < 3% a 6 meses o costo > umbral →
invitación manual; evento con activación < 30% o costo > CAC objetivo →
reducir a 1 evento/trimestre). Si el free OSS o los créditos superan el
umbral, se recortan antes de recortar el core. No usar marcador HTML
oculto para agentes (expansión 3): el Check JSON se emite desde la App
autenticada y el prompt se genera server-side con texto del PR tratado
como dato; no auto-merge. Con Fix PR en V1 (Spec 06), la App única escribe solo en
`kobudo/fix/...` tras clic-confirmación y nunca en `main` ni en la rama
del autor. El Plan Indie se lanza en V1 con límites estrictos (1 dev/1
repo; sin equipo/SSO/API/reglas custom; upgrade forzado al segundo repo o
dev) y se mide como cohorte aparte; no lanzar el Launch Pack antes del día
90 ni cambiar Pro/Team/Repo; no pagar a creadores por vistas; no prometer
sub-cuentas multi-cliente/white-label (Plan Agencia, Ola 3). El detalle de
riesgos,
anti-patrones, supuestos, herramientas y presupuesto indicativo está en
`gtm-motions.md` y `growth-research.md` §10.
