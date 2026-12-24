# Evals, precisión, recall y tasas de falsos positivos

Kobudo es precision-first y solo publica hallazgos `confirmed`, pero el objetivo `< 2% de falsos positivos` no alcanza si no se define la métrica, el denominador y el corpus de referencia. Una tasa de FP puede bajar artificialmente publicando muy pocos hallazgos o escondiendo vulnerabilidades reales en `likely`/`unverified`. Las evals son gate de activación por lenguaje × clase y necesitan una definición operativa común.

## Decisión

**Definiciones de medición:**

- **Verdad de referencia (ground truth):** etiquetas humanas adjudicadas por lenguaje × clase sobre el corpus de referencia. Para evaluar el pipeline no se usa como etiqueta el estado que asigna el propio agente (`confirmed`, `likely`, `unverified`, `false_positive`); la etiqueta de referencia es independiente de la salida del sistema.
- **TP / FP / FN:** sobre pares evaluados contra la verdad de referencia, `TP` es un caso vulnerable etiquetado como vulnerable y reportado como evidencia válida/`confirmed`; `FP` es un caso seguro etiquetado como seguro y reportado como `confirmed` o presentado como hallazgo público; `FN` es un caso vulnerable etiquetado como vulnerable que no se detecta o no se confirma. Los estados `likely` y `unverified` no cuentan como `TP`: se reportan aparte como casos no confirmados/posibles misses para no inflar recall ni esconder detección perdida.
- **Tasa de falsos positivos publicada (`tasa_fp_publicada`):** `confirmed` publicados que, tras revisión/feedback verificable, resultan falsos positivos / total de `confirmed` publicados en el período. Es la métrica de producto y el guardrail de `< 2%` de V1; se indexa por lenguaje × clase y también agregada. No cuenta como FP una simple supresión del usuario sin evidencia; se reportan por separado feedback y supresiones.
- **Tasa de falsos positivos del pipeline (`tasa_fp_pipeline`):** `FP / (TP + FP)` sobre el corpus de referencia etiquetado, por lenguaje × clase y por capacidad (detección, autofix, verificación estática). Es equivalente a `1 - precisión`; se calcula con etiquetas independientes, no con el estado interno autodeclarado.
- **Recall:** `TP / (TP + FN)` sobre el corpus de referencia etiquetado, por lenguaje × clase y capacidad. Un caso `likely` o `unverified` no suma `TP`; se informa además `tasa_no_confirmados = (likely + unverified + omitidos) / vulnerables etiquetados` para ver cuánta vulnerabilidad real queda sin confirmar. La detección y la publicación se miden por separado cuando corresponda.
- **Autofix/verificación:** además de detección, se mide cobertura de fixes verificados estáticamente y `0 falsos "Fix verificado"`; el corpus incluye casos con fix seguro/verificable y casos donde el fallback honesto sin PR es el resultado correcto.

**Corpus de referencia:**

- Versionado y etiquetado por lenguaje × clase (JS/TS, Python, PHP, SQL/PostgreSQL/Supabase) con casos positivos (vulnerables) y negativos (seguros/patrones que parecen vulnerables), más suite obligatoria de prompt injection y fallos de esquema.
- Construido con casos sintéticos y PRs/casos OSS con licencia compatible; sin datos de clientes ni código/diff/prompts de clientes. Incluye hold-out no usado para ajustar reglas/prompts/skills y un conjunto de regresión.
- Cada clase debe tener un mínimo explícito de casos positivos y negativos etiquetados antes de activarse; el objetivo de tamaño existente (20–30 casos iniciales, 50–100 antes de hardening) se entiende por lenguaje × clase y no solo como total agregado. Los umbrales numéricos concretos de cada gate se fijan en la spec de evals antes de activar la clase, sin inventar cifras de precio/cupo.
- Cambios de reglas, prompts, skills, modelos o parser requieren re-correr el corpus afectado y guardar evidencia; sin datos de clientes.

**Gates de activación y guardrails:**

- **Gate doble por lenguaje × clase × capacidad:** techo de `tasa_fp_pipeline` (o precisión) y piso de recall, además de volumen mínimo de casos positivos y negativos y revisión de `likely`/`unverified`. No alcanza un promedio global: cada clase/lenguaje se activa, queda beta o se apaga por separado.
- **`< 2%` de V1** es el guardrail de `tasa_fp_publicada` en producción; los umbrales de `tasa_fp_pipeline` y el piso de recall por clase se definen antes de activar cada clase y se documentan con evidencia. Si una clase no pasa su gate, queda apagada o beta; no se promete en Trust Center ni marketing.
- **Reporte mínimo:** tasas y conteos brutos (`TP`, `FP`, `FN`, total evaluado, positivos/negativos del corpus), por lenguaje × clase y capacidad. Cuando el tamaño de muestra sea chico se reportan intervalos de confianza o una advertencia explícita; un porcentaje sin conteo no es evidencia suficiente.
- **Anti-gaming:** monitorear volumen publicado, tasa de `likely`/`unverified` y evolución de recall. Una caída de recall o de volumen publicado no se reporta como mejora de precisión; si la precisión sube solo porque se publica menos, el gate no se considera cumplido. El hold-out y la regresión se revisan antes de cada activación.
- **Post-lanzamiento:** el feedback de `false_positive` y las supresiones se usan como señales de `tasa_fp_publicada` y calidad de triage, no como sustituto del corpus etiquetado. Las métricas públicas de precisión/FP con metodología quedan en expansión 7; en V1 solo se miden internamente con metadatos.
- **Privacidad:** la evidencia de evals no persiste código, diff, prompts ni respuestas LLM de clientes; usa corpus sintético/OSS y metadatos agregados (ADR-0007, ADR-0012).

## Considered Options

- Medir FP solo como `confirmed` que el propio agente luego marca `false_positive`: descartado; usa la salida del sistema como verdad y permite autoconfirmación circular.
- Medir solo un agregado global de `< 2%`: descartado; puede esconder una clase con recall muy bajo o FP alto y no habilita activación por clase.
- Mirar solo la tasa de FP publicada: descartado como único gate; publicar muy pocos hallazgos puede bajarla artificialmente. Se complementa con recall, conteos y volumen por clase.
- Usar datos de clientes o PRs privados como corpus de eval: descartado por privacidad y no-entrenamiento; se usa sintético + OSS con licencia.
- Exigir 100% de recall: descartado; se fija un piso por clase con evidencia y se mide el trade-off precisión/recall antes de activar.
- Tratar `likely`/`unverified` como verdaderos positivos: descartado; inflaría recall y ocultaría detección sin confirmar.

## Consequences

La precisión deja de ser un número aislado y pasa a ser un contrato medible por lenguaje × clase. Las clases con buen discurso pero mal recall o muestras chicas no se activan. La spec de evals debe fijar los umbrales concretos de `tasa_fp_pipeline` y piso de recall antes de cada activación, mientras `< 2%` de `tasa_fp_publicada` queda como guardrail de producto. El pipeline de falsos positivos y estados de ADR-0014 se mantiene; los casos `likely`/`unverified` se reportan como no confirmados en vez de contarse como aciertos. La evidencia sigue sin datos de clientes.
