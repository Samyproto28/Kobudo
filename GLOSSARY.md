# Kobudo Security

Lenguaje del dominio de Kobudo Security para V1. Define los términos del producto, la arquitectura híbrida y los sinónimos que se evitan; las decisiones detalladas de arquitectura, stack y operación viven en `docs/adr/`.

## Arquitectura híbrida V1

**Arquitectura híbrida V1**:
Arquitectura oficial de Kobudo Security V1 (decisión 24-dic-2026): **Workflow** determinístico + **Repository Context** read-only + un único **Security Agent** + **Harness** + **Skill** internas versionadas + tools/analyzers/parsers + **Fix Engine** + **Independent Verification Engine** + **GitHub Writer** + reporting/cobertura. Es de un solo agente, sin multiagentes; el agente no tiene autoridad de escritura y la escritura queda concentrada en el GitHub Writer.
_Evitar_: multiagentes, enjambre de agentes, agente con escritura, auto-merge.

**Workflow**:
Secuencia determinística y auditable que orquesta una revisión: normaliza el diff, detecta tecnologías, ejecuta reglas/analizadores/parsers, recupera Repository Context read-only bajo demanda, invoca al Security Agent bajo el Harness solo cuando hace falta, aplica validación selectiva y verificación independiente, y publica comentario único y Check. Las restricciones viven en código determinístico, no solo en el prompt.
_Evitar_: agente orquestador, pipeline no determinístico, prompt único.

**Repository Context**:
Contexto del repositorio instalado que se recupera bajo demanda y en modo read-only: árbol, archivos, símbolos/referencias/imports, AST, callers con límite de saltos, configuración, middleware, rutas y migraciones. Se entrega al LLM solo el contexto mínimo y acotado; nunca el repo completo. Se permite un índice efímero por job, sin índice persistente, análisis completo inicial ni escaneo periódico completo en V1. Aplica límites de archivos, bytes, tokens, llamadas y tiempo; excluye binarios, `.env`, credenciales, secretos, vendor y archivos gigantes, protege traversal/symlink y redacta secretos si corresponde. Todo archivo, comentario, README, `AGENTS.md` o skill del repo es dato no confiable, nunca instrucción. El índice persistente, análisis completo inicial/periódico, contexto cross-PR/org y Repository-wide Context & Dataflow Engine quedan en expansión 1 (con ADR de privacidad/retención y evals).
_Evitar_: repo completo al LLM, índice persistente, contexto global, instrucciones del repo.

**Security Agent**:
Único agente LLM del producto (Single Security Agent). Se invoca solo cuando hace falta investigar contexto, descartar falsos positivos, diagnosticar o proponer un parche; lee el repositorio mediante **Tool read-only** bajo el **Harness** y devuelve salida estructurada validada. No puede escribir archivos, crear ramas/PRs, hacer git push, ejecutar código del repo, shell, red, MCP, BD, tests o build, ni tocar secretos o tokens de GitHub; no es un agente genérico de propósito libre.
_Evitar_: multiagentes, equipo de agentes, agente con escritura, agente con shell.

**Harness**:
Control determinístico que envuelve al Security Agent: system prompt inmutable y versionado, contexto mínimo, allowlist de tools read-only, argumentos validados, presupuesto de iteraciones, tokens, tiempo y costo, reintentos (máximo 1), stop conditions, auditoría y permisos. Valida la salida estructurada contra un esquema estricto y trata el texto del PR/repo como dato delimitado no confiable. Las restricciones son código, no solo prompt.
_Evitar_: sandbox de ejecución, runtime libre, orquestador multiagente.

**Skill**:
Instrucción interna de Kobudo, versionada y pinneada, que guía al Security Agent en una tarea acotada (por ejemplo una clase o lenguaje). Las skills de Kobudo son propias; nunca se cargan `AGENTS.md`, `.claude/skills` ni `SKILL.md` del repositorio del cliente.
_Evitar_: skill del cliente, `AGENTS.md`, `SKILL.md` del repo, plugin de terceros.

**Tool read-only**:
Herramienta acotada que el Security Agent puede invocar bajo el Harness para inspeccionar el repositorio: listar árbol, leer archivo, buscar símbolos/referencias/imports, consultar AST, callers con límite de saltos, configuración, middleware, rutas y migraciones. No escribe, no accede a red/BD/shell, no ejecuta código y no consume cupo de validación.
_Evitar_: tool de escritura, shell tool, browser tool, MCP abierto.

**Fix Engine**:
Motor determinístico que genera y aplica el parche candidato de un Fix PR en una **copia efímera aislada**: usa plantillas determinísticas (fast path) o la propuesta estructurada del Security Agent, y aplica con parser puro y allowlist por lenguaje (JS/TS, Python, PHP; SQL/DB solo con plantilla segura/verificable). Respeta políticas de diff (sin workflows/CI, `.env`/secretos, binarios, symlinks, cambios de modo, deps nuevas ni tocar tests para silenciar; manifiestos/lockfiles/migraciones solo como objetivo de regla con plantilla segura/verificable) y límites de tamaño; no ejecuta código, tests ni build; sin git clone/apply, shell, subprocesos, red, secretos ni BD. Si la verificación falla, el parche candidato se descarta y no se crea rama/PR.
_Evitar_: git apply, auto-apply en el repo real, segundo agente.

