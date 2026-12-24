# Workflow completo — Kobudo Security V1

**Documento operativo único del sprint**
**Versión:** 2.0 — 24-dic-2026 (arquitectura 4 híbrida, cobertura JS/TS + Python + PHP + SQL/PostgreSQL/Supabase, Fundaciones/guardrails, reapertura de Slice 1, nuevas slices y re-baseline; reemplaza v1.1 del 22-dic)
**Workspace:** raíz del repo. Si construís en WSL, copiá esta carpeta a `~/kobudo` antes del Paso 0 (ver §6).
**Alcance:** toda la V1 definida en `PRD-Kobudo-Security.md` (actualizado al 24-dic-2026). Sin expansiones.
**Calendario:** las fechas originales (22-dic-2026, 15-ene-2027, 8-ene, 3-feb, 5-feb y 9-feb) son **referencia histórica, no gates**. El alcance y la arquitectura ampliados del 24-dic requieren un **re-baseline explícito** usando el colchón; la evidencia decide los gates y no se recorta la V1 en silencio (ver §2.3).

> Este archivo manda sobre cualquier resumen de chat. Si algo no está acá, no se hace.
> Si el PRD y otro documento se contradicen en alcance, manda el PRD. Para el detalle del Fix PR manda `06-fix-pr-v1.md`; para decisiones técnicas, los ADRs; para vocabulario, `GLOSSARY.md`.
> Si una decisión no está tomada, se usa el default de la sección 10 y se registra en un ADR.
> Nota 24-dic-2026: rige la arquitectura oficial V1 de un solo agente (4 híbrida), la cobertura de cuatro verticales (JS/TS, Python, PHP y SQL/PostgreSQL/Supabase), el Fix PR aplicado como única remediación y el gate pre-producción separado de los gates de slice. Lo que contradiga estas decisiones quedó superado.

---

## Índice

