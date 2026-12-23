import type { Rule, RuleMatch } from "../types.js";
import { findMatching, isIdent, isPunct, tokenizeLine, type Token } from "./tokens.js";

const GLOBAL_EVAL_RECEIVERS = new Set(["window", "globalThis", "global", "self"]);

function isValueSkippableCall(tokens: readonly Token[], closeIndex: number): boolean {
  if (closeIndex === -1) return false;
  return isPunct(tokens[closeIndex + 1], "{") || isPunct(tokens[closeIndex + 1], ":");
}

function evalCalls(tokens: readonly Token[], index: number): boolean {
  if (!isIdent(tokens[index], "eval") || !isPunct(tokens[index + 1], "(")) return false;
  const previous = tokens[index - 1];
  if (isPunct(previous, ".")) {
    const receiver = tokens[index - 2];
    if (receiver === undefined || receiver.kind !== "ident" || !GLOBAL_EVAL_RECEIVERS.has(receiver.text)) {
      return false;
    }
  } else if (isIdent(previous, "function")) {
    return false;
  }
  return !isValueSkippableCall(tokens, findMatching(tokens, index + 1));
}

function newFunctionCalls(tokens: readonly Token[], index: number): boolean {
  return (
    isIdent(tokens[index], "new") &&
    isIdent(tokens[index + 1], "Function") &&
    isPunct(tokens[index + 2], "(")
  );
}

export const dynamicCodeExecutionRule: Rule = {
  id: "js-dynamic-code-execution",
  severity: "high",
  evaluate(input) {
    const matches: RuleMatch[] = [];

    for (const file of input.files) {
      for (const addedLine of file.addedLines) {
        const tokens = tokenizeLine(addedLine.text);
        for (let i = 0; i < tokens.length; i++) {
          let normalizedPattern: string | undefined;
          if (evalCalls(tokens, i)) normalizedPattern = "eval:call";
          else if (newFunctionCalls(tokens, i)) normalizedPattern = "new-function:call";
          if (normalizedPattern === undefined) continue;

          matches.push({
            ruleId: "js-dynamic-code-execution",
            severity: "high",
            title: "Ejecución dinámica de código",
            file: file.path,
            line: addedLine.line,
            explanation:
              "El diff agrega una llamada que evalúa texto como código en tiempo de ejecución.",
            impact:
              "Si ese texto viene de datos externos, un atacante puede ejecutar código arbitrario en la aplicación o en el navegador.",
            normalizedPattern,
          });
        }
      }
    }

    return matches;
  },
};
