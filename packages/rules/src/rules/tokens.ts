import { splitTokenArguments } from "../parsers/argument-splitter.js";
import { joinContinuedLines } from "../parsers/string-continuation.js";

export type TokenKind = "ident" | "number" | "string" | "template" | "punct";

export interface Token {
  readonly kind: TokenKind;
  readonly text: string;
  readonly dynamic: boolean;
  readonly line?: number;
}

export interface TokenizedAddedLine {
  readonly line: number;
  readonly tokens: readonly Token[];
}

type LexicalState =
  | { readonly kind: "code" }
  | { readonly kind: "block-comment" }
  | {
      readonly kind: "template";
      readonly raw: string;
      readonly dynamic: boolean;
      readonly startLine: number | undefined;
    }
  | {
      readonly kind: "quoted-string";
      readonly quote: "'" | '"';
      readonly raw: string;
      readonly startLine: number | undefined;
    };

const CODE_STATE: LexicalState = { kind: "code" };
const BLOCK_COMMENT_STATE: LexicalState = { kind: "block-comment" };

function lineField(line: number | undefined): { readonly line?: number } {
  return line === undefined ? {} : { line };
}

interface ScannedLine {
  readonly tokens: readonly Token[];
  readonly nextState: LexicalState;
}

const IDENT_START = /[A-Za-z_$]/;
const IDENT_PART = /[A-Za-z0-9_$]/;

const REGEX_PREFIX_KEYWORDS = new Set([
  "return",
  "case",
  "throw",
  "typeof",
  "void",
  "delete",
  "in",
  "of",
  "yield",
  "await",
  "else",
  "do",
  "instanceof",
  "new",
]);

function canStartRegex(previous: Token | undefined): boolean {
  if (previous === undefined) return true;
  if (previous.kind === "ident") return REGEX_PREFIX_KEYWORDS.has(previous.text);
  if (previous.kind !== "punct") return false;
  return previous.text !== ")" && previous.text !== "]" && previous.text !== "}";
}

export function tokenizeAddedLines(
  addedLines: readonly { readonly line: number; readonly text: string }[],
): readonly TokenizedAddedLine[] {
  const ordered = [...addedLines].sort((a, b) => a.line - b.line);
  const result: TokenizedAddedLine[] = [];
  let state: LexicalState = CODE_STATE;
  let previousLine: number | null = null;

  for (const addedLine of ordered) {
    if (previousLine === null || addedLine.line !== previousLine + 1) {
      state = CODE_STATE;
    }
    const scanned = scanLine(addedLine.text, state, addedLine.line);
    state = scanned.nextState;
    previousLine = addedLine.line;
    result.push({ line: addedLine.line, tokens: scanned.tokens });
  }

  return result;
}

export function tokenizeLine(line: string): readonly Token[] {
  return scanLine(line, CODE_STATE, undefined).tokens;
}

