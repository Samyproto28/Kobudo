import { describe, expect, it } from "vitest";
import { analyzeDiff, type AddedLine, type DiffInput, type DiffFileInput } from "../src/index.js";

function makeRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function pick<T>(rng: () => number, values: readonly T[]): T {
  const index = Math.floor(rng() * values.length);
  const value = values[index];
  if (value === undefined) throw new Error("empty pick pool");
  return value;
}

function compareStrings(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

const SENTINEL = "secretOrdersTableTicket12";

const ALLOWED_NORMALIZED: ReadonlySet<string> = new Set([
  "sql:grant:all:anon",
  "sql:grant:all:authenticated",
  "sql:grant:all:public",
  "sql:grant:global:anon",
  "sql:grant:global:authenticated",
  "sql:grant:global:public",
  "sql:grant:write:anon",
  "sql:grant:write:authenticated",
  "sql:grant:write:public",
  "sql:grant:default:anon",
  "sql:grant:default:authenticated",
  "sql:grant:default:public",
  "sql:security-definer:search-path-missing",
  "sql:table-public:no-rls",
  "sql:policy:using-true:anon",
  "sql:policy:using-true:authenticated",
  "sql:policy:using-true:public",
  "sql:policy:with-check-true:anon",
  "sql:policy:with-check-true:authenticated",
  "sql:policy:with-check-true:public",
  "sql:migration:disable-rls",
  "sql:migration:drop-policy",
]);

const PATH_POOL = [
  "supabase/migrations/001_grants.sql",
  "supabase/migrations/002_definer.sql",
  "db/migrate/20261225_permissions.sql",
  "ARCHIVO.SQL",
  "carpeta/ñandú.sql",
  "src/app.ts",
  "README.md",
  "",
];

const TEXT_POOL = [
  "",
  "   ",
  ";",
  ";;;",
  `GRANT ALL ON TABLE public.${SENTINEL} TO authenticated;`,
  "grant all privileges on public.orders to anon;",
  "GRANT ALL ON ALL TABLES IN SCHEMA public TO anon;",
  "GRANT SELECT ON ALL TABLES IN SCHEMA public TO PUBLIC;",
  "GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA app TO authenticated;",
  "GRANT INSERT, UPDATE ON public.orders TO PUBLIC;",
  "GRANT SELECT (id), UPDATE (email) ON public.accounts TO anon;",
  "GRANT USAGE ON SEQUENCE public.order_seq TO anon;",
  "GRANT EXECUTE ON FUNCTION public.bump_order() TO authenticated;",
  "GRANT SELECT ON public.orders TO anon;",
  "GRANT INSERT ON public.orders TO service_role;",
  "GRANT ALL ON SCHEMA public TO anon;",
  "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO authenticated;",
  "alter default privileges for role postgres in schema public grant select on tables to anon, PUBLIC;",
  "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TYPES TO anon;",
  "ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon;",
  `GRANT ALL ON public.${SENTINEL} TO anon, authenticated;`,
  "GRANT ALL ON public.orders;",
  "GRANT ALL ON TO anon;",
  "GRANT BOGUS ON public.orders TO anon;",
  "GRANT ALL ON public.orders TO;",
  "CREATE FUNCTION public.f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN PERFORM 1; END $$;",
  "create or replace procedure public.p() language sql security definer as $$ select 1 $$;",
  "CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_temp, public AS $$ BEGIN PERFORM 1; END $$;",
  "CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = \"$user\", public AS $$ BEGIN PERFORM 1; END $$;",
  "CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = $user, public AS $$ BEGIN PERFORM 1; END $$;",
  "CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$ BEGIN PERFORM 1; END $$;",
  "CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$ BEGIN PERFORM 1; END $$;",
  "CREATE FUNCTION public.safe() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$ BEGIN PERFORM 1; END $$;",
  "CREATE PROCEDURE public.safe_proc() LANGUAGE sql SECURITY DEFINER SET search_path TO pg_catalog, public AS $$ SELECT 1 $$;",
  "CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY INVOKER AS $$ BEGIN PERFORM 1; END $$;",
  "CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql AS $$ SECURITY DEFINER; SET search_path = pg_temp; END $$;",
  "CREATE FUNCTION () RETURNS void SECURITY DEFINER;",
  "CREATE FUNCTION f() RETURNS void SECURITY DEFINER",
  "CREATE TABLE public.accounts (id int);",
  "ALTER TABLE public.accounts DISABLE ROW LEVEL SECURITY;",
  "CREATE POLICY p ON public.accounts TO anon USING (true);",
  "-- GRANT ALL ON public.orders TO anon;",
  "/* CREATE FUNCTION f() RETURNS void SECURITY DEFINER; */",
  "/* nested /* DROP POLICY p ON t; */ still comment */",
  "SELECT 'GRANT ALL ON public.orders TO anon;';",
  "SELECT 'it''s SELECT ''SECURITY DEFINER''';",
  "DO $$ BEGIN GRANT ALL ON TABLE public.orders TO anon; END $$;",
  "CREATE FUNCTION f() RETURNS void AS $tag$ CREATE FUNCTION x() ... SECURITY DEFINER; $tag$ LANGUAGE plpgsql;",
  "/* unclosed comment",
  "SELECT 'unclosed SELECT GRANT ALL ON public.orders TO anon;",
  "$dollar$ unclosed CREATE FUNCTION f() RETURNS void SECURITY DEFINER;",
  "CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$ unclosed",
  "$$\";--/*'\"''",
  "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES",
  "TO anon;",
  "\\u0000\r\nñandú $tag$ $tag$ $$",
];

function randomLineNumber(rng: () => number): number {
  const roll = rng();
  if (roll < 0.55) return 1 + Math.floor(rng() * 30);
  if (roll < 0.8) return 1 + Math.floor(rng() * 5);
  if (roll < 0.9) return 0;
  if (roll < 0.95) return -Math.floor(rng() * 3);
  return 1_000_000 + Math.floor(rng() * 1000);
}

function randomFile(rng: () => number): DiffFileInput {
  const lineCount = Math.floor(rng() * 7);
  const addedLines: AddedLine[] = [];
  for (let i = 0; i < lineCount; i++) {
    const first = pick(rng, TEXT_POOL);
    const second = rng() < 0.35 ? ` ${pick(rng, TEXT_POOL)}` : "";
    addedLines.push({ line: randomLineNumber(rng), text: `${first}${second}` });
  }
  return { path: pick(rng, PATH_POOL), addedLines };
}

function randomDiffInput(rng: () => number): DiffInput {
  const fileCount = Math.floor(rng() * 4);
  const files: DiffFileInput[] = [];
  for (let i = 0; i < fileCount; i++) files.push(randomFile(rng));
  return { files };
}

function assertDeterministicContract(input: DiffInput): void {
  const first = analyzeDiff(input);
  const second = analyzeDiff(input);
  expect(second).toEqual(first);

  const seen = new Set<string>();
  const occurrences = new Map<string, number>();
  let previous: { file: string; line: number; ruleId: string; normalized: string } | null = null;

  for (const finding of first) {
    expect(ALLOWED_NORMALIZED.has(finding.pattern.normalized)).toBe(true);
    expect(finding.severity).toBe("high");
    expect(finding.ruleId).toBe(finding.pattern.ruleId);
    expect(finding.title.length).toBeGreaterThan(0);
    expect(finding.explanation.length).toBeGreaterThan(0);
    expect(finding.impact.length).toBeGreaterThan(0);
    expect(finding.explanation).not.toContain(";");
    expect(finding.explanation).not.toContain("--");
    expect(finding.explanation).not.toContain("$");
    expect(finding.title).not.toContain(";");
    expect(finding.impact).not.toContain(";");
    expect(finding.pattern.normalized).not.toMatch(/[A-Z;\s]/);
    expect(JSON.stringify(finding)).not.toContain(SENTINEL);

    const dedupeKey = [
      finding.ruleId,
      finding.file,
      finding.pattern.normalized,
      String(finding.line),
    ].join("\u0000");
    expect(seen.has(dedupeKey)).toBe(false);
    seen.add(dedupeKey);

    const occurrenceKey = [finding.ruleId, finding.file, finding.pattern.normalized].join(
      "\u0000",
    );
    const occurrence = (occurrences.get(occurrenceKey) ?? 0) + 1;
    occurrences.set(occurrenceKey, occurrence);
    expect(finding.pattern.occurrence).toBe(occurrence);

    const current = {
      file: finding.file,
      line: finding.line,
      ruleId: finding.ruleId,
      normalized: finding.pattern.normalized,
    };
    if (previous !== null) {
      const order =
        compareStrings(previous.file, current.file) ||
        previous.line - current.line ||
        compareStrings(previous.ruleId, current.ruleId) ||
        compareStrings(previous.normalized, current.normalized);
      expect(order).toBeLessThanOrEqual(0);
    }
    previous = current;
  }
}

const TRIGGER_PAYLOADS = [
  "GRANT ALL ON TABLE public.orders TO authenticated;",
  "GRANT INSERT ON public.orders TO anon;",
  "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO PUBLIC;",
  "CREATE FUNCTION public.f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER;",
  "CREATE PROCEDURE public.p() LANGUAGE sql SECURITY DEFINER SET search_path = pg_temp;",
];

describe("SQL grants and security definer property and fuzz coverage", () => {
  it("never throws and keeps order, dedupe, occurrence and closed descriptors on arbitrary inputs", () => {
    const rng = makeRng(0x12_5eed);
    for (let iteration = 0; iteration < 300; iteration++) {
      assertDeterministicContract(randomDiffInput(rng));
    }
  });

  it("does not flag trigger grants or SECURITY DEFINER inside comments, strings or dollar quotes", () => {
    const rng = makeRng(0x12_0dd);
    for (let iteration = 0; iteration < 80; iteration++) {
      const payload = pick(rng, TRIGGER_PAYLOADS);
      const escaped = payload.replaceAll("'", "''");
      const tag = pick(rng, ["$$", "$body$", "$tag123$"]);
      const input: DiffInput = {
        files: [
          {
            path: `supabase/migrations/${iteration}_opaque.sql`,
            addedLines: [
              { line: 1, text: `-- ${payload}` },
              { line: 2, text: `/* ${payload} */` },
              { line: 3, text: `SELECT '${escaped}';` },
              { line: 4, text: `DO ${tag} ${payload} ${tag};` },
              { line: 5, text: `CREATE FUNCTION f() RETURNS void AS ${tag} ${payload} ${tag} LANGUAGE plpgsql;` },
            ],
          },
        ],
      };

      assertDeterministicContract(input);
      expect(
        analyzeDiff(input).filter(
          (finding) =>
            finding.ruleId === "sql-excessive-privilege-grant" ||
            finding.ruleId === "sql-security-definer-search-path",
        ),
      ).toEqual([]);
    }
  });

  it("does not throw or invent findings for malformed, unclosed and truncated SQL", () => {
    const input: DiffInput = {
      files: [
        {
          path: "supabase/migrations/malformed_grants.sql",
          addedLines: [
            { line: 1, text: "/* unclosed comment GRANT ALL ON public.orders TO anon;" },
            { line: 2, text: "CREATE FUNCTION f() RETURNS void SECURITY DEFINER;" },
            { line: 5, text: "SELECT 'unclosed string CREATE FUNCTION f() RETURNS void SECURITY DEFINER;" },
            { line: 6, text: "GRANT INSERT ON public.orders TO anon;" },
            { line: 10, text: "$tag$ unclosed GRANT ALL ON public.orders TO anon;" },
            { line: 11, text: "GRANT ALL ON TABLE public.orders" },
            { line: 20, text: "TO anon;" },
            { line: 21, text: "CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$ unclosed" },
            { line: 22, text: "GRANT ALL ON ALL TABLES IN SCHEMA public TO PUBLIC;" },
            { line: 23, text: "))) (((" },
            { line: 24, text: "\u0000\u{1f600}\r\n\t" },
          ],
        },
      ],
    };

    assertDeterministicContract(input);
    expect(analyzeDiff(input)).toEqual([]);
  });
});
