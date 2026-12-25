import { describe, expect, it } from "vitest";
import { analyzeDiff, type DiffInput } from "../src/index.js";
import { pythonNegativeDiff, pythonPositiveDiff } from "./python-fixtures.js";

function golden(findings: ReturnType<typeof analyzeDiff>) {
  return findings.map((finding) => ({
    ruleId: finding.ruleId,
    file: finding.file,
    line: finding.line,
    severity: finding.severity,
    pattern: {
      ruleId: finding.pattern.ruleId,
      normalized: finding.pattern.normalized,
      occurrence: finding.pattern.occurrence,
    },
  }));
}

function reverseInput(input: DiffInput): DiffInput {
  return {
    files: [...input.files].reverse().map((file) => ({
      path: file.path,
      addedLines: [...file.addedLines].reverse(),
    })),
  };
}

describe("Python rules golden approval", () => {
  it("produces the approved deterministic findings for the positive Python fixture", () => {
    const expected = [
      {
        ruleId: "py-command-injection",
        file: "scripts/deploy.py",
        line: 5,
        severity: "high",
        pattern: {
          ruleId: "py-command-injection",
          normalized: "py:os.system:dynamic-command",
          occurrence: 1,
        },
      },
      {
        ruleId: "py-command-injection",
        file: "scripts/deploy.py",
        line: 6,
        severity: "high",
        pattern: {
          ruleId: "py-command-injection",
          normalized: "py:subprocess.run:dynamic-command",
          occurrence: 1,
        },
      },
      {
        ruleId: "py-dynamic-code-execution",
        file: "scripts/deploy.py",
        line: 9,
        severity: "high",
        pattern: {
          ruleId: "py-dynamic-code-execution",
          normalized: "py:eval:call",
          occurrence: 1,
        },
      },
      {
        ruleId: "py-dynamic-code-execution",
        file: "scripts/deploy.py",
        line: 10,
        severity: "high",
        pattern: {
          ruleId: "py-dynamic-code-execution",
          normalized: "py:exec:call",
          occurrence: 1,
        },
      },
      {
        ruleId: "py-dynamic-code-execution",
        file: "scripts/deploy.py",
        line: 11,
        severity: "high",
        pattern: {
          ruleId: "py-dynamic-code-execution",
          normalized: "py:compile:call",
          occurrence: 1,
        },
      },
      {
        ruleId: "py-command-injection",
        file: "scripts/multiline.py",
        line: 1,
        severity: "high",
        pattern: {
          ruleId: "py-command-injection",
          normalized: "py:subprocess.run:dynamic-command",
          occurrence: 1,
        },
      },
      {
        ruleId: "py-command-injection",
        file: "scripts/multiline.py",
        line: 5,
        severity: "high",
        pattern: {
          ruleId: "py-command-injection",
          normalized: "py:os.popen:dynamic-command",
          occurrence: 1,
        },
      },
    ];

    const first = analyzeDiff(pythonPositiveDiff);
    const second = analyzeDiff(reverseInput(pythonPositiveDiff));

    expect(golden(first)).toEqual(expected);
    expect(second).toEqual(first);
    expect(JSON.stringify(first)).not.toMatch(/target|directory|build_command|build_args/);
  });

  it("produces no findings for the negative Python fixture", () => {
    expect(analyzeDiff(pythonNegativeDiff)).toEqual([]);
  });
});
