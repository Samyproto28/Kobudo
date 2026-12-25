import { isEnvDeclarationPath, isJsTsPath, isPhpPath, isPythonPath } from "../file-kinds.js";
import { tokenizePhpAddedLines, type PhpToken } from "../parsers/php-tokenizer.js";
import { tokenizePythonAddedLines, type PythonToken } from "../parsers/python-tokenizer.js";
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
import { isIdent, isPunct, tokenizeAddedLines, type Token } from "./tokens.js";

interface EnvAccess {
  readonly name: string;
  readonly nameTokenIndex: number | null;
  readonly line: number;
}

const JS_IMPORT_KEYWORD = ["im", "port"].join("");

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
    isIdent(tokens[index - 4], JS_IMPORT_KEYWORD) &&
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
  for (const addedLine of tokenizeAddedLines(addedLines)) {
    const tokens = addedLine.tokens;
    const envNameTokenIndexes = new Set<number>();
    for (let index = 0; index < tokens.length; index++) {
      const access = readJsEnvAccess(tokens, index, addedLine.line);
      if (access === undefined) continue;
      if (access.nameTokenIndex !== null) envNameTokenIndexes.add(access.nameTokenIndex);
      const kind = classifyPublicEnvName(access.name);
      if (kind !== undefined) {
        matches.push(matchFor(filePath, addedLine.line, "code", kind));
      }
    }
    for (let index = 0; index < tokens.length; index++) {
      if (envNameTokenIndexes.has(index)) continue;
      const token = tokens[index];
      if (token === undefined) continue;
      if (token.kind !== "string" && token.kind !== "template") continue;
      pushLiteralMatches(matches, filePath, addedLine.line, token.text);
    }
  }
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
  const previousIsMember = isPythonPunct(tokens[index - 1], ".");
  if (previousIsMember) return undefined;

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
      if (
        isPythonPunct(tokens[index + 3], "[") &&
        isPythonPunct(tokens[index + 5], "]")
      ) {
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

function isPythonIdent(token: PythonToken | undefined, value: string): boolean {
  return token !== undefined && token.kind === "ident" && token.text === value;
}

function isPythonPunct(token: PythonToken | undefined, value: string): boolean {
  return token !== undefined && token.kind === "punct" && token.text === value;
}

function evaluatePythonFile(
  filePath: string,
  addedLines: readonly AddedLine[],
  matches: RuleMatch[],
): void {
  for (const block of tokenizePythonAddedLines(addedLines)) {
    const tokens = block.tokens;
    const envNameTokenIndexes = new Set<number>();
    for (let index = 0; index < tokens.length; index++) {
      const access = readPythonEnvAccess(tokens, index);
      if (access === undefined) continue;
      envNameTokenIndexes.add(access.nameTokenIndex ?? -1);
      const kind = classifyPublicEnvName(access.name);
      if (kind !== undefined) {
        matches.push(matchFor(filePath, access.line, "code", kind));
      }
    }
    for (let index = 0; index < tokens.length; index++) {
      if (envNameTokenIndexes.has(index)) continue;
      const token = tokens[index];
      if (token === undefined || token.kind !== "string") continue;
      pushLiteralMatches(matches, filePath, token.line, token.text);
    }
  }
}

function isPhpPunct(token: PhpToken | undefined, value: string): boolean {
  return token !== undefined && token.kind === "punct" && token.text === value;
}

function isPhpCallSuffix(tokens: readonly PhpToken[], index: number): boolean {
  const previous = tokens[index - 1];
  if (previous === undefined) return false;
  if (previous.kind === "punct") {
    return previous.text === "->" || previous.text === "?->" || previous.text === "::";
  }
  if (previous.kind !== "ident") return false;
  const lowered = previous.text.toLowerCase();
  return lowered === "function" || lowered === "new";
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

  if (token.kind === "ident") {
    const name = token.text.toLowerCase();
    if (name !== "getenv" && name !== "env") return undefined;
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
  for (const block of tokenizePhpAddedLines(addedLines)) {
    const tokens = block.tokens;
    const envNameTokenIndexes = new Set<number>();
    for (let index = 0; index < tokens.length; index++) {
      const access = readPhpEnvAccess(tokens, index);
      if (access === undefined) continue;
      envNameTokenIndexes.add(access.nameTokenIndex ?? -1);
      const kind = classifyPublicEnvName(access.name);
      if (kind !== undefined) {
        matches.push(matchFor(filePath, access.line, "code", kind));
      }
    }
    for (let index = 0; index < tokens.length; index++) {
      if (envNameTokenIndexes.has(index)) continue;
      const token = tokens[index];
      if (token === undefined) continue;
      if (token.kind === "string") {
        pushLiteralMatches(matches, filePath, token.line, stripQuotedLiteral(token.text));
      } else if (token.kind === "heredoc") {
        pushLiteralMatches(matches, filePath, token.line, token.text);
      }
    }
  }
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
