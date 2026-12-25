import type { RuleMatch } from "../types.js";

export type SensitiveKind = "service-role" | "connection-string";
export type CredentialSurface = "env" | "code";

export interface EnvDeclaration {
  readonly name: string;
  readonly value: string;
}

const PUBLIC_ENV_PREFIXES = ["NEXT_PUBLIC_", "VITE_"] as const;
const CONNECTION_SCHEMES = ["postgres://", "postgresql://"] as const;
const SERVICE_ROLE_MARKER = "service_role";

const DESCRIPTORS: Readonly<Record<CredentialSurface, Readonly<Record<SensitiveKind, string>>>> = {
  env: {
    "service-role": "client:env:service-role",
    "connection-string": "client:env:connection-string",
  },
  code: {
    "service-role": "client:code:service-role",
    "connection-string": "client:code:connection-string",
  },
};

const TITLES: Readonly<Record<SensitiveKind, string>> = {
  "service-role": "Credencial privilegiada expuesta en cliente",
  "connection-string": "Connection string expuesta en cliente",
};

const EXPLANATIONS: Readonly<Record<CredentialSurface, Readonly<Record<SensitiveKind, string>>>> = {
  env: {
    "service-role": "El diff agrega una declaración de entorno público que expone una credencial privilegiada de servicio.",
    "connection-string":
      "El diff agrega una declaración de entorno público que expone una connection string de base de datos.",
  },
  code: {
    "service-role": "El diff agrega código cliente que expone una credencial privilegiada de servicio.",
    "connection-string":
      "El diff agrega código cliente que expone una connection string de base de datos.",
  },
};

const IMPACTS: Readonly<Record<CredentialSurface, Readonly<Record<SensitiveKind, string>>>> = {
  env: {
    "service-role":
      "La credencial privilegiada queda disponible para cualquier persona que pueda leer la configuración pública del cliente.",
    "connection-string":
      "La connection string queda disponible para cualquier persona que pueda leer la configuración pública del cliente y permite acceder a la base de datos.",
  },
  code: {
    "service-role":
      "La credencial privilegiada puede quedar disponible en el navegador y usarse para acceder al servicio con permisos privilegiados.",
    "connection-string":
      "La connection string puede quedar disponible en el navegador y permitir el acceso directo a la base de datos.",
  },
};

function hasWord(words: readonly string[], word: string): boolean {
  return words.includes(word);
}

function isPrivilegedCredentialName(words: readonly string[]): boolean {
  if (
    hasWord(words, "SERVICE") &&
    (hasWord(words, "ROLE") ||
      hasWord(words, "KEY") ||
      hasWord(words, "SECRET") ||
      hasWord(words, "TOKEN") ||
      hasWord(words, "ACCOUNT") ||
      hasWord(words, "CREDENTIAL"))
  ) {
    return true;
  }
  if (hasWord(words, "SECRET") || hasWord(words, "PRIVILEGED")) return true;
  if (hasWord(words, "PRIVATE") && hasWord(words, "KEY")) return true;
  if (
    hasWord(words, "ADMIN") &&
    (hasWord(words, "KEY") ||
      hasWord(words, "TOKEN") ||
      hasWord(words, "SECRET") ||
      hasWord(words, "PASSWORD"))
  ) {
    return true;
  }
  if (
    hasWord(words, "MASTER") &&
    (hasWord(words, "KEY") ||
      hasWord(words, "TOKEN") ||
      hasWord(words, "SECRET") ||
      hasWord(words, "PASSWORD"))
  ) {
    return true;
  }
  if (hasWord(words, "ACCESS") && hasWord(words, "KEY")) return true;
  return words.length > 0 && words[words.length - 1] === "PASSWORD";
}

function isConnectionName(words: readonly string[]): boolean {
  if (
    hasWord(words, "CONNECTION") &&
    (hasWord(words, "STRING") ||
      hasWord(words, "URL") ||
      hasWord(words, "URI") ||
      hasWord(words, "DSN"))
  ) {
    return true;
  }
  if (hasWord(words, "DSN")) return true;
  const databaseWord =
    hasWord(words, "DATABASE") ||
    hasWord(words, "DB") ||
    hasWord(words, "POSTGRES") ||
    hasWord(words, "POSTGRESQL") ||
    hasWord(words, "PG");
  const locationWord =
    hasWord(words, "URL") ||
    hasWord(words, "URI") ||
    hasWord(words, "DSN") ||
    hasWord(words, "CONNECTION");
  return databaseWord && locationWord;
}

function classifyEnvName(name: string): SensitiveKind | undefined {
  const words = name
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter((word) => word.length > 0);
  if (isPrivilegedCredentialName(words)) return "service-role";
  if (isConnectionName(words)) return "connection-string";
  return undefined;
}

export function isPublicEnvName(name: string): boolean {
  return PUBLIC_ENV_PREFIXES.some((prefix) => name.startsWith(prefix));
}