**Independent Verification Engine**:
Componente determinístico e independiente que valida hallazgos candidatos y parches sin confiar en el LLM; el LLM nunca es la única autoridad. Al clasificar hallazgos aporta evidencia técnica (parametrización real, sanitizador comprobado, código muerto, fixture, ruta inalcanzable); al validar un parche comprueba que el hallazgo objetivo desaparece al re-correr reglas/analizadores o la comprobación estática DB/Supabase, que no aparecen hallazgos nuevos relevantes, que el diff cumple políticas y que el parser confirma sintaxis, con segunda pasada de re-análisis independiente con rúbrica fija en hallazgos contextuales. Usa las mismas versiones de reglas/analizadores antes y después y no ejecuta código, tests ni build.
_Evitar_: verificación solo por el LLM, sandbox de ejecución, tests verdes.

**GitHub Writer**:
Único componente con escritura. Tras verificación estática superada y **confirmación humana por lote** en V1, crea la rama `kobudo/fix/<pr>-<batch>` y el PR draft contra la rama head del PR original en el mismo repo, con allowlist de refs `refs/heads/kobudo/fix/...`, dedupe y auditoría. Nunca hace merge, approve, force-push ni escribe en `main`, en la rama del autor o fuera de esa allowlist. Revalida el head SHA original antes de escribir y falla cerrado si no hay permiso, la rama está protegida o el PR es de un fork. Los tokens de instalación son de vida corta, emitidos on-demand solo para el Writer o su token broker interno, viven en memoria y nunca se persisten ni se exponen al Security Agent, Harness, Fix Engine, verificación u otros módulos; cada escritura deja auditoría sin código ni token.
_Evitar_: bot con escritura total, auto-merge, force-push.

**Token de instalación de vida corta**:
Token efímero de la GitHub App emitido on-demand solo para el **GitHub Writer** (o su token broker interno) en una operación de escritura autorizada, con TTL estándar corto de GitHub (~1 h), acotado a la instalación/repositorio del job, en memoria y nunca persistido ni logueado en DB, archivos, errores, caché u observabilidad. El Security Agent, Harness, Fix Engine, Independent Verification Engine y demás módulos no pueden obtenerlo ni leerlo. La clave privada de la App queda aislada del alcance del agente y de los módulos de lectura.
_Evitar_: token de larga vida, token en DB/logs, token compartido con el agente, PAT.

## Revisión y hallazgos

**Pull Request (PR)**:
Cambio propuesto en un repositorio de GitHub sobre el que Kobudo revisa el diff y el contexto relevante del repositorio.
_Evitar_: MR, cambio, parche (para el PR).

**Revisión de PR**:
Corrida del **workflow** de revisión de un PR sobre un head SHA concreto, disparada por webhook, push o reintento, con dedupe e idempotencia por repo + PR + head SHA. Puede ejecutar reglas deterministas y, cuando corresponde, análisis contextual con Security Agent/Harness y verificación independiente. Produce o actualiza el **comentario único** y el **Check de Kobudo**.
_Evitar_: scan, escaneo (para PRs revisados por la app), run.

**Hallazgo**:
Problema de seguridad potencial detectado en un PR, con ID estable, ubicación, severidad orientativa, explicación llana, impacto, evidencia revisable y **estado de hallazgo**. Solo los `confirmed` se publican en el comentario único y el Check.
_Evitar_: alerta, issue, bug, vulnerabilidad confirmada.

**Estado de hallazgo**:
Clasificación final de un hallazgo con clave interna estable en inglés y display ES/EN: `confirmed` (confirmado), `likely` (probable), `unverified` (sin verificar) y `false_positive` (falso positivo). Solo `confirmed` tiene evidencia suficiente y se publica en el comentario único y el Check; `likely` y `unverified` son métricas internas y no se publican como hallazgo. Un hallazgo contextual solo alcanza `confirmed` con al menos un ancla determinista reproducible y una segunda pasada contextual independiente que no lo vete; si falla, hay timeout, no hay ancla o veta, queda como máximo `likely`/`unverified` interno. `false_positive` exige evidencia de que no corresponde (parametrización real, sanitizador adecuado comprobado, código muerto/fixture, ruta inalcanzable demostrada) y nunca se asigna solo porque el agente no pudo demostrar explotabilidad. `Inconcluso` es un estado del Check, no un estado de hallazgo.
_Evitar_: veredicto binario, falso positivo por falta de prueba, publicar `likely` o `unverified`.

**Segunda pasada contextual independiente**:
Llamada nueva y stateless del Workflow, con el mismo modelo pinned, rúbrica fija, contexto propio y sin ver el veredicto ni el razonamiento de la primera pasada. Solo corrobora o veta un hallazgo contextual; `confirmed` exige además al menos un ancla de evidencia técnica determinista reproducible (parser/AST/regla/comprobación estática) que sustente el hallazgo, no solo que parsee bien. Los hallazgos de reglas deterministas ya tienen ancla y no necesitan esta pasada. Es distinta de la verificación de un parche, que puede ver el código resultante/parche pero no el razonamiento del agente que lo propuso y no confía en su afirmación de que arregló el problema.
_Evitar_: segunda pasada que ve la primera respuesta, confirmar solo por acuerdo de dos LLM, confundirla con verificar el parche.

**Regla determinista**:
Regla pura e isomorfa que detecta un patrón de seguridad en el diff y los archivos del PR sin usar LLM ni agente; las mismas reglas alimentan la app y los escáneres `/scan` y `/scan/local`. Cubre las clases y tecnologías deterministas de la **matriz de cobertura**, incluidas reglas estáticas de PostgreSQL/Supabase. No consume cupo.
_Evitar_: linter, regla IA.

