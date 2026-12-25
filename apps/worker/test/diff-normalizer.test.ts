import type { AddedLine } from "@kobudo/rules";
import { describe, expect, it } from "vitest";
import {
  extractAddedLines,
  normalizePullRequestDiff,
  type PatchFileLike,
} from "../src/domain/diff-normalizer.js";
import { selectFindings } from "./helpers.js";
import {
  createSeam2Context,
  expectedFingerprint,
  HEAD_A,
  makeSnapshot,
  REF,
} from "./seam2-support.js";

const toCrlf = (patch: string): string => patch.replace(/\n/g, "\r\n");

function expectNoLeak(label: string, text: string, forbidden: readonly string[]): void {
  for (const value of forbidden) {
    expect(text, `${label} leaked ${value}`).not.toContain(value);
  }
}

describe("diff normalizer hunk boundaries", () => {
  it("ignores lines after a hunk's declared line counts are exhausted", () => {
    const patch = [
      "@@ -1 +1 @@",
      "-const oldValue = 1;",
      "+const addedValue = 2;",
      "diff --git a/other.ts b/other.ts",
      "--- a/other.ts",
      "+++ b/other.ts",
      "+const invented = 3;",
    ].join("\n");

    expect(extractAddedLines(patch)).toEqual([
      { line: 1, text: "const addedValue = 2;" },
    ]);
  });

  it("ends a hunk on a non-diff line so later file headers are not added lines", () => {
    const patch = [
      "@@ -0,0 +1,2 @@",
      "+const kept = 1;",
      "not a diff body line",
      "+++ b/other.ts",
      "+const stolen = 2;",
    ].join("\n");

    expect(extractAddedLines(patch)).toEqual([
      { line: 1, text: "const kept = 1;" },
    ]);
  });

  it("rejects malformed hunk headers with invalid or unsafe line numbers", () => {
    const patch = [
      "@@ -0 +1 @@",
      "+const fromInvalidZero = 1;",
      "@@ -99999999999999999999 +3 @@",
      "+const fromUnsafeOldStart = 2;",
      "@@ -2,99999999999999999999 +4 @@",
      "+const fromUnsafeOldCount = 3;",
      "@@ -3 +5,99999999999999999999 @@",
      "+const fromUnsafeNewCount = 4;",
      "@@ -3 +6 @@",
      "+const fromValid = 5;",
    ].join("\n");

    expect(extractAddedLines(patch)).toEqual([
      { line: 6, text: "const fromValid = 5;" },
    ]);
  });

  it("stops at the declared new-line count without needing a following file header", () => {
    const patch = [
      "@@ -1,2 +2,2 @@",
      " context",
      "-removed",
      "+kept",
      "+ignored = 1;",
    ].join("\n");

    expect(extractAddedLines(patch)).toEqual([{ line: 3, text: "kept" }]);
    expect(
      extractAddedLines(["@@ -1,2 +0,0 @@", "-a", "-b", "+notAnAddedLine"].join("\n")),
    ).toEqual([]);
  });
});

