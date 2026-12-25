import { isJsTsPath, isPhpPath, isPythonPath, isSqlPath, isEnvDeclarationPath } from "./file-kinds.js";
import { RULES } from "./rules/index.js";
import type { DiffInput, RuleFinding, RuleId } from "./types.js";

function ruleSupportsPath(ruleId: RuleId, path: string): boolean {
  if (ruleId.startsWith("js-")) return isJsTsPath(path);
  if (ruleId.startsWith("php-")) return isPhpPath(path);
  if (ruleId.startsWith("py-")) return isPythonPath(path);
  if (ruleId.startsWith("sql-")) return isSqlPath(path);
  if (ruleId === "client-exposed-privileged-credential") {
    return (
      isJsTsPath(path) ||
      isPythonPath(path) ||
      isPhpPath(path) ||
      isEnvDeclarationPath(path)
    );
  }
  return false;
}

function compareStrings(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function analyzeDiff(input: DiffInput): readonly RuleFinding[] {
  const seen = new Set<string>();
  const findings: RuleFinding[] = [];

  for (const rule of RULES) {
    const filesForRule = input.files.filter((file) =>
      ruleSupportsPath(rule.id, file.path),
    );
    if (filesForRule.length === 0) continue;

    for (const match of rule.evaluate({ files: filesForRule })) {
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
