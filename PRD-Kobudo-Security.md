# PRD --- Kobudo Security (AI-Powered Pull Request Security)

**Producto:** Kobudo Security — revisor de seguridad especializado en Pull Requests de GitHub (*security review for every pull request* / *revisión de seguridad para cada pull request*).
**Nombre y marca (decisión, 20-dic-2026):** **Kobudo** (japonés 古武道, *kobudō*: "el camino marcial clásico", las artes marciales antiguas de Okinawa). Pronunciación: "ko-BÚ-do" (ES) / "ko-BOO-doh" (EN). El nombre va siempre acompañado del descriptor de categoría: **Kobudo Security** (Kobudo no dice "seguridad" por sí solo). Tagline: *Old-school defense for every pull request.* / *Defensa de vieja escuela para cada pull request.*
**Naming:** nombre elegido por el fundador entre los finalistas de la ronda 4 (`product-naming-kanso-vein.md`; también en `product-naming-universal.md`). Verificación de escritorio al 20-dic-2026: `kobudo.com` aparcado en Afternic (en venta), `kobudo.ai` registrado sin web activa y `kobudo.dev`, `.io`, `.app` y `.security` libres (RDAP/DNS/HTTP); sin búsqueda formal de marcas ni reserva de dominios todavía (siguientes pasos en `product-naming-kanso-vein.md` §9). Usos previos del nombre: escuelas y tiendas de artes marciales (kobudo.de, kobudo.co.jp, kobudomart.com) y KOBUDO LIMITED (UK); ningún producto de software o seguridad homónimo.
**Nota de renombrado:** este archivo se llamaba `PRD-AI-Powered-Pull-Request-Security.md` y se renombró a `PRD-Kobudo-Security.md` el 20-dic-2026; las referencias internas de los demás documentos ya apuntan al nuevo nombre.
**Nota de alcance V1 (20-dic-2026):** por decisión del fundador, **Fix PR en 1 clic con IA (Spec 06 v0.2, IA-first)** es feature central de V1 (mínima fricción estilo Railway/CheckVibe desde el día 1). La IA escribe el parche (las plantillas deterministas son fast path), se verifica estáticamente en una copia efímera aislada (reglas + re-análisis contextual; **sin sandbox de ejecución ni tests/build del repo en V1**) y un clic-confirmación abre un PR draft en rama nueva. **Modelo de permisos confirmado (20-dic-2026):** App única con `contents: write` desde el install (write opt-in separado estilo CheckVibe descartado para V1); la escritura se limita por código al flujo de Fix PR, sin merge ni push a `main`/rama del autor. Detalle en `06-fix-pr-v1.md` y `specs/00-indice-friccion-cero-top5.md`. **Escáner y agent-native (revisado 21-dic-2026):** el **escáner público/local se mantiene en V1**; el **kit agent-native estático (Spec 07)** —`AGENTS.md`, `install.md` público, skill/prompt versionada `use-kobudo`, página `/for-agents`, Check JSON autenticado y botón "Copiar instrucción para mi agente"— y el **experimento E-Fix** salen de V1 y pasan a la **expansión 3 (Ola 2, post-lanzamiento)**, condicionados por señal (≥ 5% de trials atribuibles a agentes y ≥ 10% de signups nuevos agente-asistidos, o ≥ 3 cuentas pagas lo piden). **Trust Center (revisado 21-dic-2026):** V1 incluye la página de confianza básica y la pantalla de permisos; el **Trust Center completo** (métricas públicas de precisión con metodología, VDP y plan de respuesta a incidentes) y la recolección del **Founding Benchmark** pasan a la **expansión 7** (Ola 2, post-lanzamiento).
**Nota de stack, cobro y cupo V1 (22-dic-2026):** stack y hosting decididos en `docs/adr/` (Railway para web y worker persistente, Supabase para Postgres y Auth, Polar como Merchant of Record sin integración directa con Stripe; Polar procesa los pagos con Stripe; ver ADR-0001 a ADR-0004). La unidad de cupo es **validación** = 1 corrida de IA por repo + PR + head SHA (análisis contextual y validación selectiva de esa pasada, hasta 1 reintento), más 1 validación por Fix PR con IA al crearse cuando al menos un fix usa IA (mixto consume 1; solo plantillas consume 0); el escaneo de onboarding consume como máximo 1 validación si ejecuta análisis contextual; plantillas, reglas deterministas, comentario, Check, re-chequeo determinista y feedback no consumen (ADR-0009). El tope es 10 Fix PR/mes/repo total para todos los planes y el trial, contando solo Fix PR creados; los cupos son mensuales desde el inicio de la suscripción, también en anuales (ADR-0009/0010). En V1 los créditos adicionales son solo crédito manual de soporte (sin pack automático), Fundadores es cupón manual en Polar, el trial de 14 días es uno por cuenta GitHub y vence a read-only sin auto-cobro, los impagos tienen 7 días de gracia propia con reintentos Polar hasta el día 21, las supresiones activas y su auditoría se conservan mientras la instalación siga activa (ADR-0007/0010/0011) y PostHog es Cloud EU anónimo server-side (ADR-0012). Para construir/staging con el fixture sintético puede usarse un proveedor LLM dev-only sin crédito Anthropic (OpenRouter free pinned no chino, `LLM_PROVIDER=openrouter_dev`), nunca con datos de clientes ni en producción; producción usa Anthropic Claude como proveedor (adaptador único, modelo frontera único pinned por snapshot exacto; OpenAI solo como fallback condicional si se habilita; ver ADR-0008/0012 y nota de privacidad, cupos y operación V1).
**Nota de arquitectura, cobertura, hallazgos y Fix PR V1 (24-dic-2026):** decisión del fundador. **Arquitectura V1:** híbrida de un solo agente, sin multiagentes: workflows determinísticos + Repository Context read-only + Single Security Agent + Harness + skills internas versionadas + tools/analyzers/parsers + Fix Engine + Independent Verification Engine estático + GitHub Writer + Reporting/coverage. El Security Agent se invoca solo cuando hace falta investigar contexto/falsos positivos/posible fix y corre bajo el Harness (contexto, tool allowlist, argumentos validados, iteraciones, tokens, tiempo, costo, reintentos, stop conditions, auditoría y permisos en código determinístico); el agente puede leer el repo con tools read-only y proponer diagnóstico/parche, pero no puede escribir archivos, hacer git push, crear ramas/PRs, tener tokens GitHub ni secretos, ni ejecutar shell/red/MCP/BD/tests/build/código del repo. La escritura es exclusiva del GitHub Writer y solo ocurre tras verificación estática superada y autorización humana en V1. **Cobertura V1 (cuatro verticales tecnológicos):** JS/TS (`.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`), Python (`.py`), PHP (`.php`) y SQL/PostgreSQL/Supabase (`.sql`, migraciones y código cliente/servidor estático); Go, Java, Ruby, C#, Rust, C/C++ y demás lenguajes quedan fuera de V1 (expansión 1). **Clases V1:** (1) ejecución dinámica de código en JS/TS, Python y PHP, determinista + Fix PR (TS/JS existente; Python `eval`, `exec`, `compile` dinámico; PHP `eval` dinámico); (2) inyección de comandos en JS/TS, Python y PHP, determinista + Fix PR (TS/JS existente; Python `os.system`, `os.popen`, `subprocess` con `shell=True` y comando no literal; PHP `shell_exec`, `system`, `exec`, `passthru`, `popen`, `proc_open` con argumento no literal); (3) XSS / sinks HTML: JS/TS determinista (existente) y Python/PHP contextual en primera instancia (Jinja/Django `|safe`/`mark_safe`, plantillas PHP, escapes), con regla determinista acotada solo si el corpus la justifica y sin prometer paridad determinista; (4) SQL injection y NoSQL injection en código JS/TS, Python y PHP, contextual con validación selectiva (descarta ORM, consultas parametrizadas, query builders y patrones seguros) + Fix PR verificado cuando aplique, sin resolverlo con regex ingenuas; (5) seguridad estática de PostgreSQL/Supabase sobre migraciones `.sql` y código cliente/servidor, sin conexión a BD: tablas en esquema expuesto/public sin `ENABLE ROW LEVEL SECURITY`; políticas RLS permisivas (`USING (true)`, `WITH CHECK (true)` y equivalentes triviales) para roles expuestos (`anon`/`authenticated`); privilegios excesivos a `PUBLIC`/`anon`/`authenticated` sobre tablas, vistas, funciones o secuencias; `SECURITY DEFINER` sin `search_path` endurecido; migraciones que desactivan RLS o eliminan políticas de protección; `service_role`, credenciales privilegiadas o connection strings en variables cliente (`NEXT_PUBLIC_*`, `VITE_*`) o código de navegador; SQL dinámico en PL/pgSQL con concatenación cuando el análisis contextual lo confirme; contexto de DB/Supabase (esquema, migraciones, roles, políticas, cliente, ruta, exposición real) para investigar; sin conexión a BD, sin `anon key probe`, sin tocar dashboard/RLS en vivo, sin dialecto SQL completo ni configuración runtime de BD (el "anon key probe" en vivo estilo CheckVibe queda fuera de V1); (6) detección de prompt injection en apps del cliente: única clase beta V1, acotada a JS/TS, Python y PHP donde datos no confiables (usuario, externos, retrieval) llegan a prompts/instrucciones sin delimitación o separación de instrucciones adecuada (la falta de allowlist de tools es impacto/contexto, no disparador aislado; sin probing en vivo ni ejecución); beta es estado elegido no comercializable, flag apagada por defecto en producción y solo interno/allowlist/design partners con limitación visible; debe pasar su gate duro de precisión incluso para allowlist (staging sintético puede probarla), si no lo pasa se apaga y pasa a expansión 2, y pasar el gate no la promueve automáticamente a activa/comercializable sin decisión explícita del fundador; su Fix PR en beta solo corre dentro de allowlist y sin promesa comercial; para `confirmed` rige ancla determinista reproducible + segunda pasada; no se promete en Trust Center ni marketing hasta activarla; las demás clases sin eval quedan apagadas, no beta automática. La **defensa propia** de Kobudo contra prompt injection es obligatoria en todas las llamadas LLM (texto del PR/repo como dato delimitado no confiable, system prompt inmutable, salida estructurada validada, suite de inyección) y es distinta de la detección beta en apps del cliente. **Matrices y hallazgos:** detección, autofix y verificación son capacidades distintas y se declaran por tecnología/lenguaje × clase × estado (activa/beta/apagada) × tipo de verificación (estática); solo clases/lenguajes con evidencia de eval pasada están activos/comercializables. El pipeline de falsos positivos V1 es: detección determinística → recuperación de contexto cross-file → investigación del Security Agent cuando corresponde (presupuesto limitado) → validación selectiva + verificación independiente con evidencia técnica (segunda pasada contextual independiente con rúbrica fija como llamada nueva y stateless del Workflow, mismo modelo pinned, contexto propio, sin ver el veredicto ni el razonamiento de la primera pasada; `confirmed` exige además al menos un ancla determinista reproducible que sustente el hallazgo, no solo que parsee bien; la segunda pasada solo corrobora o veta; si falla, hay timeout, no hay ancla o veta, no se publica `confirmed` y queda máximo `likely`/`unverified` interno; los hallazgos de reglas deterministas ya tienen ancla y no necesitan segunda pasada LLM; sin ancla la clase queda apagada, no beta automática; al verificar un parche ve el código/parche resultante, no el razonamiento del agente ni confía en su afirmación) → clasificación y publicación. Estados internos estables: `confirmed` (evidencia suficiente; **único que se publica** en comentario/Check), `likely` (indicios fuertes, falta prueba; métrica interna, no se publica), `unverified` (no se pudo comprobar; métrica interna, no se publica) y `false_positive` (requiere evidencia de que no corresponde, p. ej. parametrización/sanitizador comprobado, código muerto/fixture, ruta inalcanzable; nunca se clasifica falso positivo solo porque el agente no pudo demostrar explotabilidad). Cobertura parcial e `Inconcluso`: si hay al menos un `confirmed` y un path requerido falló/quedó incompleto (capacidad activa para ese PR/lenguaje; analizador/etapa obligatoria), comentario y Check publican los hallazgos con nota visible `cobertura parcial: motivo` y Check neutral; `Inconcluso` solo cuando no hay ningún `confirmed` y falló/quedó incompleto un path requerido; clase apagada, beta no habilitada, lenguaje no soportado o regla no aplicable no es fallo de cobertura; candidatos fallidos internos (`unverified`/sin veredicto/omitidos en evals); nunca “sin hallazgos” con fallo requerido sin `confirmed`. Evals obligatorias por lenguaje × clase (precisión, recall, FP, cross-file, evidencia, fixes verificados, regresiones, costo/latencia, suite de inyección); sin pasar gate no se activa la clase/skill. **Fix PR:** el Fix PR aplicado es la única remediación del producto; se eliminan de la app `Copiar fix`, `Ver fix` y `Apply suggestion` como caminos de fix (también en la tarjeta). Para hallazgos `confirmed` sin autofix seguro/verificable (rotación de secretos, cambios de arquitectura/auth, decisiones de negocio, RLS/políticas que requieren decisión, credenciales, etc.) se muestra hallazgo + motivo + acción humana requerida, sin PR dudoso ni promesa de autofix. El Fix Engine aplica plantillas determinísticas o propuesta estructurada del Security Agent en copia efímera aislada con parser puro/allowlist; el Independent Verification Engine verifica estáticamente sin confiar en el LLM (desaparece el hallazgo objetivo con mismas versiones de reglas/analizadores, sin hallazgos nuevos relevantes, segunda pasada contextual independiente si aplica, políticas de diff y sintaxis; máximo 1 reintento). Fallo de verificación/permiso/protección/API no crea rama/PR ni publica parche (lote atómico todo-o-nada); el Fix PR abierto muestra la etiqueta canónica con estado superada y `verification.state=verified` sin insignia; `Fix verificado` es el estado final del hallazgo original solo tras re-chequeo de un Fix PR de Kobudo mergeado/aplicado con verificación estática superada (no garantía funcional); corrección manual o con agente propio (o Fix PR cerrado sin mergear) se muestra como `Corregido manualmente`/`Resuelto fuera de Kobudo · re-chequeo` sin insignia ni etiqueta canónica; `fix_verified` conserva `via=fix_pr|manual|agent|unknown` y solo `via=fix_pr` corresponde a la insignia visible; no se ejecuta código/tests/build del repo. Lotes determinísticos de hasta 5 hallazgos sin deselección en V1, atómicos todo-o-nada: si cualquier fix falla generación/verificación/políticas no se crea rama/PR; se muestran resultados por hallazgo, el fallido queda fuera de los siguientes lotes y los que pasaron quedan elegibles para nueva confirmación manual ya mismo si no hay Fix PR abierto (respetando cupos/flags/kill switches); con un Fix PR abierto no se ofrece otro hasta cerrarlo/mergearlo y los que exceden 5 quedan en espera; un fallo de lote no consume cupo del cliente pero sí el tope global de gasto. Generador por fix o resumen `Mixto: IA + plantilla` con detalle; página previa de confirmación solo con datos conocidos (sin “archivos estimados” ni generador único) y copy condicionada al path real (plantilla no menciona al Security Agent; lote con IA informa que se usará IA). V1 autoriza por lote con un clic-confirmación (POST autenticado, permiso write, CSRF/token de un solo uso; nunca por GET; revalidar SHA original antes de escribir), solo PRs del mismo repo (forks fuera del autofix V1 y soporte en expansión 2), auto-Fix opt-in sin clic en expansión 2, máximo 5 hallazgos por Fix PR y 1 Fix PR abierto por PR original. La UI, el Check, el PR y la página de confirmación muestran el tipo de verificación (`Verificación estática (no ejecuta tests ni build)`; la verificación funcional en sandbox queda en expansión 2). El `GitHub Writer` usa tokens de instalación de vida corta emitidos on-demand solo para él, en memoria, no persistidos/logueados y nunca accesibles al agente/resto de módulos; la escritura queda auditada con rate limits, alertas y kill switch, y el threat model de Fundaciones/Slice 3 cubre backend/clave comprometidos (ADR-0005). Ningún path LLM de producción (análisis contextual, agente, validación selectiva, fixes, “Explicame más simple” si usa LLM o fallback condicional como OpenAI, con misma regla ZDR/no-training y snapshot pinned) corre sin Anthropic pagado, modelo pinned y no-training/ZDR verificados; si falta, producción corre solo deterministas + fallback honesto y el Trust Center no afirma ZDR/no-training; el snapshot exacto de Anthropic se elige y registra en la spec de Slice 2 con su verificación ZDR. **Escáner:** `/scan` y `/scan/local` (sin LLM, sin agente, ADR-0013) siguen en V1, deterministas; `/scan` solo URLs canónicas de PR públicos de `github.com` con API pública sin credenciales, sin redirects y con límites/rate limit (privado o inexistente = mismo estado); `/scan/local` corre 100% en el navegador con reglas isomorfas, sin red ni registro. Reutilizan reglas deterministas incluidas Python/PHP y DB/SQL; las clases contextuales (SQL/NoSQLi, XSS Python/PHP y prompt injection beta) no aparecen en el escáner público. No tienen permiso de escritura ni instalación, así que no aplican Fix PR: el resultado es detección + explicación/impacto + CTA contextual para instalar la App y obtener un Fix PR, **sin `Copiar fix`**. El reporte enmascarado compartible guarda solo hallazgos/reglas/severidad/impacto/ubicación enmascarada (sin código, diff crudo, secretos ni rutas sensibles), con URL aleatoria no adivinable, `noindex`, TTL 24 h y purga al vencer. No se promete cobertura de lenguajes fuera de V1, escaneo de BD en vivo, DAST, ejecución de código del repo ni "100% OWASP".
**Nota de cierre de evals, confianza y copy (24-dic-2026):** el protocolo de evals y sus pendientes numéricos se rigen por ADR-0015: verdad humana independiente con etiquetado ciego, revisor humano externo independiente designado antes del gate de Slice 2 (NDA/presupuesto), doble revisión en hold-out, hold-out en almacén privado separado cifrado fuera del repo (solo manifiesto/hash en repo; acceso caso por caso solo adjudicadores, implementadores solo agregados, runner solo agregados y log, sin código crudo en evidencia/logs), corpus OSS con allowlist permisiva (MIT/Apache-2.0/BSD-2-Clause/BSD-3-Clause/ISC/0BSD/CC0) y campos por caso URL/commit/SPDX/atribución/NOTICE/fragmento mínimo (excluye copyleft/desconocidas/sin licencia salvo decisión explícita), `tasa_fp_publicada` en cohorte rolling de 90 días por primera publicación sobre repos reales (clientes, design partners, allowlist o pruebas internas en repos reales, aunque la clase esté en beta; repo real = fuera de staging/fixtures; solo fixtures sintéticos/staging fuera; beta sin opt-out y si se apaga sus publicaciones siguen en la cohorte histórica), unidad por `(instalación/repo, PR, huella/ID estable)`, auditoría humana del 100% en V1 y adjudicación con evidencia, y reporte de positivos particionado en `TP confirmado`/`likely`/`unverified`/`omitidos`/`descartados internamente como false_positive` con `tasa_no_confirmados = 1 - recall confirmado`. Los umbrales numéricos por lenguaje × clase × capacidad que no tienen evidencia quedan como pendientes explícitos en ADR-0015, con dato faltante, aprobación del fundador y lugar de fijación en la spec de Slice 2 (detección/contexto) o Slice 4 (autofix/verificación); Fundaciones solo construye esqueleto/corpus/splits/hold-out/protocolo/fórmulas, sin fijar números; ningún umbral se considera activo antes de registrarse con evidencia y aprobación. Los límites operativos del Harness/Repository Context (archivos, bytes, tokens, llamadas, iteraciones, tiempo y costo por job/herramienta; máximo 1 reintento ya fijado) y el snapshot exacto de Anthropic quedan como pendientes explícitos en la spec de Slice 2 (Slice 4 para verificación/fix), con defaults conservadores por env y techo duro en un único módulo, aprobados por el fundador antes de habilitar path LLM; costo/latencia y cupos se re-baselinean con costo real en Slice 4/5b. Hasta entonces la capacidad queda apagada; **beta** es estado elegido no comercializable (V1 solo prompt injection; flag apagada por defecto en producción, solo interno/allowlist/design partners con limitación visible, sin anuncio en Trust Center/marketing y sin contar como activa; debe pasar su gate duro incluso para allowlist y pasar el gate no la promueve a activa/comercializable sin decisión explícita del fundador; Fix PR beta solo en allowlist sin promesa comercial; las demás clases sin eval quedan apagadas, no beta automática). La fricción de instalación por permisos se mide con los eventos anónimos agregados, ventana rolling de 90 días y umbrales de ADR-0012; solo una señal material abre reevaluación post-V1 de write opt-in o segunda App con ADR, sin cambiar V1. El Trust Center básico publica el riesgo residual de backend/clave comprometidos con la copy canónica ES/EN de ADR-0005 y sin prometer inmunidad, SLA ni plan de incidentes/VDP (expansión 7); no-training/ZDR solo se afirma cuando estén verificados y activos. La copy final ES/EN de la verificación estática y la matriz superficie × estado viven en `06-fix-pr-v1.md` §6; el Check V1 sigue siendo estado + resumen + enlace (`details_url`), sin JSON para agentes, annotations ni payload legible por máquina, y admite la nota `cobertura parcial: motivo` / `Inconcluso` según ADR-0014.

