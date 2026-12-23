import type { Rule, RuleMatch } from "../types.js";
import {
  findMatching,
  isIdent,
  isPunct,
  isStaticLiteral,
  splitArguments,
  tokenizeAddedLines,
  type Token,
} from "./tokens.js";

const HTML_ASSIGNMENT_SINKS = new Set(["innerHTML", "outerHTML"]);

function extractExpression(tokens: readonly Token[], start: number): readonly Token[] {
  const expression: Token[] = [];
  let depth = 0;

  for (let i = start; i < tokens.length; i++) {
    const token = tokens[i];
    if (token === undefined) continue;
    if (token.kind === "punct") {
      if (token.text === "(" || token.text === "[" || token.text === "{") {
        depth++;
      } else if (token.text === ")" || token.text === "]" || token.text === "}") {
        if (depth === 0) break;
        depth--;
      } else if (depth === 0 && (token.text === ";" || token.text === ",")) {
        break;
      }
    }
    expression.push(token);
  }

  return expression;
}

function assignmentValueStart(tokens: readonly Token[], propertyIndex: number): number | undefined {
  if (isPunct(tokens[propertyIndex + 1], "=")) {
    if (isPunct(tokens[propertyIndex + 2], "=")) return undefined;
    return propertyIndex + 2;
  }
  if (isPunct(tokens[propertyIndex + 1], "+") && isPunct(tokens[propertyIndex + 2], "=")) {
    return propertyIndex + 3;
  }
  return undefined;
}

function findHtmlAssignmentPattern(tokens: readonly Token[], index: number): string | undefined {
  const property = tokens[index];
  if (property === undefined || property.kind !== "ident") return undefined;
  if (!HTML_ASSIGNMENT_SINKS.has(property.text)) return undefined;
  if (!isPunct(tokens[index - 1], ".")) return undefined;

  const valueStart = assignmentValueStart(tokens, index);
  if (valueStart === undefined) return undefined;

  const value = extractExpression(tokens, valueStart);
  if (value.length === 0 || isStaticLiteral(value)) return undefined;
  return `${property.text}:dynamic-value`;
}

function findInsertAdjacentHtmlPattern(tokens: readonly Token[], index: number): string | undefined {
  if (!isIdent(tokens[index], "insertAdjacentHTML")) return undefined;
  if (!isPunct(tokens[index + 1], "(")) return undefined;

  const close = findMatching(tokens, index + 1);
  if (close === -1) return undefined;

  const args = splitArguments(tokens, index + 1, close);
  const html = args[1];
  if (html === undefined || isStaticLiteral(html)) return undefined;
  return "insertAdjacentHTML:dynamic-value";
}

function findDangerouslySetInnerHtmlPattern(tokens: readonly Token[], index: number): string | undefined {
  if (!isIdent(tokens[index], "dangerouslySetInnerHTML")) return undefined;
  if (!isPunct(tokens[index + 1], "=")) return undefined;
  if (!isPunct(tokens[index + 2], "{")) return undefined;

  const open = index + 2;
  const close = findMatching(tokens, open);
  if (close === -1) return undefined;

  const expression = tokens.slice(open + 1, close);
  if (expression.length === 0) return undefined;

  let objectTokens: readonly Token[] = expression;
  if (isPunct(expression[0], "{") && findMatching(expression, 0) === expression.length - 1) {
    objectTokens = expression.slice(1, -1);
  }

  let value: readonly Token[] | undefined;
  let depth = 0;
  for (let i = 0; i < objectTokens.length; i++) {
    const token = objectTokens[i];
    if (token === undefined) continue;
    if (token.kind === "punct") {
      if (token.text === "(" || token.text === "[" || token.text === "{") depth++;
      else if (token.text === ")" || token.text === "]" || token.text === "}") depth--;
      continue;
    }
    if (depth === 0 && token.kind === "ident" && token.text === "__html") {
      if (isPunct(objectTokens[i + 1], ":")) {
        value = extractExpression(objectTokens, i + 2);
        break;
      }
    }
  }

  const htmlValue = value ?? objectTokens;
  if (htmlValue.length === 0 || isStaticLiteral(htmlValue)) return undefined;
  return "dangerouslySetInnerHTML:dynamic-value";
}

export const unsafeHtmlSinkRule: Rule = {
  id: "js-unsafe-html-sink",
  severity: "high",
  evaluate(input) {
    const matches: RuleMatch[] = [];

    for (const file of input.files) {
      for (const addedLine of tokenizeAddedLines(file.addedLines)) {
        const tokens = addedLine.tokens;
        for (let i = 0; i < tokens.length; i++) {
          const normalizedPattern =
            findHtmlAssignmentPattern(tokens, i) ??
            findInsertAdjacentHtmlPattern(tokens, i) ??
            findDangerouslySetInnerHtmlPattern(tokens, i);
          if (normalizedPattern === undefined) continue;

          matches.push({
            ruleId: "js-unsafe-html-sink",
            severity: "high",
            title: "Inserción de HTML sin escapar",
            file: file.path,
            line: addedLine.line,
            explanation:
              "El diff agrega una escritura o inserción de HTML con un valor que no es una cadena literal.",
            impact:
              "Si ese valor incluye datos de entrada, un atacante puede inyectar HTML o scripts en la página.",
            normalizedPattern,
          });
        }
      }
    }

    return matches;
  },
};
