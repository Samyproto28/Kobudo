export interface SqlSourceLine {
  readonly line: number;
  readonly text: string;
}

export type SqlTokenKind = "word" | "quoted" | "string" | "number" | "dollar" | "punct";

export interface SqlToken {
  readonly kind: SqlTokenKind;
  readonly text: string;
  readonly line: number;
}

type LexState =
  | { readonly kind: "normal" }
  | { readonly kind: "block-comment"; readonly depth: number }
  | { readonly kind: "single-quoted"; readonly value: string; readonly startLine: number }
  | { readonly kind: "quoted-ident"; readonly value: string; readonly startLine: number }
  | { readonly kind: "dollar-quoted"; readonly delimiter: string };

const NORMAL_STATE: LexState = { kind: "normal" };

function isWhitespace(ch: string): boolean {
  return ch === " " || ch === "\t" || ch === "\r" || ch === "\n" || ch === "\f" || ch === "\v";
}

function isWordStart(ch: string): boolean {
  return (ch >= "A" && ch <= "Z") || (ch >= "a" && ch <= "z") || ch === "_";
}

function isWordPart(ch: string): boolean {
  return isWordStart(ch) || (ch >= "0" && ch <= "9") || ch === "$";
}

function isDigit(ch: string): boolean {
  return ch >= "0" && ch <= "9";
}

function isDollarTagStart(ch: string): boolean {
  return isWordStart(ch);
}

function isDollarTagPart(ch: string): boolean {
  return isWordStart(ch) || isDigit(ch);
}

function readDollarDelimiter(text: string, index: number): string | undefined {
  if (text.charAt(index) !== "$") return undefined;
  if (text.charAt(index + 1) === "$") return "$$";
  if (!isDollarTagStart(text.charAt(index + 1))) return undefined;

  let cursor = index + 2;
  while (cursor < text.length && isDollarTagPart(text.charAt(cursor))) cursor++;
  if (text.charAt(cursor) === "$") return text.slice(index, cursor + 1);
  return undefined;
}

interface QuoteScan {
  readonly closed: boolean;
  readonly value: string;
  readonly nextIndex: number;
}

function scanQuotedText(
  text: string,
  startIndex: number,
  initialValue: string,
  quote: "'" | '"',
): QuoteScan {
  let cursor = startIndex;
  let value = initialValue;
  while (cursor < text.length) {
    const ch = text.charAt(cursor);
    if (ch === quote) {
      if (text.charAt(cursor + 1) === quote) {
        value += quote;
        cursor += 2;
        continue;
      }
      return { closed: true, value, nextIndex: cursor + 1 };
    }
    value += ch;
    cursor++;
  }
  return { closed: false, value, nextIndex: text.length };
}

interface BlockScan {
  readonly closed: boolean;
  readonly depth: number;
  readonly nextIndex: number;
}

function scanBlockComment(text: string, startIndex: number, initialDepth: number): BlockScan {
  let depth = initialDepth;
  let cursor = startIndex;
  while (cursor < text.length) {
    const ch = text.charAt(cursor);
    const next = text.charAt(cursor + 1);
    if (ch === "/" && next === "*") {
      depth++;
      cursor += 2;
      continue;
    }
    if (ch === "*" && next === "/") {
      depth--;
      cursor += 2;
      if (depth === 0) return { closed: true, depth, nextIndex: cursor };
      continue;
    }
    cursor++;
  }
  return { closed: false, depth, nextIndex: text.length };
}

