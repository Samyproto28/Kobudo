import { RULES } from "./rules/index.js";
import type { DiffInput, RuleFinding, RuleId } from "./types.js";

const JS_TS_EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"] as const;
const PHP_EXTENSIONS = [".php"] as const;

function extensionsForRule(ruleId: RuleId): readonly string[] {
  switch (ruleId) {
    case "js-dynamic-code-execution":
    case "js-command-injection":
    case "js-unsafe-html-sink":
      return JS_TS_EXTENSIONS;
    case "php-dynamic-code-execution":
    case "php-command-injection":
      return PHP_EXTENSIONS;
  }
}

function supportsPath(path: string, extensions: readonly string[]): boolean {
  return extensions.some((extension) => path.endsWith(extension));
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
    const extensions = extensionsForRule(rule.id);
    const supportedInput: DiffInput = {
      files: input.files.filter((file) => supportsPath(file.path, extensions)),
    };

    for (const match of rule.evaluate(supportedInput)) {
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
