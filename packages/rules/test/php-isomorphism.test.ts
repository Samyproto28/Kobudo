import { describe, expect, it } from "vitest";
import type { DiffInput } from "../src/index.js";
import { loadBrowserRules } from "./browser-sandbox.js";

describe("PHP rules isomorphism", () => {
  it("bundles for the browser and runs PHP rules without Node globals", async () => {
    const rules = await loadBrowserRules();

    const input: DiffInput = {
      files: [
        {
          path: "app/handler.php",
          addedLines: [
            { line: 1, text: "<?php" },
            { line: 2, text: "eval($payload);" },
            { line: 3, text: '// shell_exec("ignored comment")' },
            { line: 4, text: 'system("ls " . $dir);' },
            { line: 5, text: 'shell_exec("ls -la");' },
            { line: 6, text: "passthru(<<<CMD" },
            { line: 7, text: "rm -rf $dir" },
            { line: 8, text: "CMD" },
            { line: 9, text: ");" },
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
      ["php-dynamic-code-execution", 2, "php:eval:call", 1],
      ["php-command-injection", 4, "php:system:dynamic-command", 1],
      ["php-command-injection", 6, "php:passthru:dynamic-command", 1],
    ]);
  });
});
