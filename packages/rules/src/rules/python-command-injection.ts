import type { Rule, RuleMatch } from "../types.js";
import {
  findPythonMatching,
  isPythonIdent,
  isPythonPunct,
  isPythonStaticLiteral,
  splitPythonArguments,
  tokenizePythonAddedLines,
  unwrapPythonParens,
  type PythonToken,
} from "../parsers/python-tokenizer.js";

const OS_METHODS = new Set(["system", "popen"]);
const SUBPROCESS_METHODS = new Set([
  "run",
  "Popen",
  "call",
  "check_call",
  "check_output",
]);

type QualifiedModule = "os" | "subprocess";

interface QualifiedTarget {
  readonly moduleName: QualifiedModule;
  readonly method: string;
}

interface ImportBinding {
  readonly local: string;
  readonly target: QualifiedTarget | undefined;
}

interface ParsedFromImport {
  readonly bindings: readonly ImportBinding[];
  readonly nextIndex: number;
}

function qualifiedTargetFor(moduleName: string, name: string): QualifiedTarget | undefined {
  if (moduleName === "os" && OS_METHODS.has(name)) {
    return { moduleName: "os", method: name };
  }
  if (moduleName === "subprocess" && SUBPROCESS_METHODS.has(name)) {
    return { moduleName: "subprocess", method: name };
  }
  return undefined;
}

function skipToStatementEnd(tokens: readonly PythonToken[], startIndex: number): number {
  let index = startIndex;
  while (index < tokens.length) {
    const token = tokens[index];
    if (token === undefined) break;
    if (token.kind === "newline") return index + 1;
    if (isPythonPunct(token, ";")) return index + 1;
    index++;
  }
  return index;
}

function parseFromImport(
  tokens: readonly PythonToken[],
  fromIndex: number,
): ParsedFromImport | undefined {
  let index = fromIndex + 1;
  const moduleParts: string[] = [];
  const firstModuleToken = tokens[index];
  if (firstModuleToken === undefined || firstModuleToken.kind !== "ident") {
    return undefined;
  }
  moduleParts.push(firstModuleToken.text);
  index++;
  while (isPythonPunct(tokens[index], ".")) {
    const part = tokens[index + 1];
    if (part === undefined || part.kind !== "ident") return undefined;
    moduleParts.push(part.text);
    index += 2;
  }
  if (!isPythonIdent(tokens[index], "import")) return undefined;
  index++;
  const parenthesized = isPythonPunct(tokens[index], "(");
  if (parenthesized) index++;

  const moduleName = moduleParts.join(".");
  const bindings: ImportBinding[] = [];

  while (index < tokens.length) {
    const token = tokens[index];
    if (token === undefined) break;
    if (token.kind === "newline") break;
    if (isPythonPunct(token, ";")) break;
    if (isPythonPunct(token, ")")) {
      if (parenthesized) {
        index++;
      }
      break;
    }
    if (isPythonPunct(token, ",")) {
      index++;
      continue;
    }
    if (token.kind !== "ident") break;
    const name = token.text;
    index++;
    let local = name;
    if (isPythonIdent(tokens[index], "as")) {
      const alias = tokens[index + 1];
      if (alias === undefined || alias.kind !== "ident") {
        return { bindings, nextIndex: skipToStatementEnd(tokens, index) };
      }
      local = alias.text;
      index += 2;
    }
    bindings.push({ local, target: qualifiedTargetFor(moduleName, name) });
  }

  return { bindings, nextIndex: skipToStatementEnd(tokens, index) };
}

function isAssignmentOperator(tokens: readonly PythonToken[], index: number): boolean {
  if (!isPythonPunct(tokens[index], "=")) return false;
  const before = tokens[index - 1];
  const after = tokens[index + 1];
  if (isPythonPunct(before, "=") || isPythonPunct(after, "=")) return false;
  const compound = [
    "!",
    "<",
    ">",
    ":",
    "+",
    "-",
    "*",
    "/",
    "%",
    "&",
    "|",
    "^",
  ];
  return !compound.some((operator) => isPythonPunct(before, operator));
}

interface KeywordArgument {
  readonly name: string;
  readonly value: readonly PythonToken[];
}

function parseKeywordArgument(
  tokens: readonly PythonToken[],
): KeywordArgument | undefined {
  const nameToken = tokens[0];
  if (nameToken === undefined || nameToken.kind !== "ident") return undefined;
  if (!isAssignmentOperator(tokens, 1)) return undefined;
  return { name: nameToken.text, value: tokens.slice(2) };
}

function isTrueLiteral(tokens: readonly PythonToken[]): boolean {
  const items = unwrapPythonParens(tokens);
  return items.length === 1 && isPythonIdent(items[0], "True");
}

interface SubprocessArguments {
  readonly command: readonly PythonToken[] | undefined;
  readonly shellTrue: boolean;
}

