import { isSqlPath } from "../file-kinds.js";
import {
  isSqlWord,
  parseSqlAlterTableHeader,
  parseSqlStatements,
  parseSqlTableName,
} from "../parsers/sql-parser.js";
import type { SqlToken } from "../parsers/sql-lexer.js";
import type { Rule, RuleMatch } from "../types.js";

interface CreatedTable {
  readonly file: string;
  readonly line: number;
  readonly key: string;
}

function tableKey(schema: string, table: string): string {
  return `${schema}\u0000${table}`;
}

function findCreatedPublicTable(tokens: readonly SqlToken[]): string | undefined {
  if (!isSqlWord(tokens[0], "CREATE") || !isSqlWord(tokens[1], "TABLE")) return undefined;
  let index = 2;
  if (
    isSqlWord(tokens[index], "IF") &&
    isSqlWord(tokens[index + 1], "NOT") &&
    isSqlWord(tokens[index + 2], "EXISTS")
  ) {
    index += 3;
  }
  const name = parseSqlTableName(tokens, index);
  if (name === undefined || name.schema !== "public") return undefined;
  return tableKey(name.schema, name.table);
}

function findEnabledRlsTable(tokens: readonly SqlToken[]): string | undefined {
  const header = parseSqlAlterTableHeader(tokens);
  if (header === undefined) return undefined;
  const action = header.actionIndex;
  if (
    isSqlWord(tokens[action], "ENABLE") &&
    isSqlWord(tokens[action + 1], "ROW") &&
    isSqlWord(tokens[action + 2], "LEVEL") &&
    isSqlWord(tokens[action + 3], "SECURITY")
  ) {
    return tableKey(header.schema, header.table);
  }
  return undefined;
}

export const sqlTableWithoutRlsRule: Rule = {
  id: "sql-table-without-rls",
  severity: "high",
  evaluate(input) {
    const createdTables: CreatedTable[] = [];
    const enabledTables = new Set<string>();

    for (const file of input.files) {
      if (!isSqlPath(file.path)) continue;
      const statements = parseSqlStatements(file.addedLines);
      for (const statement of statements) {
        const created = findCreatedPublicTable(statement.tokens);
        if (created !== undefined) {
          createdTables.push({ file: file.path, line: statement.line, key: created });
        }
        const enableKey = findEnabledRlsTable(statement.tokens);
        if (enableKey !== undefined) enabledTables.add(enableKey);
      }
    }

    const matches: RuleMatch[] = [];
    for (const created of createdTables) {
      if (enabledTables.has(created.key)) continue;
      matches.push({
        ruleId: "sql-table-without-rls",
        severity: "high",
        title: "Tabla expuesta sin RLS",
        file: created.file,
        line: created.line,
        explanation:
          "El diff agrega una tabla en el esquema público sin habilitar Row Level Security en el SQL agregado.",
        impact:
          "Sin Row Level Security, los roles expuestos podrían leer o modificar las filas de la tabla si tienen permisos sobre ella.",
        normalizedPattern: "sql:table-public:no-rls",
      });
    }
    return matches;
  },
};
