# Catálogo de reglas deterministas

Reglas puras e isomorfas de `packages/rules` sobre líneas agregadas del diff. Cada regla emite un Hallazgo con severidad orientativa, explicación llana, impacto y un descriptor canónico en memoria; el descriptor nunca incluye código crudo, argumentos, identificadores ni valores, y el servidor solo persiste su huella HMAC-SHA256 junto con metadatos.

## PHP

### `php-dynamic-code-execution`

- **Lenguaje/input:** PHP (`.php`), solo líneas agregadas del diff; también se revisan bloques multilínea contiguos.
- **Severidad orientativa:** `high`.
- **Patrón/descriptor canónico:** `php:eval:call`.
- **Evidencia estática:** constructo `eval` invocado con paréntesis fuera de comentarios (`//`, `#`, `/* */`) y de cadenas simples, dobles, heredoc o nowdoc; requiere paréntesis de cierre dentro del mismo bloque contiguo de líneas agregadas.
- **Explicación:** el diff agrega una llamada que evalúa texto como código en tiempo de ejecución.
- **Impacto:** si ese texto viene de datos externos, un atacante puede ejecutar código arbitrario en el servidor.
- **Casos positivos:** llamada a `eval` agregada fuera de comentarios y cadenas, con argumento variable, expresión o literal, en una línea o repartida en líneas agregadas contiguas; también con prefijo de espacio de nombres global o etiquetas PHP presentes.
- **Casos negativos:** `eval` dentro de comentarios de línea o bloque, dentro de cadenas simples o dobles, dentro de heredoc o nowdoc, como nombre de método o llamada estática (`->`, `?->`, `::`), en declaraciones de función, en identificadores parecidos, en llamadas truncadas por un hueco de líneas agregadas o sin paréntesis de cierre.

### `php-command-injection`

- **Lenguaje/input:** PHP (`.php`), solo líneas agregadas del diff; también se revisan bloques multilínea contiguos.
- **Severidad orientativa:** `high`.
- **Patrones/descriptores canónicos:** `php:shell_exec:dynamic-command`, `php:system:dynamic-command`, `php:exec:dynamic-command`, `php:passthru:dynamic-command`, `php:popen:dynamic-command`, `php:proc_open:dynamic-command`.
- **Evidencia estática:** llamada agregada a `shell_exec`, `system`, `exec`, `passthru`, `popen` o `proc_open` cuyo primer argumento (comando) no es un literal constante; se reconocen variables, concatenación con variables, interpolación en cadenas dobles o heredoc y arreglos con elementos dinámicos. El descriptor usa el nombre canónico en minúsculas de la función y nunca el argumento.
- **Explicación:** el diff agrega una llamada que ejecuta un comando del sistema con un valor que no es una cadena literal.
- **Impacto:** si ese valor incluye datos de entrada, un atacante puede ejecutar comandos arbitrarios en el servidor.
- **Casos positivos:** llamada a las funciones cubiertas con argumento variable, concatenación con variable, interpolación en cadena doble o heredoc, arreglo con elemento dinámico, prefijo global, llamada repartida en líneas agregadas contiguas y nombre de función en mayúsculas o minúsculas.
- **Casos negativos:** comandos literales, concatenación de literales, arreglos de literales, heredoc o nowdoc sin interpolación, cadenas con `$` en comillas simples, comentarios de línea o bloque, cadenas, métodos de objeto o llamadas estáticas (`->`, `?->`, `::`), declaraciones de función, llamadas a funciones con nombre parecido, callables de primera clase (`...`), llamadas sin argumentos, llamadas truncadas por un hueco de líneas agregadas y funciones calificadas por un espacio de nombres distinto del global.