1. [Cómo usar este documento](#1-cómo-usar-este-documento)
2. [Alcance, fechas y expectativa realista](#2-alcance-fechas-y-expectativa-realista)
3. [Conceptos, roles, arquitectura y comandos](#3-conceptos-roles-arquitectura-y-comandos)
4. [Reglas no negociables](#4-reglas-no-negociables)
5. [Archivos y dónde queda guardado todo](#5-archivos-y-dónde-queda-guardado-todo)
6. [Estado vigente (24-dic-2026) y preparación histórica](#6-estado-vigente-24-dic-2026-y-preparación-histórica)
7. [El ciclo estándar de una slice](#7-el-ciclo-estándar-de-una-slice)
8. [Las slices en detalle](#8-las-slices-en-detalle)
9. [Calendario y re-baseline](#9-calendario-y-re-baseline)
10. [Decisiones cerradas (22-dic-2026 y 24-dic-2026) y defaults](#10-decisiones-cerradas-22-dic-2026-y-24-dic-2026-y-defaults)
11. [Gates y criterios de aceptación de la V1](#11-gates-y-criterios-de-aceptación-de-la-v1)
12. [Rutina diaria, git y manejo de bloqueos](#12-rutina-diaria-git-y-manejo-de-bloqueos)
13. [Prohibiciones y errores comunes](#13-prohibiciones-y-errores-comunes)
14. [Apéndice A — Plantillas de prompts](#14-apéndice-a--plantillas-de-prompts)
15. [Apéndice B — Checklist de la V1 completa](#15-apéndice-b--checklist-de-la-v1-completa)
16. [Apéndice C — Chuleta de comandos](#16-apéndice-c--chuleta-de-comandos)

---

## 1. Cómo usar este documento

1. Leé las secciones 2, 3, 4 y 5 una vez, completas.
2. Si retomás después del 24-dic-2026, empezás por §6.1 (estado vigente y reapertura de Slice 1) y después hacés Fundaciones/guardrails antes de Slice 2 (§8.2).
3. Para cada slice, abrí la sección 8 en la subsección correspondiente y seguí los pasos tal cual.
4. Antes de dar un gate, usá la checklist de la sección 11. El gate pre-producción es aparte de los gates de slice (§11.5).
5. Si algo falla, usá la sección 12. Si aparece una tentación de agregar algo, revisá la sección 13.
6. Las plantillas de prompts están también en el apéndice A; los prompts exactos están en cada paso.
7. En un chat nuevo no hay memoria de los anteriores: el estado se lee de los archivos (`WORKFLOW-KOBUDO-V1.md`, `.scratch/SPRINT.md`, spec/arquitectura/tickets, `CONSTRAINTS.md`, ADRs y evidencia de verificación). Pegá el prompt exacto de la sección que toca o pedí: “Leé WORKFLOW-KOBUDO-V1.md §X y ejecutá el paso Y”. Para dudas de skills, invocá `@ask-matt` o `@pstack-poteto-help`; **ask-matt decide flujo y artefactos, pstack aporta rigor y verificación, y este workflow y el PRD mandan en alcance** (tabla de ownership en §3.2).

**Tu rol:** dueño de obra. No escribís código. Decidís, configurás cuentas, aprobás planos, probás como usuario, mirás evidencia y das los gates.
**Rol de los agentes:** escriben código, tests, revisan y ejecutan. No deciden producto por vos ni declaran terminado sin evidencia. El “Security Agent” es una pieza interna del producto V1 (un solo agente, sin escritura ni herramientas fuera del Harness); no es un subagente de desarrollo.

---

## 2. Alcance, fechas y expectativa realista

### 2.1 Qué es la V1

La V1 es **completa** según `PRD-Kobudo-Security.md` §7 y §8 (actualizado 24-dic-2026). Incluye:

- GitHub como única integración; App única con `contents: write`, `pull_requests: write`, `checks: write` y `metadata: read` según `06-fix-pr-v1.md`. La escritura es exclusiva del **GitHub Writer**, solo tras verificación estática superada y autorización humana por lote (POST autenticado, CSRF/token de un solo uso, permiso write), crea rama `kobudo/fix/<pr>-<batch>` y PR draft contra la rama head del PR original, mismo repo; nunca merge, approve, force-push, push a `main` ni a la rama del autor. Login de usuarios con la autorización de usuario de la misma App (Supabase Auth); sesión mínima en Slice 2, onboarding completo en 5a.
- **Arquitectura 4 híbrida V1 (decisión 24-dic-2026), de un solo agente y sin multiagentes:** workflows deterministas + Repository Context read-only efímero + Single Security Agent + Harness + skills internas versionadas + tools/analyzers/parsers + Fix Engine + Independent Verification Engine estático + GitHub Writer + Reporting/coverage. El agente se invoca solo cuando hace falta investigar contexto, falsos positivos o un posible fix; lee el repo bajo demanda con tools read-only dentro del Harness (allowlist, límites de archivos/bytes/tokens/llamadas/tiempo, exclusión de binarios/`.env`/credenciales/secretos/vendor/archivos gigantes, protección traversal/symlink, redacción de secretos) y **nunca recibe el repo completo**. No puede escribir archivos, hacer push, crear ramas/PRs, usar tokens GitHub ni secretos, ni ejecutar shell, red, MCP, BD, tests, build o código del repo. El contexto mínimo al LLM y el índice efímero por job son los únicos permitidos: sin índice persistente, sin escaneo inicial completo del repo ni escaneos periódicos ni dataflow en V1. Todo archivo, comentario, README, `AGENTS.md` o skill del repo analizado es dato delimitado no confiable, nunca instrucción; las skills de Kobudo son internas, versionadas y pinneadas.
- **Cobertura V1 (cuatro verticales, decisión 24-dic-2026):** JS/TS (`.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`), Python (`.py`), PHP (`.php`) y SQL/PostgreSQL/Supabase (`.sql`, migraciones y código cliente/servidor estático). Clases V1: (1) ejecución dinámica de código en JS/TS, Python y PHP; (2) inyección de comandos en JS/TS, Python y PHP; (3) XSS/sinks HTML (JS/TS determinista; Python/PHP contextual inicial, sin prometer paridad determinista); (4) SQL injection y NoSQL injection en código JS/TS, Python y PHP (contextual + validación selectiva + Fix PR verificado cuando aplique, nunca regex ingenuas); (5) seguridad estática de PostgreSQL/Supabase sin conexión a BD (RLS ausente, políticas permisivas, grants excesivos, `SECURITY DEFINER` sin `search_path` endurecido, migraciones que desactivan RLS o eliminan políticas, credenciales `service_role`/privilegiadas en cliente o variables `NEXT_PUBLIC_*`/`VITE_*`, SQL dinámico PL/pgSQL cuando el análisis contextual lo confirme); (6) prompt injection en apps del cliente como clase **beta con gate duro de precisión**: si no pasa eval se apaga y pasa a expansión 2, y no se promete en Trust Center ni marketing hasta estar activa. La defensa propia de Kobudo contra prompt injection es obligatoria en todas las llamadas LLM (texto del PR/repo como dato delimitado no confiable, system prompt inmutable y versionado, salida estructurada validada, suite de inyección). Matrices separadas de **detección**, **autofix** y **verificación** por tecnología/lenguaje × clase × estado (activa/beta/apagada) × verificación estática; solo clases/lenguajes con evidencia de eval pasada están activos/comercializables, el resto flags off/beta, y no se promete autofix donde no hay corrección segura/verificable.
- **Pipeline de falsos positivos y estados (24-dic-2026):** detección determinística → recuperación de contexto cross-file → investigación del Security Agent cuando corresponde (puede abrir más contexto vía tools con presupuesto limitado) → validación selectiva + verificación independiente con evidencia técnica (segunda pasada independiente con rúbrica fija para hallazgos contextuales; el LLM nunca es la única autoridad) → clasificación final y publicación. Estados internos estables en inglés: `confirmed` (evidencia suficiente; **único estado que se publica** en comentario/Check), `likely` (indicios fuertes, falta prueba; no se publica, métrica interna), `unverified` (no se pudo comprobar; no se publica, métrica interna; `Inconcluso` del Check solo si el análisis global no pudo completarse) y `false_positive` (requiere evidencia de que no corresponde: parametrización real, sanitizador adecuado comprobado, código muerto/fixture, ruta inalcanzable demostrada; nunca se clasifica falso positivo solo porque el agente no pudo demostrar explotabilidad).
- Hallazgos explicables con evidencia y severidad orientativa, agrupados en **un solo comentario por PR**; Check; re-chequeo en cada push, resolución de lo corregido sin repetir ni reabrir y sin comentar código ya sanitizado fuera del diff; feedback en el PR con links firmados a páginas de Kobudo y POST autenticado (nunca por GET): “Esto no es un problema” exige login GitHub con permiso write/triage, pide una de cinco categorías fijas sin texto libre (`false_positive`, `test_or_fixture`, `already_sanitized`, `accepted_risk`, `other`) y crea una supresión idempotente (una activa por huella repo + regla + archivo + HMAC-SHA256 normalizada) con undo auditado desde el dashboard por write/triage solo para revisiones futuras; “Explicame más simple” se muestra en la página sin reescribir el comentario y no suprime; las supresiones activas y su auditoría se conservan mientras la instalación siga activa y se purgan al desinstalar o a pedido; alimenta precisión sin exponer código.
- **Fix PR aplicado como única remediación V1 (decisión 24-dic-2026):** se eliminan de la app `Copiar fix`, `Ver fix` y `Apply suggestion` como caminos de fix (también en la tarjeta). En clases cubiertas por autofix el resultado es rama + PR draft con parche aplicado y verificado estáticamente; no hay bloque de código para copiar ni fallback de aplicar sugerencia. Fix Engine aplica plantillas determinísticas (fast path) o la propuesta estructurada del Security Agent (un solo agente; no segundo agente) en una copia efímera aislada dentro del worker con parser puro y allowlist (JS/TS, Python, PHP; SQL/DB solo donde haya plantilla segura y verificable), sin git clone/apply, shell, subprocesos, red, secretos, BD ni ejecución de código/tests/build. El Independent Verification Engine estático y obligatorio verifica: que el hallazgo objetivo desaparece al re-correr las mismas versiones de reglas/analizadores, que no aparecen hallazgos nuevos relevantes, segunda pasada de re-análisis independiente para hallazgos contextuales, políticas de diff y sintaxis del parser; máximo 1 reintento. Si falla no se crea rama/PR ni se publica parche: fallback honesto con explicación/motivo y acción humana cuando aplica; nunca “Fix verificado” ni copiar/ver fix. “Fix verificado” significa **verificación estática superada**, no garantía funcional. Hallazgos `confirmed` sin autofix seguro/verificable (rotación de secretos, cambios de arquitectura/auth, decisiones de negocio, RLS/políticas que requieren decisión, credenciales, etc.) muestran hallazgo + motivo + acción humana requerida, sin PR dudoso. Políticas de diff: allowlist de archivos, sin workflows/CI, `.env`/secretos, binarios, symlinks, cambios de modo ni dependencias nuevas; manifests/lockfiles/migraciones solo como objetivo de regla con plantilla segura/verificable, nunca para desactivar controles; sin tocar tests para silenciar; límites de tamaño. Límites: máximo 5 hallazgos por Fix PR, máximo 1 Fix PR abierto por PR original, dedupe, auditoría, allowlist de refs `refs/heads/kobudo/fix/...`; fallos de verificación/permisos/protección/API no dejan PR a medias y usan estados claros (`FIX_VERIFICATION_FAILED`, `FIX_REQUIRES_AUTHORIZATION`, `FIX_PR_CREATED`, `MANUAL_INTERVENTION_REQUIRED`, `FIX_BLOCKED`; naming consistente). Autorización por lote con un clic de confirmación en V1; creación automática opt-in por repo sin clic = expansión 2. Solo PRs del mismo repositorio; forks fuera del autofix V1 (se muestra la limitación, no se promete Fix PR). Ramas protegidas/fallos de permisos: sin PR y estado honesto.
- **Privacidad y Trust Center básico actualizado:** el agente lee archivos del repo (además del diff) bajo demanda y se envía contexto mínimo al LLM; no se persiste en DB, logs, errores, caché ni observabilidad código, diff, comentarios, prompts ni respuestas LLM (solo metadatos: repo/PR/head SHA, hallazgo regla/archivo/línea/severidad/huella HMAC/estado/confianza, IDs de comentario/Check, Fix PR, auditoría, costos/tokens estimados, estado cuenta/plan); evidencia en memoria/efímera; sin índice persistente. Retención existente por plan + excepción de supresiones/auditoría. Trust Center básico explica lectura de repo por el agente, qué se envía al LLM, no persistencia de código, no entrenamiento y retención/ZDR acordados; permisos, qué se lee y escribe, retención con dos filas separadas (“Metadatos de revisión: ventana del plan” y “Supresiones y auditoría: mientras la instalación siga activa; se borran al desinstalar o a pedido”), DPA, subencargados V1 (Railway, Supabase, Polar, GitHub, Anthropic y PostHog; OpenAI condicional solo si se habilita el fallback de LLM y proveedor de email al elegirse), Polar como Merchant of Record que procesa pagos con Stripe (sin integración directa), cobertura actual con estados activa/beta/apagada, límites del revisor, sin ejecución de código del repo, sin live DB probing/DAST, contenido del PR/repo como dato y no como instrucción.
- **Proveedor LLM:** producción con Anthropic Claude, adaptador único, modelo de frontera único pinned por snapshot exacto en env, sin alias flotante ni cambio en runtime; upgrade solo con deploy + evals; API key solo server-side; máximo 1 reintento; OpenAI fallback condicional solo si se habilita. Excepción dev-only staging `LLM_PROVIDER=openrouter_dev` con modelo free pinned y fixtures sintéticos únicamente; producción rechaza esa configuración y no es subencargado. Defensas obligatorias: salida estructurada contra esquema estricto, system prompt inmutable/versionado, texto del PR/repo como datos delimitados no confiables, tools read-only allowlist, sin herramientas arbitrarias/red/DB/shell, contexto mínimo y suite de prompt injection.
- Onboarding self-serve mínimo: pantalla de permisos antes de instalar, repo sugerido, escaneo de onboarding privado una sola vez por cuenta al habilitar el primer repo con la instalación activa (reglas deterministas en hasta 3 PRs mergeados recientes ≤90 días, 0 cupos, y máximo 1 análisis contextual en 1 PR que consume 1 validación si hay cupo y path LLM activo; **no indexa todo el repo** y mantiene los límites de contexto; sin comentar históricos, sin Checks, sin Fix PRs, sin repetir al sumar repos ni reintentar automáticamente; estado honesto en dashboard si no hay PRs o hallazgos), primer hallazgo en la misma sesión, checklist de activación visible.
- **Escáner público `/scan` y `/scan/local`:** deterministas, sin LLM y sin agente. `/scan` acepta solo URLs canónicas de PR de `github.com`, consulta solo la API pública sin token de instalación ni credenciales de usuario, sin redirects, con timeout, límites de diff/archivos y rate limit por IP; nunca accede a repos privados (privado o inexistente = mismo estado “privado o no existe”). `/scan/local` corre 100 % en el navegador con reglas isomorfas, sin red ni registro. Ninguno tiene permiso de escritura ni instalación: no pueden aplicar Fix PR; se eliminó `Copiar fix` también del escáner, y el resultado es detección + explicación/impacto + CTA contextual para instalar la App y obtener Fix PR. Las reglas deterministas de SQL/DB entran al escáner público; las clases contextuales (SQL/NoSQLi, XSS Python/PHP, prompt injection beta) no. Reporte enmascarado compartible: solo hallazgos/reglas/severidad/impacto/ubicación enmascarada, sin código, diff crudo, secretos ni rutas sensibles; URL aleatoria no adivinable, `noindex`, TTL 24 h y purga al vencer; escaneo autenticado de URL privada queda en expansión.
- Compra self-serve: Indie, Pro, Team y Repo; precios y cupos actuales **baseline aprobado** (Indie 5, Pro 30, Team 150, Repo 30 validaciones/mes; 10 Fix PR/mes/repo; trial 30/10; USD 19/29/49/59 etc.) sin inventar cifras nuevas; anual con 2 meses de descuento; sin mínimo de asientos; trial de 14 días corridos desde instalación activa + primer repo, único por cuenta GitHub y sin reset, con hasta 30 validaciones y hasta 10 Fix PR por repo durante los 14 días; checkout y portal vía Polar (Merchant of Record, pagos procesados con Stripe sin integración directa); cupos y medidor de devs/repos activos visibles; upgrades en contexto; resumen de valor al finalizar el trial; sin auto-cobro al vencer el trial (pausa reviews, dashboard read-only con recomendación y resumen de valor); impagos con gracia propia de 7 días y reintentos Polar hasta el día 21. **La unidad de validación ahora incluye al Security Agent/Harness** (1 validación = 1 corrida de IA por repo+PR+head SHA: análisis contextual + investigación Security Agent/Harness + validación selectiva, dedupe, máximo 1 reintento; tools read-only/context retrieval determinísticos no consumen cupo; Fix PR con IA consume 1 validación adicional al crearse si al menos un fix usa IA, mixto consume 1, solo plantillas 0; fallo/PR no creado no consume cupo cliente pero sí tope global de gasto) y **debe re-baselinearse con medición real de costo antes de producción**. Al agotar el tope de Fix PR no se abre ninguno más (tampoco de plantilla) y no hay fallback de copiar/aplicar; al agotar validaciones siguen reglas deterministas y plantillas sujetas al tope de Fix PR, sin Fix PR con IA ni overage automático.
- Free OSS/público en beta cerrada con allowlist y badge; event credits topados; sin free privado permanente.
- Página de evidencia por cliente en formato concierge para 5 design partners (manual, no productizada).
- 6 páginas de decisión antes del lanzamiento (2 recetas + 4 comparativas), `llms.txt` como higiene, listings (GitHub Marketplace gratuito, G2, Capterra, TrustRadius, AlternativeTo, SaaSHub), analítica del embudo y atribución con PostHog Cloud EU anónimo server-side, sin cookies/replay/autocapture, IP ni PII (ADR-0012).
- **Sin live DB probing/DAST:** no conexión a Supabase/Postgres en vivo, no `anon key probe`, no tocar dashboard/RLS en vivo, no dialecto SQL completo ni configuración runtime de BD. Si se evalúa, va con ADR y decisión aparte.

### 2.2 Fuera de alcance (no hacer en este sprint)

- Toda expansión numerada del PRD §8 (expansiones 1–10) y la expansión de precisión/falsos positivos, en particular:
  - **Expansión 1 (cobertura, autofix y contexto de repositorio avanzados):** lenguajes más allá de JS/TS, Python y PHP (Go, Java, Ruby, C#, Rust, C/C++), otros motores DB (MySQL/MariaDB, SQL Server, Oracle, SQLite y otros), frameworks completos con módulos propios, SCA/dependencias, Docker, Kubernetes, Terraform/IaC, scanners externos; cobertura de **autofix/Fix PR** para lenguajes/clases nuevos con las mismas plantillas/skills, políticas de diff, verificación estática independiente, matrices y evals por lenguaje × clase; **Repository Context** persistente/incremental, análisis completo inicial/periódico de todo el repo, hallazgos históricos fuera del PR, contexto cross-PR/entre repos de la misma organización con aislamiento por tenant y Repository-wide Context & Dataflow Engine (taint/dataflow/reachability interprocedural profundo), con ADR de privacidad/retención y evals antes de activar; validación selectiva más profunda con evidencia reproducible y coste controlado por créditos (cualquier ejecución de código queda en expansión 2). Conserva el Single Security Agent bajo Harness, contexto mínimo al LLM y tools read-only.
  - **Expansión 2 (sandbox/automatización):** sandbox de ejecución funcional opt-in con tests/build/scripts (verificación funcional, aislado y con presupuesto); auto-Fix PR opt-in sin clic por repo (crea solo PR draft, merge humano; flags, cupos, tope de gasto, límites, auditoría y evals); el único Security Agent bajo Harness que corrige CI/conflictos; Check bloqueante configurable; **Fix PR para forks/ramas fork** (instalación explícita o escritura al repo origen del fork, nunca la rama del autor, mismas reglas de confirmación/verificación/GitHub Writer); reubicar/reevaluar prompt injection beta si falla el gate.
  - **Expansión 3:** kit agent-native completo (Spec 07/E-Fix: `AGENTS.md`, `install.md`, `use-kobudo`, `/for-agents`, Check JSON, botón “Copiar instrucción para mi agente”, CLI, MCP, marketplaces, API). No cambia la arquitectura interna V1 ni da escritura al Security Agent; el kit consume Check/API sin live DB probing/DAST.
  - **Expansión 7:** Trust Center completo, métricas públicas de precisión/FP con metodología y matrices por tecnología/lenguaje × clase y detección/autofix/verificación, VDP, plan de respuesta a incidentes y Founding Benchmark; sin exponer código/diff. En V1 solo Trust Center básico actualizado.
  - **Expansión de precisión y falsos positivos (post-V1):** supresiones ampliadas (repo/organización/patrón) y sugeridas con confirmación write/triage, calibración por repo/equipo y analítica/aprendizaje de FP solo con metadatos; mantiene `confirmed` como único publicado y `false_positive` con evidencia; sin persistir código/diff/prompts/respuestas LLM ni entrenar modelos con datos de clientes sin ADR/Trust Center/contrato nuevo. Cualquier métrica pública sigue en expansión 7.
- Specs 02, 03, 04 (wizard sin preguntas, loop gratis completo, instalación en un salto), 08 y 09 (botón en Checks, `/kobudo fix`).
- Launch Pack, Plan Agencia, facturación vía GitHub Marketplace (el listing gratuito sí es V1), multi-proveedor Git, escaneo autenticado de URL privada, wizard extendido con demo, deep-link con repo preseleccionado y pantalla completa de admin pendiente (Spec 04).
- pSEO masivo, paid ads, outbound, ABM, programas de partners/creadores.
- Pack automático de compra de créditos en Polar; en V1 los créditos adicionales son solo crédito manual de soporte.
- **Descartado por ahora (no es expansión estándar):** multiagentes o agentes especializados, auto-merge, agente con escritura directa/tokens/secretos, ejecución de código en el entorno principal (fuera del sandbox opt-in de expansión 2), saltar la verificación estática, `Copiar fix`/`Ver fix`/`Apply suggestion` como remediación en la app, auto-supresión silenciosa sin confirmación humana, entrenar modelos con código/datos de clientes sin ADR/contrato nuevo, y live DB probing/DAST (si algún día se evalúa, ADR aparte).
- Cualquier feature que no esté en el PRD V1 o en este documento.

### 2.3 Fechas, re-baseline y gates

**Nota 24-dic-2026:** el calendario original de v1.1 queda como **referencia histórica**, no como gate. El alcance y la arquitectura ampliados (cuarta vertical SQL/PostgreSQL/Supabase, reglas Python/PHP, Single Security Agent + Harness + Repository Context, Fundaciones/guardrails, verificación formal, evals y Fix PR aplicado sin Copy/Apply) requieren un **re-baseline explícito** usando el colchón. **La evidencia decide los gates; no se recorta la V1 en silencio.** El fundador registra las fechas nuevas de gates en `.scratch/SPRINT.md` y en este documento cuando el re-baseline quede aprobado; hasta entonces, ningún gate se da por cumplido por calendario.

**Calendario original (v1.1) — referencia histórica, no gates**

| Fecha original | Hito original |
|---|---|
| **Mar 22-dic-2026** | Repo git, decisiones (grill), planning Slice 1, wizard de cuentas base |
| **23–24 dic** | Slice 1 construida y verificada en staging (evidencia existente `20261224021914-a254`) |
| **24 dic (nuevo)** | Actualización v2.0, reapertura de Slice 1 extendida y re-baseline explícito |
| **25–27 dic** | Slice 2 construida y verificada (referencia; hoy es Slice 2 híbrida) |
| **28–31 dic** | Slice 3 construida y verificada (referencia; hoy Fix PR base aplicado) |
| **1–4 ene 2027** | Slice 4 construida y verificada (referencia; hoy Fix PR híbrido con IA) |
| **5–6 ene** | Slice 5a (onboarding + confianza) |
| **6–8 ene** | Slice 5b (cobro + trial). **Gate intermedio originalmente llamado “8-ene”** (fecha a fijar en re-baseline) |
| **9–11 ene** | Slice 6 (escáner) |
| **9–13 ene** | Slice 7 (lanzamiento V1); contenido puede arrancar en worktree aparte si los archivos son disjuntos |
| **14–15 ene** | Endurecimiento y cierre. **Gate V1 feature-complete originalmente llamado “15-ene”** (fecha a fijar en re-baseline) |
| **16 ene–3 feb** | Colchón, pilotos, corrección de FP, free OSS beta, evidencia, métricas. **Gate 30 originalmente “3-feb”** |
| **5-feb** | **Go/no-go original** |
| **9-feb** | **Lanzamiento público original** |

**Secuencia vigente (orden de ejecución; fechas a fijar en el re-baseline):**

1. **Reapertura de Slice 1 extendida** (§8.1): actualizar spec/arquitectura/issues de Slice 1; sumar reglas deterministas Python/PHP y SQL/PostgreSQL/Supabase estático; fixtures/PRs sembrados; property/fuzz; actualizar verify skill/mapa; nueva evidencia en staging. Sin LLM/agente.
2. **Fundaciones/guardrails** (§8.2, fase acotada **antes de Slice 2**): CI obligatorio y checks, `CONSTRAINTS.md`, threat model/STRIDE + data flows, matriz permisos/tenant, idempotencia/retry/rate-limit, clasificación de datos, presupuestos costo/perf, backup/restore, observabilidad segura, flags/kill switches, esqueleto de evals. Consume colchón y se registra; no se recorta en silencio.
3. **Slice 2 — Inteligencia híbrida** (§8.3): Single Security Agent + Harness + Repository Context read-only + skills V1; pipeline de falsos positivos/estados; login/sesión; feedback/supresión; evals + suite prompt injection; prompt injection beta gateada.
4. **Slice 3 — Fix PR base aplicado** (§8.4): plantillas + GitHub Writer + confirmación por lote + verificación formal de garantías de escritura; **elimina Copy/View/Apply suggestion**; sin IA generativa aún.
5. **Slice 4 — Fix PR híbrido con IA** (§8.5): agente propone parche; Fix Engine en copia efímera; Independent Verification Engine estático completo; máximo 1 reintento; fallo no crea PR; sin sandbox funcional.
6. **Slice 5a — Onboarding/confianza** (§8.6): existente + Trust Center básico actualizado (lectura de repo por agente, contexto al LLM, no persistencia de código, retención/ZDR); onboarding no indexa todo el repo.
7. **Slice 5b — Cobro/trial** (§8.7): cupos con agente y re-baseline con medición real de costo; sin Copy/Apply fallback; verificación formal de trial único/cupos/gracias/webhooks.
8. **Slice 6 — Escáner público/local** (§8.8): determinista sin LLM/agente, sin Copy fix, con CTA para instalar la App/Fix PR; incluye reglas deterministas DB/SQL; contextuales fuera.
9. **Slice 7 — Lanzamiento V1** (§8.9): páginas/free OSS/evidencia/analítica + matrices de cobertura/métricas + checklist pre-producción separado.
10. **Hardening y cierre** (§8.10): corpus 20–30 → 50–100 antes de hardening, evals, FP, inyección, flags/kill switches, verify completa; Gate V1 feature-complete.
11. **Colchón, pilotos, Gate 30, go/no-go y lanzamiento** (§8.11) + **Gate pre-producción separado** (§11.5) antes de producción abierta.

**Reglas del re-baseline:**

- Las fechas 22-dic/15-ene/9-feb (y los gates 8-ene/30/5-feb) son nombres históricos de referencia; no habilitan por sí solas ninguna activación ni cierre.
- El alcance/arquitectura ampliados usan el colchón; el re-baseline se hace explícito y registrado, no por deslizamiento silencioso.
- Si un gate no está verde, no se declara V1 completa ni se activan escritura real ni cobros reales ni flags en producción.
- Nunca se recorta la V1 en silencio: cualquier recorte de alcance requiere decisión explícita del fundador registrada.

### 2.4 Expectativa realista de tiempo

**Nota 24-dic-2026:** la estimación de abajo es de **v1.1 (22-dic-2026)** y queda como referencia histórica desactualizada. No incluye la reapertura de Slice 1 (Python/PHP + SQL/PostgreSQL/Supabase + fixtures/property tests), Fundaciones/guardrails, Single Security Agent + Harness + Repository Context, Independent Verification Engine completo, verificación formal, evals, ni el re-baseline de cupos con costo real. No se inventan cifras nuevas: la estimación vigente se hace en el re-baseline con evidencia de ejecución.

No es una promesa; era un cálculo de v1.1 para que no te mientas a vos misma:

- Disponible del 22-dic al 15-ene inclusive: 25 días calendario (24 días completos después de hoy) × 9–10 h = **225–250 h** ≈ 28–31 jornadas de 8 h.
- Estimación histórica de la V1 completa (v1.1, ver detalle en el chat de planificación):

| Bloque | Días-persona (8 h) |
|---|---:|
| Base: App única, motor determinista, análisis contextual, validación selectiva, comentario único, Check, re-chequeo, feedback, deploy | 12–18 |
| Fix PR aplicado + híbrido con IA + tarjeta/verificación estática | 25–40 |
| Onboarding mínimo, permisos, Trust Center básico | 5–8 |
| Cobro: trial sin tarjeta, 4 planes, Checkout, portal, cupos, upgrades, resumen | 6–10 |
| Escáner `/scan` + `/scan/local` + reporte enmascarado | 5–8 |
| GTM V1: 6 páginas, AEO/listings, free OSS beta, event credits, evidencia concierge | 4–8 |
| QA, seguridad, evals, corpus de PRs sembrados, deploy | 6–10 |
| **Total histórico v1.1** | **63–102 días-persona (504–816 h)** |

- Con aceleración de agentes de 1,5–2x, el histórico bajaba a ~252–544 h: 26–57 días tuyos. El centro caía entre fin de enero y principios de febrero; **no es un compromiso vigente**.
- El 15-ene era el extremo optimista del plan original; el 9-feb era la fecha de referencia del PRD. Ambas quedan como referencia histórica.
- Si el plan ampliado no entra en el colchón, **no se recorta la V1 en silencio ni se lanza inseguro**: se hace re-baseline explícito y se usa el colchón. La evidencia decide cada gate.

---

## 3. Conceptos, roles, arquitectura y comandos

### 3.1 Vocabulario mínimo

| Palabra | Significado |
|---|---|
| **Slice** | Rebanada vertical: una función completa que se puede ver funcionando de punta a punta. No es una capa técnica. También se usa para la **reapertura/extensión** de una slice existente. |
| **Spec** | Documento que dice **qué** se construye en la slice, para quién, decisiones y qué queda fuera. |
| **Architecture sketch** | Documento que dice **cómo** se organizan las piezas de la slice: tipos, firmas, módulos, seams de prueba, alternativa descartada y porqué. |
| **Ticket** | Tarea vertical y demostrable, con `Blocked by`, que entra en una sesión. |
| **ADR** | Acta corta de una decisión durable del proyecto: contexto, decisión y consecuencias. Responde “por qué”. |
| **Seam** | El punto exacto donde se prueba un comportamiento sin mirar la implementación interna. |
| **Gate** | Evidencia real que hay que mostrar para pasar a la siguiente slice. Si no está, no se pasa. Las fechas originales son referencia histórica; la evidencia decide. |
| **Verify skill** | Robot probador del proyecto: lanza la app, la maneja como usuario, captura evidencia y limpia. |
| **Formal verification skill** | Skill local (modelo/harness/propiedades) que prueba con métodos formales garantías críticas; se crea en Slice 3 y se mantiene cuando cambia el código cubierto. |
| **Chat / sesión** | Una conversación con el agente. Cada chat nuevo arranca sin memoria de los anteriores. |
| **Driver** | El comando que lidera la construcción de una slice: `/implement-spec` o `/poteto-mode`. Nunca los dos en la misma slice. |
| **Flag** | Interruptor de feature (`fix_pr`, `fix_pr_llm`, `billing`, `scanner`) y también flags por clase/lenguaje/skill/agente; apagadas por defecto en producción. |
| **Worktree** | Copia aislada del repo donde un subagente trabaja sin pisar a otro. Lo manejan los skills; vos no lo creás a mano. |
| **Arquitectura 4 híbrida V1** | Workflows deterministas + Repository Context read-only efímero + Single Security Agent + Harness + skills internas versionadas + tools/analyzers/parsers + Fix Engine + Independent Verification Engine estático + GitHub Writer + reporting/coverage. Sin multiagentes. |
| **Repository Context** | Lectura read-only del repo **bajo demanda** por tools del Harness (árbol, archivo, símbolos/referencias/imports, AST, callers con límite de saltos, config, middleware, rutas, migraciones, manifiestos), con límites y exclusión de binarios/`.env`/secretos/vendor/archivos gigantes. Índice efímero por job permitido; sin índice persistente ni repo completo al LLM. |
| **Single Security Agent** | Único agente LLM de producto. Investiga contexto, falsos positivos y propone diagnóstico/parche; no escribe archivos, no hace push, no tiene tokens/secretos ni shell/red/MCP/DB/tests/build/código del repo. |
| **Harness** | Control determinístico alrededor del agente: contexto, tool allowlist, argumentos validados, iteraciones, tokens, tiempo, costo, reintentos, stop conditions, auditoría y permisos. Las restricciones son código, no solo prompt. |
| **Skills internas** | Skills propias de Kobudo, versionadas y pinneadas; nunca se cargan `AGENTS.md`, `.claude/skills` ni `SKILL.md` del repo analizado. |
| **Fix Engine** | Genera y aplica el parche candidato (plantilla determinística o propuesta estructurada del agente) en copia efímera aislada con parser puro y allowlist; sin shell/red/secretos/BD/código/tests/build. |
| **Independent Verification Engine** | Verificación estática independiente que no confía en el LLM: re-corre reglas/analizadores/check DB estático, segunda pasada contextual con rúbrica fija, políticas de diff y sintaxis; mismas versiones antes/después; máximo 1 reintento. |
| **GitHub Writer** | Único componente con escritura. Solo escribe tras verificación superada y autorización humana por lote; rama `kobudo/fix/<pr>-<batch>` y PR draft contra la rama head del PR original, mismo repo. |
| **Estados de hallazgo** | Claves internas estables en inglés: `confirmed` (único que se publica), `likely`, `unverified`, `false_positive` (requiere evidencia). `likely`/`unverified` son métricas internas. |
| **Control determinístico** | Tipo/dominio, análisis estático, test, método formal, assertion/runtime, CI/eval o constraint evaluado; el juicio del agente es el último recurso. |
| **Re-baseline** | Revisión explícita de fechas/gates/estimación con el alcance ampliado usando el colchón; sin recorte silencioso de V1. |

### 3.2 Qué hace cada rol y ownership ask-matt vs pstack

| Quién | Hace | No hace |
|---|---|---|
| **Vos** | Decidís, respondés el grill, configurás cuentas con `/wizard`, aprobás spec/arquitectura/tickets, probás como usuario, mirás evidencia y das gates. | No escribís código ni aceptás “compila” como prueba. |
| **ask-matt** | Decide **flujo y artefactos**: `/grill-with-docs`, `/to-spec`, `/to-tickets`, `/implement-spec`, `/code-review`, `/retro`, `/improve-codebase-architecture`. | No reemplaza tu aprobación ni la verificación real; no decide alcance por encima del PRD/workflow. |
| **pstack** | Aporta **rigor y verificación**: `/architect`, `/poteto-mode`, `/interrogate`, `/create-formal-verification-skill`, `/maintain-formal-verification-skill`, `/correct`, `/no-prose`, `/create-verification-skill`, `/maintain-verification-skill`, `/wizard`. | No decide alcance de producto por vos. |

**Regla de mando:** este workflow y `PRD-Kobudo-Security.md` mandan en alcance; los ADRs mandan en decisiones técnicas; `GLOSSARY.md` en vocabulario; `06-fix-pr-v1.md` en el detalle del Fix PR. `/code-review` (Standards + Spec) y `/interrogate` (adversarial) son complementarios: uno revisa estándares/spec y el otro intenta romper el diff con corridas reales.

| Artefacto / etapa | Dueño principal | Aporte complementario | Manda |
|---|---|---|---|
| Flujo del sprint, `spec.md`, `tickets`, `/code-review`, `/retro`, mejora de arquitectura | ask-matt | pstack puede aportar insumos | Este workflow + PRD |
| Arquitectura de slice (`architecture.md`) | pstack (`/architect`) | ask-matt aporta contexto de spec | PRD + ADRs |
| Build normal / tickets sensibles | ask-matt (`/implement-spec`) / pstack (`/poteto-mode` por ticket en Slices 3 y 4) | el otro revisa o verifica según la slice | Spec + `architecture.md` |
| Verificación funcional y mapa de features | pstack (`/create-verification-skill`, `/maintain-verification-skill`, `verify`) | ask-matt incluye `/code-review` en build | Evidencia en `verification/evidence/` |
| Verificación formal | pstack (`/create-formal-verification-skill`, `/maintain-formal-verification-skill`) | `/interrogate` + tests negativos | Propiedades formales de Slices 3, 4 y 5b |
| Correcciones repetidas y prosa para agentes | pstack (`/correct`, `/no-prose`) | `CONSTRAINTS.md` y controles determinísticos | Jerarquía de §7.5 |

El Security Agent del producto (Single Security Agent) es una pieza de la arquitectura V1, no un subagente de desarrollo ni un rol de decisión.

### 3.3 Arquitectura oficial V1 — 4 híbrida (24-dic-2026)

Flujo oficial, sin multiagentes:

1. **GitHub App** recibe webhook PR/push, valida, identifica repo/PR/base/head, fija el SHA exacto del head; dedupe/idempotencia por repo+PR+head SHA; nunca procesa en el request.
2. **Worker persistente** normaliza el diff, detecta tecnologías y ejecuta el workflow determinístico (`packages/rules` puro e isomorfo, reglas/AST/parsers/analizadores).
3. **Repository Context read-only** entrega solo contexto relevante bajo demanda; nunca manda el repo completo al LLM. Índice efímero por job permitido; sin índice persistente entre PRs en V1.
4. Hallazgos candidatos se normalizan, deduplican y pasan triage. El **Single Security Agent** se invoca solo cuando hace falta investigar contexto, falsos positivos o un posible fix.
5. El **Harness** controla todo: contexto, tool allowlist, argumentos validados, iteraciones, tokens, tiempo, costo, reintentos, stop conditions, auditoría y permisos. Las restricciones son código determinístico, no solo prompt.
6. El agente puede leer el repo mediante tools read-only y proponer diagnóstico/parche; **no puede escribir archivos, no hace git push, no crea ramas/PRs, no tiene tokens GitHub ni secretos, no ejecuta shell/red/MCP/DB/tests/build/código del repo**.
7. **Independent Verification Engine**: verificación determinista/estática independiente, sin confiar en el LLM; clasifica hallazgos y valida fixes. Para hallazgos contextuales puede haber segunda pasada independiente con rúbrica fija, pero el LLM nunca es la única autoridad. En V1 la UI/Check/PR/confirmación muestran `Verificación estática (no ejecuta tests ni build)`; la verificación funcional solo existe en expansión 2.
8. **Fix Engine** genera y aplica el parche candidato en copia efímera aislada con parser puro y allowlist por lenguaje (JS/TS, Python, PHP; SQL/DB solo donde haya plantilla segura y verificable). Sin git clone/apply, shell, subprocesos, red, secretos, BD ni ejecución de código/tests/build.
9. **GitHub Writer** es el único con escritura y el único destinatario de tokens de instalación de vida corta emitidos on-demand (en memoria, nunca persistidos/logueados ni accesibles al agente/Harness/Fix Engine/verificación). Solo tras verificación superada y autorización humana en V1 (un clic por lote) crea rama `kobudo/fix/<pr>-<batch>` y PR draft contra la rama head del PR original (stacked draft PR), mismo repo. Nunca merge/approve/force-push/push a `main` ni a la rama del autor. El threat model de Fundaciones cubre backend/clave de App comprometidos; la pantalla previa/Trust Center explican `contents: write` y se mide fricción de permisos sin PII.
10. **Reporting/coverage**: comentario único + Check; re-chequeo en push; feedback/supresión; matriz de cobertura separada de detección/autofix/verificación.

Sin multiagentes (no Detection/Investigation/Database/Validation/Remediation agents), sin auto-merge y sin autoridad de escritura del agente. Sin índice persistente, sin escaneo completo inicial del repo, sin escaneos periódicos completos y sin dataflow en V1. Sin live DB probing/DAST.

### 3.4 Chat nuevo, `/clear` y `/compact`

| Acción | Qué hace | Cuándo se usa |
|---|---|---|
| **Abrir chat nuevo** | Conversación desde cero, mismo repo. El agente lee los archivos. | Para construir o verificar una slice. Es el default del workflow. |
| **`/clear`** | Vacía la conversación actual y deja la ventana limpia. Equivale a chat nuevo reutilizando la ventana. | Al terminar una fase que ya guardó sus archivos (fin de planificación, fin de build, fin de verificación). |
| **`/compact`** | Resume la conversación actual y sigue en el mismo hilo. | Solo si una conversación de planificación se acerca a ~150k tokens antes de terminar spec/arquitectura/tickets, y en un límite de fase. **Nunca** para pasar de planificación a construcción. |

**Regla:** las conversaciones no son memoria. La memoria son los archivos del repo: `GLOSSARY.md`, ADRs, `spec.md`, `architecture.md`, tickets, `CONSTRAINTS.md`, threat model/data flows y evidencia.

### 3.5 Comandos y cuándo se usan

| Comando | Qué hace | Cuándo se usa en este sprint |
|---|---|---|
| `/grill-with-docs` | Entrevista para cerrar decisiones; escribe `GLOSSARY.md` y ADRs. | Histórico 22-dic (ya hecho). Solo si más adelante aparece una decisión de producto realmente abierta; la arquitectura/cobertura 24-dic ya está cerrada. |
| `/to-spec` | Escribe la spec de la slice a partir de lo hablado y los docs. No entrevista. | Chat de planificación de cada slice (incluida la reapertura de Slice 1 y Fundaciones). |
| `/architect` | Dibuja dos formas, elige una y guarda tipos/firmas/módulos/seams. | Obligatorio en reapertura de Slice 1, Slice 2, 3, 4, 5b y 6; Fundaciones/guardrails, 5a y 7 solo si hay forma nueva. Siempre guardar `.scratch/<slug>/architecture.md`. |
| `/to-tickets` | Parte la spec/arquitectura en tickets verticales con `Blocked by`. | Chat de planificación de cada slice, después de `/architect`. |
| `/implement-spec` | Construye todos los tickets de una spec: rama de integración, subagentes en worktrees, TDD, `/code-review`. | Driver de Fundaciones/guardrails, reapertura Slice 1, Slices 2, 5a, 5b, 6, 7 y hardening. |
| `/poteto-mode` | Playbook Feature: traza, arquitecta, delega a subagentes, verifica y commitea. | Driver de Slices 3 y 4, **un ticket por chat**. |
| `/interrogate` | Revisión adversarial del diff; solo sobreviven hallazgos probados con corrida real o test. | Antes de mergear/activar diff de Slice 3, Slice 4, Slice 5b y en hardening si hubo cambios de riesgo. Complementa `/code-review`. |
| `/wizard` | Script interactivo para pasos humanos: cuentas, claves, `.env`, secrets. | Histórico 22-dic (cuentas base) y antes de Slice 5b (Polar). |
| `/create-verification-skill` | Crea `.claude/skills/verify/` y su mapa de features inicial. | Histórico: se corrió tras Slice 1 original. No hacer de cero si ya existe; usar `/maintain-verification-skill`. |
| `/maintain-verification-skill` | Actualiza la verify skill y su mapa cuando la app cambia. | Reapertura de Slice 1 y al cerrar cada slice desde la 2; hardening. |
| `/create-formal-verification-skill` | Crea el proyecto local de verificación formal (modelo, harness, propiedades). | Slice 3 (garantías de escritura); luego se extiende con `/maintain-formal-verification-skill` en Slices 4 y 5b. |
| `/maintain-formal-verification-skill` | Mantiene la verificación formal alineada cuando cambia el código cubierto. | Cada cambio en escritura/Fix PR, verificación de fixes o cobro/trial cubiertos. |
| `/correct` | Encuentra errores repetidos de agentes y los vuelve imposibles: arquitectura, tipos, lint, test o doc. | Cuando un error/corrección se repite; promueve según jerarquía de §7.5. |
| `/no-prose` | Audita prosa para agentes, convierte reglas en código/tipos/lint/tests y poda lo que no rinde. | Cuando se acumulen instrucciones o `CONSTRAINTS.md` sin control; no es feature nueva. |
| `/improve-codebase-architecture` | Mejora la arquitectura del codebase. | Opcional, cuando una slice deja deuda estructural; no cambia alcance. |
| `verify` | Ejecuta el recorrido real y captura evidencia. | En el gate de cada slice. |
| `/code-review` | Revisión Standards + Spec. | Lo corre solo `/implement-spec`; no hace falta invocarlo aparte salvo pedido extra. |
| `/tdd` | Ciclo rojo-verde-refactor. | Lo corren los implementadores dentro de `/implement-spec` o `/poteto-mode`. |
| `/retro` | Revisa el sprint y propone mejoras de entorno. | Al cerrar el sprint/lanzamiento o en el re-baseline. |
| `/diagnosing-bugs` | Bucle de diagnóstico para bugs que resisten. | Si un bug no se resuelve con el flujo normal. |
| `/wait-what` | Re-explica algo que no se entendió. | En cualquier momento. |

---

## 4. Reglas no negociables

1. **Una slice o fase por vez en el núcleo.** Orden vigente (§2.3): reapertura de Slice 1 extendida → Fundaciones/guardrails (fase acotada antes de Slice 2) → Slice 2 → 3 → 4 → 5a → 5b → 6 → 7 → hardening. No se abre la siguiente sin gate verde en staging. Fundaciones/guardrails consume colchón y se registra; no se recorta en silencio.
2. **Un driver por slice.** Normal = `/implement-spec` (Fundaciones, reapertura Slice 1, Slices 2, 5a, 5b, 6, 7 y hardening). Sensible (3 y 4) = `/poteto-mode` por ticket. No los dos en la misma slice.
3. **Chat de planificación y chat de construcción son chats distintos.** La planificación deja archivos; la construcción los lee. Entre uno y otro se cierra el chat o se hace `/clear`. No se usa `/compact` para ese corte.
4. **`/architect` se guarda en archivo.** Si no se pide explícitamente, el sketch queda solo en la conversación. Siempre pedir `.scratch/<slice>/architecture.md`.
5. **Orden de planificación:** `/to-spec` → `/architect` → `/to-tickets`. Los tickets se arman después de la arquitectura.
6. **`/implement-spec` no adivina.** Hay que pasarle las rutas de spec, arquitectura y tickets, y dejar el puntero a `architecture.md` dentro de la spec y los tickets.
7. **Nada se declara terminado sin evidencia real en staging.** “Los tests pasan” no reemplaza a `verify` ni a lo que ve el usuario. La evidencia original de Slice 1 no reemplaza la nueva evidencia de su reapertura.
8. **Producción con flags apagadas y activación por evidencia.** `fix_pr`, `fix_pr_llm`, `billing` y `scanner` —y las flags por clase/lenguaje/skill/agente— nacen apagadas por defecto en producción; en staging se activan tras evals/gate y en producción primero en repo(s) de prueba/allowlist canary. Los kill switches y topes de gasto se prueban con proveedor falso.
9. **Secretos fuera de git y fuera del chat.** `.env*` en `.gitignore`; los valores se pegan solo en el wizard/archivos, nunca en un prompt. No leas ni muestres valores de `.env.local`.
10. **No se recorta la V1 en silencio.** Las fechas originales son referencia histórica, no gates. El alcance/arquitectura ampliados requieren **re-baseline explícito** usando el colchón; la evidencia decide los gates. No se desactiva seguridad ni se llama “V1 completa” a algo parcial.
11. **No se ejecuta código del repositorio analizado** en el revisor ni en el Fix PR V1. La verificación es estática en copia efímera aislada; sin pruebas/build/scripts del repo. **Sin live DB probing/DAST:** no conexión viva a Supabase/Postgres, no `anon key probe`, no dashboard/RLS en vivo; si se evalúa, ADR y decisión aparte.
12. **Nunca auto-merge y nunca escritura sin clic.** Ningún PR de fix se fusiona sin un humano. Solo el **GitHub Writer** escribe, y solo tras verificación estática superada + confirmación humana por lote mediante POST autenticado (CSRF/token de un solo uso, permiso write, revalidar SHA original), sobre `refs/heads/kobudo/fix/...`, rama `kobudo/fix/<pr>-<batch>` y PR draft contra la rama head del PR original, mismo repo. Prohibido merge, approve, force-push, push a `main` o a la rama del autor, y refs fuera de la allowlist. Fallo de verificación/permiso/protección/API no crea PR a medias. Los tokens de instalación son de vida corta, se emiten on-demand solo para el GitHub Writer/token broker interno, viven en memoria durante el job y nunca se persisten/loguean ni son accesibles al agente, Harness, Fix Engine, verificación u otros módulos; el threat model de Fundaciones cubre backend/clave de App comprometidos y Slice 3 lo prueba con tests negativos y verificación formal (ADR-0005). La pantalla previa y el Trust Center explican por qué `contents: write` y se mide la fricción de permisos sin PII.
13. **Un solo agente, sin multiagentes.** El Single Security Agent no escribe archivos, no hace push, no crea ramas/PRs, no tiene tokens GitHub ni secretos y no ejecuta shell/red/MCP/DB/tests/build/código del repo. El Harness impone restricciones como código determinístico (contexto, tool allowlist, argumentos validados, iteraciones, tokens, tiempo, costo, reintentos, stop, auditoría, permisos). El repo se lee bajo demanda con tools read-only; nunca se manda el repo completo al LLM; índice efímero por job permitido, sin índice persistente ni escaneo completo inicial/periódico ni dataflow en V1. Todo contenido del repo/PR es dato no confiable; no se cargan `AGENTS.md`, `.claude/skills` ni `SKILL.md` del cliente.
14. **Solo `confirmed` se publica.** `likely` y `unverified` quedan como métricas internas; `false_positive` requiere evidencia (parametrización real, sanitizador adecuado comprobado, código muerto/fixture, ruta inalcanzable demostrada). Nunca se marca falso positivo solo porque el agente no pudo demostrar explotabilidad.
15. **El Fix PR aplicado es la única remediación.** Se eliminan de la app `Copiar fix`, `Ver fix` y `Apply suggestion` como caminos de fix (también en la tarjeta): no hay fallback de copiar ni aplicar sugerencia. Si no hay autofix seguro/verificable o falla la verificación, se muestra explicación/motivo y acción humana; no se abre un PR dudoso ni se promete “Fix verificado”. **“Fix verificado” = verificación estática superada, no garantía funcional.** La UI/Check/PR/confirmación muestran siempre `Verificación estática (no ejecuta tests ni build)`; nunca verificación funcional en V1 (sandbox solo expansión 2). V1 no hace auto-fix opt-in sin clic; forks quedan fuera del Fix PR V1 (se muestra la limitación).
16. **Jerarquía de controles determinísticos:** tipos/dominio → análisis estático → tests → métodos formales → runtime/assertions → CI/evals → juicio del agente (último recurso). Error o corrección repetida se convierte en tipo/lint/test/CI/runtime assertion; si no, en una regla corta en `CONSTRAINTS.md` evaluada. Detalle en §7.5.
17. **La verificación formal se mantiene.** Crear la skill local con `/create-formal-verification-skill` en Slice 3 y extenderla en Slices 4 y 5b; correr `/maintain-formal-verification-skill` cada vez que cambie código cubierto.
18. **Las evals son gate de activación.** No se activa una clase/lenguaje/skill/modelo/prompt ni un cambio a `fix_pr_llm` sin evals pasadas. Corpus de producto: sintético + OSS con licencia compatible, versionado y etiquetado/adjudicado por lenguaje × clase, con positivos y negativos, hold-out y regresión, creciendo de 20–30 a 50–100 casos antes de hardening, sin datos de clientes, con mínimo explícito de positivos/negativos por clase antes de activar. Definiciones y gates de ADR-0015: `< 2%` es guardrail de `tasa_fp_publicada`; `tasa_fp_pipeline = FP / (TP + FP)` con verdad humana independiente; `recall = TP / (TP + FN)` por lenguaje × clase y capacidad; `likely`/`unverified` no cuentan como TP y se reportan aparte; gate doble por clase (techo de FP del pipeline + piso de recall + volumen mínimo), reporte de conteos/intervalos y anti-gaming por volumen/recall; umbrales concretos fijados en la spec de evals antes de activar. Cambios en prompts/reglas/`AGENTS`/`CONSTRAINTS`/verify/review de agentes dev: guardar 3–5 casos y revertir si empeora.
19. **Ownership ask-matt vs pstack.** ask-matt decide flujo/artefactos; pstack aporta rigor/verificación; este workflow y el PRD mandan en alcance. `/code-review` (Standards+Spec) y `/interrogate` (adversarial) son complementarios.
20. **Runtime y observabilidad segura.** Validación fail-closed en boundaries, `assertNever`, invariantes de dominio baratas; logs/métricas/IDs de correlación con allowlist, sin payloads/código/diff/prompts/comentarios/PII; replay/simulación determinística solo con datos sintéticos (nunca grabar prompts/diffs reales, ADR-0007). Sin nuevo SaaS/subprocesador sin ADR + Trust Center; PostHog Cloud EU anónimo server-side según ADR-0012.
21. **Si no entendés una pregunta técnica**, respondé: “Explicame en una frase qué cambia para el usuario, cuál es la opción recomendada y qué se pierde con la otra”. Elegí la recomendada salvo que contradiga el PRD o un ADR. Registrá las decisiones durables en `docs/adr/` y las de slice en `spec.md` o `architecture.md`.

---

## 5. Archivos y dónde queda guardado todo

| Artefacto | Ruta exacta | Quién lo crea | Cuándo |
|---|---|---|---|
| Glosario del dominio | `GLOSSARY.md` | `/grill-with-docs` | 22-dic-2026 (histórico); se actualiza si cambia una decisión de dominio |
| Decisiones durables (ADRs) | `docs/adr/NNNN-slug.md` | `/grill-with-docs` o pedido explícito a `/architect` | 22-dic y 24-dic-2026; cuando surja una decisión durable |
| Reglas cortas evaluables para agentes | `CONSTRAINTS.md` (raíz) | Fundaciones/guardrails o `/correct` con aprobación | Fundaciones/guardrails y cada vez que se promueve una corrección repetida |
| Tablero del sprint | `.scratch/SPRINT.md` | Vos, en el Paso 0 (plantilla en 6.2) | 22-dic (histórico); se actualiza cada día y en el re-baseline |
| Spec de una slice | `.scratch/<slug>/spec.md` | `/to-spec` | Chat de planificación de cada slice (incluye reapertura de Slice 1) |
| Sketch de arquitectura | `.scratch/<slug>/architecture.md` | `/architect`, pedido explícitamente | Después de `/to-spec`, antes de `/to-tickets` |
| Tickets | `.scratch/<slug>/issues/NN-slug.md` | `/to-tickets` | Chat de planificación, después de arquitectura |
| Threat model/STRIDE + data flows | `.scratch/fundaciones-guardrails/` (archivos de la fase) | `/to-spec` / `/architect` de Fundaciones | Fundaciones/guardrails, antes de Slice 2 |
| Skill de verificación | `.claude/skills/verify/SKILL.md` | `/create-verification-skill` (histórico tras Slice 1 original) | Ya existe; se actualiza con `/maintain-verification-skill` |
| Mapa de features de verify | `.claude/skills/verify/features/README.md` + archivos por feature | `/maintain-verification-skill` | Reapertura de Slice 1 y cada slice/hardening |
| Verificación formal (modelo/harness/propiedades) | Ruta que fije `/create-formal-verification-skill` (registrarla en spec/architecture) | `/create-formal-verification-skill` y `/maintain-formal-verification-skill` | Slice 3; extender en Slices 4 y 5b; mantener al cambiar código cubierto |
| Evals (corpus sintético + OSS, runner, evidencia) | Ruta que fije la spec de Fundaciones/Slice 2/Slice 4 | Agentes con `/implement-spec`/`/to-spec` | Esqueleto en Fundaciones; crece 20–30 → 50–100 antes de hardening; sin datos de clientes |
| Evidencia de verificación | `verification/evidence/<slug>/` (pedirla en el prompt de creación) | La skill `verify` | Cada gate; Slice 1 original ya tiene `verification/evidence/slice-1-esqueleto/` (run `20261224021914-a254`) y la reapertura agrega una corrida nueva |
| Credenciales locales | `.env.local` (ignorado por git) | `/wizard` | 22-dic (histórico) y antes de Slice 5b |
| Secretos de CI/GitHub | GitHub Actions secrets | `/wizard` | 22-dic (histórico) y antes de Slice 5b |
| Código | Repo + rama de integración + `main` | `/implement-spec` o `/poteto-mode` | Cada build |

### Slugs de este sprint

| Slice / fase | Slug | Carpeta |
|---|---|---|
| 1 (original y reabierta) | `slice-1-esqueleto` | `.scratch/slice-1-esqueleto/` (actualizar spec/architecture/issues existentes, no crear desde cero) |
| Fundaciones/guardrails | `fundaciones-guardrails` | `.scratch/fundaciones-guardrails/` |
| 2 | `slice-2-inteligencia` | `.scratch/slice-2-inteligencia/` |
| 3 | `slice-3-fix-pr-base` | `.scratch/slice-3-fix-pr-base/` |
| 4 | `slice-4-fix-pr-ia` | `.scratch/slice-4-fix-pr-ia/` |
| 5a | `slice-5a-onboarding-confianza` | `.scratch/slice-5a-onboarding-confianza/` |
| 5b | `slice-5b-cobro` | `.scratch/slice-5b-cobro/` |
| 6 | `slice-6-escaner` | `.scratch/slice-6-escaner/` |
| 7 | `slice-7-lanzamiento` | `.scratch/slice-7-lanzamiento/` |
| Hardening | `hardening` | `.scratch/hardening/` |

### Qué significa cada archivo, en una frase

- **`spec.md`** responde **qué** se construye en esta slice, para quién, con qué decisiones y qué queda fuera.
- **`architecture.md`** responde **cómo** se organizan las piezas de esta slice: tipos, firmas, módulos, seams de prueba, alternativa descartada y rationale. No es código de implementación.
- **Cada ticket** responde **qué tarea concreta** hace un subagente y de qué otros tickets depende (`Blocked by`). Vive en su propio archivo.
- **Cada ADR** responde **por qué** el proyecto tomó una decisión durable. No se borra: si cambia, se crea otra ADR que reemplaza a la anterior.
- **`CONSTRAINTS.md`** guarda reglas cortas evaluables para agentes que no se pudieron volver tipo/lint/test/CI/runtime assertion según la jerarquía de §7.5.
- **La verify skill** responde **cómo se prueba de verdad** la app como usuario y dónde queda la evidencia.
- **La verificación formal** responde **qué propiedades críticas** se prueban con modelo/harness y cómo se mantienen cuando cambia el código cubierto.

---

## 6. Estado vigente (24-dic-2026) y preparación histórica

### 6.1 Estado vigente al 24-dic-2026

- **Slice 1 original:** mergeada a `main` (`a50e86b`), desplegada y verificada en staging. Evidencia existente: `verification/evidence/slice-1-esqueleto/`, run **`20261224021914-a254`** (PASS). Se conserva como evidencia histórica y no se pisa con corridas nuevas.
- **Slice 1 está reabierta por extensión** (decisión 24-dic-2026). No se avanza a Slice 2 hasta cerrar la reapertura con nueva evidencia y completar Fundaciones/guardrails (§8.2). Para la reapertura:
  1. Actualizar `spec.md`, `architecture.md` e `issues/` de `.scratch/slice-1-esqueleto/` (no crear de cero).
  2. Agregar al motor determinista `packages/rules` (puro e isomorfo) las reglas de **Python**, **PHP** y **SQL/PostgreSQL/Supabase estático** (RLS ausente, políticas permisivas, grants excesivos, `SECURITY DEFINER` sin `search_path` endurecido, migraciones que desactivan RLS o borran políticas, credenciales/`service_role` en cliente o `NEXT_PUBLIC_*`/`VITE_*`, etc.). Sin LLM ni agente en Slice 1; `packages/rules` sigue alimentando `/scan` y `/scan/local`.
  3. Agregar fixtures/PRs sembrados para Python/PHP/SQL y tests **property/fuzz**.
  4. Actualizar la verify skill y su mapa de features con `/maintain-verification-skill`.
  5. Correr `verify` contra staging y dejar **nueva evidencia** de la reapertura (además de la histórica).
- **Fundaciones/guardrails** es una fase acotada **antes de Slice 2** (§8.2): CI obligatorio con instalación congelada, lint, typecheck, tests, build, `pnpm smoke`, secret scan, import boundaries, dead code y branch protection; `CONSTRAINTS.md`; threat model/STRIDE + data flows; matriz permisos/tenant; idempotencia/retry/rate-limit; clasificación de datos; presupuestos costo/perf; backup/restore; observabilidad segura; flags/kill switches; esqueleto de evals. Consume colchón y se registra; no se recorta en silencio.
- **Re-baseline explícito:** las fechas originales (22-dic/15-ene/9-feb y gates 8-ene/30/5-feb) son referencia histórica, no gates. El alcance/arquitectura ampliados usan el colchón y necesitan re-baseline registrado; la evidencia decide los gates. No se recorta V1 en silencio.
- **Cuentas:** las de staging de 22-dic ya existen; no repitas el wizard base salvo que falte alguna. El próximo `/wizard` es el de Polar test/sandbox antes de Slice 5b.

### 6.2 Registro histórico: preparación inicial (22-dic-2026)

Lo que sigue es el registro de la preparación original. Los prompts históricos se conservan cuando siguen siendo útiles; los prompts vigentes de la reapertura de Slice 1 y de Fundaciones están en §8.1 y §8.2. No reinicies el repo ni rehagas pasos ya cumplidos.

### Antes del Paso 0 — si construís en WSL

Copiá **toda** la carpeta (docs, `.agents/skills/`, `AGENTS.md`, `docs/`, este workflow), no solo este archivo:

```bash
cp -r /mnt/c/Users/samue/Desktop/ask-matt ~/kobudo
cd ~/kobudo
```

Trabajá desde `~/kobudo` (filesystem Linux, no `/mnt/c`) y corré ahí el Paso 0 y todos los chats. En ese entorno comprobá que OpenCode vea las skills: las de ask-matt viajan en `.agents/skills/` dentro de la carpeta; las de pstack (`/poteto-mode`, `/interrogate`, `/architect`, `/create-verification-skill`, etc.) tienen que estar instaladas en el OpenCode de WSL (no se comparten solas con Windows). Tené también `git` con identidad configurada, `gh` autenticado (el wizard escribe secrets) y Node/pnpm cuando el stack lo pida.

### Paso 0 — Repo, `.gitignore` y tablero (histórico 22-dic-2026; plantilla actualizada al 24-dic)

En WSL (o Git Bash):

```bash
cd ~/kobudo   # ajustá si elegiste otra carpeta
git init
git status
```

Si git pide identidad:

```bash
git config user.name "Tu Nombre"
git config user.email "tu@email.com"
```

Creá en la raíz un archivo `.gitignore` con exactamente estas líneas:

```gitignore
.env
.env.local
.env.*.local
node_modules/
.next/
dist/
```

`.scratch/SPRINT.md` ya existe: actualizalo con esta plantilla v2.0 (no lo pises a ciegas; conservá el historial de Slice 1 original y la evidencia `20261224021914-a254`):

```markdown
# Sprint Kobudo V1 — estado (v2.0, 24-dic-2026)

## Re-baseline
- [ ] Re-baseline explícito aprobado (fechas nuevas de gates registradas)
- Fechas originales = referencia histórica, no gates.

## Gates
- [ ] Gate intermedio (nombre histórico “8-ene”; fecha a fijar en re-baseline)
- [ ] Gate V1 feature-complete (nombre histórico “15-ene”; fecha a fijar en re-baseline)
- [ ] Gate 30 (nombre histórico, original 3-feb-2027; fecha a fijar en re-baseline)
- [ ] Go/no-go y lanzamiento (fechas a fijar en re-baseline)
- [ ] Gate pre-producción separado (§11.5)

## Slices

| Slice / fase | Planificación | Construcción | Verify staging | Gate | Notas |
|---|---|---|---|---|---|
| 1. Esqueleto (reabierta 24-dic) | [ ] extensión | [ ] extensión | [ ] nueva | [ ] | Original PASS `20261224021914-a254`; reabierta por Python/PHP + SQL/PostgreSQL/Supabase |
| Fundaciones/guardrails | [ ] | [ ] | [ ] | [ ] | Antes de Slice 2; consume colchón y se registra |
| 2. Inteligencia híbrida | [ ] | [ ] | [ ] | [ ] | |
| 3. Fix PR base aplicado | [ ] | [ ] | [ ] | [ ] | Sin Copy/View/Apply suggestion |
| 4. Fix PR híbrido con IA | [ ] | [ ] | [ ] | [ ] | Independent Verification Engine estático |
| 5a. Onboarding/confianza | [ ] | [ ] | [ ] | [ ] | Trust Center básico actualizado |
| 5b. Cobro | [ ] | [ ] | [ ] | [ ] | Cupos con agente + re-baseline de costo |
| 6. Escáner | [ ] | [ ] | [ ] | [ ] | Determinista sin Copy fix; CTA |
| 7. Lanzamiento V1 | [ ] | [ ] | [ ] | [ ] | Matrices + métricas + checklist pre-prod |
| Hardening | [ ] | [ ] | [ ] | [ ] | Corpus 50–100 antes de hardening |

## Bloqueos de hoy
-
```

El commit inicial `chore: initialize Kobudo Security sprint workspace` ya se hizo históricamente el 22-dic; si estás en un repo nuevo, commiteá. No corras `/setup-pstack` si ya está configurado (en Windows lo está; en WSL verificá que pstack esté instalado en ese entorno). El tracker es local: `.scratch/<slug>/spec.md` y `.scratch/<slug>/issues/NN-slug.md`.

**Listo cuando:** `git status` funciona, `.gitignore` existe, `.scratch/SPRINT.md` refleja la lista de slices/fases v2.0 y el estado vigente.

### Paso 1 — Chat A: planificación de Slice 1 original (histórico 22-dic-2026)

El 22-dic se abrió un chat para `/grill-with-docs` → `/to-spec` → `/architect` → `/to-tickets` de la Slice 1 original. Quedaron `GLOSSARY.md`, ADRs en `docs/adr/`, `.scratch/slice-1-esqueleto/spec.md`, `architecture.md` e `issues/`.

**Estado 24-dic-2026:** Slice 1 ya se construyó y verificó en staging (`20261224021914-a254`), pero se **reabrió**. Los archivos de `.scratch/slice-1-esqueleto/` se actualizan con la extensión Python/PHP + SQL/PostgreSQL/Supabase y la arquitectura vigente. Los prompts actualizados de `/to-spec`, `/architect` y `/to-tickets` para esa reapertura están en **§8.1**; no uses la versión histórica que hablaba de un solo lenguaje ni de 2–3 reglas TS/JS.

**Listo cuando:** además de los archivos originales, exista la spec/arquitectura/issues actualizados de la reapertura y puedas nombrar los cuatro verticales V1 y la arquitectura 4 híbrida (§3.3).

### Paso 2 — Chat B: wizard de cuentas base (histórico 22-dic-2026; plantilla actualizada)

Abrí un chat nuevo. El wizard es un script bash: en WSL corre nativo; si estás en Windows, usá Git Bash o WSL. Si las cuentas base ya existen (es el caso al 24-dic), no lo rehagas; usá este prompt actualizado solo para completar lo que falte. Copiá y enviá:

```text
/wizard Usá las decisiones de GLOSSARY.md y docs/adr/ para guiarme a dejar listas las cuentas de staging de la V1 (actualización 24-dic-2026). GitHub App única de staging con los permisos indicados en 06-fix-pr-v1.md; repo de prueba con PRs sembrados para los cuatro verticales V1 (JS/TS, Python, PHP y SQL/PostgreSQL/Supabase): uno con vulnerabilidad resoluble por plantilla, uno contextual, uno con patrón seguro/limpio por vertical; Railway (web + worker); Supabase (Postgres + Auth GitHub); API key de Anthropic con modelo de frontera pinned por env (snapshot exacto, sin alias flotante; no-entrenamiento/ZDR verificado) y tope de gasto; si falta, la excepción dev-only de staging LLM_PROVIDER=openrouter_dev con modelo free pinned y fixtures sintéticos únicamente (nunca datos reales; producción debe rechazarla); y dominio si ya lo tengo. Abrí cada URL, decime qué clic hacer y qué copiar, guardá los valores en .env.local y en los secrets de GitHub, y no muestres secretos en el chat. Dejame un resumen de qué quedó configurado y qué falta.
```

**Qué hace el wizard:** genera un script bash interactivo que abre cada URL, te indica qué clic y qué copiar, guarda los valores en `.env.local` y secrets, y confirma cada etapa. No leas ni muestres valores de `.env.local` en el chat.

**Reglas:**

- Nunca pegues secretos en el chat; solo en la terminal cuando el script los pida.
- Verificá que `.env.local` esté en `.gitignore` antes de guardar nada.
- Si el script falla, pedile al agente que lo corrija y lo vuelva a generar; no lo edites a ciegas.
- Si faltan PRs sembrados, abrí un chat corto y pedí: “Creá en el repo de prueba los PRs sembrados por vertical (JS/TS, Python, PHP, SQL/PostgreSQL/Supabase) descritos en la spec, con un README de qué demuestra cada uno”.

**Cuándo se vuelve a usar `/wizard`:** antes de la Slice 5b, para Polar en modo test/sandbox (productos/precios Indie, Pro, Team, Repo mensual y anual, webhook, portal de cliente y pago de prueba). No hace falta en cada slice.

**Listo cuando:** GitHub App de staging existe, repo de prueba con PRs sembrados de los cuatro verticales existe, Railway (web + worker)/Supabase/LLM key configurados, `.env.local` y secrets cargados.

### Paso 3 — Chat C: construir Slice 1 original (histórico 23–24 dic-2026)

El 23–24 dic se ejecutó `/implement-spec` con spec, arquitectura y tickets de `.scratch/slice-1-esqueleto/`; se mergeó a `main` (`a50e86b`) y Railway desplegó staging. **Ya está hecho.** No relances la Slice 1 desde cero con el alcance viejo. Para la reapertura usá el prompt de construcción actualizado de **§8.1** y el ciclo estándar de §7.

### Paso 4 — Chat D: verify skill y gate de Slice 1 original (histórico 23–24 dic-2026)

El 24-dic se creó la verify skill del proyecto (`.claude/skills/verify/SKILL.md`, mapa en `.claude/skills/verify/features/`) y se corrió `verify` E2E contra staging. Resultado: **PASS**, run **`20261224021914-a254`**, evidencia en `verification/evidence/slice-1-esqueleto/`. Ese gate original queda como evidencia histórica; **no cierra la Slice 1 reabierta**. El gate vigente de la Slice 1 extendida está en §8.1.

Para actualizar el robot probador y capturar la nueva evidencia usá `/maintain-verification-skill` (prompt en §8.1); no vuelvas a crear la skill de cero.

---

## 7. El ciclo estándar de una slice

Para Fundaciones/guardrails, la reapertura de Slice 1, cada slice desde la 2 hasta la 7 y hardening, el ciclo es siempre el mismo:

### 7.1 Chat de planificación (chat nuevo, 30–60 min)

1. Prompt con fuentes, objetivo, alcance y fuera de alcance de la slice.
2. `/to-spec` → confirmar seams → queda `.scratch/<slug>/spec.md`.
3. Si la slice tiene arquitectura obligatoria (o el agente detecta forma nueva): `/architect` → guardar `.scratch/<slug>/architecture.md`.
4. `/to-tickets` → revisar y aprobar → quedan `.scratch/<slug>/issues/NN-*.md`.
5. Commit de los archivos.
6. Cerrar el chat o `/clear`.

### 7.2 Chat de construcción (chat nuevo)

**Slice normal (driver `/implement-spec`):** aplica a Fundaciones/guardrails, reapertura de Slice 1, Slices 2, 5a, 5b, 6, 7 y hardening.

```text
/implement-spec Implementá la Slice N (o fase) completa usando:
- spec: .scratch/<slug>/spec.md
- arquitectura: .scratch/<slug>/architecture.md (si existe; contrato de diseño; si algo debe desviarse, reportalo antes de cambiarla)
- tickets: .scratch/<slug>/issues/

Leé GLOSSARY.md, CONSTRAINTS.md y docs/adr/. No agregues alcance fuera de la spec. Al terminar, mostrame tickets cerrados, resultado de /code-review, tests/evals/verificación formal que corrieron según aplique y cómo se despliega a staging.
```

Después: merge a `main` si la revisión está limpia → staging se despliega.

**Slice sensible (Slices 3 y 4; driver `/poteto-mode` por ticket):**

- Etiquetá el inicio de la slice antes del primer ticket: `git tag slice-3-start` o `git tag slice-4-start`.
- Para cada ticket, en orden de dependencias (`Blocked by` resuelto), abrí un chat nuevo:

```text
/poteto-mode Implementá solo el ticket .scratch/<slug>/issues/NN-slug.md. Contexto: spec .scratch/<slug>/spec.md, arquitectura .scratch/<slug>/architecture.md, GLOSSARY.md, CONSTRAINTS.md y docs/adr/. Check de done: los criterios del ticket y su verificación (incluidas evals/formal si el ticket lo pide). No toques otros tickets. Si necesitás desviarte de la arquitectura, reportalo antes de cambiarla. Mostrame qué construiste, qué elegiste y por qué, y la evidencia de verificación.
```

- Al terminar cada ticket: si la verificación y la revisión están verdes, mergeá su PR/rama a `main` y hacé `/clear`. Siguiente ticket en chat nuevo.
- Antes de activar flags o mergear el cierre de la slice, corré `/interrogate` con el rango `git diff slice-N-start..HEAD` (ver prompt exacto en cada slice) y verificá que la verificación formal esté actualizada si cambió código cubierto.

### 7.3 Verificación y gate (chat nuevo o el de construcción si está limpio)

1. Si es una slice con features nuevas o la reapertura de Slice 1: `/maintain-verification-skill` con el pedido de actualizar el mapa y los journeys.
2. Pedir que corra `verify` contra staging (no contra local si el gate es staging).
3. Revisar evidencia en `verification/evidence/<slug>/` (la evidencia nueva no reemplaza ni pisa la histórica).
4. Si verde: commit, actualizar `.scratch/SPRINT.md`, `/clear`. Si hubo evals/formal, dejar la evidencia sin datos de clientes.
5. Si rojo: no se avanza. Se arregla en la slice y se repite `verify`.

### 7.4 Regla de flags

- `fix_pr`: nace apagada; se activa en staging para Slice 3 tras evals y formal verification; en prod solo tras gate y primero en repo(s) de prueba/allowlist canary.
- `fix_pr_llm`: nace apagada; se activa en staging para Slice 4 tras evals/formal; en prod solo tras gate, primero en repo(s) de prueba/allowlist canary.
- `billing`: nace apagada; en staging usa Polar test/sandbox; en prod solo tras gate y checklist pre-producción (§11.5).
- `scanner`: nace apagada; en staging se activa para Slice 6 tras evals de reglas; en prod tras gate.
- Además de las cuatro flags globales existen flags por clase/lenguaje/skill/agente; apagadas por defecto en producción, staging se activa tras evals, producción primero en repo(s) de prueba/allowlist canary.
- Cualquier kill switch y tope de gasto definido en las specs (Fix PR, IA, agente) debe quedar implementado y **probado con proveedor falso**; nunca se activa una flag sin gate y evaluación.

### 7.5 Jerarquía de controles determinísticos y regla de promoción

Orden de preferencia (de mayor a menor):

1. **Tipos y modelo de dominio** (estados ilegales no representables, tipos marcados, validación en boundaries).
2. **Análisis estático** (lint, typecheck, import boundaries, dead code, secret scan).
3. **Tests** (unitarios en seams, property/fuzz, integración/E2E, golden, contract tests, diferenciales).
4. **Métodos formales** (verificación formal de garantías críticas).
5. **Runtime/assertions** (validación fail-closed en boundaries, `assertNever`, invariantes de dominio baratas).
6. **CI/evals** (checks obligatorios, evals de producto y de agentes dev, branch protection).
7. **Juicio del agente** (último recurso, nunca única autoridad).

**Regla de promoción:** todo error o corrección repetida se convierte en tipo, lint, test, gate de CI o runtime assertion; si no se puede, queda como regla corta en `CONSTRAINTS.md` y se evalúa (revisión/check). Usá `/correct` para encontrar patrones repetidos y `/no-prose` para no acumular prosa sin control.

### 7.6 Estrategia de tests V1

Los tests son del código de Kobudo (no ejecutan el código del repo analizado):

- **Integración/E2E en seams** y **golden/approval** para comentarios, Check, diffs y reportes.
- **Property/fuzz** para parser de diff, patch applier/allowlist, parser de URL, payloads de webhook/env, salida LLM contra esquema estricto y parsers de JS/TS, Python, PHP y SQL.
- **Model-based con fake clock** para jobs, Fix PR, trial/planes/cupos, gracia/reactivación y webhooks.
- **Contract tests** de ports/adaptadores (GitHub, LLM, Polar, correo/PostHog).
- **Diferencial** `/scan/local` vs reglas del servidor: mismos entradas y reglas deterministas dan el mismo resultado.
- **Mutation testing dirigido** en módulos críticos (patch applier/allowlist, parser URL, auth/CSRF, idempotencia de webhooks/cobro) para comprobar que los tests muerden.
- **Tests negativos** de permisos, autorización, replay, verificación fallida y fuga de datos.

### 7.7 Evals de producto y de agentes dev

**Product evals:**

- Corpus de referencia **versionado y etiquetado/adjudicado** por lenguaje × clase (JS/TS, Python, PHP, SQL/PostgreSQL/Supabase), con casos **positivos** (vulnerables) y **negativos** (seguros/patrones que parecen vulnerables), hold-out no usado para ajustar reglas/prompts/skills y conjunto de regresión. Sintético + OSS con licencia compatible; arranca con **20–30 casos** y crece a **50–100 antes de hardening** por lenguaje × clase, con mínimo explícito de positivos y negativos fijado antes de activar cada clase. Sin datos de clientes; evidencia sin código/diff/prompts de clientes.
- **Definiciones de ADR-0015:** `< 2%` es guardrail de `tasa_fp_publicada` (`confirmed` publicados que tras revisión/feedback verificable resultan falsos / total de `confirmed` publicados); `tasa_fp_pipeline = FP / (TP + FP)` sobre el corpus etiquetado con verdad de referencia humana **independiente** de la salida del agente; `recall = TP / (TP + FN)` por lenguaje × clase y capacidad (detección, autofix, verificación estática). Los estados `likely` y `unverified` **no cuentan como TP**; se reportan aparte como no confirmados/posibles misses junto con los omitidos. Se reportan tasas y conteos brutos (`TP`, `FP`, `FN`, total, positivos/negativos) e intervalos de confianza o advertencia cuando la muestra es chica.
- Casos por lenguaje × clase más suite de **prompt injection**, fallos de esquema, evidencia, fixes verificados, regresiones y costo/latencia; `0 falsos "Fix verificado"`.
- **Gate doble por lenguaje × clase × capacidad antes de activar** una clase/lenguaje/skill/modelo/prompt y antes de cada cambio a `fix_pr_llm`: techo de `tasa_fp_pipeline` (o precisión) + piso de recall + volumen mínimo de positivos/negativos + revisión de `likely`/`unverified`. Los umbrales concretos se fijan en la spec de evals antes de activar; no alcanza un promedio global ni un porcentaje sin conteo. Sin gate no se activa; solo clases con evidencia pasada son comercializables; las demás apagadas/beta.
- **Anti-gaming:** si la precisión sube solo porque se publica menos o sube la tasa de `likely`/`unverified`, o si cae el recall, el gate no se cumple; el hold-out y la regresión se revisan antes de cada activación y se monitorean volumen publicado y no confirmados post-lanzamiento. La evidencia de evals no sustituye el feedback de `tasa_fp_publicada` ni lo usa como verdad de referencia.
- Prompt injection en apps del cliente es clase beta con gate duro de precisión: si no pasa eval se apaga y pasa a expansión 2; no se promete en Trust Center/marketing hasta activa. La defensa propia contra prompt injection (suite obligatoria) no es opcional.

**Evals de reglas/prompts de agentes dev:**

- Al cambiar prompts, `AGENTS.md`, `CONSTRAINTS.md`, verify o review: guardar **3–5 casos** representativos y correrlos; si empeora, revertir. No se confía solo en la impresión del agente.

### 7.8 Verificación formal y mantenimiento

- Slice 3: correr `/create-formal-verification-skill` con las propiedades de escritura: máximo 1 Fix PR abierto por PR original; escritura solo en `refs/heads/kobudo/fix/...`; nunca merge/approve/force-push/`main`/rama del autor; token de confirmación de un solo uso; fallo nunca crea rama/PR. Sumar la frontera de credenciales: solo el GitHub Writer/token broker obtiene el token de instalación de vida corta; ningún otro módulo escribe ni obtiene/lee tokens; el token no se persiste ni loguea; el threat model de backend/clave comprometidos queda cubierto.
- Slice 4: extender el modelo con: “Fix verificado” solo tras verificación real; fallo no crea rama/PR; retry ≤1; tope de gasto incluye fallos.
- Slice 5b: extender con: trial único/no reset; cupos/entitlements; gracia 7 días/reactivación hasta día 21; webhooks Polar idempotentes/reconciliación.
- Mantener con `/maintain-formal-verification-skill` cuando cambie código cubierto y correr la verificación formal en la verificación de la slice/CI. Registrar modelo, harness, propiedades y resultados en la ruta que fije la skill.

### 7.9 Runtime y observabilidad segura

- Validación **fail-closed** en boundaries (webhook, API, configuración, entrada de LLM), `assertNever` en switches de dominio, invariantes de dominio baratas en runtime.
- Logs/métricas/IDs de correlación con **allowlist** de campos: sin payloads, código, diff, prompts, comentarios del PR, secretos, tokens de instalación ni PII. `FINDING_HMAC_SECRET` no se loguea; los valores de `.env.local` no se leen ni muestran; los tokens de instalación viven solo en memoria durante el job del Writer (ADR-0005/0007).
- Flags off en producción; canary por allowlist; kill switches y spend caps probados con proveedor falso.
- Replay/simulación determinística **solo con datos sintéticos**; nunca grabar prompts/diffs reales (ADR-0007).
- Sin nuevo SaaS/subprocesador sin ADR + Trust Center; PostHog Cloud EU anónimo server-side según ADR-0012.

---

## 8. Las slices en detalle

**Las slices están definidas en este documento** (actualización 24-dic-2026). No se inventan desde cero en cada chat de planificación; lo que se crea en cada chat es su `spec.md`, su `architecture.md` (cuando corresponde) y sus tickets en `.scratch/<slug>/`.

**Ajustes del grill (22-dic-2026) que siguen vigentes:** Slice 2 suma login GitHub/sesión mínima y página de feedback con POST (reutilizada por Slice 3 y 5a); las reglas deterministas nacen en `packages/rules` puro e isomorfo en Slice 1; seam de eventos PostHog no-op desde Slice 1 y encendido en Slice 7; Check V1 básico sin JSON para agentes y sin botón de agente.

**Cambios 24-dic-2026 que mandan sobre lo anterior:** Slice 1 original **reabierta** por extensión; **Fundaciones/guardrails** como fase acotada antes de Slice 2; arquitectura 4 híbrida de un solo agente; cobertura JS/TS + Python + PHP + SQL/PostgreSQL/Supabase; solo `confirmed` se publica; Fix PR aplicado como única remediación y **sin Copy/View/Apply suggestion** (la tarjeta solo ofrece `Abrir PR de fix` / `Abrir PR con los N fixes`); Fix PR híbrido con verificador estático independiente; escáner determinista sin copy fix; cupos con agente y re-baseline con costo real; gate pre-producción separado; fechas originales = referencia histórica.

### 8.1 Slice 1 — Esqueleto extendido (reabierta)

- **Slug:** `slice-1-esqueleto` (actualizar `.scratch/slice-1-esqueleto/spec.md`, `architecture.md` e `issues/` existentes).
- **Estado:** el esqueleto original se mergeó a `main` (`a50e86b`) y verificó en staging con evidencia **`20261224021914-a254`** en `verification/evidence/slice-1-esqueleto/` (PASS). **Reabierta 24-dic-2026** por la extensión de cobertura; el gate original no cierra la reapertura.
- **Fechas:** las originales (planificación 22-dic; construcción/verificación 23–24 dic) son referencia histórica. La nueva ventana se fija en el re-baseline; la evidencia de la reapertura es obligatoria **antes de Slice 2**.
- **Objetivo de la extensión:**
  - Reglas deterministas **Python** y **PHP** para ejecución dinámica de código y ejecución de comandos cuando el patrón sea determinista (sin prometer paridad contextual; lo contextual va a Slice 2).
  - Reglas **SQL/PostgreSQL/Supabase estáticas ampliadas** (sin conexión a BD): tablas en esquema expuesto/public sin `ENABLE ROW LEVEL SECURITY`; políticas RLS permisivas (`USING (true)`, `WITH CHECK (true)` y equivalentes triviales) para roles expuestos `anon`/`authenticated`; privilegios excesivos a `PUBLIC`/`anon`/`authenticated` sobre tablas/vistas/funciones/secuencias; `SECURITY DEFINER` sin `search_path` endurecido; migraciones que desactivan RLS o eliminan políticas de protección; `service_role`, credenciales privilegiadas o connection strings en variables cliente (`NEXT_PUBLIC_*`, `VITE_*`) o código de navegador. El SQL dinámico PL/pgSQL con concatenación que requiere confirmación contextual queda para Slice 2; no fingir determinismo.
  - Todo en `packages/rules` **puro e isomorfo** para seguir alimentando `/scan` y `/scan/local`; sin LLM, sin agente, sin índice persistente, sin live DB probing/DAST.
  - Fixtures/PRs sembrados por vertical (JS/TS, Python, PHP, SQL/PostgreSQL/Supabase) y tests **property/fuzz** para parser de diff y reglas; mantener regresiones JS/TS.
  - Actualizar la verify skill y su mapa de features con `/maintain-verification-skill`; correr `verify` E2E contra staging y dejar **nueva evidencia** de la reapertura (sin pisar la histórica).
- **Fuera:** LLM/agente, Fix PR, cobro, onboarding, escáner, SQL dinámico PL/pgSQL contextual, conexión a BD viva, análisis dataflow.
- **Driver:** `/implement-spec`; arquitectura obligatoria (actualizar la existente).

**Chat de planificación (nuevo):**

```text
/to-spec Actualizá la spec de la Slice 1 — esqueleto extendido (reapertura 24-dic-2026) en .scratch/slice-1-esqueleto/spec.md, sin crear una slice nueva. Objetivo: conservar el esqueleto verificado (webhook, cola/worker, comentario único, Check básico sin JSON para agentes, re-chequeo en push, seam PostHog no-op, repo de prueba) y extender la cobertura determinista a Python, PHP y SQL/PostgreSQL/Supabase estático: ejecución dinámica y comandos deterministas en Python/PHP; RLS ausente, políticas permisivas (USING/WITH CHECK true), grants excesivos, SECURITY DEFINER sin search_path endurecido, migraciones que desactivan RLS o borran políticas, service_role/credenciales/connection strings en cliente o variables NEXT_PUBLIC_*/VITE_*. Sin conexión a BD, sin anon key probe, sin dashboard/RLS en vivo, sin SQL dinámico contextual (va a Slice 2). Todo en packages/rules puro e isomorfo (alimenta /scan y /scan/local), con fixtures/PRs sembrados por vertical y tests property/fuzz. Sumá a la spec la actualización de la verify skill/mapa y la nueva evidencia en staging (la evidencia histórica 20261224021914-a254 se conserva). Sin LLM, sin agente, sin Fix PR, sin cobro, sin onboarding, sin escáner. Fuera: dataflow, índice persistente. Usá GLOSSARY.md, CONSTRAINTS.md, docs/adr/ y WORKFLOW §8.1. Mostrame los seams actualizados y confirmalos antes de publicar.
```

```text
/architect Actualizá la arquitectura de la Slice 1 extendida en .scratch/slice-1-esqueleto/architecture.md: Finding con ID estable, ReviewRun, Rule como función pura e isomorfa sobre diff+contexto limitado, parsers/analyzers para JS/TS, Python, PHP y SQL/PostgreSQL/Supabase estático en packages/rules, formato de hallazgo (solo confirmed se publica), formatter del comentario único, Check, adaptador GitHub, persistencia y re-chequeo/regresiones. Mantené lo existente que funciona, agregá tipos/seams de la extensión y los fixtures/property/fuzz. Dame dos alternativas para la parte nueva, elegí y justificá. No implementes código.
```

```text
/to-tickets Actualizá los tickets de la Slice 1 en .scratch/slice-1-esqueleto/issues/ para la reapertura: reglas deterministas Python/PHP, reglas SQL/PostgreSQL/Supabase estático, fixtures/PRs sembrados, property/fuzz, actualización de verify/mapa y nueva evidencia staging. Cada ticket vertical, demostrable, de una sesión y con Blocked by, referenciando .scratch/slice-1-esqueleto/architecture.md. Mostrame la lista antes de publicar y no dupliques tickets ya cumplidos.
```

**Construcción (chat nuevo):** `/implement-spec` con `slice-1-esqueleto` usando la plantilla de 7.2. Mantené el alcance de la extensión; no rehagas el esqueleto ya verificado. Corré property/fuzz y las regresiones existentes.

**Verificación:**

```text
/maintain-verification-skill Actualizá la skill verify y su mapa de features para la Slice 1 extendida: reglas deterministas JS/TS, Python, PHP y SQL/PostgreSQL/Supabase estático; fixtures/PRs sembrados por vertical; property/fuzz; sin LLM/agente y sin conexión a BD. No debilites los journeys existentes. Después corré verify contra staging con PRs sembrados de Python/PHP/SQL y dejá la nueva evidencia en verification/evidence/slice-1-esqueleto/ sin pisar la histórica 20261224021914-a254; mostrame evidencia y fallos.
```

**Gate de Slice 1 extendida (tiene que estar todo):**

- [ ] `spec.md`, `architecture.md` e `issues/` de Slice 1 actualizados para la extensión (no creados de cero).
- [ ] Reglas deterministas JS/TS + Python/PHP + SQL/PostgreSQL/Supabase estático en `packages/rules` puro e isomorfo; sin LLM/agente; sin conexión a BD ni live DB probing/DAST.
- [ ] Fixtures/PRs sembrados por vertical y tests property/fuzz verdes; regresiones JS/TS siguen verdes.
- [ ] `verify` E2E verde en staging con **nueva evidencia** de la reapertura; la evidencia histórica `20261224021914-a254` se conserva.
- [ ] Verify skill/mapa actualizados; `/code-review` de la rama sin hallazgos graves abiertos; sin secretos commiteados.
- [ ] No se avanzó a Fundaciones/guardrails ni a Slice 2 sin esto verde.

### 8.2 Fundaciones/guardrails (fase acotada antes de Slice 2)

- **Slug:** `fundaciones-guardrails` (`.scratch/fundaciones-guardrails/`).
- **Fechas:** se fijan en el re-baseline; se ejecuta **antes de Slice 2** y consume colchón, registrándose en `.scratch/SPRINT.md` y en la spec. No se recorta en silencio.
- **Objetivo (todo obligatorio para el gate):**
  - **CI obligatorio y checks:** instalación congelada (lockfile), lint, typecheck, tests, build, `pnpm smoke`, secret scan, import boundaries, dead code y **branch protection** en `main`/rama de integración.
  - **`CONSTRAINTS.md`** en la raíz con reglas cortas evaluables para agentes (lo que no se pudo volver tipo/lint/test/CI/runtime assertion).
  - **Threat model / STRIDE + data flows** de la V1 (revisor, agente/Harness, Repository Context, Fix Engine, verificación estática, GitHub Writer/token broker, cobro, escáner) con activos, límites de confianza, amenazas y mitigaciones, incluido el **compromiso del backend o de la clave privada de la App**, abuso del token de instalación, separación de módulos, auditoría/alertas/kill switch de escritura y la frontera de credenciales de ADR-0005 (la separación de componentes no se asume barrera absoluta).
  - **Matriz permisos/tenant** (usuario, organización, repo, App, roles write/triage, acciones del dashboard, Fix PR, cobro, `tenant_id` y aislamiento; emisión/acceso al token de instalación solo por GitHub Writer/token broker).
  - **Política de idempotencia/retry/rate-limit** (webhooks GitHub/Polar, jobs, herramientas del agente, `/scan`).
  - **Clasificación de datos** (metadatos, secretos, código/diff no persistido, datos de pago, logs/observabilidad, tokens de instalación de vida corta solo en memoria, nunca persistidos/logueados) y retención/borrado.
  - **Presupuestos de costo y performance** (LLM con tope global/subtotes, agente/Harness, jobs, latencia de webhook/comentario; reglas de apagado/alerta).
  - **Backup/restore** documentado y **restore drill** reproducible (sin datos reales de clientes en pruebas).
  - **Observabilidad segura:** logs/métricas/IDs de correlación con allowlist, sin código/diff/prompts/comentarios/PII; sin raw logs.
  - **Flags/kill switches:** `fix_pr`, `fix_pr_llm`, `billing`, `scanner`, flags por clase/lenguaje/skill/agente, kill switches y spend caps; apagadas por defecto en prod, probadas con proveedor falso.
  - **Esqueleto de evals:** runner + corpus sintético inicial (sin datos de clientes), base para crecer 20–30 → 50–100 antes de hardening por lenguaje × clase; estructura de casos positivos/negativos etiquetados/adjudicados, hold-out/regresión y suite de prompt injection; métricas y gates según ADR-0015 (`tasa_fp_publicada`, `tasa_fp_pipeline`, recall, `likely`/`unverified` fuera de TP, conteos e intervalos, anti-gaming).
- **Fuera:** features de producto (no es Slice 2 ni Fix PR), métricas públicas, pentest, SaaS/subprocesadores nuevos.
- **Driver:** `/implement-spec`; arquitectura obligatoria si aparece forma nueva (guardar `architecture.md` y registrar decisiones de límites/flags/permisos).
- **Fuentes:** `WORKFLOW-KOBUDO-V1.md` §7.5–§7.9, ADRs vigentes, `CONSTRAINTS.md`, `GLOSSARY.md`.

**Chat de planificación (nuevo):**

```text
/to-spec Spec de la fase Fundaciones/guardrails (antes de Slice 2) en .scratch/fundaciones-guardrails/spec.md. Objetivo: CI obligatorio con instalación congelada, lint, typecheck, tests, build, pnpm smoke, secret scan, import boundaries, dead code y branch protection; CONSTRAINTS.md; threat model/STRIDE + data flows del revisor, agente/Harness, Repository Context, Fix Engine, verificación estática, GitHub Writer/token broker, cobro y escáner, incluido compromiso de backend/clave de App, abuso de token de instalación y frontera de credenciales de ADR-0005; matriz permisos/tenant con acceso al token solo por Writer/token broker; política idempotencia/retry/rate-limit; clasificación de datos (tokens de instalación de vida corta solo en memoria, nunca persistidos/logueados); presupuestos costo/perf; backup/restore; observabilidad segura con allowlist sin código/diff/prompts/comentarios/PII/tokens; flags/kill switches (fix_pr, fix_pr_llm, billing, scanner, por clase/lenguaje/skill/agente, spend caps) apagadas por defecto en prod y probadas con proveedor falso; esqueleto de evals con corpus sintético inicial sin datos de clientes, casos positivos/negativos etiquetados/adjudicados, hold-out y métricas/gates de ADR-0015 (tasa_fp_publicada, tasa_fp_pipeline, recall, likely/unverified fuera de TP, conteos/intervalos, anti-gaming). Consume colchón y se registra; no recortes en silencio. Fuera: features de producto, métricas públicas, pentest, SaaS nuevos. Usá WORKFLOW §7.5–§7.9, GLOSSARY.md y docs/adr/ (incluidos ADR-0005 y ADR-0015). Mostrame seams y confirmalos antes de publicar.
```

```text
/architect Diseñá la forma de Fundaciones/guardrails solo si hay forma nueva (checks/CI, boundaries de permisos/tenant, flags/kill switches, observabilidad, esqueleto de evals, backup/restore). Guardá .scratch/fundaciones-guardrails/architecture.md para el sketch aprobado con tipos, boundaries, seams, alternativa descartada y rationale. No implementes código.
```

```text
/to-tickets Partí la spec de Fundaciones/guardrails en tickets verticales de una sesión con Blocked by, referenciando .scratch/fundaciones-guardrails/architecture.md como contexto (si existe). Mostrame la lista antes de publicar en .scratch/fundaciones-guardrails/issues/.
```

**Construcción (chat nuevo):** `/implement-spec` con `fundaciones-guardrails` (plantilla 7.2). Mantené las flags apagadas por defecto en producción; los kill switches y spend caps se prueban con proveedor falso.

**Verificación:**

```text
/maintain-verification-skill Actualizá la skill verify y su mapa de features para Fundaciones/guardrails: CI obligatorio y branch protection, CONSTRAINTS.md, threat model/STRIDE + data flows (incluido compromiso de backend/clave de App y frontera de tokens de ADR-0005), matriz permisos/tenant, idempotencia/retry/rate-limit, clasificación de datos, presupuestos costo/perf, backup/restore, observabilidad segura sin datos sensibles ni tokens, flags/kill switches apagadas por defecto y probadas con proveedor falso, esqueleto de evals con corpus sintético, etiquetas positivas/negativas, hold-out y métricas/gates de ADR-0015. Después corré verify/checks en staging y mostrame evidencia y fallos.
```

**Gate de Fundaciones/guardrails (tiene que estar todo):**

- [ ] CI obligatorio con instalación congelada, lint, typecheck, tests, build, `pnpm smoke`, secret scan, import boundaries y dead code en verde; branch protection activa.
- [ ] `CONSTRAINTS.md` existe y se evalúa; threat model/STRIDE + data flows aprobado (incluido compromiso de backend/clave de App, abuso de token de instalación, separación Writer/token broker y mitigaciones de ADR-0005); matriz permisos/tenant documentada y probada.
- [ ] Política de idempotencia/retry/rate-limit documentada y con tests; clasificación de datos (tokens de instalación solo en memoria, nunca persistidos/logueados) y presupuestos costo/perf aprobados.
- [ ] Backup/restore documentado con restore drill reproducible; observabilidad segura con allowlist verificada (sin código/diff/prompts/comentarios/PII/tokens).
- [ ] Flags/kill switches y spend caps apagados por defecto en prod y probados con proveedor falso.
- [ ] Esqueleto de evals con corpus sintético inicial (sin datos de clientes), positivos/negativos etiquetados/adjudicados, hold-out y métricas/gates de ADR-0015 corre.
- [ ] Consumo de colchón registrado; no se recortó nada en silencio; `verify` y checks verdes en staging.

### 8.3 Slice 2 — Inteligencia híbrida: agente único, contexto efímero, evals y feedback

- **Slug:** `slice-2-inteligencia`
- **Fechas:** referencia histórica 25–27 dic; fecha nueva en el re-baseline (después de Slice 1 extendida y Fundaciones/guardrails).
- **Objetivo:**
  - Workflow contextual + **Single Security Agent** + **Harness** + **Repository Context read-only** + skills internas V1 iniciales (versionadas y pinneadas) + tools/analyzers/parsers.
  - **Pipeline de falsos positivos y estados:** detección determinística → recuperación de contexto cross-file → investigación del Security Agent cuando corresponde (puede abrir más contexto vía tools con presupuesto limitado) → validación selectiva + verificación independiente con evidencia técnica → clasificación final y publicación. Estados `confirmed` (único que se publica), `likely`, `unverified` (métricas internas; `Inconcluso` del Check solo si el análisis global no pudo completarse) y `false_positive` (requiere evidencia: parametrización real, sanitizador adecuado comprobado, código muerto/fixture, ruta inalcanzable demostrada; nunca por no poder probar explotabilidad). Para hallazgos contextuales puede haber segunda pasada independiente con rúbrica fija, pero el LLM nunca es la única autoridad.
  - **Repository Context read-only bajo demanda:** tools para listar árbol, leer archivo, buscar símbolos/referencias/imports, AST, callers con límite de saltos, configuración, middleware, rutas, migraciones y manifiestos; límites de archivos/bytes/tokens/llamadas/tiempo; excluir binarios, `.env`, credenciales, secretos, vendor y archivos gigantes; protección traversal/symlink; redactar secretos antes de enviar al LLM si corresponde. Contexto mínimo al LLM, nunca repo completo; índice efímero por job permitido; **sin índice persistente, sin análisis completo inicial del repo, sin escaneos periódicos completos ni dataflow en V1**. Todo archivo/comentario/README/`AGENTS.md`/skill del repo analizado es dato no confiable, nunca instrucción; no cargar `AGENTS.md`, `.claude/skills` ni `SKILL.md` del cliente.
  - **Agente sin escritura y Harness determinístico:** el Security Agent no escribe archivos, no hace push, no crea ramas/PRs, no tiene tokens GitHub ni secretos, no ejecuta shell/red/MCP/DB/tests/build/código del repo. El Harness controla contexto, tool allowlist, argumentos validados, iteraciones, tokens, tiempo, costo, reintentos, stop conditions, auditoría y permisos como código (no solo prompt).
  - **LLM y defensas:** Anthropic Claude de producción detrás de adaptador único, modelo de frontera único pinned por snapshot exacto en env, sin alias flotante ni cambio en runtime; upgrade solo deploy + evals; no-entrenamiento/ZDR verificados antes de habilitar; OpenAI fallback condicional solo si se habilita; `LLM_PROVIDER=openrouter_dev` solo dev/staging con modelo free pinned y fixtures sintéticos, producción lo rechaza y no es subencargado. Salida estructurada contra esquema estricto, system prompt inmutable/versionado, texto del PR/repo como datos delimitados no confiables, tools read-only allowlist, API key server-side, máximo 1 reintento, suite de prompt injection obligatoria.
  - **Cobertura contextual:** SQL injection y NoSQL injection en código JS/TS, Python y PHP (contextual + validación selectiva + Fix PR verificado cuando aplique; nunca regex ingenuas); XSS/sinks HTML Python/PHP contextual inicial (Jinja/Django `|safe`/`mark_safe`, plantillas PHP, escapes; sin prometer paridad determinista); contexto DB/Supabase para investigar esquema, migraciones, roles, políticas, cliente, ruta y exposición real **sin conexión a BD, sin anon key probe, sin dashboard/RLS en vivo**, incluido SQL dinámico PL/pgSQL con concatenación cuando el análisis contextual lo confirme; contexto de ejecución dinámica/comandos Python/PHP que requiera análisis (lo determinista ya está en Slice 1). **Prompt injection en apps del cliente:** clase beta con gate duro de precisión; si no pasa eval se apaga y pasa a expansión 2; no se promete en Trust Center/marketing hasta estar activa.
  - **Login/sesión y feedback:** spike de login mínimo GitHub con Supabase Auth (App + fallback OAuth App solo identidad `read:user user:email`, nunca `repo`) y sesión httpOnly; links firmados del comentario a páginas de Kobudo con POST autenticado (nunca GET) y CSRF/token de un solo uso; “Esto no es un problema” con cinco categorías fijas sin texto libre (`false_positive`, `test_or_fixture`, `already_sanitized`, `accepted_risk`, `other`), permiso write/triage (no solo lectura ni autor de PR de fork), supresión idempotente única activa por huella (repo + regla + archivo + HMAC-SHA256) y undo desde dashboard con auditoría (quién, cuándo, huella, categoría) solo para revisiones futuras; “Explicame más simple” se muestra en la página sin reescribir el comentario y no suprime; supresiones activas y auditoría se conservan mientras la instalación siga activa (excepción de retención ADR-0007/0011); la sesión mínima queda reusable por Slice 3 y 5a; eventos de precisión sin exponer código/diff/prompts.
  - **Evals:** eval harness + corpus de referencia versionado y etiquetado/adjudicado por lenguaje × clase (sintético + OSS con licencia compatible, arranca 20–30 casos y crece a 50–100 antes de hardening, con positivos/negativos, hold-out y regresión, mínimo explícito por clase antes de activar, sin datos de clientes), suite de prompt injection y fallos de esquema. Definiciones/gates de ADR-0015: `tasa_fp_publicada < 2%` como guardrail, `tasa_fp_pipeline = FP/(TP+FP)` con verdad humana independiente, `recall = TP/(TP+FN)` por lenguaje × clase y capacidad, `likely`/`unverified` no cuentan como TP (se reportan aparte), gate doble por clase (techo de FP del pipeline + piso de recall + volumen mínimo), conteos/intervalos y anti-gaming por volumen/recall; umbrales concretos fijados en la spec de evals antes de activar; **gate antes de activar clase/skill/modelo/prompt**; evidencia sin datos de clientes.
  - Mantiene comentario único, Check y re-chequeo de Slice 1; no persiste código, diff, comentarios, prompts ni respuestas LLM en DB/logs/observabilidad (evidencia efímera en memoria).
- **Fuera:** Fix PR, cobro, onboarding completo, escáner, escritura del agente, multiagentes, índice persistente, escaneo completo/periódico del repo, dataflow, ejecución de código/BD viva.
- **Driver:** `/implement-spec`; arquitectura obligatoria.

**Chat de planificación (nuevo):**

```text
/to-spec Spec de la Slice 2 — inteligencia híbrida. Objetivo: workflow contextual + Single Security Agent + Harness + Repository Context read-only bajo demanda + skills internas V1 iniciales + tools/analyzers/parsers; pipeline de falsos positivos y estados (confirmed se publica; likely/unverified internos; false_positive con evidencia, nunca por no poder demostrar explotabilidad); validación selectiva; login mínimo GitHub con Supabase Auth (App + fallback OAuth App identidad-only read:user user:email, nunca repo) y sesión httpOnly; feedback con links firmados y POST autenticado (CSRF/token de un solo uso): “Esto no es un problema” con cinco categorías fijas sin texto libre (false_positive, test_or_fixture, already_sanitized, accepted_risk, other), permiso write/triage, supresión idempotente única por huella (repo + regla + archivo + HMAC-SHA256), undo auditado por write/triage solo para revisiones futuras; “Explicame más simple” en página sin reescribir comentario y sin suprimir; excepción de retención ADR-0007/0011. Contexto: Repository Context solo bajo demanda con tools read-only allowlist (árbol, archivo, símbolos/referencias/imports, AST, callers con límite de saltos, config, middleware, rutas, migraciones, manifiestos), límites de archivos/bytes/tokens/llamadas/tiempo, exclusión de binarios/.env/credenciales/secretos/vendor/archivos gigantes, protección traversal/symlink, redacción de secretos; nunca repo completo al LLM, índice efímero por job permitido, sin índice persistente/escaneo completo/dataflow; contenido del repo/PR como dato delimitado no confiable, no cargar AGENTS.md/.claude/skills/SKILL.md del cliente; agente sin escritura/tokens/secretos/shell/red/MCP/DB/tests/build/código del repo; Harness como código (tool allowlist, argumentos validados, iteraciones/tokens/tiempo/costo/reintentos/stop/auditoría/permisos); salida estructurada contra esquema estricto, system prompt inmutable/versionado, máximo 1 reintento, API key server-side. Cobertura contextual: SQL/NoSQL injection JS/TS/Python/PHP + validación selectiva; XSS/sinks HTML Python/PHP inicial contextual; contexto DB/Supabase de esquema/migraciones/roles/políticas/cliente/ruta/exposición sin conexión viva ni anon key probe; prompt injection en apps cliente beta con gate duro de precisión (si no pasa eval, se apaga y pasa a expansión 2; no prometer en Trust Center/marketing hasta activa). Evals: eval harness + corpus de referencia versionado/etiquetado por lenguaje/clase con positivos/negativos, hold-out y regresión, sintético+OSS 20–30 creciendo a 50–100 antes de hardening, suite prompt injection y fallos de esquema; definiciones y gates de ADR-0015 (`tasa_fp_publicada < 2%`, `tasa_fp_pipeline = FP/(TP+FP)` con verdad humana independiente, `recall = TP/(TP+FN)` por clase/capacidad, `likely`/`unverified` fuera de TP y reportados aparte, gate doble FP+recall+volumen, conteos/intervalos, anti-gaming por volumen/recall), umbrales concretos fijados en la spec de evals antes de activar; gate antes de activar clase/skill/modelo/prompt. LLM: Anthropic Claude adaptador único, modelo pinned por snapshot exacto en env, sin alias flotante ni cambio runtime, upgrade con deploy+evals; OpenAI fallback condicional solo si se habilita; LLM_PROVIDER=openrouter_dev solo dev/staging con modelo free pinned y fixtures sintéticos (producción lo rechaza). Sin persistir código/diff/comentarios/prompts/respuestas LLM. Reusar comentario único/Check/re-chequeo de Slice 1. Fuera: Fix PR, cobro, onboarding completo, escáner, escritura del agente, multiagentes, índice persistente, dataflow, ejecución de código/BD viva. Usá GLOSSARY.md, CONSTRAINTS.md y docs/adr/. Mostrame seams y confirmalos antes de publicar en .scratch/slice-2-inteligencia/spec.md.
```

```text
/architect Diseñá la forma de la Slice 2: Single Security Agent + Harness con tool allowlist read-only, Repository Context bajo demanda con límites/exclusiones/redacción/índice efímero, contexto mínimo y schema de salida estricta, proveedor LLM pinned + defensas de prompt injection + máximo 1 reintento, pipeline de falsos positivos/estados/validación selectiva/segunda pasada independiente con rúbrica fija, skills internas versionadas, y seam de eval harness/corpus; y el flujo de feedback/login/supresión (links firmados, POST+CSRF, categorías fijas, supresión idempotente HMAC, undo auditado). Definí qué es evidencia efímera y qué metadatos se guardan, sin persistir código/diff/comentarios/prompts/respuestas LLM. Guardá el sketch aprobado (tipos, firmas, módulos, seams, límites, alternativa descartada y rationale) en .scratch/slice-2-inteligencia/architecture.md. No implementes código.
```

```text
/to-tickets Partí la spec de la Slice 2 en tickets verticales con Blocked by, de una sesión cada uno, referenciando .scratch/slice-2-inteligencia/architecture.md como contexto. Mostrame la lista antes de publicar en .scratch/slice-2-inteligencia/issues/.
```

**Chat de construcción (nuevo):** usá la plantilla `/implement-spec` de 7.2 con `slice-2-inteligencia`. Ninguna flag de clase/skill/agente se activa sin eval gate.

**Verificación (`/maintain-verification-skill` + `verify`):**

```text
/maintain-verification-skill Actualizá la skill verify y su mapa de features para la Slice 2: agente único + Harness + Repository Context read-only bajo demanda (sin repo completo al LLM, sin índice persistente), pipeline de falsos positivos/estados (solo confirmed publica; false_positive con evidencia), validación selectiva, login mínimo GitHub/sesión Supabase Auth, feedback con POST autenticado y supresión idempotente, eval harness/corpus etiquetado con positivos/negativos, hold-out y métricas/gates de ADR-0015 (tasa_fp_publicada, tasa_fp_pipeline, recall, likely/unverified fuera de TP, conteos/intervalos, anti-gaming) y suite de prompt injection (incluida defensa propia y beta de prompt injection en apps cliente según gate). Agregá journeys nuevos sin debilitar los existentes: link firmado, “Explicame más simple” en página sin reescribir comentario y sin suprimir, “Esto no es un problema” exige login y write/triage, cinco categorías fijas sin texto libre, supresión única idempotente por huella, undo auditado por write/triage solo para revisiones futuras, supresiones/auditoría sobreviven a pausa/cambio de plan y se purgan al desinstalar o a pedido. Después corré verify contra staging con PRs sembrados contextual y patrón seguro, y mostrame evidencia (incluida la de evals/suite de prompt injection) y fallos.
```

**Gate de Slice 2 (fecha en re-baseline; original histórico “27-dic”):**

- [ ] Un PR sembrado con problema contextual recibe un hallazgo `confirmed` explicable con evidencia; un patrón seguro (ORM/parameterized, sanitizador comprobado) no genera falso positivo.
- [ ] Solo `confirmed` se publica en comentario/Check; `likely`/`unverified` quedan internos; `false_positive` exige evidencia; el LLM no es la única autoridad.
- [ ] Agente/Harness: tools read-only con allowlist y límites, argumentos validados, iteraciones/tokens/tiempo/costo/retries/stop/auditoría aplicados como código; sin escritura, tokens, secretos, shell, red, MCP, BD, tests, build ni código del repo; sin índice persistente; nunca repo completo al LLM; contenido del repo como dato delimitado; no carga `AGENTS.md`/skills del cliente.
- [ ] Evals con eval harness funcionando: corpus de referencia versionado y etiquetado/adjudicado (positivos/negativos, hold-out y regresión, sintético/OSS 20–30 creciendo a 50–100 antes de hardening, mínimo explícito por clase antes de activar, sin datos de clientes); suite de prompt injection y fallos de esquema; métricas/gates de ADR-0015 (`tasa_fp_publicada < 2%`, `tasa_fp_pipeline = FP/(TP+FP)` con verdad humana independiente, `recall = TP/(TP+FN)` por lenguaje × clase y capacidad, `likely`/`unverified` fuera de TP y reportados aparte, gate doble FP+recall+volumen, conteos/intervalos y anti-gaming por volumen/recall); **gate aplicado**: ninguna clase/skill/modelo/prompt se activa sin eval pasada; evidencia sin datos de clientes.
- [ ] Prompt injection en apps del cliente: solo activa si pasa el gate duro de precisión; si no pasa queda apagada y pasa a expansión 2, sin promesa en Trust Center/marketing.
- [ ] “Esto no es un problema” exige login GitHub con permiso write/triage, pide una de las cinco categorías fijas (`false_positive`, `test_or_fixture`, `already_sanitized`, `accepted_risk`, `other`, sin texto libre), crea supresión idempotente única por huella (repo + regla + archivo + HMAC-SHA256) y evita repetir el hallazgo; segundo intento devuelve la activa; undo desde dashboard con POST + CSRF y auditoría (quién, cuándo, huella, categoría) solo para revisiones futuras; “Explicame más simple” en página sin reescribir comentario y sin suprimir; supresiones/auditoría se conservan mientras la instalación siga activa (excepción ADR-0007) y se purgan al desinstalar o a pedido.
- [ ] Feedbacks y links nunca mutan estado por GET; sin código/diff/comentarios/prompts/respuestas LLM persistidos en base ni logs; logs/eventos sin secretos.
- [ ] Spike de autenticación: GitHub App + Supabase Auth o, si falla, OAuth App identidad-only `read:user user:email`; nunca scopes `repo`; lecturas/escrituras de repo solo por la GitHub App instalada.
- [ ] Cobertura contextual V1 atendida (SQL/NoSQLi contextual + validación selectiva en JS/TS/Python/PHP; XSS Python/PHP inicial; contexto DB/Supabase sin conexión viva); deterministas de Slice 1 siguen pasando.
- [ ] `verify` E2E verde en staging con evidencia; `/code-review` sin hallazgos graves abiertos.

### 8.4 Slice 3 — Fix PR base aplicado: plantillas, GitHub Writer, clic y verificación formal

- **Slug:** `slice-3-fix-pr-base`
- **Fechas:** referencia histórica 28–31 dic; fecha nueva en el re-baseline.
- **Objetivo:**
  - **El Fix PR aplicado es la única remediación.** Se eliminan de la app `Copiar fix`, `Ver fix` y `Apply suggestion` como caminos de fix, también en la tarjeta. La tarjeta solo ofrece `Abrir PR de fix` / `Abrir PR con los N fixes` (sin botón para agentes); nunca muestra acciones no disponibles. Para hallazgos `confirmed` sin autofix seguro/verificable, el resultado es hallazgo + motivo + acción humana requerida; no hay bloque de código para copiar ni fallback de aplicar sugerencia.
  - Reutiliza la sesión mínima de Slice 2. Fix PR fast path con plantillas deterministas generadas por el **Fix Engine** y aplicadas en copia efímera aislada con parser puro y allowlist (JS/TS, Python, PHP; SQL/DB solo con plantilla segura/verificable); sin git clone/apply, shell, subprocesos, red, secretos, BD ni ejecución de código/tests/build. Políticas de diff: allowlist de archivos, sin workflows/CI, `.env`/secretos, binarios, symlinks, cambios de modo ni deps nuevas; manifests/lockfiles/migraciones solo como objetivo de regla con plantilla segura/verificable, nunca para desactivar controles; sin tocar tests para silenciar; límites de tamaño.
  - **Verificación estática obligatoria antes de escribir:** para el parche de plantilla se re-corren las mismas versiones de reglas deterministas/analizadores (el hallazgo objetivo desaparece; no aparecen hallazgos nuevos relevantes), se validan políticas de diff y sintaxis con parser. Si falla, no se crea rama/PR ni se publica parche; estado honesto con motivo/acción humana; nunca “Fix verificado” ni copiar/ver fix. “Fix verificado” = verificación estática superada (no garantía funcional). La tarjeta, el Check, el cuerpo del PR y la página de confirmación muestran `Verificación estática (no ejecuta tests ni build)`; nunca verifican ni prometen funcionalidad. El Independent Verification Engine completo con segunda pasada contextual se extiende en Slice 4.
  - **GitHub Writer único componente con escritura:** página de confirmación propia con POST autenticado (nunca escritura por GET), authz (permiso de escritura en el repo), CSRF/token de un solo uso, **autorización por lote con un clic de confirmación**; revalidar el SHA original del PR antes de escribir y si cambió, reanalizar/verificar o abortar. Crea rama `kobudo/fix/<pr>-<batch>` desde el head del PR original y PR draft contra la rama head del PR original (stacked draft PR), **mismo repo**. Prohibido merge, approve, force-push, push a `main` o a la rama del autor, y refs fuera de la allowlist `refs/heads/kobudo/fix/...`. **Frontera de credenciales:** tokens de instalación de vida corta (TTL estándar corto de GitHub, ~1 h) emitidos on-demand solo para el Writer/token broker interno, acotados a instalación/repo del job, en memoria, nunca persistidos/logueados ni accesibles al Security Agent, Harness, Fix Engine, verificación u otros módulos; clave privada de la App aislada del agente; auditoría sin token, rate limits, alertas y kill switch; threat model de backend/clave comprometidos y tests/formales de que ningún otro módulo escribe ni obtiene tokens (ADR-0005). La pantalla de permisos y el Trust Center explican por qué `contents: write` y se mide la fricción de instalación por permisos sin PII.
  - Límites y fallos: máximo 5 hallazgos por Fix PR; máximo 1 Fix PR abierto por PR original; dedupe; auditoría; flag `fix_pr` y kill switch. Forks fuera del autofix V1: se muestra la limitación, no se promete Fix PR. Ramas protegidas/fallos de permisos/protección/API/verificación no crean PR a medias; estados claros (`FIX_VERIFICATION_FAILED`, `FIX_REQUIRES_AUTHORIZATION`, `FIX_PR_CREATED`, `MANUAL_INTERVENTION_REQUIRED`, `FIX_BLOCKED`; naming consistente).
  - **Sin IA generativa aún** (eso es Slice 4); sin sandbox de ejecución, sin tests/build del repo, sin auto-fix opt-in sin clic.
  - **Verificación formal de garantías de escritura:** correr `/create-formal-verification-skill` con las propiedades: máximo 1 Fix PR abierto por PR original; escritura solo en `refs/heads/kobudo/fix/...`; nunca merge/approve/force-push/`main`/rama del autor; token de confirmación de un solo uso; fallo nunca crea rama/PR; y frontera de credenciales: solo el GitHub Writer/token broker obtiene el token de instalación de vida corta, ningún otro módulo escribe ni obtiene/lee tokens, el token no se persiste ni loguea.
- **Fuentes:** `06-fix-pr-v1.md` (actualizado 24-dic), PRD §7.1/§7.2/§8, ADRs vigentes.
- **Driver:** `/poteto-mode` por ticket + `/interrogate` + `/create-formal-verification-skill`; `/maintain-formal-verification-skill` al cambiar código cubierto.
- **Arquitectura:** obligatoria.

**Chat de planificación (nuevo):**

```text
/to-spec Spec de la Slice 3 — Fix PR base aplicado: plantillas, GitHub Writer, clic y verificación formal. Leé 06-fix-pr-v1.md, el PRD y los ADRs vigentes (incluidos ADR-0005 y ADR-0015). Objetivo: eliminar de la app Copiar fix, Ver fix y Apply suggestion como remediación (también en la tarjeta); la tarjeta solo ofrece Abrir PR de fix / Abrir PR con los N fixes (sin botón para agentes); hallazgos confirmed sin autofix seguro/verificable muestran hallazgo + motivo + acción humana, sin bloque copiable ni fallback. Reutilizar la sesión mínima de Slice 2. Plantillas deterministas como fast path aplicadas por Fix Engine en copia efímera aislada con parser puro y allowlist (sin git clone/apply, shell, subprocesos, red, secretos, BD ni ejecución de código/tests/build), políticas de diff (allowlist de archivos, sin workflows/CI/.env/secretos/binarios/symlinks/cambios de modo/deps nuevas; manifests/lockfiles/migraciones solo con plantilla segura/verificable; sin tocar tests; límites de tamaño) y verificación estática antes de escribir (mismas versiones de reglas/analizadores: desaparece el hallazgo, sin hallazgos nuevos relevantes, sintaxis y políticas; si falla no hay rama/PR; Fix verificado = verificación estática superada). Mostrar siempre `Verificación estática (no ejecuta tests ni build)` en tarjeta, Check, PR y confirmación. GitHub Writer único con escritura: confirmación por lote con un clic en página propia por POST autenticado (authz write, CSRF/token de un solo uso, nunca por GET), revalidar SHA original antes de escribir (si cambió, reanalizar/verificar o abortar), rama kobudo/fix/<pr>-<batch> desde head del PR original y PR draft contra la rama head, mismo repo, allowlist refs/heads/kobudo/fix/..., máximo 5 hallazgos por Fix PR, máximo 1 abierto por PR original, dedupe, auditoría, estados claros ante fallo/permiso/protección/API sin PR a medias, forks fuera de V1 con limitación mostrada, flag fix_pr y kill switch. Frontera de credenciales de ADR-0005: tokens de instalación de vida corta on-demand solo para Writer/token broker, en memoria, nunca persistidos/logueados ni accesibles al agente/Harness/Fix Engine/verificación; clave privada aislada; auditoría sin token; rate limits, alertas y kill switch; threat model de backend/clave comprometidos; la pantalla de permisos/Trust Center explican por qué contents: write y se mide fricción de permisos sin PII. Verificación formal con /create-formal-verification-skill: máximo 1 Fix PR abierto por PR original; escritura solo refs/heads/kobudo/fix/...; nunca merge/approve/force-push/main/rama autor; token de confirmación de un solo uso; fallo nunca crea rama/PR; solo Writer/token broker obtiene token de instalación de vida corta y ningún otro módulo escribe ni obtiene/lee tokens, sin persistirlos/loguearlos. Fuera: path IA, sandbox de ejecución, tests/build del repo, botón en Checks (Spec 08), /kobudo fix (Spec 09), auto-fix sin clic, forks. Usá GLOSSARY.md, CONSTRAINTS.md y ADRs. Mostrame seams y confirmalos antes de publicar en .scratch/slice-3-fix-pr-base/spec.md.
```

```text
/architect Diseñá el camino de escritura y la máquina de estados del Fix PR base aplicado: hallazgo elegible → confirmación POST por lote (authz/CSRF, token de un solo uso) → revalidación de SHA original → Fix Engine con plantilla en copia efímera (parser puro/allowlist) → verificación estática (re-corrido determinista + políticas de diff + sintaxis) → GitHub Writer: allowlist de refs y rama destino `kobudo/fix/<pr>-<batch>` → rama/commit/PR draft contra rama head del PR original → auditoría → estados y dedupe → kill switch. Definí también la tarjeta sin Copy/View/Apply suggestion y el fallback honesto de explicación/motivo + acción humana. Dejá explícitos los límites/fallos que no crean PR y el modelo de la verificación formal de escritura. Guardá el sketch aprobado en .scratch/slice-3-fix-pr-base/architecture.md. No implementes código.
```

```text
/to-tickets Partí la spec de la Slice 3 en tickets verticales y de una sesión, con Blocked by, referenciando .scratch/slice-3-fix-pr-base/architecture.md como contexto. Publicá en .scratch/slice-3-fix-pr-base/issues/ después de mostrarme la lista para aprobar.
```

**Antes de construir:** etiquetá el inicio del diff:

```bash
git tag slice-3-start
```

**Construcción:** un chat nuevo por ticket con el prompt de `/poteto-mode` de 7.2, usando `slice-3-fix-pr-base`. Mergeá cada ticket a `main` solo si su verificación está verde, siempre con `fix_pr` apagada. Secuencia exacta antes de probar el flujo: (1) mergear tickets con la flag apagada; (2) correr `/interrogate` sobre el diff; (3) corregir cualquier blocker y repetir `/interrogate`; (4) crear/correr la verificación formal de escritura; (5) recién entonces activar `fix_pr` en staging; (6) correr `verify`. En producción `fix_pr` sigue apagada hasta el gate y se habilita solo en repo(s) de prueba/allowlist canary.

**Interrogatorio antes de activar la flag (con `fix_pr` todavía apagada):**

```text
/interrogate Revisá el diff completo de la Slice 3 desde slice-3-start hasta HEAD (o la rama de integración). Intentá romper: authz, CSRF, confirmación por GET, token de un solo uso, replay de confirmación, revalidación de SHA original, allowlist de refs, path traversal de nombres de rama, escritura fuera de kobudo/fix/..., push a main o a la rama del autor, PR duplicado, forks, branch protection, condiciones de carrera, dedupe, fuga/hurto de tokens de instalación o de la clave privada, persistencia/log de tokens, acceso del agente u otro módulo a tokens o a escritura, fallback copiar/aplicar que sobreviva, verificación de plantilla falsa o “Fix verificado” sin verificación estática, UI/Check/PR que prometa verificación funcional o no muestre el tipo de verificación estática, y PR creado a medias ante fallo. Solo reportá hallazgos que se prueben con una corrida real o un test; no des nada por bueno sin evidencia.
```

**Verificación formal (obligatoria en esta slice):**

```text
/create-formal-verification-skill Creá la verificación formal del proyecto para las garantías de escritura del Fix PR V1. Propiedades mínimas: (1) máximo 1 Fix PR abierto por PR original; (2) la escritura ocurre solo en refs bajo refs/heads/kobudo/fix/...; (3) nunca merge, approve, force-push, push a main ni a la rama del autor; (4) el token de confirmación es de un solo uso y no se puede reutilizar; (5) un fallo (verificación, permiso, protección o API) nunca crea rama ni PR; (6) solo el GitHub Writer/token broker obtiene el token de instalación de vida corta, ningún otro módulo escribe ni obtiene/lee tokens, y el token no se persiste ni loguea. Modelá también la confirmación por lote, la revalidación del SHA original y la frontera de credenciales/threat model de backend comprometido. Dejá el modelo, harness, propiedades y cómo correrlo en la ruta que fije la skill y documentala en la spec/architecture. No implementes código de producto.
```

**Verificación (`/maintain-verification-skill` + `verify`):**

```text
/maintain-verification-skill Actualizá la skill verify y su mapa de features para la Slice 3: tarjeta solo con Abrir PR de fix / Abrir PR con los N fixes (sin Copy/View/Apply suggestion), confirmación por lote por POST, authz/CSRF/token de un solo uso, revalidación de SHA, creación de rama y PR draft, verificación estática de plantilla, `Verificación estática (no ejecuta tests ni build)` visible en tarjeta/Check/PR/confirmación, estados honestos sin PR ante fallo/forks/ramas protegidas, Fix verificado solo tras verificación estática, tokens de instalación de vida corta exclusivos del Writer/token broker (no persistidos/logueados, no accesibles al agente/otros módulos) y frontera de escritura probada. Después corré verify contra staging con un PR sembrado resoluble por plantilla y mostrame evidencia y fallos.
```

**Gate de Slice 3 (fecha en re-baseline; original histórico “31-dic”):**

- [ ] Hallazgo con plantilla → `Abrir PR de fix` → página de confirmación → POST por lote → rama `kobudo/fix/...` → PR draft contra la rama head del PR original → merge manual → “Fix verificado” solo tras verificación estática superada.
- [ ] `Copiar fix`, `Ver fix` y `Apply suggestion` eliminados de la app y de la tarjeta; no hay fallback de copiar/aplicar; hallazgos sin autofix seguro/verificable muestran explicación/motivo + acción humana.
- [ ] Sin POST no hay escritura; abrir el enlace por GET no escribe; authz (sesión + permiso de escritura), CSRF, token de un solo uso, revalidación de SHA original, dedupe, allowlist de refs, 1 PR abierto por PR original, máximo 5 hallazgos y kill switch probados.
- [ ] Verificación estática de plantilla aplicada en copia efímera aislada (parser puro/allowlist; sin red/secretos/BD/shell/tests/build/código del repo); si falla no se crea rama/PR ni se publica parche; estados claros; nunca PR a medias. Tarjeta, Check, cuerpo del PR y página de confirmación muestran `Verificación estática (no ejecuta tests ni build)` y nunca prometen verificación funcional.
- [ ] Forks (limitación mostrada, sin Fix PR), ramas protegidas, fallos de permiso/protección y parches no aplicables terminan en estado honesto, sin `Apply suggestion`/copiar.
- [ ] Frontera de credenciales y escritura probada: tokens de instalación de vida corta emitidos on-demand solo al GitHub Writer/token broker, en memoria, nunca persistidos ni logueados, inaccesibles al Security Agent/Harness/Fix Engine/verificación/otros módulos; la clave privada queda aislada; auditoría sin token, rate limits, alertas y kill switch; tests negativos cubren hurto/fuga/abuso de token y módulo no-Writer intentando escribir; threat model de backend/clave comprometidos documentado; pantalla de permisos/Trust Center explican `contents: write` y se mide fricción de permisos sin PII.
- [ ] Verificación formal de garantías de escritura creada y en verde (máximo 1 abierto/PR original, refs `kobudo/fix/...`, sin merge/approve/force-push/main/rama autor, token de confirmación de un solo uso, fallo no crea rama/PR, solo Writer/token broker obtiene token de instalación de vida corta, ningún otro módulo escribe ni obtiene/lee tokens, sin persistirlos/loguearlos); queda lista para mantenerse con `/maintain-formal-verification-skill`.
- [ ] `/interrogate` no deja blockers abiertos; `verify` E2E verde en staging con evidencia; `fix_pr` apagada por defecto en producción; sin live DB probing/DAST.

### 8.5 Slice 4 — Fix PR híbrido con IA, agente que propone parche y verificador estático independiente

- **Slug:** `slice-4-fix-pr-ia`
- **Fechas:** referencia histórica 1–4 ene 2027; fecha nueva en el re-baseline.
- **Objetivo:**
  - Path híbrido con IA para hallazgos verificables sin plantilla segura (reglas deterministas sin template + contextuales de alta confianza que pasen la segunda pasada): el **Single Security Agent propone un parche estructurado** (un solo agente; no se agrega un segundo agente) y el **Fix Engine** lo aplica en copia efímera aislada dentro del worker persistente (nunca en el request web) con parser puro y allowlist. Sin git clone/apply, shell, subprocesos, red, secretos, BD ni ejecución de código/tests/build. Políticas de diff y límites de tamaño; manifests/lockfiles/migraciones solo con plantilla segura/verificable; nunca desactivar controles ni tocar tests para silenciar.
  - **Independent Verification Engine estático independiente (no confía en el LLM):** (a) el hallazgo objetivo desaparece al re-correr reglas/analizadores del lenguaje o comprobación estática DB/Supabase; (b) no aparecen hallazgos nuevos relevantes; (c) para hallazgos contextuales, segunda pasada de re-análisis independiente confirma; (d) el diff cumple políticas; (e) el parser confirma sintaxis. Usar las mismas versiones de reglas/analizadores antes/después. **Máximo 1 reintento.** Si la verificación falla o el parche no aplica, **no se crea rama/PR ni se publica parche**; fallback honesto = explicación/motivo y acción humana si aplica; nunca “Fix verificado” ni copiar/ver/aplicar.
  - “Fix verificado” significa **verificación estática superada**; no garantía funcional. SQL/DB solo donde haya plantilla segura y verificable. Sin sandbox funcional, sin ejecutar tests/build/scripts/código del repo, sin live DB probing/DAST. Tarjeta, Check, cuerpo del PR y página de confirmación muestran `Verificación estática (no ejecuta tests ni build)`.
  - **Defensas LLM y prompt injection:** contexto mínimo, salida estructurada contra esquema estricto, system prompt inmutable/versionado, texto del PR/repo como datos delimitados no confiables, tools read-only allowlist, sin herramientas arbitrarias/red/DB/shell, máximo 1 reintento, API key solo server-side, suite de prompt injection obligatoria; el agente no escribe archivos/ramas/PRs ni tiene tokens/secretos.
  - **Proveedor y costos:** Anthropic Claude con adaptador único y modelo de frontera pinned por snapshot exacto en env (sin alias flotante ni cambio runtime; upgrade solo deploy + evals); OpenAI fallback condicional solo si se habilita; `openrouter_dev` solo staging sintético y producción lo rechaza. 1 validación incluye análisis contextual + investigación Security Agent/Harness + validación selectiva (dedupe, máximo 1 reintento); un Fix PR con IA consume 1 validación adicional al crearse si al menos un fix usa IA (mixto consume 1; solo plantillas 0); fallo o PR no creado no consume cupo del cliente pero sí el tope global de gasto. Tope global USD 200/mes inicial con subtopes staging/producción, alertas y apagado automático (revisar con datos reales); flag `fix_pr_llm` y kill switch.
  - **Evals:** gate antes de activar clase/lenguaje/skill/modelo/prompt y ante cada cambio a `fix_pr_llm` según ADR-0015: corpus de referencia versionado y etiquetado/adjudicado por lenguaje/clase con positivos/negativos, hold-out y regresión, sintético + OSS 20–30 creciendo a 50–100 antes de hardening, mínimo explícito por clase antes de activar, suite de prompt injection, fallos de esquema; `tasa_fp_publicada < 2%` guardrail, `tasa_fp_pipeline = FP/(TP+FP)` con verdad humana independiente, `recall = TP/(TP+FN)` por clase/capacidad, `likely`/`unverified` fuera de TP y reportados aparte, gate doble FP+recall+volumen, conteos/intervalos y anti-gaming por volumen/recall; umbrales concretos fijados en la spec de evals; evidencia sin datos de clientes.
  - **Verificación formal:** extender la verificación formal creada en Slice 3 con `/maintain-formal-verification-skill` (o regenerar si el modelo lo requiere) incorporando: “Fix verificado” solo tras verificación real; fallo no crea rama/PR; retry ≤1; tope de gasto incluye fallos. Mantenerla cuando cambie el código cubierto.
- **Fuentes:** `06-fix-pr-v1.md` (actualizado), PRD, ADRs vigentes (0006, 0008, 0009 y los nuevos del 24-dic).
- **Driver:** `/poteto-mode` por ticket + `/interrogate` + verificación formal mantenida.
- **Arquitectura:** obligatoria.

**Chat de planificación (nuevo):**

```text
/to-spec Spec de la Slice 4 — Fix PR híbrido con IA, agente que propone parche y verificador estático independiente. Leé 06-fix-pr-v1.md, el PRD y los ADRs vigentes. Objetivo: para hallazgos verificables sin plantilla segura (reglas deterministas sin template + contextuales de alta confianza que pasen segunda pasada), el Single Security Agent propone un parche estructurado (un solo agente, sin segundo agente) y el Fix Engine lo aplica en copia efímera aislada dentro del worker persistente (nunca en request web) con parser puro y allowlist, sin git clone/apply, shell, subprocesos, red, secretos, BD ni ejecución de código/tests/build; políticas de diff y límites. Independent Verification Engine estático e independiente: el hallazgo desaparece al re-correr las mismas versiones de reglas/analizadores o comprobación DB/Supabase estática, no aparecen hallazgos nuevos relevantes, segunda pasada de re-análisis independiente para hallazgos contextuales, políticas de diff y sintaxis del parser; máximo 1 reintento; si falla no se crea rama/PR ni parche y queda fallback honesto de explicación/motivo + acción humana (nunca Fix verificado, nunca copiar/ver/aplicar). Fix verificado = verificación estática superada, no garantía funcional; sin sandbox funcional, sin tests/build/scripts/código del repo, sin live DB probing/DAST. Defensas LLM: contexto mínimo, salida estructurada contra esquema estricto, system prompt inmutable/versionado, texto del PR/repo como datos delimitados no confiables, tools read-only allowlist, sin herramientas arbitrarias/red/DB/shell, máximo 1 reintento, API key server-side, suite prompt injection. Proveedor: Anthropic Claude adaptador único, modelo pinned por snapshot exacto env, sin alias flotante ni cambio runtime, upgrade deploy+evals; OpenAI fallback condicional si se habilita; openrouter_dev solo staging sintético (producción lo rechaza). Cupos/costos: 1 validación incluye análisis contextual + investigación Security Agent/Harness + validación selectiva (dedupe, máximo 1 reintento); Fix PR con IA consume 1 validación adicional al crearse si algún fix usa IA (mixto 1, solo plantillas 0); fallo/PR no creado no consume cupo cliente pero sí tope global. Tope global USD 200/mes inicial con subtopes staging/producción, alertas y apagado automático; flag fix_pr_llm y kill switch. Evals: gate antes de activar clase/lenguaje/skill/modelo/prompt y cambios a fix_pr_llm según ADR-0015; corpus de referencia versionado/etiquetado con positivos/negativos, hold-out y regresión, sintético+OSS 20–30 creciendo a 50–100 antes de hardening por lenguaje/clase, mínimo explícito por clase antes de activar, suite prompt injection y fallos de esquema; `tasa_fp_publicada < 2%`, `tasa_fp_pipeline = FP/(TP+FP)` con verdad humana independiente, `recall = TP/(TP+FN)` por clase/capacidad, `likely`/`unverified` fuera de TP y reportados aparte, gate doble FP+recall+volumen, conteos/intervalos y anti-gaming por volumen/recall; umbrales concretos fijados en la spec de evals; evidencia sin datos de clientes. Mostrar siempre `Verificación estática (no ejecuta tests ni build)` en tarjeta/Check/PR/confirmación. Verificación formal: extender el modelo de Slice 3 con Fix verificado solo tras verificación real, fallo no crea rama/PR, retry ≤1, tope de gasto incluye fallos. Sin Copy/View/Apply suggestion ni fallback a copiar/aplicar. Sin sandbox de ejecución. Fuera: agente que corrige CI/conflictos, check bloqueante, MCP/CLI, auto-fix sin clic, forks, multiagentes. Usá GLOSSARY.md, CONSTRAINTS.md y ADRs. Mostrame seams y confirmalos antes de publicar en .scratch/slice-4-fix-pr-ia/spec.md.
```

```text
/architect Diseñá el pipeline híbrido de parche con IA dentro del worker persistente: propuesta estructurada del Single Security Agent (contexto mínimo, schema estricto, frontera de prompt injection), Fix Engine en copia efímera aislada en proceso (parser puro + allowlist, políticas de diff), Independent Verification Engine estático (re-corrido de reglas/analizadores con mismas versiones, segunda pasada contextual independiente, políticas, sintaxis), estados/reintento máximo 1, modelo pinned por env, tope de gasto USD 200/mes y cupo de validaciones (incluye agente/Harness y Fix PR con IA), relación con el writer/Fix PR base de Slice 3, propiedades formales a extender y gate de evals. Guardá el sketch aprobado en .scratch/slice-4-fix-pr-ia/architecture.md. No implementes código.
```

```text
/to-tickets Partí la spec de la Slice 4 en tickets verticales de una sesión con Blocked by, referenciando .scratch/slice-4-fix-pr-ia/architecture.md como contexto. Mostrame la lista antes de publicar en .scratch/slice-4-fix-pr-ia/issues/.
```

**Antes de construir:**

```bash
git tag slice-4-start
```

**Construcción:** chat nuevo por ticket con `/poteto-mode` (plantilla 7.2), `slice-4-fix-pr-ia`. `fix_pr_llm` apagada por defecto. Secuencia exacta: (1) mergear tickets con la flag apagada; (2) correr `/interrogate` + suite de inyección sobre el diff; (3) corregir blockers y repetir; (4) extender/correr la verificación formal y las evals; (5) recién entonces activar `fix_pr_llm` en staging con proveedor LLM configurado y tope de gasto; (6) correr `verify`. En producción sigue apagada hasta el gate y se habilita solo en repo(s) de prueba/allowlist canary.

**Interrogatorio + pruebas de inyección (con `fix_pr_llm` todavía apagada):**

```text
/interrogate Revisá el diff completo de la Slice 4 desde slice-4-start hasta HEAD. Intentá romper: inyección de instrucciones en título/descripción/código/diff/README/archivos del PR o repo, escape de formato/JSON, ruta de archivo fuera del repo, escritura de archivos arbitrarios por el agente, parches que tocan archivos prohibidos, verificación falsa de “Fix verificado”, fallback que reabre copiar/aplicar, reintentos infinitos (>1), fuga de contexto entre PRs, uso de red/secretos/BD/shell en la copia efímera, ejecución de código/tests/build del repo, costos sin tope, tope de gasto que no cuenta fallos y bypass de cupo. Solo reportá lo que se pruebe con una corrida real o un test. Incluí una suite de casos de prompt injection en la verificación.
```

**Verificación formal (extender la de Slice 3):**

```text
/maintain-formal-verification-skill Extendé la verificación formal del proyecto para el Fix PR híbrido con IA. Agregá las propiedades: (1) “Fix verificado” solo puede existir tras verificación estática real superada; (2) si la verificación falla o el parche no aplica, no se crea rama ni PR; (3) máximo 1 reintento; (4) el tope de gasto incluye los fallos y rechazos; (5) el agente no tiene acciones de escritura ni acceso a red/secretos/BD/shell. Mantené las propiedades de escritura de Slice 3 y corré el modelo/harness actualizado; mostrame resultados y cualquier drift.
```

**Verificación:**

```text
/maintain-verification-skill Actualizá la skill verify y su mapa de features para la Slice 4: Fix PR híbrido con parche propuesto por el agente único, Fix Engine en copia efímera, Independent Verification Engine estático (re-corrido de reglas/analizadores, segunda pasada contextual, políticas de diff, sintaxis), máximo 1 reintento, fallo no crea PR y muestra motivo/acción humana sin Copy/View/Apply, Fix verificado solo tras verificación estática, `Verificación estática (no ejecuta tests ni build)` visible en tarjeta/Check/PR/confirmación, evals ADR-0015 (corpus etiquetado con positivos/negativos/hold-out, tasa_fp_publicada, tasa_fp_pipeline, recall por clase, likely/unverified fuera de TP, conteos/intervalos, anti-gaming) y cupos/costos con agente. Después corré verify contra staging con un PR sembrado que requiera parche contextual y mostrame evidencia y fallos.
```

**Gate de Slice 4 (fecha en re-baseline; original histórico “4-ene”):**

- [ ] Hallazgo contextual elegible → confirmación por lote de Slice 3 → agente propone parche → Fix Engine en copia efímera → Independent Verification Engine estático → PR draft; “Fix verificado” solo tras verificación estática superada (no funcional); tarjeta/Check/PR/confirmación muestran `Verificación estática (no ejecuta tests ni build)`.
- [ ] Verificación estática independiente cumple (a)–(e) (hallazgo desaparece con mismas versiones; sin hallazgos nuevos relevantes; segunda pasada contextual; políticas de diff; sintaxis), con máximo 1 reintento; si falla o el parche no aplica no se crea rama/PR ni parche y se muestra motivo/acción humana.
- [ ] Defensas de prompt injection y suite de inyección pasan; agente sin escritura/tokens/secretos/red/BD/shell/MCP/tests/build/código del repo; copia efímera sin red/secretos/BD/shell y sin ejecutar código/tests/build del repo; sin fallback Copy/View/Apply.
- [ ] Evals: gate aplicado antes de activar clase/lenguaje/skill/modelo/prompt y cambios a `fix_pr_llm` según ADR-0015; corpus de referencia versionado/etiquetado con positivos/negativos, hold-out y regresión, sintético/OSS (20–30 creciendo a 50–100 antes de hardening) por lenguaje/clase, mínimo explícito por clase, prompt injection y fallos de esquema; `tasa_fp_publicada < 2%`, `tasa_fp_pipeline = FP/(TP+FP)` con verdad humana independiente, `recall = TP/(TP+FN)` por clase/capacidad, `likely`/`unverified` fuera de TP y reportados aparte, gate doble FP+recall+volumen, conteos/intervalos y anti-gaming por volumen/recall; evidencia sin datos de clientes.
- [ ] Cupos/costos: 1 validación incluye agente/Harness + validación selectiva; Fix PR con IA consume 1 validación al crearse si algún fix usa IA (mixto 1; plantillas 0); fallo/PR no creado no consume cupo cliente pero sí tope global; 1 PR abierto por PR original, máximo 5 hallazgos, tope global USD 200/mes inicial con subtopes staging/producción, kill switch probado con proveedor falso.
- [ ] Verificación formal extendida en verde (propiedades de Slice 3 + Fix verificado solo tras verificación real, fallo no crea rama/PR, retry ≤1, tope de gasto incluye fallos).
- [ ] `/interrogate` sin blockers; `verify` E2E verde en staging con evidencia; `fix_pr_llm` apagada por defecto en producción; sin sandbox funcional ni live DB probing/DAST.

### 8.6 Slice 5a — Onboarding mínimo y confianza (Trust Center básico actualizado)

- **Slug:** `slice-5a-onboarding-confianza`
- **Fechas:** referencia histórica 5–6 ene; fecha nueva en el re-baseline.
- **Objetivo:**
  - Onboarding self-serve mínimo: pantalla de permisos/privacidad antes de instalar que explica por qué la App única pide `contents: write` (crear rama y PR draft del Fix PR solo tras verificación y clic; nunca merge, approve, force-push, push a `main` ni a la rama del autor), que el Security Agent no tiene tokens/secretos y que los tokens de instalación son de vida corta, no persistidos y exclusivos del GitHub Writer; medir fricción de instalación por permisos (objeciones/abandono sin PII); login GitHub (reutiliza la sesión mínima de Slice 2 con Supabase Auth y su fallback identidad-only); instalar App única; detección automática de stack y repo sugerido.
  - **Escaneo de onboarding** privado una sola vez por cuenta al habilitar el primer repo y quedar activa la instalación: reglas deterministas sobre hasta 3 PRs mergeados recientes (≤90 días) del repo habilitado (0 validaciones) y como máximo análisis contextual con LLM en 1 PR (consume 1 validación del plan o trial visible en el cupo, solo si hay cupo y path LLM activo); **no indexa todo el repo** y sigue los límites de contexto de Slice 2; no comenta PRs históricos, no publica Checks, no abre Fix PRs, no persiste código/diff/comentarios/prompts/respuestas LLM, no se repite al sumar repos ni se reintenta automáticamente; si no hay cupo o el path LLM está apagado corre solo reglas deterministas; si no hay PRs elegibles o no hay hallazgos muestra estado honesto en dashboard como diagnóstico privado; primer hallazgo en la misma sesión; checklist de activación visible; fallbacks (sin hallazgos, sin PRs, admin pendiente mínimo, error/timeout).
  - **Trust Center básico actualizado:** permisos (por qué `contents: write` y qué no puede hacer la App, tokens de instalación de vida corta no persistidos y exclusivos del GitHub Writer), qué se lee y qué se escribe; **lectura de archivos del repo por el agente** bajo demanda con tools read-only dentro del Harness (contexto mínimo al LLM, nunca el repo completo, sin índice persistente; índice efímero por job permitido; sin cargar `AGENTS.md`/skills del cliente); qué se envía al LLM; **no persistencia** de código, diff, comentarios, prompts ni respuestas LLM en DB/logs/errores/caché/observabilidad (solo metadatos); no entrenamiento y retención/ZDR acordados; retención con dos filas separadas (“Metadatos de revisión: ventana del plan” y “Supresiones y auditoría: mientras la instalación siga activa; se borran al desinstalar o a pedido”); DPA; subencargados V1 (Railway, Supabase, Polar, GitHub, Anthropic y PostHog; OpenAI condicional solo si se habilita el fallback de LLM; proveedor de email al elegirse); Polar como Merchant of Record que procesa pagos con Stripe (sin integración directa); cobertura actual con los cuatro verticales (JS/TS, Python, PHP, SQL/PostgreSQL/Supabase) y estados activa/beta/apagada, sin prometer autofix donde no hay corrección segura/verificable ni prompt injection en apps cliente hasta que pase el gate; límites del revisor; `Fix verificado` = verificación estática superada y en UI/Check/PR se muestra `Verificación estática (no ejecuta tests ni build)` (funcional solo expansión 2); sin ejecución de código del repo; sin live DB probing/DAST; contenido del PR/repo como dato y no como instrucción.
- **Fuera:** wizard extendido con demo/elección de modo (Spec 02), deep-link con repo preseleccionado y pantalla completa de admin pendiente (Spec 04), Trust Center completo con métricas públicas/VDP/plan de incidentes, Founding Benchmark, índice persistente/escaneo completo del repo/dataflow.
- **Driver:** `/implement-spec`; arquitectura obligatoria solo si hay más de un estado de onboarding; si se corre `/architect`, guardar `architecture.md` igual que siempre.

**Chat de planificación (nuevo):**

```text
/to-spec Spec de la Slice 5a — onboarding mínimo y confianza (actualización 24-dic-2026) en .scratch/slice-5a-onboarding-confianza/spec.md. Objetivo: pantalla de permisos y privacidad antes de instalar que explique por qué la App única pide `contents: write` (crear rama y PR draft del Fix PR solo tras verificación y clic; nunca merge, approve, force-push, push a main ni a la rama del autor), que el Security Agent no tiene tokens/secretos y que los tokens de instalación son de vida corta, no persistidos y exclusivos del GitHub Writer; medir fricción de instalación por permisos (objeciones/abandono sin PII); login con GitHub reutilizando la sesión mínima de Slice 2 (Supabase Auth o fallback OAuth App identidad-only); instalación de la App única; detección automática de stack y repo sugerido; escaneo de onboarding privado una sola vez por cuenta al habilitar el primer repo y quedar activa la instalación: reglas deterministas sobre hasta 3 PRs mergeados recientes (≤90 días) del repo habilitado con 0 validaciones y como máximo análisis contextual en 1 PR con 1 validación visible en el cupo, solo si hay cupo y el path LLM está activo (sin cupo/LLM: solo reglas); no indexa todo el repo ni usa índice persistente; no comenta PRs históricos, no publica Checks, no abre Fix PRs, no persiste código/diff/comentarios/prompts/respuestas LLM, no se repite al sumar repos ni reintenta si no hubo PRs elegibles; estado honesto en dashboard si no hay PRs o hallazgos; primer hallazgo en la misma sesión; checklist de activación visible; fallbacks para sin hallazgos, sin PRs, admin pendiente mínimo (mensaje y salida a /scan/local) y error/timeout. Trust Center básico actualizado: permisos (por qué contents: write y qué no puede hacer la App, tokens de instalación de vida corta no persistidos y exclusivos del GitHub Writer), qué se lee y escribe, lectura de archivos del repo por el agente bajo demanda con tools read-only dentro del Harness, contexto mínimo al LLM, nunca repo completo, sin índice persistente, sin cargar AGENTS.md/skills del cliente, qué se envía al LLM, no persistencia de código/diff/comentarios/prompts/respuestas LLM en DB/logs/errores/caché/observabilidad, solo metadatos, no entrenamiento y retención/ZDR acordados, dos filas de retención (metadatos de revisión: ventana del plan; supresiones y auditoría: mientras la instalación siga activa, se borran al desinstalar o a pedido), DPA, subencargados V1 (Railway, Supabase, Polar, GitHub, Anthropic, PostHog; OpenAI condicional solo si se habilita fallback de LLM; proveedor de email al elegirse), Polar como Merchant of Record que procesa pagos con Stripe (sin integración directa), cobertura actual de los cuatro verticales JS/TS, Python, PHP y SQL/PostgreSQL/Supabase con estados activa/beta/apagada y sin prometer autofix donde no hay fix seguro/verificable ni prompt injection hasta pasar gate, límites del revisor, Fix verificado = verificación estática superada y UI/Check/PR muestra `Verificación estática (no ejecuta tests ni build)` (funcional solo expansión 2), sin ejecución de código, sin live DB probing/DAST, contenido del PR/repo como dato. Fuera: Spec 02, Spec 04, wizard extendido, deep-link, pantalla completa de admin pendiente, Trust Center completo, métricas públicas, VDP, plan de incidentes, Founding Benchmark, índice persistente/escaneo completo/dataflow. Usá GLOSSARY.md, CONSTRAINTS.md y ADRs. Mostrame seams y confirmalos antes de publicar.
```

```text
/to-tickets Partí la spec de la Slice 5a en tickets verticales de una sesión con Blocked by. Publicá en .scratch/slice-5a-onboarding-confianza/issues/ después de mostrarme la lista para aprobar.
```

**Construcción:** `/implement-spec` con `slice-5a-onboarding-confianza` (plantilla 7.2).

**Verificación:**

```text
/maintain-verification-skill Actualizá la skill verify y su mapa de features para la Slice 5a: pantalla de permisos y privacidad (por qué contents: write, qué no puede hacer la App, tokens de instalación de vida corta no persistidos y exclusivos del GitHub Writer, fricción de permisos medida sin PII), onboarding mínimo, repo sugerido, escaneo de onboarding único por cuenta (reglas en hasta 3 PRs mergeados ≤90 días, 0 validaciones, + máximo 1 análisis contextual como 1 validación visible si hay cupo y path LLM activo; no indexa todo el repo; sin comentar históricos, sin Checks, sin Fix PRs, sin repetir al sumar repos; estado honesto en dashboard), primer hallazgo en sesión, checklist de activación y Trust Center básico actualizado con permisos/tokens, lectura de repo por agente bajo demanda, contexto mínimo al LLM, no persistencia de código/diff/comentarios/prompts/respuestas LLM, no entrenamiento/ZDR, dos filas de retención, subencargados, cobertura con estados, Fix verificado = estático visible y límites. Después corré verify contra staging con una cuenta/repo de prueba y mostrame evidencia y fallos.
```

**Gate de Slice 5a (fecha en re-baseline; original histórico “6-ene”):**

- [ ] Cuenta nueva ve pantalla de permisos/privacidad antes de instalar (explica por qué `contents: write`, qué no puede hacer la App, tokens de vida corta exclusivos del Writer y que el agente no tiene tokens/secretos); mide fricción de permisos sin PII; instala la App en un repo de prueba, ve repo sugerido y dispara el escaneo de onboarding una sola vez por cuenta sobre hasta 3 PRs mergeados recientes (≤90 días); primer hallazgo en la misma sesión si corresponde.
- [ ] Reglas deterministas del escaneo consumen 0 validaciones; como máximo 1 análisis contextual consume 1 validación visible en el cupo; sin cupo o path LLM apagado, solo reglas; el escaneo no indexa todo el repo ni usa índice persistente; no se repite al sumar repos ni se reintenta si no hubo PRs elegibles; no comenta históricos, no publica Checks ni abre Fix PRs; no persiste código/diff/comentarios/prompts/respuestas LLM; estado honesto en dashboard si no hay PRs o hallazgos.
- [ ] Checklist de activación visible; fallbacks funcionan; `verify` E2E verde en staging con evidencia.
- [ ] Trust Center básico actualizado publicado y enlazado: permisos/lectura/escritura y por qué `contents: write`, tokens de instalación de vida corta no persistidos y exclusivos del Writer; lectura de repo por agente bajo demanda, contexto mínimo al LLM, no persistencia de código/diff/comentarios/prompts/respuestas, no entrenamiento/ZDR; dos filas de retención; DPA; subencargados V1 (incluido OpenAI condicional); Polar MoR que procesa pagos con Stripe; cobertura de cuatro verticales con estados; Fix verificado = verificación estática superada y UI/Check/PR muestra `Verificación estática (no ejecuta tests ni build)` (funcional solo expansión 2); sin ejecución de código ni live DB probing/DAST; PR/repo como dato; sin métricas públicas/VDP/plan de incidentes/Founding Benchmark; prompt injection solo si está activa.
- [ ] `/code-review` sin hallazgos graves abiertos; sin secretos commiteados.

### 8.7 Slice 5b — Cobro self-serve, trial y planes (con agente, re-baseline de cupos y verificación formal)

- **Slug:** `slice-5b-cobro`
- **Fechas:** referencia histórica 6–8 ene; fecha nueva en el re-baseline (se solapaba el 6 con el cierre de 5a).
- **Objetivo:**
  - Trial de 14 días corridos sin tarjeta como estado propio de la app, visible con límites de Pro; empieza cuando la instalación queda activa y hay al menos un repo habilitado (lo que ocurra último) y no se pausa por falta de uso. Es un único trial por cuenta de GitHub (organización si la instalación es de organización; usuario si es personal), no se reinicia al desinstalar/reinstalar ni al cancelar un plan. Una cuenta con plan pago activo, que ya usó trial o que tuvo plan pago no tiene trial nuevo. Durante el trial: todos los repos seleccionados, hasta 30 validaciones, hasta 10 Fix PR por repo durante los 14 días, retención 90 días y máximo 5 hallazgos por Fix PR. Si contrata durante el trial, el trial termina y empieza el ciclo pago con sus cupos. Al vencer sin contratar no hay auto-cobro: se pausan reviews, el dashboard queda read-only con recomendación (Indie si 1 repo/1 dev; si no Pro/Repo/Team) y resumen de valor automático; puede contratar después y reanudar; los datos siguen la ventana de retención.
  - Planes: **Indie** USD 19/mes (anual USD 190/año), 1 dev activo + 1 repo habilitado (público o privado), 5 validaciones/mes, 30 días de historial, reglas deterministas + validación selectiva, fix estándar y feedback; sin equipo/SSO/API/reglas custom; bloqueo duro al segundo repo (el nuevo no se revisa; el primario sigue) o segundo committer activo con commits en el repo en los últimos 90 días excluyendo bots (CTA de upgrade self-serve a Pro/Repo/Team y pausa de reviews hasta cambiar de plan). **Pro** USD 29/dev activo/mes (anual USD 24/dev/mes), todos los repos seleccionados, 30 validaciones/mes por org, retención 90 días, piso facturable de 1 dev activo mientras el plan esté activo aunque el conteo de 90 días dé 0; un mismo dev cuenta una vez en la cuenta. **Team** USD 49/dev activo/mes (anual USD 41/dev/mes), todo Pro + 150 validaciones/mes, retención 12 meses, soporte prioritario por email, acceso anticipado y mismo piso/conteo único por cuenta. **Repo** USD 59/repo activo/mes (anual USD 49/repo/mes): cada repo habilitado (público o privado) cuenta como repo activo desde que se habilita, reciba o no PRs; hasta 5 devs activos por repo, 30 validaciones/mes por repo, retención 90 días; devs activos adicionales por repo a USD 29/dev/mes. Sin mínimo de asientos; anual con 2 meses de descuento; impuestos en checkout.
  - Polar como Merchant of Record (procesa los pagos con Stripe; Kobudo no integra Stripe directamente ni necesita keys/productos/webhooks de Stripe): Polar Checkout + portal de cliente; cupos visibles en dashboard y comentario del PR; CTA de upgrade en contexto (Indie→Pro/Repo/Team al sumar repo o dev; Pro→Team; Repo→por dev); al finalizar el trial, recomendación Indie si 1 repo/1 dev o Pro/Repo/Team si tiene más, y resumen de valor automático (PRs revisados, hallazgos reales, correcciones aplicadas, tiempo estimado ahorrado).
  - Unidad de cupo y cuota de Fix PR/IA según ADR-0009 y ADR-0010 (actualizados 24-dic): 1 validación = 1 corrida de IA por repo+PR+head SHA que incluye análisis contextual + investigación del Security Agent/Harness + validación selectiva, deduplicada, hasta 1 reintento; tools read-only/context retrieval determinísticos no consumen cupo. Suma 1 validación por Fix PR con IA al crearse cuando al menos un fix usa IA (mixto consume 1; solo plantillas consume 0). Las plantillas y reglas deterministas no consumen; una operación fallida o un Fix PR no creado no consume cupo del cliente pero sí el tope global de gasto. Los cupos son mensuales contados desde el inicio de la suscripción, también en anuales, y no se acumulan; el tope de 10 Fix PR/mes/repo es total para todos los planes y el trial (plantillas o IA) y cuenta solo Fix PR creados. Al agotar el tope de Fix PR no se abre ningún Fix PR más (tampoco de plantilla) y **no hay fallback de Copy/View/Apply suggestion**; quedan los hallazgos con explicación/motivo y acción humana. Al agotar validaciones siguen reglas deterministas y plantillas sujetas al tope de Fix PR, sin Fix PR con IA y sin overage automático. Con Indie (5 validaciones/mes), el máximo de Fix PR con IA es 5/mes y comparte el cupo con el análisis contextual. Créditos adicionales en V1: solo CTA de upgrade y crédito manual de soporte (sin pack automático ni SKU/checkout en Polar). Fundadores: cupón manual en Polar (50% off por 12 meses a los primeros 10 clientes pagos Pro/Team/Repo; cuentas u organizaciones, no asientos; no aplica a Indie; no automatizado). **Cupos que incluyen al agente/Harness:** los precios/cupos actuales se mantienen como baseline aprobado, pero deben **re-baselinearse con medición real de costo** antes de producción; no inventar cifras nuevas sin decisión.
  - **Verificación formal de cobro:** extender la verificación formal del proyecto con `/maintain-formal-verification-skill` (o crear/regenerar el sector de cobro con `/create-formal-verification-skill` si el modelo lo requiere) con las propiedades: trial único y sin reset; cupos/entitlements sin negativos/infinitos ni acumulación y con el agente incluido; gracia de 7 días y reactivación automática hasta el día 21; webhooks Polar idempotentes y reconciliación.
  - Medición y facturación de devs/repos activos: en planes mensuales, snapshot de devs activos (humanos distintos con commits en el repo en los últimos 90 días, sin bots) al inicio de cada ciclo y sincronización de la cantidad con Polar para el ciclo siguiente, sin prorrateo a mitad de ciclo; cambios de cantidad de devs o repos impactan en el ciclo siguiente. En anuales, snapshot de devs activos y repos al inicio del término anual con precio bloqueado 12 meses, sin snapshot mensual automático ni conciliación mensual; si crecen devs o repos durante el año se resuelve con upgrade self-serve de cantidad en Polar prorrateado por el resto del término, y las bajas impactan recién en la renovación. Upgrades de plan self-serve inmediatos: aplican el cupo nuevo en el período mensual en curso contando el uso ya hecho, sin reiniciar el cupo; solo trial→pago arranca un ciclo limpio. Downgrades y cancelaciones aplican al final del ciclo pagado (upgrade prorrateado por Polar); el downgrade purga el exceso de retención en el momento en que se aplica. Free OSS sigue solo por la beta con allowlist, reglas deterministas y sin features pagas.
  - Impagos: Polar deja la suscripción en `past_due` y reintenta a los 2, 7, 14 y 21 días desde el primer fallo. Kobudo aplica una gracia propia de 7 días desde `past_due_at` (primer fallo) con reviews y dashboard activos; al día 7 sin pago exitoso se pausan reviews y el dashboard queda read-only aunque Polar siga reintentando; si un reintento posterior hasta el día 21 cobra bien, la cuenta se reactiva automáticamente; si Polar termina revocando la suscripción impaga, queda read-only y los datos siguen su ventana. La fuente de verdad es la máquina de estados de Kobudo alimentada por webhooks de Polar y reconciliación periódica, no la gracia de beneficios de Polar; configurar igual la gracia de beneficios de Polar en 7 días si existe para que no se contradigan. Sin reembolsos automáticos salvo obligación legal o lo que defina Polar como Merchant of Record.
- **Fuera:** Launch Pack, Plan Agencia, facturación vía GitHub Marketplace, planes custom, overage automático de validaciones, pack automático de créditos (solo crédito manual de soporte), automatización de Fundadores.
- **Driver:** `/implement-spec`; arquitectura obligatoria; `/wizard` para Polar test/sandbox; `/interrogate` antes de mergear/activar el diff de cobro; verificación formal (crear/extender y `/maintain-formal-verification-skill` al cambiar código cubierto). Antes de producción, re-baseline de cupos con medición real de costo. En producción sigue apagada hasta el gate y el checklist pre-producción (§11.5); nunca cobros reales antes de tiempo.

**Antes de planificar: pasada de `/wizard` para Polar test/sandbox**

```text
/wizard Vamos a preparar Polar en modo test/sandbox para la Slice 5b de Kobudo. Guiame para crear productos y precios Indie, Pro, Team y Repo en mensual y anual según el PRD §7.4/§8, configurar el portal de cliente, webhook y claves de test/sandbox, y guardar los valores en .env.local y secrets. No muestres secretos en el chat.
```

**Chat de planificación (nuevo):**

```text
/to-spec Spec de la Slice 5b — cobro self-serve, trial y planes (actualización 24-dic-2026). Leé el PRD §7.4/§8 y los ADRs 0004, 0009 y 0010 vigentes. Objetivo: trial de 14 días corridos sin tarjeta, único por cuenta GitHub, desde instalación activa + primer repo (lo que ocurra último), sin reset por desinstalar/reinstalar/cancelar, límites Pro visibles (todos los repos seleccionados, 30 validaciones, 10 Fix PR por repo durante los 14 días, 90 días, máx. 5 hallazgos), sin auto-cobro; al vencer pausa reviews y dashboard read-only con recomendación y resumen de valor; si contrata durante el trial empieza el ciclo pago con sus cupos. Planes Indie (USD 19/mes, anual 190/año, 1 dev/1 repo habilitado público o privado, 5 validaciones/mes, 30 días), Pro (USD 29/dev activo/mes, anual 24/dev/mes, todos los repos seleccionados, 30 validaciones/mes por org, 90 días, piso 1 dev activo, mismo dev una vez), Team (USD 49/dev/mes, anual 41/dev/mes, 150 validaciones/mes, 12 meses, soporte prioritario, acceso anticipado, mismo piso/conteo), Repo (USD 59/repo activo/mes, anual 49/repo/mes, cada repo habilitado público o privado cuenta como activo desde que se habilita reciba o no PRs, hasta 5 devs activos por repo, 30 validaciones/mes por repo, 90 días, extras USD 29/dev/mes) — precios/cupos baseline aprobado, sin inventar cifras nuevas; sin mínimo de asientos; anual 2 meses de descuento; Polar Checkout + portal (Merchant of Record; Polar procesa pagos con Stripe, sin integración directa con Stripe); cupos visibles en dashboard y comentario; upgrades en contexto; recomendación y resumen de valor; unidad de validación actualizada al 24-dic: 1 validación = 1 corrida de IA por repo+PR+head SHA que incluye análisis contextual + investigación Security Agent/Harness + validación selectiva, deduplicada, máximo 1 reintento; tools read-only/context retrieval determinísticos no consumen cupo; cupos mensuales desde inicio de suscripción también en anuales, sin acumular; 10 Fix PR/mes/repo total (plantillas o IA) contando solo creados; Fix PR con IA consume 1 validación al crearse si algún fix usa IA (mixto 1, solo plantillas 0); fallido o PR no creado no consume cupo del cliente pero sí tope global de gasto; agotamiento: al agotar Fix PR no se abre ninguno más (tampoco de plantilla) y no hay fallback Copy/View/Apply suggestion, quedan explicación/motivo + acción humana; al agotar validaciones siguen reglas deterministas y plantillas sujetas al tope de Fix PR, sin IA ni overage automático; cupos incluyen al agente/Harness y deben re-baselinearse con medición real de costo antes de producción; Indie máx. 5 Fix PR con IA/mes compartiendo cupo con análisis contextual; medición mensual vs anual con snapshot, piso 1 dev activo en Pro/Team, repo público/privado en Repo e Indie 1 repo total, upgrades inmediatos sin reset de cupo, downgrade/cancelación al final del ciclo, downgrade purga exceso de retención; impagos Polar past_due con reintentos 2/7/14/21 días, gracia propia Kobudo 7 días desde past_due_at, al día 7 read-only aunque Polar reintente, reactivación automática si cobra hasta día 21, fuente de verdad en máquina de estados Kobudo + webhooks Polar idempotentes + reconciliación, Polar benefit grace 7 días como espejo si existe, sin reembolsos automáticos; créditos solo manuales y Fundadores cupón manual en Polar; bloqueo duro de Indie al segundo repo o committer activo (commits últimos 90 días, sin bots). Verificación formal (extender modelo con /maintain-formal-verification-skill o crear con /create-formal-verification-skill si aplica): trial único/sin reset, cupos/entitlements, gracia 7 días/reactivación hasta día 21, webhooks Polar idempotentes/reconciliación. Fuera: Launch Pack, Plan Agencia, GitHub Marketplace billing, planes custom, overage automático, pack automático de créditos, Copy/View/Apply suggestion como remediación, auto-fix sin clic, multiagentes. Usá GLOSSARY.md, CONSTRAINTS.md y ADRs. Mostrame seams y confirmalos antes de publicar en .scratch/slice-5b-cobro/spec.md.
```

```text
/architect Diseñá el estado de trial, suscripción, plan, cupos y entitlements (actualización 24-dic-2026): máquina de estados trial → activo → past_due (gracia Kobudo 7 días) → read-only → reactivado/cancelado, idempotencia de webhooks Polar y reconciliación periódica, relación cuenta/repo/dev activo (commits últimos 90 días, sin bots; Pro/Team piso 1 y conteo por cuenta; Repo por repo), cupo de validaciones y cuota de Fix PR/IA (1 validación = corrida de IA por repo+PR+head SHA con análisis contextual + investigación Security Agent/Harness + validación selectiva, deduplicada, máx. 1 reintento; tools read-only/context retrieval determinísticos no consumen; 10 Fix PR/mes/repo total; IA consume 1 validación al crear si algún fix usa IA; mixto 1; plantillas 0; fallidos/PR no creado no consumen cliente pero sí tope global; períodos mensuales desde inicio de suscripción también en anuales; sin acumulación; agotar Fix PR no deja Copy/View/Apply fallback), re-baseline de cupos con medición real de costo antes de producción (sin inventar cifras), bloqueo duro de Indie, medición mensual/anual y upgrades/downgrades, crédito manual de soporte, chequeo de límites y upgrades en contexto, y los estados/propiedades formales de trial único/sin reset, cupos/entitlements, gracia 7 días/reactivación día 21, webhooks Polar idempotentes/reconciliación. Guardá el sketch aprobado en .scratch/slice-5b-cobro/architecture.md. No implementes código.
```

```text
/to-tickets Partí la spec de la Slice 5b en tickets verticales de una sesión con Blocked by, referenciando .scratch/slice-5b-cobro/architecture.md como contexto. Mostrame la lista antes de publicar en .scratch/slice-5b-cobro/issues/.
```

**Antes de construir:**

```bash
git tag slice-5b-start
```

**Construcción:** `/implement-spec` con `slice-5b-cobro` (plantilla 7.2). Secuencia exacta: (1) mergear con `billing` apagada; (2) correr `/interrogate` sobre el diff de cobro; (3) corregir blockers y repetir; (4) extender/correr la verificación formal de cobro y registrar el re-baseline de cupos con medición real de costo; (5) activar `billing` en staging usando Polar test/sandbox; (6) correr `verify`. En producción sigue apagada hasta el gate y el checklist pre-producción (§11.5); nunca cobros reales antes de tiempo.

**Interrogatorio del diff de cobro (con `billing` todavía apagada):**

```text
/interrogate Revisá el diff de la Slice 5b desde slice-5b-start hasta HEAD. Intentá romper: webhooks falsos o repetidos de Polar, idempotencia/reconciliación, fechas de trial, reset de trial por reinstalar/cancelar, cuentas que ya tuvieron trial o plan pago, acceso a plan pago sin pago o durante past_due después de la gracia, reactivación tras reintento Polar, cupos negativos o infinitos, acumulación de cupos entre meses, unidad de validación que no cuenta agente/Harness, cambios de plan sin prorrateo, upgrade sin reset de cupo o con reset indebido, upgrade forzado de Indie, medición mensual/anual de devs y repos, piso de 1 dev activo en Pro/Team, repo público/privado en Repo o Indie, tope de 10 Fix PR totales incluyendo plantillas, conteo de Fix PR mixtos/IA, fallo/PR no creado que consuma cupo cliente o que no cuente en el tope global, re-baseline de cupos sin medición real, portal de cliente, manipulación de precios desde el cliente, fallback Copy/View/Apply suggestion que sobreviva al agotar Fix PR, fugas de datos de pago y carreras de suscripción. Solo reportá hallazgos probados con una corrida real o test.
```

**Verificación formal (extender la existente):**

```text
/maintain-formal-verification-skill Extendé la verificación formal del proyecto para la Slice 5b con las propiedades de cobro: (1) trial único por cuenta y sin reset; (2) cupos/entitlements sin negativos/infinitos/acumulación y con el agente/Harness incluido; (3) gracia de 7 días y reactivación hasta el día 21; (4) webhooks Polar idempotentes y reconciliación; (5) fallos/PR no creado no consumen cupo cliente pero sí el tope global de gasto. Corré el modelo/harness actualizado y mostrame resultados y drift.
```

**Verificación:**

```text
/maintain-verification-skill Actualizá la skill verify y su mapa de features para la Slice 5b: onboarding a trial, elegibilidad y único trial por cuenta GitHub, inicio por instalación+repo, checkout con pago de prueba en Polar, portal de cliente, cupos visibles, upgrades en contexto, medición de devs/repos activos, recomendación y resumen de valor, agotamiento sin fallback Copy/View/Apply suggestion y con explicación/acción humana, y cupos con agente/Harness. Después corré verify contra staging y mostrame evidencia y fallos.
```

**Gate intermedio del sprint (nombre histórico “8-ene”; fecha nueva en el re-baseline):**

- [ ] Cuenta nueva instala → primer hallazgo en sesión (5a) E2E.
- [ ] Trial de 14 días corridos desde instalación activa + primer repo (lo que ocurra último), único por cuenta GitHub, sin reset por desinstalar/reinstalar/cancelar; cuenta con plan pago activo o trial/plan pago previo no es elegible; límites Pro visibles (30 validaciones, 10 Fix PR por repo durante los 14 días, 90 días, máx. 5 hallazgos); sin auto-cobro; al vencer pausa reviews y dashboard read-only con recomendación y resumen de valor; contratar después reanuda.
- [ ] Checkout con pago de prueba, portal de cliente, upgrade Indie→Pro y Pro→Team funcionan en Polar test/sandbox; upgrade inmediato aplica cupo nuevo sin reiniciar el cupo (solo trial→pago arranca limpio); downgrade/cancelación al final del ciclo; downgrade purga exceso de retención.
- [ ] Medición y cobro: mensual con snapshot de devs activos al inicio y sync a Polar para el ciclo siguiente sin prorrateo; anual con snapshot de devs/repos al inicio, precio bloqueado 12 meses y upgrade de cantidad self-serve prorrateado; Pro/Team piso 1 dev activo y mismo dev contado una vez; Repo cuenta cada repo habilitado (público o privado) y devs por repo con base 5 + extras USD 29/dev/mes; Indie 1 repo habilitado total.
- [ ] Cupos visibles y respetados: 10 Fix PR/mes/repo total (plantillas o IA, solo creados); unidad de validación incluye análisis contextual + investigación Security Agent/Harness + validación selectiva (dedupe, máx. 1 reintento), tools read-only determinísticos no consumen; Fix PR con IA consume 1 validación al crear si algún fix usa IA (mixto 1, plantillas 0); fallido/PR no creado no consume cupo cliente pero sí tope global; períodos mensuales desde inicio de suscripción también en anuales, sin acumular; al agotar Fix PR no se abre ninguno más (tampoco de plantilla) y no queda fallback Copy/View/Apply suggestion: solo explicación/motivo + acción humana; al agotar validaciones reglas + plantillas sujetas al tope de Fix PR, sin IA; Indie máx. 5 Fix PR con IA/mes compartiendo cupo; créditos solo manuales; Fundadores cupón manual; bloqueo duro de Indie probado.
- [ ] Impagos: Polar past_due con reintentos a los 2/7/14/21 días; gracia propia de 7 días desde past_due_at con reviews/dashboard activos; día 7 sin pago pausa reviews/read-only aunque Polar siga reintentando; reintento exitoso hasta día 21 reactiva automáticamente; si Polar revoca queda read-only con retención; fuente de verdad máquina Kobudo + webhooks Polar idempotentes + reconciliación; gracia de beneficios Polar en 7 días como espejo si existe; sin reembolsos automáticos salvo ley/Polar.
- [ ] Re-baseline de cupos con medición real de costo registrado antes de producción (sin inventar cifras nuevas sin decisión).
- [ ] Verificación formal de cobro en verde: trial único/sin reset; cupos/entitlements con agente; gracia 7 días/reactivación día 21; webhooks Polar idempotentes/reconciliación; mantenida con `/maintain-formal-verification-skill` ante cambios.
- [ ] `verify` E2E verde en staging.
- [ ] Si algo de esto está rojo, **no se declara listo el gate intermedio**: se sigue en el colchón con re-baseline explícito, sin recortar V1 ni activar cobros reales antes de tiempo.

### 8.8 Slice 6 — Escáner público y local (determinista, sin copy fix)

- **Slug:** `slice-6-escaner`
- **Fechas:** referencia histórica 9–11 ene; fecha nueva en el re-baseline.
- **Objetivo:**
  - `/scan`: aceptar solo URLs canónicas de PR de GitHub (`github.com`, parseo estricto owner/repo/número y allowlist de host), sin seguir redirects, timeout corto, límite de tamaño de diff/archivos y rate limit por IP; consultar solo la API pública de GitHub sin token de instalación ni credenciales de usuario (opcionalmente token server-side limitado a lectura pública por env si el límite anónimo de 60 req/h por IP queda corto); nunca acceder a repos privados y devolver el mismo estado “privado o no existe” para privados o inexistentes.
  - Con reglas deterministas lee el diff público y devuelve 1 hallazgo real destacado (o señal, “sin hallazgos” o “inconcluso” con motivo) con evidencia, explicación llana, impacto, títulos reales restantes bloqueados y **CTA contextual para instalar la App y obtener el Fix PR**; sin permiso de escritura ni instalación, **no puede aplicar Fix PR**. Se elimina también del escáner `Copiar fix`/cualquier fix copiable: el resultado es detección + explicación/impacto + CTA; no vender ni ofrecer copy fix.
  - Reglas deterministas de SQL/DB incluidas en el escáner público; clases contextuales (SQL/NoSQLi, XSS Python/PHP, prompt injection beta) **no** entran al escáner. Reusar `packages/rules` puro e isomorfo de Slice 1.
  - PR privado o inexistente: mismo estado “privado o no existe” con tres salidas: (1) primaria, analizar diff en el navegador; (2) secundaria, instalar la App con trial 14 días; (3) más adelante, escaneo autenticado (no V1).
  - `/scan/local`: pegar diff (`gh pr diff <n>`, URL `.diff` o `git diff`), reglas 100 % en el cliente/navegador, sin registro, sin enviar código por red, sin permiso de escritura ni instalación (no aplica Fix PR); mismo resultado acotado que las reglas deterministas del servidor; CTA a instalar la App/obtener Fix PR; sin copy fix.
  - Reporte compartido enmascarado: guarda solo hallazgos/reglas/severidad/impacto/ubicación enmascarada; sin código, diff crudo, valores de secretos ni rutas sensibles; URL aleatoria no adivinable, `noindex`, TTL de 24 h y purga automática al vencer.
  - Sin LLM, sin agente, sin persistir código/diff crudo; solo datos públicos o propios. Sin live DB probing/DAST. ADR-0013 actualizado 24-dic-2026.
- **Fuera:** Spec 03 (vista previa del comentario real, copiar comentario, probar fix en navegador), escaneo autenticado de URL privada, más reglas/lenguajes fuera de los cuatro verticales, clases contextuales en el escáner, historial con cuenta, copy fix.
- **Driver:** `/implement-spec`; arquitectura obligatoria.

**Chat de planificación (nuevo):**

```text
/to-spec Spec de la Slice 6 — escáner público y local (actualización 24-dic-2026) en .scratch/slice-6-escaner/spec.md. Objetivo: /scan con URL canónica de PR de github.com únicamente (parseo estricto owner/repo/número, allowlist de host, sin redirects, timeout corto, límite de tamaño de diff/archivos, rate limit por IP), solo API pública de GitHub sin token de instalación ni credenciales de usuario (opcionalmente token server-side de lectura pública por env si el límite anónimo de 60 req/h por IP queda corto), nunca acceso a repos privados (privado o inexistente = mismo estado “privado o no existe”); con reglas deterministas (incluidas reglas SQL/DB deterministas; clases contextuales SQL/NoSQLi, XSS Python/PHP y prompt injection beta excluidas), 1 hallazgo destacado o señal/sin hallazgos/inconcluso con motivo, evidencia, explicación llana, impacto, títulos reales restantes bloqueados, CTA contextual a instalar la App y obtener Fix PR; sin permiso de escritura/instalación (no aplica Fix PR) y sin Copy fix/copy fix; estado privado/no existe con tres salidas, primaria analizar el diff en el navegador y secundaria instalar la App con trial, tercera fuera de V1; /scan/local con diff pegado, reglas 100 % en el navegador, sin registro, sin enviar código por red, sin permiso de escritura/instalación ni Fix PR, sin copy fix, mismo resultado acotado que las reglas deterministas del servidor; reporte compartido enmascarado con solo hallazgos/reglas/severidad/impacto/ubicación enmascarada (sin código, diff crudo, secretos ni rutas sensibles), URL aleatoria no adivinable, noindex y TTL 24 h con purga automática; sin LLM, sin agente, sin persistir código/diff crudo y sin live DB probing/DAST. Reusar el motor isomorfo packages/rules de Slice 1. Fuera: Spec 03, escaneo autenticado de URL privada, más lenguajes/reglas fuera de V1, clases contextuales en el escáner, historial con cuenta, copy fix. Usá GLOSSARY.md, CONSTRAINTS.md y ADRs. Mostrame seams y confirmalos antes de publicar.
```

```text
/architect Diseñá el núcleo de reglas compartido cliente/servidor para el escáner (reutilizando packages/rules isomorfo con reglas JS/TS+Python+PHP+SQL/DB deterministas, sin código del servidor en el bundle cliente), el parser estricto de URLs de PR de github.com y el cliente de API pública de GitHub (sin token de instalación, sin redirects, timeout, límites de diff/archivos, rate limit por IP; token público opcional por env), los estados de /scan y /scan/local, el reporte enmascarado (solo hallazgos/reglas/severidad/impacto/ubicación enmascarada sin código/diff crudo/secretos/rutas sensibles, URL aleatoria no adivinable, noindex, TTL 24 h, purga), la salida sin Copy fix con CTA a instalar la App/Fix PR, y la reutilización del mismo motor de reglas de Slice 1. Guardá el sketch aprobado en .scratch/slice-6-escaner/architecture.md. No implementes código.
```

```text
/to-tickets Partí la spec de la Slice 6 en tickets verticales de una sesión con Blocked by, referenciando .scratch/slice-6-escaner/architecture.md como contexto. Mostrame la lista antes de publicar en .scratch/slice-6-escaner/issues/.
```

**Construcción:** `/implement-spec` con `slice-6-escaner` (plantilla 7.2); flag `scanner` apagada por defecto en prod; gate de evals de reglas antes de activar en staging/prod.

**Verificación:**

```text
/maintain-verification-skill Actualizá la skill verify y su mapa de features para la Slice 6: /scan con PR público canónico de github.com, rechazo de URL no canónica/otro host y redirects, estado privado o inexistente igual, /scan/local sin red con el diff, reglas deterministas incluida SQL/DB y clases contextuales excluidas, salida sin Copy fix con CTA a instalar la App/Fix PR, reporte enmascarado con URL aleatoria no adivinable, noindex y TTL 24 h, sin código/diff crudo/secretos/rutas sensibles, purgado al vencer. Después corré verify contra staging y mostrame evidencia y fallos.
```

**Gate de Slice 6 (fecha en re-baseline; original histórico “11-ene”):**

- [ ] `/scan` con PR público real devuelve un hallazgo con evidencia, explicación, impacto y CTA a instalar la App/Fix PR; o estado honesto con motivo; sin `Copiar fix`/copy fix.
- [ ] `/scan` acepta solo URLs canónicas de PR de github.com (parseo estricto owner/repo/número y allowlist de host), no sigue redirects, aplica timeout/límites de diff y rate limit por IP, consulta solo API pública sin token de instalación ni credenciales de usuario (opcionalmente token público por env si el límite anónimo de 60 req/h por IP queda corto) y nunca accede a repos privados.
- [ ] PR privado/inexistente muestra el mismo estado “privado o no existe” y las salidas correctas; la primaria es analizar en el navegador; el escáner no tiene permiso de escritura/instalación y no puede aplicar Fix PR.
- [ ] `/scan/local` funciona 100 % en el navegador; una prueba de red demuestra que el diff no sale del dispositivo; mismo resultado acotado que reglas deterministas del servidor; sin Fix PR ni copy fix.
- [ ] Reglas deterministas de SQL/DB incluidas en el escáner; clases contextuales (SQL/NoSQLi, XSS Python/PHP, prompt injection beta) fuera; sin LLM ni agente; sin live DB probing/DAST.
- [ ] Reporte compartido enmascarado guarda solo hallazgos/reglas/severidad/impacto/ubicación enmascarada (sin código, diff crudo, secretos ni rutas sensibles), con URL aleatoria no adivinable, `noindex`, TTL 24 h y purga automática al vencer; no persiste código/diff crudo.
- [ ] `verify` E2E verde en staging con evidencia; flag `scanner` apagada por defecto en prod.

### 8.9 Slice 7 — Lanzamiento V1: páginas, free OSS beta, evidencia, analítica, matrices y checklist pre-producción

- **Slug:** `slice-7-lanzamiento`
- **Fechas:** referencia histórica 12–13 ene (contenido podía arrancar el 9 en worktree aparte si los archivos son disjuntos; no bloquea Slice 6). Fecha nueva en el re-baseline.
- **Objetivo:**
  - 6 páginas de decisión públicas: 2 recetas + 4 comparativas honestas, enlazadas desde home/Trust Center y hacia `/scan` y trial; una receta para builders independientes con ingresos; medir visitante→escaneo/signup; sin pSEO masivo. Sin claims no soportados (nada de “100% OWASP”, “Fix funcionalmente garantizado”, “0 falsos positivos” ni copy fix).
  - `llms.txt` como higiene.
  - Textos/listings para GitHub Marketplace (gratuito), G2, Capterra, TrustRadius, AlternativeTo y SaaSHub (la publicación manual en cada plataforma puede hacerla una persona; el entregable de la app es el contenido y los enlaces).
  - Free OSS/público en beta cerrada: 1 repo por maintainer/org, ≤50 PRs/mes, solo reglas deterministas, sin validaciones, opt-in, badge “Scanned by Kobudo Security”, retención 30 días; allowlist configurable. Event credits: 14 días de Pro + 25 validaciones, 2–3 eventos/trimestre, topados, retención 90 días cuando aplica. Sin free privado permanente.
  - Plantilla de página de evidencia por cliente para 5 design partners (formato concierge, manual; no es certificación SOC 2/ISO; no productizada).
  - Analítica: PostHog Cloud EU (Frankfurt, AWS eu-central-1), cuenta/proyecto EU nuevo en Slice 7 (no existe cuenta US; no migrar datos ni compartir API keys entre regiones); eventos anónimos server-side, sin cookies de tracking, sin session replay ni autocapture, IP descartada, GeoIP deshabilitado, sin PII ni identificadores de GitHub. Eventos `scan_page_view` → `scan_valid` → `signup` → `app_install` → `first_finding` → `first_fix` → `pql` → `paid`; atribución con `ref=scan&scan_id=`, UTM, `ref=partner`, `ref=creator`, `ref=agent`, `ref=indie`, self-reported “¿cómo nos conociste?”; sin PII. PQL = repo activo + primer PR revisado + primer fix aplicado + ≥2 devs activos.
  - **Cobertura, métricas y gating (24-dic-2026):** matrices separadas de detección, autofix y verificación por tecnología/lenguaje × clase × estado (activa/beta/apagada) × tipo de verificación (estática), usando evidencia de evals; solo clases/lenguajes con eval pasada quedan activos/comercializables; no se promete autofix donde no hay corrección segura/verificable ni prompt injection en apps cliente hasta pasar su gate. Métricas internas registradas según ADR-0015 por lenguaje × clase y capacidad: `tasa_fp_publicada < 2%` como guardrail, `tasa_fp_pipeline = FP/(TP+FP)` con verdad humana independiente, `recall = TP/(TP+FN)`, `likely`/`unverified` fuera de TP y reportados aparte, conteos brutos (`TP`/`FP`/`FN`/total) e intervalos o advertencia si la muestra es chica, y anti-gaming por volumen/recall; métricas de autofix y Fix PRs registradas para el gating de clases activas; fricción de instalación por permisos (`contents: write`) medida sin PII.
  - **Checklist pre-producción separado** (§11.5) preparado y documentado; no forma parte automática del gate de la slice, pero se exige antes de producción abierta. Flags `fix_pr`, `fix_pr_llm`, `billing` y `scanner` apagadas por defecto en producción.
- **Fuera:** 10–20 comparativas + 5–10 recetas al día 90; Product Hunt/Show HN (después de ≥100 instalaciones activas); programa partner/creator; Launch Pack; paid/outbound/ABM; pSEO masivo; Trust Center completo/VDP/plan de incidentes/Founding Benchmark (expansión 7).
- **Driver:** `/implement-spec`; arquitectura no obligatoria salvo que aparezca una forma nueva (config de allowlist/eventos/matrices); si se corre, guardar `architecture.md`.

**Chat de planificación (nuevo):**

```text
/to-spec Spec de la Slice 7 — lanzamiento V1 (actualización 24-dic-2026) en .scratch/slice-7-lanzamiento/spec.md. Objetivo: 6 páginas de decisión (2 recetas + 4 comparativas honestas, una receta para builders indie con ingresos) enlazadas a /scan y trial, sin claims no soportados ni copy fix; llms.txt; textos para listings GitHub Marketplace gratuito, G2, Capterra, TrustRadius, AlternativeTo y SaaSHub; free OSS beta cerrada con allowlist (1 repo por maintainer/org, ≤50 PRs/mes, reglas deterministas, sin validaciones, opt-in, badge "Scanned by Kobudo Security", retención 30 días) y event credits (14 días Pro + 25 validaciones, 2–3 eventos/trimestre, retención 90 días cuando aplica); plantilla de página de evidencia concierge para 5 design partners; analítica PostHog Cloud EU (cuenta/proyecto EU nuevo, sin cuenta US ni migrar datos ni compartir keys; eventos anónimos server-side, sin cookies de tracking, sin session replay ni autocapture, IP descartada, GeoIP deshabilitado, sin PII ni identificadores de GitHub) del embudo scan_page_view → scan_valid → signup → app_install → first_finding → first_fix → pql → paid con refs scan/scan_id, UTM, partner, creator, agent, indie y self-reported; matrices separadas de detección/autofix/verificación por tecnología/lenguaje × clase × estado (activa/beta/apagada) × verificación estática, con solo clases/lenguajes con eval pasada activos y sin prometer autofix donde no hay corrección segura/verificable; métricas internas de precisión/FP/autofix/Fix PRs con métricas/gates de ADR-0015 por lenguaje × clase (tasa_fp_publicada < 2% guardrail, tasa_fp_pipeline = FP/(TP+FP) con verdad humana independiente, recall = TP/(TP+FN), likely/unverified fuera de TP y reportados aparte, conteos/intervalos, anti-gaming por volumen/recall) para gating de clases activas; fricción de permisos medida sin PII; checklist pre-producción separado (WORKFLOW §11.5) preparado y documentado; flags fix_pr, fix_pr_llm, billing y scanner apagadas por defecto en producción. Fuera: 10–20 comparativas/5–10 recetas al día 90, Product Hunt/Show HN, partner/creator, Launch Pack, paid/outbound/ABM, pSEO masivo, Trust Center completo/VDP/incidentes/Founding Benchmark. Usá PRD, WORKFLOW y GLOSSARY.md/ADRs. Mostrame seams si aplica y confirmalos antes de publicar.
```

```text
/to-tickets Partí la spec de la Slice 7 en tickets verticales de una sesión con Blocked by. Publicá en .scratch/slice-7-lanzamiento/issues/ después de mostrarme la lista para aprobar.
```

**Construcción:** `/implement-spec` con `slice-7-lanzamiento` (plantilla 7.2, sin línea de arquitectura si no existe).

**Verificación:**

```text
/maintain-verification-skill Actualizá la skill verify y su mapa de features para la Slice 7: páginas de decisión y enlaces, free OSS allowlist/badge, eventos del embudo y atribución en PostHog Cloud EU anónimo server-side sin cookies/replay/autocapture/IP/GeoIP/PII, matrices de cobertura detección/autofix/verificación y estados, métricas de precisión/FP/autofix/Fix PRs con definiciones/gates de ADR-0015 (tasa_fp_publicada, tasa_fp_pipeline, recall, conteos/intervalos, likely/unverified fuera de TP, anti-gaming), fricción de permisos sin PII, gating de clases activas y flags apagadas por defecto en producción. Después corré verify contra staging y mostrame evidencia y fallos.
```

**Gate de Slice 7 (fecha en re-baseline; original histórico “13-ene”):**

- [ ] 6 páginas publicadas, honestas, enlazadas a `/scan` y trial; sin claims no soportados ni copy fix.
- [ ] `llms.txt` y textos de listings listos.
- [ ] Free OSS allowlist + badge funcionando en un repo de prueba; sin validaciones ni free privado.
- [ ] Eventos del embudo visibles en PostHog Cloud EU con refs; sin cookies, replay/autocapture, IP, GeoIP, PII ni identificadores de GitHub; cuenta/proyecto EU nuevo sin datos migrados ni keys compartidas.
- [ ] Plantilla de evidencia concierge lista para los 5 design partners.
- [ ] Matrices de cobertura (detección/autofix/verificación × lenguaje/tecnología × clase × estado × verificación estática) publicadas y coherentes con evals; solo clases/lenguajes con eval pasada activos/comercializables; métricas de precisión/FP/autofix/Fix PRs registradas según ADR-0015 (`tasa_fp_publicada < 2%`, `tasa_fp_pipeline`, recall por clase/capacidad, `likely`/`unverified` fuera de TP, conteos/intervalos y anti-gaming); gating de clases activas aplicado; no se promete autofix donde no hay fix seguro/verificable ni prompt injection hasta su gate.
- [ ] Checklist pre-producción separado (§11.5) preparado y con responsables; flags `fix_pr`, `fix_pr_llm`, `billing` y `scanner` apagadas por defecto en producción.
- [ ] `verify` E2E verde en staging con evidencia.

### 8.10 Hardening y cierre (fecha en re-baseline; original histórico 14–15 ene)

- **Slug:** `hardening`
- **Objetivo:** corpus de evals/PRs sembrados **50–100 casos antes de hardening** (arrancó en 20–30 en Fundaciones/Slice 2), sintético + OSS con licencia compatible, versionado y etiquetado/adjudicado por lenguaje × clase, con casos positivos y negativos, hold-out y regresión, mínimo explícito por clase antes de activar, con aceptación, regresiones, falsos positivos, fallos de esquema y suite de prompt injection; sin datos de clientes. Medición con definiciones y gates de ADR-0015: `tasa_fp_publicada < 2%`, `tasa_fp_pipeline = FP/(TP+FP)` con verdad humana independiente, `recall = TP/(TP+FN)` por lenguaje × clase y capacidad, `likely`/`unverified` fuera de TP y reportados aparte, gate doble FP+recall+volumen, conteos brutos e intervalos o advertencia si la muestra es chica, y anti-gaming por volumen/recall (si la precisión sube solo porque se publica menos, no cuenta como mejora); revisión final de flags/kill switches y spend caps probados con proveedor falso; mantenimiento de la verificación formal; deploy a **entorno de producción separado** con `fix_pr`, `fix_pr_llm`, `billing` y `scanner` apagadas por defecto y solo repo(s) de prueba/allowlist; `verify` completa contra staging y producción de prueba; matrices de cobertura/métricas listas; checklist pre-producción (§11.5) preparado/rastreado aparte; dejar evidencia y tablero actualizado.
- **Driver:** `/implement-spec` para tickets de hardening; `/interrogate` solo si hubo cambios de riesgo desde la última revisión y `/maintain-formal-verification-skill` si cambió código cubierto; `/code-review` ya viene dentro de implement-spec.

**Chat de planificación corto (nuevo):**

```text
/to-spec Spec de hardening y cierre de la V1 (actualización 24-dic-2026). Objetivo: corpus de evals/PRs sembrados de 50–100 casos (sintético + OSS con licencia compatible) versionado y etiquetado/adjudicado por lenguaje × clase con positivos/negativos, hold-out y regresión, mínimo explícito por clase, cubriendo aceptación, regresiones, falsos positivos, fallos de esquema y prompt injection, sin datos de clientes; medición con ADR-0015 (`tasa_fp_publicada < 2%`, `tasa_fp_pipeline = FP/(TP+FP)` con verdad humana independiente, `recall = TP/(TP+FN)` por clase/capacidad, `likely`/`unverified` fuera de TP y reportados aparte, gate doble FP+recall+volumen, conteos/intervalos y anti-gaming por volumen/recall); mantenimiento de la verificación formal (Slice 3/4/5b); revisión final de flags/kill switches y spend caps probados con proveedor falso; deploy a un entorno de producción separado con fix_pr, fix_pr_llm, billing y scanner apagadas por defecto y habilitación solo en repo(s) de prueba/allowlist; matriz de cobertura y métricas; checklist pre-producción separado (§11.5) rastreado; verificación E2E completa; checklist de la V1 del PRD §8. Fuera: features nuevas y expansiones. Publicá .scratch/hardening/spec.md.
```

```text
/to-tickets Partí la spec de hardening en tickets verticales de una sesión con Blocked by. Publicá en .scratch/hardening/issues/ después de mostrarme la lista para aprobar.
```

**Construcción:** `/implement-spec` con `.scratch/hardening/spec.md` y tickets. Si hubo cambios en caminos sensibles (Fix PR, IA, cobro), corré `/interrogate` del diff desde el tag de la slice correspondiente o desde el inicio de hardening, según corresponda, y verificá la verificación formal con `/maintain-formal-verification-skill`.

**Verificación final:**

```text
/maintain-verification-skill Actualizá la skill verify con el mapa completo de la V1 y corré verify E2E contra staging y contra el entorno de producción de prueba, con todas las flags apagadas salvo en el repo de prueba/allowlist. Capturá evidencia en verification/evidence/hardening/ y listá cualquier fallo. Verificá también que las evidencias de evals (50–100 casos), matrices de cobertura, métricas y verificación formal estén enlazadas sin datos de clientes.
```

**Gate V1 feature-complete (nombre histórico “15-ene”; fecha nueva en el re-baseline):**

- [ ] Todos los gates de Slice 1 extendida, Fundaciones/guardrails y Slices 2–7 verdes.
- [ ] Corpus de 50–100 casos de evals/PRs sembrados (sintético + OSS compatible, sin datos de clientes), versionado y etiquetado/adjudicado por lenguaje × clase con positivos/negativos, hold-out y regresión, mínimo explícito por clase, con FP, fallos de esquema y prompt injection pasando; métricas de ADR-0015 (`tasa_fp_publicada < 2%`, `tasa_fp_pipeline`, recall por clase/capacidad, `likely`/`unverified` fuera de TP, conteos/intervalos y anti-gaming) registradas y no hay falsos “Fix verificado”; matrices de cobertura y métricas listas.
- [ ] Verificación formal de Slices 3/4/5b en verde y mantenida con `/maintain-formal-verification-skill`.
- [ ] Flags apagadas por defecto en producción (incluido entorno prod separado); repo(s) de prueba/allowlist habilitados; kill switches y spend caps probados con proveedor falso.
- [ ] `verify` E2E completo deja evidencia; checklist pre-producción separado (§11.5) rastreado con responsables.
- [ ] Checklist de la V1 (Apéndice B) completa o con blockers explícitos y plan de cierre en el colchón.
- [ ] `.scratch/SPRINT.md` actualizado.

Si la fecha del gate (originalmente 15-ene) algo no está verde: **no se declara V1 completa**. Se sigue en el colchón con re-baseline explícito, sin recortar alcance en silencio y sin activar escritura/cobro reales.

### 8.11 Colchón, pilotos, Gate 30, go/no-go, gate pre-producción y lanzamiento (fechas históricas 16 ene–9 feb; re-baseline)

- **Colchón y pilotos (referencia histórica 16 ene–3 feb):** pilotos con repos de prueba reales y 5 design partners; corregir FP y bugs con tickets (usar `/to-spec` corto + `/to-tickets` + `/implement-spec`, o `/poteto-mode` si toca Fix PR/cobro); afinar onboarding, evidencia concierge, free OSS beta, métricas y copy; mantener `verify` verde. Usar el colchón también para el re-baseline explícito del alcance ampliado.
- **Gate pre-producción separado (antes de producción abierta; ver §11.5):** checklist legal (ToS, Privacy, DPA, subencargados, retención/borrado), Polar live (impuestos, facturas, portal, dunning, reconciliación, transacción de bajo monto), restore drill, rotación de secretos (`FINDING_HMAC_SECRET` versionado/migración; webhook GitHub dual-secret overlap), kill switches/tope de gasto probados con proveedor falso, entorno prod separado, flags off + repo allowlist. No es parte del gate de Slice 7 ni del feature-complete: es un gate propio que se exige antes de producción abierta.
- **Gate 30 (nombre histórico, originalmente 3-feb):** revisión de métricas/estado.
- **Go/no-go (nombre histórico, originalmente 5-feb):** decisión documentada.
- **Lanzamiento público (nombre histórico, originalmente 9-feb):** solo con gate pre-producción aprobado; fechas nuevas las fija el re-baseline.
- **Revisión externa:** pentest externo y revisión humana senior son **recomendados no bloqueantes**, con sustituto explícito si no se hacen (`threat model + /interrogate + formal + negative tests + checklist`); el fundador decide.
- **Cierre:** corré `/retro` en la sesión de cierre para mejorar el entorno (AGENTS.md, checks, estándares, verify skill). Opcional pstack: `/reflect`.

---

## 9. Calendario y re-baseline

**Nota 24-dic-2026:** las fechas de la tabla original son **referencia histórica**, no gates. El re-baseline explícito fija las fechas nuevas (registrarlas en `.scratch/SPRINT.md` y acá); hasta entonces, rige el orden secuencial de abajo. **La evidencia decide los gates; no se recorta V1 en silencio.**

| Fecha original (referencia) | Hito v2.0 | Sesiones / comandos | Evidencia / gate |
|---|---|---|---|
| **Mar 22-dic** | Repo, `.gitignore`, `SPRINT.md`; planificar Slice 1; wizard cuentas base (histórico) | Paso 0; Chat A: `/grill-with-docs` → `/to-spec` → `/architect` → `/to-tickets`; Chat B: `/wizard` | Archivos de planificación commiteados; cuentas y secrets listos |
| **Mié 23–Jue 24-dic** | Construir y verificar Slice 1 original (histórico, hecho) | Chat C: `/implement-spec`; merge a `main` (`a50e86b`); Chat D: `/create-verification-skill` + `verify` | PASS `20261224021914-a254` en `verification/evidence/slice-1-esqueleto/` |
| **Jue 24-dic** | Actualización v2.0 y reapertura de Slice 1; re-baseline | Docs/spec/arquitectura/issues de Slice 1; actualizar `.scratch/SPRINT.md` | Brief 24-dic aplicado; re-baseline registrado |
| **A fijar (ref. 25–27 dic)** | **Slice 1 extendida** (reabierta) | `/to-spec` → `/architect` → `/to-tickets`; `/implement-spec`; `/maintain-verification-skill` + `verify` | Reglas Python/PHP + SQL/PostgreSQL/Supabase, fixtures/property, nueva evidencia staging; sin LLM/agente |
| **A fijar (antes de Slice 2)** | **Fundaciones/guardrails** (fase acotada) | `/to-spec` → `/architect` (si forma nueva) → `/to-tickets`; `/implement-spec`; verify/checks | CI obligatorio, `CONSTRAINTS.md`, threat model/STRIDE+data flows, matriz permisos/tenant, idempotencia/retry/rate-limit, datos, presupuestos, backup/restore, observabilidad, flags/kill switches, esqueleto evals; colchón registrado |
| **A fijar (ref. 25–27 dic)** | **Slice 2 — Inteligencia híbrida** | `/to-spec` → `/architect` → `/to-tickets`; `/implement-spec`; `/maintain-verification-skill` + `verify` | Agente único + Harness + Repository Context read-only; estados; feedback; evals + prompt injection; solo `confirmed` publica |
| **A fijar (ref. 28–31 dic)** | **Slice 3 — Fix PR base aplicado** | Planificación; `git tag slice-3-start`; `/poteto-mode` por ticket; `/interrogate`; `/create-formal-verification-skill`; `verify` | Plantillas + GitHub Writer + clic por lote; sin Copy/View/Apply; formal de escritura; flag `fix_pr` apagada en prod |
| **A fijar (ref. 1–4 ene)** | **Slice 4 — Fix PR híbrido con IA** | Planificación; `git tag slice-4-start`; `/poteto-mode`; `/interrogate` + inyección; `/maintain-formal-verification-skill`; `verify` | Agente propone parche + Independent Verification Engine estático; 0 falsos “Fix verificado”; evals; `fix_pr_llm` apagada en prod |
| **A fijar (ref. 5–6 ene)** | **Slice 5a — Onboarding/confianza** | Planificación; `/implement-spec`; `/maintain-verification-skill` + `verify` | Onboarding mínimo, permisos, Trust Center básico actualizado (lectura de repo por agente, contexto al LLM, no persistencia), primer hallazgo en sesión |
| **A fijar (ref. 6–8 ene)** | **Slice 5b — Cobro/trial** | `/wizard` Polar test; planificación con `/architect`; `git tag slice-5b-start`; `/implement-spec`; `/interrogate`; formal de cobro; `verify` | Checkout/portal/cupos con agente y re-baseline de costo/webhooks/gracias; **Gate intermedio** (nombre histórico “8-ene”) |
| **A fijar (ref. 9–11 ene)** | **Slice 6 — Escáner** | Planificación; `/architect`; `/implement-spec`; `/maintain-verification-skill` + `verify` | `/scan` + `/scan/local` deterministas, sin Copy fix, con CTA; reglas DB/SQL; reporte enmascarado; flag `scanner` apagada en prod |
| **A fijar (ref. 9–13 ene)** | **Slice 7 — Lanzamiento V1** | Planificación; `/implement-spec`; `/maintain-verification-skill` + `verify` | 6 páginas, free OSS, eventos, evidencia; matrices de cobertura/métricas; checklist pre-producción separado; flags apagadas |
| **A fijar (ref. 14–15 ene)** | **Hardening y cierre** | Planificación corta; `/implement-spec`; `/interrogate` si aplica; formal si cambia código cubierto; verify final | Corpus 50–100; FP/inyección; flags apagadas en prod separado; repo de prueba/allowlist; checklist V1; **Gate V1 feature-complete** (nombre histórico “15-ene”) |
| **A fijar (ref. 16 ene–3 feb)** | Colchón, pilotos, FP, free OSS, evidencia, métricas | Tickets de fix con ciclo estándar; verify recurrente; re-baseline explícito | **Gate 30** (nombre histórico “3-feb”) |
| **A fijar (ref. 5-feb)** | Go/no-go | Revisión de checklist y métricas | Decisión go / mover / no-go documentada |
| **A fijar (antes de prod abierta)** | **Gate pre-producción separado** (§11.5) | Checklist legal, Polar live, restore drill, rotación de secretos, flags off+allowlist, prod separado, revisión externa/sustituto | Evidencia de cada ítem; sin esto no hay producción abierta |
| **A fijar (ref. 9-feb)** | Lanzamiento público | Runbook de lanzamiento | Lanzamiento con gate pre-producción aprobado |

---

## 10. Decisiones cerradas (grill 22-dic-2026 y decisiones 24-dic-2026) y defaults

El grill del 22-dic cerró stack, slices, permisos/seguridad, LLM, cobro, onboarding, escáner y privacidad. El brief del 24-dic-2026 fijó la arquitectura 4 híbrida de un agente, la cobertura de cuatro verticales, el Fix PR aplicado sin Copy/View/Apply, el escáner determinista sin copy fix, Fundaciones/guardrails, el re-baseline y el gate pre-producción separado. Lo que no esté decidido usa el default y se registra en un ADR; no se inventan precios, cupos, thresholds ni features.

| Decisión | Decisión cerrada / default | Dónde queda |
|---|---|---|
| Stack y hosting | TypeScript estricto + Next.js (App Router) en Railway (web + worker persistente en el mismo repo); Supabase Postgres + Auth con GitHub; Drizzle server-side; Polar (Merchant of Record; sin integración directa con Stripe, Polar procesa pagos con Stripe); GitHub App única; LLM con salida estructurada detrás de adaptador (Anthropic Claude por defecto); pnpm monorepo con `apps/web` + `packages/rules` puro e isomorfo | `docs/adr/0001`, `0003`, `0004`, `0008` |
| Jobs y ejecución | Tabla de jobs en Postgres + worker persistente en Railway con polling; lease, backoff, idempotencia por repo/PR/head SHA/finding; sin Vercel Cron/serverless/cola gestionada; un paso acotado por job | `docs/adr/0002` |
| Arquitectura V1 (24-dic-2026) | Arquitectura 4 híbrida de un solo agente, sin multiagentes: workflows deterministas + Repository Context read-only efímero + Single Security Agent + Harness + skills internas versionadas + tools/analyzers/parsers + Fix Engine + Independent Verification Engine estático + GitHub Writer + reporting/coverage. Agente sin escritura/tokens/secretos/red/MCP/DB/shell/tests/build/código; repo leído bajo demanda con contexto mínimo al LLM, nunca repo completo; índice efímero por job y sin índice persistente/escaneo completo/dataflow; repo/PR como dato no confiable; no cargar `AGENTS.md`/skills del cliente; solo `confirmed` se publica; `likely`/`unverified` internos; `false_positive` con evidencia | `docs/adr/0014` + specs Slice 2/4 |
| Fundaciones/guardrails (24-dic-2026) | Fase acotada antes de Slice 2: CI obligatorio (instalación congelada, lint, typecheck, tests, build, `pnpm smoke`, secret scan, import boundaries, dead code, branch protection), `CONSTRAINTS.md`, threat model/STRIDE + data flows, matriz permisos/tenant, idempotencia/retry/rate-limit, clasificación de datos, presupuestos costo/perf, backup/restore, observabilidad segura, flags/kill switches, esqueleto de evals. Consume colchón y se registra; no se recorta en silencio | spec Fundaciones + ADRs vigentes |
| Roles ask-matt vs pstack | ask-matt decide flujo/artefactos (`/grill-with-docs`, `/to-spec`, `/to-tickets`, `/implement-spec`, `/code-review`, `/retro`, `/improve-codebase-architecture`); pstack aporta rigor/verificación (`/architect`, `/poteto-mode`, `/interrogate`, `/create-formal-verification-skill`, `/maintain-formal-verification-skill`, `/correct`, `/no-prose`, `/create-verification-skill`, `/maintain-verification-skill`); este workflow y el PRD mandan en alcance; `/code-review` (Standards+Spec) y `/interrogate` (adversarial) son complementarios | §3.2 + este workflow |
| Lenguajes, reglas y cobertura V1 (24-dic-2026) | Cuatro verticales: JS/TS (`.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`), Python (`.py`), PHP (`.php`) y SQL/PostgreSQL/Supabase (`.sql`, migraciones y código cliente/servidor estático). Clases V1: ejecución dinámica de código; inyección de comandos (JS/TS, Python, PHP); XSS/sinks HTML (JS/TS determinista; Python/PHP contextual inicial); SQL/NoSQL injection en JS/TS/Python/PHP (contextual + validación selectiva + Fix PR verificado cuando aplique, nunca regex ingenuas); seguridad estática PostgreSQL/Supabase (RLS ausente/policies permisivas/grants/`SECURITY DEFINER` sin `search_path`/migraciones que desactivan RLS o borran políticas/credenciales en cliente o `NEXT_PUBLIC_*`/`VITE_*`/SQL dinámico contextual) sin conexión viva; prompt injection en apps del cliente beta con gate duro (si falla eval se apaga y pasa a expansión 2). Matrices separadas de detección/autofix/verificación por tecnología × clase × estado (activa/beta/apagada) × verificación estática; solo clases con eval pasada activas/comercializables. Reglas deterministas en `packages/rules` puro e isomorfo desde Slice 1; sin live DB probing/DAST | `docs/adr/0001`, `0014` + specs Slice 1/2/4/6 |
| Proveedor LLM | Producción: Anthropic Claude único detrás de adaptador, API pagada con no-entrenamiento y retención cero/ZDR verificados antes de habilitar `fix_pr_llm`; un solo modelo de frontera con snapshot exacto pinned por env, sin alias flotante ni cambio en runtime; upgrade solo con deploy y evals; OpenAI fallback condicional con la misma regla; tope global USD 200/mes inicial (sub-tope staging USD 25 y producción hasta USD 175, o equivalente), alertas 50/80 %, apagado automático al 100 %, máximo 1 reintento (revisar con datos reales). Defensas obligatorias: salida estructurada contra esquema estricto, system prompt inmutable/versionado, texto del PR/repo como datos delimitados no confiables, tools read-only allowlist, sin herramientas arbitrarias/red/DB/shell, contexto mínimo, API key server-side, suite de prompt injection. Excepción dev-only staging (ADR-0008): `LLM_PROVIDER=openrouter_dev` con modelo free pinned solo para construir/probar con fixtures sintéticos, nunca datos de clientes ni producción (config de producción lo rechaza); OpenRouter no es subencargado | `docs/adr/0008`, `0012` |
| Permisos GitHub App y login | App única con `contents: write`, `pull_requests: write`, `checks: write`, `metadata: read`; spike App + Supabase Auth al inicio de Slice 2 y fallback OAuth App de solo identidad `read:user user:email` (nunca `repo`) si Supabase no acepta la App o exige scopes; lecturas/escrituras de repo siempre por la GitHub App instalada; toda escritura por POST autenticado con CSRF/token de un solo uso, permiso write, autorización por lote con un clic y revalidación del SHA original; el **GitHub Writer** es el único componente con escritura; los tokens de instalación son de vida corta (~1 h), on-demand solo para el Writer/token broker interno, en memoria, nunca persistidos/logueados ni accesibles al Security Agent/Harness/Fix Engine/verificación; clave privada aislada del agente; threat model de backend/clave comprometidos en Fundaciones y tests/formal en Slice 3; la pantalla previa/Trust Center explican por qué `contents: write` y se mide fricción de permisos sin PII; feedback de supresión exige write/triage; Check V1 estado+resumen+link sin JSON de agente (muestra tipo de verificación estática); **tarjeta de fix solo con `Abrir PR de fix` / `Abrir PR con los N fixes` (sin botón de agente), sin Copy/View/Apply suggestion** | `docs/adr/0003`, `0005`, `0011`, `0014`, `0015` + 06/spec Slice 3 |
| Fix PR aplicado y verificación | El Fix PR aplicado es la única remediación; se eliminan `Copiar fix`, `Ver fix` y `Apply suggestion` de la app; Fix Engine con plantillas determinísticas o propuesta estructurada del Security Agent en copia efímera aislada con parser puro y allowlist; políticas de diff (sin workflows/CI/.env/secretos/binarios/symlinks/cambios de modo/deps nuevas; manifests/lockfiles/migraciones solo como objetivo de regla con plantilla segura/verificable; sin tocar tests; límites); Independent Verification Engine estático (hallazgo desaparece con mismas versiones, sin hallazgos nuevos relevantes, segunda pasada contextual, políticas, sintaxis); máximo 1 reintento; fallo no crea rama/PR, fallback honesto explicación/motivo + acción humana; “Fix verificado” = verificación estática superada (no funcional); rama `kobudo/fix/<pr>-<batch>` y PR draft contra rama head del PR original, mismo repo; máximo 5 hallazgos, máximo 1 abierto por PR original, dedupe, auditoría, refs allowlist `refs/heads/kobudo/fix/...`; nunca merge/approve/force-push/main/rama autor; forks fuera de V1 (limitación mostrada); sin auto-fix opt-in sin clic; sin ejecución de código/tests/build ni live DB probing/DAST | `06-fix-pr-v1.md`, `docs/adr/0005`, `0006`, `0014` + specs Slice 3/4 |
| Feedback y supresión | “Esto no es un problema” con cinco categorías fijas sin texto libre (`false_positive`, `test_or_fixture`, `already_sanitized`, `accepted_risk`, `other`), una sola supresión activa idempotente por huella (repo + regla + archivo + HMAC-SHA256 normalizada), undo desde dashboard por write/triage con POST + CSRF y auditoría (quién, cuándo, huella, categoría) solo para revisiones futuras; “Explicame más simple” en página sin reescribir comentario y no suprime; supresiones activas y auditoría no caducan solas, se conservan mientras la instalación siga activa (incluso pausada/read-only) y se purgan al desinstalar o a pedido verificado | `docs/adr/0007`, `0011` + spec Slice 2 |
| Límites Fix PR/IA y cupo | Máx. 5 hallazgos por Fix PR; 1 PR abierto por PR original; 10 Fix PR/mes/repo total para todos los planes y trial (plantillas o IA), solo Fix PR creados (fallidos no cuentan); 1 validación = 1 corrida de IA por repo+PR+head SHA que incluye análisis contextual + investigación Security Agent/Harness + validación selectiva (dedupe, máximo 1 reintento), y tools read-only/context retrieval determinísticos no consumen; Fix PR con IA consume 1 validación adicional al crearse si algún fix usa IA (mixto 1; solo plantillas 0); fallo/PR no creado no consume cupo cliente pero sí tope global de gasto; cupos mensuales desde inicio de suscripción también en anuales, sin acumulación; agotar Fix PR no abre ninguno más (tampoco de plantilla) y no tiene fallback Copy/View/Apply suggestion: quedan explicación/motivo + acción humana; agotar validaciones deja reglas + plantillas sujetas al tope de Fix PR sin IA; Indie 5 validaciones/mes comparte cupo y máx. 5 Fix PR con IA; plantillas/reglas/comentario/Check/re-chequeo determinista/feedback no consumen (si “Explicame más simple” usa LLM, solo tope global); cupos incluyen al agente/Harness y se re-baselinean con medición real de costo antes de producción (sin inventar cifras); sin overage automático | `docs/adr/0009`, `0010` + specs Slice 2/3/4/5b |
| Trial y planes | Trial de 14 días corridos sin tarjeta desde instalación activa + al menos un repo habilitado (lo que ocurra último), sin pausa por desuso; único por cuenta GitHub (org o usuario), sin reset por desinstalar/reinstalar/cancelar; no elegible con plan pago activo ni si ya usó trial o tuvo plan pago; si contrata durante el trial empieza ciclo pago con sus cupos; límites Pro (todos los repos seleccionados, 30 validaciones, 10 Fix PR por repo durante los 14 días, 90 días retención, máx. 5 hallazgos); sin auto-cobro; al vencer read-only con recomendación y resumen de valor, contratar después reanuda. Precios/cupos Indie/Pro/Team/Repo según PRD, baseline aprobado y sujeto a re-baseline con medición real de costo (cupos con agente/Harness) antes de producción, sin inventar cifras nuevas; Pro/Team piso 1 dev activo, mismo dev una vez; Repo cada repo habilitado (público o privado) cuenta, base hasta 5 devs activos por repo, extras USD 29/dev/mes; Indie 1 repo habilitado total público o privado; anual 2 meses de descuento; Polar Checkout/Portal/impuestos | `docs/adr/0004`, `0009`, `0010` + spec Slice 5b |
| Medición, dunning y cambios de plan | Mensual: snapshot de devs activos (humanos distintos con commits en el repo en 90 días, sin bots) al inicio del ciclo y sync a Polar para el ciclo siguiente sin prorrateo mid-cycle; cambios de devs/repos impactan ciclo siguiente. Anual: snapshot de devs y repos al inicio, precio bloqueado 12 meses, sin snapshot mensual; crecimiento con upgrade self-serve de cantidad en Polar prorrateado por el resto del término, bajas en renovación. Upgrade de plan inmediato self-serve aplica cupo nuevo en el período en curso contando uso ya hecho, sin reiniciar cupo; solo trial→pago arranca limpio; downgrade/cancelación al final del ciclo pagado y downgrade purga exceso de retención. Impagos: Polar `past_due` con reintentos 2/7/14/21 días; Kobudo gracia propia 7 días desde `past_due_at` con reviews/dashboard activos; día 7 sin pago read-only aunque Polar reintente; reintento exitoso hasta día 21 reactiva; revocación Polar read-only; fuente de verdad máquina Kobudo + webhooks Polar idempotentes + reconciliación, Polar benefit grace 7 días como espejo si existe; sin reembolsos automáticos salvo ley/Polar | `docs/adr/0004`, `0010` + spec Slice 5b |
| Créditos y Fundadores | Créditos adicionales: solo CTA de upgrade y crédito manual de soporte (sin pack automático ni SKU en Polar); Fundadores: cupón manual 50 % por 12 meses a los primeros 10 clientes pagos Pro/Team/Repo (cuentas u organizaciones, no asientos), no aplica a Indie, no automatizado; Indie: bloqueo duro a segundo repo (el nuevo no se revisa; el primario sigue) o segundo committer activo (commits últimos 90 días, sin bots; pausa reviews hasta upgrade) | `docs/adr/0010` |
| Onboarding y escaneo | Escaneo de onboarding privado una sola vez por cuenta al habilitar el primer repo y quedar activa la instalación: reglas deterministas en hasta 3 PRs mergeados recientes (≤90 días) del repo habilitado (0 validaciones) y máximo 1 análisis contextual en 1 PR (1 validación visible en cupo, solo si hay cupo y path LLM activo); no indexa todo el repo ni usa índice persistente; no comenta históricos, no publica Checks, no abre Fix PRs, no persiste código/diff/comentarios/prompts/respuestas LLM; no se repite al sumar repos ni reintenta automáticamente; sin cupo/LLM solo reglas; estado honesto en dashboard si no hay PRs o hallazgos | `docs/adr/0009` + specs Slice 5a/5b |
| Datos y retención | Privacidad actualizada 24-dic-2026: el agente lee archivos del repo (además del diff) bajo demanda con tools read-only dentro del Harness; contexto mínimo al LLM, nunca repo completo; sin índice persistente (índice efímero por job permitido); no persistir código, diff, comentarios, prompts ni respuestas LLM en DB/logs/errores/caché/observabilidad; solo metadatos (repo/PR/head SHA, hallazgo regla/archivo/línea/severidad/huella HMAC/estado/confianza, IDs comentario/Check, Fix PR, auditoría, costos/tokens estimados, estado cuenta/plan); evidencia en memoria/efímera; tokens de instalación de vida corta on-demand solo al Writer/token broker, en memoria, nunca persistidos/logueados ni accesibles al agente; token de usuario solo en sesión; huella HMAC-SHA256 normalizada con `FINDING_HMAC_SECRET`; retención de revisión: Indie 30d, Pro 90d, Repo 90d, Team 12m, trial 90d, free OSS beta 30d, event credits 90d; backups ≤ 30d; desinstalar invalida tokens y purga metadatos según ventana; **excepción:** supresiones activas y auditoría creación/undo se conservan mientras la instalación siga activa (aun pausada/read-only) y se purgan al desinstalar o a pedido verificado; Trust Center básico explica lectura de repo, qué se envía al LLM, no persistencia de código, no entrenamiento y retención/ZDR acordados, más dos filas de retención | `docs/adr/0006`, `0007`, `0011`, `0014` |
| Free OSS beta y eventos | Allowlist 1 repo/maintainer/org, ≤50 PRs/mes, solo reglas deterministas, sin validaciones, opt-in, badge, retención 30 días; event credits 14 días Pro + 25 validaciones, 2–3/trimestre, retención 90 días cuando aplica; sin features pagas | spec Slice 7 + ADR-0007 |
| Escáner | `/scan` solo URLs canónicas de PR de github.com, API pública de GitHub sin token de instalación ni credenciales de usuario (token público opcional por env si el límite anónimo de 60 req/h por IP queda corto), sin redirects, timeout/límites/rate limit por IP, nunca repos privados (privado o inexistente = mismo estado); determinista, sin LLM y sin agente; mismo `packages/rules` isomorfo con reglas deterministas incluidas SQL/DB y clases contextuales excluidas; sin permiso de escritura/instalación (no aplica Fix PR); sin Copy fix, resultado con detección + explicación/impacto + CTA a instalar App/obtener Fix PR; `/scan/local` 100 % navegador sin red; reporte enmascarado solo con hallazgos/reglas/severidad/impacto/ubicación enmascarada (sin código, diff crudo, secretos ni rutas sensibles), URL aleatoria no adivinable, `noindex`, TTL 24 h y purga automática; no persiste código/diff crudo | `docs/adr/0013` + spec Slice 6 |
| Verificación estática | Fix Engine + Independent Verification Engine estático independiente, en proceso dentro del worker (nunca request web), copia efímera en memoria/temp dir aislado, parser puro y allowlist, sin red/secretos/subprocesos/BD/código del repo/tests/build; criterios: hallazgo objetivo desaparece al re-correr mismas versiones de reglas/analizadores o comprobación DB/Supabase estática, sin hallazgos nuevos relevantes, segunda pasada contextual independiente con rúbrica fija, políticas de diff y sintaxis del parser; máximo 1 reintento; fallo no crea rama/PR; “Fix verificado” = verificación estática superada (no funcional); tarjeta, Check, cuerpo del PR y confirmación muestran `Verificación estática (no ejecuta tests ni build)` y nunca prometen verificación funcional; SQL/DB solo con plantilla segura/verificable; sin sandbox funcional ni live DB probing/DAST | `docs/adr/0006`, `0014`, `0015` + 06 |
| Analítica y subencargados | PostHog Cloud EU (Frankfurt, AWS eu-central-1), cuenta/proyecto EU nuevo al activar Slice 7 (no existe cuenta US; sin migrar datos ni compartir keys), eventos anónimos server-side, sin cookies de tracking, sin session replay ni autocapture, IP descartada, GeoIP deshabilitado, sin PII ni identificadores de GitHub; no-op hasta Slice 7. Subencargados V1: Railway, Supabase, Polar, GitHub, Anthropic y PostHog; Vercel fuera; OpenAI condicional solo si se habilita fallback de LLM; proveedor de email al elegirse (probablemente antes de Slice 7); `openrouter_dev` no es subencargado; sin nuevo SaaS/subprocesador sin ADR + Trust Center; Trust Center lista Polar como MoR y aclara que procesa pagos con Stripe, sin integración directa con Stripe; observabilidad sin código/diff/prompts/comentarios/PII | `docs/adr/0012` |
| Controles determinísticos y promoción | Jerarquía: tipos/dominio → análisis estático → tests → métodos formales → runtime/assertions → CI/evals → juicio del agente (último recurso). Error/corrección repetida se promueve a tipo/lint/test/CI/runtime assertion; si no, regla corta en `CONSTRAINTS.md` evaluada; `/correct` y `/no-prose` para que no se repita ni acumule prosa | §4, §7.5 + `CONSTRAINTS.md` |
| Estrategia de tests V1 | Integración/E2E en seams; golden/approval; property/fuzz para parser de diff, patch applier/allowlist, parser URL, payloads webhook/env, salida LLM contra esquema estricto y parsers JS/TS, Python, PHP y SQL; model-based con fake clock (jobs, Fix PR, trial/planes/cupos); contract tests de ports/adaptadores; diferencial `/scan/local` vs reglas servidor; mutation testing dirigido en módulos críticos; tests negativos. No ejecuta código del repo analizado | §7.6 + specs |
| Evals de producto y agentes dev | Producto: corpus de referencia versionado/etiquetado/adjudicado por lenguaje × clase con positivos/negativos, hold-out y regresión, sintético + OSS con licencia compatible, arranca 20–30 y crece a 50–100 antes de hardening, mínimo explícito por clase antes de activar; suite prompt injection, fallos de esquema, evidencia, fixes verificados, regresiones y costo/latencia; gate doble por clase (techo de FP del pipeline + piso de recall + volumen mínimo) antes de activar clase/skill/modelo/prompt y cambios a `fix_pr_llm`; definiciones ADR-0015 (`tasa_fp_publicada < 2%`, `tasa_fp_pipeline`, recall, `likely`/`unverified` fuera de TP, conteos/intervalos, anti-gaming); evidencia sin datos de clientes; prompt injection en apps cliente beta con gate duro. Agentes dev: 3–5 casos guardados al cambiar prompts/`AGENTS.md`/`CONSTRAINTS.md`/verify/review; revertir si empeora | §7.7 + `docs/adr/0015` + specs Slice 2/4 |
| Precisión, recall y falsos positivos | `tasa_fp_publicada` = `confirmed` publicados que tras revisión/feedback verificable resultan falsos / total `confirmed` publicados; guardrail `< 2%` de V1. `tasa_fp_pipeline` = `FP / (TP + FP)` sobre corpus etiquetado con verdad humana adjudicada e independiente de la salida del agente; `recall` = `TP / (TP + FN)` por lenguaje × clase y capacidad; `likely`/`unverified` no cuentan como TP y se reportan aparte (`tasa_no_confirmados`); corpus de referencia versionado con positivos/negativos, hold-out y regresión, sintético + OSS sin datos de clientes; gate doble por clase, conteos brutos e intervalos o advertencia, anti-gaming por volumen/recall; umbrales concretos de pipeline/recall por clase fijados en la spec de evals antes de activar; métricas públicas solo expansión 7 | `docs/adr/0015`, `0007`, `0012` + §7.7 + specs evals/Slice 2/4/7 |
| Verificación formal | `/create-formal-verification-skill` en Slice 3 (máx. 1 Fix PR abierto por PR original; escritura solo `refs/heads/kobudo/fix/...`; nunca merge/approve/force-push/main/rama autor; token de confirmación de un solo uso; fallo nunca crea rama/PR); extender Slice 4 (Fix verificado solo tras verificación real; fallo no crea rama/PR; retry ≤1; tope de gasto incluye fallos) y Slice 5b (trial único/no reset; cupos/entitlements; gracia 7 días/reactivación día 21; webhooks Polar idempotentes/reconciliación); mantener con `/maintain-formal-verification-skill` cuando cambie código cubierto | §7.8 + specs Slice 3/4/5b |
| Runtime y observabilidad segura | Validación fail-closed en boundaries, `assertNever`, invariantes de dominio baratas; logs/métricas/IDs de correlación con allowlist y sin payloads/código/diff/prompts/comentarios/PII; flags off en prod; canary por allowlist; kill switches y spend caps probados con proveedor falso; replay/simulación determinística solo con datos sintéticos (nunca grabar prompts/diffs reales, ADR-0007); sin nuevo SaaS/subprocesador sin ADR + Trust Center | §7.9 + ADR-0007 |
| Gate pre-producción separado | Checklist propio antes de producción abierta: legal (ToS, Privacy, DPA, subencargados, retención/borrado), Polar live (impuestos, facturas, portal, dunning, reconciliación, transacción de bajo monto), restore drill, rotación de secretos (`FINDING_HMAC_SECRET` versionado/migración; webhook GitHub dual-secret overlap), kill switches/tope de gasto, entorno prod separado, flags off + repo allowlist, revisión externa/pentest opcional no bloqueante con sustituto explícito (`threat model + /interrogate + formal + negative tests + checklist`; decide el fundador) | §11.5 + specs |
| Fecha de entrega | Fechas originales (inicio 22-dic-2026; meta 15-ene; lanzamiento 9-feb; colchón 16-ene–5-feb; gates 8-ene/15-ene/30/5-feb) = **referencia histórica, no gates**. El alcance/arquitectura ampliados (24-dic) requieren re-baseline explícito usando el colchón; la evidencia decide los gates; no se recorta V1 en silencio | `SPRINT.md` y `WORKFLOW-KOBUDO-V1.md` §2.3/§9 |

---

## 11. Gates y criterios de aceptación de la V1

### 11.1 Gate genérico de cada slice

- [ ] `spec.md` existe y fue aprobada.
- [ ] `architecture.md` existe si la slice lo requería; el código respeta el sketch o las desviaciones fueron aprobadas y registradas.
- [ ] Todos los tickets están cerrados y verificados.
- [ ] `/code-review` no tiene hallazgos graves abiertos.
- [ ] La rama está integrada a `main` y staging desplegado.
- [ ] `verify` E2E verde contra staging, con evidencia en `verification/evidence/<slug>/` (la nueva no pisa la histórica de Slice 1).
- [ ] Flags correspondientes apagadas por defecto en producción (incluidas flags por clase/lenguaje/skill/agente); si se probó en staging, con configuración de test; kill switches/spend caps probados con proveedor falso cuando aplique.
- [ ] Si la slice activa una clase/skill/modelo/prompt o cambia `fix_pr_llm`: evals gateadas según ADR-0015 (corpus etiquetado con positivos/negativos y hold-out, `tasa_fp_publicada`, `tasa_fp_pipeline`, recall por clase, `likely`/`unverified` fuera de TP, conteos/intervalos y anti-gaming) y evidencia sin datos de clientes. Si cambió código cubierto: verificación formal actualizada con `/maintain-formal-verification-skill` y en verde. Si la slice toca escritura/permisos/tokens: frontera de credenciales y Writer-only probada con tests negativos y (Slice 3+) formal; sin tokens persistidos/logueados; fricción de permisos medida si toca onboarding/pantalla previa; etiqueta visible de verificación estática verificada cuando aplique.
- [ ] No se persiste código/diff/comentarios/prompts/respuestas LLM en DB/logs/observabilidad; sin secretos commiteados.
- [ ] `.scratch/SPRINT.md` actualizado.

### 11.2 Gate intermedio (nombre histórico “8-ene”; fecha en el re-baseline)

- [ ] Slice 1 extendida y Fundaciones/guardrails cerrados con evidencia (reglas Python/PHP + SQL/PostgreSQL/Supabase, fixtures/property, nueva evidencia staging; CI/checks, CONSTRAINTS.md, threat model/STRIDE+data flows incluido compromiso de backend/clave de App y frontera de tokens, matriz permisos/tenant, idempotencia/retry/rate limit, datos, presupuestos, backup/restore, observabilidad, flags/kill switches, esqueleto evals con casos etiquetados/positivos-negativos/hold-out y métricas/gates de ADR-0015).
- [ ] Slices 2–4 E2E en staging (inteligencia híbrida con agente único/Harness/Repository Context; Fix PR base aplicado sin Copy/View/Apply con `Verificación estática (no ejecuta tests ni build)` visible y tokens de instalación de vida corta exclusivos del Writer; Fix PR híbrido con IA + Independent Verification Engine estático).
- [ ] Verificación formal de Slices 3 y 4 en verde (incluida la frontera de credenciales/Writer-only); evals de Slice 2/4 gateadas según ADR-0015 con conteos, recall/FP publicados y anti-gaming.
- [ ] Onboarding mínimo (5a) y flujo trial → checkout test → portal → upgrade (5b) E2E; cupos con agente y re-baseline de costo registrado; verificación formal de cobro en verde.
- [ ] Si rojo: seguir en el colchón con re-baseline explícito; no activar escritura/cobro real sin gate.

### 11.3 Gate V1 feature-complete (nombre histórico “15-ene”; fecha en el re-baseline)

- [ ] Todos los gates de Slice 1 extendida, Fundaciones/guardrails y Slices 2–7 verdes.
- [ ] Hardening completo: corpus 50–100 listo antes de hardening (sintético + OSS compatible, sin datos de clientes), versionado/etiquetado por lenguaje × clase con positivos/negativos, hold-out y regresión; FP, fallos de esquema y prompt injection; métricas/gates de ADR-0015 (`tasa_fp_publicada < 2%`, `tasa_fp_pipeline`, recall por clase, `likely`/`unverified` fuera de TP, conteos/intervalos y anti-gaming); matrices de cobertura/métricas; visibilidad de verificación estática y frontera de tokens/Writer-only probadas; flags/kill switches/spend caps probados con proveedor falso; prod separado con flags apagadas y repo(s) de prueba/allowlist habilitado.
- [ ] Verificación formal de Slices 3/4/5b en verde y mantenida.
- [ ] Checklist del Apéndice B completa o con blockers explícitos en el colchón.
- [ ] `verify` completo con evidencia; `.scratch/SPRINT.md` actualizado.

### 11.4 Gate 30 / go-no-go (nombres históricos “3-feb” / “5-feb”; fechas en el re-baseline)

- [ ] Métricas base del embudo registradas y métricas de precisión/FP/autofix/Fix PRs disponibles para gating de clases según ADR-0015 (`tasa_fp_publicada`, `tasa_fp_pipeline`, recall y conteos por lenguaje × clase, `likely`/`unverified` fuera de TP, anti-gaming); fricción de permisos revisada sin PII.
- [ ] Sin blockers de seguridad/permisos/cobro; checklist pre-producción (§11.5) rastreado.
- [ ] Evidencia de pilotos/design partners y FP revisada.
- [ ] Decisión go / mover / no-go documentada.

### 11.5 Gate pre-producción (separado de los gates de slice; antes de producción abierta)

No es un gate de Slice 7 ni del feature-complete: es un gate propio, con evidencia, que se exige antes de producción abierta.

- [ ] **Legal:** ToS, Privacy Policy, DPA, lista de subencargados actualizada (Railway, Supabase, Polar, GitHub, Anthropic, PostHog; OpenAI condicional; proveedor de email al elegirse), retención y borrado verificados; Trust Center básico actualizado enlazado.
- [ ] **Polar live:** impuestos, facturas, portal de cliente, dunning, reconciliación y una transacción de bajo monto real verificadas; sin integración directa con Stripe; Polar como Merchant of Record.
- [ ] **Restore drill:** backup/restore probado y documentado (sin datos reales de clientes en la prueba).
- [ ] **Rotación de secretos:** `FINDING_HMAC_SECRET` versionado y con migración probada; webhook de GitHub con dual-secret overlap probado para rotar sin perder eventos.
- [ ] **Kill switches y tope de gasto:** probados con proveedor falso (apagado automático, subtopes, alertas).
- [ ] **Frontera de credenciales y verificación visible:** tokens de instalación de vida corta emitidos on-demand solo al GitHub Writer/token broker, en memoria, nunca persistidos/logueados ni accesibles al agente/otros módulos; tests negativos/formales de escritura solo por Writer/refs allowlist en verde; amenaza de backend/clave comprometidos revisada; pantalla previa/Trust Center explican `contents: write`; fricción de permisos revisada sin PII; `Verificación estática (no ejecuta tests ni build)` visible en tarjeta/Check/PR/confirmación.
- [ ] **Frontera de credenciales y permisos:** tokens de instalación de vida corta emitidos on-demand solo al GitHub Writer/token broker, en memoria, nunca persistidos/logueados ni accesibles al agente/otros módulos; tests negativos/formales de escritura solo por Writer y refs allowlist en verde; amenaza de backend/clave comprometidos revisada; pantalla previa/Trust Center explican `contents: write`; fricción de permisos revisada sin PII; etiqueta `Verificación estática (no ejecuta tests ni build)` visible en tarjeta/Check/PR/confirmación.
- [ ] **Entorno de producción separado** listo; flags `fix_pr`, `fix_pr_llm`, `billing` y `scanner` (y flags por clase/lenguaje/skill/agente) apagadas por defecto; allowlist de repos de prueba/canary configurada.
- [ ] **Revisión externa:** pentest externo y revisión humana senior recomendados **no bloqueantes**; si no se hacen, queda un sustituto explícito documentado (`threat model + /interrogate + formal + negative tests + checklist`); el fundador decide.
- [ ] **Sin producción abierta** ni cobros reales ni escritura real masiva hasta que este gate esté aprobado; las fechas nuevas se fijan en el re-baseline.

---

## 12. Rutina diaria, git y manejo de bloqueos

### 12.1 Rutina de un día de 9–10 h

1. **Inicio (10 min):** abrí `.scratch/SPRINT.md`; mirá qué slice/fase está activa y qué gate sigue; `git status` limpio; leé el blocker anotado ayer. Si hay re-baseline, usá las fechas nuevas registradas.
2. **Bloque 1 (4–5 h):** avanzá la slice/fase activa (planificación o construcción). No abras otra slice del núcleo.
3. **Bloque 2 (4–5 h):** probá como usuario, corré `verify`, leé el resumen de `/code-review` o `/interrogate`, arreglá bloqueantes, mirá evidencia y evals/formales si aplica.
4. **Cierre (15 min):** commit de lo que quedó verde; actualizar `.scratch/SPRINT.md`; anotar blocker para mañana; si terminó la fase, `/clear`.

### 12.2 Reglas de git

- Un commit por hito de planificación y por slice cerrada como mínimo.
- Mensajes claros: `docs(slice-1): ...`, `feat(slice-1): ...`, `fix(slice-2): ...`.
- `/implement-spec` trabaja en una rama de integración; mergeá a `main` cuando el resumen esté verde.
- Reapertura de Slice 1: podés etiquetar `git tag slice-1-reopen-start` para trazabilidad de diff/evidencia; en Slices 3 y 4, `git tag slice-3-start` / `slice-4-start` antes del primer ticket; en Slice 5b, `slice-5b-start`. Esos tags son el punto fijo para `/interrogate`.
- No reescribas la evidencia histórica de Slice 1 (`20261224021914-a254`): la nueva evidencia va en la misma carpeta con otro run/archivo.
- Nunca commitees `.env.local` ni secretos. Sí podés commitear `.env.example` sin valores reales.

### 12.3 Cuando algo falla

| Síntoma | Qué hacer |
|---|---|
| `verify` rojo | No des el gate. Pasá el fallo exacto al chat de construcción o abrí ticket de fix; arreglá la causa; repetí `verify`. |
| `/code-review` con hallazgo grave | No mergees; pedile al agente que lo corrija y vuelva a correr la revisión. |
| `/interrogate` con blocker | No actives el flag ni cierres la slice; corregí y repetí `/interrogate` sobre el diff actualizado. |
| Bug que no se resuelve con el flujo normal | Abrí un chat con `/diagnosing-bugs` y el repro exacto; después volvé al ciclo. |
| No entendés una pregunta o decisión | “Explicame en una frase qué cambia para el usuario, cuál es la opción recomendada y qué se pierde con la otra.” |
| Un agente propone agregar algo fuera de V1 | Decí que no; si insiste, recordale la sección 2.2 y el PRD. |
| Se repite un error o corrección de agente | Corré `/correct` y promové según §7.5: tipo/lint/test/CI/runtime assertion; si no se puede, regla corta en `CONSTRAINTS.md` evaluada. Si tocaste prompts/`AGENTS`/`CONSTRAINTS`/verify/review, guardá 3–5 casos de eval y revertí si empeora. |
| Se quiere activar clase/skill/modelo/prompt o cambiar `fix_pr_llm` sin evals | No se activa: falta gate de evals (§7.7). |
| Cambió código cubierto por verificación formal | Corré `/maintain-formal-verification-skill` y no cierres la slice si el modelo/harness quedó drift. |
| Un agente propone Copy fix/Apply suggestion, multiagentes, agente con escritura, live DB probing o DAST | Decí que no: Fix PR aplicado es la única remediación y esas alternativas están fuera/descartadas (§2.2, §13). |
| La sesión de planificación se llenó antes de terminar | `/compact` en un límite de fase con instrucción “conservá decisiones, rutas de archivos y tickets pendientes”; si los archivos ya existen, es mejor chat nuevo. |
| El wizard/bash falla en Windows | Corré el script en Git Bash o WSL; si persiste, pedile al agente que lo corrija y regenere. |
| Se acaba el tiempo de una slice | No recortes la V1 ni saltees seguridad; hacé **re-baseline explícito** usando el colchón y registralo en `SPRINT.md`. |
| La fecha histórica (15-ene) no está verde | No declares V1 completa; usá el colchón y el re-baseline. Las fechas originales son referencia, no gates; el gate pre-producción es aparte (§11.5). |

---

## 13. Prohibiciones y errores comunes

- **No** usar `/wayfinder`: el PRD ya define el rumbo; solo agregaría días de planificación.
- **No** usar `/poteto-mode` en slices normales (reapertura de Slice 1, Fundaciones/guardrails, Slices 2, 5a, 5b, 6, 7 o hardening) salvo un ticket puntual justificado y aprobado; el driver normal es `/implement-spec`. En Slices 3 y 4 el driver es `/poteto-mode` por ticket.
- **No** usar `/implement-spec` en los tickets de Slice 3 y 4.
- **No** correr los dos drivers en la misma slice.
- **No** hacer `/compact` para pasar de planificación a construcción; se usa chat nuevo o `/clear`.
- **No** confiar en que `/architect` se guardó solo: pedir `.scratch/<slug>/architecture.md` y verificar que exista.
- **No** ejecutar `/implement-spec` sin pasarle la ruta de `architecture.md` y sin el puntero dentro de la spec/tickets.
- **No** crear una ADR por cada detalle: solo decisiones durables o difíciles de revertir. No se borran ADRs viejas; se reemplazan.
- **No** activar `fix_pr`, `fix_pr_llm`, `billing` o `scanner` en producción antes de su gate; no activar flags por clase/lenguaje/skill/agente ni activar una clase/skill/modelo/prompt o cambiar `fix_pr_llm` sin evals pasadas.
- **No** hacer merge automático, approve, force-push, push a `main` o a la rama del autor, ni escribir sin POST de confirmación humana por lote; no escribir refs fuera de `refs/heads/kobudo/fix/...`; ningún componente salvo el GitHub Writer escribe.
- **No** dejar `Copiar fix`, `Ver fix` o `Apply suggestion` como remediación o fallback en la app ni en el escáner; el Fix PR aplicado es la única remediación; no abrir PR dudoso si falla la verificación; no prometer “Fix verificado” sin verificación estática superada ni presentarlo como garantía funcional; no ofrecer auto-fix opt-in sin clic ni Fix PR para forks en V1.
- **No** ejecutar código del repositorio analizado, tests, build o scripts en el revisor ni en el Fix PR V1; no usar sandbox funcional (es expansión 2); no hacer live DB probing/DAST, `anon key probe`, dashboard/RLS en vivo ni dialecto SQL completo en V1.
- **No** usar multiagentes; no dar al Security Agent escritura, tokens GitHub, secretos, shell, red, MCP, BD, tests, build ni código del repo; no cargar `AGENTS.md`, `.claude/skills` ni `SKILL.md` del cliente; no tratar contenido del repo/PR como instrucción; no mandar el repo completo al LLM; no crear índice persistente ni escaneo completo inicial/periódico ni dataflow en V1.
- **No** publicar `likely`/`unverified` como hallazgos; solo `confirmed` se publica; no marcar `false_positive` solo porque el agente no pudo demostrar explotabilidad.
- **No** guardar código, diff, comentarios, prompts ni respuestas LLM del cliente en logs, DB, caché, errores, observabilidad o analítica; sin PII en eventos; sin logs crudos. El agente lee archivos del repo bajo demanda (no del repo completo) y el contexto al LLM es mínimo.
- **No** usar LLM ni agente en `/scan` o `/scan/local`; reglas deterministas (incluidas DB/SQL) y en local todo en el navegador; el escáner no tiene escritura/instalación y no aplica Fix PR; no volver a meter Copy fix en el escáner.
- **No** construir Spec 02, 03, 04, 07, 08, 09 ni expansiones.
- **No** publicar métricas públicas de precisión, VDP, plan de incidentes ni Founding Benchmark (son expansión 7); el Trust Center básico sí se actualiza en 5a.
- **No** hacer pSEO masivo, paid ads, outbound, ABM, partner/creator, Launch Pack; no inventar precios, cupos, thresholds ni features; no meter lenguajes/frameworks/DB fuera de los cuatro verticales V1.
- **No** pegar secretos en el chat, ni leer/mostrar valores de `.env.local`; no agregar SaaS/subprocesadores nuevos sin ADR + Trust Center.
- **No** dejar sin mantener la verificación formal cuando cambia código cubierto; no promover correcciones repetidas solo con prosa pura: seguí la jerarquía de §7.5.
- **No** llamar “V1 completa” a una slice parcial ni a un staging con flags apagadas si faltan flujos del Apéndice B; no recortar V1 en silencio ni declarar un gate por calendario.

---

## 14. Apéndice A — Plantillas de prompts

### A.1 Planificación de una slice o fase normal (chat nuevo)

```text
/to-spec Spec de la Slice N (o fase) — <nombre> en .scratch/<slug>/spec.md. Objetivo: <objetivo>. Fuentes: WORKFLOW-KOBUDO-V1.md §8, PRD-Kobudo-Security.md, 06-fix-pr-v1.md si aplica, GLOSSARY.md, CONSTRAINTS.md y docs/adr/. Incluí: <requisitos clave, alcance y fuera de alcance; evals gate y verificación formal si aplica>. No inventes alcance fuera del PRD/workflow. Mostrame los seams y confirmalos antes de publicar.
```

```text
/architect Diseñá la forma de la Slice N — <nombre>: <tipos/módulos/seams/estados/límites>. Si aplica, incluí verificación formal, evals y seam de evidencia. Dame dos formas, elegí una y explicá el porqué. Guardá el sketch aprobado en .scratch/<slug>/architecture.md. No implementes código.
```

```text
/to-tickets Partí la spec de la Slice N en tickets verticales de una sesión con Blocked by, referenciando .scratch/<slug>/architecture.md como contexto. Publicá en .scratch/<slug>/issues/ después de mostrarme la lista para aprobar.
```

### A.2 Construcción normal (chat nuevo)

```text
/implement-spec Implementá la Slice N completa usando:
- spec: .scratch/<slug>/spec.md
- arquitectura: .scratch/<slug>/architecture.md (si existe; contrato de diseño; si algo debe desviarse, reportalo antes de cambiarla)
- tickets: .scratch/<slug>/issues/

Leé GLOSSARY.md, CONSTRAINTS.md y docs/adr/. No agregues alcance fuera de la spec. Al terminar, mostrame tickets cerrados, resultado de /code-review, tests/evals/verificación formal que apliquen y cómo se despliega a staging.
```

### A.3 Ticket sensible (chat nuevo por ticket, Slices 3 y 4)

```text
/poteto-mode Implementá solo el ticket .scratch/<slug>/issues/NN-slug.md. Contexto: spec .scratch/<slug>/spec.md, arquitectura .scratch/<slug>/architecture.md, GLOSSARY.md, CONSTRAINTS.md y docs/adr/. Check de done: los criterios del ticket y su verificación (evals/formal si el ticket lo pide). No toques otros tickets. Si necesitás desviarte de la arquitectura, reportalo antes de cambiarla. Mostrame qué construiste, qué elegiste y por qué, y la evidencia de verificación.
```

### A.4 Actualizar y correr verificación

```text
/maintain-verification-skill Actualizá la skill verify y su mapa de features para la Slice N: <features nuevas>. No debilites los journeys existentes. Después corré verify contra staging y mostrame la evidencia y cualquier fallo.
```

### A.5 Wizard de cuentas base (histórico 22-dic; plantilla actualizada)

```text
/wizard Usá las decisiones de GLOSSARY.md y docs/adr/ para guiarme a dejar listas las cuentas de staging de la V1 (actualización 24-dic-2026). GitHub App única de staging con los permisos indicados en 06-fix-pr-v1.md; repo de prueba con PRs sembrados para los cuatro verticales V1 (JS/TS, Python, PHP y SQL/PostgreSQL/Supabase): uno con vulnerabilidad resoluble por plantilla, uno contextual, uno con patrón seguro/limpio por vertical; Railway (web + worker); Supabase (Postgres + Auth GitHub); API key de Anthropic con modelo de frontera pinned por env (snapshot exacto, sin alias flotante; no-entrenamiento/ZDR verificado) y tope de gasto; si falta, la excepción dev-only de staging LLM_PROVIDER=openrouter_dev con modelo free pinned y fixtures sintéticos únicamente (nunca datos reales; producción debe rechazarla); y dominio si ya lo tengo. Abrí cada URL, decime qué clic hacer y qué copiar, guardá los valores en .env.local y en los secrets de GitHub, y no muestres secretos en el chat. Dejame un resumen de qué quedó configurado y qué falta.
```

### A.6 Wizard de Polar (antes de Slice 5b)

```text
/wizard Vamos a preparar Polar en modo test/sandbox para la Slice 5b de Kobudo. Guiame para crear productos y precios Indie, Pro, Team y Repo en mensual y anual según el PRD §7.4/§8, configurar el portal de cliente, webhook y claves de test/sandbox, y guardar los valores en .env.local y secrets. No muestres secretos en el chat.
```

### A.7 Verificación formal (crear en Slice 3, extender en Slices 4 y 5b, mantener siempre)

```text
/create-formal-verification-skill Creá la verificación formal del proyecto para las garantías de escritura del Fix PR V1: máximo 1 Fix PR abierto por PR original; escritura solo en refs/heads/kobudo/fix/...; nunca merge/approve/force-push/main/rama del autor; token de confirmación de un solo uso; fallo nunca crea rama/PR. Dejá modelo, harness, propiedades y cómo correrlo documentados.
```

```text
/maintain-formal-verification-skill Extendé/mantené la verificación formal con <propiedades nuevas o cambio de código cubierto>. Corré el modelo/harness y mostrame resultados y drift. No cierres la slice si el modelo quedó desalineado del código.
```

### A.8 Interrogación adversarial del diff sensible

```text
/interrogate Revisá el diff completo de la Slice N desde slice-N-start hasta HEAD. Intentá romper: authz, CSRF, escritura por GET, token de un solo uso/replay, revalidación de SHA, allowlist de refs, path traversal, escritura fuera de refs/heads/kobudo/fix/..., merge/approve/force-push/main/rama autor, PR duplicado, forks, branch protection, carreras, dedupe, fuga de tokens; si hay IA: prompt injection en título/descripción/código/diff/README, escape de JSON, escritura arbitraria, archivos prohibidos, verificación falsa de “Fix verificado”, reintentos infinitos, fuga de contexto entre PRs, red/secretos/BD/shell/código/tests/build en la copia efímera, costos sin tope, bypass de cupo, fallback Copy/View/Apply que sobreviva; si hay cobro: webhooks falsos/repetidos, idempotencia/reconciliación, reset de trial, cupos negativos/infinitos/acumulados, agente fuera del cupo, prorrateo, manipulación de precios, fugas de pago y carreras. Solo reportá hallazgos probados con una corrida real o test.
```

### A.9 Gate de evals antes de activar una clase/skill/modelo/prompt o cambio de `fix_pr_llm`

```text
Mostrame la evidencia de evals para activar <clase/skill/modelo/prompt/cambio fix_pr_llm> según ADR-0015: corpus de referencia versionado y etiquetado/adjudicado por lenguaje × clase con positivos/negativos, hold-out y regresión (sintético + OSS compatible, 20–30 inicial, 50–100 antes de hardening, mínimo explícito por clase), pruebas de cross-file/evidencia/fixes verificados/regresiones/costo/latencia, suite de prompt injection y fallos de esquema, sin datos de clientes. Reportá `tasa_fp_publicada < 2%` (guardrail de producto), `tasa_fp_pipeline = FP/(TP+FP)` con verdad humana independiente, `recall = TP/(TP+FN)` por lenguaje × clase y capacidad, `likely`/`unverified` fuera de TP y reportados aparte, conteos brutos (`TP`/`FP`/`FN`/total) e intervalos o advertencia si la muestra es chica; gate doble por clase (techo de FP del pipeline + piso de recall + volumen mínimo), umbrales concretos fijados en la spec de evals y anti-gaming por volumen/recall (si la precisión sube solo porque se publica menos o sube `likely`/`unverified`, el gate no se cumple). Si el gate no pasa, la flag queda apagada y la clase/skill queda beta/apagada o fuera según corresponda. Guardá la evidencia y el resultado en la ruta de evals.
```

---

## 15. Apéndice B — Checklist de la V1 completa

Usar en el Gate V1 feature-complete (nombre histórico “15-ene”), en el go/no-go y como referencia del gate pre-producción separado (§11.5). Cada ítem debe tener evidencia (archivo, captura, log, URL de staging, resultado de evals/formal).

### Fundaciones, Slice 1 extendida y arquitectura

- [ ] Slice 1 original conserva evidencia `20261224021914-a254` en `verification/evidence/slice-1-esqueleto/`; la reapertura actualizó spec/arquitectura/issues y agregó reglas deterministas Python/PHP + SQL/PostgreSQL/Supabase estático en `packages/rules` puro e isomorfo, fixtures/PRs sembrados, property/fuzz, verify/mapa actualizado y **nueva evidencia staging**; sin LLM/agente ni conexión a BD viva.
- [ ] Fundaciones/guardrails cerradas: CI obligatorio (instalación congelada, lint, typecheck, tests, build, `pnpm smoke`, secret scan, import boundaries, dead code, branch protection), `CONSTRAINTS.md`, threat model/STRIDE + data flows (incluido compromiso de backend/clave de App, abuso de token de instalación, frontera Writer/token broker y mitigaciones de ADR-0005), matriz permisos/tenant, idempotencia/retry/rate-limit, clasificación de datos (tokens de instalación solo en memoria, nunca persistidos/logueados), presupuestos costo/perf, backup/restore, observabilidad segura sin tokens, flags/kill switches, esqueleto de evals con casos positivos/negativos etiquetados/adjudicados, hold-out y métricas/gates de ADR-0015; consumo de colchón registrado y sin recorte silencioso.
- [ ] Arquitectura 4 híbrida de un solo agente, sin multiagentes: workflows deterministas + Repository Context read-only efímero + Single Security Agent + Harness + skills internas versionadas + tools/analyzers/parsers + Fix Engine + Independent Verification Engine estático + GitHub Writer + reporting/coverage.
- [ ] Agente sin escritura/tokens/secretos/shell/red/MCP/BD/tests/build/código del repo; Harness con tool allowlist, argumentos validados, iteraciones/tokens/tiempo/costo/retries/stop/auditoría/permisos como código; Repository Context read-only bajo demanda, contexto mínimo al LLM, nunca repo completo, índice efímero por job sin índice persistente ni escaneo completo/dataflow; no carga `AGENTS.md`/skills del cliente; repo/PR como dato no confiable.
- [ ] Estrategia de tests V1 implementada: integración/E2E en seams, golden/approval, property/fuzz (parser diff, patch applier/allowlist, parser URL, payloads webhook/env, salida LLM vs esquema, parsers JS/TS/Python/PHP/SQL), model-based con fake clock, contract tests de ports/adaptadores, diferencial `/scan/local` vs servidor, mutation testing dirigido, tests negativos.
- [ ] Evals de producto según ADR-0015: corpus de referencia versionado y etiquetado/adjudicado (sintético + OSS con licencia compatible, 50–100 casos antes de hardening, arrancó 20–30; positivos/negativos, hold-out y regresión; mínimo explícito por lenguaje × clase antes de activar); suite de prompt injection, fallos de esquema, evidencia, fixes verificados, regresiones y costo/latencia; `tasa_fp_publicada < 2%` como guardrail, `tasa_fp_pipeline = FP/(TP+FP)` con verdad humana independiente, `recall = TP/(TP+FN)` por lenguaje × clase y capacidad, `likely`/`unverified` fuera de TP y reportados aparte, gate doble (techo de FP + piso de recall + volumen mínimo), conteos/intervalos y anti-gaming por volumen/recall; gate aplicado antes de activar clase/skill/modelo/prompt y cambios a `fix_pr_llm`; evidencia sin datos de clientes. Evals de agentes dev: 3–5 casos guardados al cambiar prompts/`AGENTS`/`CONSTRAINTS`/verify/review y revertidos si empeoran.

### Producto y GitHub

- [ ] GitHub es la única integración; App única con permisos de `06-fix-pr-v1.md`; instalación sobre uno o varios repos; opción “Only select repositories” explicada en la pantalla de permisos.
- [ ] PR abierto o actualizado dispara revisión automática en repos autorizados; dedupe/idempotencia por repo+PR+head SHA; nunca se procesa en el request.
- [ ] Un solo comentario agregado por PR; sin pared de comentarios; hallazgos con ubicación, severidad orientativa, explicación llana, impacto y evidencia colapsable; comentario breve y honesto sin hallazgos o “inconcluso” con motivo.
- [ ] Cobertura V1 de cuatro verticales declarada en Trust Center/matrices: JS/TS, Python, PHP y SQL/PostgreSQL/Supabase, con clases V1 y estados activa/beta/apagada; solo `confirmed` se publica; `likely`/`unverified` son métricas internas; `false_positive` requiere evidencia (nunca por no poder demostrar explotabilidad).
- [ ] Pipeline de falsos positivos: detección determinística → contexto cross-file → investigación del Security Agent cuando corresponde → validación selectiva + verificación independiente con evidencia técnica (segunda pasada con rúbrica fija para contextuales) → clasificación/publicación; el LLM nunca es la única autoridad.
- [ ] Defensa propia contra prompt injection en todas las llamadas LLM (texto PR/repo delimitado no confiable, system prompt inmutable/versionado, salida estructurada, tools read-only allowlist, suite de inyección); clase prompt injection en apps cliente solo activa si pasó gate duro de precisión; si no, apagada/expansión 2 y no prometida en Trust Center/marketing.
- [ ] Re-chequeo en cada push; resolución de lo corregido; no repite ni reabre; no comenta código sanitizado fuera del diff.
- [ ] Feedback con links firmados a página de Kobudo y POST autenticado (nunca GET): “Esto no es un problema” exige permiso write/triage, pide una de las cinco categorías fijas (`false_positive`, `test_or_fixture`, `already_sanitized`, `accepted_risk`, `other`, sin texto libre), crea una supresión idempotente única por huella (repo + regla + archivo + HMAC-SHA256) y evita repetir en el mismo repo/patrón; undo desde dashboard por write/triage con POST + CSRF y auditoría (quién, cuándo, huella, categoría) solo para revisiones futuras; “Explicame más simple” en página sin reescribir comentario y sin suprimir; supresiones/auditoría se conservan mientras la instalación siga activa y se purgan al desinstalar o a pedido; alimenta precisión sin exponer código/diff/prompts.
- [ ] Sin live DB probing/DAST, `anon key probe`, dashboard/RLS en vivo ni dialecto SQL completo.

### Fix PR

- [ ] El Fix PR aplicado es la única remediación: tarjeta solo con `Abrir PR de fix` / `Abrir PR con los N fixes` (sin botón para agentes); `Copiar fix`, `Ver fix` y `Apply suggestion` eliminados de la app y del escáner; sin fallback de copiar/aplicar; hallazgos sin autofix seguro/verificable muestran explicación/motivo + acción humana; no se abren PRs dudosos.
- [ ] Fix Engine: plantillas determinísticas (fast path) o propuesta estructurada del Single Security Agent (un solo agente) aplicada en copia efímera aislada dentro del worker con parser puro y allowlist (JS/TS, Python, PHP; SQL/DB solo con plantilla segura/verificable); sin git clone/apply, shell, subprocesos, red, secretos, BD ni ejecución de código/tests/build; políticas de diff (allowlist de archivos, sin workflows/CI, `.env`/secretos, binarios, symlinks, cambios de modo, deps nuevas; manifests/lockfiles/migraciones solo objetivo de regla con plantilla segura/verificable; sin tocar tests; límites).
- [ ] Independent Verification Engine estático independiente: hallazgo objetivo desaparece con mismas versiones de reglas/analizadores o comprobación DB/Supabase estática; sin hallazgos nuevos relevantes; segunda pasada de re-análisis independiente en contextuales; políticas de diff; sintaxis del parser; máximo 1 reintento; si falla no crea rama/PR ni parche; fallback honesto con motivo/acción humana; nunca “Fix verificado” sin verificación; “Fix verificado” = verificación estática superada, no garantía funcional; 0 falsos “Fix verificado”.
- [ ] GitHub Writer único componente con escritura: confirmación por lote con un clic en página propia vía POST autenticado; authz (permiso write), CSRF/token de un solo uso, revalidación del SHA original (si cambió, reanalizar/verificar o abortar); nunca escritura por GET. Tokens de instalación de vida corta emitidos on-demand solo al Writer/token broker, en memoria, nunca persistidos/logueados ni accesibles al Security Agent/Harness/Fix Engine/verificación/otros módulos; clave privada aislada del agente; auditoría sin token, rate limits, alertas y kill switch; tests negativos/formal de que ningún otro módulo escribe ni obtiene/lee tokens; threat model de backend/clave comprometidos documentado.
- [ ] Tarjeta, Check, cuerpo del PR y página de confirmación muestran `Verificación estática (no ejecuta tests ni build)`; la UI nunca promete ni insinúa verificación funcional, tests verdes ni garantía funcional (verificación funcional solo expansión 2).
- [ ] Rama `kobudo/fix/<pr>-<batch>` desde el head del PR original; PR draft contra la rama head del PR original; mismo repo; allowlist de refs `refs/heads/kobudo/fix/...`; sin merge automático, approve, force-push, push a `main` ni a la rama del autor; sin escribir sin clic; máximo 5 hallazgos por Fix PR; máximo 1 PR de fix abierto por PR original; dedupe; auditoría.
- [ ] Forks fuera del autofix V1 (limitación mostrada, sin promesa de Fix PR); ramas protegidas, fallos de permiso/protección/API/verificación y parches no aplicables terminan en estado honesto sin PR a medias ni fallback copiar/aplicar; estados claros.
- [ ] Verificación formal creada en Slice 3 y extendida en Slices 4 y 5b, en verde y mantenida con `/maintain-formal-verification-skill`; garantías de escritura y frontera de credenciales (solo Writer/token broker obtiene token de instalación de vida corta, ningún otro módulo escribe ni obtiene/lee tokens, sin persistirlos/loguearlos), Fix verificado real, fallo no crea rama/PR, retry ≤1, tope de gasto incluye fallos, trial/cupos/gracias/webhooks.
- [ ] Flags `fix_pr` y `fix_pr_llm` (y flags por clase/lenguaje/skill/agente) con kill switch; apagadas por defecto en producción; canary/allowlist primero en repo(s) de prueba; sin auto-fix opt-in sin clic; sin sandbox funcional.

### Onboarding, confianza, cobro y escáner

- [ ] Pantalla de permisos y privacidad antes de instalar: explica por qué la App única pide `contents: write` (crear rama y PR draft del Fix PR solo tras verificación y clic; nunca merge, approve, force-push, push a `main` ni a la rama del autor), que el Security Agent no tiene tokens/secretos y que los tokens de instalación son de vida corta, no persistidos y exclusivos del GitHub Writer; qué se lee y se escribe, lectura de archivos del repo por el agente bajo demanda con tools read-only dentro del Harness, contexto mínimo al LLM (nunca repo completo), sin índice persistente, sin persistencia de código/diff/comentarios/prompts/respuestas LLM en DB/logs/errores/caché/observabilidad, no entrenamiento y retención/ZDR acordados, sin ejecución de código ni live DB probing/DAST, PR/repo como dato, sin merge; se mide fricción de permisos (objeciones/abandono sin PII).
- [ ] Onboarding mínimo: repo sugerido + escaneo de onboarding único por cuenta al habilitar el primer repo (reglas en hasta 3 PRs mergeados ≤90 días, 0 validaciones, + máximo 1 análisis contextual en 1 PR consumiendo 1 validación visible si hay cupo y path LLM activo; no indexa todo el repo; sin comentar históricos, sin Checks, sin Fix PRs, sin persistir código/diff/comentarios/prompts/respuestas, sin repetir al sumar repos ni reintentar; estado honesto en dashboard si no hay PRs o hallazgos) + primer hallazgo en la misma sesión + checklist visible + fallbacks.
- [ ] Trust Center básico actualizado: permisos/lectura/escritura y por qué `contents: write`, tokens de instalación de vida corta no persistidos y exclusivos del Writer; lectura de repo por agente bajo demanda, contexto mínimo al LLM, no persistencia de código, no entrenamiento/ZDR; retención con dos filas separadas (metadatos de revisión: ventana del plan; supresiones y auditoría: mientras la instalación siga activa, se borran al desinstalar o a pedido); DPA; subencargados V1 (Railway, Supabase, Polar, GitHub, Anthropic, PostHog; OpenAI condicional; proveedor de email al elegirse); Polar como MoR que procesa pagos con Stripe (sin integración directa); cobertura de cuatro verticales con estados; límites del revisor y `Fix verificado` = verificación estática superada con `Verificación estática (no ejecuta tests ni build)` visible en UI/Check/PR (funcional solo expansión 2); sin ejecución de código; sin live DB probing/DAST; PR/repo como dato; sin métricas públicas, VDP, plan de incidentes ni Founding Benchmark; prompt injection solo si está activa.
- [ ] `/scan` y `/scan/local` con estados honestos: `/scan` solo URLs canónicas de PR de github.com, API pública sin token de instalación, sin redirects/timeout/límites/rate limit por IP, nunca repos privados (privado o inexistente mismo estado), reglas deterministas (incluidas DB/SQL; contextuales excluidas), sin LLM ni agente; sin permiso de escritura/instalación (no aplica Fix PR) y sin Copy fix; salida con detección + explicación/impacto + CTA a instalar la App/obtener Fix PR.
- [ ] `/scan/local` 100 % en el navegador, sin red (prueba de red demuestra que el diff no sale), mismo resultado acotado que reglas deterministas del servidor, sin registro, sin Fix PR ni copy fix.
- [ ] Reporte compartido enmascarado: solo hallazgos/reglas/severidad/impacto/ubicación enmascarada (sin código, diff crudo, secretos ni rutas sensibles), URL aleatoria no adivinable, `noindex`, TTL 24 h y purga automática; no persiste código/diff crudo.
- [ ] Estado privado/inexistente con las 3 salidas correctas (primaria navegador, secundaria instalar App con trial, tercera fuera de V1).
- [ ] Trial 14 días corridos sin tarjeta desde instalación activa + primer repo (lo que ocurra último), sin pausa por desuso, único por cuenta GitHub sin reset, no elegible con plan pago activo ni trial/plan pago previo; límites Pro visibles (30 validaciones, 10 Fix PR por repo durante los 14 días, 90 días, máx. 5 hallazgos); sin auto-cobro; vencido read-only con recomendación y resumen de valor; contratar durante el trial inicia ciclo pago con sus cupos; contratar después reanuda.
- [ ] Planes Indie, Pro, Team y Repo con precios/cupos/retenciones/upgrades del PRD (baseline aprobado; sin inventar cifras nuevas); anual con 2 meses de descuento; sin mínimo de asientos; medición mensual/anual según ADR-0010; 10 Fix PR/mes/repo total (plantillas o IA, solo creados); unidad de validación actualizada al 24-dic: 1 validación = corrida de IA por repo+PR+head SHA con análisis contextual + investigación Security Agent/Harness + validación selectiva (dedupe, máx. 1 reintento), más 1 por Fix PR con IA al crearse si algún fix usa IA (mixto 1, solo plantillas 0); tools read-only/context retrieval determinísticos no consumen; fallido/PR no creado no consume cliente pero sí tope global; cupos mensuales desde inicio de suscripción también en anuales sin acumular; **cupos incluyen al agente/Harness y se re-baselinean con medición real de costo antes de producción**; agotamiento: al agotar Fix PR no se abre ninguno más (tampoco de plantilla) y no hay fallback Copy/View/Apply, solo explicación/acción humana; al agotar validaciones reglas + plantillas sujetas al tope de Fix PR, sin IA; Indie máx. 5 Fix PR con IA/mes compartiendo cupo; bloqueo duro de Indie al segundo repo o committer activo (sin bots); créditos solo manuales; Fundadores cupón manual.
- [ ] Polar Checkout + portal de cliente + cupos visibles en dashboard y comentario + CTA de upgrade en contexto; Polar procesa pagos con Stripe sin integración directa; upgrade inmediato sin reset de cupo (solo trial→pago arranca limpio); downgrade/cancelación al final del ciclo y downgrade purga exceso de retención; impagos con reintentos Polar 2/7/14/21 días, gracia propia 7 días desde `past_due_at`, día 7 read-only aunque Polar reintente, reactivación automática al cobrar hasta día 21, fuente máquina Kobudo + webhooks Polar idempotentes + reconciliación; sin auto-cobro al vencer trial.
- [ ] Verificación formal de cobro en verde: trial único/no reset, cupos/entitlements con agente, gracia 7 días/reactivación día 21, webhooks Polar idempotentes/reconciliación; mantenida.
- [ ] Recomendación de plan y resumen de valor al finalizar el trial; Free OSS beta con allowlist, límites, opt-in, badge y sin validaciones, retención 30 días; event credits topados con retención 90 días; sin free privado permanente; página de evidencia concierge para 5 design partners (manual, sin promesa SOC 2/ISO).

### Lanzamiento, métricas y operación

- [ ] 6 páginas de decisión (2 recetas + 4 comparativas) honestas, enlazadas a `/scan` y trial, sin pSEO masivo ni claims no soportados ni copy fix; `llms.txt`; textos de listings listos (GitHub Marketplace gratuito, G2, Capterra, TrustRadius, AlternativeTo, SaaSHub).
- [ ] Analítica del embudo en PostHog Cloud EU (cuenta/proyecto EU nuevo, sin migrar datos ni compartir keys; eventos anónimos server-side, sin cookies, replay/autocapture, IP, GeoIP, PII ni identificadores de GitHub) con refs; PQL definido.
- [ ] Matrices separadas de cobertura (detección/autofix/verificación × tecnología/lenguaje × clase × estado activa/beta/apagada × verificación estática) publicadas y coherentes con evals; solo clases/lenguajes con eval pasada activos/comercializables; no se promete autofix donde no hay corrección segura/verificable; métricas internas de precisión/FP/autofix/Fix PRs registradas según ADR-0015 (`tasa_fp_publicada < 2%`, `tasa_fp_pipeline`, recall por clase/capacidad, `likely`/`unverified` fuera de TP, conteos/intervalos y anti-gaming); fricción de permisos medida sin PII; gating de clases activas aplicado.
- [ ] Runtime y observabilidad segura: validación fail-closed en boundaries, `assertNever`, invariantes de dominio baratas; logs/métricas/IDs de correlación con allowlist sin payloads/código/diff/prompts/comentarios/PII; replay/simulación solo sintético (ADR-0007); sin nuevo SaaS/subprocesador sin ADR + Trust Center.
- [ ] Flags apagadas por defecto en **entorno de producción separado** (`fix_pr`, `fix_pr_llm`, `billing`, `scanner` y flags por clase/lenguaje/skill/agente); repo(s) de prueba/allowlist canary habilitados; kill switches, subtopes y tope global de LLM (USD 200/mes inicial, revisar con datos reales) y apagado automático al 100 % probados con proveedor falso.
- [ ] `verify` E2E completo con evidencia en staging y producción de prueba; corpus de 50–100 casos etiquetados/adjudicados con positivos/negativos y hold-out, FP, fallos de esquema y prompt injection pasando; métricas/gates de ADR-0015 (`tasa_fp_publicada`, `tasa_fp_pipeline`, recall, conteos/intervalos, anti-gaming) y evidencia de fricción de permisos; verificación formal mantenida; visibilidad de verificación estática y frontera de tokens/Writer-only verificadas; no hay falsos “Fix verificado”.
- [ ] **Gate pre-producción separado (§11.5) aprobado antes de producción abierta:** legal (ToS, Privacy, DPA, subencargados, retención/borrado), Polar live (impuestos, facturas, portal, dunning, reconciliación, transacción de bajo monto), restore drill, rotación `FINDING_HMAC_SECRET` versionado/migración y webhook GitHub dual-secret overlap, flags off + repo allowlist, entorno prod separado, frontera de tokens de instalación/Writer-only y tests/formales en verde, fricción de permisos revisada sin PII, revisión externa/pentest recomendado no bloqueante con sustituto explícito (fundador decide).
- [ ] Gate 30 / go/no-go / lanzamiento documentados con fechas del re-baseline (nombres históricos 3-feb/5-feb/9-feb); `/retro` realizado y mejoras de entorno aplicadas.
- [ ] Sin secretos commiteados; `.scratch/SPRINT.md` actualizado; `/code-review` sin hallazgos graves abiertos.

---

## 16. Apéndice C — Chuleta de comandos

| Quiero… | Comando | Notas |
|---|---|---|
| Cerrar decisiones y escribir GLOSSARY/ADRs | `/grill-with-docs` | Histórico 22-dic; solo si surge una decisión abierta |
| Escribir la spec de la slice/fase | `/to-spec` | Chat de planificación (incluida reapertura de Slice 1) |
| Dibujar y guardar la arquitectura | `/architect` | Pedir siempre `.scratch/<slug>/architecture.md`; obligatoria en reapertura Slice 1, Slices 2/3/4/5b/6 y Fundaciones si hay forma nueva |
| Partir en tickets | `/to-tickets` | Después de arquitectura |
| Construir slice/fase normal | `/implement-spec` | Pasar spec + architecture + tickets; Fundaciones, reapertura Slice 1, Slices 2, 5a, 5b, 6, 7 y hardening |
| Construir ticket sensible (Slice 3/4) | `/poteto-mode` | Un chat por ticket |
| Romper el diff a propósito | `/interrogate` | Slices 3, 4, 5b y hardening si hay cambios de riesgo; complementa `/code-review` |
| Configurar cuentas (humano) | `/wizard` | Base 22-dic (histórico) y Polar test/sandbox antes de Slice 5b |
| Crear el robot probador | `/create-verification-skill` | Histórico: ya se creó tras Slice 1 original; no recrear de cero |
| Actualizar el robot probador | `/maintain-verification-skill` | Reapertura de Slice 1 y cada slice/hardening |
| Crear la verificación formal | `/create-formal-verification-skill` | Slice 3 (garantías de escritura) |
| Mantener/extender la verificación formal | `/maintain-formal-verification-skill` | Slices 4 y 5b y todo cambio de código cubierto |
| Corregir errores repetidos de agentes | `/correct` | Promover a tipo/lint/test/CI/runtime assertion o `CONSTRAINTS.md` evaluado |
| Podar prosa para agentes | `/no-prose` | Convertir reglas en código/lint/tests y podar lo que no rinde |
| Mejorar arquitectura del codebase | `/improve-codebase-architecture` | Opcional, sin cambiar alcance |
| Correr el robot probador | `verify` | En cada gate, contra staging; nueva evidencia no pisa la histórica |
| Diagnosticar bug terco | `/diagnosing-bugs` | Cuando el flujo normal no alcanza |
| Cerrar el sprint / re-baseline | `/retro` | Re-baseline, cierre y/o post-lanzamiento |
| Limpiar contexto | `/clear` | Entre fases ya guardadas |
| Resumir contexto largo | `/compact` | Solo límite de fase, nunca para pasar a build |

---

**Fin del documento.** Si algo no está claro, no avances con una suposición: preguntá “¿qué archivo lo define y cuál es la opción recomendada?” y actualizá este documento si hace falta.
