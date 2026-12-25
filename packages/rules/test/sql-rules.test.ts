import { describe, expect, it } from "vitest";
import { analyzeDiff, RULES, type DiffInput, type RuleFinding } from "../src/index.js";

function diff(files: DiffInput["files"]): DiffInput {
  return { files };
}

function summarize(findings: readonly RuleFinding[]): readonly string[] {
  return findings.map(
    (finding) =>
      `${finding.ruleId}|${finding.file}|${finding.line}|${finding.severity}|${finding.pattern.normalized}|${finding.pattern.occurrence}`,
  );
}

describe("SQL rule dispatch", () => {
  it("registers the SQL rules with high severity", () => {
    const ids = RULES.map((rule) => rule.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        "sql-table-without-rls",
        "sql-permissive-rls-policy",
        "sql-migration-rls-removal",
      ]),
    );
    expect(
      RULES.filter((rule) => rule.id.startsWith("sql-")).every((rule) => rule.severity === "high"),
    ).toBe(true);
  });

  it("does not run JavaScript rules on SQL files", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "supabase/migrations/001_settings.sql",
          addedLines: [
            { line: 1, text: "eval(userInput);" },
            { line: 2, text: "exec(cmd); el.innerHTML = html;" },
          ],
        },
      ]),
    );

    expect(findings).toEqual([]);
  });

  it("does not run SQL rules on TypeScript, PHP, Python or unsupported files", () => {
    const sqlPayload = [
      { line: 1, text: "CREATE TABLE public.accounts (id int);" },
      { line: 2, text: "CREATE POLICY p ON accounts TO anon USING (true);" },
      { line: 3, text: "ALTER TABLE public.accounts DISABLE ROW LEVEL SECURITY;" },
    ];
    const findings = analyzeDiff(
      diff([
        { path: "src/app.ts", addedLines: sqlPayload },
        { path: "app.php", addedLines: sqlPayload },
        { path: "app.py", addedLines: sqlPayload },
        { path: "notes.txt", addedLines: sqlPayload },
      ]),
    );

    expect(findings).toEqual([]);
  });

  it("filters SQL paths at the RULES boundary when rules are evaluated directly", () => {
    const payload = [
      { line: 1, text: "CREATE TABLE public.accounts (id int);" },
      { line: 2, text: "CREATE POLICY p ON accounts TO anon USING (true);" },
      { line: 3, text: "ALTER TABLE public.accounts DISABLE ROW LEVEL SECURITY;" },
    ];
    const nonSql = {
      files: [
        { path: "src/app.ts", addedLines: payload },
        { path: "app.py", addedLines: payload },
        { path: "app.php", addedLines: payload },
        { path: "notes.txt", addedLines: payload },
      ],
    };
    const sqlRules = RULES.filter((rule) => rule.id.startsWith("sql-"));
    expect(sqlRules).toHaveLength(5);
    for (const rule of sqlRules) {
      expect(rule.evaluate(nonSql)).toEqual([]);
    }

    const sqlRule = sqlRules.find((rule) => rule.id === "sql-table-without-rls");
    if (sqlRule === undefined) throw new Error("missing sql-table-without-rls rule");
    const sqlFiles = {
      files: [
        {
          path: "supabase/migrations/003_direct.sql",
          addedLines: [{ line: 4, text: "CREATE TABLE public.accounts (id int);" }],
        },
      ],
    };
    expect(sqlRule.evaluate(sqlFiles)).toHaveLength(1);
  });

  it("keeps JavaScript and SQL rules side by side in one diff", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "src/app.ts",
          addedLines: [{ line: 3, text: "eval(userInput);" }],
        },
        {
          path: "supabase/migrations/002_orders.sql",
          addedLines: [{ line: 7, text: "CREATE TABLE public.orders (id int);" }],
        },
      ]),
    );

    expect(summarize(findings)).toEqual([
      "js-dynamic-code-execution|src/app.ts|3|high|eval:call|1",
      "sql-table-without-rls|supabase/migrations/002_orders.sql|7|high|sql:table-public:no-rls|1",
    ]);
  });
});

