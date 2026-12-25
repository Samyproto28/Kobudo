import { describe, expect, it } from "vitest";
import { analyzeDiff, RULES, type DiffInput, type RuleId } from "../src/index.js";

function pyDiff(
  lines: readonly string[],
  path = "scripts/app.py",
  firstLine = 1,
): DiffInput {
  return {
    files: [
      {
        path,
        addedLines: lines.map((text, index) => ({ line: firstLine + index, text })),
      },
    ],
  };
}

function projection(findings: ReturnType<typeof analyzeDiff>) {
  return findings.map((finding) => ({
    ruleId: finding.ruleId,
    file: finding.file,
    line: finding.line,
    severity: finding.severity,
    normalized: finding.pattern.normalized,
    occurrence: finding.pattern.occurrence,
  }));
}

describe("py-dynamic-code-execution", () => {
  it("flags added builtin eval, exec and compile calls with canonical descriptors", () => {
    const findings = analyzeDiff(
      pyDiff([
        "result = eval(expression)",
        "exec(payload)",
        'compiled = compile(source, "<string>", "exec")',
        "builtins.eval(expression)",
      ]),
    );

    expect(projection(findings)).toEqual([
      {
        ruleId: "py-dynamic-code-execution",
        file: "scripts/app.py",
        line: 1,
        severity: "high",
        normalized: "py:eval:call",
        occurrence: 1,
      },
      {
        ruleId: "py-dynamic-code-execution",
        file: "scripts/app.py",
        line: 2,
        severity: "high",
        normalized: "py:exec:call",
        occurrence: 1,
      },
      {
        ruleId: "py-dynamic-code-execution",
        file: "scripts/app.py",
        line: 3,
        severity: "high",
        normalized: "py:compile:call",
        occurrence: 1,
      },
      {
        ruleId: "py-dynamic-code-execution",
        file: "scripts/app.py",
        line: 4,
        severity: "high",
        normalized: "py:eval:call",
        occurrence: 2,
      },
    ]);
    expect(findings.every((finding) => finding.title.length > 0)).toBe(true);
    expect(findings.every((finding) => finding.explanation.length > 0)).toBe(true);
    expect(findings.every((finding) => finding.impact.length > 0)).toBe(true);
    expect(
      findings.every(
        (finding) =>
          finding.pattern.normalized === "py:eval:call" ||
          finding.pattern.normalized === "py:exec:call" ||
          finding.pattern.normalized === "py:compile:call",
      ),
    ).toBe(true);
  });

  it("flags complete calls that span contiguous added lines", () => {
    const findings = analyzeDiff(
      pyDiff(["result = eval(", "    expression,", "    globals_map,", ")"]),
    );

    expect(projection(findings)).toEqual([
      {
        ruleId: "py-dynamic-code-execution",
        file: "scripts/app.py",
        line: 1,
        severity: "high",
        normalized: "py:eval:call",
        occurrence: 1,
      },
    ]);
  });

  it("ignores comments, strings, docstrings, homonym methods and definitions", () => {
    const findings = analyzeDiff(
      pyDiff([
        "# eval(expression) exec(payload) compile(source)",
        'const note = "eval(expression)"',
        "other = 'exec(payload)'",
        '"""',
        "eval(expression)",
        "exec(payload)",
        "compile(source)",
        '"""',
        'pattern = re.compile("^a+$")',
        "model.eval()",
        "state = model.compile()",
        "def exec(payload):",
        "const evaluate = eval",
        "result = evaluate(expression)",
        "value = object.eval(expression)",
        "unknown = library.eval(expression)",
      ]),
    );

    expect(findings).toEqual([]);
  });

  it("ignores prefixed strings, escapes and line continuations inside strings", () => {
    const findings = analyzeDiff(
      pyDiff([
        'text = "escaped \\" eval(x) still string"', // 1
        'raw = r"eval(exec(compile(x)))"', // 2
        'upper = RF"""os.system(command)', // 3
        "eval(stillString)", // 4
        '"""', // 5
        "bytes_value = b'exec(payload)'", // 6
        "result = eval \\", // 7
        "(user_input)", // 8
        'url = "https://example#eval(inString)"', // 9
        'other = "start \\', // 10
        'eval(ignoredContinuation) still string"', // 11
        "eval(nextCall)", // 12
      ]),
    );

    expect(projection(findings)).toEqual([
      {
        ruleId: "py-dynamic-code-execution",
        file: "scripts/app.py",
        line: 7,
        severity: "high",
        normalized: "py:eval:call",
        occurrence: 1,
      },
      {
        ruleId: "py-dynamic-code-execution",
        file: "scripts/app.py",
        line: 12,
        severity: "high",
        normalized: "py:eval:call",
        occurrence: 2,
      },
    ]);
  });

  it("ignores a call truncated by a line-number gap and resets multiline string state", () => {
    const findings = analyzeDiff({
      files: [
        {
          path: "scripts/gapped.py",
          addedLines: [
            { line: 1, text: 'doc = """start' },
            { line: 2, text: "eval(hiddenInString)" },
            { line: 5, text: "eval(visibleAfterGap)" },
            { line: 9, text: "result = eval(truncated" },
            { line: 13, text: ")" },
          ],
        },
      ],
    });

    expect(projection(findings)).toEqual([
      {
        ruleId: "py-dynamic-code-execution",
        file: "scripts/gapped.py",
        line: 5,
        severity: "high",
        normalized: "py:eval:call",
        occurrence: 1,
      },
    ]);
  });
});