function lexSqlLine(
  text: string,
  lineNumber: number,
  initialState: LexState,
  tokens: SqlToken[],
): LexState {
  let state = initialState;
  let index = 0;

  while (index < text.length) {
    if (state.kind === "block-comment") {
      const scan = scanBlockComment(text, index, state.depth);
      if (!scan.closed) return { kind: "block-comment", depth: scan.depth };
      index = scan.nextIndex;
      state = NORMAL_STATE;
      continue;
    }

    if (state.kind === "single-quoted") {
      const scan = scanQuotedText(text, index, state.value, "'");
      if (!scan.closed) {
        return { kind: "single-quoted", value: scan.value, startLine: state.startLine };
      }
      tokens.push({ kind: "string", text: scan.value, line: state.startLine });
      index = scan.nextIndex;
      state = NORMAL_STATE;
      continue;
    }

    if (state.kind === "quoted-ident") {
      const scan = scanQuotedText(text, index, state.value, '"');
      if (!scan.closed) {
        return { kind: "quoted-ident", value: scan.value, startLine: state.startLine };
      }
      tokens.push({ kind: "quoted", text: scan.value, line: state.startLine });
      index = scan.nextIndex;
      state = NORMAL_STATE;
      continue;
    }

    if (state.kind === "dollar-quoted") {
      const closeIndex = text.indexOf(state.delimiter, index);
      if (closeIndex === -1) return state;
      index = closeIndex + state.delimiter.length;
      state = NORMAL_STATE;
      continue;
    }

    const ch = text.charAt(index);
    if (isWhitespace(ch)) {
      index++;
      continue;
    }

    if (ch === "-" && text.charAt(index + 1) === "-") {
      return NORMAL_STATE;
    }

    if (ch === "/" && text.charAt(index + 1) === "*") {
      const scan = scanBlockComment(text, index + 2, 1);
      if (!scan.closed) return { kind: "block-comment", depth: scan.depth };
      index = scan.nextIndex;
      continue;
    }

    if (ch === "'") {
      const scan = scanQuotedText(text, index + 1, "", "'");
      if (!scan.closed) {
        return { kind: "single-quoted", value: scan.value, startLine: lineNumber };
      }
      tokens.push({ kind: "string", text: scan.value, line: lineNumber });
      index = scan.nextIndex;
      continue;
    }

    if (ch === '"') {
      const scan = scanQuotedText(text, index + 1, "", '"');
      if (!scan.closed) {
        return { kind: "quoted-ident", value: scan.value, startLine: lineNumber };
      }
      tokens.push({ kind: "quoted", text: scan.value, line: lineNumber });
      index = scan.nextIndex;
      continue;
    }

    if (ch === "$") {
      const delimiter = readDollarDelimiter(text, index);
      if (delimiter !== undefined) {
        tokens.push({ kind: "dollar", text: delimiter, line: lineNumber });
        const closeIndex = text.indexOf(delimiter, index + delimiter.length);
        if (closeIndex === -1) return { kind: "dollar-quoted", delimiter };
        index = closeIndex + delimiter.length;
        continue;
      }
    }

    if (isWordStart(ch)) {
      let cursor = index + 1;
      while (cursor < text.length && isWordPart(text.charAt(cursor))) cursor++;
      tokens.push({ kind: "word", text: text.slice(index, cursor), line: lineNumber });
      index = cursor;
      continue;
    }

    if (isDigit(ch)) {
      let cursor = index + 1;
      while (cursor < text.length && isDigit(text.charAt(cursor))) cursor++;
      if (
        text.charAt(cursor) === "." &&
        isDigit(text.charAt(cursor + 1))
      ) {
        cursor++;
        while (cursor < text.length && isDigit(text.charAt(cursor))) cursor++;
      }
      tokens.push({ kind: "number", text: text.slice(index, cursor), line: lineNumber });
      index = cursor;
      continue;
    }

    tokens.push({ kind: "punct", text: ch, line: lineNumber });
    index++;
  }

  return state;
}

export function lexSqlAddedLines(
  addedLines: readonly SqlSourceLine[],
): readonly (readonly SqlToken[])[] {
  const ordered = [...addedLines].sort((a, b) => a.line - b.line);
  const runs: SqlToken[][] = [];
  let current: SqlToken[] | null = null;
  let state: LexState = NORMAL_STATE;
  let previousLine: number | null = null;

  for (const sourceLine of ordered) {
    if (current === null || previousLine === null || sourceLine.line !== previousLine + 1) {
      current = [];
      runs.push(current);
      state = NORMAL_STATE;
    }
    const text = typeof sourceLine.text === "string" ? sourceLine.text : "";
    state = lexSqlLine(text, sourceLine.line, state, current);
    previousLine = sourceLine.line;
  }

  return runs;
}
