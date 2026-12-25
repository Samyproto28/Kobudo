import { describe, expect, it } from "vitest";
import { analyzeDiff, RULES, type DiffInput } from "../src/index.js";

function diff(files: DiffInput["files"]): DiffInput {
  return { files };
}

describe("analyzeDiff", () => {
  it("flags dynamic code execution added to the diff", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "src/auth.ts",
          addedLines: [
            { line: 4, text: "const result = eval(userInput);" },
            { line: 9, text: 'const fn = new Function("return " + payload);' },
          ],
        },
      ]),
    );

    expect(
      findings.map((finding) => ({
        ruleId: finding.ruleId,
        severity: finding.severity,
        file: finding.file,
        line: finding.line,
      })),
    ).toEqual([
      { ruleId: "js-dynamic-code-execution", severity: "high", file: "src/auth.ts", line: 4 },
      { ruleId: "js-dynamic-code-execution", severity: "high", file: "src/auth.ts", line: 9 },
    ]);
  });

  it("ignores comments, strings and lookalike identifiers", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "src/safe.ts",
          addedLines: [
            { line: 1, text: "// eval(userInput)" },
            { line: 2, text: 'const note = "eval(userInput)";' },
            { line: 3, text: "const evaluation = evaluate(userInput);" },
            { line: 4, text: "object.eval(userInput);" },
          ],
        },
      ]),
    );

    expect(findings).toEqual([]);
  });

  it("flags exec and execSync calls with a non-literal command", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "scripts/deploy.ts",
          addedLines: [
            { line: 3, text: "exec(command);" },
            { line: 4, text: "child_process.exec(`git push ${branch}`);" },
            { line: 5, text: 'execSync("rm -rf " + directory);' },
            { line: 6, text: 'require("child_process").execSync(buildCommand());' },
          ],
        },
      ]),
    );

    expect(findings.map((finding) => [finding.ruleId, finding.line, finding.pattern.normalized])).toEqual([
      ["js-command-injection", 3, "child_process.exec:dynamic-command"],
      ["js-command-injection", 4, "child_process.exec:dynamic-command"],
      ["js-command-injection", 5, "child_process.execSync:dynamic-command"],
      ["js-command-injection", 6, "child_process.execSync:dynamic-command"],
    ]);
    expect(findings.every((finding) => finding.severity === "high")).toBe(true);
  });

  it("ignores literal commands and unrelated exec methods", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "scripts/safe.ts",
          addedLines: [
            { line: 1, text: 'exec("ls -la");' },
            { line: 2, text: "execSync('git status');" },
            { line: 3, text: "exec(`ls -la`);" },
            { line: 4, text: 'exec("ls", { cwd: directory });' },
            { line: 5, text: "regex.exec(input);" },
            { line: 6, text: "database.exec(query);" },
            { line: 7, text: "execFile(command);" },
            { line: 8, text: 'const message = "exec(cmd)";' },
            { line: 9, text: "// exec(cmd)" },
            { line: 10, text: 'import { exec } from "child_process";' },
            { line: 11, text: "function exec(cmd) { return cmd; }" },
            { line: 12, text: "execSync();" },
          ],
        },
      ]),
    );

    expect(findings).toEqual([]);
  });

  it("flags writes and insertions into HTML sinks with a non-literal value", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "src/components/Profile.tsx",
          addedLines: [
            { line: 2, text: "element.innerHTML = userInput;" },
            { line: 3, text: "container.outerHTML = markup;" },
            { line: 4, text: 'element.insertAdjacentHTML("beforeend", html);' },
            { line: 5, text: "return <div dangerouslySetInnerHTML={{ __html: content }} />;" },
            { line: 6, text: "el.innerHTML += row;" },
            { line: 7, text: 'el.innerHTML = "<div>" + userInput;' },
            { line: 8, text: "el.innerHTML = `<b>${name}</b>`;" },
          ],
        },
      ]),
    );

    expect(
      findings.map((finding) => [finding.ruleId, finding.line, finding.pattern.normalized]),
    ).toEqual([
      ["js-unsafe-html-sink", 2, "innerHTML:dynamic-value"],
      ["js-unsafe-html-sink", 3, "outerHTML:dynamic-value"],
      ["js-unsafe-html-sink", 4, "insertAdjacentHTML:dynamic-value"],
      ["js-unsafe-html-sink", 5, "dangerouslySetInnerHTML:dynamic-value"],
      ["js-unsafe-html-sink", 6, "innerHTML:dynamic-value"],
      ["js-unsafe-html-sink", 7, "innerHTML:dynamic-value"],
      ["js-unsafe-html-sink", 8, "innerHTML:dynamic-value"],
    ]);
    expect(findings.every((finding) => finding.severity === "high")).toBe(true);
  });

  it("ignores literal HTML values and reads from sinks", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "src/components/Safe.tsx",
          addedLines: [
            { line: 1, text: 'element.innerHTML = "<b>ok</b>";' },
            { line: 2, text: 'container.outerHTML = "<p>static</p>";' },
            { line: 3, text: 'element.insertAdjacentHTML("beforeend", "<b>ok</b>");' },
            { line: 4, text: 'return <div dangerouslySetInnerHTML={{ __html: "<b>ok</b>" }} />;' },
            { line: 5, text: "el.innerHTML = `<b>ok</b>`;" },
            { line: 6, text: "el.innerHTML = '';" },
            { line: 7, text: "const text = element.innerHTML;" },
            { line: 8, text: "const innerHTML = '<b>ok</b>';" },
            { line: 9, text: "// element.innerHTML = userInput" },
            { line: 10, text: 'const sample = "element.innerHTML = userInput";' },
          ],
        },
      ]),
    );

    expect(findings).toEqual([]);
  });

  it("flags global eval variants and dynamic HTML expressions", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "src/variants.tsx",
          addedLines: [
            { line: 1, text: "window.eval(input);" },
            { line: 2, text: 'return <div dangerouslySetInnerHTML={{ __html: "<b>" + user }} />;' },
          ],
        },
      ]),
    );

    expect(findings.map((finding) => [finding.line, finding.pattern.normalized])).toEqual([
      [1, "eval:call"],
      [2, "dangerouslySetInnerHTML:dynamic-value"],
    ]);
  });

  it("only reviews supported TypeScript and JavaScript file extensions", () => {
    const supported = [
      "src/a.ts",
      "src/a.tsx",
      "src/a.js",
      "src/a.jsx",
      "src/a.mjs",
      "src/a.cjs",
    ];
    const unsupported = [
      "README.md",
      "data.json",
      "scripts/run.pyc",
      "src/App.vue",
      "styles/app.css",
      "src/notes.txt",
    ];
    const files = [
      ...supported.map((path) => ({
        path,
        addedLines: [{ line: 1, text: "eval(input);" }],
      })),
      ...unsupported.map((path) => ({
        path,
        addedLines: [{ line: 1, text: "eval(input); exec(cmd); el.innerHTML = html;" }],
      })),
    ];

    const findings = analyzeDiff(diff(files));

    expect(findings.map((finding) => finding.file)).toEqual([
      "src/a.cjs",
      "src/a.js",
      "src/a.jsx",
      "src/a.mjs",
      "src/a.ts",
      "src/a.tsx",
    ]);
  });

  it("only evaluates added lines and ignores removed-only data", () => {
    const input = {
      files: [
        {
          path: "src/removed.ts",
          addedLines: [],
          removedLines: [{ line: 4, text: "eval(input);" }],
        },
        {
          path: "src/context.ts",
          addedLines: [{ line: 8, text: "const safe = 1;" }],
        },
      ],
    } as unknown as DiffInput;

    expect(analyzeDiff(input)).toEqual([]);
  });

  it("dedupes identical findings per rule, file, pattern and line", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "src/dedupe.ts",
          addedLines: [
            { line: 3, text: "el.innerHTML = a; el.innerHTML = b;" },
            { line: 4, text: "eval(a); eval(b);" },
            { line: 6, text: "exec(cmd);" },
            { line: 6, text: "exec(cmd);" },
          ],
        },
      ]),
    );

    expect(findings.map((finding) => [finding.line, finding.ruleId, finding.pattern.occurrence])).toEqual([
      [3, "js-unsafe-html-sink", 1],
      [4, "js-dynamic-code-execution", 1],
      [6, "js-command-injection", 1],
    ]);
  });

  it("returns deterministic ordering by file, line, rule and pattern", () => {
    const files = [
      {
        path: "src/b.js",
        addedLines: [{ line: 1, text: "el.innerHTML = value;" }],
      },
      {
        path: "src/a.tsx",
        addedLines: [
          { line: 7, text: "eval(input);" },
          { line: 2, text: "exec(cmd); eval(input);" },
        ],
      },
    ];

    const first = analyzeDiff(diff(files));
    const second = analyzeDiff(diff([...files].reverse()));
    const expected = [
      ["src/a.tsx", 2, "js-command-injection"],
      ["src/a.tsx", 2, "js-dynamic-code-execution"],
      ["src/a.tsx", 7, "js-dynamic-code-execution"],
      ["src/b.js", 1, "js-unsafe-html-sink"],
    ];

    expect(first.map((finding) => [finding.file, finding.line, finding.ruleId])).toEqual(expected);
    expect(second).toEqual(first);
  });

  it("assigns stable occurrences per rule, file and normalized pattern", () => {
    const lines = [
      { line: 9, text: "el.innerHTML = b;" },
      { line: 2, text: "eval(input);" },
      { line: 5, text: "el.innerHTML = a;" },
      { line: 7, text: "eval(input);" },
      { line: 3, text: "exec(cmd);" },
    ];

    const first = analyzeDiff(diff([{ path: "src/flow.ts", addedLines: lines }]));
    const second = analyzeDiff(
      diff([{ path: "src/flow.ts", addedLines: [...lines].reverse() }]),
    );

    expect(
      first.map((finding) => [
        finding.line,
        finding.ruleId,
        finding.pattern.normalized,
        finding.pattern.occurrence,
      ]),
    ).toEqual([
      [2, "js-dynamic-code-execution", "eval:call", 1],
      [3, "js-command-injection", "child_process.exec:dynamic-command", 1],
      [5, "js-unsafe-html-sink", "innerHTML:dynamic-value", 1],
      [7, "js-dynamic-code-execution", "eval:call", 2],
      [9, "js-unsafe-html-sink", "innerHTML:dynamic-value", 2],
    ]);
    expect(second).toEqual(first);

    const moved = analyzeDiff(
      diff([{ path: "src/flow.ts", addedLines: [{ line: 12, text: "eval(input);" }] }]),
    );
    expect(moved).toHaveLength(1);
    expect(moved[0]?.pattern).toEqual({
      ruleId: "js-dynamic-code-execution",
      normalized: "eval:call",
      occurrence: 1,
    });
  });

  it("ignores findings inside multi-line block comments and flags code after the closing delimiter", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "src/commented.ts",
          addedLines: [
            { line: 1, text: "/* comments may span added lines" },
            { line: 2, text: "eval(userInput);" },
            { line: 3, text: "exec(cmd); el.innerHTML = html;" },
            { line: 4, text: "*/ eval(afterComment); el.innerHTML = afterHtml;" },
            { line: 5, text: "exec(afterCommand);" },
          ],
        },
      ]),
    );

    expect(
      findings.map((finding) => [finding.line, finding.ruleId, finding.pattern.normalized]),
    ).toEqual([
      [4, "js-dynamic-code-execution", "eval:call"],
      [4, "js-unsafe-html-sink", "innerHTML:dynamic-value"],
      [5, "js-command-injection", "child_process.exec:dynamic-command"],
    ]);
  });

  it("ignores findings inside multi-line template literals and continued strings", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "src/template.ts",
          addedLines: [
            { line: 1, text: "const note = `start" },
            { line: 2, text: "eval(userInput);" },
            { line: 3, text: "exec(cmd); element.innerHTML = html;" },
            { line: 4, text: "`; eval(afterTemplate);" },
            { line: 5, text: 'const text = "continued \\' },
            { line: 6, text: "exec(inString); \\" },
            { line: 7, text: '"; el.innerHTML = afterString;' },
          ],
        },
      ]),
    );

    expect(
      findings.map((finding) => [finding.line, finding.ruleId, finding.pattern.normalized]),
    ).toEqual([
      [4, "js-dynamic-code-execution", "eval:call"],
      [7, "js-unsafe-html-sink", "innerHTML:dynamic-value"],
    ]);
  });

  it("resets multi-line lexical state when added line numbers are non-contiguous", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "src/reset.ts",
          addedLines: [
            { line: 1, text: "/* comment starts" },
            { line: 5, text: "eval(outsideAddedContext);" },
            { line: 9, text: "eval(afterSkippedLines);" },
          ],
        },
      ]),
    );

    expect(findings.map((finding) => [finding.line, finding.ruleId])).toEqual([
      [5, "js-dynamic-code-execution"],
      [9, "js-dynamic-code-execution"],
    ]);
  });

  it("exposes the high-severity rules with canonical in-memory descriptors", () => {
    expect(RULES.map((rule) => rule.id).sort()).toEqual([
      "client-exposed-privileged-credential",
      "js-command-injection",
      "js-dynamic-code-execution",
      "js-unsafe-html-sink",
      "php-command-injection",
      "php-dynamic-code-execution",
      "py-command-injection",
      "py-dynamic-code-execution",
      "sql-excessive-privilege-grant",
      "sql-migration-rls-removal",
      "sql-permissive-rls-policy",
      "sql-security-definer-search-path",
      "sql-table-without-rls",
    ]);
    expect(RULES.every((rule) => rule.severity === "high")).toBe(true);

    const findings = analyzeDiff(
      diff([
        {
          path: "src/all.tsx",
          addedLines: [
            { line: 1, text: "eval(secretUserInput);" },
            { line: 2, text: "execSync(userCommand);" },
            { line: 3, text: "return <div dangerouslySetInnerHTML={{ __html: rawHtml }} />;" },
          ],
        },
      ]),
    );

    expect(findings).toHaveLength(3);
    for (const finding of findings) {
      expect(finding.severity).toBe("high");
      expect(finding.title.length).toBeGreaterThan(0);
      expect(finding.explanation.length).toBeGreaterThan(0);
      expect(finding.impact.length).toBeGreaterThan(0);
      expect("normalizedPattern" in finding).toBe(false);
      expect(finding.pattern.ruleId).toBe(finding.ruleId);
      expect(finding.pattern.normalized).not.toMatch(/secretUserInput|userCommand|rawHtml/);
    }
  });
});
