import {
  lexSqlAddedLines,
  type SqlSourceLine,
  type SqlToken,
} from "./sql-lexer.js";

export interface SqlStatement {
  readonly tokens: readonly SqlToken[];
  readonly line: number;
}

export function parseSqlStatements(
  addedLines: readonly SqlSourceLine[],
): readonly SqlStatement[] {
  const runs = lexSqlAddedLines(addedLines);
  const statements: SqlStatement[] = [];

  for (const tokens of runs) {
    let current: SqlToken[] = [];
    for (const token of tokens) {
      if (token.kind === "punct" && token.text === ";") {
        const first = current[0];
        if (first !== undefined) {
          statements.push({ tokens: current, line: first.line });
        }
        current = [];
        continue;
      }
      current.push(token);
    }
  }

  return statements;
}

export function isSqlWord(token: SqlToken | undefined, keyword: string): boolean {
  return token !== undefined && token.kind === "word" && token.text.toUpperCase() === keyword;
}

export function isSqlPunct(token: SqlToken | undefined, value: string): boolean {
  return token !== undefined && token.kind === "punct" && token.text === value;
}

export function isSqlIdentifier(token: SqlToken | undefined): boolean {
  return token !== undefined && (token.kind === "word" || token.kind === "quoted");
}

export function canonicalSqlIdentifier(token: SqlToken): string {
  return token.kind === "quoted" ? token.text : token.text.toLowerCase();
}

export interface SqlTableName {
  readonly schema: string;
  readonly table: string;
  readonly nextIndex: number;
}

export function parseSqlTableName(
  tokens: readonly SqlToken[],
  startIndex: number,
): SqlTableName | undefined {
  const first = tokens[startIndex];
  if (first === undefined || !isSqlIdentifier(first)) return undefined;

  const parts: string[] = [canonicalSqlIdentifier(first)];
  let index = startIndex + 1;
  while (isSqlPunct(tokens[index], ".")) {
    const part = tokens[index + 1];
    if (part === undefined || !isSqlIdentifier(part)) break;
    parts.push(canonicalSqlIdentifier(part));
    index += 2;
  }

  const table = parts[parts.length - 1];
  if (table === undefined) return undefined;
  const schema = parts.length >= 2 ? parts[parts.length - 2] : undefined;
  return {
    schema: schema ?? "public",
    table,
    nextIndex: index,
  };
}

export function skipAlterTableModifiers(tokens: readonly SqlToken[], startIndex: number): number {
  let index = startIndex;
  let changed = true;
  while (changed) {
    changed = false;
    if (
      isSqlWord(tokens[index], "IF") &&
      isSqlWord(tokens[index + 1], "EXISTS")
    ) {
      index += 2;
      changed = true;
      continue;
    }
    if (isSqlWord(tokens[index], "ONLY")) {
      index += 1;
      changed = true;
    }
  }
  return index;
}

export interface SqlAlterTableHeader {
  readonly schema: string;
  readonly table: string;
  readonly actionIndex: number;
}

export function parseSqlAlterTableHeader(
  tokens: readonly SqlToken[],
): SqlAlterTableHeader | undefined {
  if (!isSqlWord(tokens[0], "ALTER") || !isSqlWord(tokens[1], "TABLE")) return undefined;
  const index = skipAlterTableModifiers(tokens, 2);
  const name = parseSqlTableName(tokens, index);
  if (name === undefined) return undefined;
  let actionIndex = name.nextIndex;
  if (isSqlPunct(tokens[actionIndex], "*")) actionIndex++;
  return { schema: name.schema, table: name.table, actionIndex };
}

export function findMatchingParen(tokens: readonly SqlToken[], openIndex: number): number {
  if (!isSqlPunct(tokens[openIndex], "(")) return -1;
  let depth = 0;
  for (let index = openIndex; index < tokens.length; index++) {
    const token = tokens[index];
    if (token === undefined || token.kind !== "punct") continue;
    if (token.text === "(") {
      depth++;
      continue;
    }
    if (token.text === ")") {
      depth--;
      if (depth === 0) return index;
    }
  }
  return -1;
}

const SQL_PRIVILEGE_KEYWORDS: ReadonlySet<string> = new Set([
  "SELECT",
  "INSERT",
  "UPDATE",
  "DELETE",
  "TRUNCATE",
  "REFERENCES",
  "TRIGGER",
  "MAINTAIN",
  "EXECUTE",
  "USAGE",
  "CREATE",
  "CONNECT",
  "TEMPORARY",
  "TEMP",
  "SET",
  "ALTER",
  "DROP",
]);

