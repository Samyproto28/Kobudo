# Verification evidence — Slice 1 esqueleto

- Result: PASS
- Run ID: 20261224021914-a254
- Target: https://web-production-aa21503b.up.railway.app
- Repo: Samyproto28/kobudo-staging-fixture
- Started: 2026-12-24T02:19:14.222Z
- Finished: 2026-12-24T02:20:15.913Z

## Assertions

- [x] health_200_expected_body
- [x] webhook_missing_signature_401
- [x] webhook_invalid_signature_401
- [x] main_branch_present
- [x] findings_pr_head_matches_seed
- [x] findings_comment_single
- [x] findings_comment_reports_one_finding
- [x] findings_comment_rule_id
- [x] findings_comment_location
- [x] findings_comment_explanation_and_impact
- [x] findings_comment_no_raw_code
- [x] findings_check_single
- [x] findings_check_neutral_completed
- [x] findings_check_details_url_is_comment
- [x] findings_check_no_structured_output
- [x] correction_same_comment_id
- [x] correction_comment_single
- [x] correction_comment_no_findings
- [x] correction_check_success
- [x] correction_check_details_url_is_same_comment
- [x] correction_check_new_head
- [x] old_head_check_preserved
- [x] followup_same_comment_id
- [x] followup_comment_single
- [x] followup_no_reopened_finding
- [x] followup_check_success_new_head
- [x] prior_head_checks_preserved
- [x] clean_pr_head_matches_seed
- [x] clean_comment_single
- [x] clean_comment_no_findings
- [x] clean_check_single
- [x] clean_check_success_completed
- [x] clean_check_details_url_is_comment
- [x] clean_check_no_structured_output

## Health and webhook

- Health: `{"status":200,"body":{"ok":true,"service":"kobudo-web"},"cache_control":"no-store"}`
- Missing signature: `{"status":401,"body":{"error":"invalid_signature"}}`
- Invalid signature: `{"status":401,"body":{"error":"invalid_signature"}}`

## Findings PR

- PR: #8 https://github.com/Samyproto28/kobudo-staging-fixture/pull/8
- Branch: `verify/slice1-20261224021914-a254-findings`
- Initial head: `96c80e02e735a35bfd26625823c7ba95ae31b606`
  - Comment: https://github.com/Samyproto28/kobudo-staging-fixture/pull/8#issuecomment-8017382699 (id 8017382699, count 1)
  - Check: id 159124395303, status completed, conclusion neutral
- Correction head: `805d5f39052c74849c021be78b32b3bc06f77613`
  - Comment: https://github.com/Samyproto28/kobudo-staging-fixture/pull/8#issuecomment-8017382699 (id 8017382699, count 1)
  - Check: id 159124509814, status completed, conclusion success
- Follow-up head: `e7b2a7a51e21026be447335e4c58de1d46b62604`
  - Comment: https://github.com/Samyproto28/kobudo-staging-fixture/pull/8#issuecomment-8017382699 (id 8017382699, count 1)
  - Check: id 159124612819, status completed, conclusion success

## Clean PR

- PR: #9 https://github.com/Samyproto28/kobudo-staging-fixture/pull/9
- Branch: `verify/slice1-20261224021914-a254-clean`
- Head: `5518a27ea97827c4cbebd0736d25f4b14d5216fc`
  - Comment: https://github.com/Samyproto28/kobudo-staging-fixture/pull/9#issuecomment-8017399681 (id 8017399681, count 1)
  - Check: id 159124724189, status completed, conclusion success

## Cleanup

- Closed PRs: #9, #8
- Deleted branches: `verify/slice1-20261224021914-a254-clean`, `verify/slice1-20261224021914-a254-findings`
- Errors: none