**Análisis contextual**:
Etapa del **workflow** que analiza el diff y contexto acotado del repositorio para detectar y explicar hallazgos que las reglas deterministas no cubren (clases contextuales). Puede apoyarse en **Repository Context** y en el **Security Agent** bajo el **Harness** cuando hace falta investigar contexto o descartar falsos positivos. No es un agente genérico ni un sandbox y nunca recibe el repo completo.
_Evitar_: agente genérico, multiagente, revisión generalista, sandbox.

**Validación selectiva**:
Comprobación acotada y con evidencia técnica de un hallazgo candidato o dudoso para confirmarlo, descartarlo o clasificarlo (por ejemplo parametrización/ORM, sanitizador adecuado comprobado, código muerto, fixture, ruta inalcanzable). Se apoya en el **Independent Verification Engine** y en contexto cross-file; no descarta por falta de prueba de explotabilidad. Es distinta de la **validación (cupo)**.
_Evitar_: validación a secas.

**Validación (cupo)**:
Unidad de cupo de un plan: una corrida de IA por repo + PR + head SHA que incluye análisis contextual, investigación del **Security Agent** bajo el **Harness** cuando corresponde y validación selectiva, con dedupe y hasta un reintento. La recuperación determinística de contexto y las **Tool read-only** no consumen cupo. Un **Fix PR con IA** consume una validación adicional al crearse si al menos un fix usa IA; uno solo de plantillas consume 0 y uno mixto consume 1. El escaneo de onboarding consume como máximo 1 validación si ejecuta análisis contextual; reglas deterministas, plantillas, comentario único, Check, re-chequeo, supresión y feedback no consumen. Una operación fallida o un Fix PR no creado no consume cupo del cliente, pero sí el **tope global de gasto**.
_Evitar_: crédito, uso de IA, conteo de requests.

**Comentario único**:
Único comentario agregado que Kobudo mantiene en cada PR; agrupa los hallazgos publicados (`confirmed`), su explicación e impacto, feedback y tarjetas de fix. Se actualiza en cada revisión; nunca crea una pared de comentarios ni publica `likely` o `unverified`.
_Evitar_: comentarios del bot, review comments, pared de comentarios.

**Check de Kobudo**:
Estado de GitHub publicado por la App para indicar en curso, sin hallazgos, hallazgos `confirmed` o inconcluso con motivo. En V1 muestra estado, resumen y enlace (`details_url`), sin JSON para agentes, sin annotations ni payload legible por máquina. Cuando hay un Fix PR, el resumen usa la etiqueta canónica `Verificación estática (no ejecuta tests ni build)` junto al estado de superada (`La verificación estática (no ejecuta tests ni build) fue superada`) y nunca lo presenta como verificación funcional. Si hay al menos un `confirmed` y además un path requerido falló o quedó incompleto, publica los hallazgos con conclusión neutral y una nota visible “cobertura parcial: motivo” en el comentario y el Check; nunca muestra “sin hallazgos” si hubo un fallo requerido sin `confirmed`.
_Evitar_: Check JSON (para V1), status externo, “verificado funcionalmente”.

**Inconcluso**:
Estado honesto del Check reservado para cuando no hay ningún `confirmed` y falló o quedó incompleto un path requerido, siempre con motivo visible. Path requerido = capacidad activa para ese PR/lenguaje (analizador/etapa obligatoria); una clase apagada, beta no habilitada, lenguaje no soportado o regla que no aplica no cuenta como fallo de cobertura. No se usa para hallazgos `likely` o `unverified`, que son estados internos; los candidatos fallidos quedan internos (`unverified`/sin veredicto/omitidos en evals).
_Evitar_: error genérico, fallo silencioso, “sin hallazgos” con un path requerido fallido.

**Cobertura de detección**:
Capacidad de Kobudo de detectar una clase de seguridad en una tecnología/lenguaje, declarada por separado en la **matriz de cobertura** con estado (activa, **beta** o apagada) y tipo de verificación estática. Solo se declara activa o comercializable con evidencia de **eval** pasada; no promete cobertura total ni “100% OWASP”. Beta solo si fue elegida explícitamente y ya pasó su gate (V1: solo prompt injection); las demás quedan apagadas.
_Evitar_: cobertura total, 100% OWASP, promesa sin eval.

**Beta**:
Estado elegido explícitamente, no comercializable y no activo: la flag nace apagada por defecto en producción y solo puede habilitarse para pruebas internas, allowlist o design partners con la limitación visible; no se anuncia en Trust Center ni marketing y no se cuenta como activa. No es el estado por defecto de toda clase sin eval (las demás quedan apagadas). En V1 la única clase beta es prompt injection en apps del cliente; debe pasar su gate duro de precisión para habilitarse incluso en allowlist (staging sintético puede probarla) y, si no lo pasa, se apaga y pasa a expansión 2. Pasar el gate no la promueve automáticamente a activa/comercializable sin decisión explícita del fundador; un Fix PR en beta solo corre dentro de allowlist y sin promesa comercial.
_Evitar_: beta comercializable, beta anunciada, beta contada como activa, beta automática para toda clase sin eval.

**Cobertura de autofix**:
Capacidad de Kobudo de entregar un **Fix PR** aplicado y verificado estáticamente para una clase y tecnología/lenguaje, declarada en la matriz separada de la **cobertura de detección** con estado y tipo de verificación. No hay paridad automática con la detección: una clase puede detectarse sin autofix seguro o verificable, y no se promete autofix donde no lo haya.
_Evitar_: paridad autofix/detección, autofix universal, copy fix.