**Nota de privacidad, cupos y operación V1 (24-dic-2026):** el agente lee archivos del repo bajo demanda (además del diff) con contexto mínimo al LLM; sin guardar código, diff, comentarios, prompts ni respuestas LLM en DB/logs/errores/caché/observabilidad; sin índice persistente (índice efímero por job permitido); solo metadatos (repo/PR/head SHA, hallazgo regla/archivo/línea/severidad/huella HMAC/estado/confianza, IDs de comentario/Check, Fix PR, auditoría, costos/tokens estimados, estado cuenta/plan); evidencia en memoria/efímera; tokens de instalación de vida corta emitidos on-demand solo al GitHub Writer/token broker, en memoria, nunca persistidos/logueados ni accesibles al Security Agent; retención existente por plan + excepción de supresiones/auditoría. Trust Center básico actualizado explica lectura de repo, qué se envía al LLM, no persistencia de código, no entrenamiento y retención/ZDR acordados (afirmados solo cuando estén verificados y activos); completo/métricas/VDP/incidentes/Founding Benchmark siguen en expansión 7. Producción con Anthropic Claude como proveedor (adaptador único, modelo frontera único pinned por snapshot exacto en env elegido/registrado en la spec de Slice 2 junto con la verificación ZDR, sin alias flotante; upgrade solo deploy + evals; ningún path LLM de producción corre sin Anthropic pagado/modelo pinned/no-training/ZDR verificados; OpenAI fallback condicional solo si se habilita con igual ZDR/no-training y snapshot pinned); excepción dev-only staging `openrouter_dev` free con fixtures sintéticos únicamente (producción la rechaza; no es subencargado). La unidad de validación es 1 corrida de IA por repo + PR + head SHA: análisis contextual + investigación del Security Agent/Harness + validación selectiva, dedupe y máximo 1 reintento; tools read-only/context retrieval determinístico no consumen cupo; Fix PR con IA consume 1 validación adicional al crearse si al menos un fix usa IA (mixto 1; solo plantillas 0); onboarding: reglas deterministas 0 cupo y máximo 1 análisis contextual consume 1 validación si hay cupo y path activo; fallo, lote atómico fallido o Fix PR no creado no consume cupo del cliente pero sí tope global de gasto; deterministas/comentario/Check/re-chequeo/supresión/feedback no consumen (si "Explicame más simple" usa LLM, solo cuenta contra el tope global). Los cupos/precios actuales (Indie 5, Pro 30, Team 150, Repo 30 validaciones/mes; 10 Fix PR/mes/repo; trial 30/10; USD 19/29/49/59 etc.) se mantienen como baseline aprobado, pero la unidad incluye agente y debe **re-baselinearse con medición real de costo antes de producción**, sin inventar cifras nuevas; se mantienen topes duros, tope global de gasto USD 200/mes inicial (subtopes staging/producción), alertas y kill switches. Flags `fix_pr`, `fix_pr_llm`, `billing`, `scanner` y por clase/lenguaje/skill/agente: apagadas por defecto en prod, staging tras evals, prod primero repo(s) de prueba; sin raw logs; sin nuevo SaaS/subencargado sin ADR + Trust Center; PostHog Cloud EU anónimo server-side (ADR-0012). Sin live DB probing/DAST (sin conexión a Supabase/Postgres en vivo, sin anon key probe, sin dashboard/RLS live; si se evalúa, ADR y decisión aparte). La UI/UX y flujos V1 existentes se mantienen: GitHub App, comentario único, Check básico sin JSON para agentes, re-chequeo push, feedback/supresión ("Esto no es un problema", "Explicame más simple"), login/sesión GitHub, onboarding mínimo, trial/planes/cobro Polar, Trust Center básico, páginas, free OSS beta, event credits, evidencia concierge.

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
repositorio con una **arquitectura híbrida de un solo agente**: workflows
deterministas + Repository Context read-only + Single Security Agent bajo
un Harness que controla tools read-only, presupuesto y límites + skills
internas versionadas + Fix Engine + Independent Verification Engine
estático + GitHub Writer + reporting/cobertura (sin multiagentes ni agente
con escritura). Explica por qué un cambio podría ser vulnerable, aporta
evidencia comprensible y aplica verificación estática independiente para
reducir falsos positivos; solo los hallazgos `confirmed` se publican
(`likely`, `unverified` y `false_positive` son estados internos con reglas
propias). En V1 la cobertura se declara por lenguaje/tecnología × clase ×
estado × tipo de detección: JS/TS, Python, PHP y SQL/PostgreSQL/Supabase
(reglas estáticas de BD sin conexión ni prueba en vivo) son los cuatro
verticales; las clases V1 cubren ejecución dinámica de código e
inyección de comandos deterministas, XSS y SQL/NoSQLi contextuales,
seguridad de BD estática (RLS, políticas, privilegios, `SECURITY DEFINER`,
migraciones y exposición de credenciales) y detección de prompt injection
en apps del cliente como única clase beta V1 (estado elegido, no
comercializable, gate duro incluso para allowlist, sin prometerla hasta
activa; scope datos no confiables en prompts/instrucciones sin
delimitación/separación adecuada en JS/TS/Python/PHP, sin probing ni
ejecución), mientras la defensa propia de Kobudo
contra prompt injection sigue siendo obligatoria y otros lenguajes quedan
fuera de V1 (detalle en la nota de cobertura V1). Después propone una
corrección revisable: **el Fix PR aplicado es la única remediación del
producto**; para hallazgos `confirmed` con fix verificable, la IA escribe
el parche (con plantillas deterministas como fast path), el Fix Engine lo
aplica en copia efímera aislada, el Independent Verification Engine lo
verifica estáticamente sin ejecutar código/tests/build del repo y un
clic-confirmación abre un PR draft en una rama nueva contra la rama head
del PR original; el desarrollador lo revisa y mergea (nunca hay
auto-merge). Para hallazgos `confirmed` sin autofix seguro/verificable se
muestra el hallazgo, el motivo y la acción humana requerida, sin PR
dudoso ni "Fix verificado"; ya no hay `Copiar fix`, `Ver fix` ni `Apply
suggestion` como caminos de fix (el kit agent-native estático y E-Fix son
expansión 3, post-V1). Está diseñado para comprarse y activarse sin vendedores: el equipo conoce la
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
    llamadas. Si un hallazgo tiene fix verificable, puede abrir un Fix PR
    draft con un clic-confirmación y mergearlo él mismo; el kit
    agent-native completo es expansión 3, Ola 2 (no V1).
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
    con los permisos exactos de GitHub, qué se lee y qué no, lectura del
    repo bajo demanda por el agente con tools read-only y contexto mínimo
    (sin índice persistente), qué se envía al LLM, retención de datos, no
    persistencia de código/diff/comentarios/prompts/respuestas LLM, no
    entrenamiento, retención/ZDR acordados (afirmados solo cuando estén verificados y activos), subencargados, DPA y cobertura actual declarada por lenguaje/tecnología × clase × estado (activa/beta/apagada) × tipo de verificación (estática), con matrices separadas de detección, autofix y verificación; beta es estado elegido no comercializable (V1 solo prompt injection; resto sin eval apagado). Explica por qué la App única pide
    `contents: write` (crear la rama y el PR draft del Fix PR solo tras
    verificación y clic; nunca merge, approve, force-push, push a `main`
    ni a la rama del autor), que el Security Agent no recibe tokens ni
    secretos y que los tokens de instalación son de vida corta, no
    persistidos y exclusivos del GitHub Writer (ADR-0005). El Trust Center
    publica además el riesgo residual de backend/clave comprometidos con la
    copy canónica ES/EN de ADR-0005, recomienda branch protection/rulesets y
    no promete inmunidad, SLA de notificación ni plan de incidentes/VDP
    (expansión 7). El Trust Center
    declara también los **límites del revisor** (no ejecuta código/tests/
    build del repo, no hace merge, el análisis es del diff + contexto
    read-only, puede haber "inconcluso" con motivo, solo `confirmed` se
    publica, no se conecta ni prueba una BD en vivo, la seguridad de BD es
    estática; el Fix PR abierto muestra la etiqueta canónica con estado superada y `verification.state=verified` sin insignia; `Fix verificado` es estado final del hallazgo original solo tras re-chequeo de un Fix PR de Kobudo mergeado/aplicado con verificación estática superada; corrección manual/own agent o Fix PR cerrado sin mergear → `Corregido manualmente`/`Resuelto fuera de Kobudo · re-chequeo` sin insignia ni etiqueta canónica; la UI/Check/PR muestran el tipo de verificación `Verificación estática (no ejecuta tests ni build)`; verificación funcional solo en sandbox de expansión 2; la única beta V1 es prompt injection en apps del cliente (estado elegido, no comercializable, gate duro incluso para allowlist, pasar gate no promueve a activa sin decisión explícita, scope datos no confiables a prompts/instrucciones sin delimitación/separable en JS/TS/Python/PHP, sin probing/ejecución), distinta de la defensa propia de Kobudo contra prompt injection) y por qué es independiente
    del agente que escribe código. Las **métricas
    públicas de precisión** (agregadas y con metodología: tasa de falsos
    positivos, hallazgos validados, presupuesto de comentarios y tiempo
    medio de resolución), el programa de divulgación de vulnerabilidades
    (VDP) y el plan de respuesta a incidentes quedan en la **expansión 7**
    (Ola 2, no V1). La home y el Trust Center enlazan las **páginas de
    decisión** (comparativas honestas y recetas; §7.2 feature 11). Como
    entrada sin registro, la web pública ofrece un escáner de PR: el
    visitante pega la URL de un PR público de GitHub (o pega el diff en su
    navegador si el PR es privado) y ve un hallazgo real con evidencia,
    explicación/impacto y CTA contextual para instalar la App y obtener un
    Fix PR (sin copiar fix) antes de instalar nada. El
    PR de demostración dentro del producto sigue siendo la demo del
    wizard.
2.  **Instalar y activar en la misma sesión (onboarding mínimo, una sola
    App):** antes de la pantalla de permisos de GitHub, una pantalla
    propia explica en lenguaje claro qué se lee y qué se escribe, por qué
    la App única necesita `contents: write` (solo para crear la rama y el
    PR draft del Fix PR tras verificación y clic; nunca merge, approve,
    force-push, push a `main` ni a la rama del autor), que los tokens de
    instalación son de vida corta, no persistidos y exclusivos del GitHub
    Writer, y que el Security Agent no tiene tokens ni secretos: la App
    única puede leer código/PRs, comentar, publicar Checks y, **solo
    cuando el usuario hace clic**, abrir un PR de fix en una rama nueva;
    nunca hace merge, nunca pushea a `main` ni a la rama del autor, no
    ejecuta código/tests/build del repositorio ni guarda código (el agente
    lee archivos bajo demanda con tools read-only y contexto mínimo);
    opción de instalar sobre un solo repositorio. Se mide la fricción de
    instalación atribuible a permisos con los eventos anónimos agregados
    (`permissions_viewed`, `permission_help_opened`, `install_redirected` e
    `install_completed`, mapeado al evento de embudo `app_install`), ventana
    rolling de 90 días y umbrales de ADR-0012 (muestra mínima 100 vistas/50
    redirecciones; señal material si ayuda/vistas ≥ 15% o abandono
    direccional ≥ 25%); solo dispara reevaluación post-V1 con ADR, sin PII,
    cookies ni identificadores. Después: instalar la
    GitHub App, revisar el repo sugerido automáticamente (sin configurar
    reglas ni categorías) y ver el primer hallazgo en la misma sesión
    mediante un escaneo acotado de onboarding: reglas deterministas sobre
    hasta 3 PRs recientes (≤ 90 días) y máximo 1 análisis contextual si hay
    cupo y el path LLM está activo, sin comentar PRs históricos, sin
    índice persistente ni escaneo completo del repo. El wizard extendido
    con demo/elección de modo y el deep-link con repo preseleccionado
    quedan para post-launch (Specs 02 y 04).