const READ_ONLY_SQL_PRIVILEGES: ReadonlySet<string> = new Set([
  "SELECT",
  "CONNECT",
  "TEMPORARY",
  "TEMP",
]);

export function isSqlWritePrivilege(privilege: string): boolean {
  const upper = privilege.toUpperCase();
  return SQL_PRIVILEGE_KEYWORDS.has(upper) && !READ_ONLY_SQL_PRIVILEGES.has(upper);
}

export type SqlGrantScope = "object" | "all-in-schema";

export type SqlGrantObjectType =
  | "table"
  | "sequence"
  | "function"
  | "procedure"
  | "routine"
  | "other";

export interface SqlGrantInfo {
  readonly scope: SqlGrantScope;
  readonly objectType: SqlGrantObjectType;
  readonly allPrivileges: boolean;
  readonly privileges: readonly string[];
  readonly roles: readonly string[];
}

export interface SqlDefaultPrivilegesGrantInfo {
  readonly objectType: SqlGrantObjectType;
  readonly allPrivileges: boolean;
  readonly privileges: readonly string[];
  readonly roles: readonly string[];
}

export type SqlRoutineKind = "function" | "procedure";

export type SqlSearchPathClause =
  | { readonly kind: "fixed"; readonly values: readonly string[] }
  | { readonly kind: "dynamic" }
  | { readonly kind: "malformed" };

export interface SqlCreateTableInfo {
  readonly schema: string;
  readonly table: string;
  readonly unlogged: boolean;
}

export function parseSqlCreateTable(
  tokens: readonly SqlToken[],
): SqlCreateTableInfo | undefined {
  if (!isSqlWord(tokens[0], "CREATE")) return undefined;
  let index = 1;
  let unlogged = false;
  if (isSqlWord(tokens[index], "UNLOGGED")) {
    unlogged = true;
    index++;
  }
  if (!isSqlWord(tokens[index], "TABLE")) return undefined;
  index++;
  if (
    isSqlWord(tokens[index], "IF") &&
    isSqlWord(tokens[index + 1], "NOT") &&
    isSqlWord(tokens[index + 2], "EXISTS")
  ) {
    index += 3;
  }
  const name = parseSqlTableName(tokens, index);
  if (name === undefined) return undefined;
  return { schema: name.schema, table: name.table, unlogged };
}

export type SqlAlterTableRlsAction = "enable" | "disable";

export interface SqlAlterTableRlsInfo {
  readonly schema: string;
  readonly table: string;
  readonly action: SqlAlterTableRlsAction;
}

export function parseSqlAlterTableRls(
  tokens: readonly SqlToken[],
): SqlAlterTableRlsInfo | undefined {
  const header = parseSqlAlterTableHeader(tokens);
  if (header === undefined) return undefined;
  const actionIndex = header.actionIndex;
  let action: SqlAlterTableRlsAction;
  if (isSqlWord(tokens[actionIndex], "ENABLE")) action = "enable";
  else if (isSqlWord(tokens[actionIndex], "DISABLE")) action = "disable";
  else return undefined;
  if (
    !isSqlWord(tokens[actionIndex + 1], "ROW") ||
    !isSqlWord(tokens[actionIndex + 2], "LEVEL") ||
    !isSqlWord(tokens[actionIndex + 3], "SECURITY")
  ) {
    return undefined;
  }
  return { schema: header.schema, table: header.table, action };
}

export interface SqlCreateRoutineInfo {
  readonly kind: SqlRoutineKind;
  readonly securityDefiner: boolean;
  readonly searchPathClauses: readonly SqlSearchPathClause[];
}

function isWordInSet(token: SqlToken | undefined, words: ReadonlySet<string>): boolean {
  return (
    token !== undefined && token.kind === "word" && words.has(token.text.toUpperCase())
  );
}

interface ParsedPrivilegeList {
  readonly allPrivileges: boolean;
  readonly privileges: readonly string[];
  readonly nextIndex: number;
}

