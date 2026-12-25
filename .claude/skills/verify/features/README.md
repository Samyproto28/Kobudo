# Kobudo Security staging verification map

This directory is the maintained source for verifying the user-facing behavior of Kobudo Security Slice 1, including the deterministic Python, PHP, SQL/PostgreSQL/Supabase and client-credential extension. Read this index before driving staging, then use the matching feature file as the recipe.

## Baseline preconditions

- Launch target is the Railway staging web service at `https://web-production-aa21503b.up.railway.app` (override with `--base-url`). The service is already deployed from `main`; this verification does not start a local app.
- `gh` is authenticated to GitHub account `Samyproto28` with write access to `Samyproto28/kobudo-staging-fixture`.
- `.env.local` exists locally with the staging App credentials used by `doctor.mjs`; never print its values or pass them in chat.
- GitHub App `6352708` (`kobudo-security-staging`) is installed on `Samyproto28/kobudo-staging-fixture`, has exactly `contents: write`, `pull_requests: write`, `checks: write`, `metadata: read`, subscribes only to `pull_request`, and its webhook points to `<staging-url>/webhook`.
- The worker is running: webhook deliveries return `202`, and processing appears as the Kobudo comment and Check on the PR.
- Choose one `RUN_ID` (letters, digits, dots, dashes or underscores, 1 to 80 characters, no slashes or `..`). Run the doctor and require exit code `0` before driving:

```bash
RUN_ID="20261225-120000-a1b2"
node .claude/skills/verify/scripts/doctor.mjs --run-id "$RUN_ID"
```

- The persistent fixtures are seeded idempotently with `node .claude/skills/verify/scripts/seed-fixtures.mjs --run-id "$RUN_ID"`. They live on `fixture/*` branches in `Samyproto28/kobudo-staging-fixture` and their metadata is recorded in `verification/evidence/slice-1-esqueleto/extension-$RUN_ID/fixture-prs.json`.

## Driving conventions

- Treat commands as literal. Start from the baseline preconditions unless a recipe says otherwise.
- Identify Kobudo's single comment by the hidden marker `<!-- kobudo-security:review -->`, not by author alone; CodeRabbit also comments in the fixture repo.
- Wait for Check `status: completed` and inspect `conclusion`, `details_url`, `external_id`, title and summary. `202` webhook responses and `in_progress` Checks are not proof.
- Use disposable `verify/slice1-*` branches and PRs for repeatable runs. A resolved finding is terminal for the same PR, so never reuse fixture PR #1 to test an initial finding. Never push to persistent `fixture/*` branches.
- Close verification PRs and delete `verify/slice1-*` branches during cleanup. Hard guards reject closing PRs #1, #2, #3 or persisted fixture PRs, and reject deleting or writing any `fixture/*` branch.
- Keep evidence files in `verification/evidence/slice-1-esqueleto/extension-<run-id>/`: `result.json`, `summary.md`, `doctor.json` and `fixture-prs.json`. Historical root files in `verification/evidence/slice-1-esqueleto/` are never overwritten.
- Never print secrets from `.env.local`, headers, tokens or full App API responses. New evidence contains only metadata, IDs, SHAs, safe assertions and URLs, never raw code, SQL, diff, fixture source, secrets, credentials, connection strings or full comment bodies. The harness privacy guard checks Check titles/summaries and final serialized evidence, fails closed and redacts leaking documents without echoing matched text.

## Proof and skip reporting

- Capture the action and the resulting state: PR head SHA, comment ID and URL, safe comment flags or hash, Check ID/conclusion/details URL, and the previous head Check after a re-check.
- Assert side effects: comment count stays one, comment ID is stable across pushes, old head Checks remain, and a later push does not reopen a resolved finding.
- For extension positives, assert each expected rule ID, location, explanation and impact in the single marker comment, with no raw code, SQL, secrets or connection strings, and a `neutral` completed Check linked to the comment with no structured output.
- For extension negatives, assert a brief no-findings comment and a completed `success` Check linked to the comment.
- Report an unreachable path with the exact command, failed assertion or doctor check, and the unmet precondition.
- Do not report a skipped path as verified through a different path. Do not weaken a journey to make it pass.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing the user-visible behavior. It then uses exactly four H2 sections in this order: `Sub-features`, `How to get to it (user POV)`, `Driving it with verify-staging`, and `Gotchas`.

## Features

- [Health endpoint](./health.md) covers the staging web health response and its non-database behavior.
- [Webhook ingress](./webhook-ingress.md) covers incoming GitHub `pull_request` events, invalid signature rejection and asynchronous intake.
- [PR review comment and Check](./pr-review.md) covers the single Kobudo comment and Check for PRs with findings and clean PRs.
- [Re-check lifecycle](./recheck-lifecycle.md) covers corrective pushes, stable comment and finding identities, preserved head Checks and terminal resolution.
- [Python rules](./python-rules.md) covers `py-dynamic-code-execution` and `py-command-injection` positive and negative fixtures and re-checks.
- [PHP rules](./php-rules.md) covers `php-dynamic-code-execution` and `php-command-injection` positive and negative fixtures and re-checks.
- [SQL RLS, policies and migrations](./sql-rls.md) covers `sql-table-without-rls`, `sql-permissive-rls-policy` and `sql-migration-rls-removal`.
- [SQL grants and SECURITY DEFINER](./sql-grants.md) covers `sql-excessive-privilege-grant` and `sql-security-definer-search-path`.
- [Client credentials](./client-credentials.md) covers `client-exposed-privileged-credential` positive and negative fixtures and re-checks.
- [Extended re-check](./extension-recheck.md) covers the corrective-push and follow-up lifecycle across Python, PHP, SQL RLS, SQL grants/SECURITY DEFINER and client credentials.
