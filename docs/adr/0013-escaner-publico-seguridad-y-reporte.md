# Escáner público: seguridad y reporte enmascarado

`/scan` es una entrada gratuita sin registro que lee PRs públicos de GitHub. Debe ser resistente a SSRF, abuso y acceso accidental a repos privados, y no puede guardar código ni diffs crudos. El escáner es determinista, sin LLM ni agente, y no tiene permiso de escritura (ADR-0014).

## Decisión

- El servidor acepta solo URLs canónicas de PR de `github.com`, con parseo estricto de owner/repo/número y allowlist de host. No sigue redirects, aplica timeout corto, límite de tamaño de diff y de archivos, y rate limit por IP.
- Consulta solo la API pública de GitHub, sin token de instalación ni credenciales de usuario, y nunca accede a repos privados. Un PR privado o inexistente devuelve el mismo estado “privado o no existe”.
- Si el límite anónimo de GitHub (60 req/h por IP) queda corto, se puede agregar un token server-side limitado a lectura pública por env, nunca el token de la instalación.
- Corre solo reglas deterministas, sin LLM ni agente. `/scan/local` corre 100 % en el navegador, sin registro y sin enviar código por red. Incluye las reglas deterministas de PostgreSQL/Supabase estático (RLS, políticas, privilegios, `SECURITY DEFINER`, migraciones, exposición de credenciales); las clases contextuales (SQL/NoSQL injection, XSS Python/PHP, prompt injection beta) no entran.
- El escáner no tiene permiso de escritura ni instalación de la App: no puede aplicar Fix PR. Se elimina `Copiar fix` del escáner; el resultado es detección + explicación/impacto + CTA contextual para instalar la GitHub App y obtener Fix PR. No se vende ni se ofrece copy fix.
- El reporte enmascarado guarda solo hallazgos y explicación enmascarados (regla, severidad, impacto, ubicación enmascarada), sin código, diff crudo, valores de secretos ni rutas sensibles. Usa URL aleatoria no adivinable, `noindex` y TTL de 24 h; se purga automáticamente al vencer.

## Considered Options

- Fetch arbitrario de URLs o seguir redirects: descartado por SSRF.
- Usar token de instalación o credenciales de usuario en `/scan`: descartado; el escáner es solo público y anónimo.
- TTL de 7 días: descartado; no aporta y amplía la exposición.
- Guardar código o diff crudo del escaneo: descartado; el reporte es enmascarado y efímero.
- Mantener `Copiar fix` en el escáner: descartado; el escáner no puede aplicar Fix PR y la remediación única es el Fix PR desde la App.
- Reglas contextuales o LLM/agente en `/scan`: descartados; el escáner es determinista y las clases contextuales requieren contexto y verificación que no ofrece el escáner público.

## Consequences

El escáner público no puede filtrar repos privados, guardar código ni aplicar fixes. El reporte compartido vive 24 h como máximo y no es indexable. La misma lógica de reglas isomorfa de `packages/rules` se reutiliza entre servidor, navegador y verificación estática, incluyendo reglas deterministas de DB/SQL; el resultado deriva a instalar la App para obtener un Fix PR.