function parsePrivilegeList(
  tokens: readonly SqlToken[],
  startIndex: number,
): ParsedPrivilegeList | undefined {
  let index = startIndex;
  let allPrivileges = false;
  let sawItem = false;
  let expectingItem = true;
  const privileges: string[] = [];

  while (index < tokens.length) {
    const token = tokens[index];
    if (isSqlWord(token, "ON")) break;
    if (isSqlPunct(token, ",")) {
      if (!sawItem || expectingItem || allPrivileges) return undefined;
      index++;
      expectingItem = true;
      continue;
    }
    if (!expectingItem) return undefined;
    if (token === undefined || token.kind !== "word") return undefined;
    const upper = token.text.toUpperCase();
    if (upper === "ALL") {
      if (sawItem || allPrivileges) return undefined;
      allPrivileges = true;
      index++;
      if (isSqlWord(tokens[index], "PRIVILEGES")) index++;
      sawItem = true;
      expectingItem = false;
      continue;
    }
    if (allPrivileges || !SQL_PRIVILEGE_KEYWORDS.has(upper)) return undefined;
    privileges.push(upper);
    index++;
    if (isSqlPunct(tokens[index], "(")) {
      const closeIndex = findMatchingParen(tokens, index);
      if (closeIndex === -1) return undefined;
      index = closeIndex + 1;
    }
    sawItem = true;
    expectingItem = false;
  }

  if (!sawItem || expectingItem) return undefined;
  if (!isSqlWord(tokens[index], "ON")) return undefined;
  return { allPrivileges, privileges, nextIndex: index };
}

interface ParsedRoleList {
  readonly roles: readonly string[];
  readonly nextIndex: number;
}

interface ParsedIdentifierList {
  readonly values: readonly string[];
  readonly nextIndex: number;
}

interface ParsedList<TValue> {
  readonly values: readonly TValue[];
  readonly nextIndex: number;
}

function parseCommaSeparatedList<TValue>(
  tokens: readonly SqlToken[],
  startIndex: number,
  isStop: (token: SqlToken | undefined) => boolean,
  parseItem: (tokens: readonly SqlToken[], index: number) => ParsedList<TValue> | undefined,
): ParsedList<TValue> | undefined {
  let index = startIndex;
  let sawItem = false;
  let expectingItem = true;
  const values: TValue[] = [];

  while (index < tokens.length) {
    const token = tokens[index];
    if (isStop(token)) break;
    if (isSqlPunct(token, ",")) {
      if (!sawItem || expectingItem) return undefined;
      index++;
      expectingItem = true;
      continue;
    }
    if (!expectingItem) return undefined;
    const parsed = parseItem(tokens, index);
    if (parsed === undefined) return undefined;
    values.push(...parsed.values);
    index = parsed.nextIndex;
    sawItem = true;
    expectingItem = false;
  }

  if (!sawItem || expectingItem) return undefined;
  return { values, nextIndex: index };
}

function parseRoleSpecList(
  tokens: readonly SqlToken[],
  startIndex: number,
  stopWords: ReadonlySet<string>,
): ParsedRoleList | undefined {
  const parsed = parseCommaSeparatedList<string>(
    tokens,
    startIndex,
    (token) => isWordInSet(token, stopWords),
    (listTokens, index) => {
      let cursor = index;
      if (isSqlWord(listTokens[cursor], "GROUP")) cursor++;
      const token = listTokens[cursor];
      if (token === undefined || !isSqlIdentifier(token)) return undefined;
      return {
        values: [canonicalSqlIdentifier(token)],
        nextIndex: cursor + 1,
      };
    },
  );
  if (parsed === undefined) return undefined;
  return { roles: parsed.values, nextIndex: parsed.nextIndex };
}

function parseIdentifierList(
  tokens: readonly SqlToken[],
  startIndex: number,
  stopWords: ReadonlySet<string>,
): ParsedIdentifierList | undefined {
  const parsed = parseCommaSeparatedList<string>(
    tokens,
    startIndex,
    (token) => isWordInSet(token, stopWords),
    (listTokens, index) => {
      const token = listTokens[index];
      if (token === undefined || !isSqlIdentifier(token)) return undefined;
      return {
        values: [canonicalSqlIdentifier(token)],
        nextIndex: index + 1,
      };
    },
  );
  if (parsed === undefined) return undefined;
  return { values: parsed.values, nextIndex: parsed.nextIndex };
}

function parseSingleRoleSpec(tokens: readonly SqlToken[], startIndex: number): number | undefined {
  let index = startIndex;
  if (isSqlWord(tokens[index], "GROUP")) index++;
  const token = tokens[index];
  if (token === undefined || !isSqlIdentifier(token)) return undefined;
  return index + 1;
}

