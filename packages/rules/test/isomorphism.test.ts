import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";
import type { DiffInput, RuleFinding } from "../src/index.js";

const packageRoot = fileURLToPath(new URL("..", import.meta.url));
const sourceRoot = path.join(packageRoot, "src");

function maskCommentsAndStrings(source: string): string {
  let output = "";
  let i = 0;

  while (i < source.length) {
    const ch = source.charAt(i);
    const next = source.charAt(i + 1);

    if (ch === "/" && next === "/") {
      while (i < source.length && source.charAt(i) !== "\n") {
        output += " ";
        i++;
      }
      continue;
    }

    if (ch === "/" && next === "*") {
      output += "  ";
      i += 2;
      while (i < source.length && !(source.charAt(i) === "*" && source.charAt(i + 1) === "/")) {
        output += source.charAt(i) === "\n" ? "\n" : " ";
        i++;
      }
      if (i < source.length) {
        output += "  ";
        i += 2;
      }
      continue;
    }

    if (ch === "'" || ch === '"' || ch === "`") {
      const quote = ch;
      output += " ";
      i++;
      while (i < source.length) {
        const current = source.charAt(i);
        if (current === "\\") {
          output += "  ";
          i += 2;
          continue;
        }
        if (current === quote) {
          output += " ";
          i++;
          break;
        }
        output += current === "\n" ? "\n" : " ";
        i++;
      }
      continue;
    }

    output += ch;
    i++;
  }

  return output;
}

async function listSourceFiles(): Promise<readonly string[]> {
  const entries = await readdir(sourceRoot, { recursive: true });
  return entries.filter((entry) => entry.endsWith(".ts")).sort();
}

describe("isomorphism", () => {
  it("uses no Node builtins, network, filesystem, env, clock or randomness in source", async () => {
    const files = await listSourceFiles();
    expect(files.length).toBeGreaterThan(0);

    const specifierPattern =
      /(?:\bfrom\s+|\bimport\s*\(\s*|\brequire\s*\(\s*|\bimport\s+)["']([^"']+)["']/g;
    const forbiddenIdentifier =
      /\b(process|Buffer|global|require|__dirname|__filename|module|exports|fetch|XMLHttpRequest|WebSocket|EventSource|crypto|performance|setTimeout|setInterval|setImmediate|queueMicrotask|Date|Deno|Bun|localStorage|sessionStorage|document|window|navigator|importScripts)\b/;

    for (const file of files) {
      const source = await readFile(path.join(sourceRoot, file), "utf8");

      for (const match of source.matchAll(specifierPattern)) {
        const specifier = match[1] ?? "";
        expect(specifier.startsWith("./") || specifier.startsWith("../"), `${file}: ${specifier}`).toBe(true);
        expect(specifier.endsWith(".js"), `${file}: ${specifier}`).toBe(true);
      }

      const code = maskCommentsAndStrings(source);
      expect(code, file).not.toMatch(forbiddenIdentifier);
      expect(code, file).not.toMatch(/\bMath\s*\.\s*random\b/);
    }
  });

  it("bundles for the browser and runs without Node globals", async () => {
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
    vm.runInContext(bundle ?? "", sandbox);

    const rules = sandbox.KobudoRules as {
      analyzeDiff(input: DiffInput): readonly RuleFinding[];
    };
    expect(typeof rules.analyzeDiff).toBe("function");

    const input: DiffInput = {
      files: [
        {
          path: "src/browser.ts",
          addedLines: [
            { line: 1, text: "eval(userInput);" },
            { line: 2, text: "el.innerHTML = html;" },
          ],
        },
      ],
    };
    const findings = rules.analyzeDiff(input);

    expect(
      findings.map((finding) => [finding.ruleId, finding.line, finding.pattern.normalized]),
    ).toEqual([
      ["js-dynamic-code-execution", 1, "eval:call"],
      ["js-unsafe-html-sink", 2, "innerHTML:dynamic-value"],
    ]);
  });
});