describe("diff normalizer edge fixtures", () => {
  it("normalizes CRLF patches and skips no-newline markers without shifting line numbers", () => {
    const lines = [
      "@@ -1,3 +1,5 @@",
      " const keep = 1;",
      "-const removed = 2;",
      "+const added = 3;",
      "+",
      " const after = 4;",
      "\\ No newline at end of file",
      "+const tail = 5;",
      "\\ No newline at end of file",
    ];
    const expected = [
      { line: 2, text: "const added = 3;" },
      { line: 3, text: "" },
      { line: 5, text: "const tail = 5;" },
    ];

    expect(extractAddedLines(lines.join("\r\n"))).toEqual(expected);
    expect(extractAddedLines(lines.join("\n"))).toEqual(expected);
  });

  it("handles omitted counts, multiple hunks and line-number gaps", () => {
    const patch = [
      "@@ -1 +1 @@",
      "-const old = 1;",
      "+const first = 2;",
      "@@ -10,2 +12,3 @@",
      " const keep = 1;",
      "-const removed = 2;",
      "+const second = 3;",
      "+const third = 4;",
      "\\ No newline at end of file",
      "@@ -20 +25,1 @@",
      " const middle = 5;",
      "@@ -30,0 +33,2 @@",
      "+const fourth = 6;",
      "+const fifth = 7;",
    ].join("\n");

    expect(extractAddedLines(patch)).toEqual([
      { line: 1, text: "const first = 2;" },
      { line: 13, text: "const second = 3;" },
      { line: 14, text: "const third = 4;" },
      { line: 33, text: "const fourth = 6;" },
      { line: 34, text: "const fifth = 7;" },
    ]);
  });

  it("treats header-like +++/---/@@ content inside a hunk by its diff prefix", () => {
    const patch = [
      "@@ -10,5 +20,7 @@",
      " const keep = 1;",
      "--- a/not-a-header.ts",
      "+++ b/not-a-header.ts",
      "+@@ -1 +1 @@",
      " @@ -99 +99 @@",
      "-@@ removed",
      "++++ plus",
      " +++ context starts with +++",
      "+const last = 1;",
    ].join("\n");

    expect(extractAddedLines(patch)).toEqual([
      { line: 21, text: "++ b/not-a-header.ts" },
      { line: 22, text: "@@ -1 +1 @@" },
      { line: 24, text: "+++ plus" },
      { line: 26, text: "const last = 1;" },
    ]);
  });

  it("ignores lines after malformed hunk headers and resumes at the next valid hunk", () => {
    const patch = [
      "@@ -1 +1 @@",
      "+const before = 1;",
      "@@ not a header @@",
      "+const ignored = 2;",
      "@@ -5,0 +6,2 @@",
      "+const after1 = 3;",
      "+const after2 = 4;",
    ].join("\n");

    expect(extractAddedLines(patch)).toEqual([
      { line: 1, text: "const before = 1;" },
      { line: 6, text: "const after1 = 3;" },
      { line: 7, text: "const after2 = 4;" },
    ]);
  });

  it("rejects malformed hunk header variants without throwing or adding lines", () => {
    const malformedHeaders = [
      "@@",
      "@@ -1 +1",
      "@@ +1 @@",
      "@@ -a +1 @@",
      "@@ -1, +1 @@",
      "@@ -1 +1, @@",
      "@ -1 +1 @",
      "@@ -1 +1 @@x",
      "@@ -0 +1 @@",
      "@@ -1 +0 @@",
      "@@ -1,2 +1,99999999999999999999 @@",
      "@@ -99999999999999999999,1 +1,1 @@",
      "@@ -1 +1 @@@@",
    ];

    for (const header of malformedHeaders) {
      expect(
        extractAddedLines(`${header}\n+const invented = 1;`),
        header,
      ).toEqual([]);
    }
  });

  it("handles added, deleted, renamed, binary, empty and Unicode entries with the DiffInput contract", () => {
    const files: readonly PatchFileLike[] = [
      { path: "src/added.ts", patch: "@@ -0,0 +1,2 @@\n+eval(a);\n+const b = 1;" },
      {
        path: "src/deleted.ts",
        patch: "@@ -1,2 +0,0 @@\n-eval(removed);\n-const old = 1;",
      },
      { path: "src/renamed.ts", patch: null },
      { path: "assets/logo.png", patch: null },
      {
        path: "src/renamed-with-edits.ts",
        patch: "@@ -1 +1 @@\n-old\n+eval(addedInRename);",
      },
      { path: "src/empty-patch.ts", patch: "" },
      {
        path: "src/context-only.ts",
        patch: "@@ -3,2 +3,2 @@\n const a = 1;\n const b = 2;",
      },
      {
        path: "src/unicode-文件.ts",
        patch: '@@ -0,0 +1,2 @@\n+const emoji = "😀";\n+const accent = "ñ";',
      },
    ];
    const expected = {
      files: [
        {
          path: "src/added.ts",
          addedLines: [
            { line: 1, text: "eval(a);" },
            { line: 2, text: "const b = 1;" },
          ],
        },
        { path: "src/deleted.ts", addedLines: [] },
        { path: "src/renamed.ts", addedLines: [] },
        { path: "assets/logo.png", addedLines: [] },
        {
          path: "src/renamed-with-edits.ts",
          addedLines: [{ line: 1, text: "eval(addedInRename);" }],
        },
        { path: "src/empty-patch.ts", addedLines: [] },
        { path: "src/context-only.ts", addedLines: [] },
        {
          path: "src/unicode-文件.ts",
          addedLines: [
            { line: 1, text: 'const emoji = "😀";' },
            { line: 2, text: 'const accent = "ñ";' },
          ],
        },
      ],
    };

    const before = JSON.stringify(files);
    const result = normalizePullRequestDiff(files);
    expect(result).toEqual(expected);
    expect(Object.keys(result)).toEqual(["files"]);
    for (const file of result.files) {
      expect(Object.keys(file).sort()).toEqual(["addedLines", "path"]);
    }
    expect(normalizePullRequestDiff(files)).toEqual(expected);
    expect(JSON.stringify(files)).toBe(before);
  });

  it("treats an empty raw line inside a hunk as a context line", () => {
    const patch = [
      "@@ -1,3 +1,4 @@",
      " const a = 1;",
      "",
      "+const b = 2;",
      " const c = 3;",
    ].join("\n");
    const expected = [{ line: 3, text: "const b = 2;" }];

    expect(extractAddedLines(patch)).toEqual(expected);
    expect(extractAddedLines(toCrlf(patch))).toEqual(expected);
  });

  it("keeps empty and Unicode added lines verbatim", () => {
    const patch = [
      "@@ -0,0 +1,5 @@",
      "+",
      '+const emoji = "😀";',
      '+const cjk = "日本語";',
      '+const combining = "e\u0301";',
      '+const spaces = "  trailing  ";',
    ].join("\n");

    expect(extractAddedLines(patch)).toEqual([
      { line: 1, text: "" },
      { line: 2, text: 'const emoji = "😀";' },
      { line: 3, text: 'const cjk = "日本語";' },
      { line: 4, text: 'const combining = "e\u0301";' },
      { line: 5, text: 'const spaces = "  trailing  ";' },
    ]);
  });

  it("returns no lines for null, empty and marker-only patches", () => {
    expect(extractAddedLines(null)).toEqual([]);
    expect(extractAddedLines("")).toEqual([]);
    expect(extractAddedLines("\n\r\n\\ No newline at end of file\n")).toEqual([]);
    expect(normalizePullRequestDiff([])).toEqual({ files: [] });
  });
});

