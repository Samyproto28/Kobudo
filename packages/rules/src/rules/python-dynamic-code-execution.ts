import type { Rule, RuleMatch } from "../types.js";
import {
  findPythonMatching,
  isPythonIdent,
  isPythonPunct,
  tokenizePythonAddedLines,
  type PythonToken,
} from "../parsers/python-tokenizer.js";

const BUILTIN_DESCRIPTORS: ReadonlyMap<string, string> = new Map([
  ["eval", "py:eval:call"],
  ["exec", "py:exec:call"],
  ["compile", "py:compile:call"],
]);

function isBuiltinCall(tokens: readonly PythonToken[], index: number): string | undefined {
  const nameToken = tokens[index];
  if (nameToken === undefined || nameToken.kind !== "ident") return undefined;
  const normalized = BUILTIN_DESCRIPTORS.get(nameToken.text);
  if (normalized === undefined) return undefined;
  if (!isPythonPunct(tokens[index + 1], "(")) return undefined;

  const previous = tokens[index - 1];
  if (isPythonPunct(previous, ".")) {
    if (!isPythonIdent(tokens[index - 2], "builtins")) return undefined;
    if (isPythonPunct(tokens[index - 3], ".")) return undefined;
  } else if (isPythonIdent(previous, "def") || isPythonIdent(previous, "class")) {
    return undefined;
  }

  if (findPythonMatching(tokens, index + 1) === -1) return undefined;
  return normalized;
}

export const pythonDynamicCodeExecutionRule: Rule = {
  id: "py-dynamic-code-execution",
  severity: "high",
  evaluate(input) {
    const matches: RuleMatch[] = [];

    for (const file of input.files) {
      for (const block of tokenizePythonAddedLines(file.addedLines)) {
        const tokens = block.tokens;
        for (let index = 0; index < tokens.length; index++) {
          const normalizedPattern = isBuiltinCall(tokens, index);
          if (normalizedPattern === undefined) continue;
          const token = tokens[index];
          if (token === undefined) continue;

          matches.push({
            ruleId: "py-dynamic-code-execution",
            severity: "high",
            title: "Ejecución dinámica de código",
            file: file.path,
            line: token.line,
            explanation:
              "El diff agrega una llamada que evalúa texto como código en tiempo de ejecución.",
            impact:
              "Si ese texto viene de datos externos, un atacante puede ejecutar código arbitrario en la aplicación.",
            normalizedPattern,
          });
        }
      }
    }

    return matches;
  },
};