function skipGrantTrailingOptions(
  tokens: readonly SqlToken[],
  startIndex: number,
): number | undefined {
  let index = startIndex;
  if (isSqlWord(tokens[index], "WITH")) {
    if (
      !isSqlWord(tokens[index + 1], "GRANT") ||
      !isSqlWord(tokens[index + 2], "OPTION")
    ) {
      return undefined;
    }
    index += 3;
  }
  if (isSqlWord(tokens[index], "GRANTED")) {
    if (!isSqlWord(tokens[index + 1], "BY")) return undefined;
    const next = parseSingleRoleSpec(tokens, index + 2);
    if (next === undefined) return undefined;
    index = next;
  }
  if (index !== tokens.length) return undefined;
  return index;
}

function parseRelationNameList(
  tokens: readonly SqlToken[],
  startIndex: number,
  stopWords: ReadonlySet<string>,
): number | undefined {
  const parsed = parseCommaSeparatedList<never>(
    tokens,
    startIndex,
    (token) => isWordInSet(token, stopWords),
    (listTokens, index) => {
      let cursor = index;
      if (isSqlWord(listTokens[cursor], "ONLY")) cursor++;
      const name = parseSqlTableName(listTokens, cursor);
      if (name === undefined) return undefined;
      cursor = name.nextIndex;
      if (isSqlPunct(listTokens[cursor], "*")) cursor++;
      return { values: [], nextIndex: cursor };
    },
  );
  return parsed?.nextIndex;
}

function parseRoutineNameList(
  tokens: readonly SqlToken[],
  startIndex: number,
  stopWords: ReadonlySet<string>,
): number | undefined {
  const parsed = parseCommaSeparatedList<never>(
    tokens,
    startIndex,
    (token) => isWordInSet(token, stopWords),
    (listTokens, index) => {
      const name = parseSqlTableName(listTokens, index);
      if (name === undefined) return undefined;
      let cursor = name.nextIndex;
      if (isSqlPunct(listTokens[cursor], "(")) {
        const closeIndex = findMatchingParen(listTokens, cursor);
        if (closeIndex === -1) return undefined;
        cursor = closeIndex + 1;
      }
      return { values: [], nextIndex: cursor };
    },
  );
  return parsed?.nextIndex;
}

const GRANT_TARGET_STOP_WORDS: ReadonlySet<string> = new Set(["TO", "WITH", "GRANTED"]);

const UNSUPPORTED_GRANT_TARGET_WORDS: ReadonlySet<string> = new Set([
  "SCHEMA",
  "DATABASE",
  "TYPE",
  "DOMAIN",
  "LANGUAGE",
  "LARGE",
  "SERVER",
  "TABLESPACE",
  "PARAMETER",
  "TABLES",
  "SEQUENCES",
  "FUNCTIONS",
  "PROCEDURES",
  "ROUTINES",
  "TO",
  "WITH",
  "GRANTED",
]);

interface ParsedGrantTarget {
  readonly scope: SqlGrantScope;
  readonly objectType: SqlGrantObjectType;
  readonly nextIndex: number;
}

function mapAllTargetObjectType(token: SqlToken | undefined): SqlGrantObjectType | undefined {
  if (isSqlWord(token, "TABLES")) return "table";
  if (isSqlWord(token, "SEQUENCES")) return "sequence";
  if (isSqlWord(token, "FUNCTIONS")) return "function";
  if (isSqlWord(token, "PROCEDURES")) return "procedure";
  if (isSqlWord(token, "ROUTINES")) return "routine";
  return undefined;
}