function scanLine(
  line: string,
  initialState: LexicalState,
  lineNumber: number | undefined,
): ScannedLine {
  const tokens: Token[] = [];
  let state = initialState;
  let i = 0;

  if (state.kind === "block-comment") {
    const end = line.indexOf("*/");
    if (end === -1) return { tokens, nextState: BLOCK_COMMENT_STATE };
    i = end + 2;
    state = CODE_STATE;
  } else if (state.kind === "template") {
    const continuation = scanTemplateContinuation(line, 0);
    const dynamic = state.dynamic || continuation.dynamic;
    if (!continuation.closed) {
      return {
        tokens,
        nextState: {
          kind: "template",
          raw: `${state.raw}\n${line}`,
          dynamic,
          startLine: state.startLine,
        },
      };
    }
    tokens.push({
      kind: "template",
      text: joinContinuedLines(
        `${state.raw}\n${line.slice(0, continuation.nextIndex)}`,
      ),
      dynamic,
      ...lineField(state.startLine),
    });
    i = continuation.nextIndex;
    state = CODE_STATE;
  } else if (state.kind === "quoted-string") {
    const continuation = scanQuotedContinuation(line, 0, state.quote);
    if (!continuation.closed) {
      if (continuation.continued) {
        return {
          tokens,
          nextState: {
            kind: "quoted-string",
            quote: state.quote,
            raw: `${state.raw}\n${line}`,
            startLine: state.startLine,
          },
        };
      }
      tokens.push({
        kind: "string",
        text: joinContinuedLines(`${state.raw}\n${line}`),
        dynamic: false,
        ...lineField(state.startLine),
      });
      return { tokens, nextState: CODE_STATE };
    }
    tokens.push({
      kind: "string",
      text: joinContinuedLines(
        `${state.raw}\n${line.slice(0, continuation.nextIndex)}`,
      ),
      dynamic: false,
      ...lineField(state.startLine),
    });
    i = continuation.nextIndex;
    state = CODE_STATE;
  }

  while (i < line.length) {
    const ch = line.charAt(i);

    if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") {
      i++;
      continue;
    }

    if (ch === "/" && line.charAt(i + 1) === "/") break;

    if (ch === "/" && line.charAt(i + 1) === "*") {
      const end = line.indexOf("*/", i + 2);
      if (end === -1) {
        state = BLOCK_COMMENT_STATE;
        break;
      }
      i = end + 2;
      continue;
    }

    if (ch === "'" || ch === '"') {
      const scanned = scanQuotedContinuation(line, i + 1, ch);
      if (scanned.closed) {
        tokens.push({
          kind: "string",
          text: line.slice(i, scanned.nextIndex),
          dynamic: false,
          ...lineField(lineNumber),
        });
        i = scanned.nextIndex;
        state = CODE_STATE;
      } else if (scanned.continued) {
        state = {
          kind: "quoted-string",
          quote: ch,
          raw: line.slice(i),
          startLine: lineNumber,
        };
        i = line.length;
      } else {
        tokens.push({
          kind: "string",
          text: line.slice(i),
          dynamic: false,
          ...lineField(lineNumber),
        });
        i = line.length;
        state = CODE_STATE;
      }
      continue;
    }

    if (ch === "`") {
      const scanned = scanTemplateLiteral(line, i);
      if (scanned.closed) {
        tokens.push({
          kind: "template",
          text: line.slice(i, scanned.end),
          dynamic: scanned.dynamic,
          ...lineField(lineNumber),
        });
        i = scanned.end;
        state = CODE_STATE;
      } else {
        state = {
          kind: "template",
          raw: line.slice(i),
          dynamic: scanned.dynamic,
          startLine: lineNumber,
        };
        i = line.length;
      }
      continue;
    }

    if (ch === "/" && canStartRegex(tokens[tokens.length - 1])) {
      let j = i + 1;
      let inClass = false;
      while (j < line.length) {
        const next = line.charAt(j);
        if (next === "\\") {
          j += 2;
          continue;
        }
        if (next === "[") inClass = true;
        else if (next === "]") inClass = false;
        else if (next === "/" && !inClass) {
          j++;
          break;
        }
        j++;
      }
      i = Math.min(j, line.length);
      continue;
    }

    if (IDENT_START.test(ch)) {
      let j = i + 1;
      while (j < line.length && IDENT_PART.test(line.charAt(j))) j++;
      tokens.push({ kind: "ident", text: line.slice(i, j), dynamic: false });
      i = j;
      continue;
    }

    if (ch >= "0" && ch <= "9") {
      let j = i + 1;
      while (j < line.length && /[0-9A-Za-z_.]/.test(line.charAt(j))) j++;
      tokens.push({ kind: "number", text: line.slice(i, j), dynamic: false });
      i = j;
      continue;
    }

    tokens.push({ kind: "punct", text: ch, dynamic: false });
    i++;
  }

  return { tokens, nextState: state };
}

