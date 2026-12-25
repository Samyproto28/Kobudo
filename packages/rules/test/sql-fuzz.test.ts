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

const ALLOWED_NORMALIZED: ReadonlySet<string> = new Set([
  "eval:call",
  "new-function:call",
  "child_process.exec:dynamic-command",
  "child_process.execSync:dynamic-command",
  "innerHTML:dynamic-value",
  "outerHTML:dynamic-value",
  "insertAdjacentHTML:dynamic-value",
  "dangerouslySetInnerHTML:dynamic-value",
  "php:eval:call",
  "php:shell_exec:dynamic-command",
  "php:system:dynamic-command",
  "php:exec:dynamic-command",
  "php:passthru:dynamic-command",
  "php:popen:dynamic-command",
  "php:proc_open:dynamic-command",
  "py:eval:call",
  "py:exec:call",
  "py:compile:call",
  "py:os.system:dynamic-command",
  "py:os.popen:dynamic-command",
  "py:subprocess.run:dynamic-command",
  "py:subprocess.Popen:dynamic-command",
  "py:subprocess.call:dynamic-command",
  "py:subprocess.check_call:dynamic-command",
  "py:subprocess.check_output:dynamic-command",
  "sql:table-public:no-rls",
  "sql:migration:disable-rls",
  "sql:migration:drop-policy",
  "sql:policy:using-true:anon",
  "sql:policy:using-true:authenticated",
  "sql:policy:using-true:public",
  "sql:policy:with-check-true:anon",
  "sql:policy:with-check-true:authenticated",
  "sql:policy:with-check-true:public",
]);

const PATH_POOL = [
  "supabase/migrations/001_init.sql",
  "supabase/migrations/002_rls.sql",
  "db/migrate/20261224_orders.sql",
  "src/app.ts",
  "src/view.tsx",
  "app.py",
  "app.php",
  "README.md",
  "data.json",
  "ARCHIVO.SQL",
  "carpeta/ñandú.sql",
  "",
];

const TEXT_POOL = [
  "",
  "   ",
  ";",
  ";;;",
  "CREATE TABLE public.accounts (id int);",
  "CREATE TABLE private.accounts (id int);",
  'CREATE TABLE "public"."odd""name" (id int);',
  "ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;",
  "ALTER TABLE public.accounts DISABLE ROW LEVEL SECURITY;",
  "CREATE POLICY p ON public.accounts TO anon USING (true);",
  "CREATE POLICY p ON public.accounts TO authenticated USING (1 = 1);",
  'DROP POLICY "p" ON public.accounts;',
  "DROP POLICY IF EXISTS p ON public.accounts CASCADE;",
  "-- ALTER TABLE public.accounts DISABLE ROW LEVEL SECURITY;",
  "/* CREATE TABLE public.blocked (id int); */",
  "/* nested /* DROP POLICY p ON t; */ still comment */",
  "SELECT 'DROP POLICY p ON t;';",
  "SELECT 'it''s CREATE TABLE public.escaped (id int);';",
  "DO $$ BEGIN CREATE TABLE public.in_dollar (id int); END $$;",
  "CREATE FUNCTION f() RETURNS void AS $tag$ CREATE POLICY p ON t TO anon USING (true); $tag$ LANGUAGE plpgsql;",
  "CREATE TABLE public.unterminated (id int)",
  "CREATE POLICY p ON t TO anon USING (true",
  "DROP POLICY p ON t",
  "/* unclosed comment",
  "SELECT 'unclosed string CREATE TABLE t (id int);",
  "$dollar$ unclosed CREATE POLICY p ON t TO anon USING (true);",
  "eval(userInput);",
  "el.innerHTML = userInput;",
  "execSync(command);",
  "$$\";--/*'\"''",
  "CREATE TABLE \"public\".\"x\" (\"id\" int); -- ;",
  "ALTER TABLE ONLY public.x DISABLE ROW LEVEL SECURITY;",
  "CREATE POLICY p ON x AS PERMISSIVE FOR ALL TO anon, service_role USING ((true)::boolean);",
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
  "CREATE TABLE public.accounts (id int);",
  "CREATE POLICY p ON public.accounts TO anon USING (true);",
  "ALTER TABLE public.accounts DISABLE ROW LEVEL SECURITY;",
  "DROP POLICY IF EXISTS p ON public.accounts;",
  "CREATE TABLE public.accounts (id int); CREATE POLICY p ON public.accounts TO authenticated WITH CHECK (true);",
];

describe("SQL property and fuzz coverage", () => {
  it("never throws and keeps order, dedupe, occurrence and closed descriptors on arbitrary inputs", () => {
    const rng = makeRng(0x5eed_1234);
    for (let iteration = 0; iteration < 250; iteration++) {
      assertDeterministicContract(randomDiffInput(rng));
    }
  });

  it("does not flag trigger SQL placed inside comments, strings or dollar quotes", () => {
    const rng = makeRng(0x0dd_c0de);
    for (let iteration = 0; iteration < 60; iteration++) {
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
              { line: 5, text: `-- ${payload}` },
            ],
          },
        ],
      };

      assertDeterministicContract(input);
      const sqlFindings = analyzeDiff(input).filter((finding) => finding.ruleId.startsWith("sql-"));
      expect(sqlFindings).toEqual([]);
    }
  });

  it("does not throw or invent findings for malformed and unclosed SQL", () => {
    const input: DiffInput = {
      files: [
        {
          path: "supabase/migrations/malformed.sql",
          addedLines: [
            { line: 1, text: "/* unclosed comment CREATE TABLE public.a (id int);" },
            { line: 2, text: "CREATE POLICY p ON t TO anon USING (true);" },
            { line: 5, text: "SELECT 'unclosed string DROP POLICY p ON t;" },
            { line: 6, text: "ALTER TABLE t DISABLE ROW LEVEL SECURITY;" },
            { line: 10, text: "$tag$ unclosed CREATE TABLE public.b (id int);" },
            { line: 11, text: "CREATE POLICY p ON t TO anon USING (true);" },
            { line: 20, text: "CREATE POLICY p ON t TO anon USING (true;" },
            { line: 21, text: "ALTER TABLE t ENABLE ROW LEVEL SECURITY;;;" },
            { line: 22, text: "))) (((" },
            { line: 23, text: "\u0000\u{1f600}\r\n\t" },
          ],
        },
      ],
    };

    assertDeterministicContract(input);
    expect(analyzeDiff(input)).toEqual([]);
  });
});
