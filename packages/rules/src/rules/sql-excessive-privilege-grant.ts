import { isSqlPath } from "../file-kinds.js";
import {
  isSqlWritePrivilege,
  parseSqlAlterDefaultPrivilegesGrant,
  parseSqlGrant,
  parseSqlStatements,
  type SqlGrantObjectType,
} from "../parsers/sql-parser.js";
import type { Rule, RuleMatch } from "../types.js";

const EXPOSED_ROLE_ORDER = ["anon", "authenticated", "public"] as const;

type GrantCategory = "all" | "global" | "write" | "default";

function isSupportedObjectType(objectType: SqlGrantObjectType): boolean {
  return (
    objectType === "table" ||
    objectType === "sequence" ||
    objectType === "function" ||
    objectType === "procedure" ||
    objectType === "routine"
  );
}

function exposedRolesFor(roles: readonly string[]): readonly string[] {
  const roleSet = new Set(roles);
  return EXPOSED_ROLE_ORDER.filter((role) => roleSet.has(role));
}

function explanationFor(category: GrantCategory): string {
  if (category === "default") {
    return "El diff agrega privilegios predeterminados excesivos para futuros objetos a un rol expuesto.";
  }
  if (category === "all") {
    return "El diff concede todos los privilegios sobre un objeto a un rol expuesto.";
  }
  if (category === "global") {
    return "El diff concede privilegios globales sobre todos los objetos de un esquema a un rol expuesto.";
  }
  return "El diff concede privilegios de escritura o administración sobre un objeto a un rol expuesto.";
}

function impactFor(category: GrantCategory): string {
  if (category === "default") {
    return "Los objetos que se creen más adelante podrían quedar accesibles o modificables por un rol expuesto.";
  }
  return "Un rol expuesto podría modificar objetos o datos, o ejecutar funciones, fuera de lo previsto.";
}

function buildMatch(
  file: string,
  line: number,
  category: GrantCategory,
  role: string,
): RuleMatch {
  return {
    ruleId: "sql-excessive-privilege-grant",
    severity: "high",
    title: "Privilegios excesivos en una concesión",
    file,
    line,
    explanation: explanationFor(category),
    impact: impactFor(category),
    normalizedPattern: `sql:grant:${category}:${role}`,
  };
}

export const sqlExcessivePrivilegeGrantRule: Rule = {
  id: "sql-excessive-privilege-grant",
  severity: "high",
  evaluate(input) {
    const matches: RuleMatch[] = [];

    for (const file of input.files) {
      if (!isSqlPath(file.path)) continue;
      for (const statement of parseSqlStatements(file.addedLines)) {
        const defaultGrant = parseSqlAlterDefaultPrivilegesGrant(statement.tokens);
        if (defaultGrant !== undefined) {
          if (!isSupportedObjectType(defaultGrant.objectType)) continue;
          for (const role of exposedRolesFor(defaultGrant.roles)) {
            matches.push(buildMatch(file.path, statement.line, "default", role));
          }
          continue;
        }

        const grant = parseSqlGrant(statement.tokens);
        if (grant === undefined || !isSupportedObjectType(grant.objectType)) continue;
        const roles = exposedRolesFor(grant.roles);
        if (roles.length === 0) continue;

        let category: GrantCategory | undefined;
        if (grant.allPrivileges) {
          category = "all";
        } else if (grant.scope === "all-in-schema") {
          category = "global";
        } else if (grant.privileges.some(isSqlWritePrivilege)) {
          category = "write";
        }
        if (category === undefined) continue;

        for (const role of roles) {
          matches.push(buildMatch(file.path, statement.line, category, role));
        }
      }
    }

    return matches;
  },
};
