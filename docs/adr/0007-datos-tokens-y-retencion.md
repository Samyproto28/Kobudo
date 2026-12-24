# Datos, tokens y retención

El producto promete no guardar código del cliente y no ejecutar código del repo. Se necesita una regla explícita de qué metadatos se persisten, qué tokens existen y cuánto dura cada registro, incluso cuando el agente lee archivos del repo instalado bajo demanda (ADR-0014).

## Decisión

- Persistir solo metadatos: instalación, repo, PR, head SHA, hallazgo (regla, archivo, línea, severidad, huella normalizada HMAC-SHA256 con secreto del servidor, estado y confianza), IDs de comentario y Check, Fix PR, auditoría de escrituras (usuario, ref/PR, resultado, timestamp), contadores y costo/tokens estimados, estado de cuenta/plan e IDs de Polar.
- El Security Agent puede consultar el repo instalado bajo demanda mediante tools read-only del Harness: listar árbol, leer archivo, buscar símbolos/referencias/imports, AST, callers con límite de saltos, configuración, middleware, rutas, migraciones y manifiestos. Se aplican límites de archivos/bytes/tokens/llamadas/tiempo; se excluyen binarios, `.env`, credenciales, secretos, vendor y archivos gigantes; se protege traversal/symlink y se redactan secretos antes de enviar al LLM si corresponde.
- Solo se envía al LLM contexto mínimo, nunca el repo completo. Se permite un índice efímero por job; no hay índice persistente entre PRs en V1 ni análisis completo inicial/escaneos periódicos completos.
- Feedback: huella + categoría predefinida + usuario y timestamp. Nunca texto libre que pueda contener código.
- Nunca guardar código, diff, cuerpo de comentario, prompts ni respuestas LLM; tampoco en logs, errores, caché ni observabilidad. Sin request/response bodies. Tampoco se persiste el índice del repo ni evidencia técnica en claro: la evidencia existe en memoria durante el job o como metadatos (regla/archivo/línea/severidad/huella/estado/confianza) en la explicación pública.
- **Tokens de instalación (clasificación y retención):** son secretos efímeros y nunca metadatos persistibles. La política durable de emisión, alcance, TTL (~1 h estándar de GitHub), uso exclusivo del GitHub Writer/token broker y no exposición se rige por ADR-0005; el threat model de Fundaciones y la spec/verificación formal de Slice 3 fijan la frontera y sus pruebas. Viven en memoria durante el job del Writer y nunca se escriben en DB, archivos, logs, errores, caché ni observabilidad; el Security Agent, el Harness, el Fix Engine, la verificación y el resto de módulos no pueden leerlos. Token de usuario solo en sesión httpOnly/Secure/SameSite o sesión efímera, nunca en base, logs ni localStorage. La clave privada de la App queda aislada del alcance del agente y de los módulos de lectura.
- Retención móvil por registro, usando la ventana del plan vigente al crearse: Indie 30 días; Pro 90; Repo 90; Team 12 meses; trial 90; free OSS beta 30; event credits 90 si aplica. Si se baja de plan, se purga lo que exceda la nueva ventana.
- **Excepción: supresiones y auditoría de supresión/undo.** Las supresiones activas y la auditoría de creación/undo son estado de configuración del repo y quedan exceptuadas de la retención rodante por plan. Se conservan mientras la instalación siga activa, incluso si el plan está pausado o read-only, y se purgan al desinstalar la App o ante una solicitud de borrado verificada. No contienen código en claro: solo huella HMAC, categoría, usuario y timestamps.
- Al vencer o cancelar plan/trial se pausan reviews, el dashboard queda read-only y cada registro de revisión se purga al cumplir su ventana. Los backups rotan en ≤ 30 días y no se usan para otro fin.
- Desinstalar corta webhooks y jobs, e invalida tokens y credenciales en memoria. Los metadatos se purgan según su ventana y las supresiones/auditoría se purgan en la desinstalación, salvo el mínimo legal de facturación que maneja Polar; también se atiende borrado verificado antes de la ventana.
- El contenido enviado al LLM se rige por el contrato del proveedor (ADR-0008): Anthropic recibe contexto mínimo del repo bajo condiciones de no-entrenamiento/ZDR verificados antes de habilitar cualquier path LLM de producción; no se guarda código ni índice.
- El Trust Center básico publica dos filas separadas: “Metadatos de revisión: ventana del plan” y “Supresiones y auditoría: mientras la instalación siga activa; se borran al desinstalar o a pedido”, además de “no se guarda código, diff ni prompts” y la explicación de lectura de repo por el agente, contexto mínimo enviado al LLM y no entrenamiento/ZDR del proveedor (ADR-0012).

## Considered Options

- Guardar cuerpo del comentario o diff para renderizar: descartado; se regenera desde el diff actual y los metadatos del hallazgo.
- Retención uniforme: descartada; cada plan tiene ventana propia.
- Aplicar la ventana rodante también a las supresiones: descartado porque el hallazgo suprimido reaparecería al vencer la ventana, contradiciendo “la supresión no caduca sola”.
- Leer el repo instalado solo desde el diff: descartado en V1; el agente puede leer el repo bajo demanda con tools read-only para investigar contexto y falsos positivos, sin persistir el código.
- Persistir tokens de instalación o compartirlos con módulos de lectura/agente: descartado; son efímeros, de vida corta, de emisión on-demand y de acceso exclusivo del GitHub Writer/token broker, sin logs ni DB (ADR-0005).
- Persistir índice del repo, código o evidencia técnica: descartado; solo índice efímero por job, evidencia en memoria/metadatos y ventana de retención por plan.

## Consequences

No hay búsqueda de código ni historial de diffs persistido ni índice persistente del repo. Re-chequeos y comentarios se reconstruyen con la información actual del PR. Las supresiones sobreviven a pausas y cambios de plan mientras la App siga instalada, y desaparecen al desinstalar o pedir borrado. Las consultas de analítica solo usan conteos y metadatos sin PII. Los tokens de instalación no dejan rastro persistido: son secretos efímeros, no metadatos, y su ciclo de vida queda acotado al job de escritura del GitHub Writer. La política de tokens vive en ADR-0005 y esta ADR solo fija su clasificación y no persistencia.
