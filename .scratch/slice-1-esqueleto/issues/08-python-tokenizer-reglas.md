# 08: Tokenizer Python puro y reglas deterministas de ejecución dinámica e inyección de comandos

**Contexto:** `.scratch/slice-1-esqueleto/architecture.md` (contrato de diseño) y `.scratch/slice-1-esqueleto/spec.md` (alcance). Leer también `GLOSSARY.md` y los ADRs referidos por la arquitectura.

**What to build:** El soporte determinista de Python en `packages/rules` puro e isomorfo: extender `RuleId`/`analyzeDiff` para archivos `.py`, agregar el tokenizer Python y las reglas `py-dynamic-code-execution` y `py-command-injection` con descriptores canónicos, documentación en el catálogo de reglas versionado y cobertura de los Seams 1 y 2. Sin LLM, agente, contexto cross-file, conexión a red/BD ni ejecución de código. PHP, SQL, credenciales cliente y normalizador pertenecen a otros tickets.

**Blocked by:** None (can start immediately).

**Status:** resolved

**Test/seam:** Seam 1 — motor determinista en `packages/rules` (tokenizer Python + reglas) y cobertura del Seam 2 para snapshot, re-chequeo y privacidad de un PR Python; no agrega seams nuevos.

- [x] `RuleId` incluye `py-dynamic-code-execution` y `py-command-injection`; `analyzeDiff` conserva su firma, dedupe, orden estable y `occurrence`, y despacha también archivos `.py` agregados por extensión sin alterar las reglas JS/TS.
- [x] Existe un tokenizer Python puro en `packages/rules/src/parsers/python-tokenizer.ts` que reconoce comentarios `#`, strings simples/dobles/triples con prefijos (`f`, `r`, `b` y combinaciones), escapes y continuaciones, y llamadas sobre tokens (no regex de texto crudo); el estado multilínea se resetea ante huecos de líneas agregadas y no usa APIs de Node, red, filesystem, env, reloj ni aleatoriedad.
- [x] `py-dynamic-code-execution` detecta llamadas agregadas a `eval`, `exec` y `compile` builtin (no métodos homónimos como `re.compile` o `model.eval`), ignorando comentarios, strings/docstrings y literales como `"eval(x)"`; emite un descriptor canónico (p. ej. `py:eval:call`) sin código crudo.
- [x] `py-command-injection` detecta `os.system`/`os.popen` con comando no literal y llamadas de `subprocess` (`run`, `Popen`, `call`, `check_call`, `check_output`) con `shell=True` y comando no literal (variable, f-string, concatenación, `.format`); no marca comandos literales, listas de argumentos con `shell=False`, comentarios ni strings; el descriptor canónico no incluye argumentos ni identificadores crudos.
- [x] Se crea/actualiza `docs/rules-catalog.md` con la sección Python (ID, lenguaje/input, severidad orientativa `high`, patrón/descriptor canónico, evidencia estática, explicación, impacto y casos positivos/negativos) sin copiar código ni valores.
- [x] Seam 1: tests unitarios y fixtures sintéticos positivos/negativos por regla (comentarios, strings/docstrings, métodos homónimos, comandos literales, `shell=False` con listas, multiline y huecos), golden/approval deterministas por fixture, property/fuzz con `DiffInput` arbitrario (Unicode, comentarios/strings sin cerrar, líneas desordenadas o con huecos, extensiones arbitrarias) que nunca lanza y preserva determinismo, orden, dedupe, `occurrence` y descriptores sin código crudo, más corrida browser-like/ESM sin Node/red/fs/env/reloj/random y regresiones JS/TS verdes.
- [x] Seam 2: snapshot de PR `.py` positivo (un Comentario único con el Hallazgo esperado y Check `neutral`) y negativo (sin Hallazgos y Check `success`); un push correctivo resuelve el Hallazgo con el mismo comentario/ID, sin duplicar ni reabrir, y preserva el Check del head anterior; la base, logs, analítica y evidencia no contienen código ni descriptor crudo (el Hallazgo persistido guarda solo huella HMAC y metadatos).
- [x] Sin cambios de esquema, tablas, puertos, jobs, dependencias de runtime ni conexiones externas; quedan fuera PHP, SQL, credenciales cliente y normalizador.

## Comments

- 2026-12-25: Merged `ticket/08-python-tokenizer` into `slice-1-extension` in merge commit `88e29f4` (`merge: ticket 08 Python rules`), no conflicts; Python tokenizer and deterministic rules implemented per scope, JS/TS and SQL work preserved. Validation on merged branch: `pnpm --filter @kobudo/rules test` (10 files, 64 tests passed), `pnpm --filter @kobudo/rules typecheck` and `pnpm --filter @kobudo/worker typecheck` clean, targeted worker tests (3 files, 11 tests) passed, full worker suite (11 files, 71 tests) passed.