describe("py-command-injection", () => {
  it("flags os.system, os.popen and subprocess calls with shell=True and a non-literal command", () => {
    const findings = analyzeDiff(
      pyDiff([
        "os.system(command)",
        'os.popen(f"ls {directory}")',
        "subprocess.run(command, shell=True)",
        "subprocess.Popen(cmd, shell=True)",
        'subprocess.call("ls " + target, shell=True)',
        'subprocess.check_call("echo {}".format(value), shell=True)',
        "subprocess.check_output(build_args(), shell=True)",
        "subprocess.run(args=command, shell=True)",
        'subprocess.run(["ls", name], shell=True)',
      ]),
    );

    expect(projection(findings)).toEqual([
      {
        ruleId: "py-command-injection",
        file: "scripts/app.py",
        line: 1,
        severity: "high",
        normalized: "py:os.system:dynamic-command",
        occurrence: 1,
      },
      {
        ruleId: "py-command-injection",
        file: "scripts/app.py",
        line: 2,
        severity: "high",
        normalized: "py:os.popen:dynamic-command",
        occurrence: 1,
      },
      {
        ruleId: "py-command-injection",
        file: "scripts/app.py",
        line: 3,
        severity: "high",
        normalized: "py:subprocess.run:dynamic-command",
        occurrence: 1,
      },
      {
        ruleId: "py-command-injection",
        file: "scripts/app.py",
        line: 4,
        severity: "high",
        normalized: "py:subprocess.Popen:dynamic-command",
        occurrence: 1,
      },
      {
        ruleId: "py-command-injection",
        file: "scripts/app.py",
        line: 5,
        severity: "high",
        normalized: "py:subprocess.call:dynamic-command",
        occurrence: 1,
      },
      {
        ruleId: "py-command-injection",
        file: "scripts/app.py",
        line: 6,
        severity: "high",
        normalized: "py:subprocess.check_call:dynamic-command",
        occurrence: 1,
      },
      {
        ruleId: "py-command-injection",
        file: "scripts/app.py",
        line: 7,
        severity: "high",
        normalized: "py:subprocess.check_output:dynamic-command",
        occurrence: 1,
      },
      {
        ruleId: "py-command-injection",
        file: "scripts/app.py",
        line: 8,
        severity: "high",
        normalized: "py:subprocess.run:dynamic-command",
        occurrence: 2,
      },
      {
        ruleId: "py-command-injection",
        file: "scripts/app.py",
        line: 9,
        severity: "high",
        normalized: "py:subprocess.run:dynamic-command",
        occurrence: 3,
      },
    ]);
    expect(
      findings.every(
        (finding) =>
          !finding.pattern.normalized.includes("command") ||
          finding.pattern.normalized.endsWith(":dynamic-command"),
      ),
    ).toBe(true);
  });

  it("flags multiline subprocess and os.system calls across contiguous added lines", () => {
    const findings = analyzeDiff(
      pyDiff([
        "subprocess.run(",
        "    build_command(),",
        "    shell=True,",
        ")",
        "os.system(",
        "    build_command()",
        ")",
      ]),
    );

    expect(projection(findings)).toEqual([
      {
        ruleId: "py-command-injection",
        file: "scripts/app.py",
        line: 1,
        severity: "high",
        normalized: "py:subprocess.run:dynamic-command",
        occurrence: 1,
      },
      {
        ruleId: "py-command-injection",
        file: "scripts/app.py",
        line: 5,
        severity: "high",
        normalized: "py:os.system:dynamic-command",
        occurrence: 1,
      },
    ]);
  });

  it("ignores literal commands, shell=False lists, comments, strings and unrelated methods", () => {
    const findings = analyzeDiff(
      pyDiff([
        'os.system("ls -la")',
        "os.popen('echo ok')",
        'os.popen("echo ok")',
        'subprocess.run("echo ok", shell=True)',
        'subprocess.run(["ls", "-l"], shell=True)',
        'subprocess.Popen(("ls", "-l"), shell=True)',
        'subprocess.run(["ls", "-l"], shell=False)',
        "subprocess.run(command, shell=False)",
        "subprocess.run(command)",
        "subprocess.run(command, shell=use_shell)",
        "subprocess.run(command, check=True)",
        "os.remove(command)",
        "os.walk(command)",
        "os.getcwd()",
        "wrapper.subprocess.run(command, shell=True)",
        "self.os.system(command)",
        "other.system(command)",
        "subprocess.PIPE",
        'text = "os.system(command)"',
        "# subprocess.run(command, shell=True)",
        "def system(value):",
        '    """subprocess.run(command, shell=True) os.system(command)"""',
        "    return value",
      ]),
    );

    expect(findings).toEqual([]);
  });

  it("ignores truncated calls and resets state at added-line gaps", () => {
    const findings = analyzeDiff({
      files: [
        {
          path: "scripts/gapped.py",
          addedLines: [
            { line: 1, text: "subprocess.run(command," },
            { line: 2, text: "    shell=True," },
            { line: 6, text: "    shell=True)" },
            { line: 9, text: "os.system(" },
            { line: 10, text: "    command" },
            { line: 15, text: ")" },
            { line: 18, text: "os.system(command)" },
          ],
        },
      ],
    });

    expect(projection(findings)).toEqual([
      {
        ruleId: "py-command-injection",
        file: "scripts/gapped.py",
        line: 18,
        severity: "high",
        normalized: "py:os.system:dynamic-command",
        occurrence: 1,
      },
    ]);
  });

  it("keeps canonical descriptors free of raw arguments and identifiers", () => {
    const secretArgument = "verySecretDynamicArgument";
    const findings = analyzeDiff(
      pyDiff([
        `os.system(${secretArgument})`,
        `subprocess.run(build_${secretArgument}(), shell=True)`,
      ]),
    );

    expect(findings).toHaveLength(2);
    for (const finding of findings) {
      expect(finding.pattern.normalized).not.toContain(secretArgument);
      expect(finding.explanation).not.toContain(secretArgument);
      expect(finding.impact).not.toContain(secretArgument);
      expect(JSON.stringify(finding)).not.toContain(secretArgument);
    }
  });
});