describe("sql-table-without-rls", () => {
  it("flags tables created in the public schema with keywords in any case and quoted identifiers", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "supabase/migrations/001_accounts.sql",
          addedLines: [
            { line: 1, text: "CREATE TABLE public.accounts (" },
            { line: 2, text: "  id uuid primary key" },
            { line: 3, text: ");" },
            { line: 4, text: "create table profiles (id uuid);" },
            {
              line: 5,
              text: 'CREATE TABLE IF NOT EXISTS "public"."audit_log" ("id" int);',
            },
            { line: 6, text: 'CREATE TABLE "public"."odd""table" (id int);' },
            { line: 7, text: "CREATE TABLE PUBLIC.UpperCase (id int);" },
          ],
        },
      ]),
    );

    expect(summarize(findings)).toEqual([
      "sql-table-without-rls|supabase/migrations/001_accounts.sql|1|high|sql:table-public:no-rls|1",
      "sql-table-without-rls|supabase/migrations/001_accounts.sql|4|high|sql:table-public:no-rls|2",
      "sql-table-without-rls|supabase/migrations/001_accounts.sql|5|high|sql:table-public:no-rls|3",
      "sql-table-without-rls|supabase/migrations/001_accounts.sql|6|high|sql:table-public:no-rls|4",
      "sql-table-without-rls|supabase/migrations/001_accounts.sql|7|high|sql:table-public:no-rls|5",
    ]);
    expect(findings.every((finding) => finding.severity === "high")).toBe(true);
    for (const finding of findings) {
      expect(finding.title).toBe("Tabla expuesta sin RLS");
      expect(finding.explanation).toBe(
        "El diff agrega una tabla en el esquema público sin habilitar Row Level Security en el SQL agregado.",
      );
      expect(finding.impact).toBe(
        "Sin Row Level Security, los roles expuestos podrían leer o modificar las filas de la tabla si tienen permisos sobre ella.",
      );
      expect(finding.pattern.normalized).not.toMatch(/accounts|profiles|audit|odd|upper/i);
    }
  });

  it("flags CREATE UNLOGGED TABLE in the public schema unless RLS is enabled", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "supabase/migrations/001_unlogged.sql",
          addedLines: [
            { line: 1, text: "CREATE UNLOGGED TABLE public.events (" },
            { line: 2, text: "  id int" },
            { line: 3, text: ");" },
            { line: 4, text: "create unlogged table if not exists audit (id int);" },
            { line: 5, text: 'CREATE UNLOGGED TABLE "public"."logs" (id int);' },
            { line: 6, text: "CREATE UNLOGGED TABLE private.hidden (id int);" },
            { line: 7, text: "CREATE UNLOGGED TABLE public.secured (id int);" },
            { line: 8, text: "ALTER TABLE public.secured ENABLE ROW LEVEL SECURITY;" },
          ],
        },
      ]),
    );

    expect(summarize(findings)).toEqual([
      "sql-table-without-rls|supabase/migrations/001_unlogged.sql|1|high|sql:table-public:no-rls|1",
      "sql-table-without-rls|supabase/migrations/001_unlogged.sql|4|high|sql:table-public:no-rls|2",
      "sql-table-without-rls|supabase/migrations/001_unlogged.sql|5|high|sql:table-public:no-rls|3",
    ]);
  });

  it("does not flag tables created in non-public schemas", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "supabase/migrations/002_private.sql",
          addedLines: [
            { line: 1, text: "CREATE TABLE private.accounts (id int);" },
            { line: 2, text: "CREATE TABLE auth.users (id int);" },
            { line: 3, text: 'CREATE TABLE "private"."secret" (id int);' },
            { line: 4, text: "CREATE TABLE extensions.audit (id int);" },
          ],
        },
      ]),
    );

    expect(findings).toEqual([]);
  });

  it("suppresses the finding when RLS is enabled in the same file for the same table", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "supabase/migrations/003_enabled.sql",
          addedLines: [
            { line: 1, text: "CREATE TABLE public.accounts (id int);" },
            { line: 2, text: "ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;" },
            { line: 3, text: "CREATE TABLE profiles (id int);" },
            { line: 4, text: "alter table profiles enable row level security;" },
            { line: 5, text: "CREATE TABLE audit_log (id int);" },
            { line: 6, text: "ALTER TABLE ONLY public.audit_log ENABLE ROW LEVEL SECURITY;" },
          ],
        },
      ]),
    );

    expect(findings).toEqual([]);
  });

  it("suppresses findings with qualified and unqualified enable statements in either form", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "supabase/migrations/004_cross_form.sql",
          addedLines: [
            { line: 1, text: "CREATE TABLE a (id int);" },
            { line: 2, text: "CREATE TABLE public.b (id int);" },
            { line: 3, text: "CREATE TABLE public.c (id int);" },
            { line: 4, text: "ALTER TABLE public.a ENABLE ROW LEVEL SECURITY;" },
            { line: 5, text: "ALTER TABLE b ENABLE ROW LEVEL SECURITY;" },
            { line: 6, text: "ALTER TABLE public.other ENABLE ROW LEVEL SECURITY;" },
          ],
        },
      ]),
    );

    expect(summarize(findings)).toEqual([
      "sql-table-without-rls|supabase/migrations/004_cross_form.sql|3|high|sql:table-public:no-rls|1",
    ]);
  });

  it("suppresses findings when the enable statement lives in another added SQL file", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "supabase/migrations/005_tables.sql",
          addedLines: [
            { line: 1, text: "CREATE TABLE public.shared (id int);" },
            { line: 2, text: "CREATE TABLE public.unprotected (id int);" },
          ],
        },
        {
          path: "supabase/migrations/006_rls.sql",
          addedLines: [
            { line: 1, text: "ALTER TABLE public.shared ENABLE ROW LEVEL SECURITY;" },
          ],
        },
      ]),
    );

    expect(summarize(findings)).toEqual([
      "sql-table-without-rls|supabase/migrations/005_tables.sql|2|high|sql:table-public:no-rls|1",
    ]);
  });

  it("ignores CREATE TABLE in comments, strings and dollar-quoted blocks", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "supabase/migrations/007_opaque.sql",
          addedLines: [
            { line: 1, text: "-- CREATE TABLE public.commented (id int);" },
            { line: 2, text: "/* CREATE TABLE public.blocked (id int); */" },
            { line: 3, text: "/* outer /* CREATE TABLE public.nested (id int); */ still */" },
            { line: 4, text: "SELECT 'CREATE TABLE public.in_string (id int);';" },
            { line: 5, text: "SELECT 'it''s CREATE TABLE public.escaped (id int);';" },
            {
              line: 6,
              text: "DO $$ BEGIN CREATE TABLE public.in_dollar (id int); END $$;",
            },
            {
              line: 7,
              text: "CREATE FUNCTION f() RETURNS void AS $body$ CREATE TABLE public.tagged (id int); $body$ LANGUAGE plpgsql;",
            },
          ],
        },
      ]),
    );

    expect(findings).toEqual([]);
  });

  it("drops incomplete statements and resets lexical state at line gaps", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "supabase/migrations/008_gaps.sql",
          addedLines: [
            { line: 1, text: "CREATE TABLE public.no_semicolon (id int)" },
            { line: 5, text: "id int);" },
            { line: 10, text: "CREATE TABLE public.complete_after_gap (id int);" },
            { line: 11, text: "/* comment opens" },
            { line: 20, text: "CREATE TABLE public.after_comment_gap (id int);" },
            { line: 21, text: "CREATE TABLE public.before_only (id int)" },
            { line: 25, text: ";" },
          ],
        },
      ]),
    );

    expect(summarize(findings)).toEqual([
      "sql-table-without-rls|supabase/migrations/008_gaps.sql|10|high|sql:table-public:no-rls|1",
      "sql-table-without-rls|supabase/migrations/008_gaps.sql|20|high|sql:table-public:no-rls|2",
    ]);
  });
});