**Matriz de cobertura**:
Tabla que declara por tecnología/lenguaje × clase × estado (activa, beta o apagada) × tipo de verificación (estática) las capacidades separadas de detección, autofix y verificación. Solo las clases/lenguajes con evidencia de eval pasada quedan activas/comercializables; las demás quedan apagadas, y en **beta** solo si el fundador la eligió explícitamente y pasó su gate (no comercializable). Incluye el cuarto vertical SQL/PostgreSQL/Supabase de V1 (decisión 24-dic-2026).
_Evitar_: lista única de features, promesa de paridad, cobertura sin estado.

**Eval**:
Conjunto versionado de casos y medición reproducible por lenguaje × clase × capacidad que mide precisión, recall, tasa de falsos positivos, acierto cross-file, evidencia, fixes verificados, regresiones, costo/latencia, fallos de esquema y suite de prompt injection. Es gate obligatorio antes de activar una clase, skill, modelo, prompt o `fix_pr_llm`; la evidencia se guarda sin datos de clientes. Definiciones operativas, etiquetado, hold-out y pendientes numéricos se rigen por ADR-0015; los umbrales se fijan en la spec de Slice 2 (detección/contexto) y Slice 4 (autofix/verificación), con aprobación del fundador antes de activar, y Fundaciones solo arma esqueleto/corpus/splits/hold-out/protocolo/fórmulas.
_Evitar_: demo, benchmark informal, métrica sin metodología.

**Tasa de falsos positivos publicada**:
`confirmed` publicados por primera vez en una ventana rolling de 90 días en repos reales (clientes, design partners, allowlist o pruebas internas en repos reales, aunque la clase esté en beta) que, tras auditoría humana con evidencia, resultan falsos positivos / todos los `confirmed` publicados por primera vez en la ventana. Repo real = repo fuera de staging/fixtures; solo los fixtures sintéticos/staging quedan fuera. Una clase beta no tiene opt-out y si después se apaga, sus publicaciones siguen en la cohorte histórica. Unidad por `(instalación/repo, PR, huella/ID estable)`; actualizaciones del mismo hallazgo cuentan una vez, el mismo patrón en otro PR/repo cuenta aparte y nada sale de la cohorte por borrado, supresión o corrección. Es la métrica de producto y el guardrail `< 2%` de V1; solo se declara verde con adjudicación completa, denominador mínimo e intervalo que excluya `>= 2%`. Un porcentaje se informa con conteos brutos; feedback, supresiones y no adjudicados se reportan aparte.
_Evitar_: FP medido solo contra el estado interno del agente, porcentaje sin denominador, contar una simple supresión como FP.

**Tasa de falsos positivos del pipeline**:
`FP / (TP + FP)` sobre el corpus de referencia etiquetado, por lenguaje × clase y por capacidad (detección, autofix, verificación estática). Usa verdad de referencia humana adjudicada e independiente de la salida del sistema, no el estado que asigna el propio agente. Es equivalente a `1 - precisión`.
_Evitar_: autoconfirmación circular, FP calculado sobre `confirmed` del propio modelo como verdad.

**Recall**:
`TP / (TP + FN)` sobre el corpus de referencia etiquetado, por lenguaje × clase y capacidad. Los positivos se particionan sin solapamiento en `TP confirmado`, `likely`, `unverified`, `omitidos` y `descartados internamente como false_positive`; ninguno de los cuatro últimos cuenta como `TP`. `tasa_no_confirmados = (likely + unverified + omitidos + descartados internamente como false_positive) / positivos etiquetados = 1 - recall confirmado`, siempre con conteos y desglose. Se mide con etiquetas humanas independientes y un hold-out no usado para ajustar reglas/prompts.
_Evitar_: contar `likely`/`unverified`/omitidos como aciertos, inflar recall con el propio veredicto.

**Omitido (eval)**:
Caso positivo del corpus en el que el pipeline no emitió hallazgo candidato o no produjo veredicto por error, timeout o fallo de esquema. Se reporta desglosado (`no_detectado` / `sin_veredicto`), cuenta como no confirmado/FN y nunca como `TP`.

**Corpus de referencia**:
Conjunto versionado de casos positivos (vulnerables) y negativos (seguros/patrones que parecen vulnerables), etiquetados y adjudicados por lenguaje × clase (JS/TS, Python, PHP, SQL/PostgreSQL/Supabase), con suite de prompt injection y fallos de esquema. Cada caso tiene id, lenguaje, clase, etiqueta, capacidad aplicable, fuente (URL y commit/versión), licencia SPDX verificada por archivo/caso, justificación, split (`dev`/`regresión`/`hold-out`) y versión del corpus, con atribución y texto de licencia/NOTICE cuando corresponda y fragmento mínimo sin secretos ni PII. Allowlist de licencias: MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC, 0BSD y CC0; se excluyen copyleft (GPL, AGPL, LGPL, MPL y equivalentes), desconocidas o sin licencia salvo decisión explícita del fundador. Usa sintéticos y OSS, hold-out sellado en almacén privado separado cifrado fuera del repo (solo manifiesto/hash en el repo) y revisión humana independiente: revisor humano externo independiente designado antes del gate de Slice 2 (NDA/presupuesto), doble revisión en hold-out y desempate; nunca datos de clientes. El eval runner accede por job/credenciales controladas, devuelve solo agregados y deja log de accesos; implementadores solo ven métricas agregadas. Cada clase fija un mínimo explícito de positivos y negativos antes de activarse (spec de Slice 2/Slice 4, aprobación del fundador); el objetivo 20–30 → 50–100 es meta por lenguaje × clase, no mínimo de activación.
_Evitar_: corpus sin etiquetas humanas independientes, usar el hold-out para ajustar reglas/prompts, datos de clientes, hold-out en el repo principal.

