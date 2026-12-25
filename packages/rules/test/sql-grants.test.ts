import { describe, expect, it } from "vitest";
import {
  analyzeDiff,
  RULES,
  type AddedLine,
  type DiffInput,
  type RuleFinding,
  type RuleId,
} from "../src/index.js";

function diff(files: DiffInput["files"]): DiffInput {
  return { files };
}

function sqlLines(
  lines: readonly string[],
  _path = "supabase/migrations/100_grants.sql",
): AddedLine[] {
  return lines.map((text, index) => ({ line: index + 1, text }));
}

function summarize(findings: readonly RuleFinding[]): readonly string[] {
  return findings.map(
    (finding) =>
      `${finding.ruleId}|${finding.file}|${finding.line}|${finding.severity}|${finding.pattern.normalized}|${finding.pattern.occurrence}`,
  );
}

describe("SQL grant and security definer rule registration", () => {
  it("registers both ticket 12 rules with high severity", () => {
    const ids = RULES.map((rule) => rule.id);
    expect(ids).toEqual(
      expect.arrayContaining(["sql-excessive-privilege-grant", "sql-security-definer-search-path"]),
    );
    expect(
      RULES.filter(
        (rule) =>
          rule.id === "sql-excessive-privilege-grant" ||
          rule.id === "sql-security-definer-search-path",
      ).every((rule) => rule.severity === "high"),
    ).toBe(true);

    const typedIds: readonly RuleId[] = [
      "sql-excessive-privilege-grant",
      "sql-security-definer-search-path",
    ];
    expect(typedIds).toHaveLength(2);
  });
});

