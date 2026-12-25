# SQL RLS, policies and migrations

Static SQL rules review added `.sql` and migration lines for exposed tables without Row Level Security, permissive policies and migrations that remove RLS protection. They never connect to a database, probe an anon key or inspect a live dashboard. Positive fixture PRs produce one finding comment with a `neutral` Check, negative fixture PRs produce a brief no-findings comment with a `success` Check, and disposable re-check PRs verify resolution on push.

## Sub-features

- `sql-table-without-rls` flags a complete `CREATE TABLE` in exposed schema `public` without `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` for that table in the added SQL diff, with canonical descriptor `sql:table-public:no-rls`.
- `sql-permissive-rls-policy` flags `CREATE POLICY` or `ALTER POLICY` with trivial `USING (true)`, `WITH CHECK (true)` or equivalent for exposed roles (`anon`, `authenticated`, `PUBLIC` or no `TO`), with canonical descriptors such as `sql:policy:using-true:anon`.
- `sql-migration-rls-removal` flags `ALTER TABLE ... DISABLE ROW LEVEL SECURITY` and `DROP POLICY` in added migrations, with canonical descriptors `sql:migration:disable-rls` and `sql:migration:drop-policy`.
- The rules ignore comments, strings, dollar-quoted blocks, statements truncated by a line gap, unrelated schemas, RLS-enabled tables and policies with real predicates. Comments and evidence show rule IDs, location, explanation and impact only; they never copy raw SQL, table or policy identifiers, secrets or connection strings.

## How to get to it (user POV)

- Open a PR in `Samyproto28/kobudo-staging-fixture` adding a `supabase/migrations/*.sql` file with a public table without RLS, a permissive policy and a migration disabling RLS or dropping a policy, and view the single Kobudo Security comment and Check.
- Open a PR adding SQL that enables RLS and creates a policy with a real predicate to see the brief no-findings comment and `success` Check.
- Push a correction that replaces the unsafe migration with RLS-enabled SQL and then push a harmless follow-up comment line to see the same comment resolve without reopening.

## Driving it with verify-staging

Preconditions:

- `node .claude/skills/verify/scripts/doctor.mjs --run-id "$RUN_ID"` exits `0` and `node .claude/skills/verify/scripts/seed-fixtures.mjs --run-id "$RUN_ID"` has written `verification/evidence/slice-1-esqueleto/extension-$RUN_ID/fixture-prs.json`.
- `gh` is authenticated with write access to `Samyproto28/kobudo-staging-fixture`.
- The staging worker is running so GitHub webhooks produce the comment and Check asynchronously. No database connection or SQL execution is used.

- **Run the harness.** Run `node .claude/skills/verify/scripts/verify-staging.mjs --run-id "$RUN_ID"`. It reads `fixture-prs.json` and writes `verification/evidence/slice-1-esqueleto/extension-$RUN_ID/result.json` and `summary.md`; never write these into the historical root files.
- **Assert the positive fixture.** The persistent `sql-rls-positive` fixture is PR #N on branch `fixture/extension-sql-rls-positive`, adding `extension-verify/sql/rls_positive.sql`. Require one marker comment `<!-- kobudo-security:review -->` containing `Hallazgos activos:`, `sql-table-without-rls`, `sql-permissive-rls-policy`, `sql-migration-rls-removal`, `**Ubicación:**` with the fixture file path, `**Explicación:**` and `**Impacto:**`. Assert no raw SQL, table or policy name, code fence, secret or connection string appears. Require one `Kobudo Security` Check with `status: completed`, `conclusion: neutral`, `details_url` equal to the comment URL, and empty `output.text` and annotations. Harness assertions use the `fixture_sql_rls_positive_` prefix.
- **Assert the negative fixture.** The persistent `sql-rls-negative` fixture is PR #N on branch `fixture/extension-sql-rls-negative`, adding `extension-verify/sql/rls_negative.sql` with `ENABLE ROW LEVEL SECURITY` and a policy whose predicate is a real expression. Require one marker comment saying `sin hallazgos` without `Hallazgos activos:` or rule lines, and one completed `Kobudo Security` Check with `conclusion: success`, `details_url` equal to the comment URL, and no structured output. Harness assertions use the `fixture_sql_rls_negative_` prefix.
- **Assert the disposable re-check.** The harness opens `verify/slice1-<run-id>-recheck-sql-rls` with the positive RLS SQL file, pushes a correction with the safe SQL file, then pushes a harmless SQL comment line. Require the initial single comment to carry the three rule IDs with a `neutral` Check, the correction to update the same comment ID to `sin hallazgos` with a new `success` Check while the old head Check stays `neutral`, and the follow-up to keep the resolved finding closed with a new head Check. Harness assertions use the `recheck_sql_rls_` prefix.
- **Check cleanup and legacy fixtures.** Require `cleanup.closedPrs` and `cleanup.deletedBranches` to include only disposable `verify/slice1-*` artifacts created by this run. Persistent `fixture/*` branches, fixture PRs #1–#3 and the recorded fixtures stay untouched.

## Gotchas

- These rules are static. They never connect to PostgreSQL or Supabase, never run `anon key probe`, never read the dashboard or live RLS and never execute SQL.
- A `CREATE TABLE` with `ENABLE ROW LEVEL SECURITY` for the same table in the same added SQL diff, or a policy with a real predicate, is a negative. Tables outside the diff and RLS state of existing tables are not guessed.
- Only complete statements terminated by `;` in added lines are evaluated. Comments, strings, dollar-quoted bodies and statements truncated by a line gap do not flag.
- A resolved finding is terminal for that PR. Use a fresh disposable PR for the initial positive finding and never run the corrective push on persistent `fixture/*` PRs.
- Comment and evidence checks must reject raw SQL, identifiers from fixture content, secrets, credentials, connection strings and full comment bodies. Cleanup guards refuse to close PRs #1–#3 or persisted fixture PRs and refuse to delete any `fixture/*` branch.
