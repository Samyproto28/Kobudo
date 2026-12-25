import { isEnvDeclarationPath, isJsTsPath, isPhpPath, isPythonPath } from "../file-kinds.js";
import {
  isPhpIdent,
  isPhpPunct,
  tokenizePhpAddedLines,
  type PhpToken,
} from "../parsers/php-tokenizer.js";
import {
  isPythonIdent,
  isPythonPunct,
  tokenizePythonAddedLines,
  type PythonToken,
} from "../parsers/python-tokenizer.js";
import type { AddedLine, Rule, RuleMatch } from "../types.js";
import {
  classifyPublicEnvName,
  containsConnectionString,
  containsServiceRoleMarker,
  isPublicEnvName,
  matchFor,
  parseEnvDeclaration,
  pushLiteralMatches,
  pythonStringContent,
  stripQuotedLiteral,
  type SensitiveKind,
} from "./client-credential-patterns.js";
import {
  isIdent,
  isPunct,
  tokenizeAddedLines,
  type Token,
  type TokenizedAddedLine,
} from "./tokens.js";

interface EnvAccess {
  readonly name: string;
  readonly nameTokenIndex: number | null;
  readonly line: number;
}

const CLIENT_PATH_TOKENS: ReadonlySet<string> = new Set([
  "client",
  "clients",
  "browser",
  "frontend",
  "components",
  "public",
]);

const BROWSER_GLOBAL_IDENTIFIERS: ReadonlySet<string> = new Set([
  "window",
  "document",
  "localStorage",
  "sessionStorage",
  "navigator",
  "indexedDB",
  "XMLHttpRequest",
]);

function isClientCodePath(filePath: string): boolean {
  const segments = filePath.toLowerCase().split(/[\\/]+/);
  return segments.some((segment) => {
    if (segment.length === 0) return false;
    return segment.split(".").some((part) => CLIENT_PATH_TOKENS.has(part));
  });
}

function isUseClientDirective(tokens: readonly Token[]): boolean {
  const first = tokens[0];
  if (first === undefined || first.kind !== "string") return false;
  if (stripQuotedLiteral(first.text) !== "use client") return false;
  for (let index = 1; index < tokens.length; index++) {
    if (!isPunct(tokens[index], ";")) return false;
  }
  return true;
}

function hasBrowserGlobalReference(tokenized: readonly TokenizedAddedLine[]): boolean {
  for (const addedLine of tokenized) {
    const tokens = addedLine.tokens;
    for (let index = 0; index < tokens.length; index++) {
      const token = tokens[index];
      if (token === undefined || token.kind !== "ident") continue;
      if (!BROWSER_GLOBAL_IDENTIFIERS.has(token.text)) continue;
      if (isPunct(tokens[index - 1], ".")) continue;
      return true;
    }
  }
  return false;
}

function isClientJsTsFile(
  filePath: string,
  tokenized: readonly TokenizedAddedLine[],
): boolean {
  return (
    isClientCodePath(filePath) ||
    tokenized.some((addedLine) => isUseClientDirective(addedLine.tokens)) ||
    hasBrowserGlobalReference(tokenized)
  );
}

function evaluateEnvFile(
  filePath: string,
  addedLines: readonly AddedLine[],
  matches: RuleMatch[],
): void {
  const ordered = [...addedLines].sort((a, b) => a.line - b.line);
  for (const addedLine of ordered) {
    const declaration = parseEnvDeclaration(addedLine.text);
    if (declaration === undefined || !isPublicEnvName(declaration.name)) continue;
    const nameKind = classifyPublicEnvName(declaration.name);
    const kinds: SensitiveKind[] = [];
    if (nameKind === "service-role" || containsServiceRoleMarker(declaration.value)) {
      kinds.push("service-role");
    }
    if (nameKind === "connection-string" || containsConnectionString(declaration.value)) {
      kinds.push("connection-string");
    }
    for (const kind of kinds) {
      matches.push(matchFor(filePath, addedLine.line, "env", kind));
    }
  }
}

interface TokenBlock<TToken> {
  readonly tokens: readonly TToken[];
  readonly defaultLine: number;
}

interface TokenProfile<TToken> {
  readonly readEnvAccess: (
    tokens: readonly TToken[],
    index: number,
    defaultLine: number,
  ) => EnvAccess | undefined;
  readonly literalText: (token: TToken) => string | undefined;
  readonly tokenLine: (token: TToken, defaultLine: number) => number;
}

