import { describe, expect, it } from "vitest";
import { analyzeDiff, type AddedLine, type DiffFileInput, type DiffInput, type RuleFinding } from "../src/index.js";

const RULE_ID = "client-exposed-privileged-credential";
const ALLOWED_DESCRIPTORS: ReadonlySet<string> = new Set([
  "client:env:service-role",
  "client:env:connection-string",
  "client:code:service-role",
  "client:code:connection-string",
]);

const SECRET_MARKER = "service_role_synthetic_fuzz_ticket10";
const ANON_MARKER = "anon_key_synthetic_fuzz_ticket10";
const USER_MARKER = "synthetic_user";
const PASS_MARKER = "synthetic_pass";
const HOST_MARKER = "db.example.test";
const DB_URL = `postgres://${USER_MARKER}:${PASS_MARKER}@${HOST_MARKER}:5432/demo`;
const DB_URL_TLS = `postgresql://${USER_MARKER}:${PASS_MARKER}@${HOST_MARKER}:5432/demo`;

const PATH_POOL = [
  ".env.example",
  ".env.sample",
  ".env.template",
  ".env.dist",
  ".env.defaults",
  ".env.production.example",
  "config/.env.example",
  "env.example",
  ".env",
  ".env.local",
  ".env.production",
  ".env.example.local",
  "src/client.ts",
  "src/component.tsx",
  "src/script.js",
  "src/component.jsx",
  "src/module.mjs",
  "src/legacy.cjs",
  "scripts/client.py",
  "app/client.php",
  "supabase/migrations/001.sql",
  "README.md",
  "data.json",
  "notes.txt",
  "scripts/app.pyc",
  "app.PHP",
  "script.PY",
  "ñ/🚀.ts",
  "",
];

const LINE_POOL = [
  `NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY=${SECRET_MARKER}`,
  `NEXT_PUBLIC_DATABASE_URL=${DB_URL}`,
  `VITE_SUPABASE_SERVICE_KEY='${SECRET_MARKER}'`,
  `VITE_POSTGRES_URL=${DB_URL_TLS}`,
  "NEXT_PUBLIC_SUPABASE_URL=https://demo.supabase.example.test",
  `NEXT_PUBLIC_SUPABASE_ANON_KEY=${ANON_MARKER}`,
  `SUPABASE_SERVICE_ROLE_KEY=${SECRET_MARKER}`,
  `DATABASE_URL=${DB_URL}`,
  `# NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY=${SECRET_MARKER}`,
  'NEXT_PUBLIC_SUPABASE_URL="https://demo.supabase.example.test" # postgres://commented',
  "NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY=",
  "export NEXT_PUBLIC_DATABASE_URL=",
  "const key = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY;",
  "const db = import.meta.env.VITE_DATABASE_URL;",
  "const role = \"service_role\";",
  `const url = "${DB_URL_TLS}";`,
  "const safe = process.env.SUPABASE_SERVICE_ROLE_KEY;",
  "const safeUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;",
  'const note = "safe documentation text";',
  "const ignored = profile.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY;",
  "// const bad = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY;",
  `/* const bad = "${DB_URL}";`,
  'key = os.getenv("NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY")',
  'db = os.environ.get("VITE_DATABASE_URL")',
  'raw = os.environ["NEXT_PUBLIC_DATABASE_URL"]',
  'role = "service_role"',
  `url = "${DB_URL}"`,
  'safe = os.getenv("SUPABASE_SERVICE_ROLE_KEY")',
  'note = "service role"',
  `$key = getenv("NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY");`,
  `$db = $_ENV["VITE_DATABASE_URL"];`,
  `$url = '${DB_URL_TLS}';`,
  '$role = "service_role";',
  '$safe = $_SERVER["DATABASE_URL"];',
  '// getenv("NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY");',
  "<?php",
  "$secret = <<<KEY",
  "KEY;",
  "text = \"\"\"",
  '"""',
  "const s = \"unclosed",
  "/* unclosed comment",
  " const s = \"continued \\",
  "ñandú 🚀 ; ( ) [ ] { } = \" ' `",
  "",
  "   ",
  "\u0000",
  "const x = `unterminated ${value",
];

const LINE_NUMBER_POOL = [0, 1, 2, 3, 5, 8, 13, 21, 34, 1000000];

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function pick<T>(rng: () => number, values: readonly T[]): T {
  const value = values[Math.floor(rng() * values.length)];
  if (value === undefined) throw new Error("empty candidate list");
  return value;
}

function randomLineNumber(rng: () => number): number {
  const roll = rng();
  if (roll < 0.5) return 1 + Math.floor(rng() * 25);
  if (roll < 0.75) return pick(rng, LINE_NUMBER_POOL);
  if (roll < 0.9) return -Math.floor(rng() * 3);
  return 1 + Math.floor(rng() * 5);
}

function randomFile(rng: () => number): DiffFileInput {
  const lineCount = Math.floor(rng() * 8);
  const addedLines: AddedLine[] = [];
  for (let index = 0; index < lineCount; index++) {
    const first = pick(rng, LINE_POOL);
    const second = rng() < 0.25 ? ` ${pick(rng, LINE_POOL)}` : "";
    addedLines.push({ line: randomLineNumber(rng), text: `${first}${second}` });
  }
  return { path: pick(rng, PATH_POOL), addedLines };
}

