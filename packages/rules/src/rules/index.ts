import type { Rule } from "../types.js";
import { commandInjectionRule } from "./command-injection.js";
import { dynamicCodeExecutionRule } from "./dynamic-code-execution.js";
import { unsafeHtmlSinkRule } from "./unsafe-html-sink.js";

export const RULES: readonly Rule[] = [
  dynamicCodeExecutionRule,
  commandInjectionRule,
  unsafeHtmlSinkRule,
];