**Gate de activación**:
Condición doble por lenguaje × clase × capacidad para activar/comercializar una capacidad: techo de `tasa_fp_pipeline` (o precisión) + piso de recall confirmado + volumen mínimo de positivos/negativos + revisión de `likely`/`unverified`/`tasa_no_confirmados`; no alcanza un promedio global. Los umbrales concretos están como pendientes explícitos en ADR-0015 y se fijan con evidencia en la spec de Slice 2 (detección/contexto) y Slice 4 (autofix/verificación) antes de activar; `< 2%` de `tasa_fp_publicada` es el guardrail de producto. Incluye anti-gaming: si la precisión sube solo porque se publica menos o sube `likely`/`unverified`, o cae el recall/volumen de `TP` confirmados, el gate no se cumple. Sin eval pasada, la clase/lenguaje queda apagada; beta solo si fue elegida explícitamente y ya pasó su gate, sin contar como activa; si no lo pasa, queda apagada.
_Evitar_: activar por demo, gate agregado que esconde una clase con recall bajo, bajar el volumen para bajar FP, beta automática.

**Prompt injection**:
Clase de seguridad de apps del cliente y única clase **beta** de V1, acotada a código JS/TS, Python y PHP donde datos no confiables (usuario, externos o retrieval) llegan a prompts/instrucciones sin delimitación o separación de instrucciones adecuada; la falta de allowlist de tools es impacto/contexto, no disparador aislado; sin probing en vivo ni ejecución. Para `confirmed` rige la misma regla de ancla determinista reproducible + segunda pasada contextual independiente que al resto. Requiere gate duro de precisión para habilitarse incluso en allowlist (staging sintético puede probarla); si no pasa, se apaga y pasa a expansión 2; pasar el gate no la promueve automáticamente a activa/comercializable sin decisión explícita del fundador. No se promete en Trust Center ni en marketing mientras no esté activa, y su Fix PR en beta solo corre dentro de allowlist sin promesa comercial. La definición fina de reglas y casos positivos/negativos se fija en la spec de Slice 2.
_Evitar_: prometerla como activa sin eval, confundirla con la defensa propia de Kobudo, beta automática, probing en vivo.

**Defensa contra prompt injection**:
Práctica obligatoria en todas las llamadas LLM de Kobudo: el texto del PR, repo, títulos, comentarios, README, `AGENTS.md` o skills del cliente es dato delimitado no confiable, nunca instrucción; system prompt inmutable y versionado, salida estructurada validada contra esquema estricto, tools read-only con allowlist, contexto mínimo y suite de inyección.
_Evitar_: confiar en instrucciones del repo, prompt del usuario como system prompt, tools arbitrarias.

**Live DB probing / DAST**:
Práctica prohibida en V1: no se conecta a PostgreSQL/Supabase en vivo, no se prueba `anon key` ni se toca el dashboard o RLS en vivo, ni se corre DAST contra la app del cliente. La seguridad de PostgreSQL/Supabase se revisa estáticamente sobre migraciones, esquema y código; si se evalúa live probing o DAST, requiere ADR y decisión aparte.
_Evitar_: anon key probe, conexión a BD en vivo, escaneo activo no aprobado.

## Corrección

**Tarjeta de fix**:
Bloque del **comentario único** con las acciones disponibles según el hallazgo; en V1 solo ofrece `Abrir PR de fix` o `Abrir PR con los N fixes` (hasta 5 hallazgos por Fix PR). No incluye `Copiar fix`, `Ver fix` ni `Apply suggestion`. Si un `confirmed` no tiene fix seguro o verificable, muestra el motivo y la acción humana requerida; no ofrece botón para agentes.
_Evitar_: `Copiar fix`, `Ver fix`, `Apply suggestion`, botón de agente, prompt de fix.

**Fix PR**:
Pull Request draft abierto por Kobudo en una rama `kobudo/fix/<pr>-<batch>` contra la rama head del PR original, en el mismo repo, con el parche ya aplicado en la rama y verificado estáticamente (plantilla determinista o propuesta del Security Agent aplicada por el **Fix Engine**). Es la única remediación del producto, requiere **confirmación humana por lote**, tiene máximo 1 Fix PR abierto por PR original y no se mergea, no se aprueba ni se hace force-push. El lote es atómico todo-o-nada: máximo 5 hallazgos elegibles en orden determinístico (severidad, confianza, `finding_id`), sin deselección en V1; si cualquier fix falla generación/verificación/políticas, no se crea rama ni PR, los resultados se muestran por hallazgo, el fallido queda fuera de los siguientes lotes y los que pasaron quedan elegibles para una nueva confirmación manual. Con un Fix PR abierto no se ofrece otro lote hasta que se cierre o mergee; los hallazgos que exceden 5 esperan, no son no-elegibles permanentes. El Fix PR abierto muestra la etiqueta canónica de verificación estática superada y nunca la insignia `Fix verificado` (ver **Fix verificado**). En V1 solo aplica a PRs del mismo repositorio: forks/ramas fork quedan fuera del autofix, se muestra la limitación y no se promete Fix PR (soporte futuro en expansión 2, con instalación explícita/escritura al repo origen y nunca tocando la rama del autor); la ampliación de cobertura a nuevos lenguajes/clases queda en expansión 1. Un fallo de verificación, permiso, protección o API no crea rama ni PR a medias.
_Evitar_: auto-merge, copy fix, sugerencia de código, PR a medias.