function randomDiffInput(rng: () => number): DiffInput {
  const fileCount = Math.floor(rng() * 5);
  const files: DiffFileInput[] = [];
  for (let index = 0; index < fileCount; index++) files.push(randomFile(rng));
  return { files };
}

function compareStrings(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

const ENV_TEMPLATE_SUFFIXES = [".example", ".sample", ".template", ".dist", ".defaults"];

function isSupportedPath(path: string): boolean {
  if ([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".py", ".php"].some((extension) => path.endsWith(extension))) {
    return true;
  }
  const basename = path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1).toLowerCase();
  const startsLikeEnv = basename.startsWith(".env") || basename.startsWith("env.");
  return (
    startsLikeEnv &&
    ENV_TEMPLATE_SUFFIXES.some((suffix) => basename.endsWith(suffix))
  );
}

function assertContract(input: DiffInput): void {
  let findings: readonly RuleFinding[] = [];
  expect(() => {
    findings = analyzeDiff(input);
  }, "analyzeDiff must not throw").not.toThrow();
  const second = analyzeDiff(input);
  expect(second).toEqual(findings);

  const seenKeys = new Set<string>();
  const occurrences = new Map<string, number>();
  let previous:
    | { file: string; line: number; ruleId: string; normalized: string }
    | null = null;

  for (const finding of findings) {
    expect(finding.ruleId).toBe(RULE_ID);
    expect(finding.severity).toBe("high");
    expect(finding.pattern.ruleId).toBe(RULE_ID);
    expect(ALLOWED_DESCRIPTORS.has(finding.pattern.normalized)).toBe(true);
    expect(finding.title.length).toBeGreaterThan(0);
    expect(finding.explanation.length).toBeGreaterThan(0);
    expect(finding.impact.length).toBeGreaterThan(0);
    expect("normalizedPattern" in finding).toBe(false);
    expect(isSupportedPath(finding.file)).toBe(true);
    expect(input.files.some((file) => file.path === finding.file)).toBe(true);

    const findingDump = JSON.stringify(finding);
    for (const forbidden of [
      SECRET_MARKER,
      ANON_MARKER,
      USER_MARKER,
      PASS_MARKER,
      HOST_MARKER,
      "postgres://",
      "postgresql://",
      "service_role",
      "NEXT_PUBLIC_",
      "VITE_",
      "SUPABASE_SERVICE_ROLE_KEY",
      "DATABASE_URL",
      "process.env",
      "import.meta",
      "os.getenv",
      "os.environ",
      "getenv(",
      "$_ENV",
      "const key",
      "<?php",
      "@@",
    ]) {
      expect(findingDump).not.toContain(forbidden);
    }

    const dedupeKey = [
      finding.ruleId,
      finding.file,
      finding.pattern.normalized,
      String(finding.line),
    ].join("\u0000");
    expect(seenKeys.has(dedupeKey)).toBe(false);
    seenKeys.add(dedupeKey);

    const occurrenceKey = [
      finding.ruleId,
      finding.file,
      finding.pattern.normalized,
    ].join("\u0000");
    const expectedOccurrence = (occurrences.get(occurrenceKey) ?? 0) + 1;
    occurrences.set(occurrenceKey, expectedOccurrence);
    expect(finding.pattern.occurrence).toBe(expectedOccurrence);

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

describe("client credential property/fuzz coverage", () => {
  it("never throws and keeps determinism, order, dedupe, occurrence and descriptor safety on arbitrary DiffInput", () => {
    const rng = createRng(0x10c0ffee);
    for (let iteration = 0; iteration < 250; iteration++) {
      assertContract(randomDiffInput(rng));
    }
  });

  it("keeps descriptors closed even when sensitive markers are split across comments, whitespace and arbitrary lines", () => {
    const input: DiffInput = {
      files: [
        {
          path: "src/edge.ts",
          addedLines: [
            { line: 1, text: `const a = "${DB_URL_TLS}";` },
            { line: 2, text: 'const b = "service_role";' },
            { line: 3, text: "const c = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY;" },
            { line: 4, text: 'const d = "NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY";' },
            { line: 4, text: 'const e = "safe text";' },
            { line: 9, text: "// ignored" },
          ],
        },
        {
          path: ".env.example",
          addedLines: [
            { line: 1, text: `NEXT_PUBLIC_DATABASE_URL=${DB_URL}` },
            { line: 1, text: `NEXT_PUBLIC_DATABASE_URL=${DB_URL}` },
            { line: 4, text: `NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY=${SECRET_MARKER}` },
          ],
        },
      ],
    };

    assertContract(input);
    expect(
      analyzeDiff(input).map((finding) => [
        finding.file,
        finding.line,
        finding.pattern.normalized,
        finding.pattern.occurrence,
      ]),
    ).toEqual([
      [".env.example", 1, "client:env:connection-string", 1],
      [".env.example", 4, "client:env:service-role", 1],
      ["src/edge.ts", 1, "client:code:connection-string", 1],
      ["src/edge.ts", 2, "client:code:service-role", 1],
      ["src/edge.ts", 3, "client:code:service-role", 2],
    ]);
  });
});
