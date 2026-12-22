# Spec — Slice 1: Esqueleto vertical

Status: ready-for-agent
Slug: `slice-1-esqueleto`
Fuentes: `GLOSSARY.md`, `docs/adr/0001-stack-hosting-y-monorepo.md`, `0002-jobs-worker-persistente.md`, `0003-auth-sesiones-y-acceso-a-datos.md`, `0005-github-app-permisos-y-escritura.md`, `0007-datos-tokens-y-retencion.md`, `0012-analitica-privacidad-y-subencargados.md`, `WORKFLOW-KOBUDO-V1.md` §8.1 y §10, `PRD-Kobudo-Security.md` §7.

## Problem Statement

Hoy el proyecto es solo documentación: no existe una aplicación ejecutable que revise Pull Requests. Un equipo que abre o actualiza un PR en un repositorio con la GitHub App instalada no recibe todavía ningún análisis, comentario ni Check de Kobudo, y no hay una base de código que demuestre el flujo vertical completo sobre GitHub.

Sin esta slice tampoco existe el motor de Reglas deterministas isomorfo ni la infraestructura de webhook, jobs, worker persistente, metadatos y re-chequeo sobre los que se construyen las slices siguientes. La verificación en staging necesita un esqueleto real, no mocks, que reciba un webhook de PR, lea el diff, produzca Hallazgos y mantenga actualizado un Comentario único y un Check de Kobudo.

## Solution

Con la GitHub App de staging instalada manualmente en un repositorio de prueba, Kobudo recibe el webhook de Pull Request, valida su firma y encola un job sin procesar nada en el request. Un worker persistente reclama el job, obtiene un token de instalación on-demand, lee el diff del PR mediante la API de GitHub y ejecuta 2–3 Reglas deterministas de alta señal para TypeScript/JavaScript dentro de `packages/rules`, un paquete puro e isomorfo.

El resultado se persiste solo como metadatos: nunca se guarda código, diff, prompts, cuerpo del comentario ni tokens. Kobudo publica un único comentario agregado por PR y un Check de Kobudo básico con estado, resumen y enlace, sin JSON para agentes. En cada push se re-chequea el PR: los Hallazgos corregidos se resuelven y dejan de mostrarse, los resueltos nunca se repiten ni se reabren, y el mismo Hallazgo conserva su ID estable entre pushes aunque cambie su línea.

La slice suma además un seam de eventos de embudo PostHog tipado y no-op, que por defecto no hace llamadas de red ni envía datos y queda listo para encenderse en Slice 7. No incluye Fix PR, LLM, cobro, escáner ni onboarding.

## User Stories

