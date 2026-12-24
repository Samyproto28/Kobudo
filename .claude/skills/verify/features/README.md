# Kobudo Security staging verification map

This directory is the maintained source for verifying the user-facing behavior of Kobudo Security Slice 1. Read this index before driving staging, then use the matching feature file as the recipe.

## Baseline preconditions

- Launch target is the Railway staging web service at `https://web-production-aa21503b.up.railway.app` (override with `--base-url`). The service is already deployed from `main`; this verification does not start a local app.
- `gh` is authenticated to GitHub account `Samyproto28` with write access to `Samyproto28/kobudo-staging-fixture`.
- `.env.local` exists locally with the staging App credentials used by `doctor.mjs`; never print its values or pass them in chat.
- GitHub App `6352708` (`kobudo-security-staging`) is installed on `Samyproto28/kobudo-staging-fixture`, has exactly `contents: write`, `pull_requests: write`, `checks: write`, `metadata: read`, subscribes only to `pull_request`, and its webhook points to `<staging-url>/webhook`.
- The worker is running: webhook deliveries return `202`, and processing appears as the Kobudo comment and Check on the PR.
- Run `node .claude/skills/verify/scripts/doctor.mjs` and require exit code `0` before driving.

## Driving conventions

- Treat commands as literal. Start from the baseline preconditions unless a recipe says otherwise.
- Identify Kobudo's single comment by the hidden marker `<!-- kobudo-security:review -->`, not by author alone; CodeRabbit also comments in the fixture repo.
- Wait for Check `status: completed` and inspect `conclusion`, `details_url`, `external_id`, title and summary. `202` webhook responses and `in_progress` Checks are not proof.
- Use disposable `verify/slice1-*` branches and PRs for repeatable runs. A resolved finding is terminal for the same PR, so never reuse fixture PR #1 to test an initial finding.
- Close verification PRs and delete `verify/slice1-*` branches during cleanup. Keep evidence files in `verification/evidence/<slice-slug>/`.
- Never print secrets from `.env.local`, headers, tokens or full App API responses.

## Proof and skip reporting

- Capture the action and the resulting state: PR head SHA, comment ID and body, Check ID/conclusion/details URL, and the previous head Check after a re-check.
- Assert side effects: comment count stays one, comment ID is stable across pushes, old head Checks remain, and a later push does not reopen a resolved finding.
- Report an unreachable path with the exact command, failed assertion or doctor check, and the unmet precondition.
- Do not report a skipped path as verified through a different path. Do not weaken a journey to make it pass.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing the user-visible behavior. It then uses exactly four H2 sections in this order: `Sub-features`, `How to get to it (user POV)`, `Driving it with verify-staging`, and `Gotchas`.

## Features

- [Health endpoint](./health.md) covers the staging web health response and its non-database behavior.
- [Webhook ingress](./webhook-ingress.md) covers incoming GitHub `pull_request` events, invalid signature rejection and asynchronous intake.
- [PR review comment and Check](./pr-review.md) covers the single Kobudo comment and Check for PRs with findings and clean PRs.
- [Re-check lifecycle](./recheck-lifecycle.md) covers corrective pushes, stable comment and finding identities, preserved head Checks and terminal resolution.
