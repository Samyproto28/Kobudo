import { describe, expect, it } from "vitest";
import type { DiffInput } from "../src/index.js";
import { loadBrowserRules } from "./browser-sandbox.js";

describe("SQL rules browser-like ESM isomorphism", () => {
  it("bundles and runs SQL rules in a bare VM context without Node globals", async () => {
    const rules = await loadBrowserRules();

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