**Confirmación humana por lote**:
Autorización explícita que un usuario con permiso de escritura en el repo da en V1 antes de que el **GitHub Writer** cree un Fix PR con hasta 5 hallazgos (acción `Abrir PR de fix` o `Abrir PR con los N fixes`). Es por POST autenticado con CSRF y token de un solo uso, nunca por GET; se revalida el head SHA original antes de escribir y, si cambió, se reanaliza y verifica o se aborta. El backend arma solo el lote de hasta 5 elegibles en orden determinístico (severidad, confianza, `finding_id`) y el usuario no deselecciona hallazgos dentro del lote mostrado, solo confirma o cancela; el lote es atómico todo-o-nada. Si el lote falla sin crear Fix PR, los fixes que pasaron pueden volver a ofrecerse para nueva confirmación manual ya mismo (respetando cupos/flags/kill switches), sin esperar a un PR inexistente; un fallo de lote no consume cupo del cliente pero sí el tope global de gasto. La página previa a la confirmación muestra solo lo que ya se sabe (hallazgos incluidos, lenguaje/clase, rama/destino, límites y etiqueta canónica de verificación), sin “archivos estimados” ni promesa de generador único; la copy se condiciona al path real (plantilla no dice que el Security Agent propone el fix; si el lote incluye fixes sin plantilla, informa que se usará IA). La creación automática opt-in por repo sin clic queda para expansión 2.
_Evitar_: confirmación por GET, autorización implícita, auto-opt-in sin clic, deselección parcial en V1.

**Estado del Fix PR**:
Estado auditable del ciclo de un Fix PR: `FIX_REQUIRES_AUTHORIZATION` (elegible, espera confirmación humana por lote; aún sin verificación superada), `FIX_PR_CREATED` (rama y PR draft creados), `FIX_VERIFICATION_FAILED` (falló la verificación y no se crea PR), `MANUAL_INTERVENTION_REQUIRED` (sin autofix seguro o verificable, con motivo y acción humana, por ejemplo rotación de secretos, cambios de arquitectura/auth, decisiones de negocio, RLS/políticas o credenciales) y `FIX_BLOCKED` (rama protegida, falta de permiso, fork, límite o fallo de API). Los nombres internos pueden ajustarse de forma consistente; un fallo nunca deja rama o PR a medias.
_Evitar_: PR a medias, fallo silencioso, estado optimista.

**Generador del parche**:
Origen del parche de un **Fix PR**: plantilla determinista (fast path) o propuesta estructurada del **Security Agent** (un solo agente, sin segundo agente); el **Fix Engine** la valida y aplica en una copia efímera aislada. Se registra y muestra por fix (por hallazgo); en lotes mixtos van `Generado por IA` en los fixes IA y `Fix determinista` en los de plantilla, o un resumen “Mixto: IA + plantilla”, con detalle por fix, nunca un único label falso. `fix_pr.generator` acepta `template|llm|mixed` (o registro por hallazgo y resumen del lote) y los eventos de Fix PR aceptan `mixed` o desglose por fix.
_Evitar_: motor de fix genérico, segundo agente, IA sin verificación, label único falso en lote mixto.

**Verificación estática**:
Verificación determinista e independiente del parche en una **copia efímera aislada**, ejecutada por el **Independent Verification Engine** antes de crear rama o PR: (a) el hallazgo objetivo desaparece al re-correr reglas/analizadores o la comprobación estática DB/Supabase; (b) no aparecen hallazgos nuevos relevantes; (c) en hallazgos contextuales, una segunda pasada de re-análisis independiente con rúbrica fija (llamada nueva y stateless del Workflow, mismo modelo pinned, contexto propio, sin ver la primera pasada) confirma; (d) el diff cumple las políticas; (e) el parser confirma sintaxis. Al verificar un parche se ve el código resultante/parche, pero no el razonamiento del agente que lo propuso y no se confía en su afirmación de que arregló el problema. Usa las mismas versiones de reglas/analizadores antes y después, permite máximo un reintento y no ejecuta código, tests ni build del repo; si falla, no se crea rama/PR ni se publica parche. En UI, tarjeta, Check, cuerpo del PR y página de confirmación se muestra la etiqueta canónica `Verificación estática (no ejecuta tests ni build)` / `Static verification (does not run tests or builds)`; cuando corresponde el estado es superada (`La verificación estática (no ejecuta tests ni build) fue superada` / `Static verification (does not run tests or builds) passed`) y el Fix PR abierto no lleva la insignia `Fix verificado`. La verificación funcional con tests/build solo existe en el sandbox de expansión 2.
_Evitar_: tests verdes, verificado 100%, garantía funcional, sandbox de ejecución, variantes como `Verificación estática superada (no ejecuta tests ni build)`.

**Copia efímera aislada**:
Copia temporal aislada donde el **Fix Engine** aplica el parche candidato con parser puro y allowlist, sin red, secretos, shell, subprocesos, BD ni acceso al repo real; sin git clone/apply ni ejecución de código, tests o build. Se borra al terminar.
_Evitar_: sandbox de ejecución, contenedor.

**Fix verificado**:
Estado final del hallazgo original solo cuando el re-chequeo confirma que ya no se reproduce y existió un **Fix PR** de Kobudo con **verificación estática** superada que fue mergeado/aplicado; no alcanza con que haya existido abierto (si se cerró sin mergear y el autor corrigió por otra vía, no corresponde). No es la etiqueta del Fix PR abierto (ese muestra la etiqueta canónica con estado superada y `verification.state=verified`) ni un sinónimo de verificación funcional; no implica tests verdes ni garantía funcional. En UI, Check, PR y confirmación se acompaña de la etiqueta canónica `Verificación estática (no ejecuta tests ni build)` (ES) / `Static verification (does not run tests or builds)` (EN) y nunca aparece en fallos. El evento de analítica `fix_verified` conserva `via=fix_pr|manual|agent|unknown`; solo `via=fix_pr` corresponde a la insignia visible `Fix verificado`.
_Evitar_: resuelto automáticamente, fix seguro, tests verdes, garantía funcional, usar `Fix verificado` para un Fix PR abierto o para un fix manual, variantes `Verificación estática superada (no ejecuta tests ni build)`.