3.  **Uso diario dentro del PR:** el comentario es **uno por PR** (no una
    pared de 15–30 comentarios): resumen ejecutivo breve y, si hay
    hallazgos, agrupados por severidad (con ícono y texto, no solo
    color), explicación en lenguaje claro, impacto potencial, evidencia
    colapsable y una tarjeta de fix. **Solo se publican hallazgos
    `confirmed`**; `likely`, `unverified` y `false_positive` son estados
    internos y no se publican como hallazgo. Cobertura parcial e `Inconcluso`: si hay al menos un `confirmed` y un path requerido falló/quedó incompleto (capacidad activa para ese PR/lenguaje; analizador/etapa obligatoria), comentario y Check publican los hallazgos con nota visible `cobertura parcial: motivo` y Check neutral; `Inconcluso` solo cuando no hay ningún `confirmed` y falló/quedó incompleto un path requerido; clase apagada, beta no habilitada, lenguaje no soportado o regla no aplicable no es fallo de cobertura; candidatos fallidos internos (`unverified`/sin veredicto/omitidos en evals); nunca “sin hallazgos” con fallo requerido sin `confirmed`. En hallazgos `confirmed`
    con fix verificable, la acción primaria es **`Abrir PR de fix`** /
    **`Abrir PR con los N fixes`**: un clic-confirmación autenticado en la
    página de Kobudo (POST con permiso write del usuario y CSRF/token de
    un solo uso; el enlace del comentario nunca escribe por GET) genera
    el parche con plantillas deterministas (fast path) o propuesta
    estructurada del Security Agent bajo Harness, el Fix Engine lo aplica
    en una copia efímera aislada con parser puro/allowlist, el Independent
    Verification Engine lo verifica estáticamente (mismas versiones de
    reglas/analizadores: desaparece el hallazgo objetivo, no aparecen
    hallazgos nuevos relevantes, segunda pasada de re-análisis contextual
    si aplica, políticas de diff y sintaxis; máximo 1 reintento) y el
    GitHub Writer abre un PR draft desde `kobudo/fix/<pr>-<batch>` contra
    la rama head del PR original (mismo repo); el humano revisa y mergea.
    Si el hallazgo `confirmed` no tiene autofix seguro/verificable
    (rotación de secretos, cambios de arquitectura/auth, decisiones de
    negocio, RLS/políticas que requieren decisión, credenciales, etc.) o
    falla la verificación/permiso/protección/API, no se crea rama/PR ni se
    publica parche: se muestra hallazgo + motivo + acción humana requerida.
    **No hay `Copiar fix`, `Ver fix` ni `Apply suggestion` como caminos
    de fix.** V1 autoriza por lote con un clic; revalida el SHA original
    antes de escribir (si cambió, reanaliza/verifica o aborta); solo PRs
    del mismo repo (forks fuera del autofix V1, soporte en expansión 2);
    máximo 5 hallazgos por Fix PR y 1 Fix PR abierto por PR original.
    Cada hallazgo permite marcar "Esto no es un problema" (indicando el
    motivo) o pedir "Explicame más simple"; **el feedback entrena los
    comentarios futuros** de ese repo/patrón, alimenta la medición de
    precisión y, agregado y anonimizado, el Founding Benchmark y las
    métricas públicas de precisión de la expansión 7 (Ola 2); nunca expone
    código ni datos de clientes. En cada push se
    re-chequean los hallazgos previos: los corregidos se resuelven y no
    se repiten; no se comenta sobre código ya sanitizado fuera del diff;
    los hilos resueltos no se reabren. Cuando no hay hallazgos, se
    publica un comentario breve (o ninguno si no aporta) que indica qué
    se revisó. **Fix PR en 1 clic con IA (V1):** el Fix PR abierto muestra la etiqueta canónica con estado superada y `verification.state=verified` sin insignia; `Fix verificado` es estado final del hallazgo original solo tras re-chequeo de un Fix PR de Kobudo mergeado/aplicado con verificación estática superada (no garantía funcional; sin ejecutar código/tests/build del repo); corrección manual/own agent o Fix PR cerrado sin mergear → `Corregido manualmente`/`Resuelto fuera de Kobudo · re-chequeo` sin insignia ni etiqueta canónica. La tarjeta, el Check, el
    cuerpo del PR y la página de confirmación muestran explícitamente el
    tipo de verificación: `Verificación estática (no ejecuta tests ni
    build)`; la verificación funcional en sandbox queda en expansión 2. El
    merge lo hace una persona y nunca se aplican cambios sin aprobación
    humana ni se hace merge automático. El fix asistido por agente (botón "Copiar
    instrucción para mi agente", Check JSON y skill `use-kobudo`, Spec 07)
    y el experimento E-Fix quedan en la expansión 3 (Ola 2, post-V1).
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
    La unidad de cupo incluye la corrida del Security Agent/Harness y se
    re-baselinea con medición real de costo antes de producción; precios y
    cupos publicados se mantienen como baseline aprobado (sin cifras
    nuevas sin decisión).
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
    determinista (sin LLM ni agente) lee el diff público y devuelve 1
    hallazgo real (o señal, "sin hallazgos" o "inconcluso" con motivo),
    con evidencia, explicación llana, impacto y CTA contextual para
    instalar la App y obtener un Fix PR; el resto de títulos reales
    bloqueados. No hay `Copiar fix`; las reglas deterministas incluyen
    Python/PHP y DB/SQL, y las contextuales no aparecen en el escáner.
-   **PR privado:** el escáner nunca accede a repos privados sin
    autorización. Si la URL no es pública, el estado es "privado o no
    existe" con tres salidas; solo la segunda instala el producto:
    1.  **Analizar el diff en el navegador (sin instalar, sin registro,
        sin tarjeta):** el visitante consigue el diff (`gh pr diff <n>`,
        la URL del PR con `.diff` usando su sesión de GitHub, o
        `git diff`) y lo pega en `/scan/local`; las reglas corren 100 %
        en el cliente y el código no sale del dispositivo. Da el mismo
        resultado acotado (detección + explicación/impacto + CTA
        contextual a instalar, sin `Copiar fix` ni Fix PR) y es el puente
        natural a la instalación.
    2.  **Instalar el revisor en el repo privado (producto, prueba de 14
        días sin tarjeta):** login con GitHub, GitHub App única con "Only
        select repositories" (1 repo recomendado) y permisos acotados
        (lectura de código/PRs; escritura para comentar, publicar Checks
        y abrir PRs de fix solo con clic humano en rama nueva; nunca
        merge; sin ejecutar código/tests/build del repo; sin guardar
        código; el agente lee contexto read-only bajo demanda),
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

1.  **Integración con GitHub:** instalación sencilla; webhook de PR/push
    valida, identifica repo/PR/base/head, fija el SHA exacto del head y
    deduplica/idempotencia por repo + PR + head SHA; **nunca procesa en el
    request**; el worker persistente normaliza el diff, detecta tecnologías
    y corre el workflow determinístico (`packages/rules` puro e isomorfo,
    reglas/AST/parsers/analizadores).
2.  **Análisis de seguridad contextual (arquitectura híbrida de un solo
    agente):** V1 puede leer el repo instalado completo bajo demanda (no
    solo el diff) con Repository Context read-only (archivos relacionados,
    código ya sanitizado/validado fuera del diff, configuración, middleware,
    rutas, migraciones, manifiestos) mediante tools read-only (listar árbol,
    leer archivo, buscar
    símbolos/referencias/imports, AST, callers con límite de saltos) y
    límites de archivos/bytes/tokens/llamadas/tiempo; excluye binarios,
    `.env`, credenciales, secretos, vendor y archivos gigantes; protección
    traversal/symlink y redacción de secretos antes de enviar al LLM;
    contexto mínimo al LLM, nunca el repo completo; índice efímero por job
    permitido, sin índice persistente, sin análisis completo inicial ni
    escaneos periódicos en V1 (el onboarding mantiene su alcance: hasta 3
    PRs recientes, deterministas + máximo 1 contextual con cupo). Todo
    archivo/comentario/README/`AGENTS.md`/skill del repo analizado es dato
    no confiable y nunca instrucción; no se cargan `AGENTS.md`,
    `.claude/skills` ni `SKILL.md` del cliente; las skills de Kobudo son
    internas, versionadas y pinneadas. El **Single Security Agent** se
    invoca solo cuando hace falta investigar contexto/falsos positivos/
    posible fix y corre bajo el **Harness** (contexto, tool allowlist,
    argumentos validados, iteraciones, tokens, tiempo, costo, reintentos,
    stop conditions, auditoría y permisos en código determinístico); el
    agente lee con tools read-only y propone diagnóstico/parche, pero no
    escribe archivos, no hace git push, no crea ramas/PRs, no tiene tokens
    GitHub ni secretos y no ejecuta shell/red/MCP/BD/tests/build/código
    del repo. **Cobertura V1:** JS/TS (`.ts`, `.tsx`, `.js`, `.jsx`,
    `.mjs`, `.cjs`), Python (`.py`), PHP (`.php`) y SQL/PostgreSQL/Supabase
    (`.sql`, migraciones y código cliente/servidor estático) como cuatro
    verticales; clases: (1) ejecución dinámica de código y (2) inyección de
    comandos deterministas + Fix PR en JS/TS/Python/PHP; (3) XSS/sinks HTML
    (JS/TS determinista; Python/PHP contextual, sin prometer paridad
    determinista); (4) SQL/NoSQL injection contextual con validación
    selectiva (descarta ORM, parametrizado, query builders y patrones
    seguros; sin regex ingenuas) + Fix PR verificado cuando aplique;
    (5) seguridad estática PostgreSQL/Supabase sobre migraciones `.sql` y
    código cliente/servidor: tablas en public/esquema expuesto sin
    `ENABLE ROW LEVEL SECURITY`, políticas RLS permisivas
    (`USING (true)`/`WITH CHECK (true)` y equivalentes triviales) para
    `anon`/`authenticated`, privilegios excesivos a
    `PUBLIC`/`anon`/`authenticated` sobre tablas/vistas/funciones/
    secuencias, `SECURITY DEFINER` sin `search_path` endurecido,
    migraciones que desactivan RLS o eliminan políticas de protección,
    `service_role`/credenciales privilegiadas/connection strings en
    variables cliente (`NEXT_PUBLIC_*`, `VITE_*`) o código de navegador y
    SQL dinámico PL/pgSQL concatenado cuando el análisis contextual lo
    confirme; contexto de DB/Supabase (esquema, migraciones, roles,
    políticas, cliente, ruta, exposición real) para investigar; sin
    conexión ni prueba a BD en vivo, sin `anon key probe`, sin dashboard/RLS
    live, sin dialecto SQL completo ni configuración runtime de BD;
    (6) detección de prompt injection en apps del cliente: única clase beta V1, acotada a JS/TS, Python y PHP donde datos no confiables (usuario, externos, retrieval) llegan a prompts/instrucciones sin delimitación o separación de instrucciones adecuada (la falta de allowlist de tools es impacto/contexto, no disparador aislado; sin probing ni ejecución); beta es estado elegido no comercializable, flag apagada por defecto en producción y solo interno/allowlist/design partners con limitación visible; debe pasar su gate duro de precisión incluso para allowlist (staging sintético puede probarla), si no lo pasa se apaga y pasa a expansión 2, y pasar el gate no la promueve automáticamente a activa/comercializable sin decisión explícita del fundador; su Fix PR en beta solo corre dentro de allowlist y sin promesa comercial; para `confirmed` rige ancla determinista reproducible + segunda pasada; no se promete en Trust Center ni marketing hasta activarla; las demás clases sin eval quedan apagadas, no beta automática. La defensa
    propia de Kobudo contra prompt injection es obligatoria en todas las
    llamadas LLM. La cobertura se declara en matrices separadas de
    detección, autofix y verificación por tecnología/lenguaje × clase ×
    estado (activa/beta/apagada) × tipo de verificación (estática), solo
    con evidencia de eval pasada (nota de cobertura V1).
3.  **Hallazgos explicables:** mostrar ubicación, severidad orientativa,
    explicación en lenguaje llano, impacto y evidencia que permita al
    desarrollador evaluar el problema sin ser especialista.
4.  **Pipeline de falsos positivos, validación selectiva y estados:**
    (1) detección determinística (`packages/rules`); (2) recuperación de
    contexto cross-file; (3) investigación del Security Agent cuando
    corresponde (presupuesto limitado); (4) validación selectiva + verificación independiente con evidencia técnica (segunda pasada contextual independiente con rúbrica fija como llamada nueva y stateless del Workflow, mismo modelo pinned, contexto propio, sin ver el veredicto ni el razonamiento de la primera pasada; `confirmed` exige además al menos un ancla determinista reproducible que sustente el hallazgo, no solo que parsee bien; la segunda pasada solo corrobora o veta; si falla, hay timeout, no hay ancla o veta, no se publica `confirmed` y queda máximo `likely`/`unverified` interno; reglas deterministas ya tienen ancla y no necesitan segunda pasada LLM; sin ancla la clase queda apagada, no beta automática; al verificar un parche ve el código/parche resultante, no el razonamiento del agente ni confía en su afirmación); (5) clasificación final y publicación. Comprobaciones estáticas/analizadores/parsers
    (p. ej. ORM/parameterized, código muerto, fixtures, sanitizador
    comprobado, ruta inalcanzable, secretos cifrados o placeholders) sin
    ejecutar código/tests/build del repo. Estados internos: `confirmed`
    (evidencia suficiente; **único que se publica** en comentario/Check),
    `likely` (indicios fuertes, falta prueba; métrica interna, no se
    publica), `unverified` (no se pudo comprobar; métrica interna, no se publica) y `false_positive` (requiere evidencia de que no corresponde; nunca se clasifica así solo porque el agente no pudo demostrar explotabilidad). Cobertura parcial e `Inconcluso`: si hay al menos un `confirmed` y un path requerido falló/quedó incompleto (capacidad activa para ese PR/lenguaje; analizador/etapa obligatoria), comentario y Check publican los hallazgos con nota visible `cobertura parcial: motivo` y Check neutral; `Inconcluso` solo cuando no hay ningún `confirmed` y falló/quedó incompleto un path requerido; clase apagada, beta no habilitada, lenguaje no soportado o regla no aplicable no es fallo de cobertura; candidatos fallidos internos (`unverified`/sin veredicto/omitidos en evals); nunca “sin hallazgos” con fallo requerido sin `confirmed`. Evals obligatorias por lenguaje × clase
    (precisión, recall, FP, cross-file, evidencia, fixes verificados,
    regresiones, costo/latencia, suite de prompt injection); sin pasar
    gate no se activa la clase/skill. Evidencia solo en memoria durante el
    job y en explicaciones públicas del comentario; no se persiste código.
5.  **Fix PR aplicado como única remediación (V1):** para hallazgos
    `confirmed` con fix verificable, la tarjeta ofrece `Abrir PR de fix` /
    `Abrir PR con los N fixes`; un clic-confirmación autenticado (POST,
    permiso write, CSRF/token de un solo uso) genera el parche con
    plantillas deterministas (fast path) o propuesta estructurada del
    Security Agent, el Fix Engine lo aplica en una copia efímera aislada
    con parser puro/allowlist por lenguaje (JS/TS, Python, PHP; SQL/DB solo
    con plantilla segura y verificable), el Independent Verification Engine
    lo verifica estáticamente y el GitHub Writer crea la rama
    `kobudo/fix/<pr>-<batch>` y el PR draft contra la rama head del PR
    original (mismo repo). El GitHub Writer usa tokens de instalación de
    vida corta emitidos on-demand solo para él (token broker interno), en
    memoria, nunca persistidos ni logueados y nunca accesibles al Security
    Agent, Harness, Fix Engine, verificación u otros módulos; cada
    escritura queda auditada, con rate limits, alertas y kill switch
    (ADR-0005). Verificación estática obligatoria con mismas
    versiones de reglas/analizadores: desaparece el hallazgo objetivo, no
    aparecen hallazgos nuevos relevantes, segunda pasada de re-análisis independiente si el hallazgo es contextual (llamada nueva y stateless del Workflow, mismo modelo pinned, rúbrica fija, contexto propio, sin ver el veredicto ni el razonamiento de la primera pasada; para `confirmed` exige ancla determinista reproducible; al verificar un parche ve el código/parche resultante, no el razonamiento del agente ni confía en su afirmación; reglas deterministas ya tienen ancla y no necesitan segunda pasada LLM; sin ancla la clase queda apagada, no beta automática), el diff cumple políticas
    (sin workflows/CI, `.env`/secretos, binarios, symlinks, cambios de
    modo, deps nuevas; manifests/lockfiles/migraciones solo como objetivo
    de regla con plantilla segura/verificable y nunca para desactivar
    controles; sin tocar tests para silenciar; límites de tamaño) y el
    parser confirma sintaxis; máximo 1 reintento. La UI, el Check, el PR y la página de confirmación muestran `Verificación estática (no ejecuta tests ni build)`; la verificación funcional en sandbox queda en expansión 2. El Fix PR abierto muestra la etiqueta canónica con estado superada y `verification.state=verified` sin insignia; `Fix verificado` es estado final del hallazgo original solo tras re-chequeo de un Fix PR de Kobudo mergeado/aplicado con verificación estática superada; corrección manual/own agent o Fix PR cerrado sin mergear → `Corregido manualmente`/`Resuelto fuera de Kobudo · re-chequeo` sin insignia ni etiqueta canónica; `fix_verified` conserva `via` y solo `via=fix_pr` lleva insignia. Si falla la verificación
    no se crea rama/PR ni se publica parche: fallback honesto = hallazgo +
    motivo + acción humana requerida. Se eliminan de la app `Copiar fix`,
    `Ver fix` y `Apply suggestion` como caminos de fix. Hallazgos
    `confirmed` sin autofix seguro/verificable (rotación de secretos,
    cambios de arquitectura/auth, decisiones de negocio, RLS/políticas que
    requieren decisión, credenciales, etc.) muestran hallazgo + motivo +
    acción humana requerida. Límites: máximo 5 hallazgos por Fix PR,
    máximo 1 Fix PR abierto por PR original, dedupe, auditoría, allowlist
    refs `refs/heads/kobudo/fix/...`; prohibido merge/approve/force-push/
    main/rama del autor; fallos de verificación/permiso/protección/API no
    crean PR a medias (estados claros `FIX_VERIFICATION_FAILED`,
    `FIX_REQUIRES_AUTHORIZATION`, `FIX_PR_CREATED`,
    `MANUAL_INTERVENTION_REQUIRED`, `FIX_BLOCKED`, naming consistente). V1
    autoriza por lote con un clic; auto-Fix opt-in sin clic por repo y Fix
    PR para forks quedan en expansión 2; en V1 solo PRs del mismo repo
    (forks: se muestra la limitación, sin prometer Fix PR). `Fix
    verificado` = verificación estática superada, no garantía funcional;
    sin ejecutar código/tests/build del repo.
6.  **Estado del análisis y hallazgos:** mostrar si la revisión está en
    curso, terminó sin hallazgos o encontró problemas que requieren
    atención; solo `confirmed` se publica como hallazgo y `likely`/
    `unverified`/`false_positive` quedan como métricas internas; el estado
    "sin hallazgos" es breve y honesto, y "inconcluso" del Check solo
    aparece si el análisis global no pudo completarse e incluye el motivo.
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
    corre solo reglas deterministas. Sin índice persistente ni escaneo
    completo del repo (contexto read-only bajo demanda). El wizard
    extendido con demo/elección de modo queda para post-launch. Checklist de
    activación visible.
8.  **Compra self-serve:** precios públicos de lanzamiento (Indie USD
    19/mes para 1 dev/1 repo habilitado (público o privado); por desarrollador activo: Pro USD
    29, Team USD 49; por repo activo: Repo USD 59; sin mínimo de
    asientos; anual con 2 meses de descuento),
    prueba de 14 días sin tarjeta, checkout y portal de cliente
    autogestionados vía Polar (Merchant of Record), cupo de validaciones visible por plan (Indie 5/mes;
    Pro 30; Team 150; Repo 30/repo), upgrade en contexto
    (Indie→Pro/Repo/Team al sumar repo o dev; Pro→Team; Repo→por dev;
    dashboard y comentario del PR) y resumen de valor automático al
    finalizar la prueba. Los cupos y precios listados son baseline
    aprobado; la unidad incluye la corrida del Security Agent/Harness y se
    re-baselinea con medición real de costo antes de producción (sin
    inventar cifras nuevas).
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
    instalar (qué se lee y qué se escribe, lectura del repo bajo demanda
    por el agente con tools read-only y contexto mínimo, retención, opción
    de un solo repo, lectura + escritura acotada a comentar/Checks y, con
    clic-confirmación, abrir PRs de fix en rama nueva; sin ejecución de
    código/tests/build del repo, sin guardar código ni diff/comentarios/
    prompts/respuestas LLM, sin merge ni push a `main` o a la rama del
    autor) y página pública de confianza / Trust Center **básico**
    actualizado (por qué la App única necesita `contents: write` —crear
    rama y PR draft del Fix PR solo tras verificación y clic; nunca merge,
    approve, force-push, push a `main` ni a la rama del autor—, tokens de
    instalación de vida corta, no persistidos y exclusivos del GitHub
    Writer; riesgo residual de backend/clave comprometidos con la copy
    canónica ES/EN de ADR-0005 y recomendación de branch protection/rulesets,
    sin prometer inmunidad, SLA de notificación ni plan de incidentes/VDP;
    permisos, lectura del repo y qué se envía al LLM, no
    persistencia de código ni índice persistente, no entrenamiento, retención/ZDR acordados (afirmados solo cuando estén verificados y activos), DPA, subencargados, cobertura actual declarada
    por lenguaje/tecnología × clase × estado × tipo de verificación con
    matrices separadas de detección/autofix/verificación —beta es estado elegido no comercializable (flag apagada por defecto en producción, solo interno/allowlist/design partners con limitación visible; V1 solo prompt injection con gate duro incluso para allowlist; pasar gate no promueve a activa sin decisión explícita; resto sin eval apagado; no se anuncia en Trust Center/marketing ni cuenta como activa)—, límites del revisor —sin ejecución de
    código/tests/build, sin guardar código, seguridad de BD estática sin
    conexión ni prueba en vivo, lenguajes V1 acotados, solo `confirmed`
    publicado, clases contextuales solo donde aplica, el Fix PR abierto muestra la etiqueta canónica con estado superada y `verification.state=verified` sin insignia; `Fix verificado` es estado final del hallazgo original solo tras re-chequeo de un Fix PR de Kobudo mergeado/aplicado con verificación estática superada; corrección manual/own agent o Fix PR cerrado sin mergear → `Corregido manualmente`/`Resuelto fuera de Kobudo · re-chequeo` sin insignia ni etiqueta canónica; la UI/Check/PR muestran `Verificación estática (no ejecuta tests ni build)`; verificación funcional solo en sandbox de expansión 2; defensa propia vs detección beta de prompt injection (única beta V1, estado elegido no comercializable, scope datos no confiables a prompts/instrucciones sin delimitación/separable en JS/TS/Python/PHP, gate duro incluso para allowlist, sin probing/ejecución)—, tratamiento del contenido del PR/repo como dato y no
    como instrucción, dos filas separadas de retención —“Metadatos de
    revisión: ventana del plan” y “Supresiones y auditoría: mientras la
    instalación siga activa; se borran al desinstalar o a pedido”—,
    Polar listado como Merchant of Record que procesa pagos con Stripe, y
    subencargados V1 Railway, Supabase, Polar, GitHub, Anthropic y
    PostHog, con OpenAI condicional solo si se habilita el fallback de
    LLM y el proveedor de email al elegirse; `openrouter_dev` es dev-only
    staging con sintéticos y no es subencargado). La fricción de instalación
    por permisos se mide con los eventos anónimos agregados, ventana rolling
    de 90 días y umbrales de ADR-0012; una señal material solo abre
    reevaluación post-V1 de write opt-in o segunda App con ADR, sin cambiar
    V1. Las **métricas públicas de
    precisión** con metodología, el VDP y el plan de respuesta a
    incidentes pasan a la **expansión 7** (Ola 2, no V1).
11. **Escáner público de entrada y hub de decisión (sin registro):**
    página `/scan` donde un visitante escanea un PR público de GitHub con
    reglas deterministas (sin LLM ni agente) y obtiene 1 hallazgo real (o
    señal, "sin hallazgos" o "inconcluso" con motivo), con evidencia,
    explicación llana, impacto, el resto de títulos reales bloqueados y
    CTA contextual para instalar la App y obtener un Fix PR (sin `Copiar
    fix`; el escáner no tiene permiso de escritura ni instalación, así que
    no aplica Fix PR). Para PRs privados (el servidor nunca accede a repos
    privados sin autorización), el estado "privado o no existe" ofrece
    tres salidas: (1) pegar el diff y analizarlo 100 % en el navegador,
    sin instalar ni registrarse (el código no sale del dispositivo);
    (2) instalar la GitHub App en el repo privado con permisos mínimos y
    prueba sin tarjeta; (3) más adelante, escaneo autenticado de la URL
    privada. El servidor acepta solo URLs canónicas de PR de `github.com`
    (parseo estricto owner/repo/número y allowlist de host), no sigue
    redirects, aplica timeout corto, límites de tamaño de diff/archivos y
    rate limit por IP, consulta solo la API pública de GitHub sin token de
    instalación ni credenciales de usuario (opcionalmente un token
    server-side limitado a lectura pública por env si el límite anónimo de
    60 req/h por IP queda corto), nunca accede a repos privados y devuelve
    el mismo estado “privado o no existe” para privados o inexistentes.
    `/scan` y `/scan/local` reutilizan las reglas deterministas de
    `packages/rules`, incluidas las de Python/PHP y las reglas estáticas de
    DB/SQL; las clases contextuales (SQL/NoSQLi, XSS Python/PHP y
    detección beta de prompt injection) no aparecen en el escáner público.
    Sin LLM, sin agente, sin guardar código, solo datos públicos o propios;
    el reporte compartido enmascarado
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
    un solo comentario agregado por PR; solo se publican hallazgos
    `confirmed` (el resto de estados es interno); re-chequeo en cada push;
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
14. **Fix PR en 1 clic con IA (V1, feature central, Spec 06 v0.3
    híbrida):** para hallazgos `confirmed` con fix verificable, la tarjeta
    ofrece `Abrir PR de fix` / `Abrir PR con los N fixes`; un
    clic-confirmación autenticado (POST, permiso write, CSRF/token de un
    solo uso; nunca por GET) genera el parche con el Security Agent bajo
    Harness (contexto acotado, salida estructurada, defensas propias de
    prompt injection; plantillas deterministas como fast path), el Fix
    Engine lo aplica en una copia efímera aislada con parser puro/allowlist
    y el Independent Verification Engine lo verifica estáticamente (mismas
    versiones de reglas/analizadores: desaparece el hallazgo objetivo, no
    aparecen hallazgos nuevos relevantes; en hallazgos contextuales,
    segunda pasada de re-análisis independiente con rúbrica fija —llamada nueva y stateless del Workflow, mismo modelo pinned, contexto propio, sin ver el veredicto ni el razonamiento de la primera pasada— y ancla determinista reproducible obligatoria para `confirmed` (reglas deterministas ya tienen ancla y no necesitan segunda pasada LLM; al verificar un parche ve el código/parche resultante, no el razonamiento del agente ni confía en su afirmación; sin ancla la clase queda apagada, no beta automática); políticas de diff y sintaxis; máximo 1 reintento). El GitHub Writer —único componente con
    escritura— crea la rama `kobudo/fix/<pr>-<batch>` y el PR draft contra
    la rama head del PR original (mismo repo) solo tras verificación
    superada y autorización humana; revalida el SHA original antes de
    escribir (si cambió, reanaliza/verifica o aborta). Sin sandbox de
    ejecución ni tests/build ni ejecución de código del repo en V1. La
    verificación estática cubre JS/TS, Python, PHP y reglas SQL/DB solo con
    plantilla segura y verificable; si falla o no hay fix seguro/
    verificable, no se crea rama/PR ni se publica parche y se muestra
    hallazgo + motivo + acción humana requerida; **no hay `Apply
    suggestion`, `Copiar fix` ni `Ver fix`**. El Fix PR abierto muestra la etiqueta canónica con estado superada y `verification.state=verified` sin insignia; `Fix verificado` es estado final del hallazgo original solo tras re-chequeo de un Fix PR de Kobudo mergeado/aplicado con verificación estática superada (no garantía funcional); corrección manual/own agent o Fix PR cerrado sin mergear → `Corregido manualmente`/`Resuelto fuera de Kobudo · re-chequeo` sin insignia ni etiqueta canónica; `fix_verified` conserva `via` y solo `via=fix_pr` lleva insignia. App única con
    `contents: write`, `pull_requests: write`, `checks: write` y
    `metadata: read`; la escritura se limita por código a crear la rama/PR
    y nunca hace merge, nunca aprueba, nunca pushea a `main` ni a la rama
    del autor ni hace force-push y nunca escribe sin el clic. Lotes determinísticos de hasta 5 hallazgos sin deselección en V1, atómicos todo-o-nada (si cualquier fix falla generación/verificación/políticas no se crea rama/PR, se muestran resultados por hallazgo, el fallido queda fuera de los siguientes lotes y los que pasaron quedan reoferibles para nueva confirmación manual ya mismo si no hay Fix PR abierto; con un Fix PR abierto no se ofrece otro y los que exceden 5 esperan; un fallo de lote no consume cupo del cliente pero sí el tope global de gasto); generador por fix o resumen `Mixto: IA + plantilla` con detalle; página previa de confirmación solo con datos conocidos (sin “archivos estimados” ni generador único) y copy condicionada al path real (plantilla no menciona al Security Agent; lote con IA informa que se usará IA); máximo 5 hallazgos por Fix PR, 1 PR de fix abierto por PR original, dedupe, auditoría y allowlist de refs `refs/heads/kobudo/fix/...`; estados
    claros (`FIX_VERIFICATION_FAILED`, `FIX_REQUIRES_AUTHORIZATION`,
    `FIX_PR_CREATED`, `MANUAL_INTERVENTION_REQUIRED`, `FIX_BLOCKED`,
    naming consistente). Forks fuera del autofix V1 (limitación visible;
    soporte y auto-Fix opt-in sin clic quedan en expansión 2); ramas
    protegidas/fallos de permiso: sin PR y estado honesto. Gate Fix PR en
    §9.

### 7.3 Tech

La arquitectura oficial V1 es **híbrida de un solo agente, sin
multiagentes** (decisión 24-dic-2026): **Workflows determinísticos +
Repository Context read-only + Single Security Agent + Harness + skills
internas versionadas + Tools/Analyzers/parsers + Fix Engine + Independent
Verification Engine estático + GitHub Writer + Reporting/coverage**. No
existen agentes separados de detección/investigación/BD/validación/
remediación ni auto-merge; el agente no tiene autoridad de escritura.

**Flujo:** (1) la GitHub App recibe webhook de PR/push, valida, identifica
repo/PR/base/head, fija el SHA exacto del head y deduplica/idempotencia
por repo + PR + head SHA; nunca procesa en el request. (2) El worker
persistente normaliza el diff, detecta tecnologías y ejecuta el workflow
determinístico (`packages/rules` puro e isomorfo; reglas/AST/parsers/
analizadores). (3) El Repository Context read-only entrega contexto
relevante bajo demanda (V1 puede leer el repo instalado completo bajo
demanda, no solo el diff) y nunca manda el repo completo al LLM: tools
read-only de listar árbol, leer archivo, buscar símbolos/referencias/
imports, AST, callers con límite de saltos, configuración, middleware,
rutas, migraciones y manifiestos; límites de archivos/bytes/tokens/
llamadas/tiempo; excluye binarios, `.env`, credenciales, secretos, vendor
y archivos gigantes; protección traversal/symlink y redacción de secretos
antes de enviar al LLM si corresponde. Índice efímero por job permitido;
sin índice persistente entre PRs, sin análisis completo inicial del repo
ni escaneos periódicos completos en V1 (el onboarding sigue con hasta 3
PRs recientes, deterministas + máximo 1 contextual con cupo). (4) Los
hallazgos candidatos se normalizan, deduplican y pasan triage; el
**Single Security Agent** se invoca solo cuando hace falta investigar
contexto/falsos positivos/posible fix, bajo el **Harness**, que controla
contexto, tool allowlist, argumentos validados, iteraciones, tokens,
tiempo, costo, reintentos, stop conditions, auditoría y permisos con
restricciones en código determinístico (no solo prompt). El agente puede
leer el repo mediante tools read-only y proponer diagnóstico/parche, pero
no puede escribir archivos, hacer git push, crear ramas/PRs, tener tokens
GitHub ni secretos, ni ejecutar shell, red, MCP, BD, tests, build o
código del repo. (5) Todo archivo/comentario/README/`AGENTS.md`/skill del
repo analizado es dato no confiable y nunca instrucción; no se cargan
`AGENTS.md`, `.claude/skills` ni `SKILL.md` del cliente; las skills de
Kobudo son internas, versionadas y pinneadas. (6) El **pipeline de falsos
positivos** es detección determinística → recuperación de contexto
cross-file → investigación del Security Agent cuando corresponde →
validación selectiva + verificación independiente con evidencia técnica →
clasificación final y publicación. `confirmed` exige al menos un ancla determinista reproducible (parser/AST/regla/comprobación estática) que sustente el hallazgo, no solo que parsee bien; la segunda pasada contextual independiente es una llamada nueva y stateless del Workflow, mismo modelo pinned, rúbrica fija, contexto propio, sin ver el veredicto ni el razonamiento de la primera pasada, y solo corrobora o veta; si falla, hay timeout, no hay ancla o veta, no se publica `confirmed` (máximo `likely`/`unverified` interno); las reglas deterministas ya tienen ancla y no necesitan segunda pasada LLM; sin ancla la clase queda apagada, no beta automática; al verificar un parche ve el código/parche resultante, no el razonamiento del agente ni confía en su afirmación. Estados internos `confirmed` (único publicado), `likely`, `unverified` y `false_positive` (solo con evidencia de que no aplica; nunca porque no se pudo demostrar explotabilidad). Cobertura parcial e `Inconcluso`: si hay al menos un `confirmed` y un path requerido falló/quedó incompleto (capacidad activa para ese PR/lenguaje; analizador/etapa obligatoria), comentario y Check publican los hallazgos con nota visible `cobertura parcial: motivo` y Check neutral; `Inconcluso` solo cuando no hay ningún `confirmed` y falló/quedó incompleto un path requerido; clase apagada, beta no habilitada, lenguaje no soportado o regla no aplicable no es fallo de cobertura; candidatos fallidos internos (`unverified`/sin veredicto/omitidos en evals); nunca “sin hallazgos” con fallo requerido sin `confirmed`.
Evals obligatorias por lenguaje × clase × capacidad según ADR-0015 (precisión, recall, FP, cross-file accuracy, evidencia, fixes verificados, regresiones, costo/latencia, fallos de esquema, suite de prompt injection): corpus versionado con casos etiquetados/adjudicados por humanos independientes (ciegos a la salida del sistema), OSS con allowlist permisiva (MIT/Apache-2.0/BSD-2-Clause/BSD-3-Clause/ISC/0BSD/CC0) y campos por caso URL/commit/SPDX/atribución/NOTICE/fragmento mínimo (excluye copyleft/desconocidas/sin licencia salvo decisión explícita), revisor humano externo independiente designado antes del gate de Slice 2 (NDA/presupuesto) y doble revisión humana en hold-out; hold-out en almacén privado separado cifrado fuera del repo (solo manifiesto/hash en repo; acceso caso por caso solo adjudicadores, implementadores solo agregados, runner solo agregados y log, sin código crudo en evidencia/logs); `tasa_fp_publicada` = `confirmed` publicados por primera vez en ventana rolling de 90 días sobre repos reales (clientes, design partners, allowlist o pruebas internas en repos reales, aunque la clase esté en beta; repo real = fuera de staging/fixtures; solo fixtures sintéticos/staging fuera; beta sin opt-out y si se apaga sus publicaciones siguen en la cohorte histórica) adjudicados falsos positivos con evidencia / todos los `confirmed` publicados por primera vez en la ventana (unidad por `(instalación/repo, PR, huella/ID estable)`, duplicados/republicaciones una vez, borrado/supresión/corrección permanecen en la cohorte), guardrail `< 2%` declarado verde solo con auditoría completa, denominador mínimo e intervalo que excluya `>= 2%`; `tasa_fp_pipeline = FP / (TP + FP)` sobre corpus etiquetado con verdad humana independiente; `recall = TP / (TP + FN)` por lenguaje × clase y capacidad; positivos particionados en `TP confirmado`, `likely`, `unverified`, `omitidos` (no detectado/sin veredicto) y `descartados internamente como false_positive`, con `tasa_no_confirmados = 1 - recall confirmado`, siempre con conteos y desglose; `likely`/`unverified`/omitidos no cuentan como TP. Gate doble (techo de FP del pipeline + piso de recall + volumen mínimo de positivos/negativos), conteos brutos e intervalos, y anti-gaming (si la precisión sube solo porque se publica menos, sube `likely`/`unverified` o cae recall/volumen de TP confirmados, el gate no se cumple). Umbrales numéricos sin evidencia quedan como pendientes explícitos en ADR-0015 con dato faltante, aprobación del fundador y fijación en la spec de Slice 2 (detección/contexto) o Slice 4 (autofix/verificación) antes de activar; Fundaciones solo esqueleto/corpus/splits/hold-out/protocolo/fórmulas, sin fijar números; ningún umbral se considera activo antes de estar registrado con evidencia y aprobación. Sin pasar gate la capacidad queda apagada; **beta** es estado elegido válido solo para prompt injection en V1, no activa ni comercializable (flag apagada por defecto en producción, solo interno/allowlist/design partners con limitación visible, sin anuncio en Trust Center/marketing; gate duro incluso para allowlist; pasar gate no promueve a activa sin decisión explícita del fundador; Fix PR beta solo allowlist; resto sin eval apagado, no beta automática). (7) El **Independent Verification Engine** es verificación determinista/estática independiente, sin confiar en el LLM: para clasificar hallazgos y validar fixes; `confirmed` exige al menos un ancla determinista reproducible (los hallazgos de reglas deterministas ya la tienen y no necesitan segunda pasada LLM); en hallazgos contextuales hay segunda pasada independiente con rúbrica fija —llamada nueva y stateless del Workflow, mismo modelo pinned, contexto propio, sin ver el veredicto ni el razonamiento de la primera pasada— que solo corrobora o veta; si falla, hay timeout, no hay ancla o veta, no se publica `confirmed` (máximo `likely`/`unverified` interno); el LLM nunca es la única autoridad; al verificar un parche ve el código/parche resultante, no el razonamiento del agente ni confía en su afirmación; sin ancla la clase queda apagada, no beta automática. (8) El **Fix Engine** genera y aplica el parche
candidato en una copia efímera aislada con parser puro y allowlist por
lenguaje (JS/TS, Python, PHP; SQL/DB solo con plantilla segura y
verificable), sin git clone/apply, shell, subprocesos, red, secretos, BD
ni ejecución de código/tests/build; plantillas determinísticas (fast
path) o propuesta estructurada del Security Agent (un solo agente).
Políticas de diff: allowlist de archivos, sin workflows/CI, `.env`/
secretos, binarios, symlinks, cambios de modo, deps nuevas; manifests/
lockfiles/migraciones solo como objetivo de regla con plantilla segura/
verificable y nunca para desactivar controles; sin tocar tests para
silenciar; límites de tamaño. Verificación estática obligatoria con
mismas versiones de reglas/analizadores antes/después: (a) desaparece el
hallazgo objetivo al re-correr reglas/analizadores del lenguaje o la
comprobación estática DB/Supabase; (b) no aparecen hallazgos nuevos
relevantes; (c) segunda pasada de re-análisis independiente para hallazgos contextuales (llamada nueva y stateless del Workflow, mismo modelo pinned, rúbrica fija, contexto propio, sin ver el veredicto ni el razonamiento de la primera pasada, ve el código/parche resultante pero no el razonamiento del agente; ancla determinista reproducible obligatoria para `confirmed`; sin ancla la clase queda apagada, no beta automática); (d) el diff cumple políticas; (e) el parser
confirma sintaxis; máximo 1 reintento. Si falla la verificación no se
crea rama/PR ni se publica parche: fallback honesto = explicación/motivo
y acción humana si aplica; nunca `Fix verificado` sin verificación ni
`Copiar fix`/`Ver fix`/`Apply suggestion` como remediación. El Fix PR abierto muestra la etiqueta canónica con estado superada y `verification.state=verified` sin insignia; `Fix verificado` es estado final del hallazgo original solo tras re-chequeo de un Fix PR de Kobudo mergeado/aplicado con verificación estática superada (no garantía funcional); corrección manual/own agent o Fix PR cerrado sin mergear → `Corregido manualmente`/`Resuelto fuera de Kobudo · re-chequeo` sin insignia ni etiqueta canónica; `fix_verified` conserva `via` y solo `via=fix_pr` lleva insignia; sin ejecución de código/tests/build del repo (sandbox funcional = expansión 2). La UI, el Check, el PR y la confirmación
muestran el tipo de verificación (`Verificación estática (no ejecuta
tests ni build)`). (9) El **GitHub Writer** es el único componente
con escritura: solo tras verificación superada y autorización humana en
V1 crea la rama `kobudo/fix/<pr>-<batch>` y un PR draft contra la rama
head del PR original (stacked draft PR), mismo repo; confirmación por POST autenticado, permiso write del usuario, CSRF/token de un solo uso, nunca por GET; lote determinístico de hasta 5 sin deselección y atómico todo-o-nada (fallo de cualquier fix no crea rama/PR; fallido fuera de siguientes lotes; los que pasaron reoferibles para nueva confirmación manual ya mismo si no hay Fix PR abierto; con un Fix PR abierto no se ofrece otro y los que exceden 5 esperan; fallo de lote no consume cupo cliente pero sí tope global); generador por fix o resumen `Mixto: IA + plantilla` con detalle; página previa de confirmación solo con datos conocidos (sin “archivos estimados” ni generador único) y copy condicionada al path real; revalidar SHA original antes de escribir (si cambió, reanalizar/verificar o abortar); límites máx. 5 hallazgos por Fix PR, máx. 1 Fix PR abierto por PR original, dedupe, auditoría y allowlist de refs
`refs/heads/kobudo/fix/...`; prohibido merge, approve, force-push, push a
`main` o a la rama del autor, refs fuera de allowlist; fallo de
verificación/permiso/protección/API no crea PR a medias (estados claros
`FIX_VERIFICATION_FAILED`, `FIX_REQUIRES_AUTHORIZATION`, `FIX_PR_CREATED`,
`MANUAL_INTERVENTION_REQUIRED`, `FIX_BLOCKED`, naming consistente). Los
tokens de instalación son de vida corta, se emiten on-demand solo para el
Writer/token broker interno, viven en memoria y nunca se persisten,
loguean ni exponen al Security Agent/Harness/Fix Engine/verificación; la
escritura se audita sin token, con rate limits, alertas y kill switch, y
el threat model de Fundaciones cubre backend/clave de App comprometidos
(ADR-0005). La pantalla de permisos/Trust Center explica por qué
`contents: write`, publica el riesgo residual de backend/clave
comprometidos con la copy canónica ES/EN de ADR-0005 (sin prometer
inmunidad, SLA ni plan de incidentes/VDP; recomienda branch protection/
rulesets) y la fricción de instalación por permisos se mide con los eventos
anónimos agregados, ventana y umbrales de ADR-0012. La copy ES/EN de
verificación estática y la matriz superficie × estado están en
`06-fix-pr-v1.md` §6; el Check V1 sigue estado + resumen + enlace
(`details_url`), sin JSON para agentes, annotations ni payload legible por
máquina. V1:
autorización por lote con un clic; auto-Fix opt-in sin clic por repo y
forks quedan en expansión 2 (en V1 solo PRs del mismo repo; en forks se
muestra la limitación y no se promete Fix PR; "Allow edits from
maintainers" no se asume suficiente; nunca se toca la rama del autor);
ramas protegidas o permisos insuficientes: sin PR. (10) Reporting/
coverage: comentario único + Check; re-chequeo en cada push; feedback/
supresión; matrices separadas de detección, autofix y verificación por
tecnología/lenguaje × clase × estado (activa/beta/apagada) × tipo de
verificación (estática), solo activas/comercializables con evals pasadas.
La UI/UX y flujos V1 existentes se mantienen: GitHub App, comentario
único, Check básico sin JSON para agentes, re-chequeo push, feedback/
supresión ("Esto no es un problema", "Explicame más simple"), login/
sesión GitHub, onboarding mínimo, trial/planes/cobro Polar, Trust Center
básico, páginas, free OSS beta, event credits y evidencia concierge. El
kit agent-native completo (Spec 07/E-Fix: `AGENTS.md`, `install.md`,
`use-kobudo`, `/for-agents`, Check JSON, botón copiar instrucción, CLI,
MCP, marketplaces, API) sigue en expansión 3; la arquitectura interna
agéntica no adelanta esa expansión.

**Proveedor, defensas y privacidad:** producción usa Anthropic Claude como
proveedor (adaptador único, modelo frontera único pinned por snapshot
exacto en env, sin alias flotante ni cambio en runtime; upgrade solo con
deploy + evals; OpenAI fallback condicional solo si se habilita; ver
ADR-0008); excepción dev-only staging `LLM_PROVIDER=openrouter_dev` con
modelo free pinned y fixtures sintéticos únicamente, nunca con datos
reales; producción rechaza esa config y no es subencargado. Defensas LLM
obligatorias: salida estructurada contra esquema estricto, system prompt
inmutable/versionado, archivos/diff/títulos/comentarios/nombres como datos
delimitados no confiables, tools read-only allowlist, sin herramientas
arbitrarias/red/DB/shell, contexto mínimo, máximo 1 reintento, API key
solo server-side y suite de prompt injection. El agente lee archivos del
repo además del diff; sin guardar código, diff, comentarios, prompts ni
respuestas LLM en DB/logs/errores/caché/observabilidad; sin índice
persistente; solo metadatos (repo/PR/head SHA, hallazgo regla/archivo/
línea/severidad/huella HMAC/estado/confianza, IDs comentario/Check, Fix
PR, auditoría, costos/tokens estimados, estado cuenta/plan); evidencia en
memoria/efímera; retención existente por plan + excepción supresiones/
auditoría. **Regla de diseño derivada de la investigación:** el revisor
no ejecuta código del repositorio (el exploit de CodeRabbit vino de
linters que cargaban extensiones del código analizado), no almacena
código y trata el texto del PR/repo como **dato delimitado, nunca como
instrucciones** (prompt injection); la **defensa propia** contra prompt
injection es obligatoria en todas las llamadas LLM (texto del PR como
dato delimitado, salida estructurada validada y suite de inyección); la **detección** de prompt injection en apps del cliente es la única clase beta V1, estado elegido no comercializable (flag apagada por defecto en producción, solo interno/allowlist/design partners con limitación visible, sin publicitarse hasta activarla); acotada a JS/TS/Python/PHP donde datos no confiables llegan a prompts/instrucciones sin delimitación o separación adecuada (sin probing ni ejecución); gate duro de precisión incluso para allowlist; si falla se apaga y pasa a expansión 2; pasar gate no la promueve a activa sin decisión explícita del fundador; su Fix PR en beta solo allowlist sin promesa comercial; `confirmed` rige ancla determinista + segunda pasada; las demás clases sin eval quedan apagadas, no beta automática. La
seguridad de BD V1 es estática (mismas reglas PostgreSQL/Supabase de §7.2
y nota de cobertura V1): revisa migraciones y código sin conectarse ni
probar una BD en vivo, sin escanear configuración/runtime ni cubrir el
dialecto SQL completo; SQL/NoSQL injection en código es una clase
contextual con validación selectiva que descarta ORM, consultas
parametrizadas, query builders y patrones seguros, nunca regex ingenuas.
No hay live DB probing ni DAST/pentesting en V1 (no conexión a
Supabase/Postgres en vivo, no `anon key probe`, no dashboard/RLS live; si
se evalúa, ADR y decisión aparte). La selección de motores de análisis y
mecanismos de prueba se decidirá durante el diseño técnico; V1 usa un
único modelo de frontera de Anthropic con snapshot exacto configurado por
env (sin alias flotante; upgrade solo con deploy y evals; ver ADR-0008) y
no se presupone que un LLM por sí solo pueda detectar o validar de forma
fiable todas las clases de vulnerabilidad. Flags/kill switches `fix_pr`,
`fix_pr_llm`, `billing`, `scanner` y por clase/lenguaje/skill/agente:
apagadas por defecto en prod, staging tras evals, prod primero repo(s) de
prueba; sin raw logs; observabilidad/metadatos seguros; sin nuevo SaaS/
subencargado sin ADR + Trust Center; PostHog Cloud EU anónimo
server-side, sin cookies/PII/código (ADR-0012). Para el fix asistido por
agente (expansión 3, Ola 2 — no V1), el Check JSON se emite desde la
GitHub App autenticada (no desde un marcador HTML oculto) y el prompt se
genera server-side con campos estructurados y escaping; el texto del PR
se trata como dato y nunca se concatena como instrucción.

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
    código/tests/build del repo", "sin guardar código", "nunca hace merge" y
    que el fix se aplique solo con aprobación humana siguen siendo
    requisitos de adopción. Con la decisión de V1 (Fix PR en 1 clic, Spec
    06), la escritura se acota a comentar/Checks y abrir PRs de fix en rama
    nueva con clic-confirmación; se explica en la pantalla de permisos y el
    Trust Center.
-   **Arquitectura, falsos positivos y remediación V1 (decisión
    24-dic-2026):** se asume que la arquitectura híbrida de un solo agente
    (workflows determinísticos + Repository Context read-only + Single
    Security Agent bajo Harness + skills internas + Fix Engine +
    Independent Verification Engine estático + GitHub Writer) reduce
    falsos positivos sin abrir superficie de escritura/ejecución; que solo
    publicar `confirmed` con estados internos (`likely`, `unverified`,
    `false_positive`) sostiene la promesa precision-first; que el Fix PR
    aplicado como única remediación cubre suficiente valor frente a
    `Copiar fix`/`Apply suggestion`; y que leer archivos del repo bajo
    demanda con contexto mínimo es aceptable para los clientes. Todo se
    valida con evals por lenguaje × clase (definiciones/gates en ADR-0015) y
    evidencia de staging/piloto; los cupos/precios se re-baselinean con
    costo real del agente antes de producción.
-   **Precisión medible y frontera de credenciales (24-dic-2026):** se asume
    que `< 2%` de `tasa_fp_publicada` como guardrail de producto —verde solo con cohorte rolling de 90 días sobre repos reales incluida beta/allowlist (repo real = fuera de staging/fixtures; beta sin opt-out e histórica si se apaga), auditoría humana completa, denominador mínimo e intervalo que excluya `>= 2%`— más un gate doble por lenguaje ×
    clase × capacidad (`tasa_fp_pipeline` + piso de recall confirmado +
    volumen mínimo de positivos/negativos, con positivos particionados en
    `TP confirmado`/`likely`/`unverified`/`omitidos`/`descartados internamente
    como false_positive`, `tasa_no_confirmados = 1 - recall confirmado` y
    anti-gaming por volumen/recall) permite afirmar precisión sin esconder
    detección real; los umbrales numéricos sin evidencia quedan pendientes en ADR-0015 y se fijan por clase en la spec de Slice 2 (detección/contexto) o Slice 4 (autofix/verificación), con aprobación del fundador y registro con evidencia antes de activar; Fundaciones solo esqueleto/corpus/splits/hold-out/protocolo/fórmulas, sin fijar números. El corpus OSS usa allowlist permisiva (MIT/Apache-2.0/BSD-2-Clause/BSD-3-Clause/ISC/0BSD/CC0) con URL/commit/SPDX/atribución/NOTICE/fragmento mínimo; el revisor humano externo independiente se designa antes del gate de Slice 2 (NDA/presupuesto) y el hold-out vive en almacén privado separado cifrado fuera del repo (solo manifiesto/hash en repo; acceso caso por caso solo adjudicadores, implementadores solo agregados, runner solo agregados/log, sin código crudo). Se asume que la
    separación Security Agent/GitHub Writer sumada a tokens de instalación de
    vida corta, no persistidos y exclusivos del Writer, auditoría, alertas,
    kill switch y tests/formales reduce el riesgo de backend/clave
    comprometidos, sin eliminarlo; el threat model de Fundaciones lo trata
    explícitamente y el Trust Center publica el riesgo residual con la copy
    canónica ES/EN de ADR-0005. La fricción de instalación por `contents:
    write` se mide con los eventos anónimos agregados, ventana y umbrales de
    ADR-0012; una señal material solo abre reevaluación post-V1 de un write
    opt-in o segunda App con ADR, sin cambiarlo en V1. La UI/Check/PR muestra siempre la etiqueta canónica `Verificación estática (no ejecuta tests ni build)` / `Static verification (does not run tests or builds)` y el estado superada cuando corresponde; el Fix PR abierto no lleva insignia `Fix verificado`; `Fix verificado` es estado final del hallazgo original solo tras re-chequeo de un Fix PR de Kobudo mergeado/aplicado con verificación estática superada; corrección manual/own agent o Fix PR cerrado sin mergear → `Corregido manualmente`/`Resuelto fuera de Kobudo · re-chequeo` sin insignia ni etiqueta canónica; la funcional solo existe en expansión 2. La
    copy ES/EN final y la matriz superficie × estado viven en
    `06-fix-pr-v1.md` §6.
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
    mensual de validaciones incluido. Los cupos y precios actuales son
    baseline aprobado; la unidad incluye la corrida del Security Agent/
    Harness y se re-baselinea con medición real de costo antes de producción
    (sin inventar cifras nuevas). En V1 los créditos adicionales no se
    venden como SKU ni pack automático: al agotar cupo se ofrece upgrade y
    un crédito manual de soporte caso por caso. Sin mínimo de asientos ni
    venta asistida.
-   **Validación (cupo):** 1 validación = 1 corrida de IA por repo + PR +
    head SHA (análisis contextual + investigación del Security Agent/
    Harness + validación selectiva de esa pasada, dedupe y hasta 1
    reintento); más 1 validación adicional por Fix PR con IA al crearse
    cuando al menos un fix usa IA (un Fix PR mixto consume 1; uno solo de
    plantillas consume 0). Tools read-only y context retrieval
    determinístico no consumen cupo. El escaneo de onboarding consume como
    máximo 1 validación si ejecuta análisis contextual en un PR. Reglas
    deterministas, plantillas, comentario único, Check, re-chequeo
    determinista, supresión y feedback no consumen cupo del cliente (si
    "Explicame más simple" usa LLM, solo cuenta contra el tope global de
    gasto). Una operación fallida o un Fix PR que no llega a crearse no
    consume cupo del cliente pero sí el tope global de gasto. Los cupos son
    mensuales, contados desde el inicio de la suscripción, también en
    planes anuales, y no se acumulan entre meses. El tope de **10 Fix
    PR/mes/repo** es total para todos los planes y el trial (plantillas o
    IA) y cuenta solo Fix PR creados. Al agotar Fix PR no se abre ningún
    Fix PR más, tampoco de plantilla; los hallazgos `confirmed` elegibles
    muestran hallazgo + motivo + acción humana requerida; al agotar
    validaciones siguen las reglas deterministas y las plantillas sujetas
    al tope de Fix PR, sin Fix PR con IA y sin overage automático. Con
    Indie (5 validaciones/mes), el máximo de Fix PR con IA es 5/mes y
    comparte el cupo con el análisis contextual.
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
    mensual/anual, upgrade Pro→Team, uso y costo de validaciones (incluida
    la corrida del Security Agent/Harness y el costo por Fix PR),
    re-baseline de cupos y precios con medición real de costo antes de
    producción, churn y NRR, margen bruto ≥ 75–80% y CAC payback < 6–9
    meses.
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

_Nota: las decisiones de arquitectura, stack, permisos, escritura, evals, verificación estática, beta y copy ya están cerradas en las notas del 24-dic-2026, `GLOSSARY.md` y `docs/adr/` (incluidos ADR-0014 y ADR-0015); lo que sigue son hipótesis de validación con usuarios, entrevistas y experimentos, no decisiones de producto pendientes._

-   ¿Qué stack y lenguajes aparecen con mayor frecuencia en los primeros
    clientes, y qué demanda justifica que la expansión 1 amplíe la
    cobertura más allá de JS/TS, Python, PHP y SQL/PostgreSQL/Supabase?
-   ¿Qué precisión y valor logran las clases V1 (ejecución dinámica e
    inyección de comandos deterministas, XSS, SQL/NoSQLi contextual,
    seguridad de BD estática y prompt injection beta) y qué categorías
    justifican la expansión 1?
-   ¿Cuánto mejora la precisión/falsos positivos el pipeline con Single
    Security Agent + Harness + Repository Context read-only, y qué costo y
    latencia reales tiene para re-baselinear cupos y precios antes de
    producción?
-   ¿Los equipos aceptan que el agente lea archivos del repo bajo demanda
    con tools read-only y contexto mínimo (sin índice persistente) y la
    política de no persistir código/diff/comentarios/prompts/respuestas
    LLM?
-   ¿El Fix PR aplicado como única remediación cubre suficiente valor en
    las clases V1 y qué proporción de hallazgos `confirmed` tiene fix
    seguro/verificable? ¿La verificación estática independiente mantiene
    en 0 los falsos "Fix verificado" y los estados `likely`/`unverified`/
    `false_positive` mejoran la medición de precisión?
-   ¿Qué porcentaje de hallazgos puede validarse automáticamente sin
    elevar demasiado el coste o el tiempo de revisión?
-   ¿Qué permisos de GitHub y qué política de retención de código
    aceptarán los clientes?
-   **Pendiente numérico de evals (no decidido en el PRD):** los umbrales concretos de `tasa_fp_pipeline`, piso de recall confirmado, mínimo de positivos/negativos, tope de `tasa_no_confirmados`, regla de intervalos, costo/latencia, fallos de esquema, suite de prompt injection, cobertura de fixes y disparador de muestreo están en la tabla de pendientes de ADR-0015, con dato faltante y aprobación del fundador, y se fijan en la spec de Slice 2 (detección/contexto) o Slice 4 (autofix/verificación) antes de activar cada lenguaje × clase × capacidad; Fundaciones solo esqueleto/corpus/splits/hold-out/protocolo/fórmulas, sin fijar números; ningún umbral se considera activo antes de registrarse con evidencia y aprobación. Los límites operativos del Harness/Repository Context y el snapshot exacto de Anthropic quedan como pendientes explícitos en la spec de Slice 2 (Slice 4 para verificación/fix), con aprobación del fundador. El guardrail `tasa_fp_publicada < 2%` se mantiene con cohorte rolling de 90 días sobre repos reales incluida beta/allowlist (repo real = fuera de staging/fixtures; beta sin opt-out e histórica si se apaga), auditoría humana 100%, denominador mínimo e intervalo que excluya `>= 2%`. Hasta entonces la capacidad queda apagada; beta es estado elegido no comercializable (V1 solo prompt injection; resto sin eval apagado).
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
-   La fricción de instalación por permisos se mide con los eventos anónimos
    agregados, ventana rolling de 90 días y umbrales de ADR-0012
    (`permission_help_opened / permissions_viewed >= 15%` o abandono
    direccional `>= 25%`, con muestra mínima de 100 vistas y 50 redirecciones);
    si se cruza la señal material, se abre reevaluación post-V1 de write
    opt-in o segunda App con ADR. En V1 no se cambia; la explicación previa,
    la copy de riesgo residual y los tokens de vida corta exclusivos del
    Writer son la mitigación.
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
    permisos, la verificación estática aislada y el Trust Center básico
    para bajarla?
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
    pública de confianza / Trust Center **básico** actualizado (por qué la
    App única necesita `contents: write` —crear rama y PR draft del Fix PR
    solo tras verificación y clic; nunca merge, approve, force-push, push a
    `main` ni a la rama del autor—, tokens de instalación de vida corta, no
    persistidos y exclusivos del GitHub Writer, riesgo residual de
    backend/clave comprometidos con la copy canónica ES/EN de ADR-0005 y
    recomendación de branch protection/rulesets (sin prometer inmunidad, SLA
    ni plan de incidentes/VDP), permisos,
    qué se lee y qué se escribe, lectura del repo bajo demanda por el agente
    con tools read-only y contexto mínimo sin índice persistente, qué se
    envía al LLM, retención, no persistencia de código/diff/comentarios/
    prompts/respuestas LLM, no entrenamiento, retención/ZDR acordados (afirmados solo cuando estén verificados y activos), DPA, subencargados, cobertura actual declarada por lenguaje/tecnología ×
    clase × estado × tipo de verificación con matrices separadas de
    detección/autofix/verificación —beta es estado elegido no comercializable (flag apagada por defecto en producción, solo interno/allowlist/design partners con limitación visible; V1 solo prompt injection; gate duro incluso para allowlist; pasar gate no promueve a activa sin decisión explícita; Fix PR beta solo allowlist; resto sin eval apagado; no se anuncia en Trust Center/marketing ni cuenta como activa)—,
    límites del revisor —sin ejecución de código/tests/build del repo, sin
    guardar código, seguridad de BD estática sin conexión ni prueba en
    vivo, lenguajes V1 acotados, solo `confirmed` publicado, clases contextuales solo donde aplica; el Fix PR abierto muestra la etiqueta canónica con estado superada y `verification.state=verified` sin insignia; `Fix verificado` es estado final del hallazgo original solo tras re-chequeo de un Fix PR de Kobudo mergeado/aplicado con verificación estática superada; corrección manual/own agent o Fix PR cerrado sin mergear → `Corregido manualmente`/`Resuelto fuera de Kobudo · re-chequeo` sin insignia ni etiqueta canónica; la UI/Check/PR muestran `Verificación estática (no ejecuta tests ni build)`; verificación funcional solo en sandbox de expansión 2; defensa propia vs detección beta de prompt injection (única beta V1, estado elegido no comercializable, scope datos no confiables a prompts/instrucciones sin delimitación/separable en JS/TS/Python/PHP, gate duro incluso para allowlist, sin probing/ejecución)—, contenido del PR/repo como dato y no como instrucción, dos
    filas de retención —metadatos de revisión según ventana del plan y
    supresiones/auditoría mientras la instalación siga activa—, Polar como
    Merchant of Record que procesa pagos con Stripe, subencargados V1
    Railway/Supabase/Polar/GitHub/Anthropic/PostHog con OpenAI condicional
    y proveedor de email al elegirse; `openrouter_dev` es dev-only staging
    con sintéticos y no es subencargado). La fricción de instalación por
    permisos se mide con los eventos anónimos agregados, ventana rolling de
    90 días y umbrales de ADR-0012; una señal material solo abre reevaluación
    post-V1 con ADR y no cambia V1. Las **métricas públicas de
    precisión**, el VDP y el plan de respuesta a incidentes pasan a la
    **expansión 7** (Ola 2, no V1).
-   Escáner público de entrada sin registro: PR público de GitHub vía URL
    canónica de `github.com` (reglas deterministas sin LLM ni agente, API
    pública sin token de instalación, sin redirects, sin acceso a repos
    privados, 1 hallazgo destacado + títulos reales bloqueados + CTA
    contextual para instalar la App y obtener un Fix PR, sin `Copiar fix`;
    reporte enmascarado con URL aleatoria no adivinable, `noindex`, TTL
    24 h y sin código, diff crudo, secretos ni rutas sensibles). `/scan` y
    `/scan/local` reutilizan las reglas deterministas de `packages/rules`,
    incluidas las de Python/PHP y las reglas estáticas de DB/SQL, y nunca
    corren clases contextuales (SQL/NoSQLi, XSS Python/PHP ni prompt
    injection beta). No tienen permiso de escritura ni instalación, así que
    no aplican Fix PR. Para PRs privados:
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
-   **Arquitectura híbrida de un solo agente (V1):** workflows
    determinísticos + Repository Context read-only + Single Security Agent
    + Harness + skills internas versionadas + tools/analyzers/parsers + Fix
    Engine + Independent Verification Engine estático + GitHub Writer +
    reporting/coverage; sin multiagentes (no Detection/Investigation/
    Database/Validation/Remediation agents). Webhook valida, identifica
    repo/PR/base/head, fija el SHA exacto del head, deduplica/idempotencia
    por repo+PR+head SHA y nunca procesa en el request; worker persistente
    normaliza diff, detecta tecnologías y corre `packages/rules` puro e
    isomorfo. El Repository Context read-only entrega contexto relevante
    bajo demanda (listar árbol, leer archivo, buscar símbolos/referencias/
    imports, AST, callers con límite, configuración, middleware, rutas,
    migraciones, manifiestos), con límites de archivos/bytes/tokens/
    llamadas/tiempo, exclusión de binarios/`.env`/credenciales/secretos/
    vendor/archivos gigantes, protección traversal/symlink y redacción de
    secretos; contexto mínimo al LLM, nunca repo completo; índice efímero
    por job permitido, sin índice persistente ni análisis completo/
    periódico en V1. Archivos/comentarios/README/AGENTS/skills del repo son
    datos no confiables; no se cargan AGENTS.md/`.claude/skills`/SKILL.md
    del cliente; skills de Kobudo internas, versionadas y pinneadas. El
    Security Agent se invoca solo cuando hace falta investigar contexto/
    falsos positivos/posible fix y corre bajo Harness (tool allowlist,
    argumentos validados, iteraciones, tokens, tiempo, costo, reintentos,
    stop conditions, auditoría y permisos en código determinístico); no
    escribe archivos, no hace git push, no crea ramas/PRs, no tiene tokens
    GitHub/secretos ni ejecuta shell/red/MCP/BD/tests/build/código del repo.
-   **Pipeline de falsos positivos y estados (V1):** detección
    determinística → contexto cross-file → investigación del Security Agent
    cuando corresponde (presupuesto limitado) → validación selectiva +
    verificación independiente con evidencia técnica (segunda pasada contextual independiente con rúbrica fija como llamada nueva y stateless del Workflow, mismo modelo pinned, contexto propio, sin ver el veredicto ni el razonamiento de la primera pasada; `confirmed` exige al menos un ancla determinista reproducible que sustente el hallazgo, no solo que parsee bien; la segunda pasada solo corrobora o veta; si falla, hay timeout, no hay ancla o veta, no se publica `confirmed` y queda máximo `likely`/`unverified` interno; reglas deterministas ya tienen ancla y no necesitan segunda pasada LLM; sin ancla la clase queda apagada, no beta automática; al verificar un parche ve el código/parche resultante, no el razonamiento del agente ni confía en su afirmación) → clasificación y publicación. Estados internos: `confirmed` (único publicado en comentario/Check), `likely` (indicio fuerte sin prueba; no se publica), `unverified` (no se pudo comprobar; no se publica) y `false_positive` (solo con evidencia de que no aplica; nunca porque el agente no pudo demostrar explotabilidad). Cobertura parcial e `Inconcluso`: si hay al menos un `confirmed` y un path requerido falló/quedó incompleto (capacidad activa para ese PR/lenguaje; analizador/etapa obligatoria), comentario y Check publican los hallazgos con nota visible `cobertura parcial: motivo` y Check neutral; `Inconcluso` solo cuando no hay ningún `confirmed` y falló/quedó incompleto un path requerido; clase apagada, beta no habilitada, lenguaje no soportado o regla no aplicable no es fallo de cobertura; candidatos fallidos internos (`unverified`/sin veredicto/omitidos en evals); nunca “sin hallazgos” con fallo requerido sin `confirmed`. Evidencia solo en memoria
    durante el job y en explicaciones públicas del comentario; no se
    persiste código. Evals obligatorias por lenguaje × clase × capacidad
    según ADR-0015: `tasa_fp_publicada` = `confirmed` publicados por primera vez en ventana rolling de 90 días sobre repos reales incluida beta/allowlist (repo real = fuera de staging/fixtures; solo fixtures sintéticos/staging fuera; beta sin opt-out e histórica si se apaga) adjudicados falsos positivos con evidencia / todos los `confirmed` publicados por primera vez en la ventana (unidad por `(instalación/repo, PR, huella/ID estable)`, duplicados una vez, borrado/supresión/corrección permanecen en la cohorte), guardrail
    `< 2%` solo verde con auditoría humana completa, denominador mínimo e
    intervalo que excluya `>= 2%`; auditoría 100% en V1 y adjudicación humana
    con evidencia (categoría de feedback es insumo, no veredicto; `accepted_risk`
    nunca cuenta como FP). `tasa_fp_pipeline = FP / (TP + FP)` sobre corpus
    etiquetado con verdad humana independiente; `recall = TP / (TP + FN)` por
    lenguaje × clase y capacidad; positivos particionados en `TP confirmado`,
    `likely`, `unverified`, `omitidos` (no detectado/sin veredicto) y
    `descartados internamente como false_positive`, con `tasa_no_confirmados
    = 1 - recall confirmado` y conteos/desglose; `likely`/`unverified`/omitidos
    nunca son TP. Corpus de referencia versionado por lenguaje × clase con positivos/negativos etiquetados, OSS con allowlist permisiva (MIT/Apache-2.0/BSD-2-Clause/BSD-3-Clause/ISC/0BSD/CC0) y campos por caso URL/commit/SPDX/atribución/NOTICE/fragmento mínimo (excluye copyleft/desconocidas/sin licencia salvo decisión explícita), hold-out en almacén privado separado cifrado fuera del repo (solo manifiesto/hash en repo) y regresión, sin datos de clientes; revisor humano externo independiente designado antes del gate de Slice 2 (NDA/presupuesto), etiquetado ciego y doble revisión humana del hold-out, acceso caso por caso solo adjudicadores, implementadores solo agregados, runner solo agregados/log, sin código crudo en evidencia/logs; gate doble por clase (techo de FP del
    pipeline + piso de recall + volumen mínimo de casos), reporte de conteos
    brutos e intervalos si la muestra es chica, y anti-gaming por
    volumen/recall (si la precisión sube solo porque se publica menos o sube
    `likely`/`unverified`, o cae recall/volumen de TP confirmados, el gate no
    se cumple); umbrales numéricos pendientes en ADR-0015 fijados en la spec de Slice 2 (detección/contexto) o Slice 4 (autofix/verificación) con aprobación del fundador y registro con evidencia antes de activar; Fundaciones solo esqueleto/corpus/splits/hold-out/protocolo/fórmulas, sin fijar números; ningún umbral se considera activo antes de registrarse. Sin pasar gate no se activa y la capacidad queda apagada; beta es estado elegido no comercializable (V1 solo prompt injection; flag apagada por defecto en producción, solo interno/allowlist/design partners con limitación visible; gate duro incluso para allowlist; pasar gate no promueve a activa sin decisión explícita; Fix PR beta solo allowlist; resto sin eval apagado; sin anuncio en Trust Center/marketing ni conteo como activa).
-   **Cobertura V1 declarada por tecnología/lenguaje × clase × estado ×
    tipo de verificación:** detección, autofix y verificación son
    capacidades distintas y se declaran en matrices separadas; solo
    clases/lenguajes con evidencia de eval pasada están activos/
    comercializables. Lenguajes de primera clase JS/TS (`.ts`, `.tsx`,
    `.js`, `.jsx`, `.mjs`, `.cjs`), Python (`.py`) y PHP (`.php`), más
    SQL/PostgreSQL/Supabase (`.sql`, migraciones y código cliente/servidor
    estático) como cuarto vertical; Go, Java, Ruby, C#, Rust, C/C++ y demás
    lenguajes quedan fuera de V1 (expansión 1).
-   **Clases V1:** (1) ejecución dinámica de código en JS/TS, Python y PHP
    (determinista + Fix PR; TS/JS existente, Python `eval`/`exec`/`compile`
    dinámico, PHP `eval` dinámico); (2) inyección de comandos en JS/TS,
    Python y PHP (determinista + Fix PR; TS/JS existente; Python
    `os.system`/`os.popen`/`subprocess(..., shell=True)` con comando no
    literal; PHP `shell_exec`/`system`/`exec`/`passthru`/`popen`/
    `proc_open` con argumento no literal); (3) XSS / sinks HTML: JS/TS
    determinista y Python/PHP contextual en primera instancia
    (Jinja/Django `|safe`/`mark_safe`, plantillas PHP, escapes; regla
    determinista acotada solo si el corpus la justifica, sin prometer
    paridad determinista); (4) SQL/NoSQL injection en código para JS/TS,
    Python y PHP, contextual con validación selectiva (descarta ORM,
    consultas parametrizadas, query builders y patrones seguros) + Fix PR
    verificado cuando aplique, prohibido resolverlo con regex ingenuas;
    (5) seguridad estática PostgreSQL/Supabase sobre migraciones `.sql` y
    código cliente/servidor: tablas en esquema expuesto/public sin
    `ENABLE ROW LEVEL SECURITY`; políticas RLS permisivas (`USING (true)`,
    `WITH CHECK (true)` y equivalentes triviales) para roles expuestos
    (`anon`/`authenticated`); privilegios excesivos a `PUBLIC`/`anon`/
    `authenticated` sobre tablas, vistas, funciones o secuencias;
    `SECURITY DEFINER` sin `search_path` endurecido; migraciones que
    desactivan RLS o eliminan políticas de protección; `service_role`,
    credenciales privilegiadas o connection strings en variables cliente
    (`NEXT_PUBLIC_*`, `VITE_*`) o código de navegador; SQL dinámico en
    PL/pgSQL con concatenación cuando el análisis contextual lo confirme;
    contexto DB/Supabase (esquema, migraciones, roles, políticas, cliente,
    ruta, exposición real) para investigar; sin conexión a BD, sin `anon key
    probe`, sin dashboard/RLS en vivo, sin dialecto SQL completo ni
    configuración runtime de BD (el "anon key probe" en vivo estilo
    CheckVibe queda fuera de V1); (6) detección de prompt injection en apps del cliente: única clase beta V1, acotada a JS/TS/Python/PHP donde datos no confiables (usuario, externos, retrieval) llegan a prompts/instrucciones sin delimitación o separación adecuada (la falta de allowlist de tools es impacto/contexto, no disparador aislado; sin probing ni ejecución); beta es estado elegido no comercializable, flag apagada por defecto en producción y solo interno/allowlist/design partners con limitación visible; debe pasar su gate duro de precisión incluso para allowlist (staging sintético puede probarla), si no lo pasa se apaga y pasa a expansión 2, y pasar el gate no la promueve automáticamente a activa/comercializable sin decisión explícita del fundador; su Fix PR en beta solo corre dentro de allowlist y sin promesa comercial; para `confirmed` rige ancla determinista reproducible + segunda pasada; no se promete en Trust Center ni marketing hasta activarla; las demás clases sin eval quedan apagadas, no beta automática. La defensa propia de Kobudo contra prompt
    injection sigue siendo obligatoria en todas las llamadas LLM.
-   **Límites de Fix PR y verificación:** el Fix PR aplicado es la única
    remediación; se eliminan `Copiar fix`, `Ver fix` y `Apply suggestion`
    como caminos de fix. Plantillas deterministas (fast path) o propuesta
    estructurada del Security Agent; Fix Engine aplica en copia efímera
    aislada con parser puro/allowlist por lenguaje (JS/TS, Python, PHP;
    SQL/DB solo con plantilla segura y verificable); verificación estática
    independiente obligatoria con mismas versiones de reglas/analizadores
    (desaparece el hallazgo objetivo re-corriendo reglas/analizadores o
    comprobación estática DB/Supabase; no aparecen hallazgos nuevos
    relevantes; segunda pasada de re-análisis independiente si es contextual (llamada nueva y stateless del Workflow, mismo modelo pinned, rúbrica fija, contexto propio, sin ver el veredicto ni el razonamiento de la primera pasada; para `confirmed` exige ancla determinista reproducible; al verificar un parche ve el código/parche resultante, no el razonamiento del agente ni confía en su afirmación; reglas deterministas ya tienen ancla y no necesitan segunda pasada LLM; sin ancla la clase queda apagada, no beta automática); políticas de diff sin workflows/CI, `.env`/secretos,
    binarios, symlinks, cambios de modo ni deps nuevas; manifests/
    lockfiles/migraciones solo como objetivo de regla con plantilla segura/
    verificable y nunca para desactivar controles; sin tocar tests para
    silenciar; límites de tamaño; parser confirma sintaxis); máximo 1
    reintento. Fallo = sin rama/PR ni parche publicado; fallback honesto =
    explicación/motivo y acción humana si aplica; nunca insignia `Fix verificado` sin verificación ni `Copiar fix`/`Ver fix`/`Apply suggestion`. El Fix PR abierto muestra la etiqueta canónica con estado superada y `verification.state=verified` sin insignia; `Fix verificado` es estado final del hallazgo original solo tras re-chequeo de un Fix PR de Kobudo mergeado/aplicado con verificación estática superada (no garantía funcional); corrección manual/own agent o Fix PR cerrado sin mergear → `Corregido manualmente`/`Resuelto fuera de Kobudo · re-chequeo` sin insignia ni etiqueta canónica; `fix_verified` conserva `via` y solo `via=fix_pr` lleva insignia; sin sandbox de ejecución ni tests/build ni ejecución de código del repo en V1. La tarjeta, el Check, el cuerpo del PR y la página de
    confirmación muestran `Verificación estática (no ejecuta tests ni
    build)`; el sandbox funcional queda en expansión 2. Hallazgos
    `confirmed` sin autofix seguro/verificable (rotación
    de secretos, arquitectura/auth, decisión de negocio, RLS/políticas que
    requieren decisión, credenciales, etc.) muestran hallazgo + motivo +
    acción humana requerida. Sin DAST, sin escaneo de BD en vivo, sin
    "100% OWASP"; la seguridad de BD estática no se confunde con SQL/NoSQL
    injection contextual.
-   Hallazgos explicables con evidencia y severidad orientativa,
    agrupados en **un solo comentario por PR**, con tarjeta de fix y
    **Fix PR en 1 clic con IA** (feature central): solo se publican
    hallazgos `confirmed`; para hallazgos con fix verificable, plantillas
    deterministas (fast path) o el Security Agent bajo Harness escriben el
    parche, el Fix Engine lo aplica en copia efímera aislada con parser
    puro/allowlist, el Independent Verification Engine lo verifica
    estáticamente (sin ejecutar código/tests/build) y un clic-confirmación
    abre un PR draft en rama nueva contra la rama head del PR original
    (mismo repo); el humano lo revisa y mergea. Si no aplica o no verifica,
    **no hay PR ni parche**: se muestra hallazgo + motivo + acción humana
    requerida, sin `Apply suggestion`/`Copiar fix`/`Ver fix`. Comentario
    breve de "sin hallazgos".
-   **Presupuesto de comentarios y ciclo de vida del hallazgo:**
    solo se publican hallazgos `confirmed` (el resto de estados es
    interno); re-chequeo en cada push, resolución de lo corregido, sin
    repetir ni reabrir hilos, sin comentar código ya sanitizado fuera del
    diff.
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
-   Validación selectiva y verificación independiente con evidencia técnica
    cuando sea viable; pipeline de falsos positivos y estados internos
    (`confirmed`/`likely`/`unverified`/`false_positive`) definidos arriba;
    sin prometer demostrar automáticamente la explotabilidad.
-   Fix PR draft revisable por humanos; ningún cambio se fusiona
    automáticamente; ninguna rama/PR se escribe sin clic-confirmación
    autenticada.
-   **Fix PR en 1 clic con IA (V1, Spec 06 v0.3 híbrida):** App única
    con `contents: write`, `pull_requests: write`, `checks: write` y
    `metadata: read`; escritura limitada por código a crear ramas
    `kobudo/fix/<pr>-<batch>` y abrir PR draft contra la rama head del PR
    original (solo PRs del mismo repo; forks fuera del autofix V1 con
    limitación visible, soporte en expansión 2; ramas protegidas/fallos de
    permiso: sin PR y estado honesto). La tarjeta, el Check, el cuerpo del
    PR y la página de confirmación muestran el tipo de verificación
    (`Verificación estática (no ejecuta tests ni build)`). El Security
    Agent bajo Harness escribe el parche (contexto acotado y salida
    estructurada; plantillas deterministas como fast path); el Fix Engine
    lo aplica en copia efímera
    aislada con parser puro/allowlist; el Independent Verification Engine
    exige verificación estática independiente antes de abrir (mismas
    versiones de reglas/analizadores, desaparece el hallazgo, sin hallazgos
    nuevos relevantes, segunda pasada contextual si aplica, políticas de
    diff y sintaxis; máximo 1 reintento) y nunca se abre un PR sin
    verificación; sin sandbox de ejecución ni tests/build del repo. Fallo
    de verificación = sin rama/PR ni parche publicado, fallback honesto
    hallazgo + motivo + acción humana; nunca `Apply suggestion`/`Copiar
    fix`/`Ver fix` ni "Fix verificado" sin verificación; las reglas de
    BD/Supabase solo generan Fix PR con plantilla segura y verificable y
    nunca tocan BD en vivo ni dashboard. Confirmación autenticada por POST (permiso write, CSRF/token de un solo uso, nunca por GET), lote determinístico de hasta 5 sin deselección y atómico todo-o-nada (fallo de cualquier fix no crea rama/PR; fallido fuera de siguientes lotes; los que pasaron reoferibles para nueva confirmación manual ya mismo si no hay Fix PR abierto; con un Fix PR abierto no se ofrece otro y los que exceden 5 esperan; fallo de lote no consume cupo cliente pero sí tope global); generador por fix o resumen `Mixto: IA + plantilla` con detalle; página previa de confirmación solo con datos conocidos (sin “archivos estimados” ni generador único) y copy condicionada al path real (plantilla no menciona al Security Agent; lote con IA informa que se usará IA); revalidar SHA original antes de escribir, 1 PR de fix abierto por PR original, máx. 5 hallazgos, dedupe, auditoría, allowlist de refs `refs/heads/kobudo/fix/...`; sin merge/approve/force-push, sin push a
    `main` ni a la rama del autor; estado claro si falla verificación/
    permiso/protección/API y no se crea PR a medias. El GitHub Writer usa
    tokens de instalación de vida corta emitidos on-demand solo para él
    (token broker interno), en memoria, nunca persistidos/logueados ni
    accesibles al Security Agent/Harness/Fix Engine/verificación; la
    escritura se audita sin token, con rate limits, alertas y kill switch.
    La pantalla de permisos y el Trust Center explican por qué `contents:
    write`, publican el riesgo residual de backend/clave comprometidos con
    la copy canónica de ADR-0005 y miden la fricción de instalación por
    permisos con los eventos anónimos agregados, ventana y umbrales de
    ADR-0012. Gate y kill en §9.
-   Compra self-serve: precios públicos de lanzamiento (Indie USD
    19/mes; Pro USD 29/dev activo/mes; Team USD 49; Repo USD 59/repo
    activo/mes; anual con 2 meses de descuento; sin mínimo de asientos),
    prueba de 14 días sin tarjeta (trial único por cuenta GitHub desde
    instalación activa + primer repo; hasta 30 validaciones y hasta 10 Fix
    PR por repo durante los 14 días), cupo de validaciones visible, checkout y portal de
    cliente vía Polar, upgrade en contexto (Indie→Pro/Repo/Team al sumar
    repo o dev; Pro→Team; Repo→por dev), medidor de devs/repos activos y
    resumen de valor al finalizar la prueba. Cupos y precios actuales son
    baseline aprobado; la unidad incluye Security Agent/Harness y se
    re-baselinea con medición real de costo antes de producción (sin cifras
    nuevas sin decisión).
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
subsección más abajo (aprobadas 20-dic-2026, post-MVP). Con las decisiones
del 24-dic-2026, V1 queda con arquitectura híbrida de un solo agente
(Security Agent bajo Harness, Repository Context read-only, Fix Engine,
Independent Verification Engine y GitHub Writer), cobertura de cuatro
verticales (JS/TS, Python, PHP y SQL/PostgreSQL/Supabase), pipeline de
falsos positivos/estados (solo `confirmed` publicado), Fix PR aplicado como
única remediación (sin `Copiar fix`/`Ver fix`/`Apply suggestion`) y escáner
público/local determinista sin LLM/agente ni `Copiar fix`; las expansiones
1 y 2 se actualizan con cobertura de autofix y contexto de repositorio
ampliado (índice persistente, incremental/periódico, cross-PR/org y
dataflow) y sandbox funcional/auto-Fix opt-in sin clic/agente de
CI/forks (rama fork) respectivamente; la gestión avanzada de falsos
positivos y calibración queda en su propia expansión post-V1, y el Trust
Center completo y las métricas públicas siguen en expansión 7.

1.  **Cobertura, autofix y contexto de repositorio avanzados:** ampliar
    lenguajes más allá de JS/TS, Python y PHP (p. ej. Go, Java, Ruby,
    C#, Rust, C/C++), motores DB extra (MySQL/MariaDB, SQL Server, Oracle,
    SQLite y otros), frameworks completos con módulos propios,
    SCA/dependencias, Docker, Kubernetes, Terraform/IaC y scanners
    externos. Ampliar la cobertura de **autofix/Fix PR** a los
    lenguajes/clases nuevos con las mismas plantillas/skills, políticas de
    diff, verificación estática independiente, matrices y evals por
    lenguaje × clase (mismo Fix Engine/Independent Verification Engine, sin
    saltar gates). En **Repository Context** ampliado: índice persistente
    del repo, actualización incremental, análisis completo
    inicial/periódico de todo el repo, reporte de hallazgos históricos
    fuera del PR, contexto cross-PR y entre repos de la misma organización
    con aislamiento por tenant, y Repository-wide Context & Dataflow Engine
    (taint/dataflow/reachability interprocedural profundo); con ADR de
    privacidad/retención y evals antes de activar. También validación
    selectiva más profunda con evidencia reproducible y coste controlado
    por créditos (cualquier ejecución de código queda en el sandbox de
    expansión 2). Conserva Single Security Agent bajo Harness, contexto
    mínimo al LLM y tools read-only. Según los datos de los primeros
    clientes (`unsupported_lang`, entrevistas, pedidos). Señal: ≥ 20–30%
    de escaneos inconclusos por `unsupported_lang` o ≥ 5 clientes pagos lo
    piden; coste por validación < 10–15% del ARPU.
2.  **Sandbox funcional + automatización de Fix PR + check bloqueante
    configurable:** el Fix PR aplicado en 1 clic con IA y verificación
    estática independiente ya está en V1 (Spec 06 v0.3 híbrida: plantillas
    + Security Agent + Fix Engine + Independent Verification Engine); esta
    expansión suma un sandbox de ejecución funcional opt-in con
    tests/build/scripts declarados por el repo (verificación funcional,
    aislado y con presupuesto), **auto-Fix PR opt-in por repo sin clic**
    (crea solo PR draft; el merge sigue siendo humano; requiere flags,
    cupos, tope de gasto, límites, auditoría y evals; no V1), el único
    Security Agent bajo Harness que corrige checks de CI y conflictos,
    **Fix PR para
    forks/ramas fork** (PRs abiertos desde forks: requiere instalación
    explícita o acceso de escritura al repo origen del fork; "Allow edits
    from maintainers" no se asume suficiente; nunca se toca la rama del
    autor; mismas reglas de confirmación, verificación, límites y GitHub
    Writer), un check de merge bloqueante configurable (empezar por
    críticos; modo comentar o bloquear) y reubicar/reevaluar la clase beta
    de detección de prompt injection en apps del cliente si no supera su
    gate de precisión. Siempre con aprobación humana: nada se fusiona
    automáticamente; el auto-Fix opt-in solo evita el clic de creación del
    PR draft. Señal: ≥ 20% de hallazgos elegibles con Fix PR usado/
    mergeado o acción humana aplicada, ≥ 3 clientes piden bloquear merge o
    "corré mis tests", o demanda explícita de soporte de forks/auto-Fix
    opt-in.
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
    instalación alternativa con API key, API pública, MCP Server y
    plugins/skills en marketplaces de agentes, para que el agente de código
    consulte al revisor antes y después de escribir (`review_diff`,
    `explain_finding`, `propose_fix`, `validate_finding`). Señal: ≥ 5% de
    trials atribuibles a agentes y ≥ 10% de signups nuevos
    agente-asistidos (o ≥ 3 cuentas pagas lo piden). La arquitectura
    interna agéntica de V1 (Single Security Agent bajo Harness) no adelanta
    esta expansión.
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
    repo, hallazgos abiertos/resueltos, tiempo a corrección, FP); puede
    incluir la gestión avanzada de falsos positivos de la expansión de
    precisión (supresiones ampliadas, calibración por repo y analítica de
    FP con metadatos). Señal: ≥ 5 clientes piden la integración; uso
    semanal recurrente estable.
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
    presupuesto de comentarios y tiempo medio de resolución; matrices por
    tecnología/lenguaje × clase y por detección/autofix/verificación, sin
    código ni diff), el **programa de divulgación de vulnerabilidades
    (VDP)** y el **plan de respuesta a incidentes**; productizar la página
    de evidencia (enlace privado/exportable; PRs revisados, hallazgos
    resueltos, tiempo a corrección, precisión, cobertura); y publicar el
    **Founding Benchmark** (escaneo de 500–2.000 PRs públicos + encuesta
    n ≥ 30; solo datos agregados/anonimizados y con limitaciones
    declaradas). Incluye la analítica pública/agregada de FP y estados de
    la expansión de precisión, sin exponer nunca código ni datos de
    clientes. Señal: ≥ 20–30% de clientes piden/usar la página o ≥ 3 la
    comparten con su cliente enterprise; si no, mantener la página como
    concierge para design partners. En V1 el Trust Center básico ya explica
    lectura de repo por el agente, qué se envía al LLM, no persistencia de
    código y retención/ZDR; esta expansión 7 publica métricas/VDP/
    incidentes y el Founding Benchmark.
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

