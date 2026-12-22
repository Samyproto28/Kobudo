# Kobudo Security

Lenguaje del dominio de Kobudo Security para V1. Define los términos del producto y los sinónimos que se evitan; las decisiones de arquitectura, stack y operación viven en `docs/adr/`.

## Revisión y hallazgos

**Pull Request (PR)**:
Cambio propuesto en un repositorio de GitHub sobre el que Kobudo revisa el diff y su contexto.
_Evitar_: MR, cambio, parche (para el PR).

**Revisión de PR**:
Corrida de análisis de un PR sobre un head SHA concreto, disparada por webhook, push o reintento. Produce o actualiza el **comentario único** y el **Check de Kobudo**.
_Evitar_: scan, escaneo (para PRs revisados por la app), run.

**Hallazgo**:
Problema de seguridad potencial detectado en un PR, con ID estable, ubicación, severidad orientativa, explicación llana, impacto y evidencia revisable.
_Evitar_: alerta, issue, bug, vulnerabilidad confirmada.

**Regla determinista**:
Regla pura que detecta un patrón de seguridad en el diff y los archivos del PR sin usar LLM. No consume cupo.
_Evitar_: linter, regla IA.

**Análisis contextual**:
Capa con LLM que analiza el diff y contexto acotado del PR para detectar y explicar hallazgos que las reglas deterministas no cubren. Opera sin acceso al repo real ni herramientas externas.
_Evitar_: agente, revisión generalista, sandbox.

**Validación selectiva**:
Comprobación acotada de un hallazgo dudoso para confirmarlo o descartarlo (por ejemplo ORM/parameterized, código muerto, fixtures, secreto cifrado). Es distinta de la **validación (cupo)**.
_Evitar_: validación a secas.

**Validación (cupo)**:
Unidad de cupo de un plan: una corrida de IA por repo + PR + head SHA (análisis contextual y, si aplica, la validación selectiva de esa pasada, con hasta un reintento), más una validación adicional por **Fix PR con IA** al crearse cuando al menos un fix usa IA; un Fix PR solo de plantillas consume 0 y uno mixto consume 1. El escaneo de onboarding consume como máximo 1 validación si ejecuta análisis contextual; reglas deterministas, plantillas, comentario único, Check y re-chequeo determinista no consumen. Una operación fallida o un Fix PR no creado no consume cupo del cliente, pero sí el tope global de gasto.
_Evitar_: crédito, corrida de IA, uso de IA.

**Comentario único**:
Único comentario agregado que Kobudo mantiene en cada PR; agrupa hallazgos, feedback y tarjetas de fix. Se actualiza en cada revisión; nunca crea una pared de comentarios.
_Evitar_: comentarios del bot, review comments, pared de comentarios.

**Check de Kobudo**:
Estado de GitHub publicado por la App para indicar en curso, sin hallazgos, hallazgos o inconcluso con motivo. En V1 muestra estado, resumen y enlace; no expone JSON para agentes.
_Evitar_: Check JSON (para V1), status externo.

**Inconcluso**:
Estado honesto de una revisión que no pudo completarse o decidirse, siempre con motivo visible.
_Evitar_: error genérico, fallo silencioso.

## Corrección

**Tarjeta de fix**:
Bloque del **comentario único** con las acciones disponibles según el hallazgo: `Abrir PR de fix` o `Abrir PR con los N fixes`, `Apply suggestion` y `Copiar fix`. Solo muestra acciones disponibles; en V1 no ofrece botón para agentes.
_Evitar_: botón de agente, prompt de fix.

**Fix PR**:
Pull Request draft abierto por Kobudo en una rama `kobudo/fix/<pr>-<batch>` contra la rama head del PR original, con un parche generado por plantilla determinista o IA y verificado estáticamente. No se mergea automáticamente.
_Evitar_: autofix, auto-merge, fix aplicado.

**Generador del parche**:
Origen del parche de un **Fix PR**: plantilla determinista (fast path) o IA. Se registra como metadato.
_Evitar_: motor de fix, agente.

**Verificación estática**:
Re-análisis obligatorio del parche en una **copia efímera aislada**: el hallazgo objetivo desaparece, no aparecen hallazgos nuevos y se cumplen las políticas de diff; para hallazgos contextuales se repite el análisis contextual. No ejecuta código, tests ni build del repo.
_Evitar_: tests verdes, verificado 100%, sandbox de ejecución.

**Copia efímera aislada**:
Copia temporal aislada donde se aplica el parche, sin red, secretos ni acceso al repo real, que se borra al terminar.
_Evitar_: sandbox de ejecución, contenedor.

**Fix verificado**:
Estado que marca un **hallazgo** cuando el re-chequeo real del PR original confirma que ya no se reproduce tras un **Fix PR** o una corrección humana. No promete que el fix sea funcionalmente correcto ni seguro.
_Evitar_: resuelto automáticamente, fix seguro.

**Re-chequeo**:
Revisión automática en cada push del PR original: resuelve hallazgos corregidos, no repite lo resuelto, no reabre hilos y no comenta código ya sanitizado fuera del diff.
_Evitar_: re-scan, re-review.

