# Verification evidence — Slice 1 esqueleto

- Result: FAIL
- Run ID: rerun-20261224-013914
- Target: https://web-production-aa21503b.up.railway.app
- Repo: Samyproto28/kobudo-staging-fixture
- Started: 2026-12-24T01:39:14.678Z
- Finished: 2026-12-24T01:41:22.164Z
- Error: Timed out waiting for initial review of PR #5. Last snapshot: {"comments":[],"checks":[{"id":159104401220,"name":"Kobudo Security","status":"completed","conclusion":"neutral","details_url":"https://github.com/Samyproto28/kobudo-staging-fixture/pull/5","external_id":"kobudo-review:v1:1507841567:5:95795473751aa651a2e51acf3b6e9c5650326516","app":"kobudo-security-staging","output":{"title":"Inconcluso","summary":"La revisión del PR no pudo completarse. Motivo: La instalación de GitHub no pudo autenticarse para revisar el PR.","text":null,"annotations_count":0}}],"completedCheck":{"id":159104401220,"name":"Kobudo Security","status":"completed","conclusion":"neutral","details_url":"https://github.com/Samyproto28/kobudo-staging-fixture/pull/5","external_id":"kobudo-review:v1:1507841567:5:95795473751aa651a2e51acf3b6e9c5650326516","app":"kobudo-security-staging","output":{"title":"Inconcluso","summary":"La revisión del PR no pudo completarse. Motivo: La instalación de GitHub no pudo autenticarse para revisar el PR.","text":null,"annotations_count":0}}}

## Assertions

- [x] health_200_expected_body
- [x] webhook_missing_signature_401
- [x] webhook_invalid_signature_401
- [x] main_branch_present
- [x] findings_pr_head_matches_seed

## Health and webhook

- Health: `{"status":200,"body":{"ok":true,"service":"kobudo-web"},"cache_control":"no-store"}`
- Missing signature: `{"status":401,"body":{"error":"invalid_signature"}}`
- Invalid signature: `{"status":401,"body":{"error":"invalid_signature"}}`

## Cleanup

- Closed PRs: #5
- Deleted branches: `verify/slice1-rerun-20261224-013914-findings`
- Errors: none

