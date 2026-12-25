import {
  parseSqlAlterTableRls,
  parseSqlCreateTable,
  parseSqlStatements,
} from "../parsers/sql-parser.js";
import type { Rule, RuleMatch } from "../types.js";

interface CreatedTable {
  readonly file: string;
  readonly line: number;
  readonly key: string;
}

function tableKey(schema: string, table: string): string {
  return `${schema}\u0000${table}`;
}

export const sqlTableWithoutRlsRule: Rule = {
  id: "sql-table-without-rls",
  severity: "high",
  evaluate(input) {
    const createdTables: CreatedTable[] = [];
    const enabledTables = new Set<string>();

    for (const file of input.files) {
      const statements = parseSqlStatements(file.addedLines);
      for (const statement of statements) {
        const created = parseSqlCreateTable(statement.tokens);
        if (created !== undefined && created.schema === "public") {
          createdTables.push({
            file: file.path,
            line: statement.line,
            key: tableKey(created.schema, created.table),
          });
        }
        const rls = parseSqlAlterTableRls(statement.tokens);
        if (rls !== undefined && rls.action === "enable") {
          enabledTables.add(tableKey(rls.schema, rls.table));
        }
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