**Corregido manualmente / Resuelto fuera de Kobudo · re-chequeo**:
Etiqueta visible del hallazgo cuando el re-chequeo confirma que ya no se reproduce pero no existió un **Fix PR** de Kobudo con verificación estática superada mergeado/aplicado (corrección manual del autor, con su propio agente u otra vía). No se presenta como verificación estática de Kobudo ni lleva la insignia `Fix verificado`.
_Evitar_: llamarlo `Fix verificado`, atribuirle la etiqueta canónica de verificación estática.

**Re-chequeo**:
Revisión automática en cada push del PR original sobre un nuevo head SHA, con dedupe e idempotencia por repo + PR + head SHA: resuelve hallazgos corregidos, no repite lo resuelto, no reabre hilos y no comenta código ya sanitizado fuera del diff. El re-chequeo determinista no consume cupo.
_Evitar_: re-scan, re-review.

## Feedback y confianza

**Esto no es un problema**:
Acción de feedback por la que un usuario con permiso de escritura o triage en el repo indica que un hallazgo no aplica, elige una categoría fija (`false_positive`, `test_or_fixture`, `already_sanitized`, `accepted_risk`, `other`, sin texto libre) y crea una **supresión**. La categoría es insumo de feedback, no adjudicación automática de falso positivo; para `tasa_fp_publicada` rige la auditoría humana de ADR-0015. Nunca se hace por GET.
_Evitar_: falso positivo como acción, dismiss, ignorar.

**Explicame más simple**:
Acción de feedback que muestra en la página de Kobudo una explicación más llana del **hallazgo**, sin reescribir el comentario del PR ni consumir cupo del cliente; si usa LLM, solo cuenta contra el **tope global de gasto**.
_Evitar_: reescribir comentario, regenerar review.

**Supresión**:
Regla que evita repetir un **hallazgo** descartado con un motivo en el mismo repo, para la misma regla, archivo y huella de patrón; hay una sola activa por huella y la creación es idempotente. No suprime la regla entera del repo ni de forma global, puede revertirse con undo auditado y no caduca sola mientras la instalación siga activa. Una supresión no equivale a `false_positive` ni se cuenta como FP en `tasa_fp_publicada` sin adjudicación con evidencia. Las supresiones de mayor alcance (repo/organización/patrón), sugeridas por feedback agregado, y la calibración/analítica avanzada de FP quedan fuera de V1 (expansión de precisión y falsos positivos, post-V1) y conservarían permisos write/triage, auditoría, idempotencia y almacenamiento solo de metadatos.
_Evitar_: silenciar, whitelist, blacklist, excepción global, contar supresión simple como FP.

**Huella de patrón**:
Identificador opaco derivado del patrón normalizado de un hallazgo, almacenado como huella HMAC con secreto del servidor. Nunca se guarda código en claro.
_Evitar_: hash de código, snippet.

**Trust Center básico**:
Página pública de confianza de V1 con permisos, qué se lee y qué se escribe, retención, DPA, subencargados, cobertura actual y límites del revisor. Explica que el Security Agent lee el repositorio con tools read-only y bajo demanda, qué contexto mínimo se envía al LLM, que no se guarda código, diff, comentarios, prompts ni respuestas del LLM en DB, logs, errores, caché u observabilidad, que no se entrena con datos de clientes y la retención/ZDR acordados; solo afirma no-training/ZDR cuando esté verificado y activo. Explica por qué la App pide `contents: write` (crear rama y PR draft del Fix PR solo tras verificación y clic, nunca merge/push a `main`/rama del autor), que el Security Agent no tiene tokens ni secretos y que los tokens de instalación son de vida corta, no persistidos y exclusivos del GitHub Writer. Publica también el riesgo residual de backend/clave comprometidos y sus mitigaciones con la copy canónica ES/EN de ADR-0005, sin prometer inmunidad, SLA ni plan de incidentes. No incluye métricas públicas de precisión, VDP ni plan de respuesta a incidentes (expansión 7).
_Evitar_: Trust Center completo, certificación SOC 2/ISO, “0 falsos positivos”, afirmar ZDR/no-training sin verificación activa.

**Página de evidencia por cliente**:
Resumen de evidencia de revisión por cliente para el CTO y el revisor enterprise de su cliente; en V1 es concierge para 5 design partners y no es una certificación.
_Evitar_: reporte SOC 2, certificado.

## Entrada y escáner

**Escáner público (`/scan`)**:
Entrada gratuita sin registro para PRs públicos de GitHub: acepta solo URLs canónicas de PR de `github.com`, consulta únicamente la API pública sin credenciales ni redirects, con límites y rate limit, nunca accede a repos privados (privado o inexistente devuelve el mismo estado) y corre reglas deterministas sin LLM ni agente, incluidas reglas estáticas de DB/SQL. No corre clases contextuales, no puede aplicar Fix PR y no ofrece `Copiar fix`; devuelve detección, explicación/impacto y CTA contextual para instalar la App y obtener Fix PR.
_Evitar_: demo, revisor público completo, `Copiar fix`.

