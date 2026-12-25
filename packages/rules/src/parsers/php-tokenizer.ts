export type PhpTokenKind =
  | "ident"
  | "variable"
  | "string"
  | "heredoc"
  | "number"
  | "punct"
  | "tag";

export interface PhpToken {
  readonly kind: PhpTokenKind;
  readonly text: string;
  readonly dynamic: boolean;
  readonly line: number;
}

export interface PhpTokenBlock {
  readonly tokens: readonly PhpToken[];
}

interface HtmlState {
  readonly kind: "html";
}

interface CodeState {
  readonly kind: "code";
}

interface BlockCommentState {
  readonly kind: "block-comment";
}

interface QuotedStringState {
  readonly kind: "quoted-string";
  readonly quote: "'" | '"';
  readonly startLine: number;
  readonly dynamic: boolean;
  readonly raw: string;
}

interface HeredocState {
  readonly kind: "heredoc";
  readonly label: string;
  readonly nowdoc: boolean;
  readonly startLine: number;
  readonly dynamic: boolean;
  readonly raw: string;
}

type LexState =
  | HtmlState
  | CodeState
  | BlockCommentState
  | QuotedStringState
  | HeredocState;

const HTML_STATE: HtmlState = { kind: "html" };
const CODE_STATE: CodeState = { kind: "code" };
const BLOCK_COMMENT_STATE: BlockCommentState = { kind: "block-comment" };

const MULTI_CHAR_PUNCTUATION = [
  "<=>",
  "===",
  "!==",
  "?->",
  "...",
  "**=",
  "??=",
  "<<=",
  ">>=",
  "->",
  "::",
  "=>",
  "??",
  "==",
  "!=",
  "<=",
  ">=",
  "&&",
  "||",
  "++",
  "--",
  "+=",
  "-=",
  "*=",
  "/=",
  ".=",
  "%=",
  "&=",
  "|=",
  "^=",
  "<<",
  ">>",
  "**",
  "<>",
] as const;

interface HeredocOpener {
  readonly label: string;
  readonly nowdoc: boolean;
}

interface QuotedScanResult {
  readonly closed: boolean;
  readonly nextIndex: number;
  readonly dynamic: boolean;
}

function isIdentStart(ch: string): boolean {
  if (ch.length === 0) return false;
  const code = ch.charCodeAt(0);
  return (
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    code === 95 ||
    code >= 128
  );
}

function isDigit(ch: string): boolean {
  if (ch.length === 0) return false;
  const code = ch.charCodeAt(0);
  return code >= 48 && code <= 57;
}

function isIdentPart(ch: string): boolean {
  return isIdentStart(ch) || isDigit(ch);
}

function isSpace(ch: string): boolean {
  return (
    ch === " " ||
    ch === "\t" ||
    ch === "\r" ||
    ch === "\n" ||
    ch === "\f" ||
    ch === "\v"
  );
}

function matchPhpOpenTag(text: string, index: number): number {
  if (
    text.length >= index + 5 &&
    text.slice(index, index + 5).toLowerCase() === "<?php"
  ) {
    const after = text.charAt(index + 5);
    if (after.length === 0 || !isIdentPart(after)) return 5;
  }
  if (text.startsWith("<?=", index)) return 3;
  return 2;
}

function beginsWithHtmlMarkup(text: string): boolean {
  return /^\s*<\/?[A-Za-z!]/.test(text);
}

function matchOperator(text: string, index: number): string | undefined {
  for (const operator of MULTI_CHAR_PUNCTUATION) {
    if (text.startsWith(operator, index)) return operator;
  }
  return undefined;
}

function parseHeredocOpener(text: string, start: number): HeredocOpener | undefined {
  let index = start;
  while (
    index < text.length &&
    (text.charAt(index) === " " || text.charAt(index) === "\t")
  ) {
    index++;
  }

  let quote: "'" | '"' | undefined;
  const quoteCandidate = text.charAt(index);
  if (quoteCandidate === "'" || quoteCandidate === '"') {
    quote = quoteCandidate;
    index++;
  }

  if (!isIdentStart(text.charAt(index))) return undefined;
  const labelStart = index;
  index++;
  while (index < text.length && isIdentPart(text.charAt(index))) index++;
  const label = text.slice(labelStart, index);

  if (quote !== undefined) {
    if (text.charAt(index) !== quote) return undefined;
    index++;
  }

  return { label, nowdoc: quote === "'" };
}

