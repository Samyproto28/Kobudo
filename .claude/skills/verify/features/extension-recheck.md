# Extended re-check

Each pushed correction to an open verification PR re-runs the deterministic rules over the current diff and updates the same Kobudo aggregate comment in place. The extension exercises this lifecycle on disposable `verify/slice1-*` PRs for Python, PHP, SQL RLS, SQL grants/SECURITY DEFINER and client credentials, while leaving all persistent fixture PRs and branches untouched.

## Sub-features

- `recheck-extension-initial` seeds one disposable PR per vertical with a positive synthetic fixture: Python (`py-dynamic-code-execution`, `py-command-injection`), PHP (`php-dynamic-code-execution`, `php-command-injection`), SQL RLS (`sql-table-without-rls`, `sql-permissive-rls-policy`, `sql-migration-rls-removal`), SQL grants/SECURITY DEFINER (`sql-excessive-privilege-grant`, `sql-security-definer-search-path`) and client credentials (`client-exposed-privileged-credential`).
- `recheck-extension-resolve` pushes a corrective commit that replaces the unsafe file with safe synthetic content; the same comment ID is updated to `sin hallazgos`, the finding is resolved and no second comment is created.
- `recheck-extension-new-head-check` creates a new `Kobudo Security` Check with `conclusion: success` for the corrected head SHA while the initial head Check stays `completed` with `conclusion: neutral`.
- `recheck-extension-terminal` pushes a harmless follow-up line; the same comment stays at no findings, the resolved finding does not reopen, a new head Check succeeds and all prior head Checks remain.
- Comments and evidence contain only rule IDs, location, explanation, impact, safe metadata, IDs, SHAs and URLs; never raw code, SQL, diff, fixture source, secrets, credentials or connection strings.

## How to get to it (user POV)

- Open a PR from a positive fixture branch in `Samyproto28/kobudo-staging-fixture` and receive one comment listing the active findings with a `neutral` Check.
- Push a commit to that PR that corrects the unsafe file and confirm the same comment now says no findings and the new head has a `success` Check while the old Check is preserved.
- Push another harmless commit and confirm the finding stays resolved, the comment count stays at one and the comment ID does not change.
- The extension harness performs this sequence on fresh disposable `verify/slice1-<run-id>-recheck-*` PRs instead of touching the persistent fixture PRs.

## Driving it with verify-staging

Preconditions:

- `node .claude/skills/verify/scripts/doctor.mjs --run-id "$RUN_ID"` exits `0`.
- `node .claude/skills/verify/scripts/seed-fixtures.mjs --run-id "$RUN_ID"` has written `verification/evidence/slice-1-esqueleto/extension-$RUN_ID/fixture-prs.json` with the persistent fixtures recorded. The harness requires this manifest before opening disposable PRs.
- `gh` is authenticated with write access to `Samyproto28/kobudo-staging-fixture`; the staging worker is polling successfully.
- `--run-id` is set and no historical evidence file is targeted.

- **Run the extension lifecycle.** Run `node .claude/skills/verify/scripts/verify-staging.mjs --run-id "$RUN_ID"`. For each vertical it creates `verify/slice1-<run-id>-recheck-<vertical>` (suffixes `python`, `php`, `sql-rls`, `sql-grants`, `client-credentials`) from `main`, adds the positive file under `extension-verify/recheck/`, waits for the initial comment and `neutral` Check, pushes the corrected safe file, waits for the same comment ID at `sin hallazgos` and a new `success` Check, then pushes a harmless follow-up comment line and confirms the finding stays closed.
- **Assert the rules and safety.** Require `recheck_<vertical>_initial_comment_rule_ids` and `recheck_<vertical>_initial_comment_location` plus explanation/impact, no raw values or code fence (`recheck_<vertical>_initial_comment_no_raw_values`), a single `neutral` Check linked to the comment with no output text (`recheck_<vertical>_initial_check_*`), and no structured output. Each vertical uses its expected rule IDs from `fixture-prs.json` and the manifest in `fixtures.mjs`.
- **Assert the correction and follow-up.** Require `recheck_<vertical>_correction_same_comment_id`, `_correction_comment_single`, `_correction_comment_no_findings`, `_correction_check_success`, `_correction_check_details_url_is_same_comment`, `_correction_check_new_head` and `_old_head_check_preserved`, then `recheck_<vertical>_followup_same_comment_id`, `_followup_comment_single`, `_followup_no_reopened_finding`, `_followup_check_success_new_head`, `_followup_check_new_head` and `_prior_head_checks_preserved`. Read the verdict in `verification/evidence/slice-1-esqueleto/extension-$RUN_ID/result.json` and `summary.md`.
- **Confirm cleanup scope.** Require `cleanup.closedPrs` and `cleanup.deletedBranches` to contain only the disposable `verify/slice1-*` PRs and branches created by this run, with `cleanup.errors` empty. Hard guards reject closing PRs #1, #2, #3 or persisted fixture PRs, and reject deleting or writing any `fixture/*` branch. Persistent fixture PRs remain open and unchanged.

## Gotchas

- Never push corrective or follow-up commits to a persistent `fixture/*` branch. The harness guards reject writes outside `verify/slice1-*` branches.
- A resolved finding is terminal for its PR. Each vertical gets a fresh disposable PR for the initial positive finding; do not reuse a previously corrected PR.
- The PR head SHA can lag after a Contents API commit. Poll the PR head before polling Checks for the new SHA, and assert Checks per head SHA instead of expecting one Check per PR.
- A second Kobudo comment is a failure even if its content is correct. Keep marker count at one and the comment ID stable across pushes.
- If a run is interrupted, clean up only `verify/slice1-*` artifacts for that run; never close existing fixture PRs #1–#3 or delete `fixture/*` branches.
- Evidence is written only under `verification/evidence/slice-1-esqueleto/extension-$RUN_ID/`. Historical root files (`doctor.json`, `result.json`, `summary.md`, `fixture-prs.json` and failed-run files) are never overwritten, and new evidence never contains full comment bodies, raw code, SQL, diff, secrets, credentials or connection strings.
