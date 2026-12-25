import { describe, expect, it } from "vitest";
import type { DiffInput } from "../src/index.js";
import { loadBrowserRules } from "./browser-sandbox.js";

describe("SQL grants and security definer rules browser-like ESM isomorphism", () => {
  it("bundles and runs the new SQL rules in a bare VM context without Node globals", async () => {
    const rules = await loadBrowserRules();

    const file = "supabase/migrations/300_grants.sql";
    const positive: DiffInput = {
      files: [
        {
          path: file,
          addedLines: [
            { line: 1, text: "GRANT ALL ON TABLE public.orders TO authenticated;" },
            { line: 2, text: "GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon;" },
            {
              line: 3,
              text: "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO PUBLIC;",
            },
            {
              line: 4,
              text: "CREATE FUNCTION public.f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN PERFORM 1; END $$;",
            },
            { line: 5, text: "GRANT SELECT ON public.orders TO authenticated;" },
            {
              line: 6,
              text: "CREATE FUNCTION public.safe() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$ BEGIN PERFORM 1; END $$;",
            },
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
      ["sql-excessive-privilege-grant", file, 1, "sql:grant:all:authenticated", 1],
      ["sql-excessive-privilege-grant", file, 2, "sql:grant:global:anon", 1],
      ["sql-excessive-privilege-grant", file, 3, "sql:grant:default:public", 1],
      [
        "sql-security-definer-search-path",
        file,
        4,
        "sql:security-definer:search-path-missing",
        1,
      ],
    ]);

    const negative: DiffInput = {
      files: [
        {
          path: "supabase/migrations/301_safe.sql",
          addedLines: [
            { line: 1, text: "GRANT SELECT ON TABLE public.orders TO anon;" },
            { line: 2, text: "GRANT INSERT ON public.orders TO service_role;" },
            {
              line: 3,
              text: "CREATE FUNCTION public.safe() RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO pg_catalog, public AS $$ SELECT 1 $$;",
            },
          ],
        },
      ],
    };
    expect(rules.analyzeDiff(negative)).toEqual([]);
  });
});