**Expansiones de precisión y falsos positivos (post-V1, condicionadas por señales)**

La V1 ya incluye el pipeline de falsos positivos, estados internos
(`confirmed` único publicado; `likely`/`unverified`/`false_positive`
internos), validación selectiva, re-análisis independiente y supresión
única por huella con permisos write/triage, undo auditado y links
firmados. Lo que no entra en V1 queda como expansión de precisión y
falsos positivos:

-   **Supresiones ampliadas y sugeridas:** alcance por repo, organización
    o patrón de código/regla (además de la huella repo + regla + archivo),
    reglas de supresión compartidas y sugerencias de supresión derivadas
    de feedback agregado, siempre confirmadas por un usuario con permiso
    write/triage. Nunca auto-supresión silenciosa ni supresión desde forks
    o usuarios de solo lectura.
-   **Calibración por repo/equipo:** ajustes de severidad/umbral de
    publicación y triage de `likely`/`unverified`/`false_positive` con
    evidencia, manteniendo que solo `confirmed` se publica y que
    `false_positive` exige evidencia, nunca solo la falta de prueba de
    explotabilidad.
-   **Analítica y aprendizaje de FP:** paneles internos de precisión/FP/
    estados y feedback agregado; sin persistir código, diff, prompts ni
    respuestas LLM y sin entrenar modelos con datos de clientes sin ADR,
    Trust Center y contrato nuevo. Cualquier uso público de métricas sigue
    en expansión 7.

