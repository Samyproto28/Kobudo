# PR review comment and Check

Opening a pull request in the staging fixture repository produces a deterministic security review. Kobudo maintains exactly one aggregate comment per PR and one basic Check per head SHA, with a finding for the seeded unsafe HTML sink and a clean result for a safe change.

## Sub-features

- `review-findings` reports `js-unsafe-html-sink` with location, plain explanation and impact in one comment, and publishes a `neutral` Check with a findings summary.
- `review-clean` reports a brief no-findings comment and publishes a `success` Check.
- `review-single-comment` keeps exactly one Kobudo comment per PR, marked by `<!-- kobudo-security:review -->`.
- `review-basic-check` publishes status, title, summary and detail link without structured JSON output or agent actions.

## How to get to it (user POV)

- Open a PR from a branch containing an added `innerHTML = message` line in a `.ts` file to see a finding comment and Check.
- Open a PR with a safe `.ts` change to see the no-findings comment and successful Check.
- View the conversation comment and the Checks tab on the PR in `Samyproto28/kobudo-staging-fixture`.

## Driving it with verify-staging

Preconditions:

- `doctor.mjs --run-id "$RUN_ID"` exits `0`; the App is installed with exact permissions and staging webhook URL.
- `gh` is authenticated as a user with write access to `Samyproto28/kobudo-staging-fixture`.
- Main branch exists in the fixture repo; no fixture PR is reused for an initial finding assertion.
- The run's persistent fixtures were seeded with `node .claude/skills/verify/scripts/seed-fixtures.mjs --run-id "$RUN_ID"` so `verification/evidence/slice-1-esqueleto/extension-$RUN_ID/fixture-prs.json` exists.

- **Run the findings path.** Create a disposable `verify/slice1-<run-id>-findings` branch and PR with `src/verify-html-sink.ts` containing `el.innerHTML = message;`. Run `node .claude/skills/verify/scripts/verify-staging.mjs --run-id "$RUN_ID"`. Require one marker comment containing `Hallazgos activos: 1.`, `js-unsafe-html-sink`, the file and line, explanation and impact, and no raw code block or raw source line. Results go to `verification/evidence/slice-1-esqueleto/extension-$RUN_ID/result.json` and `summary.md`.
- **Assert the findings Check.** Read `GET repos/Samyproto28/kobudo-staging-fixture/commits/<head-sha>/check-runs` with `gh api`. Require one `Kobudo Security` Check with `status: completed`, `conclusion: neutral`, title `Revisión de PR con hallazgos`, summary with severity counts, `details_url` equal to the comment URL and no `output.text` or annotations.
- **Run the clean path.** Let the harness open a disposable `verify/slice1-<run-id>-clean` branch and PR with safe TypeScript. Require one marker comment saying the review completed without findings, and one completed `Kobudo Security` Check with `conclusion: success`, title `Revisión de PR sin hallazgos` and `details_url` equal to the comment URL.
- **Confirm the single comment.** Query `gh api repos/Samyproto28/kobudo-staging-fixture/issues/<pr>/comments --jq '[.[] | select(.body | contains("<!-- kobudo-security:review -->"))] | length'`. Expect `1` for each verification PR.
- **Inspect evidence.** Read `verification/evidence/slice-1-esqueleto/extension-$RUN_ID/result.json` and `summary.md`; require every assertion `ok: true` and cleanup errors empty. Evidence contains comment IDs, URLs, SHAs, safe flags or hashes and Check conclusions, never full comment bodies, raw code or secrets.

## Gotchas

- CodeRabbit also comments and checks in the fixture repo. Identify Kobudo by the marker and Check name, not by total comment count or the only Check.
- The comment must not copy raw code, diff, tokens or secrets; assert the absence of a code fence/raw source line.
- A Check may appear as `in_progress` before completion. Poll until `completed`; a pending Check is not proof.
- A resolved finding is terminal for that PR. Reusing fixture PR #1 after its correction cannot test the initial finding path; create a fresh disposable PR.
- `verify-staging.mjs` closes verification PRs and deletes branches in cleanup, but comment and Check URLs remain as evidence on the closed PRs.
- `output.text` must stay empty; V1 Check is basic and exposes no structured JSON for agents.
- Never write this run's evidence into the historical `verification/evidence/slice-1-esqueleto/doctor.json`, `result.json`, `summary.md` or `fixture-prs.json`; the run-id folder is always `extension-$RUN_ID`.
