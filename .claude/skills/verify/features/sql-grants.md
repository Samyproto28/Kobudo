# SQL grants and SECURITY DEFINER

Static SQL rules review added `.sql` and migration lines for excessive privileges granted to exposed roles and for `SECURITY DEFINER` routines without a hardened search path. They never connect to a database or execute SQL. Positive fixture PRs produce one finding comment with a `neutral` Check, negative fixture PRs produce a brief no-findings comment with a `success` Check, and disposable re-check PRs verify resolution on push.

## Sub-features

- `sql-excessive-privilege-grant` flags complete `GRANT ALL`, global object grants, write/DDL privileges or `ALTER DEFAULT PRIVILEGES` granted to `PUBLIC`, `anon` or `authenticated`, with canonical descriptors such as `sql:grant:all:authenticated` or `sql:grant:default:anon`.
- `sql-security-definer-search-path` flags `CREATE FUNCTION` or `PROCEDURE` with `SECURITY DEFINER` that lacks a fixed hardened `SET search_path` without `pg_temp`, `pg_temp_*` or `$user`, with canonical descriptor `sql:security-definer:search-path-missing`. Search path values inside a SQL string respect double-quoted identifiers, doubled/escaped quotes, whitespace and commas; lists such as `'"$user", public'` or `'public, "$user"'` flag, malformed or unclosed quotes flag, and hardened lists such as `'pg_catalog, public'` or `pg_catalog, public` do not.
- The rules ignore `GRANT SELECT` scoped to a table, grants to `service_role`, hardened paths such as `SET search_path = pg_catalog, public`, comments, strings, dollar-quoted bodies and truncated statements. Comments and evidence show rule IDs, location, explanation and impact only; they never copy raw SQL, function names, bodies, secrets or connection strings.

## How to get to it (user POV)

- Open a PR in `Samyproto28/kobudo-staging-fixture` adding a `supabase/migrations/*.sql` file with `GRANT ALL` or `ALTER DEFAULT PRIVILEGES` to an exposed role and a `SECURITY DEFINER` function without `SET search_path`, and view the single Kobudo Security comment and Check.
- Open a PR adding a scoped `GRANT SELECT`, a `service_role` grant and a `SECURITY DEFINER` function with `SET search_path = pg_catalog, public` to see the brief no-findings comment and `success` Check.
- Push a correction that replaces the unsafe grants and search path and then push a harmless follow-up comment line to see the same comment resolve without reopening.

## Driving it with verify-staging

Preconditions:

- Meet the shared baseline preconditions and conventions in [README.md](./README.md): `doctor.mjs --run-id "$RUN_ID"` exits `0`, `seed-fixtures.mjs --run-id "$RUN_ID"` wrote `verification/evidence/slice-1-esqueleto/extension-$RUN_ID/fixture-prs.json`, `gh` can write to `Samyproto28/kobudo-staging-fixture`, and the staging worker is polling. No database connection or SQL execution is used.

- **Run the harness.** Run `node .claude/skills/verify/scripts/verify-staging.mjs --run-id "$RUN_ID"`. It reads `fixture-prs.json` and writes `verification/evidence/slice-1-esqueleto/extension-$RUN_ID/result.json` and `summary.md`; never write these into the historical root files.
- **Assert the positive fixture.** The persistent `sql-grants-positive` fixture is PR #N on branch `fixture/extension-sql-grants-positive`, adding `extension-verify/sql/grants_positive.sql`. Require one marker comment `<!-- kobudo-security:review -->` containing `Hallazgos activos:`, `sql-excessive-privilege-grant`, `sql-security-definer-search-path`, `**Ubicación:**` with the fixture file path, `**Explicación:**` and `**Impacto:**`. Assert no raw SQL, grant statement, function name or body, code fence, secret or connection string appears. Require one `Kobudo Security` Check with `status: completed`, `conclusion: neutral`, `details_url` equal to the comment URL, and empty `output.text` and annotations. Harness assertions use the `fixture_sql_grants_positive_` prefix.
- **Assert the negative fixture.** The persistent `sql-grants-negative` fixture is PR #N on branch `fixture/extension-sql-grants-negative`, adding `extension-verify/sql/grants_negative.sql` with scoped `GRANT SELECT`, a `service_role` grant and a hardened `search_path`. Require one marker comment saying `sin hallazgos` without `Hallazgos activos:` or rule lines, and one completed `Kobudo Security` Check with `conclusion: success`, `details_url` equal to the comment URL, and no structured output. Harness assertions use the `fixture_sql_grants_negative_` prefix.
- **Assert the disposable re-check.** The harness opens `verify/slice1-<run-id>-recheck-sql-grants` with the positive grants/definer SQL file, pushes a correction with the safe SQL file, then pushes a harmless SQL comment line. Require the initial single comment to carry both rule IDs with a `neutral` Check, the correction to update the same comment ID to `sin hallazgos` with a new `success` Check while the old head Check stays `neutral`, and the follow-up to keep the resolved finding closed with a new head Check. Harness assertions use the `recheck_sql_grants_` prefix.
- **Check cleanup and legacy fixtures.** Require `cleanup.closedPrs` and `cleanup.deletedBranches` to include only disposable `verify/slice1-*` artifacts created by this run. Persistent `fixture/*` branches, fixture PRs #1–#3 and the recorded fixtures stay untouched.

## Gotchas

- These rules are static. They never connect to PostgreSQL or Supabase, never run `anon key probe`, never read the dashboard or live RLS and never execute SQL or functions.
- A scoped `GRANT SELECT`, grants to non-exposed roles such as `service_role`, and a `SECURITY DEFINER` routine with a fixed hardened path such as `SET search_path = pg_catalog, public` or `SET search_path = 'pg_catalog, public'` are negatives. Quoted embedded values containing `"$user"` or `"pg_temp"` are positives.
- Only complete statements terminated by `;` in added lines are evaluated. Comments, strings, dollar-quoted function bodies and statements truncated by a line gap do not flag.
- Follow the shared baseline rules in [README.md](./README.md): a resolved finding is terminal for that PR so use a fresh disposable PR, never write to persistent `fixture/*` branches or historical evidence files, cleanup guards protect PRs #1–#3 and fixture PRs, and comments/evidence reject raw code, SQL, secrets, credentials, connection strings and full comment bodies.
