import { tokenizePhpAddedLines } from "../parsers/php-tokenizer.js";
import type { Rule, RuleMatch } from "../types.js";
import { findPhpCall, isFirstClassPhpCallable } from "./php-calls.js";

const EVAL_CALL_NAMES: ReadonlySet<string> = new Set(["eval"]);

export const phpDynamicCodeExecutionRule: Rule = {
  id: "php-dynamic-code-execution",
  severity: "high",
  evaluate(input) {
    const matches: RuleMatch[] = [];

    for (const file of input.files) {
      for (const block of tokenizePhpAddedLines(file.addedLines)) {
        const tokens = block.tokens;
        for (let index = 0; index < tokens.length; index++) {
          const call = findPhpCall(tokens, index, EVAL_CALL_NAMES);
          if (call === undefined) continue;
          if (isFirstClassPhpCallable(call, tokens)) continue;

          const nameToken = tokens[call.tokenIndex];
          if (nameToken === undefined) continue;

          matches.push({
            ruleId: "php-dynamic-code-execution",
            severity: "high",
            title: "Ejecución dinámica de código",
            file: file.path,
            line: nameToken.line,
            explanation:
              "El diff agrega una llamada que evalúa texto como código en tiempo de ejecución.",
            impact:
              "Si ese texto viene de datos externos, un atacante puede ejecutar código arbitrario en el servidor.",
            normalizedPattern: "php:eval:call",
          });
        }
      }
    }

    return matches;
  },
};
