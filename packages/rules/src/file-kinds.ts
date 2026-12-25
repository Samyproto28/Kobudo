const JS_TS_EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"] as const;
const PHP_EXTENSIONS = [".php"] as const;
const PYTHON_EXTENSIONS = [".py"] as const;
const SQL_EXTENSIONS = [".sql"] as const;

function hasExtension(path: string, extensions: readonly string[]): boolean {
  return extensions.some((extension) => path.endsWith(extension));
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
