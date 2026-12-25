import { describe, expect, it } from "vitest";
import type { DiffInput } from "../src/index.js";
import { loadBrowserRules } from "./browser-sandbox.js";

describe("PHP rules isomorphism", () => {
  it("bundles for the browser and runs tagless PHP rules without Node globals", async () => {
    const rules = await loadBrowserRules();

    const input: DiffInput = {
      files: [
        {
          path: "app/handler.php",
          addedLines: [
            { line: 1, text: "eval($payload);" },
            { line: 2, text: '// shell_exec("ignored comment")' },
            { line: 3, text: 'system("ls " . $dir);' },
            { line: 4, text: 'shell_exec("ls -la");' },
            { line: 5, text: "passthru(<<<CMD" },
            { line: 6, text: "rm -rf $dir" },
            { line: 7, text: "CMD" },
            { line: 8, text: ");" },
          ],
        },
      ],
    };
    const findings = rules.analyzeDiff(input);

    expect(
      findings.map((finding) => [
        finding.ruleId,
        finding.line,
        finding.pattern.normalized,
        finding.pattern.occurrence,
      ]),
    ).toEqual([
      ["php-dynamic-code-execution", 1, "php:eval:call", 1],
      ["php-command-injection", 3, "php:system:dynamic-command", 1],
      ["php-command-injection", 5, "php:passthru:dynamic-command", 1],
    ]);
  });
});