1. Como desarrollador de un repositorio con la GitHub App instalada, quiero que abrir un Pull Request dispare una Revisión de PR automática, para recibir seguridad al instante sin configurar reglas ni ejecutar comandos manuales.
2. Como revisor del PR, quiero que Kobudo publique un solo Comentario único agregado, para no sufrir una pared de comentarios separados.
3. Como revisor, quiero ver en el Comentario único mis Hallazgos agrupados por severidad con ícono y texto, no solo con color, para entender rápido qué requiere atención.
4. Como revisor no especialista en seguridad, quiero que cada Hallazgo muestre regla, archivo y línea, explicación llana e impacto, para evaluar el problema sin ser especialista en AppSec.
5. Como desarrollador, quiero que las Reglas deterministas cubran patrones de alta señal en TypeScript/JavaScript y no patrones dudosos, para confiar en los Hallazgos y no tratarlos como ruido.
6. Como desarrollador, quiero que cada Hallazgo tenga un ID estable entre pushes, para que seguirlo a lo largo de un PR no dependa de que la línea haya quedado igual.
7. Como autor del PR, quiero que en cada push se re-chequee el diff actual, para ver si corregí el problema sin repetir el mismo comentario.
8. Como autor del PR, quiero que un Hallazgo corregido se resuelva y desaparezca de los Hallazgos activos, para saber que el problema quedó atrás.
9. Como autor del PR, quiero que un Hallazgo resuelto no se repita ni se reabra en pushes posteriores, para no volver a discutir algo ya corregido.
10. Como autor del PR, quiero que Kobudo no comente código que ya no está en el diff o que fue sanitizado fuera de él, para no recibir observaciones sobre cambios viejos.
11. Como autor de un PR sin problemas, quiero un Comentario único breve y un Check de Kobudo honesto que indiquen que se revisó el diff sin Hallazgos, para saber que la revisión efectivamente corrió.
12. Como autor del PR, quiero que, si la revisión no puede completarse, el Check de Kobudo muestre el estado `inconcluso` con el motivo visible, para no confundir un error con un falso “sin hallazgos”.
13. Como autor del PR, quiero ver un Check de Kobudo con estado, resumen y enlace al contexto de la revisión, para enterarme del resultado desde la pestaña de Checks sin buscar a mano.
14. Como mantenedor, quiero que el Check de Kobudo sea básico y no publique JSON ni acciones para agentes, para mantener el alcance V1 acordado.
15. Como operador de la App, quiero que el endpoint del webhook rechace solicitudes con firma inválida y no encole ni procese nada, para que nadie pueda falsificar eventos de revisión.
16. Como operador, quiero que el handler del webhook solo valide y encolé el job, y responda rápido sin leer el diff ni correr reglas, para cumplir con la responsabilidad de responder a GitHub en el request web.
17. Como operador, quiero que un webhook duplicado del mismo repositorio, PR y head SHA no duplique jobs, revisiones, comentarios, Checks ni Hallazgos, para que los reintentos de GitHub sean inofensivos.
18. Como operador, quiero que el worker persistente reclame jobs con lease, reintente con backoff y recupere trabajo tras un reinicio, para que una Revisión de PR no se pierda ni se duplique.
19. Como operador, quiero que un job de un head SHA viejo no pise el estado de uno más nuevo, para que dos pushes rápidos converjan en la revisión del último commit.
20. Como operador, quiero que un fallo transitorio de la API de GitHub se reintente y, si persiste, deje el Check de Kobudo en `inconcluso` con motivo, para no reportar un resultado falso.
21. Como responsable de privacidad, quiero que la base de datos, los logs, la observabilidad y la analítica no contengan código, diff, prompt, token ni cuerpo de comentario, para cumplir la promesa de no guardar código del cliente.
22. Como responsable de seguridad, quiero que el token de instalación de GitHub se obtenga on-demand y viva solo en memoria durante el job, sin persistirse ni loguearse, para limitar la exposición de credenciales.
23. Como responsable de seguridad, quiero que la huella de patrón se guarde solo como HMAC-SHA256 con secreto del servidor, para deduplicar Hallazgos sin almacenar código en claro.
24. Como encargado de privacidad, quiero que el seam de eventos de embudo PostHog sea tipado y no-op en Slice 1, sin red ni SDK, para preparar la analítica futura sin activar PostHog todavía.
25. Como encargado de privacidad, quiero que cualquier evento que use el seam sea anónimo y no incluya PII ni identificadores de GitHub, código ni diff, para cumplir ADR-0012 cuando se encienda en Slice 7.
26. Como usuario del producto en evolución, quiero que las Reglas deterministas vivan en un paquete puro e isomorfo, para que el mismo motor se reutilice después en el worker y en el escáner del navegador sin reescribirlo.
27. Como operador de staging, quiero instalar manualmente la GitHub App con los permisos exactos de V1 en un repositorio de prueba, sin UI de onboarding, para validar el flujo de extremo a extremo cuanto antes.
28. Como revisor de seguridad, quiero que la App use los permisos exactos `contents: write`, `pull_requests: write`, `checks: write` y `metadata: read`, sin permisos ni scopes adicionales, para respetar el contrato de permisos de V1.
29. Como responsable de producto, quiero que esta slice no consuma cupo de validaciones, para que las reglas deterministas, el Comentario único, el Check y el Re-chequeo sigan siendo gratuitos frente al cupo.
30. Como desarrollador, quiero que las respuestas de reglas, comentario y Check sean deterministas para el mismo diff, para poder probar y confiar en los resultados repetibles.
31. Como equipo de construcción, quiero un Esqueleto vertical desplegado en staging con `web`, `worker` y persistencia real, para que las slices siguientes reutilicen webhook, jobs, comentario, Check y re-chequeo en lugar de inventar otra base.
32. Como dueño del sprint, quiero evidencia en staging de un PR sembrado con Comentario único y Check, y de un push que corrige el Hallazgo sin repetirlo ni reabrirlo, para dar el Gate de Slice 1 con evidencia real.

