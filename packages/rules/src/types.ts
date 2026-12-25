export type Severity = "high" | "medium" | "low";

export type RuleId =
  | "js-dynamic-code-execution"
  | "js-command-injection"
  | "js-unsafe-html-sink"
  | "php-dynamic-code-execution"
  | "php-command-injection"
  | "py-dynamic-code-execution"
  | "py-command-injection"
  | "sql-table-without-rls"
  | "sql-permissive-rls-policy"
  | "sql-excessive-privilege-grant"
  | "sql-security-definer-search-path"
  | "sql-migration-rls-removal"
  | "client-exposed-privileged-credential";

export interface AddedLine {
  readonly line: number;
  readonly text: string;
}

export interface DiffFileInput {
  readonly path: string;
  readonly addedLines: readonly AddedLine[];
}

export interface DiffInput {
  readonly files: readonly DiffFileInput[];
}

export interface RuleMatch {
  readonly ruleId: RuleId;
  readonly severity: Severity;
  readonly title: string;
  readonly file: string;
  readonly line: number;
  readonly explanation: string;
  readonly impact: string;
  readonly normalizedPattern: string;
}

export interface PatternDescriptor {
  readonly ruleId: RuleId;
  readonly normalized: string;
  readonly occurrence: number;
}

export interface RuleFinding extends Omit<RuleMatch, "normalizedPattern"> {
  readonly pattern: PatternDescriptor;
}

export interface Rule {
  readonly id: RuleId;
  readonly severity: Severity;
  evaluate(input: DiffInput): readonly RuleMatch[];
}
