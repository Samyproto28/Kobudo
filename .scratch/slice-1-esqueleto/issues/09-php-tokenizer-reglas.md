# 09: Tokenizer PHP puro y reglas deterministas de ejecución dinámica e inyección de comandos

**Contexto:** `.scratch/slice-1-esqueleto/architecture.md` (contrato de diseño) y `.scratch/slice-1-esqueleto/spec.md` (alcance). Leer también `GLOSSARY.md` y los ADRs referidos por la arquitectura.

**What to build:** El soporte determinista de PHP en `packages/rules` puro e isomorfo: extender `RuleId`/`analyzeDiff` para archivos `.php`, agregar el tokenizer PHP y las reglas `php-dynamic-code-execution` y `php-command-injection` con descriptores canónicos, documentación en el catálogo de reglas versionado y cobertura de los Seams 1 y 2. Sin LLM, agente, contexto cross-file, conexión a red/BD ni ejecución de código. Python, SQL, credenciales cliente y normalizador pertenecen a otros tickets.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

**Test/seam:** Seam 1 — motor determinista en `packages/rules` (tokenizer PHP + reglas) y cobertura del Seam 2 para snapshot, re-chequeo y privacidad de un PR PHP; no agrega seams nuevos.

- [ ] `RuleId` incluye `php-dynamic-code-execution` y `php-command-injection`; `analyzeDiff` conserva su firma, dedupe, orden estable y `occurrence`, y despacha también archivos `.php` agregados por extensión sin alterar las reglas JS/TS.
- [ ] Existe un tokenizer PHP puro en `packages/rules/src/parsers/php-tokenizer.ts` que reconoce comentarios `//`, `#` y `/* */`, strings simples/dobles/heredoc/nowdoc e interpolación, y llamadas/constructos sobre tokens (no regex de texto crudo); el estado multilínea se resetea ante huecos de líneas agregadas y no usa APIs de Node, red, filesystem, env, reloj ni aleatoriedad.
- [ ] `php-dynamic-code-execution` detecta `eval(...)` agregado fuera de comentarios y strings; no marca comentarios ni strings; emite un descriptor canónico (p. ej. `php:eval:call`) sin código crudo.
- [ ] `php-command-injection` detecta `shell_exec`, `system`, `exec`, `passthru`, `popen` y `proc_open` con comando/argumento no literal (variable, concatenación, interpolación); no marca literales, comentarios ni strings; el descriptor canónico (p. ej. `php:shell_exec:dynamic-command`) no incluye argumentos ni identificadores crudos.
- [ ] Se actualiza `docs/rules-catalog.md` con la sección PHP (ID, lenguaje/input, severidad orientativa `high`, patrón/descriptor canónico, evidencia estática, explicación, impacto y casos positivos/negativos) sin copiar código ni valores.
- [ ] Seam 1: tests unitarios y fixtures sintéticos positivos/negativos por regla (comentarios `//`, `#`, `/* */`, strings simples/dobles/heredoc/nowdoc, interpolación, literales, multiline y huecos), golden/approval deterministas por fixture, property/fuzz con `DiffInput` arbitrario (Unicode, strings/comentarios sin cerrar, líneas desordenadas o con huecos, extensiones arbitrarias) que nunca lanza y preserva determinismo, orden, dedupe, `occurrence` y descriptores sin código crudo, más corrida browser-like/ESM sin Node/red/fs/env/reloj/random y regresiones JS/TS verdes.
- [ ] Seam 2: snapshot de PR `.php` positivo (un Comentario único con el Hallazgo esperado y Check `neutral`) y negativo (sin Hallazgos y Check `success`); un push correctivo resuelve el Hallazgo con el mismo comentario/ID, sin duplicar ni reabrir, y preserva el Check del head anterior; la base, logs, analítica y evidencia no contienen código ni descriptor crudo (el Hallazgo persistido guarda solo huella HMAC y metadatos).
- [ ] Sin cambios de esquema, tablas, puertos, jobs, dependencias de runtime ni conexiones externas; quedan fuera Python, SQL, credenciales cliente y normalizador.