describe("sql-permissive-rls-policy", () => {
  it("flags CREATE POLICY and ALTER POLICY with trivial predicates for exposed roles", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "supabase/migrations/010_policies.sql",
          addedLines: [
            {
              line: 1,
              text: "CREATE POLICY p ON public.items FOR SELECT TO anon USING (true);",
            },
            { line: 2, text: "ALTER POLICY p ON public.items USING (TRUE);" },
            {
              line: 3,
              text: 'create policy "read all" on "public"."items" to "authenticated" using ((true));',
            },
            {
              line: 4,
              text: "CREATE POLICY p ON items TO PUBLIC WITH CHECK (true);",
            },
            {
              line: 5,
              text: "CREATE POLICY p ON items TO anon USING (true::boolean);",
            },
            {
              line: 6,
              text: "CREATE POLICY p ON items TO anon USING (CAST((true) AS boolean));",
            },
            {
              line: 7,
              text: "CREATE POLICY p ON items TO authenticated USING (1 = 1);",
            },
            {
              line: 8,
              text: "CREATE POLICY p ON items AS PERMISSIVE FOR ALL TO anon, service_role USING (true);",
            },
            {
              line: 9,
              text: "CREATE POLICY p ON items TO anon USING (true OR owner_id = auth.uid());",
            },
            {
              line: 10,
              text: "CREATE POLICY p ON items TO anon USING (NOT FALSE);",
            },
            {
              line: 11,
              text: "CREATE POLICY p ON items TO anon USING (1 = 1 AND true);",
            },
          ],
        },
      ]),
    );

    expect(summarize(findings)).toEqual([
      "sql-permissive-rls-policy|supabase/migrations/010_policies.sql|1|high|sql:policy:using-true:anon|1",
      "sql-permissive-rls-policy|supabase/migrations/010_policies.sql|2|high|sql:policy:using-true:public|1",
      "sql-permissive-rls-policy|supabase/migrations/010_policies.sql|3|high|sql:policy:using-true:authenticated|1",
      "sql-permissive-rls-policy|supabase/migrations/010_policies.sql|4|high|sql:policy:with-check-true:public|1",
      "sql-permissive-rls-policy|supabase/migrations/010_policies.sql|5|high|sql:policy:using-true:anon|2",
      "sql-permissive-rls-policy|supabase/migrations/010_policies.sql|6|high|sql:policy:using-true:anon|3",
      "sql-permissive-rls-policy|supabase/migrations/010_policies.sql|7|high|sql:policy:using-true:authenticated|2",
      "sql-permissive-rls-policy|supabase/migrations/010_policies.sql|8|high|sql:policy:using-true:anon|4",
      "sql-permissive-rls-policy|supabase/migrations/010_policies.sql|9|high|sql:policy:using-true:anon|5",
      "sql-permissive-rls-policy|supabase/migrations/010_policies.sql|10|high|sql:policy:using-true:anon|6",
      "sql-permissive-rls-policy|supabase/migrations/010_policies.sql|11|high|sql:policy:using-true:anon|7",
    ]);
    const first = findings[0];
    if (first === undefined) throw new Error("expected finding");
    expect(first.title).toBe("Política RLS permisiva");
    expect(first.explanation).toBe(
      "El diff agrega o modifica una política de Row Level Security con una condición trivial que permite todas las filas a un rol expuesto.",
    );
    expect(first.impact).toBe(
      "La política anula la protección de Row Level Security y expone todas las filas de la tabla a ese rol.",
    );
    for (const finding of findings) {
      expect(finding.pattern.normalized).not.toMatch(/items|read|service_role/);
      expect(finding.severity).toBe("high");
    }
  });

  it("flags omitted TO as PUBLIC and reports every exposed role and clause", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "supabase/migrations/011_policy_roles.sql",
          addedLines: [
            { line: 1, text: "CREATE POLICY p ON items USING (true);" },
            {
              line: 2,
              text: "CREATE POLICY p ON items TO anon, authenticated USING (true) WITH CHECK (true);",
            },
            { line: 3, text: "ALTER POLICY p ON items TO authenticated WITH CHECK (1 = 1);" },
            { line: 4, text: "CREATE POLICY p ON items TO authenticated WITH CHECK (true);" },
            { line: 5, text: "ALTER POLICY p ON items TO anon USING (true::bool);" },
          ],
        },
      ]),
    );

    expect(summarize(findings)).toEqual([
      "sql-permissive-rls-policy|supabase/migrations/011_policy_roles.sql|1|high|sql:policy:using-true:public|1",
      "sql-permissive-rls-policy|supabase/migrations/011_policy_roles.sql|2|high|sql:policy:using-true:anon|1",
      "sql-permissive-rls-policy|supabase/migrations/011_policy_roles.sql|2|high|sql:policy:using-true:authenticated|1",
      "sql-permissive-rls-policy|supabase/migrations/011_policy_roles.sql|2|high|sql:policy:with-check-true:anon|1",
      "sql-permissive-rls-policy|supabase/migrations/011_policy_roles.sql|2|high|sql:policy:with-check-true:authenticated|1",
      "sql-permissive-rls-policy|supabase/migrations/011_policy_roles.sql|3|high|sql:policy:with-check-true:authenticated|2",
      "sql-permissive-rls-policy|supabase/migrations/011_policy_roles.sql|4|high|sql:policy:with-check-true:authenticated|3",
      "sql-permissive-rls-policy|supabase/migrations/011_policy_roles.sql|5|high|sql:policy:using-true:anon|2",
    ]);
  });

  it("does not flag real predicates, non-exposed roles or policy changes without a predicate", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "supabase/migrations/012_safe_policies.sql",
          addedLines: [
            {
              line: 1,
              text: "CREATE POLICY p ON items TO anon USING (owner_id = auth.uid());",
            },
            {
              line: 2,
              text: "CREATE POLICY p ON items TO authenticated USING (true AND owner_id = auth.uid());",
            },
            {
              line: 3,
              text: "CREATE POLICY p ON items TO anon WITH CHECK (owner_id = auth.uid());",
            },
            { line: 4, text: "CREATE POLICY p ON items TO anon USING (false);" },
            { line: 5, text: "CREATE POLICY p ON items TO anon USING (1 = 2);" },
            { line: 6, text: "CREATE POLICY p ON items TO anon USING (id > 0);" },
            { line: 7, text: "CREATE POLICY p ON items TO anon USING (is_public);" },
            { line: 8, text: 'CREATE POLICY p ON items TO anon USING ("true");' },
            { line: 9, text: "CREATE POLICY p ON items TO service_role USING (true);" },
            { line: 10, text: 'CREATE POLICY p ON items TO "ANON" USING (true);' },
            { line: 11, text: "CREATE POLICY p ON items TO authenticated_role USING (true);" },
            {
              line: 12,
              text: "CREATE POLICY p ON items TO service_role, current_user USING (true);",
            },
            { line: 13, text: "CREATE POLICY p ON items TO anon FOR SELECT;" },
            { line: 14, text: "ALTER POLICY p ON items RENAME TO q;" },
            { line: 15, text: "ALTER POLICY p ON items TO service_role USING (true);" },
            { line: 16, text: "ALTER POLICY p ON items TO anon;" },
            { line: 17, text: "CREATE POLICY p ON items TO anon USING (true::int = 2);" },
          ],
        },
      ]),
    );

    expect(findings).toEqual([]);
  });

  it("ignores policy text in comments, strings and dollar-quoted blocks", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "supabase/migrations/013_opaque_policies.sql",
          addedLines: [
            { line: 1, text: "-- CREATE POLICY p ON items TO anon USING (true);" },
            { line: 2, text: "/* CREATE POLICY p ON items TO anon USING (true); */" },
            {
              line: 3,
              text: "SELECT 'CREATE POLICY p ON items TO anon USING (true);';",
            },
            {
              line: 4,
              text: "DO $body$ BEGIN CREATE POLICY p ON items TO anon USING (true); END $body$;",
            },
          ],
        },
      ]),
    );

    expect(findings).toEqual([]);
  });

  it("drops truncated policies across gaps and requires a terminating semicolon", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "supabase/migrations/014_truncated_policies.sql",
          addedLines: [
            { line: 1, text: "CREATE POLICY p ON items TO anon USING (true)" },
            { line: 5, text: "CREATE POLICY p ON items TO anon USING (" },
            { line: 9, text: "true);" },
          ],
        },
      ]),
    );

    expect(findings).toEqual([]);
  });
});

