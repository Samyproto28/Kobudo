import { describe, expect, it } from "vitest";
import { analyzeDiff, type DiffInput, type RuleFinding } from "../src/index.js";

const KNOWN_DESCRIPTORS: ReadonlySet<string> = new Set([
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
  "sql:table-public:no-rls",
  "sql:migration:disable-rls",
  "sql:migration:drop-policy",
  "sql:policy:using-true:anon",
  "sql:policy:using-true:authenticated",
  "sql:policy:using-true:public",
  "sql:policy:with-check-true:anon",
  "sql:policy:with-check-true:authenticated",
  "sql:policy:with-check-true:public",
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
]);

const PATH_CANDIDATES = [
  "scripts/app.py",
  "scripts/nested/tool.py",
  "src/component.ts",
  "src/component.tsx",
  "src/module.js",
  "scripts/app.php",
  "migrations/001.sql",
  "docs/readme.md",
  "scripts/app.pyc",
  "scripts/App.PY",
  "Makefile",
  "",
  "py",
  "scripts/üñí.py",
  "scripts/app.py/child.txt",
];

const LINE_NUMBERS = [1, 2, 3, 5, 8, 13, 21, 34];

const CODE_FRAGMENTS = [
  "eval(",
  "exec(",
  "compile(",
  "os.system(",
  "os.popen(",
  "subprocess.run(",
  "subprocess.Popen(",
  "subprocess.call(",
  "subprocess.check_call(",
  "subprocess.check_output(",
  "shell=True",
  "shell=False",
  "re.compile(",
  "model.eval(",
  "builtins.eval(",
  "child_process.execSync(",
  "element.innerHTML = ",
  "new Function(",
  "command",
  "payload",
  '"eval(x)"',
  "'os.system(command)'",
  'f"ls {path}"',
  '"""',
  "'''",
  '"""unclosed',
  "'''unclosed",
  '"unclosed',
  "'unclosed",
  "\\",
  "\\\n",
  "# comment os.system(cmd)",
  "(",
  ")",
  "[",
  "]",
  "{",
  "}",
  ",",
  ".",
  "=",
  ":",
  "λ",
  "é",
  "🚀",
  "\t",
  " ",
  "",
  "os.system(command) # trailing",
  "subprocess.run(cmd, shell=True,",
  "eval(payload)",
];

function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function pick<T>(random: () => number, values: readonly T[]): T {
  const value = values[Math.floor(random() * values.length)];
  if (value === undefined) throw new Error("empty candidate list");
  return value;
}

function randomLineText(random: () => number): string {
  const parts = Math.floor(random() * 5) + 1;
  const chunks: string[] = [];
  for (let i = 0; i < parts; i++) {
    chunks.push(pick(random, CODE_FRAGMENTS));
    if (random() < 0.4) chunks.push(" ");
  }
  return chunks.join("");
}

function randomInput(random: () => number): DiffInput {
  const fileCount = Math.floor(random() * 5);
  const files: DiffInput["files"][number][] = [];
  for (let f = 0; f < fileCount; f++) {
    const path = pick(random, PATH_CANDIDATES);
    const lineCount = Math.floor(random() * 9);
    const addedLines: { line: number; text: string }[] = [];
    for (let l = 0; l < lineCount; l++) {
      const line = pick(random, LINE_NUMBERS);
      addedLines.push({ line, text: randomLineText(random) });
    }
    files.push({ path, addedLines });
  }
  return { files };
}