export function classifyPublicEnvName(name: string): SensitiveKind | undefined {
  if (!isPublicEnvName(name)) return undefined;
  return classifyEnvName(name);
}

function isSchemeBoundary(text: string, index: number): boolean {
  if (index <= 0) return true;
  const code = text.charCodeAt(index - 1);
  const isLower = code >= 97 && code <= 122;
  const isUpper = code >= 65 && code <= 90;
  const isDigit = code >= 48 && code <= 57;
  const isPlus = code === 43;
  const isDash = code === 45;
  const isDot = code === 46;
  return !(isLower || isUpper || isDigit || isPlus || isDash || isDot);
}

export function containsConnectionString(text: string): boolean {
  const lowered = text.toLowerCase();
  for (const scheme of CONNECTION_SCHEMES) {
    let from = 0;
    while (from < lowered.length) {
      const index = lowered.indexOf(scheme, from);
      if (index === -1) break;
      if (isSchemeBoundary(lowered, index)) return true;
      from = index + 1;
    }
  }
  return false;
}

export function containsServiceRoleMarker(text: string): boolean {
  return text.includes(SERVICE_ROLE_MARKER);
}

export function stripQuotedLiteral(text: string): string {
  if (text.length >= 2) {
    const first = text.charAt(0);
    const last = text.charAt(text.length - 1);
    if ((first === "'" || first === '"' || first === "`") && last === first) {
      return text.slice(1, -1);
    }
  }
  return text;
}

export function pythonStringContent(text: string): string {
  let quoteIndex = 0;
  while (quoteIndex < text.length) {
    const ch = text.charAt(quoteIndex);
    if (ch === "'" || ch === '"') break;
    quoteIndex++;
  }
  if (quoteIndex >= text.length) return text;
  const quote = text.charAt(quoteIndex);
  if (text.charAt(quoteIndex + 1) === quote && text.charAt(quoteIndex + 2) === quote) {
    let end = text.length;
    if (end >= quoteIndex + 6 && text.slice(end - 3) === quote + quote + quote) {
      end -= 3;
    }
    return text.slice(quoteIndex + 3, end);
  }
  let end = text.length;
  if (end > quoteIndex + 1 && text.charAt(end - 1) === quote) end -= 1;
  return text.slice(quoteIndex + 1, end);
}

function isEnvName(name: string): boolean {
  if (name.length === 0) return false;
  const first = name.charCodeAt(0);
  const firstIsLetter = (first >= 65 && first <= 90) || (first >= 97 && first <= 122);
  if (!firstIsLetter && first !== 95) return false;
  for (let index = 1; index < name.length; index++) {
    const code = name.charCodeAt(index);
    const isLetter = (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
    const isDigit = code >= 48 && code <= 57;
    if (!isLetter && !isDigit && code !== 95) return false;
  }
  return true;
}

function parseEnvValue(raw: string): string {
  const quote = raw.charAt(0);
  if (quote === '"' || quote === "'") {
    let index = 1;
    let content = "";
    while (index < raw.length) {
      const ch = raw.charAt(index);
      if (ch === "\\" && index + 1 < raw.length) {
        content += raw.charAt(index + 1);
        index += 2;
        continue;
      }
      if (ch === quote) break;
      content += ch;
      index++;
    }
    return content;
  }
  for (let index = 0; index < raw.length; index++) {
    const ch = raw.charAt(index);
    if (ch === "#") {
      const previous = index > 0 ? raw.charAt(index - 1) : " ";
      if (previous === " " || previous === "\t") return raw.slice(0, index).trim();
    }
  }
  return raw.trim();
}

export function parseEnvDeclaration(text: string): EnvDeclaration | undefined {
  const trimmed = text.trim();
  if (trimmed.length === 0 || trimmed.startsWith("#")) return undefined;
  const assignment =
    trimmed.startsWith("export ") || trimmed.startsWith("export\t")
      ? trimmed.slice("export".length).trimStart()
      : trimmed;
  const equalsIndex = assignment.indexOf("=");
  if (equalsIndex <= 0) return undefined;
  const name = assignment.slice(0, equalsIndex).trim();
  if (!isEnvName(name)) return undefined;
  return { name, value: parseEnvValue(assignment.slice(equalsIndex + 1).trim()) };
}

export function matchFor(
  file: string,
  line: number,
  surface: CredentialSurface,
  kind: SensitiveKind,
): RuleMatch {
  return {
    ruleId: "client-exposed-privileged-credential",
    severity: "high",
    title: TITLES[kind],
    file,
    line,
    explanation: EXPLANATIONS[surface][kind],
    impact: IMPACTS[surface][kind],
    normalizedPattern: DESCRIPTORS[surface][kind],
  };
}

export function pushLiteralMatches(
  matches: RuleMatch[],
  file: string,
  line: number,
  text: string,
): void {
  if (containsConnectionString(text)) {
    matches.push(matchFor(file, line, "code", "connection-string"));
  }
  if (containsServiceRoleMarker(text)) {
    matches.push(matchFor(file, line, "code", "service-role"));
  }
}
