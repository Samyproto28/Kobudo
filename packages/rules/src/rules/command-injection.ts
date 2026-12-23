import type { Rule, RuleMatch } from "../types.js";
import {
  findMatching,
  isIdent,
  isPunct,
  isStaticLiteral,
  splitArguments,
  tokenizeLine,
  type Token,
} from "./tokens.js";

type ExecName = "exec" | "execSync";

function isChildProcessSpecifier(token: Token | undefined): boolean {
  if (token === undefined || token.kind !== "string") return false;
  const value = token.text.slice(1, -1);
  return value === "child_process" || value === "node:child_process";
}

function isRequireChildProcess(tokens: readonly Token[], callIndex: number): boolean {
  return (
    isIdent(tokens[callIndex - 5], "require") &&
    isPunct(tokens[callIndex - 4], "(") &&
    isChildProcessSpecifier(tokens[callIndex - 3]) &&
    isPunct(tokens[callIndex - 2], ")") &&
    isPunct(tokens[callIndex - 1], ".")
  );
}

function execCallName(tokens: readonly Token[], index: number): ExecName | undefined {
  const name = tokens[index];
  if (name === undefined || name.kind !== "ident") return undefined;
  if (name.text !== "exec" && name.text !== "execSync") return undefined;
  if (!isPunct(tokens[index + 1], "(")) return undefined;

  const previous = tokens[index - 1];
  if (isPunct(previous, ".")) {
    const directReceiver = tokens[index - 2];
    const qualified =
      isIdent(directReceiver, "child_process") ||
      (isPunct(tokens[index - 2], "?") && isIdent(tokens[index - 3], "child_process")) ||
      isRequireChildProcess(tokens, index);
    if (!qualified) return undefined;
  } else if (isIdent(previous, "function")) {
    return undefined;
  }

  const close = findMatching(tokens, index + 1);
  if (close !== -1) {
    if (isPunct(tokens[close + 1], "{") || isPunct(tokens[close + 1], ":")) return undefined;
  }

  return name.text;
}

export const commandInjectionRule: Rule = {
  id: "js-command-injection",
  severity: "high",
  evaluate(input) {
    const matches: RuleMatch[] = [];

    for (const file of input.files) {
      for (const addedLine of file.addedLines) {
        const tokens = tokenizeLine(addedLine.text);
        for (let i = 0; i < tokens.length; i++) {
          const callName = execCallName(tokens, i);
          if (callName === undefined) continue;

          const close = findMatching(tokens, i + 1);
          if (close === -1) continue;
          const args = splitArguments(tokens, i + 1, close);
          const command = args[0];
          if (command === undefined || isStaticLiteral(command)) continue;

          matches.push({
            ruleId: "js-command-injection",
            severity: "high",
            title: "Inyección de comandos",
            file: file.path,
            line: addedLine.line,
            explanation:
              "El diff agrega una llamada que ejecuta un comando del sistema con un valor que no es una cadena literal.",
            impact:
              "Si ese valor incluye datos de entrada, un atacante puede ejecutar comandos arbitrarios en el servidor.",
            normalizedPattern: `child_process.${callName}:dynamic-command`,
          });
        }
      }
    }

    return matches;
  },
};