function isInterpolationStart(text: string, index: number): boolean {
  const ch = text.charAt(index);
  if (ch === "$") {
    const next = text.charAt(index + 1);
    return isIdentStart(next) || next === "{";
  }
  if (ch === "{") return text.charAt(index + 1) === "$";
  return false;
}

function lineHasInterpolation(text: string): boolean {
  let index = 0;
  while (index < text.length) {
    const ch = text.charAt(index);
    if (ch === "\\") {
      index += 2;
      continue;
    }
    if (isInterpolationStart(text, index)) return true;
    index++;
  }
  return false;
}

function scanQuotedContinuation(
  text: string,
  start: number,
  quote: "'" | '"',
  initialDynamic: boolean,
): QuotedScanResult {
  let dynamic = initialDynamic;
  let index = start;
  while (index < text.length) {
    const ch = text.charAt(index);
    if (ch === "\\") {
      index += 2;
      continue;
    }
    if (quote === '"' && isInterpolationStart(text, index)) dynamic = true;
    if (ch === quote) {
      return { closed: true, nextIndex: index + 1, dynamic };
    }
    index++;
  }
  return { closed: false, nextIndex: text.length, dynamic };
}

function findHeredocClose(text: string, label: string): number | undefined {
  let index = 0;
  while (
    index < text.length &&
    (text.charAt(index) === " " || text.charAt(index) === "\t")
  ) {
    index++;
  }
  if (!text.startsWith(label, index)) return undefined;
  const after = index + label.length;
  if (isIdentPart(text.charAt(after))) return undefined;
  return after;
}

function scanLine(
  lineNumber: number,
  text: string,
  initialState: LexState,
  tokens: PhpToken[],
): LexState {
  let state: LexState = initialState;
  let index = 0;

  if (state.kind === "code" && beginsWithHtmlMarkup(text)) {
    state = HTML_STATE;
  }

  while (index < text.length) {
    if (state.kind === "html") {
      const openIndex = text.indexOf("<?", index);
      if (openIndex === -1) return state;
      index = openIndex;
      const length = matchPhpOpenTag(text, index);
      tokens.push({
        kind: "tag",
        text: text.slice(index, index + length),
        dynamic: false,
        line: lineNumber,
      });
      index += length;
      state = CODE_STATE;
      continue;
    }

    if (state.kind === "block-comment") {
      const end = text.indexOf("*/", index);
      if (end === -1) return state;
      index = end + 2;
      state = CODE_STATE;
      continue;
    }

    if (state.kind === "quoted-string") {
      const scanned = scanQuotedContinuation(text, index, state.quote, state.dynamic);
      if (!scanned.closed) {
        return {
          kind: "quoted-string",
          quote: state.quote,
          startLine: state.startLine,
          dynamic: scanned.dynamic,
          raw: `${state.raw}${text.slice(index)}\n`,
        };
      }
      tokens.push({
        kind: "string",
        text: `${state.raw}${text.slice(index, scanned.nextIndex)}`,
        dynamic: scanned.dynamic,
        line: state.startLine,
      });
      index = scanned.nextIndex;
      state = CODE_STATE;
      continue;
    }

    if (state.kind === "heredoc") {
      const closeIndex = findHeredocClose(text, state.label);
      if (closeIndex === undefined) {
        const dynamic = state.nowdoc
          ? state.dynamic
          : state.dynamic || lineHasInterpolation(text);
        return {
          kind: "heredoc",
          label: state.label,
          nowdoc: state.nowdoc,
          startLine: state.startLine,
          dynamic,
          raw: `${state.raw}${text}\n`,
        };
      }
      const contentEnd = closeIndex - state.label.length;
      tokens.push({
        kind: "heredoc",
        text: `${state.raw}${text.slice(0, contentEnd)}`,
        dynamic: state.dynamic,
        line: state.startLine,
      });
      index = closeIndex;
      state = CODE_STATE;
      continue;
    }

    if (index >= text.length) break;
    const ch = text.charAt(index);

    if (isSpace(ch)) {
      index++;
      continue;
    }

    if (ch === "/" && text.charAt(index + 1) === "/") break;
    if (ch === "#") {
      if (text.charAt(index + 1) !== "[") break;
      tokens.push({ kind: "punct", text: "#", dynamic: false, line: lineNumber });
      index++;
      continue;
    }

    if (ch === "/" && text.charAt(index + 1) === "*") {
      const end = text.indexOf("*/", index + 2);
      if (end === -1) {
        state = BLOCK_COMMENT_STATE;
        break;
      }
      index = end + 2;
      continue;
    }

    if (text.startsWith("<?", index)) {
      const length = matchPhpOpenTag(text, index);
      tokens.push({
        kind: "tag",
        text: text.slice(index, index + length),
        dynamic: false,
        line: lineNumber,
      });
      index += length;
      continue;
    }

    if (text.startsWith("?>", index)) {
      tokens.push({ kind: "tag", text: "?>", dynamic: false, line: lineNumber });
      index += 2;
      state = HTML_STATE;
      continue;
    }

    if (text.startsWith("<<<", index)) {
      const opener = parseHeredocOpener(text, index + 3);
      if (opener !== undefined) {
        state = {
          kind: "heredoc",
          label: opener.label,
          nowdoc: opener.nowdoc,
          startLine: lineNumber,
          dynamic: false,
          raw: "",
        };
        index = text.length;
        break;
      }
    }

    if (ch === "'" || ch === '"') {
      const scanned = scanQuotedContinuation(text, index + 1, ch, false);
      if (scanned.closed) {
        tokens.push({
          kind: "string",
          text: text.slice(index, scanned.nextIndex),
          dynamic: scanned.dynamic,
          line: lineNumber,
        });
        index = scanned.nextIndex;
      } else {
        state = {
          kind: "quoted-string",
          quote: ch,
          startLine: lineNumber,
          dynamic: scanned.dynamic,
          raw: `${text.slice(index)}\n`,
        };
        index = text.length;
      }
      continue;
    }

    if (ch === "$") {
      if (isIdentStart(text.charAt(index + 1))) {
        let end = index + 2;
        while (end < text.length && isIdentPart(text.charAt(end))) end++;
        tokens.push({
          kind: "variable",
          text: text.slice(index, end),
          dynamic: true,
          line: lineNumber,
        });
        index = end;
      } else {
        tokens.push({ kind: "punct", text: "$", dynamic: false, line: lineNumber });
        index++;
      }
      continue;
    }

    if (isIdentStart(ch)) {
      let end = index + 1;
      while (end < text.length && isIdentPart(text.charAt(end))) end++;
      tokens.push({
        kind: "ident",
        text: text.slice(index, end),
        dynamic: false,
        line: lineNumber,
      });
      index = end;
      continue;
    }

    if (isDigit(ch)) {
      let end = index + 1;
      while (end < text.length) {
        const current = text.charAt(end);
        if (isIdentPart(current) || current === ".") end++;
        else break;
      }
      tokens.push({
        kind: "number",
        text: text.slice(index, end),
        dynamic: false,
        line: lineNumber,
      });
      index = end;
      continue;
    }

    const operator = matchOperator(text, index);
    if (operator !== undefined) {
      tokens.push({
        kind: "punct",
        text: operator,
        dynamic: false,
        line: lineNumber,
      });
      index += operator.length;
      continue;
    }

    tokens.push({ kind: "punct", text: ch, dynamic: false, line: lineNumber });
    index++;
  }

  return state;
}

