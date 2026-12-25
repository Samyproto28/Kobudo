import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";
import type { DiffInput, RuleFinding } from "../src/index.js";

const packageRoot = fileURLToPath(new URL("..", import.meta.url));
const sourceRoot = path.join(packageRoot, "src");

describe("SQL rules browser-like ESM isomorphism", () => {
  it("bundles and runs SQL rules in a bare VM context without Node globals", async () => {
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
    expect(vm.runInContext("typeof fetch", sandbox)).toBe("undefined");
    vm.runInContext(bundle ?? "", sandbox);

    const rules = sandbox.KobudoRules as {
      analyzeDiff(input: DiffInput): readonly RuleFinding[];
    };
    expect(typeof rules.analyzeDiff).toBe("function");

    const positive: DiffInput = {
      files: [
        {
          path: "supabase/migrations/001_public.sql",
          addedLines: [
            { line: 1, text: "CREATE TABLE public.accounts (id int);" },
            { line: 2, text: "CREATE POLICY p ON public.accounts TO anon USING (true);" },
            { line: 3, text: "ALTER TABLE public.accounts DISABLE ROW LEVEL SECURITY;" },
          ],
        },
      ],
    };
    const positiveFindings = rules.analyzeDiff(positive);
    expect(
      positiveFindings.map((finding) => [
        finding.ruleId,
        finding.file,
        finding.line,
        finding.pattern.normalized,
        finding.pattern.occurrence,
      ]),
    ).toEqual([
      ["sql-table-without-rls", "supabase/migrations/001_public.sql", 1, "sql:table-public:no-rls", 1],
      [
        "sql-permissive-rls-policy",
        "supabase/migrations/001_public.sql",
        2,
        "sql:policy:using-true:anon",
        1,
      ],
      [
        "sql-migration-rls-removal",
        "supabase/migrations/001_public.sql",
        3,
        "sql:migration:disable-rls",
        1,
      ],
    ]);

    const negative: DiffInput = {
      files: [
        {
          path: "supabase/migrations/002_safe.sql",
          addedLines: [
            { line: 1, text: "CREATE TABLE public.accounts (id int);" },
            { line: 2, text: "ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;" },
            {
              line: 3,
              text: "CREATE POLICY p ON public.accounts TO anon USING (owner_id = auth.uid());",
            },
          ],
        },
      ],
    };
    expect(rules.analyzeDiff(negative)).toEqual([]);
  });
});
