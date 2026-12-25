import { isSqlPath } from "../file-kinds.js";
import type { SqlToken } from "../parsers/sql-lexer.js";
import {
  canonicalSqlIdentifier,
  findMatchingParen,
  isSqlIdentifier,
  isSqlPunct,
  isSqlWord,
  parseSqlStatements,
  parseSqlTableName,
} from "../parsers/sql-parser.js";
import type { Rule, RuleMatch } from "../types.js";

const EXPOSED_ROLES = ["anon", "authenticated", "public"] as const;
type ExposedRole = (typeof EXPOSED_ROLES)[number];

interface PolicyInfo {
  readonly roles: readonly string[];
  readonly hasRoleList: boolean;
  readonly usingExpression: readonly SqlToken[] | null;
  readonly withCheckExpression: readonly SqlToken[] | null;
}

function parseRoleList(
  tokens: readonly SqlToken[],
  startIndex: number,
): { readonly roles: readonly string[]; readonly nextIndex: number } {
  const roles: string[] = [];
  let index = startIndex;
  while (index < tokens.length) {
    const token = tokens[index];
    if (token === undefined) break;
    if (
      isSqlWord(token, "USING") ||
      isSqlWord(token, "WITH") ||
      isSqlWord(token, "AS") ||
      isSqlWord(token, "FOR") ||
      isSqlWord(token, "RENAME")
    ) {
      break;
    }
    if (isSqlPunct(token, ",")) {
      index++;
      continue;
    }
    if (isSqlIdentifier(token)) {
      roles.push(canonicalSqlIdentifier(token));
      index++;
      continue;
    }
    break;
  }
  return { roles, nextIndex: index };
}

function parseParenthesizedClause(
  tokens: readonly SqlToken[],
  openIndex: number,
): { readonly expression: readonly SqlToken[]; readonly nextIndex: number } | undefined {
  if (!isSqlPunct(tokens[openIndex], "(")) return undefined;
  const closeIndex = findMatchingParen(tokens, openIndex);
  if (closeIndex === -1) return undefined;
  return {
    expression: tokens.slice(openIndex + 1, closeIndex),
    nextIndex: closeIndex + 1,
  };
}

function parsePolicyStatement(tokens: readonly SqlToken[]): PolicyInfo | undefined {
  const isCreate = isSqlWord(tokens[0], "CREATE") && isSqlWord(tokens[1], "POLICY");
  const isAlter = isSqlWord(tokens[0], "ALTER") && isSqlWord(tokens[1], "POLICY");
  if (!isCreate && !isAlter) return undefined;

  let index = 2;
  const policyName = tokens[index];
  if (!isSqlIdentifier(policyName)) return undefined;
  index++;
  if (!isSqlWord(tokens[index], "ON")) return undefined;
  index++;
  const table = parseSqlTableName(tokens, index);
  if (table === undefined) return undefined;
  index = table.nextIndex;

  let roles: readonly string[] = [];
  let hasRoleList = false;
  let usingExpression: readonly SqlToken[] | null = null;
  let withCheckExpression: readonly SqlToken[] | null = null;

  while (index < tokens.length) {
    const token = tokens[index];
    if (isSqlWord(token, "TO")) {
      const parsed = parseRoleList(tokens, index + 1);
      roles = parsed.roles;
      hasRoleList = true;
      index = parsed.nextIndex;
      continue;
    }
    if (isSqlWord(token, "USING")) {
      const parsed = parseParenthesizedClause(tokens, index + 1);
      if (parsed !== undefined) {
        usingExpression = parsed.expression;
        index = parsed.nextIndex;
        continue;
      }
      index++;
      continue;
    }
    if (isSqlWord(token, "WITH") && isSqlWord(tokens[index + 1], "CHECK")) {
      const parsed = parseParenthesizedClause(tokens, index + 2);
      if (parsed !== undefined) {
        withCheckExpression = parsed.expression;
        index = parsed.nextIndex;
        continue;
      }
      index += 2;
      continue;
    }
    if (isSqlWord(token, "RENAME")) return undefined;
    if (isSqlWord(token, "AS") || isSqlWord(token, "FOR")) {
      index += 2;
      continue;
    }
    index++;
  }

  return { roles, hasRoleList, usingExpression, withCheckExpression };
}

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

function isTrivialTrue(expression: readonly SqlToken[]): boolean {
  return evaluateTrivialTruth(expression) === "true";
}

function exposedRolesFor(policy: PolicyInfo): readonly ExposedRole[] {
  const roleSet = new Set(policy.hasRoleList ? policy.roles : ["public"]);
  return EXPOSED_ROLES.filter((role) => roleSet.has(role));
}

export const sqlPermissiveRlsPolicyRule: Rule = {
  id: "sql-permissive-rls-policy",
  severity: "high",
  evaluate(input) {
    const matches: RuleMatch[] = [];

    for (const file of input.files) {
      if (!isSqlPath(file.path)) continue;
      for (const statement of parseSqlStatements(file.addedLines)) {
        const policy = parsePolicyStatement(statement.tokens);
        if (policy === undefined) continue;
        const roles = exposedRolesFor(policy);
        if (roles.length === 0) continue;

        const clauseKinds: string[] = [];
        if (policy.usingExpression !== null && isTrivialTrue(policy.usingExpression)) {
          clauseKinds.push("using-true");
        }
        if (policy.withCheckExpression !== null && isTrivialTrue(policy.withCheckExpression)) {
          clauseKinds.push("with-check-true");
        }

        for (const clauseKind of clauseKinds) {
          for (const role of roles) {
            matches.push({
              ruleId: "sql-permissive-rls-policy",
              severity: "high",
              title: "Política RLS permisiva",
              file: file.path,
              line: statement.line,
              explanation:
                "El diff agrega o modifica una política de Row Level Security con una condición trivial que permite todas las filas a un rol expuesto.",
              impact:
                "La política anula la protección de Row Level Security y expone todas las filas de la tabla a ese rol.",
              normalizedPattern: `sql:policy:${clauseKind}:${role}`,
            });
          }
        }
      }
    }

    return matches;
  },
};
