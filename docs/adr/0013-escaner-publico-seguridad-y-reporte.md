# Escáner público: seguridad y reporte enmascarado

`/scan` es una entrada gratuita sin registro que lee PRs públicos de GitHub. Debe ser resistente a SSRF, abuso y acceso accidental a repos privados, y no puede guardar código ni diffs crudos.

## Decisión

- El servidor acepta solo URLs canónicas de PR de `github.com`, con parseo estricto de owner/repo/número y allowlist de host. No sigue redirects, aplica timeout corto, límite de tamaño de diff y de archivos, y rate limit por IP.
- Consulta solo la API pública de GitHub, sin token de instalación ni credenciales de usuario, y nunca accede a repos privados. Un PR privado o inexistente devuelve el mismo estado “privado o no existe”.
- Si el límite anónimo de GitHub (60 req/h por IP) queda corto, se puede agregar un token server-side limitado a lectura pública por env, nunca el token de la instalación.
- Corre solo reglas deterministas, sin LLM. `/scan/local` corre 100 % en el navegador, sin registro y sin enviar código por red.
- El reporte enmascarado guarda solo hallazgos y explicación enmascarados (regla, severidad, impacto, ubicación enmascarada), sin código, diff crudo, valores de secretos ni rutas sensibles. Usa URL aleatoria no adivinable, `noindex` y TTL de 24 h; se purga automáticamente al vencer.

## Considered Options

- Fetch arbitrario de URLs o seguir redirects: descartado por SSRF.
- Usar token de instalación o credenciales de usuario en `/scan`: descartado; el escáner es solo público y anónimo.
- TTL de 7 días: descartado; no aporta y amplía la exposición.
- Guardar código o diff crudo del escaneo: descartado; el reporte es enmascarado y efímero.

## Consequences

El escáner público no puede filtrar repos privados ni guardar código. El reporte compartido vive 24 h como máximo y no es indexable. La misma lógica de reglas isomorfa de `packages/rules` se reutiliza entre servidor, navegador y verificación estática.
