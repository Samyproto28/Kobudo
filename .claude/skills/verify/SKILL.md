---
name: verify
description: Verify Kobudo Security staging end to end as a GitHub user. Use when checking the deployed Railway staging app and GitHub App behavior on the fixture repository, including the single PR comment, the Kobudo Check, and re-checks on push.
---

# Verify Kobudo Security staging

Kobudo Security is a GitHub App with a Next.js web service, a persistent worker and Postgres. The user surface is GitHub pull requests on the staging fixture repository plus the staging HTTP endpoints. Staging is deployed by Railway from `main`; this skill drives that real deployment instead of localhost.

## Launch

Staging is already deployed at `https://web-production-aa21503b.up.railway.app` by default. The verification run does not start or stop Railway services and does not start a local server for E2E. Treat the instance as ready only when the doctor exits `0`.

If local packaging sanity is needed, run `pnpm test`, `pnpm typecheck` and `pnpm smoke` from the repo root. Those local checks do not replace the staging E2E.

Staging prerequisites are configured manually outside this checkout: GitHub App `6352708` (`kobudo-security-staging`) installed on `Samyproto28/kobudo-staging-fixture` with exactly `contents: write`, `pull_requests: write`, `checks: write` and `metadata: read`; webhook URL pointing to `<staging-url>/webhook`; event `pull_request`; Railway web and worker variables loaded. The doctor verifies these from the live services.

## Doctor

Run the read-only preflight first:

```bash
node .claude/skills/verify/scripts/doctor.mjs --out verification/evidence/slice-1-esqueleto/doctor.json
```

Override the target with `--base-url <https-url>` or `--repo <owner/repo>` when needed. The doctor reads `.env.local` only inside the process to sign the GitHub App JWT for read-only App API checks. It never prints secrets.

The doctor checks `/api/health`, invalid webhook signature rejection, `gh` authentication, the fixture repository and `main`, App identity, exact permissions, `pull_request` event subscription, webhook URL, App installation on the fixture repo and recent webhook delivery health. If any check is `false`, stop and report the failing check and detail. Do not drive a failing instance.

## Drive

Read `.claude/skills/verify/features/README.md` before choosing a recipe. For the Slice 1 gate, run the full E2E harness against staging:

```bash
node .claude/skills/verify/scripts/verify-staging.mjs --evidence-dir verification/evidence/slice-1-esqueleto
```

The harness creates disposable branches and pull requests in `Samyproto28/kobudo-staging-fixture`, lets GitHub deliver real signed webhooks, and drives these user-visible paths:

- An unsafe HTML sink PR receives one Kobudo comment with one high-severity finding and a `neutral` Check.
- A clean PR receives one brief no-findings comment and a `success` Check.
- A corrective push updates the same comment ID to no findings and creates a `success` Check for the new head while preserving the old head Check.
- A follow-up push keeps the same comment, leaves the finding resolved, and creates another head Check without duplicating the comment.

It also probes `/api/health` and invalid `/webhook` signatures. Do not use a fixture PR that already resolved the finding to test the initial finding path; resolved findings are terminal per PR. Use `--run-id <id>` to make branches traceable, `--base-url` to override staging, `--timeout-ms` to change polling time, and `--evidence-dir` to choose the slice evidence folder.

## Evidence

Evidence goes in `verification/evidence/<slice-slug>/`. The harness writes:

- `result.json` with safe API snapshots, assertion results, comment and Check IDs, URLs, head SHAs and cleanup results.
- `summary.md` with the human-readable verdict and evidence table.
- `doctor.json` from the doctor run.

Proof standards: exercise the real GitHub user path and capture both the action and resulting state. Assert the Kobudo comment by marker `<!-- kobudo-security:review -->`, not by author alone, because other bots also comment. Wait for the Check `status` to be `completed` and assert its `conclusion`, `details_url`, `external_id` and output. Confirm the single-comment invariant by marker count and stable comment ID. Confirm old head Checks remain intact. A `202` webhook response or a pending Check is not proof. Keep evidence files after cleanup; never write secrets or raw code into evidence.

## Cleanup

`verify-staging.mjs` closes its disposable PRs and deletes its branches in a `finally` block, including after failed assertions. Evidence files remain in the evidence directory. Never close or delete the seeded fixture PRs #1, #2 or #3 or their `fixture/*` branches. If a run is interrupted, inspect open verification PRs and branches and remove only `verify/slice1-*` artifacts:

```bash
gh pr list --repo Samyproto28/kobudo-staging-fixture --state open --search "verify: slice 1"
gh api -X DELETE repos/Samyproto28/kobudo-staging-fixture/git/refs/heads/<verification-branch>
```

No local server processes are started, so there are no local processes or ports to tear down.

## Helpers

- `node .claude/skills/verify/scripts/doctor.mjs [--base-url URL] [--repo OWNER/REPO] [--out FILE]` runs read-only staging preflight.
- `node .claude/skills/verify/scripts/verify-staging.mjs [--base-url URL] [--repo OWNER/REPO] [--evidence-dir DIR] [--run-id ID] [--timeout-ms MS]` runs the Slice 1 E2E and writes evidence.
- `.claude/skills/verify/scripts/lib.mjs` holds shared argument, env, GitHub App JWT, `gh api` and polling helpers. Never print values read from `.env.local`.
- Feature map: `.claude/skills/verify/features/README.md` with one file per user-facing feature.
