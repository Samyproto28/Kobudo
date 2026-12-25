import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";
import type { DiffInput, RuleFinding } from "../src/index.js";

const entryPoint = fileURLToPath(new URL("../src/index.ts", import.meta.url));

describe("PHP rules isomorphism", () => {
  it("bundles for the browser and runs PHP rules without Node globals", async () => {
    const result = await build({
      entryPoints: [entryPoint],
      bundle: true,
      format: "iife",
      globalName: "KobudoRules",
      platform: "browser",
      write: false,
      logLevel: "silent",
    });
    const bundle = result.outputFiles?.[0]?.text;
    expect(bundle).toBeDefined();

    const sandbox: Record<string, unknown> = {};
    vm.createContext(sandbox);
    expect(vm.runInContext("typeof process", sandbox)).toBe("undefined");
    expect(vm.runInContext("typeof require", sandbox)).toBe("undefined");
    vm.runInContext(bundle ?? "", sandbox);

    const rules = sandbox.KobudoRules as {
      analyzeDiff(input: DiffInput): readonly RuleFinding[];
    };
    expect(typeof rules.analyzeDiff).toBe("function");

    const input: DiffInput = {
      files: [
        {
          path: "app/handler.php",
          addedLines: [
            { line: 1, text: "<?php eval($payload); ?>" },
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