interface RandomSource {
  next(): number;
  int(min: number, max: number): number;
  pick<T>(items: readonly T[]): T;
  chance(probability: number): boolean;
}

function createRandom(seed: number): RandomSource {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    pick: <T,>(items: readonly T[]): T => {
      const value = items[Math.floor(next() * items.length)];
      if (value === undefined) throw new Error("cannot pick from empty list");
      return value;
    },
    chance: (probability) => next() < probability,
  };
}

const CONTENT_SAMPLES = [
  "const value = 1;",
  "",
  'const emoji = "😀";',
  'const cjk = "日本語";',
  'const combining = "e\u0301";',
  "++ b/not-a-header.ts",
  "+++ triple content",
  "-- removed-like content",
  "@@ -1 +1 @@",
  "\\ backslash content",
  'const tabs = "a\tb";',
  "eval(userInput)",
] as const;

const STRUCTURED_SEEDS = [1, 7, 42, 20261213] as const;
const FUZZ_SEEDS = [5, 99, 20261213] as const;

function rangeText(start: number, count: number, rng: RandomSource): string {
  if (count === 1 && rng.chance(0.4)) return String(start);
  return `${start},${count}`;
}

function makeStructuredPatch(rng: RandomSource): {
  readonly patch: string;
  readonly expected: readonly AddedLine[];
} {
  const hunkCount = rng.int(1, 4);
  const encodedLines: string[] = [];
  const expected: AddedLine[] = [];
  let nextOld = rng.int(1, 5);
  let nextNew = rng.int(1, 5);

  for (let hunkIndex = 0; hunkIndex < hunkCount; hunkIndex++) {
    const body: { readonly prefix: " " | "+" | "-"; readonly text: string }[] = [];
    let oldCount = 0;
    let newCount = 0;
    const lineCount = rng.int(1, 7);
    for (let lineIndex = 0; lineIndex < lineCount; lineIndex++) {
      const kind = rng.pick(["context", "add", "remove"] as const);
      const text = rng.pick(CONTENT_SAMPLES);
      if (kind === "context") {
        body.push({ prefix: " ", text });
        oldCount++;
        newCount++;
      } else if (kind === "add") {
        body.push({ prefix: "+", text });
        newCount++;
      } else {
        body.push({ prefix: "-", text });
        oldCount++;
      }
    }

    const oldStart = oldCount === 0 ? (rng.chance(0.5) ? 0 : nextOld) : nextOld;
    const newStart = newCount === 0 ? (rng.chance(0.5) ? 0 : nextNew) : nextNew;
    const heading = rng.chance(0.3) ? rng.pick([" function demo()", "\tclass Demo"]) : "";
    encodedLines.push(
      `@@ -${rangeText(oldStart, oldCount, rng)} +${rangeText(newStart, newCount, rng)} @@${heading}`,
    );

    let newLineNumber = newStart;
    for (const entry of body) {
      encodedLines.push(entry.prefix + entry.text);
      if (rng.chance(0.15)) encodedLines.push("\\ No newline at end of file");
      if (entry.prefix === "+") {
        expected.push({ line: newLineNumber, text: entry.text });
        newLineNumber++;
      } else if (entry.prefix === " ") {
        newLineNumber++;
      }
    }

    nextOld = Math.max(1, oldStart + oldCount + rng.int(1, 12));
    nextNew = Math.max(1, newStart + newCount + rng.int(1, 12));
  }

  return { patch: encodedLines.join("\n"), expected };
}