function evaluateTokenBlocks<TToken>(
  filePath: string,
  blocks: readonly TokenBlock<TToken>[],
  profile: TokenProfile<TToken>,
  includeLiteralMatches: boolean,
  matches: RuleMatch[],
): void {
  for (const block of blocks) {
    const tokens = block.tokens;
    const envNameTokenIndexes = new Set<number>();
    for (let index = 0; index < tokens.length; index++) {
      const access = profile.readEnvAccess(tokens, index, block.defaultLine);
      if (access === undefined) continue;
      if (access.nameTokenIndex !== null) envNameTokenIndexes.add(access.nameTokenIndex);
      const kind = classifyPublicEnvName(access.name);
      if (kind !== undefined) {
        matches.push(matchFor(filePath, access.line, "code", kind));
      }
    }
    if (!includeLiteralMatches) continue;
    for (let index = 0; index < tokens.length; index++) {
      if (envNameTokenIndexes.has(index)) continue;
      const token = tokens[index];
      if (token === undefined) continue;
      const literal = profile.literalText(token);
      if (literal === undefined) continue;
      pushLiteralMatches(
        matches,
        filePath,
        profile.tokenLine(token, block.defaultLine),
        literal,
      );
    }
  }
}

function readJsEnvAccess(
  tokens: readonly Token[],
  index: number,
  line: number,
): EnvAccess | undefined {
  if (!isIdent(tokens[index], "env") || !isPunct(tokens[index - 1], ".")) return undefined;
  const isProcessEnv =
    isIdent(tokens[index - 2], "process") && !isPunct(tokens[index - 3], ".");
  const isImportMetaEnv =
    isIdent(tokens[index - 2], "meta") &&
    isPunct(tokens[index - 3], ".") &&
    isIdent(tokens[index - 4], "import") &&
    !isPunct(tokens[index - 5], ".");
  if (!isProcessEnv && !isImportMetaEnv) return undefined;

  if (isPunct(tokens[index + 1], ".") && isIdent(tokens[index + 2])) {
    const nameToken = tokens[index + 2];
    if (nameToken === undefined) return undefined;
    return { name: nameToken.text, nameTokenIndex: null, line };
  }
  if (isPunct(tokens[index + 1], "[") && isPunct(tokens[index + 3], "]")) {
    const nameToken = tokens[index + 2];
    if (nameToken !== undefined && nameToken.kind === "string") {
      return {
        name: stripQuotedLiteral(nameToken.text),
        nameTokenIndex: index + 2,
        line,
      };
    }
  }
  return undefined;
}

function evaluateJsTsFile(
  filePath: string,
  addedLines: readonly AddedLine[],
  matches: RuleMatch[],
): void {
  const tokenized = tokenizeAddedLines(addedLines);
  const includeLiteralMatches = isClientJsTsFile(filePath, tokenized);
  const blocks = tokenized.map((addedLine) => ({
    tokens: addedLine.tokens,
    defaultLine: addedLine.line,
  }));
  evaluateTokenBlocks(
    filePath,
    blocks,
    {
      readEnvAccess: (tokens, index, defaultLine) =>
        readJsEnvAccess(tokens, index, defaultLine),
      literalText: (token) =>
        token.kind === "string" || token.kind === "template" ? token.text : undefined,
      tokenLine: (_token, defaultLine) => defaultLine,
    },
    includeLiteralMatches,
    matches,
  );
}

function pythonStringAccess(
  tokens: readonly PythonToken[],
  tokenIndex: number,
): EnvAccess | undefined {
  const token = tokens[tokenIndex];
  if (token === undefined || token.kind !== "string") return undefined;
  return {
    name: pythonStringContent(token.text),
    nameTokenIndex: tokenIndex,
    line: token.line,
  };
}

function readPythonEnvAccess(
  tokens: readonly PythonToken[],
  index: number,
): EnvAccess | undefined {
  const token = tokens[index];
  if (token === undefined || token.kind !== "ident") return undefined;
  if (isPythonPunct(tokens[index - 1], ".")) return undefined;

  if (token.text === "os") {
    if (
      isPythonPunct(tokens[index + 1], ".") &&
      isPythonIdent(tokens[index + 2], "getenv") &&
      isPythonPunct(tokens[index + 3], "(")
    ) {
      return pythonStringAccess(tokens, index + 4);
    }
    if (
      isPythonPunct(tokens[index + 1], ".") &&
      isPythonIdent(tokens[index + 2], "environ")
    ) {
      if (
        isPythonPunct(tokens[index + 3], ".") &&
        isPythonIdent(tokens[index + 4], "get") &&
        isPythonPunct(tokens[index + 5], "(")
      ) {
        return pythonStringAccess(tokens, index + 6);
      }
      if (isPythonPunct(tokens[index + 3], "[") && isPythonPunct(tokens[index + 5], "]")) {
        return pythonStringAccess(tokens, index + 4);
      }
    }
    return undefined;
  }

  if (token.text === "getenv" && isPythonPunct(tokens[index + 1], "(")) {
    return pythonStringAccess(tokens, index + 2);
  }
  if (token.text === "environ") {
    if (
      isPythonPunct(tokens[index + 1], ".") &&
      isPythonIdent(tokens[index + 2], "get") &&
      isPythonPunct(tokens[index + 3], "(")
    ) {
      return pythonStringAccess(tokens, index + 4);
    }
    if (isPythonPunct(tokens[index + 1], "[") && isPythonPunct(tokens[index + 3], "]")) {
      return pythonStringAccess(tokens, index + 2);
    }
  }
  return undefined;
}