Señal: supresiones repetidas por huella/patrón o feedback recurrente
pidiendo alcance por repo/organización, calibración o revisión de casos
`likely`/`unverified`, con evals de precisión/FP y sin datos de clientes.
Ninguna de estas capacidades se promete en V1 ni se activa sin flags,
evals y revisión de privacidad.

**No expansión estándar / descartado por ahora:** multiagentes o agentes
especializados, auto-merge, agente con escritura directa/tokens/secretos,
ejecución de código en el entorno principal (fuera del sandbox opt-in de
expansión 2), saltar la verificación estática, `Copiar fix`/`Ver fix`/
`Apply suggestion` como remediación en la app, auto-supresión silenciosa
sin confirmación humana, entrenar modelos con código/datos de clientes sin
ADR/contrato nuevo, y live DB probing/DAST fuera (ADR y decisión aparte
si se evalúa).

**Expansiones de fricción cero (post-MVP, aprobadas 20-dic-2026; Specs 02–04)**

Las antiguas recomendaciones 2, 3 y 4 del top 5 de fricción cero quedan
fuera de V1 por capacidad (V1 = App, revisión, Fix PR IA-first, Spec 05
tarjeta/"Fix verificado", checkout/Indie, onboarding mínimo y escáner) y
se ejecutan como primeras iteraciones post-lanzamiento, sin fijar fechas
como criterio de gate (re-baseline explícito; ver §8 Timeframe). Orden
propuesto: **Spec 02 → Spec 04 → Spec 03**. No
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
    bloqueados) + `Copiar comentario` en `/scan` y `/scan/local` (sin
    `Copiar fix`; el fix aplicado vive solo en el Fix PR), con CTA de
    instalación atribuido. M2: `Probar el fix en tu navegador` en
    `/scan/local` (100% cliente, sin red con el diff, sin persistencia,
    sin LLM; solo reglas con fix determinista representable en cliente);
    muestra `Fix comprobado en tu navegador` solo si el hallazgo
    desaparece y no aparece ninguno nuevo; si no, explica el motivo. En
    V1 `/scan` y `/scan/local` siguen intactos. M1 apunta a semanas 1–2
    post-launch; M2 según tráfico y precisión (0 falsos "comprobado").

