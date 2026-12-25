# Catálogo de reglas deterministas

Este catálogo documenta las reglas deterministas de `@kobudo/rules`. Las reglas son puras e isomorfas, analizan solo las líneas agregadas del diff normalizado y nunca ejecutan código, SQL ni conexiones a base de datos. Cada regla emite un Hallazgo con severidad orientativa, explicación llana, impacto y un descriptor canónico en memoria; el descriptor nunca incluye código crudo, argumentos, identificadores ni valores, y el servidor solo persiste su huella HMAC-SHA256 junto con metadatos.

## TypeScript/JavaScript (`.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`)

Las reglas JS/TS usan el tokenizer puro del paquete (comentarios de línea y bloque, strings simples/dobles, template literals, regex literales, números, identificadores y puntuación) sobre líneas agregadas del diff normalizado. Los descriptores canónicos nunca incluyen código crudo, argumentos, expresiones, valores ni identificadores de datos; el estado multilínea se reinicia ante huecos de líneas agregadas y una llamada truncada no se completa entre líneas no contiguas.

### `js-dynamic-code-execution`

| Campo | Detalle |
|---|---|
| ID | `js-dynamic-code-execution` |
| Lenguaje / input | TypeScript/JavaScript (`.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`), líneas agregadas del diff normalizado |
| Severidad orientativa | `high` |
| Patrón / descriptor canónico | `eval:call`, `new-function:call` |
| Evidencia estática | Llamada agregada a `eval(` desnuda o mediante receptor global (`window`, `globalThis`, `global`, `self`) con paréntesis de cierre en la misma línea agregada, o constructo `new Function(`; se reconocen sobre tokens y descartan comentarios, strings, templates literales, métodos homónimos de otros objetos y declaraciones de función o método |
| Explicación llana | El diff agrega una llamada que evalúa texto como código en tiempo de ejecución. |
| Impacto | Si ese texto viene de datos externos, un atacante puede ejecutar código arbitrario en la aplicación o en el navegador. |
| Casos positivos | `eval(userInput)`, `window.eval(input)`, `globalThis.eval(input)`, `new Function("return 1")`, llamadas en líneas agregadas con otros tokens alrededor y dentro de archivos JS/TS soportados. |
| Casos negativos | Comentarios de línea o bloque, strings y templates que solo contienen el texto `eval(...)`, métodos homónimos (`model.eval()`, `foo.eval(x)`), `function eval(...)`, métodos declarados con cuerpo `{` o tipo `:`, llamadas sin paréntesis de cierre, líneas eliminadas o de contexto, extensiones no soportadas y líneas truncadas por huecos. |

### `js-command-injection`

| Campo | Detalle |
|---|---|
| ID | `js-command-injection` |
| Lenguaje / input | TypeScript/JavaScript (`.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`), líneas agregadas del diff normalizado |
| Severidad orientativa | `high` |
| Patrón / descriptor canónico | `child_process.exec:dynamic-command`, `child_process.execSync:dynamic-command` |
| Evidencia estática | Llamada agregada a `exec` o `execSync` desnuda o calificada por `child_process` (`.` u optional chaining `?.`) o por `require("child_process")`/`require("node:child_process")`, cuyo primer argumento no es un literal estático (string o template sin interpolación, con paréntesis opcionales); se descartan declaraciones de función o método, comentarios, strings, templates y argumentos literales |
| Explicación llana | El diff agrega una llamada que ejecuta un comando del sistema con un valor que no es una cadena literal. |
| Impacto | Si ese valor incluye datos de entrada, un atacante puede ejecutar comandos arbitrarios en el servidor. |
| Casos positivos | `child_process.exec(command)`, `child_process.execSync(cmd)`, `require("child_process").exec(cmd)`, `child_process?.exec(cmd)`, `exec(buildCommand())`, `exec("ls " + target)`, `exec` con template interpolado `ls ${dir}` y llamadas con argumento no literal en archivos JS/TS soportados. |
| Casos negativos | Comandos literales (`exec("ls -la")`, `execSync('git status')`), templates sin interpolación, cadenas entre paréntesis con literal estático, `exec()` sin argumento, métodos homónimos de otros receptores (`client.exec(cmd)`), `function exec(...)`, declaraciones de método, comentarios, strings, argumentos truncados, líneas eliminadas o de contexto y extensiones no soportadas. |