## Implementation Decisions

### Stack, estructura y alcance técnico

- Monorepo pnpm con TypeScript estricto: `apps/web` con Next.js App Router y `apps/worker` como servicio persistente separado en Railway, desplegados ambos desde el mismo repositorio. `packages/rules` es un paquete puro e isomorfo, sin dependencias de Node ni código de servidor, reutilizable por worker y navegador.
- Persistencia en Postgres gestionado de Supabase mediante Drizzle ORM, exclusivamente server-side. Sin consultas a tablas desde el navegador y sin RLS como control de acceso principal. En Slice 1 no hay login de usuario ni UI de producto.
- GitHub App única instalada manualmente en staging sobre un repositorio de prueba, con exactamente `contents: write`, `pull_requests: write`, `checks: write` y `metadata: read`. No se agregan permisos, scopes, eventos ni Apps adicionales.
- Las lecturas y escrituras de GitHub se hacen desde el servidor con la GitHub App instalada. El token de instalación se obtiene on-demand al procesar un job, vive solo en memoria durante ese paso y no se persiste ni se loguea.
- La slice es el primer esqueleto ejecutable; no hay código previo ni seams existentes. Los únicos seams de prueba acordados son los dos de la sección Testing Decisions; no se agregan seams nuevos.

### Entrada de webhook

- El endpoint HTTP de webhook acepta eventos `pull_request` de GitHub para las acciones `opened`, `synchronize` y `reopened`. Eventos o acciones no soportados se responden rápido y se ignoran sin encolar.
- Toda solicitud debe traer una firma `X-Hub-Signature-256` válida contra el secreto del webhook. Una firma ausente, malformada o inválida se rechaza con respuesta 4xx y no produce job, llamada a GitHub ni procesamiento. El secreto nunca se loguea.
- El handler solo valida firma y payload mínimo, deduplica y encola un job con metadatos de instalación, repositorio, número de PR, head SHA y acción; después responde 2xx sin esperar el procesamiento. No lee el diff, no pide token de instalación, no ejecuta reglas, no escribe comentarios ni Checks y no hace trabajo largo en el request web (ADR-0002).
- El alta de job es idempotente por repositorio + número de PR + head SHA: una entrega repetida del mismo webhook o de un mismo head SHA no crea otro job ni otra Revisión de PR. Se conserva solo la información mínima del evento necesaria para encolar; nunca el body completo ni el diff.

### Jobs y worker persistente

- Los jobs viven en una tabla de Postgres y se reclaman con lease con vencimiento. El worker persistente hace polling cada pocos segundos, ejecuta un paso acotado por job y encadena otro job solo si hace falta más trabajo.
- Los reintentos usan backoff y la recuperación de leases vencidos cubre reinicios del worker. La ejecución es at-least-once pero los efectos externos y la persistencia son idempotentes.
- Al procesar un job, el worker obtiene el token de instalación on-demand, lee los metadatos del PR y los archivos/diff cambiados desde la API de GitHub, normaliza el diff en memoria y llama al analizador puro de `packages/rules`.
- Si hay un job de un head SHA anterior a uno ya procesado para el mismo PR, el resultado viejo no sobreescribe el estado actual ni publica un estado más reciente en el PR.
- Ante fallos transitorios de GitHub se reintenta con backoff. Si la revisión no puede completarse tras los reintentos, el Check de Kobudo del head SHA correspondiente queda en estado `inconcluso` con motivo visible; nunca se reporta `sin hallazgos` ante un fallo.