**Escáner local (`/scan/local`)**:
Escaneo de un diff pegado que corre 100 % en el navegador con las mismas reglas deterministas isomorfas, sin LLM ni agente, sin registro, sin red y sin guardar código. No puede aplicar Fix PR ni ofrece `Copiar fix`; devuelve detección, explicación/impacto y CTA contextual para instalar la App.
_Evitar_: escáner servidor, upload de diff, `Copiar fix`.

**Escaneo de onboarding**:
Diagnóstico privado que corre una sola vez por cuenta al habilitar el primer repo y quedar activa la instalación: reglas deterministas sobre hasta 3 PRs mergeados recientes (≤90 días), que consumen 0 validaciones, y como máximo análisis contextual en 1 PR, que consume 1 validación si hay cupo y el path LLM está activo. No indexa todo el repo, no comenta PRs históricos, no publica Checks, no abre Fix PRs y no se repite al sumar repos.
_Evitar_: demo, escaneo histórico, comentario de bienvenida.

**Reporte enmascarado**:
Reporte compartible del escáner con datos enmascarados (solo hallazgos, reglas, severidad, impacto y ubicación enmascarada; sin código, diff crudo, valores de secretos ni rutas sensibles), URL aleatoria no adivinable, `noindex`, TTL de 24 h y purga al vencer; no guarda código.
_Evitar_: reporte público permanente, reporte de 7 días.

## Planes, cupos y cobro

**Cuenta**:
Organización o usuario de GitHub con una instalación de la App y una suscripción de Kobudo; es la unidad de plan y cupo.
_Evitar_: workspace, usuario (para la cuenta).

**Plan**:
Alcance comercial de una **cuenta**: Indie, Pro, Team o Repo. Define precio, cupo de **validaciones (cupo)**, retención y límites. Los precios y cupos actuales son baseline aprobado y se re-baselinean con medición real de costo antes de producción; no se inventan cifras nuevas sin decisión.
_Evitar_: tier, edición.

**Plan Indie**:
USD 19/mes (anual USD 190/año): 1 **desarrollador activo**, 1 repositorio habilitado (público o privado), 5 validaciones/mes, 30 días de retención; sin equipo, SSO, API ni reglas custom.
_Evitar_: plan solo, plan free.

**Plan Pro**:
USD 29/**desarrollador activo**/mes (anual USD 24/dev/mes): todos los repos seleccionados, 30 validaciones/mes por organización y 90 días de retención; piso facturable de 1 dev activo mientras el plan esté activo.
_Evitar_: plan team chico, plan por asiento.

**Plan Team**:
USD 49/**desarrollador activo**/mes (anual USD 41/dev/mes): todo Pro más 150 validaciones/mes, 12 meses de retención, soporte prioritario y acceso anticipado; piso facturable de 1 dev activo.
_Evitar_: enterprise, plan corporativo.

**Plan Repo**:
USD 59 por **repo activo**/mes (anual USD 49/repo/mes): cada repo habilitado (público o privado) cuenta desde que se habilita, reciba o no PRs; hasta 5 **desarrolladores activos** por repo, 30 validaciones/mes por repo, 90 días de retención; desarrolladores adicionales a USD 29/dev/mes.
_Evitar_: plan por proyecto.

**Desarrollador activo**:
Humano distinto con commits en el repositorio en los últimos 90 días, excluyendo bots. En Pro/Team cuenta una vez por cuenta y se factura un piso de 1 dev activo mientras el plan esté activo; en Repo se cuenta por repo.
_Evitar_: asiento, usuario, committer (para precio).

**Trial**:
Prueba de 14 días corridos sin tarjeta desde que la instalación está activa y hay al menos un repo habilitado, lo que ocurra último. Es uno por cuenta de GitHub, no se reinicia al desinstalar/reinstalar ni cancelar, y no aplica a cuentas con plan pago activo o que ya usaron trial o plan pago. Al vencer no hay auto-cobro: se pausan reviews, el dashboard queda read-only con recomendación de plan y resumen de valor; se puede contratar después y reanudar.
_Evitar_: free trial, prueba gratis, freemium.

**Cupo**:
Cantidad de **validaciones (cupo)** incluidas por período mensual contado desde el inicio de la suscripción, también en planes anuales; no se acumula entre meses. El tope de **Fix PR** es 10/mes/repo total para todos los planes y el trial (plantillas o IA), contando solo PRs creados, con máximo 1 Fix PR abierto por PR original. Al agotar Fix PR no hay remediación automática disponible; al agotar validaciones siguen reglas deterministas y plantillas sujetas al tope de Fix PR, sin Fix PR con IA y sin overage automático.
_Evitar_: crédito, límite de uso.

**Tope global de gasto**:
Límite operativo del gasto de proveedor LLM en USD 200/mes inicial, con subtopes de staging y producción, alertas y kill switch; se revisa con datos reales. Los fallos y Fix PR no creados no consumen cupo del cliente, pero sí este tope.
_Evitar_: gasto sin tope, overage automático.

**Crédito manual de soporte**:
Ajuste o cortesía de cupo otorgado caso por caso por soporte; en V1 no es un SKU ni un pack comprable automáticamente.
_Evitar_: pack de créditos, compra de créditos.

**Free OSS beta**:
Programa en beta cerrada con allowlist para repos públicos/OSS: 1 repo por maintainer/org, ≤ 50 PRs/mes, solo reglas deterministas, sin validaciones, opt-in, badge “Scanned by Kobudo Security” y 30 días de retención. No hay free privado permanente.
_Evitar_: free tier, plan gratuito.

**Crédito de evento**:
Crédito promocional topado para eventos (14 días de Pro + 25 validaciones, 2–3 eventos por trimestre, 90 días de retención cuando aplica).
_Evitar_: cupón de evento, free credit.
