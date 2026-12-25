import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";
import type { DiffInput, RuleFinding } from "../src/index.js";

const packageRoot = fileURLToPath(new URL("..", import.meta.url));
const sourceRoot = path.join(packageRoot, "src");

describe("client credential browser-like ESM isomorphism", () => {
  it("bundles and runs the new and existing rules in a bare VM context without Node globals", async () => {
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
    expect(vm.runInContext("typeof XMLHttpRequest", sandbox)).toBe("undefined");
    vm.runInContext(bundle ?? "", sandbox);

    const rules = sandbox.KobudoRules as {
      analyzeDiff(input: DiffInput): readonly RuleFinding[];
    };
    expect(typeof rules.analyzeDiff).toBe("function");

    const input: DiffInput = {
      files: [
        {
          path: ".env.example",
          addedLines: [
            { line: 1, text: "NEXT_PUBLIC_SUPABASE_URL=https://demo.supabase.example.test" },
            {
              line: 2,
              text: "NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY=service_role_synthetic_iso_ticket10",
            },
            {
              line: 3,
              text: "NEXT_PUBLIC_DATABASE_URL=postgres://synthetic_user:synthetic_pass@db.example.test:5432/demo",
            },
          ],
        },
        {
          path: "app/client.php",
          addedLines: [
            { line: 1, text: "<?php" },
            { line: 2, text: "eval($payload);" },
            {
              line: 3,
              text: "$url = 'postgres://synthetic_user:synthetic_pass@db.example.test:5432/demo';",
            },
            { line: 4, text: 'system("ls " . $dir);' },
          ],
        },
        {
          path: "db/migrations/001.sql",
          addedLines: [
            { line: 1, text: "CREATE TABLE public.audit (id int);" },
            { line: 2, text: "CREATE POLICY p ON public.audit TO anon USING (true);" },
            { line: 3, text: "ALTER TABLE public.audit DISABLE ROW LEVEL SECURITY;" },
          ],
        },
        {
          path: "scripts/client.py",
          addedLines: [
            { line: 1, text: "import os" },
            { line: 2, text: 'key = os.getenv("NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY")' },
            { line: 3, text: "eval(payload)" },
            { line: 4, text: "os.system(command)" },
            {
              line: 5,
              text: 'url = "postgresql://synthetic_user:synthetic_pass@db.example.test:5432/demo"',
            },
          ],
        },
        {
          path: "src/browser.ts",
          addedLines: [
            { line: 1, text: "eval(userInput);" },
            { line: 2, text: "execSync(command);" },
            { line: 3, text: "element.innerHTML = html;" },
            { line: 4, text: "const key = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY;" },
            {
              line: 5,
              text: 'const db = "postgres://synthetic_user:synthetic_pass@db.example.test:5432/demo";',
            },
          ],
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
        finding.pattern.occurrence,
      ]),
    ).toEqual([
      [
        "client-exposed-privileged-credential",
        ".env.example",
        2,
        "high",
        "client:env:service-role",
        1,
      ],
      [
        "client-exposed-privileged-credential",
        ".env.example",
        3,
        "high",
        "client:env:connection-string",
        1,
      ],
      ["php-dynamic-code-execution", "app/client.php", 2, "high", "php:eval:call", 1],
      [
        "client-exposed-privileged-credential",
        "app/client.php",
        3,
        "high",
        "client:code:connection-string",
        1,
      ],
      [
        "php-command-injection",
        "app/client.php",
        4,
        "high",
        "php:system:dynamic-command",
        1,
      ],
      ["sql-table-without-rls", "db/migrations/001.sql", 1, "high", "sql:table-public:no-rls", 1],
      [
        "sql-permissive-rls-policy",
        "db/migrations/001.sql",
        2,
        "high",
        "sql:policy:using-true:anon",
        1,
      ],
      [
        "sql-migration-rls-removal",
        "db/migrations/001.sql",
        3,
        "high",
        "sql:migration:disable-rls",
        1,
      ],
      [
        "client-exposed-privileged-credential",
        "scripts/client.py",
        2,
        "high",
        "client:code:service-role",
        1,
      ],
      ["py-dynamic-code-execution", "scripts/client.py", 3, "high", "py:eval:call", 1],
      [
        "py-command-injection",
        "scripts/client.py",
        4,
        "high",
        "py:os.system:dynamic-command",
        1,
      ],
      [
        "client-exposed-privileged-credential",
        "scripts/client.py",
        5,
        "high",
        "client:code:connection-string",
        1,
      ],
      ["js-dynamic-code-execution", "src/browser.ts", 1, "high", "eval:call", 1],
      [
        "js-command-injection",
        "src/browser.ts",
        2,
        "high",
        "child_process.execSync:dynamic-command",
        1,
      ],
      ["js-unsafe-html-sink", "src/browser.ts", 3, "high", "innerHTML:dynamic-value", 1],
      [
        "client-exposed-privileged-credential",
        "src/browser.ts",
        4,
        "high",
        "client:code:service-role",
        1,
      ],
      [
        "client-exposed-privileged-credential",
        "src/browser.ts",
        5,
        "high",
        "client:code:connection-string",
        1,
      ],
    ]);
  });
});
