# Catálogo de reglas deterministas

Catálogo versionado de las reglas deterministas de `@kobudo/rules`. Cada regla es pura e isomorfa, corre sobre las líneas agregadas de un diff normalizado y nunca usa LLM, agente, red, base de datos ni ejecución de código del repositorio.

Los descriptores canónicos (`normalizedPattern`) identifican el patrón detectado en memoria y nunca incluyen código crudo, argumentos, identificadores de valores, secretos, credenciales ni connection strings. El servidor solo persiste la huella HMAC-SHA256 del descriptor junto con metadatos del Hallazgo.

## Python (`.py`)

### `py-dynamic-code-execution`

| Campo | Detalle |
|---|---|
| ID | `py-dynamic-code-execution` |
| Lenguaje / input | Python (`.py`), líneas agregadas del diff normalizado |
| Severidad orientativa | `high` |
| Patrón / descriptor canónico | `py:eval:call`, `py:exec:call`, `py:compile:call` |
| Evidencia estática | Llamada completa sobre tokens a `eval`, `exec` o `compile` builtin, fuera de comentarios, strings, docstrings y métodos homónimos; la llamada se reconoce en el tokenizer Python puro, no por regex de texto crudo |
| Explicación llana | El diff agrega una llamada que evalúa o compila texto como código en tiempo de ejecución. |
| Impacto | Si ese texto viene de datos externos, un atacante puede ejecutar código arbitrario en la aplicación. |
| Casos positivos | Llamadas agregadas a `eval`, `exec` o `compile` como funciones builtin, incluida la forma calificada con `builtins`, en una línea agregada o en una expresión multilínea completa. |
| Casos negativos | Comentarios, strings, docstrings y f-strings que solo contienen texto sobre esas funciones; métodos homónimos de otros objetos o módulos (por ejemplo `re.compile` o `model.eval`); definiciones de funciones o clases con esos nombres; llamadas truncadas por un hueco de líneas agregadas; archivos de otros lenguajes. |

### `py-command-injection`

| Campo | Detalle |
|---|---|
| ID | `py-command-injection` |
| Lenguaje / input | Python (`.py`), líneas agregadas del diff normalizado |
| Severidad orientativa | `high` |
| Patrón / descriptor canónico | `py:os.system:dynamic-command`, `py:os.popen:dynamic-command`, `py:subprocess.run:dynamic-command`, `py:subprocess.Popen:dynamic-command`, `py:subprocess.call:dynamic-command`, `py:subprocess.check_call:dynamic-command`, `py:subprocess.check_output:dynamic-command` |
| Evidencia estática | Llamada agregada a `os.system` u `os.popen` con un comando que no es literal, o llamada agregada a `subprocess.run`, `subprocess.Popen`, `subprocess.call`, `subprocess.check_call` o `subprocess.check_output` con `shell=True` y un comando que no es literal; la lista de argumentos y `shell=True` se analizan sobre tokens, incluso en llamadas multilínea |
| Explicación llana | El diff agrega una llamada que ejecuta un comando del sistema con un valor que no es una cadena literal. |
| Impacto | Si ese valor incluye datos de entrada, un atacante puede ejecutar comandos arbitrarios en el servidor. |
| Casos positivos | Comando no literal por variable, f-string, concatenación o `.format(...)` en `os.system`/`os.popen`; comando no literal, incluida una lista con elementos dinámicos o el argumento nombrado `args`, acompañado de `shell=True` en las funciones de `subprocess`; argumentos y `shell=True` repartidos en líneas agregadas contiguas. |
| Casos negativos | Comandos y listas de argumentos totalmente literales, incluidas llamadas de `subprocess` con `shell=True` y comando literal; listas de argumentos con `shell=False` o sin `shell=True`; comentarios, strings y docstrings; métodos no relacionados o receptores que no son exactamente `os` o `subprocess`; argumentos truncados por un hueco de líneas agregadas; archivos de otros lenguajes. |
