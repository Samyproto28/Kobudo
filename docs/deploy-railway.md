# Despliegue en Railway — web y worker

Railway despliega dos servicios desde el mismo repositorio: `web` (Next.js) y `worker` (proceso persistente). No se usan Vercel, funciones serverless ni cron.

Los servicios de Railway están conectados a este repo y despliegan staging al mergear a `main` (configuración actual del proyecto). Este documento describe el empaquetado; no instala la GitHub App ni ejecuta el despliegue.

## Comandos por servicio

| Servicio | Build command | Start command | Pre-deploy |
|---|---|---|---|
| `web` | `pnpm run build:web` | `pnpm run start:web` | — |
| `worker` | `pnpm run build:worker` | `pnpm run start:worker` | `pnpm db:migrate` |

- `pnpm run build:worker` compila primero `@kobudo/rules` y después `@kobudo/worker` (`dist/`).
- `pnpm run build:web` compila `@kobudo/rules`, `@kobudo/worker` y después Next (`apps/web/.next`).
- `pnpm run start:web` ejecuta `next start`; Railway inyecta `PORT` y Next escucha en `0.0.0.0`. Requiere `build:web` previo.
- `pnpm run start:worker` ejecuta `node dist/entrypoints/worker-main.js`. Requiere `build:worker` previo.
- `pnpm run build` equivale a `build:web` (rules + worker + web).
- No hay dependencias de Vercel ni de runtime serverless.

## Migraciones

Las migraciones están committeadas en `apps/worker/drizzle/` (`0000`, `0001` y `meta/`). No contienen datos ni secretos.

- `pnpm db:migrate` ejecuta el entrypoint compilado `apps/worker/dist/entrypoints/migrate-db.js`. Solo lee `DATABASE_URL`; si falta, nombra la variable faltante sin imprimir valores.
- Es idempotente: Drizzle registra las migraciones aplicadas en `drizzle.__drizzle_migrations`; una segunda corrida no reaplica migraciones.
- En Railway, configurá `pnpm db:migrate` como pre-deploy command del servicio `worker`. Railway ejecuta el build antes del pre-deploy, así que `dist/` ya existe.
- Además, `worker` aplica migraciones pendientes de forma idempotente al arrancar, antes de su primer poll.
- El smoke local/CI aplica estas mismas migraciones desde una base vacía sobre PGlite.

## Variables de entorno por servicio

Nombres y mapeo del wizard de staging, sin valores reales. `.env.example` es el ejemplo seguro; `.env.local` está ignorado por git y no se commitea.

| Variable | `web` | `worker` / `db:migrate` | Notas |
|---|---|---|---|
| `DATABASE_URL` | Sí | Sí | Postgres de Supabase, solo server-side con Drizzle. También la usa `pnpm db:migrate`. |
| `GITHUB_WEBHOOK_SECRET` | Sí | No | Secreto del webhook de la GitHub App; solo lo necesita el handler de `web`. |
| `GITHUB_APP_ID` | No | Sí | ID de la GitHub App. No va al servicio web. |
| `GITHUB_APP_PRIVATE_KEY_BASE64` | No | Sí | Private key PEM en base64; solo worker. Nunca en `web`. |
| `FINDING_HMAC_SECRET` | No | Sí | Secreto server-side para huellas HMAC; solo worker. Nunca en `web`. |
| `STAGING_WEB_URL` | Sí (wizard) | Sí (wizard) | Variable de staging para verificación; el runtime de Slice 1 no la lee. |
| `LLM_PROVIDER`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` | No | Sí (wizard, dev-only staging) | Preparadas para slices con LLM; Slice 1 no las lee. |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, `LLM_MONTHLY_SPEND_CAP_USD` | No | Sí (wizard, si no usás OpenRouter dev-only) | Preparadas para slices con LLM; Slice 1 no las lee. |
| `PORT` | Lo inyecta Railway | — | `next start` lee `PORT`; no lo cargues en `.env.local`. |

No pongas la private key de la App, `FINDING_HMAC_SECRET` ni claves de LLM en el servicio `web`: el web solo valida webhooks y encola. El worker no necesita `GITHUB_WEBHOOK_SECRET`.

## Webhook y health

- Webhook URL: `https://<web-domain>/webhook` (reemplazá la URL provisional del wizard por el dominio real de staging). Método `POST`, evento `pull_request`, `Content-Type: application/json`. El handler valida `X-Hub-Signature-256` contra `GITHUB_WEBHOOK_SECRET`; una firma ausente o inválida responde 401 y no encola.
- Health: `GET https://<web-domain>/api/health` responde `200` con `{"ok":true,"service":"kobudo-web"}`. No consulta la base ni expone secretos, variables de entorno ni datos.
- `next start` escucha en `0.0.0.0` y toma el `PORT` inyectado por Railway.

## Smoke local/CI

`pnpm smoke` (Node 24 y dependencias instaladas con `pnpm install`) verifica el empaquetado sin credenciales reales de GitHub, sin GitHub App instalada y sin red externa obligatoria:

- ejecuta `pnpm run build` y comprueba los artefactos (`apps/worker/dist` y `apps/web/.next`);
- crea un PGlite en memoria limpio, lo expone por el protocolo `pg` en localhost, aplica `pnpm db:migrate` dos veces y verifica las 4 tablas y la idempotencia;
- arranca `pnpm run start:web` en un puerto libre con `DATABASE_URL` inalcanzable y un secreto de webhook dummy, consulta `/api/health` y valida el JSON (demuestra que health no toca la base);
- arranca `pnpm run start:worker` con variables dummy y una clave RSA generada en memoria en cada corrida, espera `worker_started` y `worker_idle` en stdout, y lo detiene con SIGTERM esperando `worker_stopped`;
- detiene el web, cierra PGlite y sale con código distinto de 0 ante cualquier fallo.

Cada proceso hijo recibe una allowlist explícita (`PATH`, `HOME` y las variables de su servicio), no una copia del entorno del shell. El smoke no imprime valores de entorno ni lee `.env.local` (en un checkout limpio no existe). Los seams existentes se verifican con `pnpm test`, `pnpm typecheck` y `pnpm build`.
