# Verificación estática en proceso dentro del worker

El Fix PR V1 se verifica estáticamente antes de abrirse, sin ejecutar código del repo ni tests/build. La verificación debe correr aislada del request web, sin infraestructura de sandbox, y no puede depender de la confianza en el LLM ni de una única pasada del agente. Se implementa como Independent Verification Engine dentro del worker (ADR-0014).

## Decisión

- La verificación corre en el worker de jobs, nunca en el request web.
- **Independent Verification Engine** es determinista y estático; no confía en el LLM. Para hallazgos y fixes re-corre `packages/rules` isomorfo y los analizadores por lenguaje/DB con las mismas versiones antes y después, y aplica comprobaciones estáticas de PostgreSQL/Supabase (RLS, políticas, privilegios, `SECURITY DEFINER`, migraciones, exposición de credenciales) sin conectarse a la base.
- Para hallazgos contextuales puede haber una segunda pasada independiente con rúbrica fija; el LLM nunca es la única autoridad y la clasificación final requiere evidencia técnica.
- Criterios de verificación de un fix: (a) el hallazgo objetivo desaparece al re-correr reglas/analizadores del lenguaje o la comprobación estática DB/Supabase; (b) no aparecen hallazgos nuevos relevantes; (c) en hallazgos contextuales, la segunda pasada de re-análisis independiente confirma; (d) el diff cumple las políticas; (e) el parser confirma sintaxis. Máximo 1 reintento.
- Copia efímera en memoria o directorio temporal propio; si es en disco, barrido de temporales huérfanos al arrancar el worker.
- El diff se aplica con parser puro y allowlist: sin `git clone`, `git apply`, shell ni subprocesos; se rechazan path traversal, rutas absolutas, binarios, symlinks, cambios de modo y archivos prohibidos.
- Políticas de diff: allowlist de archivos; sin workflows/CI, `.env`/secretos, binarios, symlinks, cambios de modo ni dependencias nuevas; manifests/lockfiles/migraciones solo como objetivo de regla con plantilla segura/verificable, nunca para desactivar controles; sin tocar tests para silenciar; límites de tamaño.
- La copia no tiene red, secretos ni variables de entorno, no accede al repo real ni a BD/PostgreSQL/Supabase en vivo, y no ejecuta código, tests ni build del repo. Tampoco usa `git apply` ni shell.
- El LLM se orquesta desde fuera de la copia, con contexto mínimo, tools read-only y límites de iteraciones/tokens/tiempo/gasto (ADR-0008).
- Límites de tamaño y tiempo por archivo y por corrida; borrado en `finally` y barrido de restos si el worker se reinicia.
- “Fix verificado” significa verificación estática superada en V1, no garantía funcional. La ampliación de cobertura de autofix/Fix PR a nuevos lenguajes/clases (con las mismas reglas, verificación estática y evals) queda en expansión 1; el sandbox de ejecución con tests/build/scripts (verificación funcional), el auto-Fix opt-in sin clic y el agente que corrige CI/conflictos quedan para la expansión 2.
- Si falla la verificación no se crea rama ni PR ni se publica el parche; se devuelve explicación/motivo y acción humana si aplica, sin “Fix verificado” ni `Copiar fix`/`Ver fix`.

## Considered Options

- Contenedor o microVM externo: descartado para V1; agrega infraestructura que el alcance no requiere.
- Verificación síncrona en el request de confirmación: descartada por timeouts y porque el worker ya concentra el procesamiento.
- Verificación solo por el LLM o una sola pasada: descartada; el LLM no es autoridad y se exige verificación estática independiente.
- Ejecutar código/tests/build del repo en V1: descartado; el sandbox funcional es expansión 2.
- `git apply`/shell en la copia: descartado; se usa parser puro con allowlist.

## Consequences

La verificación es un paso de job, idempotente y acotado. Un fallo de verificación nunca crea rama ni PR; deja explicación/acción humana y registra métricas de costo/intentos. La copia aislada y la verificación estática (no funcional) son parte del contrato de seguridad que se muestra en el Trust Center básico.
