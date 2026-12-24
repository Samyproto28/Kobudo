# Health endpoint

The staging web service exposes a small health response that confirms the web process is up without reading the database or exposing environment values.

## Sub-features

- `health-200` returns HTTP 200 with JSON `{"ok":true,"service":"kobudo-web"}`.
- `health-no-store` returns `cache-control: no-store`.
- `health-no-db` responds even when the database is not consulted by the endpoint.

## How to get to it (user POV)

- Open or call `GET https://web-production-aa21503b.up.railway.app/api/health` as an operator or monitoring probe.
- Override the host with `--base-url` if staging uses another domain.

## Driving it with verify-staging

Preconditions:

- Staging web is deployed at the target URL.
- `doctor.mjs` health check is available and read-only.

- **Call health.** Run `curl -sS -i https://web-production-aa21503b.up.railway.app/api/health`. Expect HTTP 200, `content-type: application/json`, body `{"ok":true,"service":"kobudo-web"}` and `cache-control: no-store`.
- **Use the doctor.** Run `node .claude/skills/verify/scripts/doctor.mjs --out verification/evidence/slice-1-esqueleto/doctor.json`. The `health` entry is `true` and its detail records status, body and `cache_control`.
- **Use the full harness.** `verify-staging.mjs` re-checks `/api/health` and writes the result under `evidence.health` in `result.json` and the `Health and webhook` section of `summary.md`.

## Gotchas

- Health success only proves the web process answers. It does not prove the worker, Postgres migrations or App installation; those are separate doctor checks plus the drive.
- The endpoint is intentionally database-free. A healthy response while the worker is down is not a full gate pass.
- Do not add headers or query parameters that expect authentication; the endpoint is public and returns no secrets.