function plusLineTexts(patch: string): readonly string[] {
  const texts: string[] = [];
  for (const rawLine of patch.split("\n")) {
    const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;
    if (line.startsWith("+")) texts.push(line.slice(1));
  }
  return texts;
}

function expectOnlyRawPlusLines(lines: readonly AddedLine[], patch: string): void {
  const candidates = plusLineTexts(patch);
  let cursor = 0;
  for (const added of lines) {
    expect(Number.isSafeInteger(added.line), `line ${added.line}`).toBe(true);
    expect(added.line).toBeGreaterThanOrEqual(1);
    expect(added.text.includes("\n")).toBe(false);
    while (cursor < candidates.length && candidates[cursor] !== added.text) cursor++;
    expect(cursor, `added line not sourced from a raw + line: ${JSON.stringify(added)}`).toBeLessThan(
      candidates.length,
    );
    cursor++;
  }
}

const FUZZ_FRAGMENTS = [
  "@@ -1 +1 @@",
  "@@ -0,0 +1,3 @@",
  "@@ -2,1 +5,2 @@",
  "@@ -1 +1 @@ function demo()",
  "@@ -0,0 +1,2 @@\tclass Demo",
  "@@ -1 +1",
  "@@ broken @@",
  "@@ -0 +1 @@",
  "@@ -1,2 +1,99999999999999999999 @@",
  "@@ -99999999999999999999 +1 @@",
  "+const added = eval(x);",
  "+++ b/not-a-header.ts",
  "--- a/not-a-header.ts",
  " @@ context starts with @@",
  "@@ not a header inside hunk",
  "+",
  "-",
  " ",
  "",
  "\\ No newline at end of file",
  "not a diff line",
  "diff --git a/x b/x",
  '+const unicode = "😀 日本語 ñ";',
  "context without prefix",
  "+@@ -1 +1 @@",
  "-@@ removed content",
  "+++ plus content",
  "--- minus content",
  "+\\ backslash content",
  "+context",
  "-context",
] as const;

const FUZZ_CHARS = ["@", "+", "-", "\\", " ", "\t", "a", "0", ",", "é", "😀", "/", "."] as const;

function makeRandomFuzzText(rng: RandomSource): string {
  const length = rng.int(0, 12);
  let text = "";
  for (let i = 0; i < length; i++) text += rng.pick(FUZZ_CHARS);
  return text;
}

function makeLineFuzzPatch(rng: RandomSource): string {
  const lines: string[] = [];
  const lineCount = rng.int(0, 24);
  for (let i = 0; i < lineCount; i++) {
    if (rng.chance(0.7)) {
      lines.push(rng.pick(FUZZ_FRAGMENTS));
    } else {
      const prefixes = [" ", "+", "-", "\\", "@@", "+++", "---", "", "diff --git a/x b/x"] as const;
      lines.push(rng.pick(prefixes) + makeRandomFuzzText(rng));
    }
  }
  let patch = lines.join("\n");
  if (patch.length > 0 && rng.chance(0.25)) patch += "\n";
  return patch;
}

