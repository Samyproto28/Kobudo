# Re-check lifecycle

Each push to an open PR re-checks the current diff. A corrected finding is resolved and disappears from the active findings, the same aggregate comment is updated in place, each head SHA gets its own Check, and a resolved finding is not repeated or reopened on later pushes.

## Sub-features

- `recheck-resolve` updates the same comment ID to no findings when the vulnerable line is corrected.
- `recheck-new-head-check` creates a new `Kobudo Security` Check for the new head SHA while preserving old head Checks.
- `recheck-no-duplicate-comment` keeps the marker comment count at one across pushes.
- `recheck-terminal-resolution` keeps a later benign push at no findings without reopening the resolved finding.
- `recheck-extension-verticals` covers the same lifecycle for Python, PHP, SQL RLS, SQL grants/SECURITY DEFINER and client credentials on disposable `verify/slice1-<run-id>-recheck-*` PRs; see [Extended re-check](./extension-recheck.md).

## How to get to it (user POV)

- Push a commit to the branch of an open PR that already received a finding comment.
- Correct the flagged line, push again, and open the PR conversation and Checks tab.
- Push another harmless commit and confirm the resolved finding does not return.

## Driving it with verify-staging

Preconditions:

- An open verification PR has a finding comment and a completed `neutral` Check on its initial head SHA.
- The PR branch is writable through the fixture repo; `gh` is authenticated.
- The worker is polling staging successfully.
- `RUN_ID` is set and `node .claude/skills/verify/scripts/seed-fixtures.mjs --run-id "$RUN_ID"` has written `verification/evidence/slice-1-esqueleto/extension-$RUN_ID/fixture-prs.json`.

- **Capture the initial finding.** Run the findings journey in `node .claude/skills/verify/scripts/verify-staging.mjs --run-id "$RUN_ID"` and record the initial head SHA, comment ID/URL and `neutral` Check ID. Require exactly one marker comment. Evidence is written under `verification/evidence/slice-1-esqueleto/extension-$RUN_ID/`.
- **Push the correction.** Update the same file so `el.innerHTML = message;` becomes `el.textContent = message;` on the same branch, then wait for the PR head SHA to match the new commit.
- **Assert the update.** Poll the PR comments and the new head Check until the comment says `sin hallazgos`, remains the same comment ID, count is still one, and the new head has a completed `success` Check whose `details_url` is the same comment URL and whose `external_id` ends with the new head SHA. Require the initial head's Check still exists with `neutral`.
- **Push a later benign commit.** Add a harmless comment line to the same safe file and wait for the new head. Require the comment ID and count unchanged, body still `sin hallazgos` with no active count `Hallazgos activos: <n>`, a new completed `success` Check with a new Check ID, and all prior head Checks preserved.
- **Verify cleanup and evidence.** Run `verify-staging.mjs`; require `cleanup.closedPrs` and `cleanup.deletedBranches` to include only the disposable verification PRs/branches, `cleanup.errors` empty, and every assertion `ok: true` in `extension-$RUN_ID/result.json`. Keep `result.json` and `summary.md`.

## Gotchas

- After a Contents API commit, the PR head SHA can lag briefly. Poll the PR head before polling Checks for the new SHA.
- Do not expect a single Check run per PR. Checks are per head SHA; preserve and assert all previous head Checks.
- The same comment must be updated in place. A second Kobudo comment is a failure even if its content is correct.
- A resolved finding never reopens for the same PR; a later push must remain no-findings. Do not test this by expecting the finding to disappear again from an already resolved PR; test the fresh correction sequence.
- Never delete the seeded fixture branches `fixture/*` during cleanup and never push to them; only clean `verify/slice1-*` disposable artifacts, and never close fixture PRs #1, #2 or #3.
- The extended re-check creates five disposable PRs, one per vertical, and runs the same corrective and follow-up pushes on each. Follow [Extended re-check](./extension-recheck.md) and never drive these corrections on persistent `fixture/*` PRs.
