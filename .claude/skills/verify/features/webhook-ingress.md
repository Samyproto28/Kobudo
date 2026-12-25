# Webhook ingress

GitHub delivers signed `pull_request` events to the staging `/webhook` endpoint. The request validates the signature and enqueues work without reading the diff or publishing results in the HTTP request.

## Sub-features

- `webhook-reject-missing` returns HTTP 401 `{"error":"invalid_signature"}` when `X-Hub-Signature-256` is absent.
- `webhook-reject-invalid` returns HTTP 401 `{"error":"invalid_signature"}` for a malformed or wrong signature.
- `webhook-accept-pr` accepts signed GitHub `pull_request` events and lets the worker produce the comment and Check asynchronously.

## How to get to it (user POV)

- GitHub App webhook `https://web-production-aa21503b.up.railway.app/webhook` receives `opened`, `synchronize` and `reopened` pull request actions.
- An operator can probe rejection with `POST /webhook` and an absent or bad signature.
- A user triggers a valid event by opening a PR or pushing to a PR branch in `Samyproto28/kobudo-staging-fixture`, including the persistent `fixture/*` PRs and disposable `verify/slice1-*` PRs.

## Driving it with verify-staging

Preconditions:

- Staging web is reachable and `GITHUB_WEBHOOK_SECRET` is configured on the web service.
- GitHub App webhook is Active with URL `<staging-url>/webhook`, content type `application/json`, and event `pull_request`.
- `gh` is authenticated for the fixture repository; App credentials exist in `.env.local` for read-only doctor checks.
- `RUN_ID` is set for the run.

- **Probe missing signature.** Run `curl -sS -i -X POST https://web-production-aa21503b.up.railway.app/webhook -H 'Content-Type: application/json' -d '{}'`. Expect `HTTP/2 401` and body `{"error":"invalid_signature"}`; no PR comment or Check changes.
- **Probe invalid signature.** Run `curl -sS -i -X POST https://web-production-aa21503b.up.railway.app/webhook -H 'Content-Type: application/json' -H 'X-GitHub-Event: ping' -H 'X-Hub-Signature-256: sha256=deadbeef' -d '{}'`. Expect `HTTP/2 401` and body `{"error":"invalid_signature"}`.
- **Check App configuration.** Run `node .claude/skills/verify/scripts/doctor.mjs --run-id "$RUN_ID"`. Require `webhook_points_to_staging`, `github_app_events_pull_request_only`, `github_app_permissions_exact`, `installation_on_fixture_repository` and `webhook_deliveries_reachable` to be `true`. Read the result from `verification/evidence/slice-1-esqueleto/extension-$RUN_ID/doctor.json`.
- **Trigger a real signed event.** Run `node .claude/skills/verify/scripts/verify-staging.mjs --run-id "$RUN_ID"`. It opens disposable `verify/slice1-<run-id>-*` PRs and confirms the resulting comment and Check, proving acceptance through GitHub's real delivery path; results go to `verification/evidence/slice-1-esqueleto/extension-$RUN_ID/result.json` and `summary.md`.

## Gotchas

- Never read, print or paste the webhook secret. Do not attempt to forge a valid signature; valid events come from GitHub.
- Never write the secret into a command line or evidence file.
- `202` only means the request was accepted for asynchronous processing. Wait for the comment and completed Check.
- Changing the webhook URL from a provisional host leaves historical failed `ping` deliveries in GitHub App history; judge the current hook config and recent deliveries.
- The App must subscribe only to `pull_request`; extra permissions or events are a configuration deviation.
- The harness reads `fixture-prs.json` from the run's extension evidence folder before opening disposable PRs; run the seed helper first when asserting persistent fixtures.
