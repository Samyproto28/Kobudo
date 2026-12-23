export type TokenKind = "ident" | "number" | "string" | "template" | "punct";

export interface Token {
  readonly kind: TokenKind;
  readonly text: string;
  readonly dynamic: boolean;
}

const IDENT_START = /[A-Za-z_$]/;
const IDENT_PART = /[A-Za-z0-9_$]/;

const REGEX_PREFIX_KEYWORDS = new Set([
  "return",
  "case",
  "throw",
  "typeof",
  "void",
  "delete",
  "in",
  "of",
  "yield",
  "await",
  "else",
  "do",
  "instanceof",
  "new",
]);

function canStartRegex(previous: Token | undefined): boolean {
  if (previous === undefined) return true;
  if (previous.kind === "ident") return REGEX_PREFIX_KEYWORDS.has(previous.text);
  if (previous.kind !== "punct") return false;
  return previous.text !== ")" && previous.text !== "]" && previous.text !== "}";
}

export function tokenizeLine(line: string): readonly Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < line.length) {
    const ch = line.charAt(i);

    if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") {
      i++;
      continue;
    }

    if (ch === "/" && line.charAt(i + 1) === "/") break;

    if (ch === "/" && line.charAt(i + 1) === "*") {
      const end = line.indexOf("*/", i + 2);
      if (end === -1) break;
      i = end + 2;
      continue;
    }

    if (ch === "'" || ch === '"') {
      let j = i + 1;
      while (j < line.length) {
        const next = line.charAt(j);
        if (next === "\\") {
          j += 2;
          continue;
        }
        if (next === ch) {
          j++;
          break;
        }
        j++;
      }
      const end = Math.min(j, line.length);
      tokens.push({ kind: "string", text: line.slice(i, end), dynamic: false });
      i = end;
      continue;
    }

    if (ch === "`") {
      let j = i + 1;
      let dynamic = false;
      while (j < line.length) {
        const next = line.charAt(j);
        if (next === "\\") {
          j += 2;
          continue;
        }
        if (next === "$" && line.charAt(j + 1) === "{") dynamic = true;
        if (next === "`") {
          j++;
          break;
        }
        j++;
      }
      const end = Math.min(j, line.length);
      tokens.push({ kind: "template", text: line.slice(i, end), dynamic });
      i = end;
      continue;
    }

    if (ch === "/" && canStartRegex(tokens[tokens.length - 1])) {
      let j = i + 1;
      let inClass = false;
      while (j < line.length) {
        const next = line.charAt(j);
        if (next === "\\") {
          j += 2;
          continue;
        }
        if (next === "[") inClass = true;
        else if (next === "]") inClass = false;
        else if (next === "/" && !inClass) {
          j++;
          break;
        }
        j++;
      }
      i = Math.min(j, line.length);
      continue;
    }

    if (IDENT_START.test(ch)) {
      let j = i + 1;
      while (j < line.length && IDENT_PART.test(line.charAt(j))) j++;
      tokens.push({ kind: "ident", text: line.slice(i, j), dynamic: false });
      i = j;
      continue;
    }

    if (ch >= "0" && ch <= "9") {
      let j = i + 1;
      while (j < line.length && /[0-9A-Za-z_.]/.test(line.charAt(j))) j++;
      tokens.push({ kind: "number", text: line.slice(i, j), dynamic: false });
      i = j;
      continue;
    }

    tokens.push({ kind: "punct", text: ch, dynamic: false });
    i++;
  }

  return tokens;
}

export function isPunct(token: Token | undefined, value: string): boolean {
  return token !== undefined && token.kind === "punct" && token.text === value;
}

export function isIdent(token: Token | undefined, value?: string): boolean {
  return (
    token !== undefined &&
    token.kind === "ident" &&
    (value === undefined || token.text === value)
  );
}

export function findMatching(tokens: readonly Token[], openIndex: number): number {
  const open = tokens[openIndex];
  if (open === undefined || open.kind !== "punct") return -1;

  let close = "";
  if (open.text === "(") close = ")";
  else if (open.text === "[") close = "]";
  else if (open.text === "{") close = "}";
  else return -1;

  let depth = 0;
  for (let i = openIndex; i < tokens.length; i++) {
    const token = tokens[i];
    if (token === undefined || token.kind !== "punct") continue;
    if (token.text === open.text) depth++;
    else if (token.text === close) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

export function splitArguments(
  tokens: readonly Token[],
  openIndex: number,
  closeIndex: number,
): readonly (readonly Token[])[] {
  const args: Token[][] = [];
  let current: Token[] = [];
  let depth = 0;

  for (let i = openIndex + 1; i < closeIndex; i++) {
    const token = tokens[i];
    if (token === undefined) continue;
    if (token.kind === "punct" && (token.text === "(" || token.text === "[" || token.text === "{")) {
      depth++;
    } else if (
      token.kind === "punct" &&
      (token.text === ")" || token.text === "]" || token.text === "}")
    ) {
      depth--;
    }
    if (depth === 0 && token.kind === "punct" && token.text === ",") {
      args.push(current);
      current = [];
      continue;
    }
    current.push(token);
  }

  if (current.length > 0) args.push(current);
  return args;
}

export function unwrapParens(tokens: readonly Token[]): readonly Token[] {
  let start = 0;
  let end = tokens.length - 1;
  while (
    start < end &&
    isPunct(tokens[start], "(") &&
    isPunct(tokens[end], ")") &&
    findMatching(tokens, start) === end
  ) {
    start++;
    end--;
  }
  return tokens.slice(start, end + 1);
}

export function isStaticLiteral(tokens: readonly Token[]): boolean {
  const unwrapped = unwrapParens(tokens);
  if (unwrapped.length !== 1) return false;
  const token = unwrapped[0];
  if (token === undefined) return false;
  return token.kind === "string" || (token.kind === "template" && !token.dynamic);
}