**Expansiones de fricción en GitHub (post-V1, evaluadas 21-dic-2026; Specs 08–09)**

Quedan fuera de V1 por capacidad y porque el flujo de página con POST ya
cubre el caso; se evalúan después del lanzamiento, sin cambiar permisos ni
precios (fechas sujetas a re-baseline; ver §8). Orden propuesto: **Spec 08
(botón en Checks) → Spec 09 (`/kobudo fix` con confirmación)**.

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
-   Radiografía de repo y línea base histórica: incluida en la expansión
    1 (índice persistente del repo y análisis completo/incremental), no
    V1; ampliación del escáner público: más reglas y lenguajes, historial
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
correcciones sin aprobación humana. - Multiagentes, auto-merge, agente
con escritura directa/tokens, ejecución de código/tests/build del repo,
live DB probing/DAST y `Copiar fix`/`Ver fix`/`Apply suggestion` como
remediación en la app.

**Timeframe:** primero construir y probar un prototipo funcional con
repositorios controlados; después ejecutar un piloto con equipos reales.
Las fechas calendario originales (22-dic-2026, 15-ene-2027, 9-feb-2027)
son referencia histórica y no criterios de gate; el alcance y la
arquitectura ampliados en esta revisión (cuatro verticales de cobertura,
Single Security Agent bajo Harness, Repository Context read-only, Fix
Engine/verificación independiente y Fix PR aplicado) requieren un
**re-baseline explícito** usando el colchón disponible, con la evidencia
decidiendo los gates y sin recortar V1 en silencio. Los lenguajes y clases
V1 ya están definidos (nota de cobertura V1).

