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

export const pythonCommandInjectionRule: Rule = {
  id: "py-command-injection",
  severity: "high",
  evaluate(input) {
    const matches: RuleMatch[] = [];

    for (const file of input.files) {
      for (const block of tokenizePythonAddedLines(file.addedLines)) {
        const tokens = block.tokens;
        for (let index = 0; index < tokens.length; index++) {
          const token = tokens[index];
          if (token === undefined) continue;

          let normalizedPattern: string | undefined;
          const osCall = findQualifiedCall(tokens, index, "os", OS_METHODS);
          if (osCall !== undefined) {
            const args = splitPythonArguments(tokens, osCall.openIndex, osCall.closeIndex);
            const command = args[0];
            if (command !== undefined && !isPythonStaticLiteral(command)) {
              normalizedPattern = `py:os.${osCall.method}:dynamic-command`;
            }
          } else {
            const subprocessCall = findQualifiedCall(
              tokens,
              index,
              "subprocess",
              SUBPROCESS_METHODS,
            );
            if (subprocessCall !== undefined) {
              const args = splitPythonArguments(
                tokens,
                subprocessCall.openIndex,
                subprocessCall.closeIndex,
              );
              const parsed = parseSubprocessArguments(args);
              if (
                parsed.shellTrue &&
                parsed.command !== undefined &&
                !isPythonStaticLiteral(parsed.command)
              ) {
                normalizedPattern = `py:subprocess.${subprocessCall.method}:dynamic-command`;
              }
            }
          }

          if (normalizedPattern === undefined) continue;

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
      }
    }

    return matches;
  },
};
