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
import { isSqlTrivialTrueExpression } from "../parsers/sql-expression.js";
import type { Rule, RuleMatch } from "../types.js";
import { exposedSqlRolesFor } from "./sql-exposed-roles.js";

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

export const sqlPermissiveRlsPolicyRule: Rule = {
  id: "sql-permissive-rls-policy",
  severity: "high",
  evaluate(input) {
    const matches: RuleMatch[] = [];

    for (const file of input.files) {
      for (const statement of parseSqlStatements(file.addedLines)) {
        const policy = parsePolicyStatement(statement.tokens);
        if (policy === undefined) continue;
        const roles = exposedSqlRolesFor(policy.hasRoleList ? policy.roles : ["public"]);
        if (roles.length === 0) continue;

        const clauseKinds: string[] = [];
        if (policy.usingExpression !== null && isSqlTrivialTrueExpression(policy.usingExpression)) {
          clauseKinds.push("using-true");
        }
        if (policy.withCheckExpression !== null && isSqlTrivialTrueExpression(policy.withCheckExpression)) {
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