describe("sql-excessive-privilege-grant", () => {
  it("flags GRANT ALL, global grants and write privileges to exposed roles", () => {
    const path = "supabase/migrations/101_grants.sql";
    const findings = analyzeDiff(
      diff([
        {
          path,
          addedLines: sqlLines(
            [
              "GRANT ALL ON TABLE public.orders TO authenticated;",
              "grant all privileges on public.orders to anon;",
              "GRANT ALL ON VIEW public.billing_view TO PUBLIC;",
              "GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon;",
              "GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA app, extensions TO authenticated;",
              "GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO public;",
              "GRANT INSERT, UPDATE ON public.orders TO authenticated;",
              'GRANT DELETE ON TABLE "public"."orders" TO PUBLIC;',
              "GRANT TRUNCATE, REFERENCES, TRIGGER ON public.orders TO anon;",
              "GRANT SELECT (id, email), UPDATE (email) ON public.profiles TO authenticated;",
              "GRANT USAGE ON SEQUENCE public.order_seq TO anon;",
              "GRANT EXECUTE ON FUNCTION public.bump_order() TO authenticated;",
              "GRANT INSERT ON public.orders TO anon, authenticated;",
            ],
            path,
          ),
        },
      ]),
    );

    expect(summarize(findings)).toEqual([
      `sql-excessive-privilege-grant|${path}|1|high|sql:grant:all:authenticated|1`,
      `sql-excessive-privilege-grant|${path}|2|high|sql:grant:all:anon|1`,
      `sql-excessive-privilege-grant|${path}|3|high|sql:grant:all:public|1`,
      `sql-excessive-privilege-grant|${path}|4|high|sql:grant:global:anon|1`,
      `sql-excessive-privilege-grant|${path}|5|high|sql:grant:global:authenticated|1`,
      `sql-excessive-privilege-grant|${path}|6|high|sql:grant:global:public|1`,
      `sql-excessive-privilege-grant|${path}|7|high|sql:grant:write:authenticated|1`,
      `sql-excessive-privilege-grant|${path}|8|high|sql:grant:write:public|1`,
      `sql-excessive-privilege-grant|${path}|9|high|sql:grant:write:anon|1`,
      `sql-excessive-privilege-grant|${path}|10|high|sql:grant:write:authenticated|2`,
      `sql-excessive-privilege-grant|${path}|11|high|sql:grant:write:anon|2`,
      `sql-excessive-privilege-grant|${path}|12|high|sql:grant:write:authenticated|3`,
      `sql-excessive-privilege-grant|${path}|13|high|sql:grant:write:anon|3`,
      `sql-excessive-privilege-grant|${path}|13|high|sql:grant:write:authenticated|4`,
    ]);
    for (const finding of findings) {
      expect(finding.title).toBe("Privilegios excesivos en una concesión");
      expect(finding.pattern.normalized).not.toMatch(/orders|billing|profiles|bump|order_seq|app/i);
    }
    expect(findings[0]?.explanation).toBe(
      "El diff concede todos los privilegios sobre un objeto a un rol expuesto.",
    );
    expect(findings[3]?.explanation).toBe(
      "El diff concede privilegios globales sobre todos los objetos de un esquema a un rol expuesto.",
    );
    expect(findings[6]?.explanation).toBe(
      "El diff concede privilegios de escritura o administración sobre un objeto a un rol expuesto.",
    );
  });

  it("flags ALTER DEFAULT PRIVILEGES with exposed roles and deterministic priority", () => {
    const path = "supabase/migrations/102_default_privileges.sql";
    const findings = analyzeDiff(
      diff([
        {
          path,
          addedLines: sqlLines(
            [
              "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO authenticated;",
              "alter default privileges for role postgres in schema public grant select on tables to anon, PUBLIC;",
              "ALTER DEFAULT PRIVILEGES FOR USER admin GRANT INSERT ON SEQUENCES TO PUBLIC;",
              "ALTER DEFAULT PRIVILEGES IN SCHEMA app GRANT EXECUTE ON FUNCTIONS TO anon WITH GRANT OPTION;",
              "ALTER DEFAULT PRIVILEGES GRANT ALL ON ROUTINES TO service_role;",
              "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TYPES TO anon;",
              "ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon;",
              "GRANT ALL ON ALL TABLES IN SCHEMA public TO anon WITH GRANT OPTION;",
              'GRANT ALL ON TABLE public.orders TO "authenticated" GRANTED BY admin;',
              "GRANT INSERT ON public.orders TO anon WITH GRANT OPTION GRANTED BY CURRENT_USER;",
            ],
            path,
          ),
        },
      ]),
    );

    expect(summarize(findings)).toEqual([
      `sql-excessive-privilege-grant|${path}|1|high|sql:grant:default:authenticated|1`,
      `sql-excessive-privilege-grant|${path}|2|high|sql:grant:default:anon|1`,
      `sql-excessive-privilege-grant|${path}|2|high|sql:grant:default:public|1`,
      `sql-excessive-privilege-grant|${path}|3|high|sql:grant:default:public|2`,
      `sql-excessive-privilege-grant|${path}|4|high|sql:grant:default:anon|2`,
      `sql-excessive-privilege-grant|${path}|8|high|sql:grant:all:anon|1`,
      `sql-excessive-privilege-grant|${path}|9|high|sql:grant:all:authenticated|1`,
      `sql-excessive-privilege-grant|${path}|10|high|sql:grant:write:anon|1`,
    ]);
    expect(findings[0]?.explanation).toBe(
      "El diff agrega privilegios predeterminados excesivos para futuros objetos a un rol expuesto.",
    );
    expect(findings[0]?.impact).toBe(
      "Los objetos que se creen más adelante podrían quedar accesibles o modificables por un rol expuesto.",
    );
  });

  it("handles multiline grants, multiple statements and quotes", () => {
    const path = "supabase/migrations/103_multiline.sql";
    const findings = analyzeDiff(
      diff([
        {
          path,
          addedLines: sqlLines(
            [
              "GRANT ALL",
              "  ON TABLE public.orders",
              "  TO authenticated;",
              'GRANT INSERT ON "public"."orders" TO anon; GRANT SELECT ON ALL TABLES IN SCHEMA public TO PUBLIC;',
            ],
            path,
          ),
        },
      ]),
    );

    expect(summarize(findings)).toEqual([
      `sql-excessive-privilege-grant|${path}|1|high|sql:grant:all:authenticated|1`,
      `sql-excessive-privilege-grant|${path}|4|high|sql:grant:global:public|1`,
      `sql-excessive-privilege-grant|${path}|4|high|sql:grant:write:anon|1`,
    ]);
  });

  it("does not flag scoped SELECT, service_role grants or non-object targets", () => {
    const path = "supabase/migrations/104_safe_grants.sql";
    const findings = analyzeDiff(
      diff([
        {
          path,
          addedLines: sqlLines(
            [
              "GRANT SELECT ON TABLE public.orders TO authenticated;",
              "GRANT SELECT ON public.orders TO anon, PUBLIC;",
              "GRANT SELECT (id) ON public.orders TO authenticated;",
              "GRANT INSERT, UPDATE ON public.orders TO service_role;",
              "GRANT ALL ON public.orders TO service_role;",
              "GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;",
              "GRANT ALL ON SCHEMA public TO anon;",
              "GRANT CONNECT ON DATABASE app TO anon;",
              "GRANT USAGE ON TYPE public.order_status TO anon;",
              "GRANT role_admin TO anon;",
              "REVOKE ALL ON public.orders FROM anon;",
              "GRANT ALL ON public.orders TO CURRENT_USER;",
            ],
            path,
          ),
        },
      ]),
    );

    expect(findings).toEqual([]);
  });

  it("ignores comments, strings, dollar bodies, malformed grants and truncated statements", () => {
    const path = "supabase/migrations/105_opaque_malformed.sql";
    const opaqueLines = sqlLines(
      [
        "-- GRANT ALL ON public.orders TO anon;",
        "/* GRANT ALL ON public.orders TO anon; */",
        "SELECT 'GRANT ALL ON public.orders TO anon;';",
        "DO $$ BEGIN GRANT ALL ON TABLE public.orders TO anon; END $$;",
        "CREATE FUNCTION f() RETURNS void AS $body$ GRANT ALL ON public.orders TO anon; $body$ LANGUAGE plpgsql;",
        "GRANT ALL ON public.orders;",
        "GRANT ALL TO anon;",
        "GRANT ON public.orders TO anon;",
        "GRANT ALL ON TO anon;",
        "GRANT SELECT, ON public.orders TO anon;",
        "GRANT BOGUS ON public.orders TO anon;",
        "GRANT ALL ON public.orders TO;",
        "GRANT ALL ON public.orders TO anon extra;",
        "GRANT ALL ON ALL IN SCHEMA public TO anon;",
        "GRANT SELECT (id ON public.orders TO anon;",
        "GRANT ALL ON public.orders TO anon, ;",
      ],
      path,
    );
    const addedLines: AddedLine[] = [
      ...opaqueLines,
      { line: 20, text: "GRANT ALL ON TABLE public.orders" },
      { line: 25, text: "TO anon;" },
      { line: 30, text: "GRANT ALL ON TABLE public.orders TO anon" },
      { line: 35, text: "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES" },
      { line: 40, text: "TO anon;" },
    ];

    expect(analyzeDiff(diff([{ path, addedLines }]))).toEqual([]);
  });
});

