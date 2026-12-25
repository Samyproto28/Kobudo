import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { build } from "esbuild";
import { expect } from "vitest";
import type { DiffInput, RuleFinding } from "../src/index.js";

const entryPoint = fileURLToPath(new URL("../src/index.ts", import.meta.url));

export interface BrowserRules {
  analyzeDiff(input: DiffInput): readonly RuleFinding[];
}

export async function loadBrowserRules(): Promise<BrowserRules> {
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
  expect(vm.runInContext("typeof Buffer", sandbox)).toBe("undefined");
  expect(vm.runInContext("typeof fetch", sandbox)).toBe("undefined");
  expect(vm.runInContext("typeof XMLHttpRequest", sandbox)).toBe("undefined");
  vm.runInContext(bundle ?? "", sandbox);

  const rules = sandbox.KobudoRules as BrowserRules | undefined;
  if (rules === undefined) throw new Error("KobudoRules bundle missing");
  expect(typeof rules.analyzeDiff).toBe("function");
  return rules;
}