describe("sql-migration-rls-removal", () => {
  it("flags DISABLE ROW LEVEL SECURITY and DROP POLICY statements", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "supabase/migrations/020_removal.sql",
          addedLines: [
            { line: 1, text: "ALTER TABLE public.accounts DISABLE ROW LEVEL SECURITY;" },
            {
              line: 2,
              text: 'alter table only "public"."accounts" disable row level security;',
            },
            { line: 3, text: "ALTER TABLE IF EXISTS private.settings DISABLE ROW LEVEL SECURITY;" },
            { line: 4, text: 'DROP POLICY "read own" ON public.accounts;' },
            { line: 5, text: "drop policy if exists p on public.accounts cascade;" },
          ],
        },
      ]),
    );

    expect(summarize(findings)).toEqual([
      "sql-migration-rls-removal|supabase/migrations/020_removal.sql|1|high|sql:migration:disable-rls|1",
      "sql-migration-rls-removal|supabase/migrations/020_removal.sql|2|high|sql:migration:disable-rls|2",
      "sql-migration-rls-removal|supabase/migrations/020_removal.sql|3|high|sql:migration:disable-rls|3",
      "sql-migration-rls-removal|supabase/migrations/020_removal.sql|4|high|sql:migration:drop-policy|1",
      "sql-migration-rls-removal|supabase/migrations/020_removal.sql|5|high|sql:migration:drop-policy|2",
    ]);
    const first = findings[0];
    if (first === undefined) throw new Error("expected finding");
    expect(first.title).toBe("Eliminación de RLS en migración");
    expect(first.explanation).toBe(
      "El diff agrega una migración que desactiva Row Level Security o elimina una política existente.",
    );
    expect(first.impact).toBe(
      "La tabla puede quedar expuesta sin Row Level Security o sin la política que restringía el acceso a sus filas.",
    );
    for (const finding of findings) {
      expect(finding.pattern.normalized).not.toMatch(/accounts|settings|read|own/);
      expect(finding.severity).toBe("high");
    }
  });

  it("does not flag ENABLE RLS, CREATE POLICY, comments, strings or incomplete statements", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "supabase/migrations/021_safe_migration.sql",
          addedLines: [
            { line: 1, text: "ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;" },
            {
              line: 2,
              text: "CREATE POLICY p ON public.accounts TO anon USING (owner_id = auth.uid());",
            },
            { line: 3, text: "-- ALTER TABLE public.accounts DISABLE ROW LEVEL SECURITY;" },
            { line: 4, text: "/* DROP POLICY p ON public.accounts; */" },
            { line: 5, text: "SELECT 'DROP POLICY p ON public.accounts;';" },
            {
              line: 6,
              text: "DO $$ BEGIN ALTER TABLE public.accounts DISABLE ROW LEVEL SECURITY; END $$;",
            },
            { line: 7, text: "ALTER TABLE public.accounts DISABLE ROW LEVEL SECURITY" },
            { line: 10, text: "DROP POLICY p ON public.accounts" },
            { line: 11, text: "ALTER TABLE public.accounts DISABLE" },
            { line: 15, text: "ROW LEVEL SECURITY;" },
          ],
        },
      ]),
    );

    expect(findings).toEqual([]);
  });
});
