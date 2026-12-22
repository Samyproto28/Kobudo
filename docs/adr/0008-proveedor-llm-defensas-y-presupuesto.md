# Proveedor LLM, defensas y tope de gasto

El Fix PR con IA y el análisis contextual dependen de un proveedor externo con datos del cliente. V1 requiere retención/no-entrenamiento verificables, salida estructurada, defensa contra prompt injection y un tope de gasto duro.

## Decisión

- Anthropic Claude como proveedor único V1 detrás de un adaptador, con API comercial pagada, API key solo server-side y un **solo modelo de frontera** para análisis contextual, validación selectiva y Fix PR con IA.
- El ID exacto del snapshot del modelo se configura por variable de entorno, sin alias flotante, `latest` ni cambio en runtime; queda fijado por despliegue. Cualquier upgrade de modelo requiere deploy explícito y pasar antes la suite de evals. En V1 no hay segundo modelo; después de la revisión de presupuesto a las 2 semanas se evalúa, solo si hace falta, un modelo económico para análisis contextual. Si se activa el fallback de OpenAI, se aplica la misma regla de snapshot exacto por env.
- Antes de habilitar `fix_pr_llm` en producción, el wizard/consola verifica las condiciones vigentes del proveedor y del modelo: no-entrenamiento con datos del cliente y retención cero/ZDR. ZDR puede requerir aprobación/acuerdo y algunos modelos exigen retención de 30 días; si el modelo o plan no cumple, `fix_pr_llm` no se enciende en producción, se cambia de modelo/plan o queda apagado. Cualquier excepción de retención estándar requiere decisión explícita y actualización del PRD y del Trust Center.
- Defensas: salida estructurada validada contra esquema estricto, sin herramientas externas, system prompt inmutable y versionado, título/descripción/comentarios/diff/nombres como datos delimitados y no confiables, contexto mínimo, máximo 1 reintento y API key solo server-side.
- `fix_pr_llm` nace apagada; se enciende en staging tras la suite de inyección y en producción solo tras el gate y primero en repo(s) de prueba. Cubre desde el día 1 hallazgos verificables sin plantilla: reglas deterministas sin template y contextuales de alta confianza que pasen la segunda pasada.
- Tope duro global de USD 200/mes inicial para staging + lanzamiento, configurable por env, contabilizando todas las operaciones con LLM (análisis contextual, validación selectiva y Fix PR IA), incluidos fallos y reintentos. Default operativo: sub-tope staging USD 25 y hasta USD 175 producción si comparten workspace; o límites equivalentes si las cuentas son separadas. Reserva conservadora previa a cada llamada, alertas al 50 % y 80 %, y al 100 % se apaga automáticamente el path IA; quedan plantillas, `Apply suggestion`, copiar fix y fallback. Configurar límite/alertas de gasto del proveedor como respaldo. Revisión del tope a las 2 semanas de datos reales.

## Considered Options

- Múltiples proveedores o varios modelos LLM en V1: descartado; un adaptador con un modelo pinned reduce variabilidad de evals, costo y operación.
- Alias flotante o cambio de modelo en runtime: descartado; impide reproducir evals y costos.

## Consequences

Toda operación LLM pasa por el adaptador, el snapshot configurado por env y el medidor de gasto. Un proveedor o modelo que no acredite retención/no-entrenamiento deja el path IA apagado y solo quedan plantillas, `Apply suggestion`, copiar fix y fallback. OpenAI figura como subencargado condicional solo si se activa el fallback (ADR-0012). El costo estimado por fix se registra sin código.
