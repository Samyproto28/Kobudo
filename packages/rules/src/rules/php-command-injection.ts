import { tokenizePhpAddedLines } from "../parsers/php-tokenizer.js";
import type { Rule, RuleMatch } from "../types.js";
import {
  findPhpCall,
  isFirstClassPhpCallable,
  isPhpLiteralArgument,
  splitPhpArguments,
} from "./php-calls.js";

const COMMAND_FUNCTIONS: ReadonlySet<string> = new Set([
  "shell_exec",
  "system",
  "exec",
  "passthru",
  "popen",
  "proc_open",
]);

export const phpCommandInjectionRule: Rule = {
  id: "php-command-injection",
  severity: "high",
  evaluate(input) {
    const matches: RuleMatch[] = [];

    for (const file of input.files) {
      for (const block of tokenizePhpAddedLines(file.addedLines)) {
        const tokens = block.tokens;
        for (let index = 0; index < tokens.length; index++) {
          const call = findPhpCall(tokens, index, COMMAND_FUNCTIONS);
          if (call === undefined) continue;
          if (isFirstClassPhpCallable(call, tokens)) continue;

          const args = splitPhpArguments(tokens, call.openIndex, call.closeIndex);
          const command = args[0];
          if (command === undefined || isPhpLiteralArgument(command)) continue;

          const nameToken = tokens[call.tokenIndex];
          if (nameToken === undefined) continue;

          matches.push({
            ruleId: "php-command-injection",
            severity: "high",
            title: "Inyección de comandos",
            file: file.path,
            line: nameToken.line,
            explanation:
              "El diff agrega una llamada que ejecuta un comando del sistema con un valor que no es una cadena literal.",
            impact:
              "Si ese valor incluye datos de entrada, un atacante puede ejecutar comandos arbitrarios en el servidor.",
            normalizedPattern: `php:${call.name}:dynamic-command`,
          });
        }
      }
    }

    return matches;
  },
};
