import { describe, expect, it } from "vitest";
import { analyzeDiff, type DiffInput, type RuleFinding } from "../src/index.js";

function golden(findings: readonly RuleFinding[]): readonly Record<string, unknown>[] {
  return findings.map((finding) => ({
    ruleId: finding.ruleId,
    file: finding.file,
    line: finding.line,
    severity: finding.severity,
    normalized: finding.pattern.normalized,
    occurrence: finding.pattern.occurrence,
  }));
}

const migrationLines = [
  { line: 1, text: "CREATE TABLE public.orders (id int);" },
  { line: 2, text: "CREATE TABLE public.orders (id int);" },
  { line: 3, text: "CREATE POLICY p ON public.orders TO anon USING (true);" },
  { line: 4, text: "ALTER TABLE public.orders DISABLE ROW LEVEL SECURITY;" },
  { line: 5, text: "DROP POLICY p ON public.orders;" },
  { line: 6, text: "CREATE TABLE private.orders (id int);" },
  { line: 7, text: 'CREATE TABLE "public"."orders" (id int);' },
  {
    line: 8,
    text: "CREATE TABLE public.orders (id int); CREATE TABLE public.orders (id int);",
  },
  {
    line: 9,
    text: "CREATE TABLE public.orders_dup (id int); CREATE TABLE public.orders_dup (id int);",
  },
  { line: 10, text: "CREATE POLICY p ON public.orders TO authenticated USING (true);" },
  { line: 11, text: "CREATE POLICY p ON public.orders TO anon WITH CHECK (true);" },
  { line: 12, text: "CREATE POLICY p ON public.orders TO anon USING (1=1);" },
];

const goldenInput: DiffInput = {
  files: [
    { path: "supabase/migrations/100_init.sql", addedLines: migrationLines },
    { path: "src/app.ts", addedLines: [{ line: 2, text: "eval(input);" }] },
  ],
};

const expectedGolden = [
  {
    ruleId: "js-dynamic-code-execution",
    file: "src/app.ts",
    line: 2,
    severity: "high",
    normalized: "eval:call",
    occurrence: 1,
  },
  {
    ruleId: "sql-table-without-rls",
    file: "supabase/migrations/100_init.sql",
    line: 1,
    severity: "high",
    normalized: "sql:table-public:no-rls",
    occurrence: 1,
  },
  {
    ruleId: "sql-table-without-rls",
    file: "supabase/migrations/100_init.sql",
    line: 2,
    severity: "high",
    normalized: "sql:table-public:no-rls",
    occurrence: 2,
  },
  {
    ruleId: "sql-permissive-rls-policy",
    file: "supabase/migrations/100_init.sql",
    line: 3,
    severity: "high",
    normalized: "sql:policy:using-true:anon",
    occurrence: 1,
  },
  {
    ruleId: "sql-migration-rls-removal",
    file: "supabase/migrations/100_init.sql",
    line: 4,
    severity: "high",
    normalized: "sql:migration:disable-rls",
    occurrence: 1,
  },
  {
    ruleId: "sql-migration-rls-removal",
    file: "supabase/migrations/100_init.sql",
    line: 5,
    severity: "high",
    normalized: "sql:migration:drop-policy",
    occurrence: 1,
  },
  {
    ruleId: "sql-table-without-rls",
    file: "supabase/migrations/100_init.sql",
    line: 7,
    severity: "high",
    normalized: "sql:table-public:no-rls",
    occurrence: 3,
  },
  {
    ruleId: "sql-table-without-rls",
    file: "supabase/migrations/100_init.sql",
    line: 8,
    severity: "high",
    normalized: "sql:table-public:no-rls",
    occurrence: 4,
  },
  {
    ruleId: "sql-table-without-rls",
    file: "supabase/migrations/100_init.sql",
    line: 9,
    severity: "high",
    normalized: "sql:table-public:no-rls",
    occurrence: 5,
  },
  {
    ruleId: "sql-permissive-rls-policy",
    file: "supabase/migrations/100_init.sql",
    line: 10,
    severity: "high",
    normalized: "sql:policy:using-true:authenticated",
    occurrence: 1,
  },
  {
    ruleId: "sql-permissive-rls-policy",
    file: "supabase/migrations/100_init.sql",
    line: 11,
    severity: "high",
    normalized: "sql:policy:with-check-true:anon",
    occurrence: 1,
  },
  {
    ruleId: "sql-permissive-rls-policy",
    file: "supabase/migrations/100_init.sql",
    line: 12,
    severity: "high",
    normalized: "sql:policy:using-true:anon",
    occurrence: 2,
  },
];

describe("SQL golden fixture", () => {
  it("produces the approved deterministic findings", () => {
    expect(golden(analyzeDiff(goldenInput))).toEqual(expectedGolden);
  });

  it("is invariant to file order and added-line order", () => {
    const reordered: DiffInput = {
      files: [
        {
          path: "src/app.ts",
          addedLines: [{ line: 2, text: "eval(input);" }],
        },
        {
          path: "supabase/migrations/100_init.sql",
          addedLines: [...migrationLines].reverse(),
        },
      ],
    };

    expect(golden(analyzeDiff(reordered))).toEqual(expectedGolden);
    expect(golden(analyzeDiff(goldenInput))).toEqual(expectedGolden);
  });
});