function parseGrantTarget(
  tokens: readonly SqlToken[],
  startIndex: number,
): ParsedGrantTarget | undefined {
  const first = tokens[startIndex];
  if (first === undefined) return undefined;

  if (isSqlWord(first, "ALL")) {
    const objectType = mapAllTargetObjectType(tokens[startIndex + 1]);
    if (objectType === undefined) return undefined;
    if (
      !isSqlWord(tokens[startIndex + 2], "IN") ||
      !isSqlWord(tokens[startIndex + 3], "SCHEMA")
    ) {
      return undefined;
    }
    const schemas = parseIdentifierList(tokens, startIndex + 4, GRANT_TARGET_STOP_WORDS);
    if (schemas === undefined) return undefined;
    return { scope: "all-in-schema", objectType, nextIndex: schemas.nextIndex };
  }

  let objectType: SqlGrantObjectType;
  let listStart = startIndex;
  if (isSqlWord(first, "TABLE")) {
    objectType = "table";
    listStart++;
  } else if (isSqlWord(first, "VIEW")) {
    objectType = "table";
    listStart++;
  } else if (isSqlWord(first, "MATERIALIZED") && isSqlWord(tokens[startIndex + 1], "VIEW")) {
    objectType = "table";
    listStart += 2;
  } else if (isSqlWord(first, "FOREIGN") && isSqlWord(tokens[startIndex + 1], "TABLE")) {
    objectType = "table";
    listStart += 2;
  } else if (isSqlWord(first, "SEQUENCE")) {
    objectType = "sequence";
    listStart++;
  } else if (isSqlWord(first, "FUNCTION")) {
    objectType = "function";
    listStart++;
  } else if (isSqlWord(first, "PROCEDURE")) {
    objectType = "procedure";
    listStart++;
  } else if (isSqlWord(first, "ROUTINE")) {
    objectType = "routine";
    listStart++;
  } else if (first.kind === "word" && UNSUPPORTED_GRANT_TARGET_WORDS.has(first.text.toUpperCase())) {
    return undefined;
  } else {
    objectType = "table";
  }

  const nextIndex =
    objectType === "function" || objectType === "procedure" || objectType === "routine"
      ? parseRoutineNameList(tokens, listStart, GRANT_TARGET_STOP_WORDS)
      : parseRelationNameList(tokens, listStart, GRANT_TARGET_STOP_WORDS);
  if (nextIndex === undefined) return undefined;
  return { scope: "object", objectType, nextIndex };
}

export function parseSqlGrant(tokens: readonly SqlToken[]): SqlGrantInfo | undefined {
  if (!isSqlWord(tokens[0], "GRANT")) return undefined;
  const privilegeList = parsePrivilegeList(tokens, 1);
  if (privilegeList === undefined) return undefined;
  const target = parseGrantTarget(tokens, privilegeList.nextIndex + 1);
  if (target === undefined) return undefined;
  let index = target.nextIndex;
  if (!isSqlWord(tokens[index], "TO")) return undefined;
  const roleList = parseRoleSpecList(
    tokens,
    index + 1,
    new Set(["WITH", "GRANTED"]),
  );
  if (roleList === undefined) return undefined;
  index = roleList.nextIndex;
  const trailing = skipGrantTrailingOptions(tokens, index);
  if (trailing === undefined) return undefined;
  return {
    scope: target.scope,
    objectType: target.objectType,
    allPrivileges: privilegeList.allPrivileges,
    privileges: privilegeList.privileges,
    roles: roleList.roles,
  };
}

export function parseSqlAlterDefaultPrivilegesGrant(
  tokens: readonly SqlToken[],
): SqlDefaultPrivilegesGrantInfo | undefined {
  if (
    !isSqlWord(tokens[0], "ALTER") ||
    !isSqlWord(tokens[1], "DEFAULT") ||
    !isSqlWord(tokens[2], "PRIVILEGES")
  ) {
    return undefined;
  }

  let index = 3;
  if (isSqlWord(tokens[index], "FOR")) {
    index++;
    if (!isSqlWord(tokens[index], "ROLE") && !isSqlWord(tokens[index], "USER")) {
      return undefined;
    }
    index++;
    const targetRoles = parseRoleSpecList(
      tokens,
      index,
      new Set(["IN", "GRANT", "REVOKE"]),
    );
    if (targetRoles === undefined) return undefined;
    index = targetRoles.nextIndex;
  }

  if (isSqlWord(tokens[index], "IN")) {
    index++;
    if (!isSqlWord(tokens[index], "SCHEMA")) return undefined;
    index++;
    const schemas = parseIdentifierList(tokens, index, new Set(["GRANT", "REVOKE"]));
    if (schemas === undefined) return undefined;
    index = schemas.nextIndex;
  }

  if (isSqlWord(tokens[index], "REVOKE")) return undefined;
  if (!isSqlWord(tokens[index], "GRANT")) return undefined;
  index++;

  const privilegeList = parsePrivilegeList(tokens, index);
  if (privilegeList === undefined) return undefined;
  index = privilegeList.nextIndex;
  if (!isSqlWord(tokens[index], "ON")) return undefined;
  index++;

  const kindToken = tokens[index];
  let objectType: SqlGrantObjectType;
  if (isSqlWord(kindToken, "TABLES")) objectType = "table";
  else if (isSqlWord(kindToken, "SEQUENCES")) objectType = "sequence";
  else if (isSqlWord(kindToken, "FUNCTIONS")) objectType = "function";
  else if (isSqlWord(kindToken, "PROCEDURES")) objectType = "procedure";
  else if (isSqlWord(kindToken, "ROUTINES")) objectType = "routine";
  else if (isSqlWord(kindToken, "TYPES") || isSqlWord(kindToken, "SCHEMAS")) {
    objectType = "other";
  } else return undefined;
  index++;

  if (!isSqlWord(tokens[index], "TO")) return undefined;
  const roleList = parseRoleSpecList(
    tokens,
    index + 1,
    new Set(["WITH", "GRANTED"]),
  );
  if (roleList === undefined) return undefined;
  const trailing = skipGrantTrailingOptions(tokens, roleList.nextIndex);
  if (trailing === undefined) return undefined;

  return {
    objectType,
    allPrivileges: privilegeList.allPrivileges,
    privileges: privilegeList.privileges,
    roles: roleList.roles,
  };
}

