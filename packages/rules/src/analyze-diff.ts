import { isJsTsPath, isPhpPath, isSqlPath } from "./file-kinds.js";
import { RULES } from "./rules/index.js";
import type { DiffInput, RuleFinding, RuleId } from "./types.js";

const PHP_RULE_IDS: ReadonlySet<RuleId> = new Set<RuleId>([
  "php-dynamic-code-execution",
  "php-command-injection",
]);

const SQL_RULE_IDS: ReadonlySet<RuleId> = new Set<RuleId>([
  "sql-table-without-rls",
  "sql-permissive-rls-policy",
  "sql-migration-rls-removal",
]);

function compareStrings(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function analyzeDiff(input: DiffInput): readonly RuleFinding[] {
  const jsInput: DiffInput = {
    files: input.files.filter((file) => isJsTsPath(file.path)),
  };
  const phpInput: DiffInput = {
    files: input.files.filter((file) => isPhpPath(file.path)),
  };
  const sqlInput: DiffInput = {
    files: input.files.filter((file) => isSqlPath(file.path)),
  };

  const seen = new Set<string>();
  const findings: RuleFinding[] = [];

  for (const rule of RULES) {
    const scopedInput = SQL_RULE_IDS.has(rule.id)
      ? sqlInput
      : PHP_RULE_IDS.has(rule.id)
        ? phpInput
        : jsInput;
    for (const match of rule.evaluate(scopedInput)) {
      const dedupeKey = [
        match.ruleId,
        match.file,
        match.normalizedPattern,
        String(match.line),
      ].join("\u0000");
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      findings.push({
        ruleId: match.ruleId,
        severity: match.severity,
        title: match.title,
        file: match.file,
        line: match.line,
        explanation: match.explanation,
        impact: match.impact,
        pattern: {
          ruleId: match.ruleId,
          normalized: match.normalizedPattern,
          occurrence: 0,
        },
      });
    }
  }

  findings.sort(
    (a, b) =>
      compareStrings(a.file, b.file) ||
      a.line - b.line ||
      compareStrings(a.ruleId, b.ruleId) ||
      compareStrings(a.pattern.normalized, b.pattern.normalized),
  );

  const occurrences = new Map<string, number>();
  return findings.map((finding) => {
    const occurrenceKey = [finding.ruleId, finding.file, finding.pattern.normalized].join("\u0000");
    const occurrence = (occurrences.get(occurrenceKey) ?? 0) + 1;
    occurrences.set(occurrenceKey, occurrence);
    return {
      ...finding,
      pattern: { ...finding.pattern, occurrence },
    };
  });
}