## Feedback y confianza

**Esto no es un problema**:
Acción de feedback por la que un usuario con permiso de escritura o triage en el repo indica que un hallazgo no aplica, elige una categoría fija (`false_positive`, `test_or_fixture`, `already_sanitized`, `accepted_risk`, `other`, sin texto libre) y crea una **supresión**. Nunca se hace por GET.
_Evitar_: falso positivo como acción, dismiss, ignorar.

**Explicame más simple**:
Acción de feedback que muestra en la página de Kobudo una explicación más llana del **hallazgo**, sin reescribir el comentario del PR ni consumir cupo del cliente.
_Evitar_: reescribir comentario, regenerar review.

**Supresión**:
Regla que evita repetir un **hallazgo** descartado con un motivo en el mismo repo, para la misma regla, archivo y huella de patrón; hay una sola activa por huella y la creación es idempotente. No suprime la regla entera del repo ni de forma global, puede revertirse con undo auditado y no caduca sola mientras la instalación siga activa.
_Evitar_: silenciar, whitelist, blacklist, excepción global.

**Huella de patrón**:
Identificador opaco derivado del patrón normalizado de un hallazgo, almacenado como resumen criptográfico con secreto del servidor. Nunca se guarda código en claro.
_Evitar_: hash de código, snippet.

**Trust Center básico**:
Página pública de confianza de V1 con permisos, qué se lee y qué se escribe, retención, DPA, subencargados, cobertura actual y límites del revisor. No incluye métricas públicas de precisión, VDP ni plan de respuesta a incidentes.
_Evitar_: Trust Center completo, certificación SOC 2/ISO.

**Página de evidencia por cliente**:
Resumen de evidencia de revisión por cliente para el CTO y el revisor enterprise de su cliente; en V1 es concierge para 5 design partners y no es una certificación.
_Evitar_: reporte SOC 2, certificado.

## Entrada y escáner

**Escáner público (`/scan`)**:
Entrada gratuita sin registro para PRs públicos de GitHub: acepta solo URLs canónicas de PR de `github.com`, consulta únicamente la API pública, nunca accede a repos privados, corre reglas deterministas sin LLM y devuelve un hallazgo destacado o un estado honesto con CTA contextual.
_Evitar_: demo, revisor público completo.

**Escáner local (`/scan/local`)**:
Escaneo de un diff pegado que corre 100 % en el navegador con reglas deterministas, sin registro, sin enviar código por red y sin guardar código.
_Evitar_: escáner servidor, upload de diff.

**Escaneo de onboarding**:
Diagnóstico privado que corre una sola vez por cuenta al habilitar el primer repo y quedar activa la instalación: reglas deterministas sobre hasta 3 PRs mergeados recientes (≤90 días), que consumen 0 validaciones, y como máximo análisis contextual en 1 PR, que consume 1 validación si hay cupo y el path LLM está activo. No comenta PRs históricos, no publica Checks, no abre Fix PRs y no se repite al sumar repos.
_Evitar_: demo, escaneo histórico, comentario de bienvenida.

**Reporte enmascarado**:
Reporte compartible del escáner con datos enmascarados (regla, severidad, impacto y ubicación enmascarada, sin código, diff crudo, valores de secretos ni rutas sensibles), URL aleatoria no adivinable, `noindex` y TTL de 24 h; no guarda código.
_Evitar_: reporte público permanente, reporte de 7 días.

## Planes, cupos y cobro

**Cuenta**:
Organización o usuario de GitHub con una instalación de la App y una suscripción de Kobudo; es la unidad de plan y cupo.
_Evitar_: workspace, usuario (para la cuenta).

**Plan**:
Alcance comercial de una **cuenta**: Indie, Pro, Team o Repo. Define precio, cupo de **validaciones (cupo)**, retención y límites.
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
Cantidad de **validaciones (cupo)** incluidas por período mensual contado desde el inicio de la suscripción, también en planes anuales; no se acumula entre meses. El tope de **Fix PR** es 10/mes/repo total para todos los planes y el trial (plantillas o IA), contando solo PRs creados. Al agotar Fix PR quedan `Apply suggestion`/`Copiar fix`; al agotar validaciones siguen reglas deterministas y plantillas sujetas al tope de Fix PR, sin Fix PR con IA y sin overage automático.
_Evitar_: crédito, límite de uso.

**Crédito manual de soporte**:
Ajuste o cortesía de cupo otorgado caso por caso por soporte; en V1 no es un SKU ni un pack comprable automáticamente.
_Evitar_: pack de créditos, compra de créditos.

**Free OSS beta**:
Programa en beta cerrada con allowlist para repos públicos/OSS: 1 repo por maintainer/org, ≤ 50 PRs/mes, solo reglas deterministas, sin validaciones, opt-in, badge “Scanned by Kobudo Security” y 30 días de retención. No hay free privado permanente.
_Evitar_: free tier, plan gratuito.

**Crédito de evento**:
Crédito promocional topado para eventos (14 días de Pro + 25 validaciones, 2–3 eventos por trimestre, 90 días de retención cuando aplica).
_Evitar_: cupón de evento, free credit.
