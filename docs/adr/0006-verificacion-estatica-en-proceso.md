# Verificación estática en proceso dentro del worker

El Fix PR V1 se verifica estáticamente antes de abrirse, sin ejecutar código del repo ni tests/build. La verificación debe correr aislada del request web y sin infraestructura de sandbox.

## Decisión

- La verificación corre en el worker de jobs, nunca en el request web.
- Copia efímera en memoria o directorio temporal propio; si es en disco, barrido de temporales huérfanos al arrancar el worker.
- El diff se aplica con parser puro y allowlist: sin `git clone`, `git apply`, shell ni subprocesos; se rechazan path traversal, rutas absolutas, binarios, symlinks, cambios de modo y archivos prohibidos.
- Se re-corren `packages/rules` isomorfo y el re-análisis contextual. El LLM se orquesta desde fuera de la copia, con contexto mínimo.
- La copia no tiene red, secretos ni variables de entorno, no accede al repo real y no ejecuta código, tests ni build del repo.
- Límites de tamaño y tiempo por archivo y por corrida; borrado en `finally` y barrido de restos si el worker se reinicia.
- El sandbox de ejecución con tests/build y el agente que corrige CI quedan para la expansión 2.

## Considered Options

- Contenedor o microVM externo: descartado para V1; agrega infraestructura que el alcance no requiere.
- Verificación síncrona en el request de confirmación: descartada por timeouts y porque el worker ya concentra el procesamiento.

## Consequences

La verificación es un paso de job, idempotente y acotado. Un fallo de verificación nunca crea rama ni PR; deja fallback y registra métricas de costo/intentos. La copia aislada es parte del contrato de seguridad que se muestra en el Trust Center básico.
