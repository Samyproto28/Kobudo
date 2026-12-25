# Catálogo de reglas deterministas

Este catálogo documenta las reglas deterministas de `@kobudo/rules`. Las reglas son puras e isomorfas, analizan solo las líneas agregadas del diff normalizado y nunca ejecutan código, SQL ni conexiones a base de datos.

## SQL/PostgreSQL/Supabase

Las reglas de SQL/PostgreSQL/Supabase se aplican a archivos `.sql` y migraciones SQL. Usan un lexer/parser de subconjunto SQL puro (keywords case-insensitive, comentarios de línea y bloque, strings, identificadores entre comillas, esquemas calificados, listas de roles, sentencias separadas por punto y coma y bloques dollar-quoted opacos). El estado multilínea se reinicia ante huecos de líneas agregadas y una sentencia sin terminador o truncada por un hueco no se considera completa ni genera Hallazgo. Los descriptores son tokens canónicos y nunca incluyen SQL crudo, nombres de tablas, políticas, roles de valores ni valores literales.

### `sql-table-without-rls`

- **Lenguaje/input:** SQL/PostgreSQL/Supabase (`.sql` y migraciones).
- **Severidad orientativa:** `high`.
- **Patrón/descriptor canónico:** `sql:table-public:no-rls`.
- **Evidencia estática:** una sentencia completa de creación de tabla en el esquema expuesto `public` (calificado de forma explícita o sin calificar por defecto) para la cual no aparece una sentencia de habilitación de Row Level Security sobre la misma tabla en el SQL agregado del diff, ya sea en el mismo archivo o en otro archivo SQL agregado.
- **Explicación llana:** el cambio agrega una tabla que puede quedar accesible sin la protección de Row Level Security.
- **Impacto:** sin Row Level Security, los roles expuestos podrían leer o modificar filas de la tabla si tienen permisos sobre ella.
- **Casos positivos:** creación de tabla pública calificada o sin calificar; keywords en mayúsculas o minúsculas; identificadores calificados o entre comillas; varias sentencias en un mismo archivo o en archivos SQL distintos.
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

### `sql-migration-rls-removal`

- **Lenguaje/input:** SQL/PostgreSQL/Supabase (`.sql` y migraciones).
- **Severidad orientativa:** `high`.
- **Patrón/descriptor canónico:** `sql:migration:disable-rls` y `sql:migration:drop-policy`.
- **Evidencia estática:** una sentencia completa agregada que desactiva Row Level Security sobre una tabla o que elimina una política, expresada como keywords case-insensitive con esquemas, nombres o comillas opcionales.
- **Explicación llana:** el cambio agrega una migración que desactiva Row Level Security o elimina una política existente.
- **Impacto:** la tabla puede quedar expuesta sin Row Level Security o sin la política que restringía el acceso a sus filas.
- **Casos positivos:** desactivación de Row Level Security sobre tablas calificadas o sin calificar, con o sin modificadores opcionales; eliminación de política con o sin `IF EXISTS`, nombre entre comillas o cláusula de cascada; mayúsculas o minúsculas arbitrarias; varias sentencias en un mismo archivo.
- **Casos negativos:** habilitación de Row Level Security; creación de políticas; desactivación de otros objetos; comentarios, strings y bloques dollar-quoted; sentencias sin terminador o truncadas por un hueco.
