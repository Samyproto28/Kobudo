import type { RuleId } from "./types.js";

const JS_TS_EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"] as const;
const PHP_EXTENSIONS = [".php"] as const;
const PYTHON_EXTENSIONS = [".py"] as const;
const SQL_EXTENSIONS = [".sql"] as const;
const ENV_DECLARATION_SUFFIXES: ReadonlySet<string> = new Set([
  "example",
  "sample",
  "template",
  "dist",
  "defaults",
  "production",
  "development",
  "staging",
  "test",
  "testing",
  "preview",
  "qa",
  "prod",
  "dev",
  "ci",
  "uat",
  "demo",
  "sandbox",
  "sbx",
  "beta",
  "alpha",
  "canary",
  "release",
  "stage",
]);

function hasExtension(path: string, extensions: readonly string[]): boolean {
  return extensions.some((extension) => path.endsWith(extension));
}

function basenameOf(path: string): string {
  const separator = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  return path.slice(separator + 1).toLowerCase();
}

export function isJsTsPath(path: string): boolean {
  return hasExtension(path, JS_TS_EXTENSIONS);
}

export function isPhpPath(path: string): boolean {
  return hasExtension(path, PHP_EXTENSIONS);
}

export function isPythonPath(path: string): boolean {
  return hasExtension(path, PYTHON_EXTENSIONS);
}

export function isSqlPath(path: string): boolean {
  return hasExtension(path, SQL_EXTENSIONS);
}

export function isEnvDeclarationPath(path: string): boolean {
  const parts = basenameOf(path).split(".");
  const startsWithDot = parts[0] === "";
  const envIndex = startsWithDot ? 1 : 0;
  if (parts[envIndex] !== "env") return false;
  const suffixes = parts.slice(envIndex + 1);
  if (suffixes.length === 0) return false;
  if (suffixes.includes("local")) return false;
  const suffix = suffixes[suffixes.length - 1];
  return suffix !== undefined && ENV_DECLARATION_SUFFIXES.has(suffix);
}

export type RuleInputKind = "js-ts" | "php" | "python" | "sql" | "env-declaration";

const INPUT_KIND_MATCHERS: Readonly<Record<RuleInputKind, (path: string) => boolean>> = {
  "js-ts": isJsTsPath,
  php: isPhpPath,
  python: isPythonPath,
  sql: isSqlPath,
  "env-declaration": isEnvDeclarationPath,
};

export const RULE_INPUT_KINDS: Readonly<Record<RuleId, readonly RuleInputKind[]>> = {
  "js-dynamic-code-execution": ["js-ts"],
  "js-command-injection": ["js-ts"],
  "js-unsafe-html-sink": ["js-ts"],
  "php-dynamic-code-execution": ["php"],
  "php-command-injection": ["php"],
  "py-dynamic-code-execution": ["python"],
  "py-command-injection": ["python"],
  "sql-table-without-rls": ["sql"],
  "sql-permissive-rls-policy": ["sql"],
  "sql-excessive-privilege-grant": ["sql"],
  "sql-security-definer-search-path": ["sql"],
  "sql-migration-rls-removal": ["sql"],
  "client-exposed-privileged-credential": [
    "js-ts",
    "python",
    "php",
    "env-declaration",
  ],
};

export function ruleSupportsPath(ruleId: RuleId, path: string): boolean {
  return RULE_INPUT_KINDS[ruleId].some((kind) => INPUT_KIND_MATCHERS[kind](path));
}