### `js-unsafe-html-sink`

| Campo | Detalle |
|---|---|
| ID | `js-unsafe-html-sink` |
| Lenguaje / input | TypeScript/JavaScript (`.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`), líneas agregadas del diff normalizado |
| Severidad orientativa | `high` |
| Patrón / descriptor canónico | `innerHTML:dynamic-value`, `outerHTML:dynamic-value`, `insertAdjacentHTML:dynamic-value`, `dangerouslySetInnerHTML:dynamic-value` |
| Evidencia estática | Asignación agregada (`=`, `+=`) a `.innerHTML` u `.outerHTML` con una expresión de valor no vacía que no es un literal estático de string o template sin interpolación; llamada `insertAdjacentHTML(posición, html)` con segundo argumento no literal; o prop `dangerouslySetInnerHTML={{ __html: expresión }}` con expresión no literal. Las lecturas de la propiedad, declaraciones y valores literales estáticos no marcan |
| Explicación llana | El diff agrega una escritura o inserción de HTML con un valor que no es una cadena literal. |
| Impacto | Si ese valor incluye datos de entrada, un atacante puede inyectar HTML o scripts en la página. |
| Casos positivos | `el.innerHTML = html`, `el.outerHTML += markup`, `el.insertAdjacentHTML("beforeend", markup)`, `dangerouslySetInnerHTML={{ __html: markup + tail }}`, valores variables, llamadas o templates con interpolación, y expresiones que no son literales estáticos. |
| Casos negativos | Valores literales estáticos como `el.innerHTML = "<b>ok</b>"` o templates sin interpolación, `innerHTML = ""`, lecturas (`const text = el.innerHTML`), declaraciones `const innerHTML = ...`, comentarios, strings que contienen el código como texto, líneas eliminadas o de contexto y extensiones no soportadas. |

## PHP

Los archivos `.php` se escanean como código PHP por defecto en cada bloque contiguo de líneas agregadas, aunque el snippet no incluya `<?php`, para cubrir hunks dentro de un bloque PHP existente en cualquier número de línea. Las líneas que empiezan con markup HTML (`<p>`, `<script>`, `<!--`, etc.) se tratan como HTML/texto sin emitir tokens PHP; con etiquetas explícitas, se entra en modo PHP con `<?php` (case-insensitive), `<?=` o `<?` y se vuelve a HTML con `?>`, y si un bloque contiene una etiqueta de apertura sin etiquetas previas, el texto anterior se descarta como HTML/texto. Un `?>` dentro de comentarios, cadenas o heredocs permanece contenido de esa construcción, y el estado léxico y de etiquetas se reinicia a modo PHP por defecto ante huecos de líneas agregadas, de modo que las líneas PHP agregadas sin etiqueta se detectan también en huecos y segundos hunks.

### `php-dynamic-code-execution`

- **Lenguaje/input:** PHP (`.php`), solo líneas agregadas del diff; también se revisan bloques multilínea contiguos, con o sin etiquetas PHP explícitas.
- **Severidad orientativa:** `high`.
- **Patrón/descriptor canónico:** `php:eval:call`.
- **Evidencia estática:** constructo `eval` invocado con paréntesis fuera de líneas de markup HTML y de comentarios (`//`, `#`, `/* */`) y cadenas simples, dobles, heredoc o nowdoc; requiere paréntesis de cierre dentro del mismo bloque contiguo de líneas agregadas; se detecta en bloques PHP con o sin etiqueta de apertura y no en líneas de markup HTML fuera de etiquetas.
- **Explicación:** el diff agrega una llamada que evalúa texto como código en tiempo de ejecución.
- **Impacto:** si ese texto viene de datos externos, un atacante puede ejecutar código arbitrario en el servidor.
- **Casos positivos:** llamada a `eval` agregada en un bloque PHP con o sin etiqueta de apertura, incluso en línea alta, huecos o segundos hunks, fuera de comentarios y cadenas, con argumento variable, expresión o literal, en una línea o repartida en líneas agregadas contiguas; también con prefijo de espacio de nombres global, etiquetas `<?php`, `<?=` o `<?` repetidas, texto HTML antes o después de PHP, o etiquetas PHP en mayúsculas o minúsculas.
- **Casos negativos:** `eval` en líneas de markup HTML o texto fuera de etiquetas PHP cuando el bloque tiene etiquetas, dentro de comentarios de línea o bloque, dentro de cadenas simples o dobles, dentro de heredoc o nowdoc, como nombre de método o llamada estática (`->`, `?->`, `::`), en declaraciones de función, en identificadores parecidos, en llamadas truncadas por un hueco de líneas agregadas o sin paréntesis de cierre.