### Reglas deterministas en `packages/rules`

- `packages/rules` expone un contrato puro: recibe un diff normalizado de un PR y devuelve una lista determinista de Hallazgos con ID de regla estable, severidad orientativa, archivo, línea, explicación llana, impacto y un descriptor normalizado del patrón en memoria.
- El paquete no usa APIs de Node ni de servidor, no accede a red, filesystem, variables de entorno, reloj, aleatoriedad ni secretos, no ejecuta código del repositorio y no usa LLM. El mismo contrato debe poder ejecutarse en browser y en Node.
- Para Slice 1 se implementan 3 Reglas deterministas sobre líneas agregadas de archivos TypeScript/JavaScript (`.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`), con severidad orientativa alta:
  1. **`js-dynamic-code-execution`**: detecta ejecución dinámica de código (`eval(...)`, `new Function(...)`) agregada en el diff.
  2. **`js-command-injection`**: detecta llamadas a `exec`/`execSync` de `child_process` con un comando no literal (variable, interpolación o concatenación) agregado en el diff.
  3. **`js-unsafe-html-sink`**: detecta escrituras o inserciones dinámicas en sinks HTML (`innerHTML`, `outerHTML`, `insertAdjacentHTML`, `dangerouslySetInnerHTML` con valor no literal) agregadas en el diff.
- Cada regla tiene casos positivos y negativos explícitos y no marca líneas eliminadas, archivos fuera del diff ni sufijos de lenguaje no soportados. El mismo diff normalizado produce siempre los mismos Hallazgos en el mismo orden.
- El paquete emite el descriptor normalizado del patrón solo en memoria; el servidor calcula el HMAC-SHA256 con secreto del servidor y persiste únicamente la huella y los metadatos del Hallazgo. El descriptor en claro no se guarda, no se loguea y no sale en analítica.

### Comentario único y Check de Kobudo

- Cada PR mantiene exactamente un Comentario único: se crea en la primera revisión completada y se actualiza en su lugar en cada push posterior usando el ID de comentario persistido. Nunca se crea un segundo comentario para el mismo PR.
- El Comentario único muestra los Hallazgos activos agrupados por severidad con ícono y texto, explicación llana, impacto y ubicación (archivo y línea). No incluye todavía acciones de fix, links de feedback, botón para agentes ni JSON estructurado; tampoco copia código crudo, diff ni valores secretos.
- En un PR sin Hallazgos, el Comentario único es breve e indica que se revisó el diff actual sin Hallazgos. Si un re-chequeo resuelve todos los Hallazgos, el mismo comentario se actualiza a un estado breve sin Hallazgos activos, sin crear otro comentario.
- Cada head SHA de PR tiene un Check de Kobudo asociado, creado/actualizado en su lugar y sin duplicarse ante reintentos. El Check publica estado, resumen legible y un enlace al contexto de la revisión (el Comentario único cuando existe; el PR si todavía no existe). No publica JSON, esquema para agentes, acciones ni `output` estructurado para máquinas.
- Estados del Check de Kobudo: `en curso`, `sin hallazgos` (conclusión de éxito), `hallazgos` (conclusión neutral, informativa y no bloqueante) e `inconcluso` con motivo visible. Un fallo posterior de un re-chequeo no borra el resultado histórico de otro head SHA.
- Los textos del Comentario único y del Check no prometen que el código sea seguro ni que un fix sea funcionalmente correcto; describen la revisión y sus Hallazgos con el lenguaje del glosario.

### Hallazgos, ID estable, idempotencia y Re-chequeo