function evaluatePythonFile(
  filePath: string,
  addedLines: readonly AddedLine[],
  matches: RuleMatch[],
): void {
  const blocks = tokenizePythonAddedLines(addedLines).map((block) => ({
    tokens: block.tokens,
    defaultLine: 0,
  }));
  evaluateTokenBlocks(
    filePath,
    blocks,
    {
      readEnvAccess: (tokens, index) => readPythonEnvAccess(tokens, index),
      literalText: (token) => (token.kind === "string" ? token.text : undefined),
      tokenLine: (token) => token.line,
    },
    isClientCodePath(filePath),
    matches,
  );
}

function isPhpCallSuffix(tokens: readonly PhpToken[], index: number): boolean {
  const previous = tokens[index - 1];
  if (previous === undefined) return false;
  if (previous.kind === "punct") {
    return previous.text === "->" || previous.text === "?->" || previous.text === "::";
  }
  if (!isPhpIdent(previous)) return false;
  return isPhpIdent(previous, "function") || isPhpIdent(previous, "new");
}

function phpStringAccess(
  tokens: readonly PhpToken[],
  tokenIndex: number,
): EnvAccess | undefined {
  const token = tokens[tokenIndex];
  if (token === undefined || token.kind !== "string") return undefined;
  return {
    name: stripQuotedLiteral(token.text),
    nameTokenIndex: tokenIndex,
    line: token.line,
  };
}

function readPhpEnvAccess(
  tokens: readonly PhpToken[],
  index: number,
): EnvAccess | undefined {
  const token = tokens[index];
  if (token === undefined) return undefined;

  if (isPhpIdent(token)) {
    if (!isPhpIdent(token, "getenv") && !isPhpIdent(token, "env")) return undefined;
    if (!isPhpPunct(tokens[index + 1], "(") || isPhpCallSuffix(tokens, index)) {
      return undefined;
    }
    return phpStringAccess(tokens, index + 2);
  }

  if (token.kind === "variable") {
    const name = token.text.toLowerCase();
    if (name !== "$_env" && name !== "$_server") return undefined;
    if (isPhpPunct(tokens[index + 1], "[") && isPhpPunct(tokens[index + 3], "]")) {
      return phpStringAccess(tokens, index + 2);
    }
  }
  return undefined;
}

function evaluatePhpFile(
  filePath: string,
  addedLines: readonly AddedLine[],
  matches: RuleMatch[],
): void {
  const blocks = tokenizePhpAddedLines(addedLines).map((block) => ({
    tokens: block.tokens,
    defaultLine: 0,
  }));
  evaluateTokenBlocks(
    filePath,
    blocks,
    {
      readEnvAccess: (tokens, index) => readPhpEnvAccess(tokens, index),
      literalText: (token) => {
        if (token.kind === "string") return stripQuotedLiteral(token.text);
        if (token.kind === "heredoc") return token.text;
        return undefined;
      },
      tokenLine: (token) => token.line,
    },
    isClientCodePath(filePath),
    matches,
  );
}

export const clientExposedPrivilegedCredentialRule: Rule = {
  id: "client-exposed-privileged-credential",
  severity: "high",
  evaluate(input) {
    const matches: RuleMatch[] = [];

    for (const file of input.files) {
      if (isEnvDeclarationPath(file.path)) {
        evaluateEnvFile(file.path, file.addedLines, matches);
      } else if (isJsTsPath(file.path)) {
        evaluateJsTsFile(file.path, file.addedLines, matches);
      } else if (isPythonPath(file.path)) {
        evaluatePythonFile(file.path, file.addedLines, matches);
      } else if (isPhpPath(file.path)) {
        evaluatePhpFile(file.path, file.addedLines, matches);
      }
    }

    return matches;
  },
};
