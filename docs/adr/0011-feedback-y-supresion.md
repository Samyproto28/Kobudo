# Feedback de hallazgos y supresión

El feedback del PR debe reducir ruido y alimentar la medición de precisión sin permitir que cualquier lector de un repo público suprima hallazgos reales ni que un GET cambie estado.

## Decisión

- Enlaces firmados en el comentario único abren páginas de Kobudo; GET nunca muta estado. Toda acción de feedback se confirma con POST autenticado y CSRF/token de un solo uso.
- “Explicame más simple” se muestra en la página sin reescribir el comentario del PR, no suprime y no consume cupo del cliente. Si usa LLM, cuenta solo contra el tope global de gasto.
- “Esto no es un problema” requiere login GitHub con permiso de write o triage en el repo (no alcanza lectura ni ser autor del PR de un fork), pide un motivo de una de las cinco categorías fijas sin texto libre: `false_positive`, `test_or_fixture`, `already_sanitized`, `accepted_risk`, `other` (claves internas estables en inglés, copy ES/EN), y crea la supresión. La categoría es insumo de feedback, no veredicto automático de falso positivo: para `tasa_fp_publicada` rige la adjudicación humana con evidencia de ADR-0015 y `accepted_risk` nunca cuenta como FP.
- La supresión se guarda solo por repo + regla + archivo + huella HMAC-SHA256 normalizada con secreto del servidor, sin código en claro. En V1 no suprime la regla entera del repo ni de forma global. Las supresiones de mayor alcance (por repo/organización/patrón), sugeridas por feedback agregado, la calibración automática por repo y la analítica avanzada de FP quedan fuera de V1 (expansión de precisión y falsos positivos, post-V1) y cualquier ampliación deberá mantener permisos write/triage, auditoría, idempotencia, almacenamiento solo de metadatos y evals/ADR de privacidad.
- Hay una sola supresión activa por huella. La creación es idempotente: un segundo intento devuelve la activa y no duplica.
- Cualquier usuario con write/triage puede hacer undo desde el dashboard con POST autenticado y CSRF, con auditoría de quién, cuándo, qué huella y motivo/categoría. El undo desactiva la supresión y aplica solo a revisiones futuras; no reescribe comentarios ya publicados.
- La supresión no caduca sola. Las supresiones activas y la auditoría de creación/undo son estado de configuración del repo y quedan exceptuadas de la retención rodante por plan de ADR-0007: se conservan mientras la instalación siga activa, incluso con plan pausado o read-only, y se purgan al desinstalar la App o ante una solicitud de borrado verificada. Solo contienen huella HMAC, categoría, usuario y timestamps.
- La sesión mínima de GitHub para feedback entra en Slice 2; el onboarding completo sigue en Slice 5a.
- El feedback alimenta la medición de precisión y ajusta los comentarios futuros sin exponer código ni PII.

## Considered Options

- Permitir supresión con solo lectura al repo o a cualquier autor del PR: descartado porque en repos públicos cualquiera tiene lectura y un autor de fork podría suprimir un hallazgo real.
- Reescribir el comentario cuando se pide una explicación más simple: descartado para no generar más ruido.
- Guardar texto libre en el motivo: descartado porque podría contener código.
- Hacer caducar la supresión con la ventana rodante del plan: descartado porque el hallazgo suprimido reaparecería sin acción humana.
- Duplicar supresiones por reintentos: descartado; creación idempotente por huella.

## Consequences

El feedback requiere sesión de usuario incluso antes del onboarding completo. Las supresiones son acotadas al patrón, idempotentes y reversibles con auditoría; no caducan mientras la App siga instalada. La explicación simple queda en la página de feedback sin tocar el comentario de GitHub. El Trust Center muestra “Supresiones y auditoría: mientras la instalación siga activa; se borran al desinstalar o a pedido”.