function scanTemplateLiteral(
  line: string,
  start: number,
): { readonly end: number; readonly closed: boolean; readonly dynamic: boolean } {
  let j = start + 1;
  let dynamic = false;
  while (j < line.length) {
    const ch = line.charAt(j);
    if (ch === "\\") {
      j += 2;
      continue;
    }
    if (ch === "$" && line.charAt(j + 1) === "{") dynamic = true;
    if (ch === "`") return { end: Math.min(j + 1, line.length), closed: true, dynamic };
    j++;
  }
  return { end: line.length, closed: false, dynamic };
}

function scanTemplateContinuation(
  line: string,
  start: number,
): { readonly closed: boolean; readonly nextIndex: number; readonly dynamic: boolean } {
  let j = start;
  let dynamic = false;
  while (j < line.length) {
    const ch = line.charAt(j);
    if (ch === "\\") {
      j += 2;
      continue;
    }
    if (ch === "$" && line.charAt(j + 1) === "{") dynamic = true;
    if (ch === "`") return { closed: true, nextIndex: j + 1, dynamic };
    j++;
  }
  return { closed: false, nextIndex: line.length, dynamic };
}

function scanQuotedContinuation(
  line: string,
  start: number,
  quote: "'" | '"',
): { readonly closed: boolean; readonly continued: boolean; readonly nextIndex: number } {
  let j = start;
  while (j < line.length) {
    const ch = line.charAt(j);
    if (ch === "\\") {
      if (j + 1 >= line.length) {
        return { closed: false, continued: true, nextIndex: line.length };
      }
      j += 2;
      continue;
    }
    if (ch === quote) return { closed: true, continued: false, nextIndex: j + 1 };
    j++;
  }
  return { closed: false, continued: false, nextIndex: line.length };
}

export function hasMethodDeclarationSuffix(
  tokens: readonly Token[],
  closeIndex: number,
): boolean {
  if (closeIndex === -1) return false;
  return isPunct(tokens[closeIndex + 1], "{") || isPunct(tokens[closeIndex + 1], ":");
}

export function isPunct(token: Token | undefined, value: string): boolean {
  return token !== undefined && token.kind === "punct" && token.text === value;
}

export function isIdent(token: Token | undefined, value?: string): boolean {
  return (
    token !== undefined &&
    token.kind === "ident" &&
    (value === undefined || token.text === value)
  );
}

export function findMatching(tokens: readonly Token[], openIndex: number): number {
  const open = tokens[openIndex];
  if (open === undefined || open.kind !== "punct") return -1;

  let close = "";
  if (open.text === "(") close = ")";
  else if (open.text === "[") close = "]";
  else if (open.text === "{") close = "}";
  else return -1;

  let depth = 0;
  for (let i = openIndex; i < tokens.length; i++) {
    const token = tokens[i];
    if (token === undefined || token.kind !== "punct") continue;
    if (token.text === open.text) depth++;
    else if (token.text === close) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

export function splitArguments(
  tokens: readonly Token[],
  openIndex: number,
  closeIndex: number,
): readonly (readonly Token[])[] {
  return splitTokenArguments(tokens, openIndex, closeIndex);
}

export function unwrapParens(tokens: readonly Token[]): readonly Token[] {
  let start = 0;
  let end = tokens.length - 1;
  while (
    start < end &&
    isPunct(tokens[start], "(") &&
    isPunct(tokens[end], ")") &&
    findMatching(tokens, start) === end
  ) {
    start++;
    end--;
  }
  return tokens.slice(start, end + 1);
}

export function isStaticLiteral(tokens: readonly Token[]): boolean {
  const unwrapped = unwrapParens(tokens);
  if (unwrapped.length !== 1) return false;
  const token = unwrapped[0];
  if (token === undefined) return false;
  return token.kind === "string" || (token.kind === "template" && !token.dynamic);
}
