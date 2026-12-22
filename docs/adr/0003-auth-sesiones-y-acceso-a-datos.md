# Identidad, sesión y acceso a datos

V1 tiene una sola GitHub App y necesita login de usuario para feedback y confirmación de Fix PR sin sumar una OAuth App con scopes de repo. Supabase Auth aporta identidad y sesión, pero todo el acceso a datos de aplicación queda en el servidor.

## Decisión

- Login con GitHub mediante la autorización de usuario de la misma GitHub App (identidad id/login), sin scopes de repo.
- En Slice 2 se hace un spike con timebox al inicio para intentar GitHub App + Supabase Auth con las credenciales de la App y sin scopes de repo. Si Supabase no acepta las credenciales de la App o exige scopes de repo, fallback sin bloquear Slice 2 a una OAuth App mínima de solo identidad con scopes `read:user user:email`, usada solo para login. Nunca se agrega scope `repo`; solo sería bloqueo si fallan las dos vías.
- Todas las lecturas y escrituras de repositorios siguen por la GitHub App instalada. Las escrituras siempre ocurren por POST autenticado con CSRF.
- Supabase Auth gestiona la sesión; cookie httpOnly, Secure y SameSite, o sesión efímera. El token de usuario vive solo en sesión, nunca en base de datos, logs ni localStorage.
- Drizzle server-side para todo el acceso a aplicación en Postgres. Sin consultas a tablas desde el navegador con anon key; RLS no es el control de acceso principal.
- Cada request sensible valida sesión, permiso del usuario sobre el repo/PR/instalación y que el finding pertenezca al PR. Para el feedback de supresión se exige write o triage; para Fix PR, permiso de escritura en el repo.
- La sesión mínima de GitHub para feedback entra en Slice 2; el onboarding completo sigue en Slice 5a.

## Considered Options

- OAuth App clásica con scope `repo`: descartada por permisos amplios y por duplicar la autorización.
- Consultas desde el navegador con anon key y RLS como control principal: descartadas; la autorización vive en el servidor.
- Depender de una OAuth App separada desde el inicio: descartada; primero se prueba la App con Supabase Auth y el fallback de solo identidad queda acotado.

## Consequences

El spike de Slice 2 decide la vía de identidad con evidencia y sin detener la construcción. Las sesiones y tokens se mantienen fuera de logs y base de datos; la autorización de escritura siempre se revalida en el servidor. Si se usa la OAuth App mínima de identidad, no accede a repositorios ni reemplaza la instalación de la GitHub App.
