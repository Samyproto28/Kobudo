---
name: verify
description: Verify Kobudo Security staging end to end as a GitHub user, including the deterministic Python, PHP, SQL/PostgreSQL/Supabase and client-credential rules, persistent positive/negative fixtures, single PR comment, Kobudo Check and re-checks on push.
---

# Verify Kobudo Security staging

Kobudo Security is a GitHub App with a Next.js web service, a persistent worker and Postgres. The user surface is GitHub pull requests on the staging fixture repository plus the staging HTTP endpoints. Staging is deployed by Railway from `main`; this skill drives that real deployment instead of localhost. The extension of Slice 1 adds deterministic Python, PHP, SQL/PostgreSQL/Supabase and client-credential rules, so the verification covers new fixture journeys without weakening the original health, webhook, JS/TS review and re-check journeys.

## Launch

Staging is already deployed at `https://web-production-aa21503b.up.railway.app` by default. The verification run does not start or stop Railway services and does not start a local server for E2E. Treat the instance as ready only when the doctor exits `0`.

If local packaging sanity is needed, run `pnpm test`, `pnpm typecheck` and `pnpm smoke` from the repo root. Those local checks do not replace the staging E2E.

Staging prerequisites are configured manually outside this checkout: GitHub App `6352708` (`kobudo-security-staging`) installed on `Samyproto28/kobudo-staging-fixture` with exactly `contents: write`, `pull_requests: write`, `checks: write` and `metadata: read`; webhook URL pointing to `<staging-url>/webhook`; event `pull_request`; Railway web and worker variables loaded. The doctor verifies these from the live services. `gh` must also be authenticated to a user with write access to the fixture repository.

## Run ID

All new evidence and disposable artifacts use one run ID. A run ID contains 1 to 80 letters, digits, dots, dashes or underscores, starts with a letter or digit and has no slashes or `..`. The resolver rejects anything else.

```bash
RUN_ID="20261225-120000-a1b2"
```

The extension evidence folder is `verification/evidence/slice-1-esqueleto/extension-$RUN_ID/`. It contains `doctor.json`, `fixture-prs.json`, `result.json` and `summary.md`. Historical root files in `verification/evidence/slice-1-esqueleto/` (`doctor.json`, `result.json`, `summary.md`, `fixture-prs.json` and the failed-run files from `20261224...`) are never overwritten; evidence writers refuse targets outside an `extension-<run-id>/` folder.

## Doctor

Run the read-only preflight first and write its output under the run ID:

```bash
node .claude/skills/verify/scripts/doctor.mjs --run-id "$RUN_ID"
```

This writes `verification/evidence/slice-1-esqueleto/extension-$RUN_ID/doctor.json`. `--out` is also supported only for a `doctor.json` inside that extension folder (or a path outside `verification/evidence`); pointing `--out` at `verification/evidence/slice-1-esqueleto/doctor.json` is rejected. `--evidence-dir verification/evidence/slice-1-esqueleto` maps to the same run folder and never writes the historical root.

Override the target with `--base-url <https-url>` or `--repo <owner/repo>` when needed. The doctor reads `.env.local` only inside the process to sign the GitHub App JWT for read-only App API checks. It never prints secrets.

The doctor checks `/api/health`, invalid webhook signature rejection, `gh` authentication, the fixture repository and `main`, App identity, exact permissions, `pull_request` event subscription, webhook URL, App installation on the fixture repo and recent webhook delivery health. If any check is `false`, stop and report the failing check and detail. Do not drive a failing instance.

## Seed persistent fixtures

The staging gate uses persistent synthetic fixtures in `Samyproto28/kobudo-staging-fixture`. Seed and verify them idempotently after the doctor passes:

```bash
node .claude/skills/verify/scripts/seed-fixtures.mjs --run-id "$RUN_ID"
```

The helper creates or reuses `fixture/extension-*` branches and their open PRs from `main`, adds the synthetic fixture file only if its content differs, and never duplicates a branch or PR on repeated runs. It writes metadata only (PR numbers, branches, head SHAs, states, expected rule IDs) to `verification/evidence/slice-1-esqueleto/extension-$RUN_ID/fixture-prs.json`. It stores no file content, code, SQL, diff, secrets or connection strings in that manifest.