### `php-command-injection`

- **Lenguaje/input:** PHP (`.php`), solo líneas agregadas del diff; también se revisan bloques multilínea contiguos, con o sin etiquetas PHP explícitas.
- **Severidad orientativa:** `high`.
- **Patrones/descriptores canónicos:** `php:shell_exec:dynamic-command`, `php:system:dynamic-command`, `php:exec:dynamic-command`, `php:passthru:dynamic-command`, `php:popen:dynamic-command`, `php:proc_open:dynamic-command`.
- **Evidencia estática:** llamada agregada en un bloque PHP con o sin etiqueta de apertura a `shell_exec`, `system`, `exec`, `passthru`, `popen` o `proc_open` cuyo primer argumento (comando) no es un literal constante; se reconocen variables, concatenación con variables, interpolación en cadenas dobles o heredoc y arreglos con elementos dinámicos; no se analizan líneas de markup HTML fuera de etiquetas. El descriptor usa el nombre canónico en minúsculas de la función y nunca el argumento.
- **Explicación:** el diff agrega una llamada que ejecuta un comando del sistema con un valor que no es una cadena literal.
- **Impacto:** si ese valor incluye datos de entrada, un atacante puede ejecutar comandos arbitrarios en el servidor.
- **Casos positivos:** llamada a las funciones cubiertas con argumento variable, concatenación con variable, interpolación en cadena doble o heredoc, arreglo con elemento dinámico, prefijo global, llamada repartida en líneas agregadas contiguas, bloque PHP sin etiqueta de apertura incluso en línea alta, huecos o segundos hunks, etiquetas PHP repetidas o mixtas y nombre de función en mayúsculas o minúsculas.
- **Casos negativos:** líneas de markup HTML o texto fuera de etiquetas PHP cuando el bloque tiene etiquetas, comandos literales, concatenación de literales, arreglos de literales, heredoc o nowdoc sin interpolación, cadenas con `$` en comillas simples, comentarios de línea o bloque, cadenas, métodos de objeto o llamadas estáticas (`->`, `?->`, `::`), declaraciones de función, llamadas a funciones con nombre parecido, callables de primera clase (`...`), llamadas sin argumentos, llamadas truncadas por un hueco de líneas agregadas y funciones calificadas por un espacio de nombres distinto del global.

Los descriptores canónicos (`normalizedPattern`) identifican el patrón detectado en memoria y nunca incluyen código crudo, SQL crudo, argumentos, identificadores de valores, secretos, credenciales ni connection strings. El servidor solo persiste la huella HMAC-SHA256 del descriptor junto con metadatos del Hallazgo.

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
| Evidencia estática | Llamada agregada a `os.system` u `os.popen` con un comando que no es literal, o llamada agregada a `subprocess.run`, `subprocess.Popen`, `subprocess.call`, `subprocess.check_call` o `subprocess.check_output` con `shell=True` y un comando que no es literal; la lista de argumentos y `shell=True` se analizan sobre tokens, incluso en llamadas multilínea. También detecta funciones importadas con `from os import system`/`from os import popen` y `from subprocess import run`, `Popen`, `call`, `check_call` o `check_output`, con alias `as`, listas múltiples o importaciones entre paréntesis; el nombre local se mapea al descriptor canónico del destino en la línea de la llamada y el seguimiento de imports se reinicia en huecos de líneas agregadas. |
| Explicación llana | El diff agrega una llamada que ejecuta un comando del sistema con un valor que no es una cadena literal. |
| Impacto | Si ese valor incluye datos de entrada, un atacante puede ejecutar comandos arbitrarios en el servidor. |
| Casos positivos | Comando no literal por variable, f-string, concatenación o `.format(...)` en `os.system`/`os.popen`; comando no literal, incluida una lista con elementos dinámicos o el argumento nombrado `args`, acompañado de `shell=True` en las funciones de `subprocess`; argumentos y `shell=True` repartidos en líneas agregadas contiguas; llamadas mediante funciones importadas de `os` o `subprocess`, con nombres originales o alias. |
| Casos negativos | Comandos y listas de argumentos totalmente literales, incluidas llamadas de `subprocess` con `shell=True` y comando literal; listas de argumentos con `shell=False` o sin `shell=True`; comentarios, strings y docstrings; métodos no relacionados o receptores que no son exactamente `os` o `subprocess`; llamadas a nombres homónimos sin import coincidente, importadas de otro módulo, sombreadas por una definición o asignación local, o después de un hueco de líneas agregadas; argumentos truncados por un hueco de líneas agregadas; archivos de otros lenguajes. |

