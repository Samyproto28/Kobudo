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

const grantsFile = "supabase/migrations/200_grants.sql";
const moreFile = "supabase/migrations/201_more.sql";

const grantsLines = [
  { line: 1, text: "GRANT ALL ON TABLE public.orders TO authenticated;" },
  { line: 2, text: "GRANT ALL ON TABLE public.orders TO authenticated;" },
  { line: 3, text: "GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon;" },
  { line: 4, text: "GRANT INSERT ON public.orders TO PUBLIC;" },
  {
    line: 5,
    text: "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO authenticated;",
  },
  {
    line: 6,
    text: "CREATE FUNCTION public.unsafe() RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN PERFORM 1; END $$;",
  },
  {
    line: 7,
    text: "CREATE FUNCTION public.safe() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$ BEGIN PERFORM 1; END $$;",
  },
  {
    line: 8,
    text: "CREATE PROCEDURE public.unsafe_proc() LANGUAGE sql SECURITY DEFINER AS $$ SELECT 1 $$;",
  },
  { line: 9, text: "GRANT SELECT ON public.orders TO anon;" },
];

const moreLines = [
  { line: 1, text: "GRANT DELETE ON public.orders TO anon;" },
  { line: 2, text: "GRANT INSERT, SELECT ON public.orders TO public;" },
  {
    line: 3,
    text: "CREATE FUNCTION public.another() RETURNS int LANGUAGE sql SECURITY DEFINER AS $$ SELECT 1 $$;",
  },
];

const goldenInput: DiffInput = {
  files: [
    { path: grantsFile, addedLines: grantsLines },
    { path: moreFile, addedLines: moreLines },
  ],
};

const expectedGolden = [
  {
    ruleId: "sql-excessive-privilege-grant",
    file: grantsFile,
    line: 1,
    severity: "high",
    normalized: "sql:grant:all:authenticated",
    occurrence: 1,
  },
  {
    ruleId: "sql-excessive-privilege-grant",
    file: grantsFile,
    line: 2,
    severity: "high",
    normalized: "sql:grant:all:authenticated",
    occurrence: 2,
  },
  {
    ruleId: "sql-excessive-privilege-grant",
    file: grantsFile,
    line: 3,
    severity: "high",
    normalized: "sql:grant:global:anon",
    occurrence: 1,
  },
  {
    ruleId: "sql-excessive-privilege-grant",
    file: grantsFile,
    line: 4,
    severity: "high",
    normalized: "sql:grant:write:public",
    occurrence: 1,
  },
  {
    ruleId: "sql-excessive-privilege-grant",
    file: grantsFile,
    line: 5,
    severity: "high",
    normalized: "sql:grant:default:authenticated",
    occurrence: 1,
  },
  {
    ruleId: "sql-security-definer-search-path",
    file: grantsFile,
    line: 6,
    severity: "high",
    normalized: "sql:security-definer:search-path-missing",
    occurrence: 1,
  },
  {
    ruleId: "sql-security-definer-search-path",
    file: grantsFile,
    line: 8,
    severity: "high",
    normalized: "sql:security-definer:search-path-missing",
    occurrence: 2,
  },
  {
    ruleId: "sql-excessive-privilege-grant",
    file: moreFile,
    line: 1,
    severity: "high",
    normalized: "sql:grant:write:anon",
    occurrence: 1,
  },
  {
    ruleId: "sql-excessive-privilege-grant",
    file: moreFile,
    line: 2,
    severity: "high",
    normalized: "sql:grant:write:public",
    occurrence: 1,
  },
  {
    ruleId: "sql-security-definer-search-path",
    file: moreFile,
    line: 3,
    severity: "high",
    normalized: "sql:security-definer:search-path-missing",
    occurrence: 1,
  },
];

describe("SQL grants and security definer golden fixture", () => {
  it("produces the approved deterministic findings", () => {
    const findings = analyzeDiff(goldenInput);
    expect(golden(findings)).toEqual(expectedGolden);
    for (const finding of findings) {
      expect(finding.severity).toBe("high");
      expect(finding.pattern.ruleId).toBe(finding.ruleId);
      expect(finding.pattern.normalized).not.toMatch(
        /orders|unsafe|another|unsafe_proc|bump|pg_catalog/i,
      );
    }
  });

  it("is invariant to file order and added-line order", () => {
    const reordered: DiffInput = {
      files: [
        { path: moreFile, addedLines: [...moreLines].reverse() },
        { path: grantsFile, addedLines: [...grantsLines].reverse() },
      ],
    };

    expect(golden(analyzeDiff(reordered))).toEqual(expectedGolden);
    expect(golden(analyzeDiff(goldenInput))).toEqual(expectedGolden);
  });
});