describe("py-command-injection imported command functions", () => {
  it("flags imported subprocess and os command functions and aliases with canonical descriptors", () => {
    const findings = analyzeDiff(
      pyDiff([
        "from subprocess import run",
        "from os import system as run_system",
        "from subprocess import Popen as P, call as invoke, check_call, check_output",
        "from os import popen",
        "run(command, shell=True)",
        "run_system(command)",
        "P(command, shell=True)",
        "invoke(command, shell=True)",
        "check_call(command, shell=True)",
        "check_output(command, shell=True)",
        "popen(command)",
        "run(",
        "    build_command(),",
        "    shell=True,",
        ")",
      ]),
    );

    expect(projection(findings)).toEqual([
      {
        ruleId: "py-command-injection",
        file: "scripts/app.py",
        line: 5,
        severity: "high",
        normalized: "py:subprocess.run:dynamic-command",
        occurrence: 1,
      },
      {
        ruleId: "py-command-injection",
        file: "scripts/app.py",
        line: 6,
        severity: "high",
        normalized: "py:os.system:dynamic-command",
        occurrence: 1,
      },
      {
        ruleId: "py-command-injection",
        file: "scripts/app.py",
        line: 7,
        severity: "high",
        normalized: "py:subprocess.Popen:dynamic-command",
        occurrence: 1,
      },
      {
        ruleId: "py-command-injection",
        file: "scripts/app.py",
        line: 8,
        severity: "high",
        normalized: "py:subprocess.call:dynamic-command",
        occurrence: 1,
      },
      {
        ruleId: "py-command-injection",
        file: "scripts/app.py",
        line: 9,
        severity: "high",
        normalized: "py:subprocess.check_call:dynamic-command",
        occurrence: 1,
      },
      {
        ruleId: "py-command-injection",
        file: "scripts/app.py",
        line: 10,
        severity: "high",
        normalized: "py:subprocess.check_output:dynamic-command",
        occurrence: 1,
      },
      {
        ruleId: "py-command-injection",
        file: "scripts/app.py",
        line: 11,
        severity: "high",
        normalized: "py:os.popen:dynamic-command",
        occurrence: 1,
      },
      {
        ruleId: "py-command-injection",
        file: "scripts/app.py",
        line: 12,
        severity: "high",
        normalized: "py:subprocess.run:dynamic-command",
        occurrence: 2,
      },
    ]);
  });

  it("handles parenthesized multiline imports", () => {
    const findings = analyzeDiff(
      pyDiff([
        "from subprocess import (",
        "    run as run_command,",
        "    Popen,",
        ")",
        "run_command(cmd, shell=True)",
        "Popen(cmd, shell=True)",
      ]),
    );

    expect(
      projection(findings).map((finding) => [finding.line, finding.normalized]),
    ).toEqual([
      [5, "py:subprocess.run:dynamic-command"],
      [6, "py:subprocess.Popen:dynamic-command"],
    ]);
  });

  it("ignores unimported, other-module, member, shadowed, literal or out-of-order calls", () => {
    const findings = analyzeDiff(
      pyDiff([
        "run(command, shell=True)",
        "system(command)",
        "from other import run",
        "run(command, shell=True)",
        "from mypkg.subprocess import run",
        "run(command, shell=True)",
        "from subprocess import run",
        "def run(cmd, shell=True):",
        "    return cmd",
        "run(command, shell=True)",
        "from os import system",
        "def system(cmd):",
        "    return cmd",
        "system(command)",
        "from subprocess import call",
        'call("ls -la", shell=True)',
        "from subprocess import Popen",
        "Popen(command)",
        "from os import popen",
        'popen("echo ok")',
        "from subprocess import check_call",
        "obj.check_call(command, shell=True)",
        "from os import popen as popen_alias",
        "x = popen_alias",
        "from subprocess import run as run_assigned",
        "run_assigned = helper",
        "run_assigned(command, shell=True)",
        "run_before_import(command, shell=True)",
        "from subprocess import run as run_before_import",
      ]),
    );

    expect(findings).toEqual([]);
  });

  it("resets import tracking at added-line gaps", () => {
    const findings = analyzeDiff({
      files: [
        {
          path: "scripts/gapped_imports.py",
          addedLines: [
            { line: 1, text: "from subprocess import run" },
            { line: 5, text: "run(command, shell=True)" },
            { line: 9, text: "from os import system" },
            { line: 10, text: "system(command)" },
          ],
        },
      ],
    });

    expect(
      projection(findings).map((finding) => [finding.line, finding.normalized]),
    ).toEqual([[10, "py:os.system:dynamic-command"]]);
  });
});

