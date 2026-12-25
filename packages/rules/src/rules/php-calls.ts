import type { PhpToken } from "../parsers/php-tokenizer.js";

export interface PhpCall {
  readonly name: string;
  readonly tokenIndex: number;
  readonly openIndex: number;
  readonly closeIndex: number;
}

const MEMBER_ACCESS_OPERATORS: ReadonlySet<string> = new Set(["->", "?->", "::"]);

const ROOT_REFERENCE_PREFIX_KEYWORDS: ReadonlySet<string> = new Set([
  "return",
  "echo",
  "print",
  "case",
  "throw",
  "yield",
  "clone",
  "include",
  "include_once",
  "require",
  "require_once",
  "new",
  "else",
  "do",
  "and",
  "or",
  "xor",
  "match",
  "exit",
  "die",
  "eval",
]);

const LITERAL_PUNCTUATION: ReadonlySet<string> = new Set([
  "(",
  ")",
  "[",
  "]",
  ",",
  ".",
  "=>",
]);

function isPunct(token: PhpToken | undefined, value: string): boolean {
  return token !== undefined && token.kind === "punct" && token.text === value;
}

function isKeyword(token: PhpToken | undefined, value: string): boolean {
  return (
    token !== undefined &&
    token.kind === "ident" &&
    token.text.toLowerCase() === value
  );
}

function hasNamespacedPrefix(tokens: readonly PhpToken[], index: number): boolean {
  const previous = tokens[index - 1];
  if (!isPunct(previous, "\\")) return false;

  const beforeSlash = tokens[index - 2];
  if (beforeSlash === undefined) return false;
  if (beforeSlash.kind !== "ident") return false;

  const lowered = beforeSlash.text.toLowerCase();
  if (lowered === "namespace") return true;
  if (ROOT_REFERENCE_PREFIX_KEYWORDS.has(lowered)) return false;
  return true;
}

function hasDeclarationPrefix(tokens: readonly PhpToken[], index: number): boolean {
  const previous = tokens[index - 1];
  if (isKeyword(previous, "function") || isKeyword(previous, "new")) return true;
  return isPunct(previous, "&") && isKeyword(tokens[index - 2], "function");
}

function hasMemberPrefix(tokens: readonly PhpToken[], index: number): boolean {
  const previous = tokens[index - 1];
  return (
    previous !== undefined &&
    previous.kind === "punct" &&
    MEMBER_ACCESS_OPERATORS.has(previous.text)
  );
}

function hasNonCallPrefix(tokens: readonly PhpToken[], index: number): boolean {
  return (
    hasMemberPrefix(tokens, index) ||
    hasDeclarationPrefix(tokens, index) ||
    hasNamespacedPrefix(tokens, index)
  );
}

function findClosingParen(tokens: readonly PhpToken[], openIndex: number): number {
  let depth = 0;
  for (let index = openIndex; index < tokens.length; index++) {
    const token = tokens[index];
    if (token === undefined || token.kind !== "punct") continue;
    if (token.text === "(") depth++;
    else if (token.text === ")") {
      depth--;
      if (depth === 0) return index;
    }
  }
  return -1;
}

export function findPhpCall(
  tokens: readonly PhpToken[],
  index: number,
  candidateNames: ReadonlySet<string>,
): PhpCall | undefined {
  const token = tokens[index];
  if (token === undefined || token.kind !== "ident") return undefined;
  const name = token.text.toLowerCase();
  if (!candidateNames.has(name)) return undefined;
  if (!isPunct(tokens[index + 1], "(")) return undefined;
  if (hasNonCallPrefix(tokens, index)) return undefined;

  const closeIndex = findClosingParen(tokens, index + 1);
  if (closeIndex === -1) return undefined;
  return { name, tokenIndex: index, openIndex: index + 1, closeIndex };
}

export function isFirstClassPhpCallable(
  call: PhpCall,
  tokens: readonly PhpToken[],
): boolean {
  return (
    call.closeIndex === call.openIndex + 2 &&
    isPunct(tokens[call.openIndex + 1], "...")
  );
}

export function splitPhpArguments(
  tokens: readonly PhpToken[],
  openIndex: number,
  closeIndex: number,
): readonly (readonly PhpToken[])[] {
  const args: PhpToken[][] = [];
  let current: PhpToken[] = [];
  let depth = 0;

  for (let index = openIndex + 1; index < closeIndex; index++) {
    const token = tokens[index];
    if (token === undefined) continue;
    if (token.kind === "punct") {
      if (token.text === "(" || token.text === "[" || token.text === "{") {
        depth++;
      } else if (token.text === ")" || token.text === "]" || token.text === "}") {
        depth--;
      } else if (depth === 0 && token.text === ",") {
        args.push(current);
        current = [];
        continue;
      }
    }
    current.push(token);
  }

  if (current.length > 0) args.push(current);
  return args;
}

export function isPhpLiteralArgument(tokens: readonly PhpToken[]): boolean {
  if (tokens.length === 0) return false;
  let valueTokens = tokens;
  if (
    tokens.length >= 3 &&
    tokens[0]?.kind === "ident" &&
    isPunct(tokens[1], ":")
  ) {
    valueTokens = tokens.slice(2);
  }
  for (const token of valueTokens) {
    if (token.kind === "string" || token.kind === "heredoc") {
      if (token.dynamic) return false;
      continue;
    }
    if (token.kind === "number") continue;
    if (token.kind === "ident" && token.text.toLowerCase() === "array") continue;
    if (token.kind === "punct" && LITERAL_PUNCTUATION.has(token.text)) continue;
    return false;
  }
  return true;
}
