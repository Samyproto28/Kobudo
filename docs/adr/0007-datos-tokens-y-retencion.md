# Datos, tokens y retención

El producto promete no guardar código del cliente y no ejecutar código del repo. Se necesita una regla explícita de qué metadatos se persisten, qué tokens existen y cuánto dura cada registro.

## Decisión

- Persistir solo metadatos: instalación, repo, PR, head SHA, hallazgo (regla, archivo, línea, severidad, huella normalizada HMAC-SHA256 con secreto del servidor, estado), IDs de comentario y Check, Fix PR, auditoría de escrituras (usuario, ref/PR, resultado, timestamp), contadores y costo/tokens estimados, estado de cuenta/plan e IDs de Polar.
- Feedback: huella + categoría predefinida + usuario y timestamp. Nunca texto libre que pueda contener código.
- Nunca guardar código, diff, cuerpo de comentario, prompts ni respuestas LLM; tampoco en logs, errores, caché ni observabilidad. Sin request/response bodies.
- Tokens de instalación on-demand, no persistidos. Token de usuario solo en sesión httpOnly/Secure/SameSite o sesión efímera, nunca en base, logs ni localStorage.
- Retención móvil por registro, usando la ventana del plan vigente al crearse: Indie 30 días; Pro 90; Repo 90; Team 12 meses; trial 90; free OSS beta 30; event credits 90 si aplica. Si se baja de plan, se purga lo que exceda la nueva ventana.
- **Excepción: supresiones y auditoría de supresión/undo.** Las supresiones activas y la auditoría de creación/undo son estado de configuración del repo y quedan exceptuadas de la retención rodante por plan. Se conservan mientras la instalación siga activa, incluso si el plan está pausado o read-only, y se purgan al desinstalar la App o ante una solicitud de borrado verificada. No contienen código en claro: solo huella HMAC, categoría, usuario y timestamps.
- Al vencer o cancelar plan/trial se pausan reviews, el dashboard queda read-only y cada registro de revisión se purga al cumplir su ventana. Los backups rotan en ≤ 30 días y no se usan para otro fin.
- Desinstalar corta webhooks y jobs, e invalida tokens y credenciales en memoria. Los metadatos se purgan según su ventana y las supresiones/auditoría se purgan en la desinstalación, salvo el mínimo legal de facturación que maneja Polar; también se atiende borrado verificado antes de la ventana.
- El contenido enviado al LLM se rige por el contrato del proveedor (ADR-0008) y figura en el Trust Center.
- El Trust Center básico publica dos filas separadas: “Metadatos de revisión: ventana del plan” y “Supresiones y auditoría: mientras la instalación siga activa; se borran al desinstalar o a pedido”, además de “no se guarda código, diff ni prompts”.

## Considered Options

- Guardar cuerpo del comentario o diff para renderizar: descartado; se regenera desde el diff actual y los metadatos del hallazgo.
- Retención uniforme: descartada; cada plan tiene ventana propia.
- Aplicar la ventana rodante también a las supresiones: descartado porque el hallazgo suprimido reaparecería al vencer la ventana, contradiciendo “la supresión no caduca sola”.

## Consequences

No hay búsqueda de código ni historial de diffs persistido. Re-chequeos y comentarios se reconstruyen con la información actual del PR. Las supresiones sobreviven a pausas y cambios de plan mientras la App siga instalada, y desaparecen al desinstalar o pedir borrado. Las consultas de analítica solo usan conteos y metadatos sin PII.
