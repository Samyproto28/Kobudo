import type { SqlToken } from "./sql-lexer.js";
import { findMatchingParen, isSqlPunct, isSqlWord } from "./sql-parser.js";

function unwrapOuterParens(tokens: readonly SqlToken[]): readonly SqlToken[] {
  let current = tokens;
  while (
    current.length >= 2 &&
    isSqlPunct(current[0], "(") &&
    isSqlPunct(current[current.length - 1], ")")
  ) {
    const closeIndex = findMatchingParen(current, 0);
    if (closeIndex !== current.length - 1) break;
    current = current.slice(1, -1);
  }
  return current;
}

function findTopLevelWord(tokens: readonly SqlToken[], keyword: string): number {
  let depth = 0;
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    if (token === undefined) continue;
    if (token.kind === "punct") {
      if (token.text === "(") depth++;
      else if (token.text === ")") depth--;
      continue;
    }
    if (depth === 0 && isSqlWord(token, keyword)) return index;
  }
  return -1;
}

function isTypeSuffixToken(token: SqlToken): boolean {
  if (token.kind === "word" || token.kind === "quoted") return true;
  if (token.kind !== "punct") return false;
  return (
    token.text === "." ||
    token.text === "(" ||
    token.text === ")" ||
    token.text === "," ||
    token.text === "[" ||
    token.text === "]"
  );
}

function findTrailingCastIndex(tokens: readonly SqlToken[]): number {
  let depth = 0;
  let castIndex = -1;
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    if (token === undefined || token.kind !== "punct") continue;
    if (token.text === "(") {
      depth++;
      continue;
    }
    if (token.text === ")") {
      depth--;
      continue;
    }
    if (depth === 0 && token.text === ":" && isSqlPunct(tokens[index + 1], ":")) {
      castIndex = index;
      index++;
    }
  }
  if (castIndex <= 0) return -1;
  const suffix = tokens.slice(castIndex + 2);
  if (suffix.length === 0) return -1;
  if (!suffix.every(isTypeSuffixToken)) return -1;
  return castIndex;
}

function normalizeExpression(tokens: readonly SqlToken[]): readonly SqlToken[] {
  let current = tokens;
  let changed = true;
  while (changed) {
    changed = false;
    const unwrapped = unwrapOuterParens(current);
    if (unwrapped.length !== current.length) {
      current = unwrapped;
      changed = true;
      continue;
    }
    if (isSqlWord(current[0], "CAST") && isSqlPunct(current[1], "(")) {
      const closeIndex = findMatchingParen(current, 1);
      if (closeIndex === current.length - 1) {
        const inner = current.slice(2, closeIndex);
        const asIndex = findTopLevelWord(inner, "AS");
        if (asIndex > 0) {
          current = inner.slice(0, asIndex);
          changed = true;
          continue;
        }
      }
    }
    const castIndex = findTrailingCastIndex(current);
    if (castIndex > 0) {
      current = current.slice(0, castIndex);
      changed = true;
    }
  }
  return current;
}

function constantKey(tokens: readonly SqlToken[]): string | undefined {
  const normalized = normalizeExpression(tokens);
  if (normalized.length !== 1) return undefined;
  const token = normalized[0];
  if (token === undefined) return undefined;
  if (token.kind === "word") {
    const upper = token.text.toUpperCase();
    if (upper === "TRUE") return "true";
    if (upper === "FALSE") return "false";
    return undefined;
  }
  if (token.kind === "string") {
    const value = token.text.toLowerCase();
    if (value === "true" || value === "t") return "true";
    if (value === "false" || value === "f") return "false";
    return undefined;
  }
  if (token.kind === "number") return `number:${token.text}`;
  return undefined;
}

type TrivialTruth = "true" | "false" | "unknown";

function findSingleTopLevelEquals(tokens: readonly SqlToken[]): number {
  let depth = 0;
  let found = -1;
  let count = 0;
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    if (token === undefined || token.kind !== "punct") continue;
    if (token.text === "(") depth++;
    else if (token.text === ")") depth--;
    else if (depth === 0 && token.text === "=") {
      count++;
      found = index;
    }
  }
  return count === 1 ? found : -1;
}

function splitTopLevelWord(
  tokens: readonly SqlToken[],
  keyword: string,
): readonly (readonly SqlToken[])[] | null {
  const parts: SqlToken[][] = [];
  let current: SqlToken[] = [];
  let depth = 0;
  let split = false;

  for (const token of tokens) {
    if (token.kind === "punct") {
      if (token.text === "(") depth++;
      else if (token.text === ")") depth--;
    }
    if (depth === 0 && isSqlWord(token, keyword)) {
      parts.push(current);
      current = [];
      split = true;
      continue;
    }
    current.push(token);
  }

  if (!split) return null;
  parts.push(current);
  return parts;
}

function evaluateTrivialTruth(expression: readonly SqlToken[]): TrivialTruth {
  const normalized = normalizeExpression(expression);
  if (normalized.length === 0) return "unknown";

  if (isSqlWord(normalized[0], "NOT")) {
    const inner = evaluateTrivialTruth(normalized.slice(1));
    if (inner === "true") return "false";
    if (inner === "false") return "true";
    return "unknown";
  }

  const orParts = splitTopLevelWord(normalized, "OR");
  if (orParts !== null) {
    let sawUnknown = false;
    for (const part of orParts) {
      const value = evaluateTrivialTruth(part);
      if (value === "true") return "true";
      if (value === "unknown") sawUnknown = true;
    }
    return sawUnknown ? "unknown" : "false";
  }

  const andParts = splitTopLevelWord(normalized, "AND");
  if (andParts !== null) {
    let sawUnknown = false;
    for (const part of andParts) {
      const value = evaluateTrivialTruth(part);
      if (value === "false") return "false";
      if (value === "unknown") sawUnknown = true;
    }
    return sawUnknown ? "unknown" : "true";
  }

  const key = constantKey(normalized);
  if (key === "true" || key === "false") return key;

  const equalsIndex = findSingleTopLevelEquals(normalized);
  if (equalsIndex <= 0 || equalsIndex >= normalized.length - 1) return "unknown";
  const leftTokens = normalized.slice(0, equalsIndex);
  const rightTokens = normalized.slice(equalsIndex + 1);
  const leftTruth = evaluateTrivialTruth(leftTokens);
  const rightTruth = evaluateTrivialTruth(rightTokens);
  if (leftTruth !== "unknown" && rightTruth !== "unknown") {
    return leftTruth === rightTruth ? "true" : "false";
  }
  const leftKey = constantKey(leftTokens);
  const rightKey = constantKey(rightTokens);
  if (leftKey !== undefined && rightKey !== undefined) {
    return leftKey === rightKey ? "true" : "false";
  }
  return "unknown";
}

export function isSqlTrivialTrueExpression(expression: readonly SqlToken[]): boolean {
  return evaluateTrivialTruth(expression) === "true";
}
