import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";
import type { DiffInput, RuleFinding } from "../src/index.js";

const packageRoot = fileURLToPath(new URL("..", import.meta.url));
const sourceRoot = path.join(packageRoot, "src");

describe("Python rules isomorphism", () => {
  it("runs Python and JS rules in a browser-like bundle without Node globals", async () => {
    const result = await build({
      entryPoints: [path.join(sourceRoot, "index.ts")],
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
    expect(vm.runInContext("typeof Buffer", sandbox)).toBe("undefined");
    vm.runInContext(bundle ?? "", sandbox);

    const rules = sandbox.KobudoRules as {
      analyzeDiff(input: DiffInput): readonly RuleFinding[];
    };
    expect(typeof rules.analyzeDiff).toBe("function");

    const input: DiffInput = {
      files: [
        {
          path: "scripts/deploy.py",
          addedLines: [
            { line: 1, text: "import os" },
            { line: 2, text: "os.system(command)" },
            { line: 3, text: "eval(payload)" },
          ],
        },
        {
          path: "src/browser.ts",
          addedLines: [{ line: 1, text: "eval(input);" }],
        },
      ],
    };
    const findings = rules.analyzeDiff(input);

    expect(
      findings.map((finding) => [
        finding.ruleId,
        finding.file,
        finding.line,
        finding.severity,
        finding.pattern.normalized,
      ]),
    ).toEqual([
      ["py-command-injection", "scripts/deploy.py", 2, "high", "py:os.system:dynamic-command"],
      ["py-dynamic-code-execution", "scripts/deploy.py", 3, "high", "py:eval:call"],
      ["js-dynamic-code-execution", "src/browser.ts", 1, "high", "eval:call"],
    ]);
  });

  it("keeps the newly added Python source files free of Node-only specifiers and globals", async () => {
    const entries = await readdir(sourceRoot, { recursive: true });
    const pythonSourceFiles = entries
      .filter((entry) => entry.endsWith(".ts"))
      .filter((entry) => entry.includes("python"))
      .sort();
    expect(pythonSourceFiles.length).toBeGreaterThan(0);

    const specifierPattern =
      /(?:\bfrom\s+|\bimport\s*\(\s*|\brequire\s*\(\s*|\bimport\s+)["']([^"']+)["']/g;
    for (const file of pythonSourceFiles) {
      const source = await readFile(path.join(sourceRoot, file), "utf8");
      for (const match of source.matchAll(specifierPattern)) {
        const specifier = match[1] ?? "";
        expect(specifier.startsWith("./") || specifier.startsWith("../"), `${file}: ${specifier}`).toBe(
          true,
        );
        expect(specifier.endsWith(".js"), `${file}: ${specifier}`).toBe(true);
      }
    }
  });
});
