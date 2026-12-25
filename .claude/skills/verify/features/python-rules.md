# Python rules

Deterministic Python rules review added `.py` lines for dynamic code execution and non-literal command execution. Positive fixture PRs produce one finding comment with a `neutral` Check, negative fixture PRs produce a brief no-findings comment with a `success` Check, and disposable re-check PRs verify resolution on push.

## Sub-features

- `py-dynamic-code-execution` flags added calls to builtin `eval`, `exec` or `compile`, including global-qualified forms, and reports the canonical descriptor `py:eval:call`, `py:exec:call` or `py:compile:call`.
- `py-command-injection` flags added `os.system` or `os.popen` with a non-literal command and `subprocess.run`, `Popen`, `call`, `check_call` or `check_output` with a non-literal command and `shell=True`, using canonical descriptors such as `py:os.system:dynamic-command` or `py:subprocess.run:dynamic-command`. It also detects `from os import system`/`popen` and `from subprocess import run`/`Popen`/`call`/`check_call`/`check_output`, including aliases (`as`), multiple names and parenthesized multiline imports, mapping local names to the same canonical descriptors at the call line.
- The rules ignore comments, strings and docstrings, method homonyms such as `re.compile` or `model.eval`, literal commands, argument lists with `shell=False`, deleted or context lines, truncated calls, homonymous calls without a matching import, imports from other modules, local definitions/assignments that shadow an import, calls before their import and import tracking reset at line gaps.
- Comments and evidence show rule IDs, location, explanation and impact only; they never copy the Python source, arguments, secrets or raw descriptor text.

## How to get to it (user POV)

- Open a PR in `Samyproto28/kobudo-staging-fixture` that adds a `.py` file with `eval(payload)` or `os.system(command)` and view the single Kobudo Security comment and Check on the PR.
- Open a PR that adds a safe `.py` file with literal commands, `shell=False` lists and comments to see the brief no-findings comment and `success` Check.
- Push a correction that removes the unsafe calls and then push a harmless follow-up commit to see the same comment resolve without reopening.

## Driving it with verify-staging

Preconditions:

- Meet the shared baseline preconditions and conventions in [README.md](./README.md): `doctor.mjs --run-id "$RUN_ID"` exits `0`, `seed-fixtures.mjs --run-id "$RUN_ID"` wrote `verification/evidence/slice-1-esqueleto/extension-$RUN_ID/fixture-prs.json`, `gh` can write to `Samyproto28/kobudo-staging-fixture`, and the staging worker is polling.

- **Run the harness.** Run `node .claude/skills/verify/scripts/verify-staging.mjs --run-id "$RUN_ID"`. It reads `fixture-prs.json` and writes `verification/evidence/slice-1-esqueleto/extension-$RUN_ID/result.json` and `summary.md`; never write these into the historical root files.
- **Assert the positive fixture.** The persistent `python-positive` fixture is PR #N on branch `fixture/extension-python-positive`, adding `extension-verify/python/unsafe_app.py`. Require one marker comment `<!-- kobudo-security:review -->` containing `Hallazgos activos:`, `py-dynamic-code-execution`, `py-command-injection`, `**Ubicación:**` with the fixture file path, `**Explicación:**` and `**Impacto:**`. Assert no raw Python snippet, code fence, secret or credential value appears. Require one `Kobudo Security` Check with `status: completed`, `conclusion: neutral`, `details_url` equal to the comment URL, and empty `output.text` and annotations. Harness assertions use the `fixture_python_positive_` prefix.
- **Assert the negative fixture.** The persistent `python-negative` fixture is PR #N on branch `fixture/extension-python-negative`, adding `extension-verify/python/safe_app.py` with literal commands, a `shell=False` list and comments. Require one marker comment saying `sin hallazgos` without `Hallazgos activos:` or rule lines, and one completed `Kobudo Security` Check with `conclusion: success`, `details_url` equal to the comment URL, and no structured output. Harness assertions use the `fixture_python_negative_` prefix.
- **Assert the disposable re-check.** The harness opens `verify/slice1-<run-id>-recheck-python` with the positive Python file, pushes a correction with the safe Python file, then pushes a harmless comment line. Require the initial single comment to carry `py-dynamic-code-execution` and `py-command-injection` with a `neutral` Check, the correction to update the same comment ID to `sin hallazgos` with a new `success` Check while the old head Check stays `neutral`, and the follow-up to keep the resolved finding closed with a new head Check. Harness assertions use the `recheck_python_` prefix.
- **Check cleanup and legacy fixtures.** Require `cleanup.closedPrs` and `cleanup.deletedBranches` to include only disposable `verify/slice1-*` artifacts created by this run. Persistent `fixture/*` branches, fixture PRs #1–#3 and the recorded fixtures stay untouched.

## Gotchas

- `re.compile(...)`, `model.eval()` and strings containing `eval(x)` are negatives; do not assert findings for them.
- Only added lines in the diff are analyzed. Deleted or unchanged lines do not produce findings, and a call truncated by a line gap is not treated as complete.
- Follow the shared baseline rules in [README.md](./README.md): a resolved finding is terminal for that PR so use a fresh disposable PR, never write to persistent `fixture/*` branches or historical evidence files, cleanup guards protect PRs #1–#3 and fixture PRs, and comments/evidence reject raw code, SQL, secrets, credentials, connection strings and full comment bodies.
- `result.json` stores only safe metadata, IDs, SHAs, flags or hashes, assertions and URLs.
