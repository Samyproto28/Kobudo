import type { Rule, RuleMatch } from "../types.js";
import {
  findMatching,
  hasMethodDeclarationSuffix,
  isIdent,
  isPunct,
  isStaticLiteral,
  splitArguments,
  tokenizeAddedLines,
  type Token,
} from "./tokens.js";

type ExecName = "exec" | "execSync";

interface ExecCall {
  readonly name: ExecName;
  readonly closeIndex: number;
}

function isChildProcessModuleSpecifier(token: Token | undefined): boolean {
  if (token === undefined || token.kind !== "string") return false;
  const value = token.text.slice(1, -1);
  return value === "child_process" || value === "node:child_process";
}

function hasRequireChildProcessReceiver(tokens: readonly Token[], callIndex: number): boolean {
  return (
    isIdent(tokens[callIndex - 5], "require") &&
    isPunct(tokens[callIndex - 4], "(") &&
    isChildProcessModuleSpecifier(tokens[callIndex - 3]) &&
    isPunct(tokens[callIndex - 2], ")") &&
    isPunct(tokens[callIndex - 1], ".")
  );
}

function findExecCall(tokens: readonly Token[], index: number): ExecCall | undefined {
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
      hasRequireChildProcessReceiver(tokens, index);
    if (!qualified) return undefined;
  } else if (isIdent(previous, "function")) {
    return undefined;
  }

  const closeIndex = findMatching(tokens, index + 1);
  if (closeIndex === -1 || hasMethodDeclarationSuffix(tokens, closeIndex)) return undefined;

  return { name: name.text, closeIndex };
}

export const commandInjectionRule: Rule = {
  id: "js-command-injection",
  severity: "high",
  evaluate(input) {
    const matches: RuleMatch[] = [];

    for (const file of input.files) {
      for (const addedLine of tokenizeAddedLines(file.addedLines)) {
        const tokens = addedLine.tokens;
        for (let i = 0; i < tokens.length; i++) {
          const call = findExecCall(tokens, i);
          if (call === undefined) continue;

          const args = splitArguments(tokens, i + 1, call.closeIndex);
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
            normalizedPattern: `child_process.${call.name}:dynamic-command`,
          });
        }
      }
    }

    return matches;
  },
};
