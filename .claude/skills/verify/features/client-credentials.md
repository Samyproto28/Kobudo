# Client credentials

The deterministic `client-exposed-privileged-credential` rule flags added public client configuration or client code that exposes a privileged service credential or a database connection string. Fixtures use synthetic placeholder values only and never real secrets. Positive fixture PRs produce one finding comment with a `neutral` Check, negative fixture PRs produce a brief no-findings comment with a `success` Check, and disposable re-check PRs verify resolution on push.

## Sub-features

- `client-exposed-privileged-credential` flags added declarations in public environment templates (`.env.example`, `.env.sample`, `.env.template`, `.env.dist`, `.env.defaults`) whose `NEXT_PUBLIC_*` or `VITE_*` name marks a privileged service credential or connection URL, or whose value contains a `service_role` marker or a `postgres://`/`postgresql://` connection string. In code it flags public `NEXT_PUBLIC_*`/`VITE_*` env access anywhere, and `service_role`/connection-string literals only in client-classified files: paths with `client`/`clients`/`browser`/`frontend`/`components`/`public` segments or filename tokens (including `.client.*`/`.browser.*`), JS/TS files with a `"use client"`/`'use client'` directive, or JS/TS files referencing browser globals (`window`, `document`, `localStorage`, `sessionStorage`, `navigator`, `indexedDB`, `XMLHttpRequest`).
- Canonical descriptors are `client:env:service-role`, `client:env:connection-string`, `client:code:service-role` and `client:code:connection-string`; they never include values, variable names, connection strings, credentials or raw code.
- The rule ignores public `NEXT_PUBLIC_SUPABASE_URL` and anon keys, server-side `SUPABASE_SERVICE_ROLE_KEY`/`DATABASE_URL` without a public prefix, literals in server-only files, comments, strings that do not expose credentials, deleted lines and local `.env` files. It never reads local `.env` files or `process.env`.
- Comments and evidence show only rule IDs, location, explanation, impact and safe metadata; they never copy the synthetic public value, connection string, credentials or raw code.

## How to get to it (user POV)

- Open a PR in `Samyproto28/kobudo-staging-fixture` adding a public `.env.example` declaration with a synthetic `NEXT_PUBLIC_*` service-role value or synthetic `postgres://` URL and view the single Kobudo Security comment and Check.
- Open a PR adding a public anon config plus server-side service-role and database URL lines to see the brief no-findings comment and `success` Check.
- Push a correction that replaces the public privileged values with anon/public and server-only lines and then push a harmless follow-up comment line to see the same comment resolve without reopening.

## Driving it with verify-staging

Preconditions:

- Meet the shared baseline preconditions and conventions in [README.md](./README.md): `doctor.mjs --run-id "$RUN_ID"` exits `0`, `seed-fixtures.mjs --run-id "$RUN_ID"` wrote `verification/evidence/slice-1-esqueleto/extension-$RUN_ID/fixture-prs.json`, `gh` can write to `Samyproto28/kobudo-staging-fixture`, and the staging worker is polling. Fixture values are synthetic `.invalid` placeholders, never real credentials.

- **Run the harness.** Run `node .claude/skills/verify/scripts/verify-staging.mjs --run-id "$RUN_ID"`. It reads `fixture-prs.json` and writes `verification/evidence/slice-1-esqueleto/extension-$RUN_ID/result.json` and `summary.md`; never write these into the historical root files.
- **Assert the positive fixture.** The persistent `client-credentials-positive` fixture is PR #N on branch `fixture/extension-client-credentials-positive`, adding `extension-verify/client-public/.env.example` with synthetic public privileged values. Require one marker comment `<!-- kobudo-security:review -->` containing `Hallazgos activos:`, `client-exposed-privileged-credential`, `**Ubicación:**` with the fixture file path, `**Explicación:**` and `**Impacto:**`. Assert no synthetic secret value, connection string, environment variable name from the fixture, code fence or raw code appears. Require one `Kobudo Security` Check with `status: completed`, `conclusion: neutral`, `details_url` equal to the comment URL, and empty `output.text` and annotations. Harness assertions use the `fixture_client_credentials_positive_` prefix.
- **Assert the negative fixture.** The persistent `client-credentials-negative` fixture is PR #N on branch `fixture/extension-client-credentials-negative`, adding `extension-verify/client-server-only/.env.example` with `NEXT_PUBLIC_SUPABASE_URL`, anon keys and server-side service-role/database lines. Require one marker comment saying `sin hallazgos` without `Hallazgos activos:` or rule lines, and one completed `Kobudo Security` Check with `conclusion: success`, `details_url` equal to the comment URL, and no structured output. Harness assertions use the `fixture_client_credentials_negative_` prefix.
- **Assert the disposable re-check.** The harness opens `verify/slice1-<run-id>-recheck-client-credentials` with the positive env file, pushes a correction with the safe env file, then pushes a harmless comment line. Require the initial single comment to carry `client-exposed-privileged-credential` with a `neutral` Check, the correction to update the same comment ID to `sin hallazgos` with a new `success` Check while the old head Check stays `neutral`, and the follow-up to keep the resolved finding closed with a new head Check. Harness assertions use the `recheck_client_credentials_` prefix.
- **Check cleanup and legacy fixtures.** Require `cleanup.closedPrs` and `cleanup.deletedBranches` to include only disposable `verify/slice1-*` artifacts created by this run. Persistent `fixture/*` branches, fixture PRs #1–#3 and the recorded fixtures stay untouched.

## Gotchas

- Never read `.env.local` or any real secret while verifying. Fixtures use synthetic values such as `.invalid` hosts and `fixture_pass`; do not print them in commands, logs or evidence.
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and server-side `SUPABASE_SERVICE_ROLE_KEY`/`DATABASE_URL` are negatives and must not produce findings.
- Only added lines in public environment declarations or supported client code files are analyzed. Local `.env` files and files outside the diff are never read.
- Follow the shared baseline rules in [README.md](./README.md): a resolved finding is terminal for that PR so use a fresh disposable PR, never write to persistent `fixture/*` branches or historical evidence files, cleanup guards protect PRs #1–#3 and fixture PRs, and comments/evidence reject raw code, SQL, secrets, credentials, connection strings and full comment bodies.
- Comment and evidence checks must reject synthetic secret values and anon keys too, not only production-shaped secrets.