- Un Hallazgo persistido guarda solo metadatos: ID estable, instalación/repositorio/PR, regla, archivo, línea, severidad, huella de patrón HMAC-SHA256 normalizada, estado (`abierto`/`resuelto`), head SHA donde se vio por primera vez y última vez, y timestamps. No guarda el patrón original, el código ni el diff.
- El ID estable de un Hallazgo se deriva de repositorio + PR + regla + archivo + huella HMAC normalizada (con un ordinal estable si hay repeticiones idénticas del mismo patrón en el archivo). No depende del número de línea ni del head SHA: si el patrón se mueve de línea entre pushes, conserva el mismo ID y se actualiza su línea.
- La deduplicación de Hallazgos dentro de una revisión y entre reintentos usa repositorio + PR + head SHA + ID de Hallazgo: un mismo Hallazgo no se inserta dos veces ni aparece duplicado en el Comentario único.
- En cada push (`synchronize`, o `reopened` cuando corresponda revisar el head actual) se ejecuta un Re-chequeo sobre el diff actual:
  - Un Hallazgo abierto que sigue apareciendo conserva su ID, actualiza línea/último head y sigue activo.
  - Un Hallazgo abierto que ya no aparece en el diff actual se marca `resuelto`, sale de los Hallazgos activos del Comentario único y no se vuelve a listar.
  - Un Hallazgo resuelto nunca se reabre ni se repite en revisiones futuras del mismo PR; su ID queda terminal.
  - Solo se analizan líneas agregadas del diff actual; código eliminado, código viejo fuera del diff y archivos no soportados no generan Hallazgos.
- Un webhook repetido para el mismo repositorio + PR + head SHA no crea un segundo job ni vuelve a publicar comentario/Check; si el job ya fue procesado, el efecto es un no-op observable. Un job viejo no puede reabrir un Hallazgo resuelto ni revertir el estado del head más reciente.

### Datos, tokens, logs y privacidad

- Solo se persisten metadatos permitidos por ADR-0007: instalación, repositorio, PR, head SHA, revisiones, Hallazgos con huella HMAC, IDs de comentario y Check, jobs/leases/intentos y timestamps. La base no contiene código, diff, parches, cuerpo de comentario, prompts, respuestas de LLM, cuerpos de request/response ni tokens.
- Los logs, errores, trazas y cualquier observabilidad tampoco contienen código, diff, prompts, tokens, secretos ni cuerpos de request/response. Los identificadores de repositorio/PR pueden usarse para operar el job, pero nunca se envían a analítica.
- El token de instalación de GitHub se pide al momento de ejecutar el job, se usa en memoria y se descarta; no se guarda en base, archivos, logs ni localStorage. La clave privada de la App, el secreto del webhook y el secreto HMAC viven solo en variables de entorno/secretos de despliegue.
- El acceso a datos es Drizzle server-side; no hay acceso directo del navegador a Postgres ni RLS como control principal.
- La retención por ventana de plan y la purga por desinstalación se integrarán cuando existan onboarding/cobro (fuera de Slice 1); esta slice ya cumple la regla de no almacenar código y de minimizar metadatos.

### Analítica PostHog no-op

- Se define un puerto tipado de eventos de embudo con el catálogo de eventos del embudo V1 (`scan_page_view`, `scan_valid`, `signup`, `app_install`, `first_finding`, `first_fix`, `pql`, `paid`) y propiedades anónimas permitidas. El tipo rechaza propiedades con PII, identificadores de GitHub, código o diff.
- En Slice 1 la implementación cableada en producción es un no-op: no hay SDK de PostHog, clave de API, llamadas de red, cookies, session replay, autocapture, IP ni GeoIP. El encendido real queda para Slice 7 con PostHog Cloud EU.
- El puerto se invoca solo server-side y cualquier evento que se emita en el futuro debe ser anónimo: sin PII, sin identificadores de GitHub (usuario, instalación, repositorio, PR, commit) y sin código, diff ni tokens. Los tests pueden inyectar un grabador en el seam 2 para verificar la forma del evento sin activar PostHog.
- No se renombran eventos del embudo ni se inventan eventos nuevos fuera del catálogo acordado.