function parseSubprocessArguments(
  args: readonly (readonly PythonToken[])[],
): SubprocessArguments {
  let shellTrue = false;
  let positionalCommand: readonly PythonToken[] | undefined;
  let keywordCommand: readonly PythonToken[] | undefined;

  for (const arg of args) {
    const keyword = parseKeywordArgument(arg);
    if (keyword === undefined) {
      if (positionalCommand === undefined) positionalCommand = arg;
      continue;
    }
    if (keyword.name === "shell" && isTrueLiteral(keyword.value)) {
      shellTrue = true;
    } else if (keyword.name === "args" && keywordCommand === undefined) {
      keywordCommand = keyword.value;
    }
  }

  return {
    command: positionalCommand ?? keywordCommand,
    shellTrue,
  };
}

interface QualifiedCall {
  readonly method: string;
  readonly openIndex: number;
  readonly closeIndex: number;
}

function findQualifiedCall(
  tokens: readonly PythonToken[],
  index: number,
  receiver: string,
  methods: ReadonlySet<string>,
): QualifiedCall | undefined {
  if (!isPythonIdent(tokens[index], receiver)) return undefined;
  if (isPythonPunct(tokens[index - 1], ".")) return undefined;
  if (!isPythonPunct(tokens[index + 1], ".")) return undefined;
  const methodToken = tokens[index + 2];
  if (methodToken === undefined || methodToken.kind !== "ident") return undefined;
  if (!methods.has(methodToken.text)) return undefined;
  if (!isPythonPunct(tokens[index + 3], "(")) return undefined;
  const closeIndex = findPythonMatching(tokens, index + 3);
  if (closeIndex === -1) return undefined;
  return { method: methodToken.text, openIndex: index + 3, closeIndex };
}

function dynamicPatternForCall(
  moduleName: QualifiedModule,
  method: string,
  tokens: readonly PythonToken[],
  openIndex: number,
  closeIndex: number,
): string | undefined {
  const args = splitPythonArguments(tokens, openIndex, closeIndex);
  if (moduleName === "os") {
    const command = args[0];
    if (command === undefined || isPythonStaticLiteral(command)) return undefined;
    return `py:os.${method}:dynamic-command`;
  }
  const parsed = parseSubprocessArguments(args);
  if (!parsed.shellTrue) return undefined;
  if (parsed.command === undefined || isPythonStaticLiteral(parsed.command)) return undefined;
  return `py:subprocess.${method}:dynamic-command`;
}

export const pythonCommandInjectionRule: Rule = {
  id: "py-command-injection",
  severity: "high",
  evaluate(input) {
    const matches: RuleMatch[] = [];

    for (const file of input.files) {
      for (const block of tokenizePythonAddedLines(file.addedLines)) {
        const tokens = block.tokens;
        const imported = new Map<string, QualifiedTarget>();
        let index = 0;
        while (index < tokens.length) {
          const token = tokens[index];
          if (token === undefined) {
            index++;
            continue;
          }

          if (isPythonIdent(token, "from")) {
            const parsedImport = parseFromImport(tokens, index);
            if (parsedImport !== undefined) {
              for (const binding of parsedImport.bindings) {
                if (binding.target === undefined) imported.delete(binding.local);
                else imported.set(binding.local, binding.target);
              }
              index = parsedImport.nextIndex;
              continue;
            }
          }

          if (isPythonIdent(token, "def") || isPythonIdent(token, "class")) {
            const nameToken = tokens[index + 1];
            if (nameToken !== undefined && nameToken.kind === "ident") {
              imported.delete(nameToken.text);
            }
          }

          if (
            token.kind === "ident" &&
            imported.has(token.text) &&
            isAssignmentOperator(tokens, index + 1)
          ) {
            imported.delete(token.text);
            index++;
            continue;
          }

          let normalizedPattern: string | undefined;

          const osCall = findQualifiedCall(tokens, index, "os", OS_METHODS);
          if (osCall !== undefined) {
            normalizedPattern = dynamicPatternForCall(
              "os",
              osCall.method,
              tokens,
              osCall.openIndex,
              osCall.closeIndex,
            );
          } else {
            const subprocessCall = findQualifiedCall(
              tokens,
              index,
              "subprocess",
              SUBPROCESS_METHODS,
            );
            if (subprocessCall !== undefined) {
              normalizedPattern = dynamicPatternForCall(
                "subprocess",
                subprocessCall.method,
                tokens,
                subprocessCall.openIndex,
                subprocessCall.closeIndex,
              );
            } else if (
              token.kind === "ident" &&
              !isPythonPunct(tokens[index - 1], ".") &&
              isPythonPunct(tokens[index + 1], "(")
            ) {
              const target = imported.get(token.text);
              if (target !== undefined) {
                const closeIndex = findPythonMatching(tokens, index + 1);
                if (closeIndex !== -1) {
                  normalizedPattern = dynamicPatternForCall(
                    target.moduleName,
                    target.method,
                    tokens,
                    index + 1,
                    closeIndex,
                  );
                }
              }
            }
          }

          if (normalizedPattern !== undefined) {
            matches.push({
              ruleId: "py-command-injection",
              severity: "high",
              title: "Inyección de comandos",
              file: file.path,
              line: token.line,
              explanation:
                "El diff agrega una llamada que ejecuta un comando del sistema con un valor que no es una cadena literal.",
              impact:
                "Si ese valor incluye datos de entrada, un atacante puede ejecutar comandos arbitrarios en el servidor.",
              normalizedPattern,
            });
          }

          index++;
        }
      }
    }

    return matches;
  },
};