Persistent fixtures cover positive and negative cases for each vertical:

- Python: `py-dynamic-code-execution` and `py-command-injection`; negatives use literals, `shell=False` lists, comments and strings.
- PHP: `php-dynamic-code-execution` and `php-command-injection`; negatives use literals, comments and strings.
- SQL RLS, policies and migrations: `sql-table-without-rls`, `sql-permissive-rls-policy`, `sql-migration-rls-removal`; negatives enable RLS and use a real policy predicate.
- SQL grants and `SECURITY DEFINER`: `sql-excessive-privilege-grant`, `sql-security-definer-search-path`; negatives use scoped `GRANT SELECT`, `service_role` grants and a hardened `search_path`.
- Client credentials: `client-exposed-privileged-credential`; the positive fixture uses synthetic public values, and the negative uses `NEXT_PUBLIC_SUPABASE_URL`, anon keys and server-side service-role values.

The helper also reads existing fixture PRs #1, #2 and #3 (`fixture/*` branches) read-only, verifies their expected state and records them in `fixture-prs.json`. It never pushes, closes, edits or deletes those legacy fixture PRs or branches.

## Drive

Read `.claude/skills/verify/features/README.md` before choosing a recipe. For the Slice 1 extension gate, run the full E2E harness against staging with the same run ID:

```bash
node .claude/skills/verify/scripts/verify-staging.mjs --run-id "$RUN_ID"
```

`verify-staging.mjs` reads `verification/evidence/slice-1-esqueleto/extension-$RUN_ID/fixture-prs.json`, so run the seed helper first. It writes `result.json` and `summary.md` into the same extension folder. It creates disposable branches and pull requests under `verify/slice1-<run-id>-*`, lets GitHub deliver real signed webhooks, and drives these user-visible paths:

- Deterministic routes covered: Python (`py-dynamic-code-execution`, `py-command-injection`), PHP (`php-dynamic-code-execution`, `php-command-injection`), SQL RLS/policies/migrations (`sql-table-without-rls`, `sql-permissive-rls-policy`, `sql-migration-rls-removal`), SQL grants/SECURITY DEFINER (`sql-excessive-privilege-grant`, `sql-security-definer-search-path`), client credentials (`client-exposed-privileged-credential`) and the extended re-check on disposable PRs.
- The existing JS/TS journeys stay intact. An unsafe HTML sink PR receives one Kobudo comment with `js-unsafe-html-sink`, explanation, impact and location, and a `neutral` Check. A clean PR receives one brief no-findings comment and a `success` Check. A corrective push updates the same comment ID to no findings, creates a `success` Check for the new head and preserves the old head Check. A follow-up push keeps the finding resolved without duplicating the comment.
- Persistent positive fixtures: every expected rule ID appears in the single marker comment `<!-- kobudo-security:review -->` with location, explanation and impact, and without raw code, SQL, secrets, credentials or connection strings. The `Kobudo Security` Check is `completed` with conclusion `neutral`, `details_url` equals the comment URL, and `output.text` and annotations stay empty.
- Persistent negative fixtures and legacy clean fixtures: one brief comment without findings and a `completed` `success` Check linked to that comment.
- Extended re-checks on disposable `verify/slice1-<run-id>-recheck-*` PRs for Python, PHP, SQL RLS, SQL grants/SECURITY DEFINER and client credentials: the initial positive diff publishes a finding, the corrective push resolves it in the same comment ID without duplication, the new head Check succeeds and the old head Check remains, and a follow-up push keeps the resolved finding closed.

Do not push to persistent `fixture/*` branches or reuse a resolved fixture PR for an initial finding path; resolved findings are terminal per PR. Use `--run-id <id>` for every command, `--base-url` to override staging and `--timeout-ms` to change polling time. `--evidence-dir` is accepted only to map the slice root to the run folder; other evidence directories are rejected.

## Evidence

Extension evidence goes in `verification/evidence/slice-1-esqueleto/extension-<run-id>/`:

- `doctor.json` from the doctor run with the same run ID.
- `fixture-prs.json` from the seed helper with persistent and legacy fixture metadata.
- `result.json` with target metadata, assertion results, comment and Check IDs, URLs, head SHAs, safe comment metadata (ID, URL, timestamps, hashes, flags) and Check conclusions. It never stores raw code, SQL, diff, fixture source, secrets, credentials, connection strings or full comment bodies.
- `summary.md` with the human-readable verdict, assertion list and evidence tables for health, webhook, findings and clean PRs, persistent fixtures, legacy fixtures and extension re-checks.

Proof standards: exercise the real GitHub user path and capture both the action and resulting state. Assert the Kobudo comment by marker `<!-- kobudo-security:review -->`, not by author alone, because other bots also comment. Wait for the Check `status` to be `completed` and assert its `conclusion`, `details_url`, `external_id` and output. Confirm the single-comment invariant by marker count and stable comment ID. Confirm old head Checks remain intact. A `202` webhook response or a pending Check is not proof. Keep evidence files after cleanup; never write secrets, raw code, SQL or full comment bodies into evidence.

The harness runs a pure privacy guard over Check titles and summaries before storing them and over the serialized `result.json` and `summary.md` before writing them. It detects raw code, raw SQL, diff hunks or lines, secrets or tokens, connection strings and known fixture forbidden fragments, and reports only safe metadata (category names and counts), never the matched text. A leaking Check title or summary fails the harness before that value is stored; a leaking final evidence document is replaced by a redacted safe-failure document and summary instead of being written with the leak.

## Cleanup

`verify-staging.mjs` closes only the disposable PRs it created and deletes only the `verify/slice1-*` branches it created in a `finally` block, including after failed assertions. Hard guards reject closing PRs #1, #2, #3 or any persisted fixture PR, and reject deleting or writing to any `fixture/*` branch. Never close or delete the seeded fixture PRs #1, #2 or #3 or their `fixture/*` branches. If a run is interrupted, inspect open verification PRs and branches and remove only `verify/slice1-*` artifacts:

```bash
gh pr list --repo Samyproto28/kobudo-staging-fixture --state open --search "verify: slice 1"
gh api -X DELETE repos/Samyproto28/kobudo-staging-fixture/git/refs/heads/<verify-slice1-branch>
```

No local server processes are started, so there are no local processes or ports to tear down.

## Local checks

Run these offline checks before shipping a verify skill or harness change; they never read `.env.local`, call `gh`, use the network or write evidence:

```bash
for f in .claude/skills/verify/scripts/*.mjs; do node --check "$f"; done
node .claude/skills/verify/scripts/check-verify-skill.mjs
```

`check-verify-skill.mjs` validates the feature entry contract and README links, the run-ID evidence path resolver and historical-file guards, the cleanup guards, the persistent and re-check fixture manifest coverage, the privacy guard with synthetic leaky code, SQL, diff, secret, token and connection-string samples (asserting detection, redacted failure and no echoed matched text), and script syntax.

## Helpers

- `node .claude/skills/verify/scripts/doctor.mjs [--base-url URL] [--repo OWNER/REPO] [--run-id ID] [--out FILE]` runs read-only staging preflight and writes `doctor.json` under the extension evidence folder.
- `node .claude/skills/verify/scripts/seed-fixtures.mjs [--repo OWNER/REPO] [--run-id ID]` idempotently seeds/verifies persistent `fixture/*` fixtures and writes `fixture-prs.json`.
- `node .claude/skills/verify/scripts/verify-staging.mjs [--base-url URL] [--repo OWNER/REPO] [--run-id ID] [--timeout-ms MS]` runs the Slice 1 extension E2E and writes `result.json` and `summary.md` under the extension evidence folder.
- `node .claude/skills/verify/scripts/check-verify-skill.mjs` runs the offline local validation checks.
- `.claude/skills/verify/scripts/lib.mjs` holds shared argument, env, GitHub App JWT, `gh api`, repo path, PR head polling, run-ID evidence path and cleanup-guard helpers. Never print values read from `.env.local`.
- `.claude/skills/verify/scripts/fixtures.mjs` holds the pure synthetic fixture and re-check manifest used by the seed helper, the harness and the local check.
- `.claude/skills/verify/scripts/privacy-guard.mjs` holds the pure offline privacy guard used by the harness and the local check; it reports categories and counts only and never echoes matched text.
- Feature map: `.claude/skills/verify/features/README.md` with one file per user-facing feature.
