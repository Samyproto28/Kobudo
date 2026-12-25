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