function compareStrings(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function assertInvariants(input: DiffInput, findings: readonly RuleFinding[]): void {
  const seen = new Set<string>();
  const occurrenceCounts = new Map<string, number>();

  for (let index = 0; index < findings.length; index++) {
    const finding = findings[index];
    if (finding === undefined) throw new Error("missing finding");
    const previous = index > 0 ? findings[index - 1] : undefined;

    expect(finding.severity).toBe("high");
    expect(finding.pattern.ruleId).toBe(finding.ruleId);
    expect(KNOWN_DESCRIPTORS.has(finding.pattern.normalized)).toBe(true);
    expect(finding.title.length).toBeGreaterThan(0);
    expect(finding.explanation.length).toBeGreaterThan(0);
    expect(finding.impact.length).toBeGreaterThan(0);
    expect(input.files.some((file) => file.path === finding.file)).toBe(true);

    if (previous !== undefined) {
      const order =
        compareStrings(previous.file, finding.file) ||
        previous.line - finding.line ||
        compareStrings(previous.ruleId, finding.ruleId) ||
        compareStrings(previous.pattern.normalized, finding.pattern.normalized);
      expect(order).toBeLessThanOrEqual(0);
    }

    const dedupeKey = [
      finding.ruleId,
      finding.file,
      finding.pattern.normalized,
      String(finding.line),
    ].join("\u0000");
    expect(seen.has(dedupeKey)).toBe(false);
    seen.add(dedupeKey);

    const occurrenceKey = [
      finding.ruleId,
      finding.file,
      finding.pattern.normalized,
    ].join("\u0000");
    const expectedOccurrence = (occurrenceCounts.get(occurrenceKey) ?? 0) + 1;
    occurrenceCounts.set(occurrenceKey, expectedOccurrence);
    expect(finding.pattern.occurrence).toBe(expectedOccurrence);

    expect(finding.pattern.normalized).toMatch(/^[A-Za-z0-9_.:-]+$/);
  }
}

describe("Python tokenizer and rule property/fuzz", () => {
  it("is deterministic, ordered, deduped and descriptor-safe on arbitrary DiffInput", () => {
    const random = createRandom(0x08c0ffee);
    for (let iteration = 0; iteration < 250; iteration++) {
      const input = randomInput(random);
      let first: readonly RuleFinding[] = [];
      expect(() => {
        first = analyzeDiff(input);
      }, `iteration ${iteration}`).not.toThrow();
      const second = analyzeDiff(input);
      expect(second, `iteration ${iteration}`).toEqual(first);
      assertInvariants(input, first);
    }
  });

  it("never throws on unclosed strings, docstrings, comments and Unicode noise", () => {
    const inputs: readonly DiffInput[] = [
      {
        files: [
          {
            path: "scripts/unclosed.py",
            addedLines: [
              { line: 1, text: 'doc = """never closed' },
              { line: 2, text: "eval(payload)" },
              { line: 3, text: "# os.system(command)" },
              { line: 9, text: "os.system(command)" },
            ],
          },
        ],
      },
      {
        files: [
          {
            path: "scripts/quotes.py",
            addedLines: [
              { line: 1, text: "text = 'unterminated eval(payload)" },
              { line: 2, text: 'other = "unterminated os.system(cmd)' },
              { line: 3, text: "value = f\"{🚀} {{" },
              { line: 4, text: "λ = 0" },
            ],
          },
        ],
      },
      {
        files: [
          {
            path: "scripts/triple.py",
            addedLines: [
              { line: 1, text: "text = '''start" },
              { line: 2, text: "os.system(command)" },
              { line: 3, text: "end''' eval(payload)" },
              { line: 4, text: "os.system(command)" },
            ],
          },
        ],
      },
      {
        files: [],
      },
    ];

    const expected = [
      ["scripts/triple.py", 3, "py-dynamic-code-execution", "py:eval:call"],
      ["scripts/triple.py", 4, "py-command-injection", "py:os.system:dynamic-command"],
    ];

    for (const input of inputs) {
      const first = analyzeDiff(input);
      expect(analyzeDiff(input)).toEqual(first);
      assertInvariants(input, first);
    }
    expect(
      analyzeDiff(inputs[0] as DiffInput).map((finding) => [
        finding.file,
        finding.line,
        finding.ruleId,
        finding.pattern.normalized,
      ]),
    ).toEqual([
      ["scripts/unclosed.py", 9, "py-command-injection", "py:os.system:dynamic-command"],
    ]);
    expect(
      analyzeDiff(inputs[2] as DiffInput).map((finding) => [
        finding.file,
        finding.line,
        finding.ruleId,
        finding.pattern.normalized,
      ]),
    ).toEqual(expected);
  });

  it("handles out-of-order and gapped added lines deterministically", () => {
    const input: DiffInput = {
      files: [
        {
          path: "scripts/order.py",
          addedLines: [
            { line: 20, text: "eval(last)" },
            { line: 2, text: "os.system(command)" },
            { line: 3, text: "eval(first)" },
            { line: 10, text: 'text = """' },
            { line: 11, text: "eval(inside)" },
            { line: 12, text: "eval(afterString)" },
            { line: 30, text: "subprocess.run(cmd, shell=True)" },
          ],
        },
      ],
    };

    const findings = analyzeDiff(input);
    expect(analyzeDiff(input)).toEqual(findings);
    assertInvariants(input, findings);
    expect(
      findings.map((finding) => [finding.line, finding.pattern.normalized]),
    ).toEqual([
      [2, "py:os.system:dynamic-command"],
      [3, "py:eval:call"],
      [20, "py:eval:call"],
      [30, "py:subprocess.run:dynamic-command"],
    ]);
  });

  it("does not flag Python-like text inside strings, comments or unsupported extensions", () => {
    const input: DiffInput = {
      files: [
        {
          path: "scripts/text.py",
          addedLines: [
            { line: 1, text: 'value = "os.system(command); eval(payload)"' },
            { line: 2, text: "# os.system(command) eval(payload)" },
            { line: 3, text: "message = 'subprocess.run(cmd, shell=True)'" },
          ],
        },
        {
          path: "scripts/notes.txt",
          addedLines: [
            { line: 1, text: "os.system(command)" },
            { line: 2, text: "eval(payload)" },
          ],
        },
      ],
    };

    expect(analyzeDiff(input)).toEqual([]);
  });
});
