# Extended re-check

Each pushed correction to an open verification PR re-runs the deterministic rules over the current diff and updates the same Kobudo aggregate comment in place. The extension exercises this lifecycle on disposable `verify/slice1-*` PRs for Python, PHP, SQL RLS, SQL grants/SECURITY DEFINER and client credentials, while leaving all persistent fixture PRs and branches untouched.

## Sub-features

- `recheck-extension-initial` seeds one disposable PR per vertical with a positive synthetic fixture: Python (`py-dynamic-code-execution`, `py-command-injection`), PHP (`php-dynamic-code-execution`, `php-command-injection`), SQL RLS (`sql-table-without-rls`, `sql-permissive-rls-policy`, `sql-migration-rls-removal`), SQL grants/SECURITY DEFINER (`sql-excessive-privilege-grant`, `sql-security-definer-search-path`) and client credentials (`client-exposed-privileged-credential`). The expected rule IDs and contents come from `RECHECK_VERTICALS` in `.claude/skills/verify/scripts/fixtures.mjs`, not from `fixture-prs.json`.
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

- Meet the shared baseline preconditions in [README.md](./README.md): `doctor.mjs --run-id "$RUN_ID"` exits `0`, `seed-fixtures.mjs --run-id "$RUN_ID"` has written `verification/evidence/slice-1-esqueleto/extension-$RUN_ID/fixture-prs.json` with the persistent fixtures, `gh` can write to `Samyproto28/kobudo-staging-fixture`, and the staging worker is polling successfully. `--run-id` is set and no historical evidence file is targeted.

- **Run the extension lifecycle.** Run `node .claude/skills/verify/scripts/verify-staging.mjs --run-id "$RUN_ID"`. For each vertical it creates `verify/slice1-<run-id>-recheck-<vertical>` (keys `python`, `php`, `sql-rls`, `sql-grants`, `client-credentials`; assertion prefix `recheck_<vertical>` with underscores) from `main`, adds the positive file under `extension-verify/recheck/`, waits for the initial comment and `neutral` Check, pushes the corrected safe file, waits for the same comment ID at `sin hallazgos` and a new `success` Check, then pushes a harmless follow-up comment line and confirms the finding stays closed.
- **Assert the initial review.** Require `recheck_<vertical>_pr_head_matches_seed`, `_initial_comment_single`, `_initial_comment_rule_ids`, `_initial_comment_location`, `_initial_comment_explanation_and_impact`, `_initial_comment_no_raw_values` (no forbidden raw values or code fence), `_initial_check_single`, `_initial_check_neutral_completed`, `_initial_check_details_url_is_comment` and `_initial_check_no_structured_output`. Each vertical's expected rule IDs come from `RECHECK_VERTICALS` in `fixtures.mjs`.
- **Assert the correction and follow-up.** Require `recheck_<vertical>_correction_same_comment_id`, `_correction_comment_single`, `_correction_comment_no_findings`, `_correction_check_success`, `_correction_check_details_url_is_same_comment`, `_correction_check_new_head`, `_correction_check_no_structured_output` and `_old_head_check_preserved`, then `recheck_<vertical>_followup_same_comment_id`, `_followup_comment_single`, `_followup_comment_no_findings`, `_followup_check_success_new_head`, `_followup_check_details_url_is_same_comment`, `_followup_check_new_head` and `_prior_head_checks_preserved`. Read the verdict in `verification/evidence/slice-1-esqueleto/extension-$RUN_ID/result.json` and `summary.md`.
- **Confirm cleanup scope.** Require `cleanup.closedPrs` and `cleanup.deletedBranches` to contain only the disposable `verify/slice1-*` PRs and branches created by this run, with `cleanup.errors` empty. Hard guards reject closing PRs #1, #2, #3 or persisted fixture PRs, and reject deleting or writing any `fixture/*` branch. Persistent fixture PRs remain open and unchanged.

## Gotchas

- Follow the shared baseline rules in [README.md](./README.md): never push corrective or follow-up commits to a persistent `fixture/*` branch; a resolved finding is terminal, so each vertical gets a fresh disposable PR; only `verify/slice1-*` artifacts are cleaned up; and comments and evidence reject raw code, SQL, bodies, secrets, credentials and connection strings.
- The PR head SHA can lag after a Contents API commit. Poll the PR head before polling Checks for the new SHA, and assert Checks per head SHA instead of expecting one Check per PR.
- Evidence is written only under `verification/evidence/slice-1-esqueleto/extension-$RUN_ID/`. Historical root files (`doctor.json`, `result.json`, `summary.md`, `fixture-prs.json` and failed-run files) are never overwritten.
- The harness never uses `fixture-prs.json` rule IDs for re-checks; changing expected rules only in the manifest does not change `RECHECK_VERTICALS` coverage.
