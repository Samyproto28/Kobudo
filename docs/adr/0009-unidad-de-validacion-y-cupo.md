# Unidad de validación y cupo

El PRD usa “validaciones/mes” para los planes y “validación selectiva” para una comprobación técnica. Sin una unidad operativa el cupo no se puede implementar ni medir contra el costo real.

## Decisión

- 1 validación = 1 corrida de IA por repo + PR + head SHA: incluye el análisis contextual, la investigación del Single Security Agent bajo Harness y, si aplica, la validación selectiva de esa pasada, con los pasos internos, dedupe y el máximo de 1 reintento. Se deduplica para que webhooks y reintentos externos no cobren doble. Las tools read-only y la recuperación de contexto determinística bajo Harness no consumen cupo.
- 1 validación adicional por Fix PR con IA, contada solo al crearse. Consume 1 si al menos un fix del PR usa IA (un Fix PR mixto de plantillas + IA consume 1); si todos los fixes salen de plantillas, consume 0. Solo se cuenta el Fix PR efectivamente creado, no los intentos fallidos.
- Escaneo de onboarding: las reglas deterministas sobre hasta 3 PRs consumen 0 validaciones. El análisis contextual con LLM, como máximo en 1 PR, consume 1 validación del plan o trial, visible en el cupo, solo si hay cupo y el path LLM está activo.
- Reglas deterministas, comentario único, Check, re-chequeo determinista, motivo de feedback y “Explicame más simple” no consumen cupo del cliente. Si “Explicame más simple” usa LLM, cuenta solo contra el tope global de gasto.
- Si una operación falla o un Fix PR no llega a crearse por fallo de generación, verificación, permiso, protección o API, o si un lote atómico falla sin crear Fix PR (aunque algún fix haya pasado la verificación), no consume cupo del cliente, pero sí el gasto real contra el tope global. Los fixes que pasaron quedan elegibles para una nueva confirmación manual.
- Cupos de validaciones por plan: Indie 5/mes, Pro 30/mes por organización, Team 150/mes, Repo 30/mes por repo. Los meses de cupo son períodos mensuales contados desde el inicio de la suscripción, también en planes anuales; se reinician en cada período y no se acumulan entre meses. Estos cupos se mantienen como baseline aprobado, pero deben re-baselinearse con medición real del costo del agente antes de producción; no se inventan cifras nuevas sin decisión.
- El trial tiene hasta 30 validaciones y hasta 10 Fix PR por repo durante sus 14 días.
- El tope de 10 Fix PR/mes/repo es total para todos los planes y para el trial, incluidas plantillas e IA; solo cuenta el Fix PR creado. Al agotar Fix PR no se abre ningún Fix PR más, tampoco de plantilla, y no hay fallback de `Apply suggestion`/`Copiar fix`: quedan detección, explicación y acción humana. Al agotar validaciones siguen las reglas deterministas y las plantillas sujetas al tope de Fix PR, y no se crean Fix PR con IA. Un Fix PR solo se crea si corresponde (hallazgo `confirmed` con fix seguro y verificable) y el cupo lo permite. Con Indie, el máximo de Fix PR con IA es 5/mes y comparte el cupo de 5 validaciones con el análisis contextual.
- Al agotarse el cupo de validaciones no hay overage automático; lo LLM se saltea con CTA de upgrade y las reglas deterministas siguen, sin `Apply suggestion`/`Copiar fix` como fallback.

## Considered Options

- Análisis contextual ilimitado por PR y contar solo validación selectiva + Fix PR IA: descartado porque desalinea cupo y costo real.
- Contar como cupo las tools read-only o la recuperación de contexto determinística: descartado; no son corridas de IA y el cupo mide costo del agente.
- Acumular cupos entre meses: descartado; el cupo es mensual desde el inicio de la suscripción.
- Contar intentos fallidos de Fix PR contra el cupo del cliente: descartado; solo se cuenta el PR creado y el gasto real va al tope global.
- Mantener `Apply suggestion`/`Copiar fix` como fallback al agotar cupo: descartado; la salida es explicación/estado honesto con acción humana.

## Consequences

Cada PR/head SHA con IA tiene como máximo una validación facturable, y cada Fix PR con IA creado suma una. Las métricas de uso y costo se comparan contra el cupo del plan, que se re-baselinea con el costo real del agente antes de producción. Los reintentos internos, webhooks duplicados y fallos de generación no afectan el cupo del cliente. Al agotar cupo no hay remediación Copy/Apply: quedan detección, explicación y CTA de upgrade.