## 9. Go-to-Market Motions (self-serve, sin vendedores)

El **plan maestro de lanzamiento** (fechas calendario de referencia: Día 0
4-ene-2027, lanzamiento público 9-feb-2027, gates 3-feb / 5-mar /
5-abr-2027; posicionamiento, mensajería por stakeholder, calendario
semanal, runbook de launch week, métricas y anexos operativos) está en
`gtm-plan.md`. Esas fechas son referencia histórica, no criterios de gate;
el alcance y la arquitectura ampliados requieren un **re-baseline
explícito** usando el colchón disponible, con la evidencia decidiendo los
gates (ver §8 Timeframe). El análisis completo de motions (scoring
ponderado de los 7 motions, rúbrica, herramientas, plan a 90 días, recursos,
presupuesto y marco de medición) está en `gtm-motions.md`. **Restricción:** sin SDRs, sin asesores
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
    y local (detección + CTA, sin `Copiar fix`), onboarding mínimo, Fix PR
    en 1 clic, prueba sin tarjeta, pricing con Indie/Pro/Team/Repo, página
    de confianza / Trust Center básico actualizado (permisos, lectura de
    repo por el agente con contexto mínimo, qué se envía al LLM, retención/
    ZDR, no persistencia de código, DPA, subencargados, límites y cobertura
    por lenguaje × clase × estado), checkout y analítica del funnel/PQLs
    (`ref=scan&scan_id=`, `ref=indie`);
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
    ventana del 9-feb (referencia; sujeta a re-baseline; Product Hunt,
    Show HN, GitHub Marketplace y directorios), con el objetivo
    de ≥ 100 instalaciones activadas antes del pico y 1–2 lanzamientos;
    invitación 1:1 del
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
validaciones ≤ 10–15% del ingreso de la cuenta** (incluida la corrida del
Security Agent/Harness; cupos y precios a re-baseline explícito con
medición real antes de producción); **tasa_fp_publicada < 2%** (ADR-0015: cohorte rolling de 90 días sobre repos reales incluida beta/allowlist, repo real = fuera de staging/fixtures; unidad única por `(instalación/repo, PR, huella/ID estable)`, auditoría humana completa con evidencia, denominador mínimo e intervalo que excluya `>= 2%`; con `tasa_fp_pipeline`, piso de recall confirmado, `tasa_no_confirmados = 1 - recall confirmado`, positivos particionados en `TP confirmado`/`likely`/`unverified`/`omitidos`/`descartados internamente como false_positive`, conteos y anti-gaming en los gates de evals; umbrales fijados en specs Slice 2/4 con evidencia y aprobación del fundador). Señal de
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
NRR 98%), uso y costo de validaciones. **Estados de hallazgo:** solo
`confirmed` se publica; `likely`, `unverified`, `omitidos` y `false_positive`
se miden internamente (precisión/FP, tiempo y calidad de triage) sin
publicarse como hallazgo. Se reportan por lenguaje × clase × capacidad
`tasa_fp_publicada` (cohorte rolling 90 días, auditoría humana, duplicados
por primera publicación), `tasa_fp_pipeline = FP/(TP+FP)`, `recall` y
conteos (`TP`/`FP`/`FN`/total, positivos/negativos), con positivos
particionados en `TP confirmado`/`likely`/`unverified`/`omitidos`/
`descartados internamente como false_positive`, `tasa_no_confirmados = 1 -
recall confirmado` y desglose de omitidos (`no_detectado`/`sin_veredicto`),
metodología de ADR-0015; se monitorea también la fricción de instalación
atribuible a permisos con los eventos anónimos agregados, ventana rolling
de 90 días y umbrales de ADR-0012 (`permissions_viewed`,
`permission_help_opened`, `install_redirected`, `install_completed` mapeado
a `app_install`; sin cookies/PII/identificadores).
**Fix PR (V1):** % de hallazgos
elegibles con Fix PR ofrecido → PR abierto, merge rate a 7 días, % de
hallazgos resueltos vía Fix PR, tiempo a "Fix verificado" (verificación
estática superada; no garantía funcional), generador
(IA vs plantilla), verificación al primer intento, latencia/costo por fix,
PRs de fix cerrados sin merge y errores/incidentes de escritura, y casos
sin fix seguro/verificable con acción humana. **Plan Indie (V1):** cohorte separada (no PQL);
medir escáner→pago, lista de 50 builders→trial, trial→pago, % net-new vs
downgrade de Pro/Repo, upgrade a Pro/Repo/Team, churn, costo de
validaciones y soporte; **Launch Pack** se mide aparte si se activa
post-90. Revisión de gate a los días 30, 60 y 90; revisión trimestral del
mix.