## SQL/PostgreSQL/Supabase

Las reglas de SQL/PostgreSQL/Supabase se aplican a archivos `.sql` y migraciones SQL. Usan un lexer/parser de subconjunto SQL puro (keywords case-insensitive, comentarios de línea y bloque, strings, identificadores entre comillas, esquemas calificados, listas de roles, sentencias separadas por punto y coma y bloques dollar-quoted opacos). El estado multilínea se reinicia ante huecos de líneas agregadas y una sentencia sin terminador o truncada por un hueco no se considera completa ni genera Hallazgo. Los descriptores son tokens canónicos y nunca incluyen SQL crudo, nombres de tablas, políticas, roles de valores ni valores literales.

### `sql-table-without-rls`

- **Lenguaje/input:** SQL/PostgreSQL/Supabase (`.sql` y migraciones).
- **Severidad orientativa:** `high`.
- **Patrón/descriptor canónico:** `sql:table-public:no-rls`.
- **Evidencia estática:** una sentencia completa de creación de tabla (`CREATE TABLE` o `CREATE UNLOGGED TABLE`) en el esquema expuesto `public` (calificado de forma explícita o sin calificar por defecto) para la cual no aparece una sentencia de habilitación de Row Level Security sobre la misma tabla en el SQL agregado del diff, ya sea en el mismo archivo o en otro archivo SQL agregado.
- **Explicación llana:** el cambio agrega una tabla que puede quedar accesible sin la protección de Row Level Security.
- **Impacto:** sin Row Level Security, los roles expuestos podrían leer o modificar filas de la tabla si tienen permisos sobre ella.
- **Casos positivos:** creación de tabla pública calificada o sin calificar; `CREATE UNLOGGED TABLE` (incluido `IF NOT EXISTS`); keywords en mayúsculas o minúsculas; identificadores calificados o entre comillas; varias sentencias en un mismo archivo o en archivos SQL distintos.
- **Casos negativos:** creación con habilitación de Row Level Security para la misma tabla en el mismo diff, incluso en otro archivo SQL agregado; creación en esquemas no públicos; creación dentro de comentarios, strings o bloques dollar-quoted; sentencias sin terminador o truncadas por un hueco; tablas existentes fuera del diff.

### `sql-permissive-rls-policy`

- **Lenguaje/input:** SQL/PostgreSQL/Supabase (`.sql` y migraciones).
- **Severidad orientativa:** `high`.
- **Patrón/descriptor canónico:** `sql:policy:using-true:anon`, `sql:policy:using-true:authenticated`, `sql:policy:using-true:public`, `sql:policy:with-check-true:anon`, `sql:policy:with-check-true:authenticated` y `sql:policy:with-check-true:public` según la cláusula y el rol expuesto.
- **Evidencia estática:** una sentencia completa de creación o alteración de política con cláusula de filtro o de comprobación de filas reducible a verdadero trivial (por ejemplo un literal booleano verdadero, con paréntesis o cast, o una igualdad de constantes idénticas) aplicada a un rol expuesto (`anon`, `authenticated` o `PUBLIC`) o a una política sin lista de roles, que por defecto aplica a `PUBLIC`.
- **Explicación llana:** la política permite todas las filas a un rol expuesto porque su condición siempre es verdadera.
- **Impacto:** la política anula la protección de Row Level Security y expone todas las filas de la tabla a ese rol.
- **Casos positivos:** creación o alteración de política con condición trivial para `anon`, para `authenticated`, para `PUBLIC` o sin lista de roles; keywords en mayúsculas o minúsculas; identificadores entre comillas; condición con paréntesis anidados, cast booleano o igualdad constante; varias cláusulas o roles expuestos en una misma política.
- **Casos negativos:** políticas con predicados reales o compuestos no triviales; condiciones falsas o no constantes; políticas restringidas solo a roles no expuestos como `service_role`; cambios de política sin condición; comentarios, strings y bloques dollar-quoted; sentencias sin terminador o truncadas por un hueco.