## Testing Decisions

- Los tests prueban comportamiento observable externo, no detalles de implementación ni funciones privadas. Los fixtures son diffs normalizados y payloads de webhook controlados; no se usan credenciales reales ni red externa en tests automáticos.
- Se usan exactamente los dos seams confirmados, sin agregar seams nuevos para formatter, HMAC, re-chequeo ni PostHog:

### Seam 1 — Motor determinista en `packages/rules`

- Se prueba el contrato público del paquete ejecutando el analizador sobre diffs normalizados de TypeScript/JavaScript.
- Se cubren casos positivos y negativos de las 3 reglas, líneas agregadas vs. eliminadas, extensiones no soportadas, dedupe de coincidencias y orden determinista.
- Se verifica que el mismo diff normalizado produce los mismos Hallazgos y que el paquete no importa ni usa APIs de Node ni de servidor, incluyendo una corrida en entorno browser-like/ESM para sostener el isomorfismo que reutilizarán el worker y `/scan/local`.
- La huella HMAC no se calcula en `packages/rules`: el seam 1 verifica el descriptor normalizado en memoria y el seam 2 verifica que lo persistido sea solo el HMAC.

### Seam 2 — Flujo de revisión de extremo a extremo (webhook firmado → job → una pasada del worker)

- Es el seam de integración de la slice: se envía un webhook firmado al handler real, se inspecciona la tabla de jobs y se ejecuta una pasada del worker con un GitHub fake/adaptador controlado, persistencia de prueba (Postgres/Drizzle de test o adaptador de repositorio controlado) y un `AnalyticsPort` grabador; no se llama a la API real de GitHub.
- Firma de webhook inválida: se rechaza con 4xx, no se crea job, no se pide token de instalación, no se llama a GitHub ni se ejecutan reglas. El handler válido solo valida y encola: en el request no hay lectura de diff, ni ejecución de reglas, ni publicación de comentario/Check; el trabajo sucede en la pasada del worker.
- Idempotencia/dedupe por repositorio + PR + head SHA + Hallazgo: un webhook duplicado para el mismo repositorio + PR + head SHA no crea otro job ni otra Revisión de PR; reintentar el job no duplica Hallazgos, Comentario único ni Check; el mismo Hallazgo no aparece dos veces dentro de una revisión ni entre reintentos.
- Ciclo de vida: en un push que corrige el Hallazgo, el Hallazgo se resuelve, desaparece de los activos del Comentario único, el mismo comentario se actualiza sin crear otro y no se reabre en pushes posteriores; si un patrón se mueve de línea conserva el mismo ID de Hallazgo estable entre pushes; líneas eliminadas y código fuera del diff no generan Hallazgos; un push que resuelve todo deja un comentario breve sin Hallazgos activos.
- Comentario y Check: se verifica un solo Comentario único con Hallazgos agrupados por severidad, explicación/impacto/ubicación, breve cuando no hay Hallazgos; Check de Kobudo con estado, resumen y enlace al contexto, sin JSON ni acciones para agentes; el Check de un head SHA se actualiza sin duplicarse y un job viejo no pisa el estado del head más nuevo.
- Datos y seguridad: se inspeccionan la base, los logs capturados, los eventos de analítica y las llamadas al GitHub fake para verificar que nunca se persisten ni loguean código, diff, prompts, secretos, tokens ni cuerpo de comentario; que el token de instalación se obtiene on-demand y no se persiste; que el Hallazgo persistido tiene huella HMAC-SHA256 normalizada y no el patrón en claro.
- Fallos: un error de GitHub que agota reintentos deja el Check en `inconcluso` con motivo visible y no publica `sin hallazgos`.
- PostHog: la implementación cableada en producción durante Slice 1 es no-op (sin red/SDK/keys); el grabador del test confirma que cualquier evento emitido es anónimo, del catálogo tipado y sin PII, identificadores de GitHub, código ni diff.
- Prior art: no existen tests previos ni seams de código en este repositorio (hoy solo hay documentación). Esta slice establece el patrón de tests puros en `packages/rules` y de integración con dobles en el flujo de revisión.
- La prueba real contra GitHub App, Railway y Supabase en staging se hace después con `/create-verification-skill` y `verify` como Gate de Slice 1; no reemplaza a los seams anteriores y los seams no reemplazan a staging.