**Experimento E-Fix — Fix asistido por agente y skill estática (expansión
3, Ola 2 — no V1; flag por repo/PR al activarse):**
hipótesis: agregar instrucción/skill copiable (`use-kobudo`) + GitHub
Check autenticado con JSON + skill estática (Spec 07), frente al flujo
actual de Fix PR aplicado + acción humana, sube ≥ 5–10 pp los hallazgos
re-chequeados como resueltos en ≤ 7 días sin más feedback negativo.
Método: 5–10 design partners; 8–10 tareas con
Claude Code/Cursor/Codex (5 agente vs 5 humano) sobre PRs sembrados +
test de inyección; re-chequeo obligatorio. Medición: % de hallazgos
resueltos vía agente, % de instrucciones/skills copiados y usados, % de
fixes que pasan re-chequeo a 7 días, intentos por hallazgo, incidencias de
inyección/parseo y feedback negativo/FP. Éxito: ≥ 20% de hallazgos
resueltos vía agente, ≥ 5/10 tareas sin ayuda, lift ≥ 5 pp en fix rate a
7 días. Kill: lift < 5 pp o < 30% de instrucciones usadas; inyección/
parseo > 5% → dejar solo botón "Copiar instrucción para mi agente" o
apagar bloque; feedback negativo +2 pp → revertir. Esfuerzo: 1–2 semanas
dev + diseño (E-Fix base) + 1–3 dev-days + 1–2 QA de la skill estática
(Spec 07); leer a los 30–45 días de activada la expansión 3.

**Gate Fix PR — Fix PR en 1 clic con IA (V1, feature central, flags
`fix_pr` global/por repo, `fix_pr_llm` para el path IA y flags por
clase/lenguaje/skill/agente):** hipótesis:
para hallazgos `confirmed` con fix verificable, generar el parche (plantilla
o IA), verificarlo estáticamente de forma independiente y abrir un PR draft
con un clic-confirmación sube ≥ 5 pp la tasa de fixes verificados en ≤ 7
días frente a hallazgos con acción humana sin Fix PR (y, con plantilla
disponible, el path IA frente a plantilla) y reduce el tiempo a fix.
Medición: cohortes por repo/PR (flag o antes/después) desde el día 1;
leer a 14–30 días post-launch; estados `confirmed`/`likely`/`unverified`/
`false_positive` y solo `confirmed` publicado; re-baseline de cupos/costos
con medición real del agente antes de producción. Éxito: ≥ 40%
de hallazgos elegibles con Fix PR abierto, errores de creación ≤ 2%,
merge rate ≥ 40–50% en ≤ 7 días, adopción ≥ 30% de los fixes elegibles,
costo por fix con IA y latencia dentro de umbral, 0 falsos "Fix
verificado". Kill/pausa: merge rate < 30% en los primeros 20 PRs de fix,
3 PRs de fix cerrados sin merge en fila por repo, cualquier escritura
fuera de `kobudo/fix/...` o incidente de permisos, falso "Fix
verificado", incidente de prompt injection/escape de políticas, costo por
fix fuera de umbral, o feedback negativo +2 pp → pausar `fix_pr_llm` (o
`fix_pr`) y volver a plantillas o dejar hallazgo + motivo + acción humana
requerida; sin `Copiar fix`/`Ver fix`/`Apply suggestion` como fallback;
no insistir con escritura.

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
sub-cuentas multi-cliente/white-label (Plan Agencia, Ola 3). Sin
multiagentes, sin agente con escritura directa/tokens, sin ejecución de
código/tests/build del repo, sin live DB probing/DAST; verificación estática obligatoria (el Fix PR abierto muestra la etiqueta canónica con estado superada y `verification.state=verified` sin insignia; `Fix verificado` es estado final del hallazgo original solo tras re-chequeo de un Fix PR de Kobudo mergeado/aplicado con verificación estática superada, no garantía funcional; corrección manual/own agent o Fix PR cerrado sin mergear → `Corregido manualmente`/`Resuelto fuera de Kobudo · re-chequeo` sin insignia ni etiqueta canónica); sin `Copiar fix`/`Ver fix`/`Apply suggestion`;
solo se publica `confirmed`; sin prometer cobertura fuera de V1 ni "100%
OWASP"; flags/kill switches apagadas por defecto en prod. El detalle de
riesgos, anti-patrones, supuestos, herramientas y presupuesto indicativo
está en `gtm-motions.md` y `growth-research.md` §10.