describe("sql-security-definer-search-path", () => {
  it("flags SECURITY DEFINER functions and procedures without a hardened search_path", () => {
    const path = "supabase/migrations/106_security_definer.sql";
    const findings = analyzeDiff(
      diff([
        {
          path,
          addedLines: sqlLines(
            [
              "CREATE FUNCTION public.bump_order() RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN PERFORM 1; END $$;",
              "create or replace procedure public.p() language sql security definer as $$ select 1 $$;",
              "CREATE FUNCTION f() RETURNS int LANGUAGE sql SECURITY DEFINER AS 'SELECT 1';",
              "CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql EXTERNAL SECURITY DEFINER AS $$ BEGIN PERFORM 1; END $$;",
              "CREATE FUNCTION f() RETURNS TABLE (id int) LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN RETURN QUERY SELECT 1; END $$;",
              'CREATE FUNCTION "public"."f"() RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN PERFORM 1; END $$;',
              "CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_temp, public AS $$ BEGIN PERFORM 1; END $$;",
              'CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = "$user", public AS $$ BEGIN PERFORM 1; END $$;',
              "CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = $user, public AS $$ BEGIN PERFORM 1; END $$;",
              "CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$ BEGIN PERFORM 1; END $$;",
              "CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$ BEGIN PERFORM 1; END $$;",
              "CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = DEFAULT AS $$ BEGIN PERFORM 1; END $$;",
              "CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp_3 AS $$ BEGIN PERFORM 1; END $$;",
              "CREATE FUNCTION f(a int DEFAULT 1, b text DEFAULT 'SECURITY DEFINER') RETURNS int LANGUAGE sql SECURITY DEFINER AS $$ SELECT 1 $$;",
              "CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = 'pg_temp, public' AS $$ BEGIN PERFORM 1; END $$;",
              "CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public SET search_path = pg_temp AS $$ BEGIN PERFORM 1; END $$;",
              "CREATE FUNCTION f() RETURNS void SET search_path = pg_temp LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN PERFORM 1; END $$;",
            ],
            path,
          ),
        },
      ]),
    );

    expect(summarize(findings)).toEqual(
      Array.from({ length: 17 }, (_, index) =>
        `sql-security-definer-search-path|${path}|${index + 1}|high|sql:security-definer:search-path-missing|${index + 1}`,
      ),
    );
    for (const finding of findings) {
      expect(finding.title).toBe("Ruta de búsqueda insegura en función o procedimiento");
      expect(finding.explanation).toBe(
        "El diff agrega una función o procedimiento con privilegios elevados que no fija una ruta de búsqueda fija y segura.",
      );
      expect(finding.impact).toBe(
        "La función podría resolver objetos mediante una ruta de búsqueda manipulable y ejecutarse con privilegios elevados.",
      );
      expect(finding.pattern.normalized).not.toMatch(/bump|order|public|f\b/);
    }
  });

  it("handles multiline SECURITY DEFINER functions with dollar-quoted bodies spanning lines", () => {
    const path = "supabase/migrations/107_multiline_definer.sql";
    const findings = analyzeDiff(
      diff([
        {
          path,
          addedLines: [
            { line: 1, text: "CREATE FUNCTION public.multiline() RETURNS void" },
            { line: 2, text: "LANGUAGE plpgsql SECURITY DEFINER AS $$" },
            { line: 3, text: "BEGIN" },
            { line: 4, text: "  PERFORM 1;" },
            { line: 5, text: "END $$;" },
          ],
        },
      ]),
    );

    expect(summarize(findings)).toEqual([
      `sql-security-definer-search-path|${path}|1|high|sql:security-definer:search-path-missing|1`,
    ]);
  });

  it("does not flag hardened search_path, SECURITY INVOKER, opaque text or malformed definitions", () => {
    const path = "supabase/migrations/108_safe_definer.sql";
    const findings = analyzeDiff(
      diff([
        {
          path,
          addedLines: sqlLines(
            [
              "CREATE FUNCTION public.safe_fn() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$ BEGIN PERFORM 1; END $$;",
              "CREATE PROCEDURE public.safe_proc() LANGUAGE sql SECURITY DEFINER SET search_path TO pg_catalog, public AS $$ SELECT 1 $$;",
              "CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$ BEGIN PERFORM 1; END $$;",
              "CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$ BEGIN PERFORM 1; END $$;",
              "CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET SEARCH_PATH = PG_CATALOG, PUBLIC AS $$ BEGIN PERFORM 1; END $$;",
              "CREATE FUNCTION f() RETURNS void SET search_path = pg_catalog, public LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN PERFORM 1; END $$;",
              "CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = 'pg_catalog, public' AS $$ BEGIN PERFORM 1; END $$;",
              "CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY INVOKER AS $$ BEGIN PERFORM 1; END $$;",
              "CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql AS $$ BEGIN PERFORM 1; END $$;",
              "CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_temp AS $$ BEGIN PERFORM 1; END $$;",
              "-- CREATE FUNCTION f() RETURNS void SECURITY DEFINER;",
              "/* CREATE FUNCTION f() RETURNS void SECURITY DEFINER AS $$ $$; */",
              "SELECT 'CREATE FUNCTION f() RETURNS void LANGUAGE sql SECURITY DEFINER;';",
              "CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql AS $$ BEGIN SECURITY DEFINER; SET search_path = pg_temp; END $$;",
              "CREATE FUNCTION f() RETURNS int LANGUAGE sql AS 'SELECT ''SECURITY DEFINER''';",
              "ALTER FUNCTION f() SECURITY DEFINER;",
              "CREATE FUNCTION () RETURNS void SECURITY DEFINER;",
              "CREATE FUNCTION f RETURNS void SECURITY DEFINER;",
            ],
            path,
          ),
        },
      ]),
    );

    expect(findings).toEqual([]);
  });

  it("parses quoted search_path values embedded in string lists", () => {
    const path = "supabase/migrations/110_quoted_search_path.sql";
    const findings = analyzeDiff(
      diff([
        {
          path,
          addedLines: sqlLines(
            [
              `CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '"$user", public' AS $$ BEGIN PERFORM 1; END $$;`,
              `CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = 'public, "$user"' AS $$ BEGIN PERFORM 1; END $$;`,
              `CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = 'pg_catalog, "pg_temp"' AS $$ BEGIN PERFORM 1; END $$;`,
              `CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '"pg_temp_3", public' AS $$ BEGIN PERFORM 1; END $$;`,
              `CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '"unclosed, public' AS $$ BEGIN PERFORM 1; END $$;`,
              `CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = 'public, "unclosed' AS $$ BEGIN PERFORM 1; END $$;`,
              `CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = 'pg_catalog, public' AS $$ BEGIN PERFORM 1; END $$;`,
              `CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$ BEGIN PERFORM 1; END $$;`,
              `CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '"public", pg_catalog' AS $$ BEGIN PERFORM 1; END $$;`,
              `CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ' pg_catalog , public ' AS $$ BEGIN PERFORM 1; END $$;`,
              `CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '"a""b", "pg_catalog"' AS $$ BEGIN PERFORM 1; END $$;`,
              `CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '"my,schema", pg_catalog' AS $$ BEGIN PERFORM 1; END $$;`,
            ],
            path,
          ),
        },
      ]),
    );

    expect(summarize(findings)).toEqual([
      `sql-security-definer-search-path|${path}|1|high|sql:security-definer:search-path-missing|1`,
      `sql-security-definer-search-path|${path}|2|high|sql:security-definer:search-path-missing|2`,
      `sql-security-definer-search-path|${path}|3|high|sql:security-definer:search-path-missing|3`,
      `sql-security-definer-search-path|${path}|4|high|sql:security-definer:search-path-missing|4`,
      `sql-security-definer-search-path|${path}|5|high|sql:security-definer:search-path-missing|5`,
      `sql-security-definer-search-path|${path}|6|high|sql:security-definer:search-path-missing|6`,
    ]);
  });

  it("drops truncated SECURITY DEFINER statements and unclosed dollar quotes across gaps", () => {
    const path = "supabase/migrations/109_truncated_definer.sql";
    const addedLines: AddedLine[] = [
      {
        line: 1,
        text: "CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN",
      },
      { line: 5, text: "END $$;" },
      {
        line: 10,
        text: "CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog",
      },
      { line: 15, text: "AS $$ BEGIN PERFORM 1; END $$;" },
      {
        line: 20,
        text: "CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN PERFORM 1; END $$",
      },
      {
        line: 25,
        text: "CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN PERFORM 1;",
      },
    ];

    expect(analyzeDiff(diff([{ path, addedLines }]))).toEqual([]);
  });
});