### `sql-excessive-privilege-grant`

- **ID:** `sql-excessive-privilege-grant`.
- **Lenguaje/input:** SQL/PostgreSQL/Supabase (`.sql` y migraciones).
- **Severidad orientativa:** `high`.
- **Patrón/descriptor canónico:** `sql:grant:all:<rol>`, `sql:grant:global:<rol>`, `sql:grant:write:<rol>` y `sql:grant:default:<rol>`, donde `<rol>` es solo `anon`, `authenticated` o `public`. Cada sentencia produce como máximo un Hallazgo por rol expuesto con prioridad determinista: `default` para `ALTER DEFAULT PRIVILEGES`, luego `all` si incluye `ALL`, luego `global` para `ON ALL TABLES/SEQUENCES/FUNCTIONS/PROCEDURES/ROUTINES IN SCHEMA` y finalmente `write` si incluye al menos un privilegio distinto de los de solo lectura (`SELECT`, `CONNECT`, `TEMPORARY`/`TEMP`).
- **Evidencia estática:** sentencia completa de concesión de privilegios parseada por el lexer/parser SQL subset que resuelve listas de privilegios con listas de columnas anidadas, destinos de tabla, vista, función, procedimiento, rutina o secuencia, alcance global por esquema, listas de roles, `ALTER DEFAULT PRIVILEGES` y opciones finales. Solo marca cuando el rol expuesto recibe privilegios excesivos sobre objetos soportados y la sentencia está terminada; nunca usa regex sobre texto crudo.
- **Explicación llana:** el diff agrega una concesión de privilegios excesivos, globales o predeterminados a un rol expuesto.
- **Impacto:** un rol expuesto podría modificar objetos o datos, ejecutar funciones o dejar accesibles los objetos futuros fuera de lo previsto.
- **Casos positivos:** `GRANT ALL` sobre tablas, vistas, funciones o secuencias; concesiones globales sobre todos los objetos de un esquema; privilegios de escritura, DDL o ejecución como `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `REFERENCES`, `TRIGGER`, `MAINTAIN`, `EXECUTE` o `USAGE`; `ALTER DEFAULT PRIVILEGES` con `GRANT` a un rol expuesto; múltiples roles expuestos en una sentencia; listas de privilegios con listas de columnas; identificadores entre comillas, esquemas calificados, mayúsculas o minúsculas arbitrarias, opciones `WITH GRANT OPTION`/`GRANTED BY`, sentencias multilínea y varias sentencias en un archivo.
- **Casos negativos:** `GRANT SELECT` acotado, con o sin lista de columnas; concesiones solo a roles no expuestos como `service_role`; objetos no soportados como esquemas, bases de datos o tipos; `REVOKE`; concesiones de rol sin destino de objeto; comentarios, strings y bloques dollar-quoted; sentencias malformadas, sin terminador o truncadas por un hueco de líneas agregadas.

### `sql-security-definer-search-path`

- **ID:** `sql-security-definer-search-path`.
- **Lenguaje/input:** SQL/PostgreSQL/Supabase (`.sql` y migraciones).
- **Severidad orientativa:** `high`.
- **Patrón/descriptor canónico:** `sql:security-definer:search-path-missing` (sin nombre de función ni cuerpo).
- **Evidencia estática:** sentencia completa de creación de función o procedimiento con `SECURITY DEFINER` (incluida la forma `EXTERNAL SECURITY DEFINER`) que no fija una cláusula de ruta de búsqueda fija y endurecida. La ruta es endurecida cuando existe al menos una cláusula de configuración de ruta de búsqueda y todas sus cláusulas son listas fijas no vacías sin `pg_temp`, variantes `pg_temp_*`, `$user` ni `DEFAULT`; cada valor se analiza también cuando la lista llega dentro de un string SQL, respetando identificadores plegados entre comillas dobles, comillas duplicadas/escapadas, espacios y comas; `FROM CURRENT`, listas dinámicas o malformadas (incluidas comillas sin cerrar) se consideran inseguras. El cuerpo dollar-quoted permanece opaco y la sentencia se analiza sobre tokens.
- **Explicación llana:** el diff agrega una función o procedimiento con privilegios elevados que no fija una ruta de búsqueda fija y segura.
- **Impacto:** la función podría resolver objetos mediante una ruta de búsqueda manipulable y ejecutarse con privilegios elevados.
- **Casos positivos:** función o procedimiento con `SECURITY DEFINER` sin cláusula de ruta de búsqueda; ruta de búsqueda que incluye `pg_temp`, variantes `pg_temp_*` o `$user` con o sin comillas, también dentro de un string con comillas anidadas (por ejemplo `SET search_path = '"$user", public'` o `'public, "$user"'`); ruta vacía, `DEFAULT`, `FROM CURRENT`, valores dinámicos o comillas sin cerrar; varias cláusulas donde alguna es insegura; `CREATE OR REPLACE`, `EXTERNAL SECURITY DEFINER`, nombres calificados o entre comillas, `RETURNS TABLE`, opciones en orden distinto, definiciones multilínea y cuerpo dollar-quoted con punto y coma internos.
- **Casos negativos:** `SECURITY DEFINER` con ruta de búsqueda fija y endurecida como `SET search_path = pg_catalog, public` o `SET search_path = 'pg_catalog, public'` o listas equivalentes con identificadores entre comillas dobles seguros sin `pg_temp` ni `$user`, usando `=` o `TO`, mayúsculas o minúsculas, comillas o lista en string; `SECURITY INVOKER` o ausencia de `SECURITY DEFINER`; `ALTER FUNCTION`; comentarios, strings y cuerpos dollar-quoted que solo mencionan las palabras clave; sentencias sin terminador o truncadas por un hueco de líneas agregadas; encabezados de función malformados.

### `sql-migration-rls-removal`

- **Lenguaje/input:** SQL/PostgreSQL/Supabase (`.sql` y migraciones).
- **Severidad orientativa:** `high`.
- **Patrón/descriptor canónico:** `sql:migration:disable-rls` y `sql:migration:drop-policy`.
- **Evidencia estática:** una sentencia completa agregada que desactiva Row Level Security sobre una tabla o que elimina una política, expresada como keywords case-insensitive con esquemas, nombres o comillas opcionales.
- **Explicación llana:** el cambio agrega una migración que desactiva Row Level Security o elimina una política existente.
- **Impacto:** la tabla puede quedar expuesta sin Row Level Security o sin la política que restringía el acceso a sus filas.
- **Casos positivos:** desactivación de Row Level Security sobre tablas calificadas o sin calificar, con o sin modificadores opcionales; eliminación de política con o sin `IF EXISTS`, nombre entre comillas o cláusula de cascada; mayúsculas o minúsculas arbitrarias; varias sentencias en un mismo archivo.
- **Casos negativos:** habilitación de Row Level Security; creación de políticas; desactivación de otros objetos; comentarios, strings y bloques dollar-quoted; sentencias sin terminador o truncadas por un hueco.

## Cliente (`client-exposed-privileged-credential`)

### `client-exposed-privileged-credential`

| Campo | Detalle |
|---|---|
| ID | `client-exposed-privileged-credential` |
| Lenguaje / input | Código clasificado como cliente en `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`, `.py` y `.php`, y declaraciones de entorno público versionadas que lleguen en el diff (`.env.example`, `.env.sample`, `.env.template`, `.env.dist`, `.env.defaults`, `.env.production`, `.env.development`, `.env.staging`, `.env.test` y variantes equivalentes con sufijo de entorno); solo líneas agregadas del diff normalizado |
| Severidad orientativa | `high` |
| Patrón / descriptor canónico | `client:env:service-role`, `client:env:connection-string`, `client:code:service-role`, `client:code:connection-string` |
| Evidencia estática | En archivos de entorno público versionados (plantillas y declaraciones con sufijo de entorno versionado, excluidos `.env` a secas, `.env.local` y variantes `*.local`): declaración `NEXT_PUBLIC_*` o `VITE_*` cuyo nombre corresponde a una credencial privilegiada de servicio o a una URL de conexión, o cuyo valor contiene `service_role` o un esquema de connection string `postgres://`/`postgresql://`. En código: el acceso a una variable de entorno pública `NEXT_PUBLIC_*`/`VITE_*` cuyo nombre corresponde a credencial privilegiada o URL de conexión se marca en cualquier archivo soportado, mientras que un literal con `service_role` o un esquema `postgres://`/`postgresql://` solo se marca en código clasificado como cliente. En PHP solo cuentan las llamadas globales `getenv`/`env` (incluido `\getenv`); las llamadas con espacio de nombres (`Foo\getenv`, `Foo\env`) no se tratan como acceso al entorno global. La clasificación cliente es determinista: rutas con segmentos o tokens de nombre `client`, `clients`, `browser`, `frontend`, `components` o `public` (incluidas formas `.client.*`/`.browser.*` y `client.py`/`client.php`); en JS/TS, además, una línea agregada con la directiva `"use client"`/`'use client'` o referencias a globales de navegador (`window`, `document`, `localStorage`, `sessionStorage`, `navigator`, `indexedDB`, `XMLHttpRequest`). Los tokenizers puros de JS/TS, Python y PHP conservan el contenido de strings multilínea y continuadas (triple quote, backslash-newline, templates) para inspección y descartan comentarios y strings no relacionados; los literales JS/TS multilínea reportan la línea inicial donde abre la cadena o el template. Nunca se abre ni lee `.env`, `.env.local`, variables de entorno del proceso ni filesystem/red. |
| Explicación llana | El diff agrega una declaración de entorno público o código cliente que expone una credencial privilegiada de servicio o una connection string de base de datos. |
| Impacto | La credencial privilegiada o la connection string queda disponible para quien pueda leer la configuración o el bundle del cliente y puede usarse para acceder al servicio o a la base de datos con privilegios. |
| Casos positivos | Variables públicas `NEXT_PUBLIC_*` o `VITE_*` con nombres de credencial privilegiada de servicio (`service_role`, claves de servicio, secretos, claves privadas, administrativas o de acceso), valores con `service_role` o connection strings `postgres://`/`postgresql://`, tanto en declaraciones de entorno versionadas (incluidas `.env.production`, `.env.development`, `.env.staging`, `.env.test`, comillas, `export`, espacios y comentarios en línea) como en accesos de código (`process.env`, `import.meta.env`, `os.getenv`/`os.environ`, `getenv`/`env`/`$_ENV`/`$_SERVER`, incluido `\getenv` global) en cualquier archivo soportado; literales de código con `service_role` o connection strings en archivos clasificados como cliente (por ruta, directiva `use client` o global de navegador); formas multilínea y continuadas de cadenas, templates, triple quotes y heredocs soportadas por los tokenizers. |
| Casos negativos | `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY` (URL pública y anon key), `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY`; `SUPABASE_SERVICE_ROLE_KEY` y `DATABASE_URL` solo server-side o sin prefijo público; literales `service_role` o connection strings en archivos server-only sin clasificación cliente; llamadas PHP con espacio de nombres como `Foo\getenv`/`Foo\env`; comentarios de línea/bloque; strings que no exponen credenciales; líneas eliminadas, contexto o archivos fuera del diff; extensiones no soportadas; archivos de entorno local o no versionados como `.env`, `.env.local`, `.env.production.local`, `.env.example.local` o `.env.development.local`; huecos de líneas agregadas. |

Los descriptores canónicos (`client:env:*` y `client:code:*`) identifican superficie y patrón sin incluir valores, nombres de variables, connection strings, credenciales ni código crudo; explicación, impacto, comentario público y evidencia tampoco copian esos datos. El servidor solo persiste la huella HMAC-SHA256 del descriptor junto con metadatos del Hallazgo.

Las reglas JS/TS reportan la línea inicial de una cadena continuada o de un template literal multilínea cuando encuentran un literal sensible en su contenido, de forma consistente con Python y PHP. Las declaraciones de entorno público versionadas con sufijo de entorno (`.env.production`, `.env.development`, `.env.staging`, `.env.test` y similares) se analizan como `.env.example`; los archivos locales o no versionados (`.env`, `.env.local`, `.env.*.local`, `.env.example.local`) no se analizan y nunca se leen del checkout.