const ROUTINE_OPTION_START_WORDS: ReadonlySet<string> = new Set([
  "AS",
  "LANGUAGE",
  "TRANSFORM",
  "WINDOW",
  "IMMUTABLE",
  "STABLE",
  "VOLATILE",
  "LEAKPROOF",
  "CALLED",
  "RETURNS",
  "STRICT",
  "EXTERNAL",
  "SECURITY",
  "PARALLEL",
  "COST",
  "ROWS",
  "SUPPORT",
  "SET",
  "NOT",
  "BEGIN",
]);

function isRoutineOptionStart(token: SqlToken | undefined): boolean {
  return isWordInSet(token, ROUTINE_OPTION_START_WORDS);
}

interface ParsedRoutineHeader {
  readonly kind: SqlRoutineKind;
  readonly optionsStart: number;
}

function parseRoutineHeader(tokens: readonly SqlToken[]): ParsedRoutineHeader | undefined {
  if (!isSqlWord(tokens[0], "CREATE")) return undefined;
  let index = 1;
  if (isSqlWord(tokens[index], "OR") && isSqlWord(tokens[index + 1], "REPLACE")) {
    index += 2;
  }

  let kind: SqlRoutineKind;
  if (isSqlWord(tokens[index], "FUNCTION")) {
    kind = "function";
    index++;
  } else if (isSqlWord(tokens[index], "PROCEDURE")) {
    kind = "procedure";
    index++;
  } else {
    return undefined;
  }

  const name = parseSqlTableName(tokens, index);
  if (name === undefined) return undefined;
  index = name.nextIndex;
  if (!isSqlPunct(tokens[index], "(")) return undefined;
  const closeIndex = findMatchingParen(tokens, index);
  if (closeIndex === -1) return undefined;
  index = closeIndex + 1;

  if (kind === "function" && isSqlWord(tokens[index], "RETURNS")) {
    index++;
    if (isSqlWord(tokens[index], "TABLE") && isSqlPunct(tokens[index + 1], "(")) {
      const tableCloseIndex = findMatchingParen(tokens, index + 1);
      if (tableCloseIndex === -1) return undefined;
      index = tableCloseIndex + 1;
    } else {
      const typeStart = index;
      let depth = 0;
      while (index < tokens.length) {
        const token = tokens[index];
        if (token === undefined) break;
        if (token.kind === "punct") {
          if (token.text === "(") depth++;
          else if (token.text === ")") {
            if (depth === 0) return undefined;
            depth--;
          }
          index++;
          continue;
        }
        if (depth === 0 && isRoutineOptionStart(token)) break;
        index++;
      }
      if (index === typeStart) return undefined;
    }
  }

  return { kind, optionsStart: index };
}

interface ParsedSetOption {
  readonly parameter: string;
  readonly clause: SqlSearchPathClause;
  readonly nextIndex: number;
}

interface ParsedSearchPathValues {
  readonly values: readonly string[];
  readonly nextIndex: number;
  readonly malformed: boolean;
}

interface ParsedSearchPathStringSegment {
  readonly value: string;
  readonly malformed: boolean;
}

function parseSearchPathStringSegment(segment: string): ParsedSearchPathStringSegment {
  const trimmed = segment.trim();
  if (trimmed.length === 0) return { value: "", malformed: false };
  if (!trimmed.includes('"')) return { value: trimmed, malformed: false };
  if (!trimmed.startsWith('"')) return { value: trimmed, malformed: true };

  let value = "";
  let index = 1;
  let closed = false;
  while (index < trimmed.length) {
    const ch = trimmed.charAt(index);
    if (ch === "\\" && index + 1 < trimmed.length) {
      value += trimmed.charAt(index + 1);
      index += 2;
      continue;
    }
    if (ch === '"') {
      if (trimmed.charAt(index + 1) === '"') {
        value += '"';
        index += 2;
        continue;
      }
      closed = true;
      index++;
      break;
    }
    value += ch;
    index++;
  }
  if (!closed) return { value, malformed: true };
  const trailing = trimmed.slice(index).trim();
  return { value, malformed: trailing.length > 0 };
}