## Out of Scope

- Fix PR, plantillas deterministas, `Apply suggestion`, `Copiar fix`, tarjeta de fix, botón “Copiar instrucción para mi agente”, Check JSON para agentes y todo el kit agent-native (Spec 07/E-Fix).
- LLM, análisis contextual, validación selectiva, proveedor Anthropic, prompts, cupo de validaciones y tope de gasto (Slice 2 y Slice 4).
- Feedback en el PR, login GitHub/sesión, páginas de feedback, supresiones, undo y auditoría (Slice 2).
- Onboarding, pantalla de permisos/privacidad, login de usuario, onboarding mínimo, Trust Center básico, retención pública y páginas de producto (Slice 5a).
- Cobro self-serve, trial, planes, cupos, Polar, impuestos, portal de cliente, upgrades y medición de devs/repos (Slice 5b).
- Escáner público `/scan`, `/scan/local`, reporte enmascarado y rate limits (Slice 6).
- Analítica PostHog real, SDK, clave, red, cookies, replay/autocapture, IP/GeoIP, atribución y eventos de embudo encendidos (Slice 7); en Slice 1 solo existe el puerto no-op tipado.
- Página de evidencia por cliente, Founding Benchmark, GTM, listings, free OSS beta, event credits, partner/creator y Launch Pack.
- Más lenguajes o reglas fuera de las 3 reglas TS/JS iniciales; cobertura multi-lenguaje, validación selectiva y sandbox de ejecución.
- Ejecutar código del repositorio, tests o build del repositorio; código del cliente en logs, base o analítica.
- Cualquier Spec 02, 03, 04, 07, 08, 09 o expansión numerada del PRD.
- Purga por ventana de plan y desinstalación completa de metadatos; corresponden a las slices de onboarding/cobro.

## Further Notes

- **Gate de Slice 1 (staging):** un PR sembrado en staging recibe un Comentario único y un Check de Kobudo; un push que corrige el Hallazgo lo resuelve sin repetirlo ni reabrirlo; `verify` corre E2E contra staging sin intervención manual y deja evidencia; `/code-review` de la rama no tiene hallazgos graves abiertos; no hay secretos commiteados.
- **Instalación de staging:** la GitHub App se instala manualmente en un repositorio de prueba; no hay UI de onboarding en esta slice. Los secretos de la App, webhook y HMAC se cargan por variables de entorno y nunca se commitean ni se pegan en el chat.
- **Contexto para `/architect`:** debe definir la forma concreta de `Finding` con ID estable, `ReviewRun`, estado del PR/comentario, `Rule` como función pura sobre el diff en `packages/rules` isomorfo, formatter del Comentario único, adaptador de GitHub, persistencia Drizzle, worker/jobs, re-chequeo, puerto de analítica tipado no-op y los dos seams de prueba de esta spec. Debe guardar el sketch en `.scratch/slice-1-esqueleto/architecture.md`.
- **Contexto para `/to-tickets`:** partir de esta spec y de `.scratch/slice-1-esqueleto/architecture.md` en tickets verticales con `Blocked by`, referenciando la arquitectura como contrato de diseño. No agregar alcance fuera de esta spec.
- **Decisiones ya cerradas:** no se reabre el grill; el alcance, stack, permisos, datos, re-chequeo y analítica salen de `GLOSSARY.md` y los ADRs 0001, 0002, 0003, 0005, 0007 y 0012. Las reglas deterministas y el re-chequeo de esta slice no consumen cupo.
