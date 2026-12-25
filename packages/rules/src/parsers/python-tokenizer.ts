import type { AddedLine } from "../types.js";
import { joinContinuedLines } from "./string-continuation.js";

export type PythonTokenKind = "ident" | "number" | "string" | "punct" | "newline";

export interface PythonToken {
  readonly kind: PythonTokenKind;
  readonly text: string;
  readonly line: number;
  readonly dynamic: boolean;
}

export interface PythonTokenBlock {
  readonly tokens: readonly PythonToken[];
}

type StringMode =
  | { readonly kind: "none" }
  | {
      readonly kind: "triple";
      readonly quote: "'" | '"';
      readonly dynamic: boolean;
      readonly startLine: number;
      readonly raw: string;
    }
  | {
      readonly kind: "single";
      readonly quote: "'" | '"';
      readonly dynamic: boolean;
      readonly startLine: number;
      readonly raw: string;
    };

interface ScanState {
  readonly stringMode: StringMode;
  readonly depth: number;
}

const NO_STRING: StringMode = { kind: "none" };

function isIdentStart(ch: string): boolean {
  return (ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_";
}

function isIdentPart(ch: string): boolean {
  return isIdentStart(ch) || (ch >= "0" && ch <= "9");
}

function isDigit(ch: string): boolean {
  return ch >= "0" && ch <= "9";
}

function isWhitespace(ch: string): boolean {
  return ch === " " || ch === "\t" || ch === "\r" || ch === "\n" || ch === "\f";
}

function isStringPrefix(word: string): boolean {
  if (word.length === 0 || word.length > 2) return false;
  for (let index = 0; index < word.length; index++) {
    const ch = word.charAt(index);
    const lower = ch >= "A" && ch <= "Z" ? String.fromCharCode(ch.charCodeAt(0) + 32) : ch;
    if (lower !== "r" && lower !== "u" && lower !== "b" && lower !== "f") return false;
  }
  return true;
}

function prefixHasF(word: string): boolean {
  for (let index = 0; index < word.length; index++) {
    const ch = word.charAt(index);
    if (ch === "f" || ch === "F") return true;
  }
  return false;
}

interface QuotedScan {
  readonly closed: boolean;
  readonly nextIndex: number;
  readonly trailingBackslash: boolean;
}

function scanQuotedLine(text: string, start: number, quote: "'" | '"'): QuotedScan {
  let index = start;
  while (index < text.length) {
    const ch = text.charAt(index);
    if (ch === "\\") {
      const next = text.charAt(index + 1);
      if (index + 1 >= text.length || (next === "\r" && index + 2 >= text.length)) {
        return { closed: false, nextIndex: text.length, trailingBackslash: true };
      }
      index += 2;
      continue;
    }
    if (ch === quote) {
      return { closed: true, nextIndex: index + 1, trailingBackslash: false };
    }
    index++;
  }
  return { closed: false, nextIndex: text.length, trailingBackslash: false };
}

function isTripleAt(text: string, index: number, quote: "'" | '"'): boolean {
  return (
    text.charAt(index) === quote &&
    text.charAt(index + 1) === quote &&
    text.charAt(index + 2) === quote
  );
}

function findTripleClose(text: string, start: number, quote: "'" | '"'): number {
  let index = start;
  while (index < text.length) {
    const ch = text.charAt(index);
    if (ch === "\\") {
      index += 2;
      continue;
    }
    if (isTripleAt(text, index, quote)) return index;
    index++;
  }
  return -1;
}

function scanLine(
  text: string,
  line: number,
  inputState: ScanState,
  tokens: PythonToken[],
): ScanState {
  let mode = inputState.stringMode;
  let depth = inputState.depth;
  let index = 0;
  let lineContinues = false;

  while (index < text.length) {
    if (mode.kind === "triple") {
      const close = findTripleClose(text, index, mode.quote);
      if (close === -1) {
        return {
          stringMode: { ...mode, raw: `${mode.raw}\n${text.slice(index)}` },
          depth,
        };
      }
      tokens.push({
        kind: "string",
        text: joinContinuedLines(`${mode.raw}\n${text.slice(index, close + 3)}`),
        line: mode.startLine,
        dynamic: mode.dynamic,
      });
      index = close + 3;
      mode = NO_STRING;
      continue;
    }

    if (mode.kind === "single") {
      const scanned = scanQuotedLine(text, index, mode.quote);
      if (scanned.closed) {
        tokens.push({
          kind: "string",
          text: joinContinuedLines(
            `${mode.raw}\n${text.slice(index, scanned.nextIndex)}`,
          ),
          line: mode.startLine,
          dynamic: mode.dynamic,
        });
        index = scanned.nextIndex;
        mode = NO_STRING;
        continue;
      }
      if (scanned.trailingBackslash) {
        return {
          stringMode: { ...mode, raw: `${mode.raw}\n${text.slice(index)}` },
          depth,
        };
      }
      tokens.push({
        kind: "string",
        text: joinContinuedLines(`${mode.raw}\n${text.slice(index)}`),
        line: mode.startLine,
        dynamic: mode.dynamic,
      });
      index = text.length;
      mode = NO_STRING;
      break;
    }

    const ch = text.charAt(index);

    if (isWhitespace(ch)) {
      index++;
      continue;
    }

    if (ch === "#") {
      index = text.length;
      break;
    }

    if (ch === "\\") {
      const isLineEnd =
        index === text.length - 1 ||
        (index === text.length - 2 && text.charAt(index + 1) === "\r");
      if (isLineEnd) {
        lineContinues = true;
        index = text.length;
        break;
      }
      tokens.push({ kind: "punct", text: ch, line, dynamic: false });
      index++;
      continue;
    }

    if (isIdentStart(ch)) {
      let end = index + 1;
      while (end < text.length && isIdentPart(text.charAt(end))) end++;
      const word = text.slice(index, end);
      const quote = text.charAt(end);
      if ((quote === "'" || quote === '"') && isStringPrefix(word)) {
        const dynamic = prefixHasF(word);
        if (isTripleAt(text, end, quote)) {
          const close = findTripleClose(text, end + 3, quote);
          if (close === -1) {
            mode = {
              kind: "triple",
              quote,
              dynamic,
              startLine: line,
              raw: text.slice(index),
            };
            index = text.length;
            break;
          }
          tokens.push({ kind: "string", text: text.slice(index, close + 3), line, dynamic });
          index = close + 3;
          continue;
        }
        const scanned = scanQuotedLine(text, end + 1, quote);
        if (scanned.closed) {
          tokens.push({
            kind: "string",
            text: text.slice(index, scanned.nextIndex),
            line,
            dynamic,
          });
          index = scanned.nextIndex;
          continue;
        }
        if (scanned.trailingBackslash) {
          mode = {
            kind: "single",
            quote,
            dynamic,
            startLine: line,
            raw: text.slice(index),
          };
          index = text.length;
          break;
        }
        tokens.push({ kind: "string", text: text.slice(index), line, dynamic });
        index = text.length;
        break;
      }
      tokens.push({ kind: "ident", text: word, line, dynamic: false });
      index = end;
      continue;
    }

    if (ch === "'" || ch === '"') {
      if (isTripleAt(text, index, ch)) {
        const close = findTripleClose(text, index + 3, ch);
        if (close === -1) {
          mode = {
            kind: "triple",
            quote: ch,
            dynamic: false,
            startLine: line,
            raw: text.slice(index),
          };
          index = text.length;
          break;
        }
        tokens.push({ kind: "string", text: text.slice(index, close + 3), line, dynamic: false });
        index = close + 3;
        continue;
      }
      const scanned = scanQuotedLine(text, index + 1, ch);
      if (scanned.closed) {
        tokens.push({
          kind: "string",
          text: text.slice(index, scanned.nextIndex),
          line,
          dynamic: false,
        });
        index = scanned.nextIndex;
        continue;
      }
      if (scanned.trailingBackslash) {
        mode = {
          kind: "single",
          quote: ch,
          dynamic: false,
          startLine: line,
          raw: text.slice(index),
        };
        index = text.length;
        break;
      }
      tokens.push({ kind: "string", text: text.slice(index), line, dynamic: false });
      index = text.length;
      break;
    }

    if (isDigit(ch)) {
      let end = index + 1;
      while (end < text.length) {
        const next = text.charAt(end);
        if (!isIdentPart(next) && next !== ".") break;
        end++;
      }
      tokens.push({ kind: "number", text: text.slice(index, end), line, dynamic: false });
      index = end;
      continue;
    }

    if (ch === "(" || ch === "[" || ch === "{") {
      depth++;
    } else if (ch === ")" || ch === "]" || ch === "}") {
      depth = depth > 0 ? depth - 1 : 0;
    }
    tokens.push({ kind: "punct", text: ch, line, dynamic: false });
    index++;
  }

  if (!lineContinues && depth === 0 && mode.kind === "none") {
    tokens.push({ kind: "newline", text: "\n", line, dynamic: false });
  }

  return { stringMode: mode, depth };
}

export function tokenizePythonAddedLines(
  addedLines: readonly AddedLine[],
): readonly PythonTokenBlock[] {
  const ordered = [...addedLines].sort((a, b) => a.line - b.line);
  const blocks: PythonTokenBlock[] = [];
  let tokens: PythonToken[] = [];
  let state: ScanState = { stringMode: NO_STRING, depth: 0 };
  let previousLine: number | null = null;

  const flushPendingString = (): void => {
    const mode = state.stringMode;
    if (mode.kind === "triple" || mode.kind === "single") {
      tokens.push({
        kind: "string",
        text: joinContinuedLines(mode.raw),
        line: mode.startLine,
        dynamic: mode.dynamic,
      });
      state = { ...state, stringMode: NO_STRING };
    }
  };

  const flush = (): void => {
    if (tokens.length > 0) {
      blocks.push({ tokens });
      tokens = [];
    }
  };

  for (const addedLine of ordered) {
    if (previousLine === null || addedLine.line !== previousLine + 1) {
      flushPendingString();
      flush();
      state = { stringMode: NO_STRING, depth: 0 };
    }
    state = scanLine(addedLine.text, addedLine.line, state, tokens);
    previousLine = addedLine.line;
  }
  flushPendingString();
  flush();

  return blocks;
}

export function isPythonPunct(token: PythonToken | undefined, value: string): boolean {
  return token !== undefined && token.kind === "punct" && token.text === value;
}

export function isPythonIdent(token: PythonToken | undefined, value?: string): boolean {
  return (
    token !== undefined &&
    token.kind === "ident" &&
    (value === undefined || token.text === value)
  );
}

export function findPythonMatching(
  tokens: readonly PythonToken[],
  openIndex: number,
): number {
  const open = tokens[openIndex];
  if (open === undefined || open.kind !== "punct") return -1;
  if (open.text !== "(" && open.text !== "[" && open.text !== "{") return -1;

  const stack: string[] = [];
  for (let index = openIndex; index < tokens.length; index++) {
    const token = tokens[index];
    if (token === undefined || token.kind !== "punct") continue;
    if (token.text === "(") stack.push(")");
    else if (token.text === "[") stack.push("]");
    else if (token.text === "{") stack.push("}");
    else if (token.text === ")" || token.text === "]" || token.text === "}") {
      const expected = stack.pop();
      if (expected !== token.text) return -1;
      if (stack.length === 0) return index;
    }
  }
  return -1;
}

export function splitPythonArguments(
  tokens: readonly PythonToken[],
  openIndex: number,
  closeIndex: number,
): readonly (readonly PythonToken[])[] {
  const args: PythonToken[][] = [];
  let current: PythonToken[] = [];
  let depth = 0;

  for (let index = openIndex + 1; index < closeIndex; index++) {
    const token = tokens[index];
    if (token === undefined || token.kind === "newline") continue;
    if (token.kind === "punct") {
      if (token.text === "(" || token.text === "[" || token.text === "{") {
        depth++;
      } else if (token.text === ")" || token.text === "]" || token.text === "}") {
        depth = depth > 0 ? depth - 1 : 0;
      } else if (depth === 0 && token.text === ",") {
        if (current.length > 0) args.push(current);
        current = [];
        continue;
      }
    }
    current.push(token);
  }

  if (current.length > 0) args.push(current);
  return args;
}

function stripNewlines(tokens: readonly PythonToken[]): readonly PythonToken[] {
  return tokens.filter((token) => token.kind !== "newline");
}

export function unwrapPythonParens(tokens: readonly PythonToken[]): readonly PythonToken[] {
  const items = stripNewlines(tokens);
  let start = 0;
  let end = items.length - 1;
  while (
    start < end &&
    isPythonPunct(items[start], "(") &&
    isPythonPunct(items[end], ")") &&
    findPythonMatching(items, start) === end
  ) {
    start++;
    end--;
  }
  return items.slice(start, end + 1);
}

function splitTopLevelCommas(
  tokens: readonly PythonToken[],
): readonly (readonly PythonToken[])[] {
  const parts: PythonToken[][] = [];
  let current: PythonToken[] = [];
  let depth = 0;

  for (const token of tokens) {
    if (token.kind === "punct") {
      if (token.text === "(" || token.text === "[" || token.text === "{") {
        depth++;
      } else if (token.text === ")" || token.text === "]" || token.text === "}") {
        depth = depth > 0 ? depth - 1 : 0;
      } else if (depth === 0 && token.text === ",") {
        if (current.length > 0) parts.push(current);
        current = [];
        continue;
      }
    }
    current.push(token);
  }

  if (current.length > 0) parts.push(current);
  return parts;
}

function hasTopLevelComma(tokens: readonly PythonToken[]): boolean {
  let depth = 0;
  for (const token of tokens) {
    if (token.kind !== "punct") continue;
    if (token.text === "(" || token.text === "[" || token.text === "{") {
      depth++;
    } else if (token.text === ")" || token.text === "]" || token.text === "}") {
      depth = depth > 0 ? depth - 1 : 0;
    } else if (depth === 0 && token.text === ",") {
      return true;
    }
  }
  return false;
}

function isStaticSequence(tokens: readonly PythonToken[], depth: number): boolean {
  if (tokens.length === 0) return true;
  const parts = splitTopLevelCommas(tokens);
  if (parts.length === 0) return false;
  return parts.every((part) => isStaticLiteral(part, depth + 1));
}

function isStaticLiteral(tokens: readonly PythonToken[], depth: number): boolean {
  if (depth > 8) return false;
  const items = stripNewlines(tokens);
  if (items.length === 0) return false;
  const first = items[0];
  const last = items[items.length - 1];

  if (
    isPythonPunct(first, "(") &&
    isPythonPunct(last, ")") &&
    findPythonMatching(items, 0) === items.length - 1
  ) {
    const inner = items.slice(1, -1);
    if (inner.length === 0) return false;
    if (hasTopLevelComma(inner)) return isStaticSequence(inner, depth + 1);
    return isStaticLiteral(inner, depth + 1);
  }

  if (
    (isPythonPunct(first, "[") || isPythonPunct(first, "{")) &&
    findPythonMatching(items, 0) === items.length - 1
  ) {
    return isStaticSequence(items.slice(1, -1), depth + 1);
  }

  if (items.every((token) => token.kind === "string" && !token.dynamic)) return true;
  if (items.length === 1 && items[0]?.kind === "number") return true;
  return false;
}

export function isPythonStaticLiteral(tokens: readonly PythonToken[]): boolean {
  return isStaticLiteral(tokens, 0);
}