function parseSearchPathStringList(raw: string): {
  readonly values: readonly string[];
  readonly malformed: boolean;
} {
  if (raw.trim().length === 0) return { values: [], malformed: false };
  const segments: string[] = [];
  let current = "";
  let inQuote = false;
  let malformed = false;
  for (let index = 0; index < raw.length; index++) {
    const ch = raw.charAt(index);
    if (inQuote) {
      if (ch === "\\" && index + 1 < raw.length) {
        current += ch + raw.charAt(index + 1);
        index++;
        continue;
      }
      if (ch === '"') {
        if (raw.charAt(index + 1) === '"') {
          current += '""';
          index++;
          continue;
        }
        inQuote = false;
      }
      current += ch;
      continue;
    }
    if (ch === '"') {
      inQuote = true;
      current += ch;
      continue;
    }
    if (ch === ",") {
      segments.push(current);
      current = "";
      continue;
    }
    current += ch;
  }
  if (inQuote) malformed = true;
  segments.push(current);

  const values: string[] = [];
  for (const segment of segments) {
    const parsed = parseSearchPathStringSegment(segment);
    if (parsed.malformed) malformed = true;
    values.push(parsed.value);
  }
  return { values, malformed };
}

function parseSearchPathValueItem(
  tokens: readonly SqlToken[],
  startIndex: number,
): { readonly values: readonly string[]; readonly nextIndex: number; readonly malformed: boolean } | undefined {
  const token = tokens[startIndex];
  if (token === undefined) return undefined;
  if (token.kind === "word") {
    return { values: [token.text.toLowerCase()], nextIndex: startIndex + 1, malformed: false };
  }
  if (token.kind === "quoted") {
    return { values: [token.text], nextIndex: startIndex + 1, malformed: false };
  }
  if (token.kind === "string") {
    const parsed = parseSearchPathStringList(token.text);
    return { values: parsed.values, nextIndex: startIndex + 1, malformed: parsed.malformed };
  }
  if (token.kind === "number") {
    return { values: [token.text], nextIndex: startIndex + 1, malformed: false };
  }
  if (isSqlPunct(token, "$")) {
    const next = tokens[startIndex + 1];
    if (next !== undefined && (next.kind === "word" || next.kind === "quoted")) {
      const suffix = next.kind === "word" ? next.text.toLowerCase() : next.text;
      return { values: [`$${suffix}`], nextIndex: startIndex + 2, malformed: false };
    }
  }
  return undefined;
}

function skipRoutineOptionPayload(tokens: readonly SqlToken[], startIndex: number): number {
  let index = startIndex;
  let depth = 0;
  while (index < tokens.length) {
    const token = tokens[index];
    if (token === undefined) break;
    if (token.kind === "punct") {
      if (token.text === "(") depth++;
      else if (token.text === ")" && depth > 0) depth--;
      index++;
      continue;
    }
    if (depth === 0 && isRoutineOptionStart(token)) break;
    index++;
  }
  return index;
}

function parseSearchPathValueList(
  tokens: readonly SqlToken[],
  startIndex: number,
): ParsedSearchPathValues {
  let index = startIndex;
  const values: string[] = [];
  let malformed = false;
  if (index >= tokens.length || isRoutineOptionStart(tokens[index])) {
    return { values, nextIndex: index, malformed: true };
  }

  let needValue = true;
  while (index < tokens.length) {
    const token = tokens[index];
    if (token === undefined) break;
    if (needValue) {
      if (isRoutineOptionStart(token)) {
        malformed = true;
        break;
      }
      if (isSqlPunct(token, ",")) {
        malformed = true;
        index++;
        continue;
      }
      const item = parseSearchPathValueItem(tokens, index);
      if (item === undefined) {
        malformed = true;
        index++;
        continue;
      }
      if (item.malformed) malformed = true;
      values.push(...item.values);
      index = item.nextIndex;
      needValue = false;
      continue;
    }
    if (isSqlPunct(tokens[index], ",")) {
      index++;
      needValue = true;
      continue;
    }
    if (isRoutineOptionStart(tokens[index])) break;
    malformed = true;
    index = skipRoutineOptionPayload(tokens, index);
    break;
  }

  if (needValue && values.length > 0) malformed = true;
  return { values, nextIndex: index, malformed };
}

