import type { RuleId } from "./types.js";

const JS_TS_EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"] as const;
const PHP_EXTENSIONS = [".php"] as const;
const PYTHON_EXTENSIONS = [".py"] as const;
const SQL_EXTENSIONS = [".sql"] as const;
const ENV_TEMPLATE_SUFFIXES: ReadonlySet<string> = new Set([
  "example",
  "sample",
  "template",
  "dist",
  "defaults",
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
  if (parts.length <= envIndex + 1) return false;
  const suffix = parts[parts.length - 1];
  return suffix !== undefined && ENV_TEMPLATE_SUFFIXES.has(suffix);
}

export function ruleSupportsPath(ruleId: RuleId, path: string): boolean {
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
