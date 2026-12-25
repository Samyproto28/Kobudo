import { isSqlPath } from "../file-kinds.js";
import {
  isSqlSearchPathHardened,
  parseSqlCreateRoutine,
  parseSqlStatements,
} from "../parsers/sql-parser.js";
import type { Rule, RuleMatch } from "../types.js";

export const sqlSecurityDefinerSearchPathRule: Rule = {
  id: "sql-security-definer-search-path",
  severity: "high",
  evaluate(input) {
    const matches: RuleMatch[] = [];

    for (const file of input.files) {
      if (!isSqlPath(file.path)) continue;
      for (const statement of parseSqlStatements(file.addedLines)) {
        const routine = parseSqlCreateRoutine(statement.tokens);
        if (routine === undefined || !routine.securityDefiner) continue;
        if (isSqlSearchPathHardened(routine.searchPathClauses)) continue;

        matches.push({
          ruleId: "sql-security-definer-search-path",
          severity: "high",
          title: "Ruta de búsqueda insegura en función o procedimiento",
          file: file.path,
          line: statement.line,
          explanation:
            "El diff agrega una función o procedimiento con privilegios elevados que no fija una ruta de búsqueda fija y segura.",
          impact:
            "La función podría resolver objetos mediante una ruta de búsqueda manipulable y ejecutarse con privilegios elevados.",
          normalizedPattern: "sql:security-definer:search-path-missing",
        });
      }
    }

    return matches;
  },
};
