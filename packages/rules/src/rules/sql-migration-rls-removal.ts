import { isSqlPath } from "../file-kinds.js";
import type { SqlToken } from "../parsers/sql-lexer.js";
import {
  isSqlWord,
  parseSqlAlterTableHeader,
  parseSqlStatements,
} from "../parsers/sql-parser.js";
import type { Rule, RuleMatch } from "../types.js";

function isDisableRlsStatement(tokens: readonly SqlToken[]): boolean {
  const header = parseSqlAlterTableHeader(tokens);
  if (header === undefined) return false;
  const action = header.actionIndex;
  return (
    isSqlWord(tokens[action], "DISABLE") &&
    isSqlWord(tokens[action + 1], "ROW") &&
    isSqlWord(tokens[action + 2], "LEVEL") &&
    isSqlWord(tokens[action + 3], "SECURITY")
  );
}

function isDropPolicyStatement(tokens: readonly SqlToken[]): boolean {
  return isSqlWord(tokens[0], "DROP") && isSqlWord(tokens[1], "POLICY") && tokens.length >= 3;
}

export const sqlMigrationRlsRemovalRule: Rule = {
  id: "sql-migration-rls-removal",
  severity: "high",
  evaluate(input) {
    const matches: RuleMatch[] = [];

    for (const file of input.files) {
      if (!isSqlPath(file.path)) continue;
      for (const statement of parseSqlStatements(file.addedLines)) {
        let normalizedPattern: string | undefined;
        if (isDisableRlsStatement(statement.tokens)) {
          normalizedPattern = "sql:migration:disable-rls";
        } else if (isDropPolicyStatement(statement.tokens)) {
          normalizedPattern = "sql:migration:drop-policy";
        }
        if (normalizedPattern === undefined) continue;

        matches.push({
          ruleId: "sql-migration-rls-removal",
          severity: "high",
          title: "Eliminación de RLS en migración",
          file: file.path,
          line: statement.line,
          explanation:
            "El diff agrega una migración que desactiva Row Level Security o elimina una política existente.",
          impact:
            "La tabla puede quedar expuesta sin Row Level Security o sin la política que restringía el acceso a sus filas.",
          normalizedPattern,
        });
      }
    }

    return matches;
  },
};