function makeCharFuzzPatch(rng: RandomSource): string {
  const alphabet = [...FUZZ_CHARS, "\n", "\r"] as const;
  let patch = "";
  if (rng.chance(0.5)) {
    patch += rng.pick(["@@ -1 +1 @@\n", "@@ -0,0 +1,2 @@\n+", "@@ broken\n"]);
  }
  const length = rng.int(0, 120);
  for (let i = 0; i < length; i++) patch += rng.pick(alphabet);
  return patch;
}

describe("diff normalizer seeded property and fuzz", () => {
  for (const seed of STRUCTURED_SEEDS) {
    it(`matches an independent hunk model for seed ${seed}`, () => {
      const rng = createRandom(seed);
      for (let iteration = 0; iteration < 60; iteration++) {
        const { patch, expected } = makeStructuredPatch(rng);
        const context = `seed=${seed} iteration=${iteration}`;
        const first = extractAddedLines(patch);
        expect(first, context).toEqual(expected);
        expect(extractAddedLines(patch), context).toEqual(first);
        expect(extractAddedLines(toCrlf(patch)), context).toEqual(expected);
      }
    });

    it(`normalizes mixed files with the DiffInput contract for seed ${seed}`, () => {
      const rng = createRandom(Math.imul(seed, 0x9e3779b1) >>> 0);
      const paths = [
        "src/a.ts",
        "src/ünïcode-文件.py",
        "db/migrations/001.sql",
        "docs/guide.md",
        "assets/logo.png",
      ] as const;
      for (let iteration = 0; iteration < 40; iteration++) {
        const fileCount = rng.int(1, 4);
        const files: PatchFileLike[] = [];
        const expectedFiles: { readonly path: string; readonly addedLines: readonly AddedLine[] }[] =
          [];
        for (let fileIndex = 0; fileIndex < fileCount; fileIndex++) {
          const path = `paths/seed-${seed}-${iteration}-${fileIndex}/${rng.pick(paths)}`;
          const kind = rng.pick(["structured", "structured", "null", "empty"] as const);
          if (kind === "structured") {
            const generated = makeStructuredPatch(rng);
            const patch = rng.chance(0.5) ? toCrlf(generated.patch) : generated.patch;
            files.push({ path, patch });
            expectedFiles.push({ path, addedLines: generated.expected });
          } else {
            files.push({ path, patch: kind === "null" ? null : "" });
            expectedFiles.push({ path, addedLines: [] });
          }
        }
        const actual = normalizePullRequestDiff(files);
        expect(actual).toEqual({ files: expectedFiles });
        expect(normalizePullRequestDiff(files)).toEqual(actual);
        for (const file of actual.files) {
          expect(Object.keys(file).sort()).toEqual(["addedLines", "path"]);
        }
      }
    });
  }

  for (const seed of FUZZ_SEEDS) {
    it(`never throws and only emits raw + lines for seeded line fuzz ${seed}`, () => {
      for (let iteration = 0; iteration < 80; iteration++) {
        const rng = createRandom((Math.imul(seed, 7919) + iteration) >>> 0);
        const lfPatch = makeLineFuzzPatch(rng);
        const crlfPatch = toCrlf(lfPatch);
        const context = `seed=${seed} iteration=${iteration}`;

        const lfResult = extractAddedLines(lfPatch);
        const crlfResult = extractAddedLines(crlfPatch);
        expect(extractAddedLines(lfPatch), context).toEqual(lfResult);
        expect(crlfResult, context).toEqual(lfResult);
        expectOnlyRawPlusLines(lfResult, lfPatch);
        expectOnlyRawPlusLines(crlfResult, crlfPatch);
      }
    });

    it(`never throws or invents lines for seeded character fuzz ${seed}`, () => {
      for (let iteration = 0; iteration < 80; iteration++) {
        const rng = createRandom((Math.imul(seed, 104729) + iteration) >>> 0);
        const patch = makeCharFuzzPatch(rng);
        const context = `seed=${seed} iteration=${iteration}`;
        const first = extractAddedLines(patch);
        expect(extractAddedLines(patch), context).toEqual(first);
        expectOnlyRawPlusLines(first, patch);
      }
    });
  }
});