export function isPhpPunct(token: PhpToken | undefined, value: string): boolean {
  return token !== undefined && token.kind === "punct" && token.text === value;
}

export function isPhpIdent(token: PhpToken | undefined, value?: string): boolean {
  return (
    token !== undefined &&
    token.kind === "ident" &&
    (value === undefined || token.text.toLowerCase() === value.toLowerCase())
  );
}

function pushBlock(blocks: PhpTokenBlock[], tokens: PhpToken[]): void {
  if (tokens.length === 0) return;
  const firstTagIndex = tokens.findIndex((token) => token.kind === "tag");
  const firstTag = firstTagIndex >= 0 ? tokens[firstTagIndex] : undefined;
  if (
    firstTagIndex > 0 &&
    firstTag !== undefined &&
    firstTag.text.startsWith("<?")
  ) {
    blocks.push({ tokens: tokens.slice(firstTagIndex) });
    return;
  }
  blocks.push({ tokens });
}

export function tokenizePhpAddedLines(
  addedLines: readonly { readonly line: number; readonly text: string }[],
): readonly PhpTokenBlock[] {
  const ordered = [...addedLines].sort((a, b) => a.line - b.line);
  const blocks: PhpTokenBlock[] = [];
  let currentTokens: PhpToken[] = [];
  let state: LexState = CODE_STATE;
  let previousLine: number | null = null;

  for (const addedLine of ordered) {
    if (previousLine !== null && addedLine.line !== previousLine + 1) {
      pushBlock(blocks, currentTokens);
      currentTokens = [];
      state = CODE_STATE;
    }
    state = scanLine(addedLine.line, addedLine.text, state, currentTokens);
    previousLine = addedLine.line;
  }

  pushBlock(blocks, currentTokens);
  return blocks;
}