describe("Python rule dispatch and integration with analyzeDiff", () => {
  it("exposes the registered JS, PHP, Python and SQL rules as high severity", () => {
    expect(RULES.map((rule) => rule.id).sort()).toEqual(
      [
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
      ].sort(),
    );
    expect(RULES.every((rule) => rule.severity === "high")).toBe(true);
  });

  it("runs only Python rules on .py files and preserves JS rule isolation", () => {
    const findings = analyzeDiff({
      files: [
        {
          path: "scripts/mixed.py",
          addedLines: [
            { line: 1, text: "eval(payload)" },
            { line: 2, text: "exec(payload)" },
            { line: 3, text: "el.innerHTML = html;" },
            { line: 4, text: "child_process.execSync(command);" },
            { line: 5, text: "os.system(command)" },
          ],
        },
        {
          path: "src/mixed.ts",
          addedLines: [
            { line: 1, text: "eval(input);" },
            { line: 2, text: "os.system(command);" },
            { line: 3, text: "subprocess.run(command, shell=True);" },
          ],
        },
        {
          path: "scripts/ignored.php",
          addedLines: [{ line: 1, text: "eval($x); os.system($cmd);" }],
        },
        {
          path: "scripts/ignored.pyc",
          addedLines: [{ line: 1, text: "eval(payload)" }],
        },
      ],
    });

    const pyFindings = findings.filter((finding) => finding.ruleId.startsWith("py-"));
    const jsFindings = findings.filter((finding) => finding.ruleId.startsWith("js-"));

    expect(projection(jsFindings)).toEqual([
      {
        ruleId: "js-dynamic-code-execution",
        file: "src/mixed.ts",
        line: 1,
        severity: "high",
        normalized: "eval:call",
        occurrence: 1,
      },
    ]);
    expect(projection(pyFindings)).toEqual([
      {
        ruleId: "py-dynamic-code-execution",
        file: "scripts/mixed.py",
        line: 1,
        severity: "high",
        normalized: "py:eval:call",
        occurrence: 1,
      },
      {
        ruleId: "py-dynamic-code-execution",
        file: "scripts/mixed.py",
        line: 2,
        severity: "high",
        normalized: "py:exec:call",
        occurrence: 1,
      },
      {
        ruleId: "py-command-injection",
        file: "scripts/mixed.py",
        line: 5,
        severity: "high",
        normalized: "py:os.system:dynamic-command",
        occurrence: 1,
      },
    ]);
    expect(
      findings
        .filter((finding) => finding.file.endsWith(".php"))
        .every((finding) => finding.ruleId.startsWith("php-")),
    ).toBe(true);
    expect(findings.some((finding) => finding.file.endsWith(".pyc"))).toBe(false);
  });

  it("dedupes identical patterns per line and assigns stable occurrences across files", () => {
    const lines = [
      { line: 7, text: "eval(payload); eval(payload)" },
      { line: 3, text: "os.system(command)" },
      { line: 9, text: "os.system(other_command)" },
      { line: 9, text: "os.system(other_command)" },
      { line: 4, text: "eval(payload)" },
    ];
    const first = analyzeDiff({
      files: [{ path: "scripts/flow.py", addedLines: lines }],
    });
    const second = analyzeDiff({
      files: [
        {
          path: "scripts/flow.py",
          addedLines: [...lines].reverse(),
        },
      ],
    });

    expect(projection(first)).toEqual([
      {
        ruleId: "py-command-injection",
        file: "scripts/flow.py",
        line: 3,
        severity: "high",
        normalized: "py:os.system:dynamic-command",
        occurrence: 1,
      },
      {
        ruleId: "py-dynamic-code-execution",
        file: "scripts/flow.py",
        line: 4,
        severity: "high",
        normalized: "py:eval:call",
        occurrence: 1,
      },
      {
        ruleId: "py-dynamic-code-execution",
        file: "scripts/flow.py",
        line: 7,
        severity: "high",
        normalized: "py:eval:call",
        occurrence: 2,
      },
      {
        ruleId: "py-command-injection",
        file: "scripts/flow.py",
        line: 9,
        severity: "high",
        normalized: "py:os.system:dynamic-command",
        occurrence: 2,
      },
    ]);
    expect(second).toEqual(first);
  });

  it("keeps RuleId literals typed for the Python rules", () => {
    const ids: readonly RuleId[] = [
      "py-dynamic-code-execution",
      "py-command-injection",
    ];
    expect(ids).toHaveLength(2);
  });
});
