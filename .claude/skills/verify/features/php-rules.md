# PHP rules

Deterministic PHP rules review added `.php` lines for dynamic code execution and non-literal command execution. Positive fixture PRs produce one finding comment with a `neutral` Check, negative fixture PRs produce a brief no-findings comment with a `success` Check, and disposable re-check PRs verify resolution on push.

## Sub-features

- `php-dynamic-code-execution` flags added `eval(...)` calls outside comments and strings, with canonical descriptor `php:eval:call`.
- `php-command-injection` flags added `shell_exec`, `system`, `exec`, `passthru`, `popen` and `proc_open` calls whose command argument is not a literal, with canonical descriptors such as `php:shell_exec:dynamic-command` or `php:system:dynamic-command`.
- The rules ignore `//`, `#` and `/* */` comments, single-quoted and double-quoted strings, heredoc and nowdoc blocks without dynamic arguments, literal commands, method calls and truncated calls.
- Comments and evidence show rule IDs, location, explanation and impact only; they never copy PHP source, arguments, secrets or raw descriptor text.

## How to get to it (user POV)

- Open a PR in `Samyproto28/kobudo-staging-fixture` that adds a `.php` file with `eval($payload)` or `shell_exec($command)` and view the single Kobudo Security comment and Check on the PR.
- Open a PR that adds a safe `.php` file with literal commands and comments to see the brief no-findings comment and `success` Check.
- Push a correction that removes the unsafe calls and then push a harmless follow-up commit to see the same comment resolve without reopening.

## Driving it with verify-staging

Preconditions:

- `node .claude/skills/verify/scripts/doctor.mjs --run-id "$RUN_ID"` exits `0` and `node .claude/skills/verify/scripts/seed-fixtures.mjs --run-id "$RUN_ID"` has written `verification/evidence/slice-1-esqueleto/extension-$RUN_ID/fixture-prs.json`.
- `gh` is authenticated with write access to `Samyproto28/kobudo-staging-fixture`.
- The staging worker is running so GitHub webhooks produce the comment and Check asynchronously.

- **Run the harness.** Run `node .claude/skills/verify/scripts/verify-staging.mjs --run-id "$RUN_ID"`. It reads `fixture-prs.json` and writes `verification/evidence/slice-1-esqueleto/extension-$RUN_ID/result.json` and `summary.md`; never write these into the historical root files.
- **Assert the positive fixture.** The persistent `php-positive` fixture is PR #N on branch `fixture/extension-php-positive`, adding `extension-verify/php/unsafe_app.php`. Require one marker comment `<!-- kobudo-security:review -->` containing `Hallazgos activos:`, `php-dynamic-code-execution`, `php-command-injection`, `**Ubicación:**` with the fixture file path, `**Explicación:**` and `**Impacto:**`. Assert no raw PHP snippet, code fence, secret or credential value appears. Require one `Kobudo Security` Check with `status: completed`, `conclusion: neutral`, `details_url` equal to the comment URL, and empty `output.text` and annotations. Harness assertions use the `fixture_php_positive_` prefix.
- **Assert the negative fixture.** The persistent `php-negative` fixture is PR #N on branch `fixture/extension-php-negative`, adding `extension-verify/php/safe_app.php` with literal commands and comments. Require one marker comment saying `sin hallazgos` without `Hallazgos activos:` or rule lines, and one completed `Kobudo Security` Check with `conclusion: success`, `details_url` equal to the comment URL, and no structured output. Harness assertions use the `fixture_php_negative_` prefix.
- **Assert the disposable re-check.** The harness opens `verify/slice1-<run-id>-recheck-php` with the positive PHP file, pushes a correction with the safe PHP file, then pushes a harmless comment line. Require the initial single comment to carry `php-dynamic-code-execution` and `php-command-injection` with a `neutral` Check, the correction to update the same comment ID to `sin hallazgos` with a new `success` Check while the old head Check stays `neutral`, and the follow-up to keep the resolved finding closed with a new head Check. Harness assertions use the `recheck_php_` prefix.
- **Check cleanup and legacy fixtures.** Require `cleanup.closedPrs` and `cleanup.deletedBranches` to include only disposable `verify/slice1-*` artifacts created by this run. Persistent `fixture/*` branches, fixture PRs #1–#3 and the recorded fixtures stay untouched.

## Gotchas

- `eval` inside comments, single/double-quoted strings, heredoc or nowdoc blocks is a negative, and arbitrary literals such as `shell_exec('ls -la')` do not flag.
- Only added lines in the diff are analyzed. Deleted or unchanged lines do not produce findings, and a call truncated by a line gap is not treated as complete.
- A resolved finding is terminal for that PR. Use a fresh disposable PR for the initial positive finding and never run the corrective push on persistent `fixture/*` PRs.
- Comment and evidence checks must reject raw code, SQL, secrets, credentials, connection strings and full comment bodies. `result.json` stores only safe metadata, IDs, SHAs, flags or hashes, assertions and URLs.
- Cleanup guards refuse to close PRs #1–#3 or persisted fixture PRs and refuse to delete any `fixture/*` branch. Never write to the historical root evidence files.