describe("diff normalizer Seam 2 flow privacy", () => {
  it("keeps CRLF diff and code in memory only across DB, logs, analytics, comment and check", async () => {
    const ctx = await createSeam2Context();
    try {
      const codeToken = "TICKET13_CODE_SENTINEL";
      const removedToken = "TICKET13_REMOVED_SENTINEL";
      const contextToken = "TICKET13_CONTEXT_SENTINEL";
      const deletedToken = "TICKET13_DELETED_SENTINEL";
      const rawDiffToken = "TICKET13_RAW_DIFF_SENTINEL";
      const addedHeaderLikeText = "++ b/not-a-real-file.ts";
      const patch = [
        "@@ -1,2 +3,5 @@",
        ` const context = "${contextToken}";`,
        `-const removed = "${removedToken}";`,
        `+const added = eval("${codeToken}");`,
        "+",
        '+const emptyAbove = "kept";',
        "+++ b/not-a-real-file.ts",
      ].join("\r\n");
      const expectedAdded = [
        { line: 4, text: `const added = eval("${codeToken}");` },
        { line: 5, text: "" },
        { line: 6, text: 'const emptyAbove = "kept";' },
        { line: 7, text: addedHeaderLikeText },
      ];
      expect(extractAddedLines(patch)).toEqual(expectedAdded);

      const files: readonly PatchFileLike[] = [
        { path: "src/privacy.ts", patch },
        {
          path: "src/deleted.ts",
          patch: `@@ -1,1 +0,0 @@\r\n-const deleted = "${deletedToken}";`,
        },
        { path: "src/renamed.ts", patch: null },
        { path: "assets/logo.png", patch: null },
        { path: "src/empty.ts", patch: "" },
      ];
      ctx.github.setSnapshot(makeSnapshot(files, HEAD_A));
      await ctx.enqueueWebhook({
        action: "opened",
        headSha: HEAD_A,
        extra: {
          code: codeToken,
          diff: `@@ -9,1 +9,1 @@\n+${rawDiffToken}`,
        },
      });
      const result = await ctx.runWorkerPass();
      expect(result).toMatchObject({ kind: "completed", outcome: "findings" });

      const findings = await selectFindings(ctx.db.client);
      expect(findings).toHaveLength(1);
      const finding = findings[0];
      if (finding === undefined) throw new Error("expected one finding");
      expect(finding).toMatchObject({
        rule_id: "js-dynamic-code-execution",
        file: "src/privacy.ts",
        line: 4,
        fingerprint_hex: expectedFingerprint("eval:call"),
      });

      const comments = ctx.github.commentsFor(REF);
      expect(comments).toHaveLength(1);
      const comment = comments[0];
      if (comment === undefined) throw new Error("expected one comment");
      expect(comment.body).toContain("src/privacy.ts:4");
      expect(ctx.github.checksFor(REF)).toHaveLength(1);

      const forbidden = [
        codeToken,
        removedToken,
        contextToken,
        deletedToken,
        rawDiffToken,
        addedHeaderLikeText,
        'const emptyAbove = "kept";',
        "eval:call",
        "@@",
      ];

      const databaseParts: string[] = [];
      for (const table of ["findings", "jobs", "pull_request_states", "review_runs"] as const) {
        const rows = await ctx.db.client.query<Record<string, unknown>>(`SELECT * FROM ${table}`);
        databaseParts.push(JSON.stringify(rows.rows));
      }
      const databaseDump = databaseParts.join("\n");
      const logDump = JSON.stringify(ctx.logEvents);
      const analyticsDump = JSON.stringify({
        events: ctx.analyticsRecorder.events,
        violations: ctx.analyticsRecorder.violations,
      });
      const commentAndCheckDump = JSON.stringify({
        comments: comments.map((entry) => entry.body),
        commentCalls: ctx.github.commentCalls,
        fetchCalls: ctx.github.fetchCalls,
        checks: ctx.github.checksFor(REF),
        checkCalls: ctx.github.checkCalls,
        result,
      });

      expect(ctx.logEvents.length).toBeGreaterThan(0);
      expect(ctx.analyticsRecorder.events).toHaveLength(0);
      expect(ctx.analyticsRecorder.violations).toHaveLength(0);

      for (const [label, dump] of [
        ["database", databaseDump],
        ["captured logs", logDump],
        ["analytics recorder", analyticsDump],
        ["comment body", comment.body],
        ["comment and check evidence", commentAndCheckDump],
      ] as const) {
        expectNoLeak(label, dump, forbidden);
      }
      expectNoLeak("database comment body", databaseDump, [comment.body]);
      expectNoLeak("log comment body", logDump, [comment.body]);
    } finally {
      await ctx.close();
    }
  });
});