function parseSetOption(
  tokens: readonly SqlToken[],
  startIndex: number,
): ParsedSetOption | undefined {
  let index = startIndex;
  const firstName = tokens[index];
  if (firstName === undefined || !isSqlIdentifier(firstName)) return undefined;
  const parts: string[] = [canonicalSqlIdentifier(firstName)];
  index++;
  while (isSqlPunct(tokens[index], ".")) {
    const next = tokens[index + 1];
    if (next === undefined || !isSqlIdentifier(next)) break;
    parts.push(canonicalSqlIdentifier(next));
    index += 2;
  }
  const parameter = parts.join(".");

  if (isSqlWord(tokens[index], "FROM") && isSqlWord(tokens[index + 1], "CURRENT")) {
    index += 2;
    let malformed = false;
    if (index < tokens.length && !isRoutineOptionStart(tokens[index])) {
      malformed = true;
      index = skipRoutineOptionPayload(tokens, index);
    }
    return {
      parameter,
      clause: malformed ? { kind: "malformed" } : { kind: "dynamic" },
      nextIndex: index,
    };
  }

  let hasOperator = false;
  if (isSqlWord(tokens[index], "TO")) {
    index++;
    hasOperator = true;
  } else if (isSqlPunct(tokens[index], "=")) {
    index++;
    hasOperator = true;
  }
  if (!hasOperator) {
    return {
      parameter,
      clause: { kind: "malformed" },
      nextIndex: skipRoutineOptionPayload(tokens, index),
    };
  }

  const parsedValues = parseSearchPathValueList(tokens, index);
  return {
    parameter,
    clause: parsedValues.malformed
      ? { kind: "malformed" }
      : { kind: "fixed", values: parsedValues.values },
    nextIndex: parsedValues.nextIndex,
  };
}

function isSafeSearchPathValue(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  if (normalized.length === 0) return false;
  if (normalized === "pg_temp" || normalized.startsWith("pg_temp_")) return false;
  if (normalized === "$user") return false;
  if (normalized === "default") return false;
  return true;
}

export function isSqlSearchPathHardened(clauses: readonly SqlSearchPathClause[]): boolean {
  if (clauses.length === 0) return false;
  return clauses.every(
    (clause) =>
      clause.kind === "fixed" &&
      clause.values.length > 0 &&
      clause.values.every(isSafeSearchPathValue),
  );
}

export function parseSqlCreateRoutine(
  tokens: readonly SqlToken[],
): SqlCreateRoutineInfo | undefined {
  const header = parseRoutineHeader(tokens);
  if (header === undefined) return undefined;

  let index = header.optionsStart;
  let securityDefiner = false;
  const searchPathClauses: SqlSearchPathClause[] = [];

  while (index < tokens.length) {
    const token = tokens[index];
    if (token === undefined) break;
    if (isSqlWord(token, "BEGIN")) break;
    if (isSqlWord(token, "EXTERNAL") && isSqlWord(tokens[index + 1], "SECURITY")) {
      index++;
      continue;
    }
    if (isSqlWord(token, "SECURITY")) {
      if (isSqlWord(tokens[index + 1], "DEFINER")) {
        securityDefiner = true;
        index += 2;
        continue;
      }
      if (isSqlWord(tokens[index + 1], "INVOKER")) {
        index += 2;
        continue;
      }
      index++;
      continue;
    }
    if (isSqlWord(token, "SET")) {
      const parsedSet = parseSetOption(tokens, index + 1);
      if (parsedSet === undefined) {
        index++;
        continue;
      }
      if (parsedSet.parameter === "search_path") {
        searchPathClauses.push(parsedSet.clause);
      }
      index = parsedSet.nextIndex;
      continue;
    }
    if (
      isSqlWord(token, "AS") ||
      isSqlWord(token, "LANGUAGE") ||
      isSqlWord(token, "TRANSFORM") ||
      isSqlWord(token, "COST") ||
      isSqlWord(token, "ROWS") ||
      isSqlWord(token, "SUPPORT") ||
      isSqlWord(token, "PARALLEL") ||
      isSqlWord(token, "CALLED") ||
      isSqlWord(token, "RETURNS")
    ) {
      index = skipRoutineOptionPayload(tokens, index + 1);
      continue;
    }
    index++;
  }

  return {
    kind: header.kind,
    securityDefiner,
    searchPathClauses,
  };
}
