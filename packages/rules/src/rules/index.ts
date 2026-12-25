import type { Rule } from "../types.js";
import { clientExposedPrivilegedCredentialRule } from "./client-exposed-privileged-credential.js";
import { commandInjectionRule } from "./command-injection.js";
import { dynamicCodeExecutionRule } from "./dynamic-code-execution.js";
import { phpCommandInjectionRule } from "./php-command-injection.js";
import { phpDynamicCodeExecutionRule } from "./php-dynamic-code-execution.js";
import { pythonCommandInjectionRule } from "./python-command-injection.js";
import { pythonDynamicCodeExecutionRule } from "./python-dynamic-code-execution.js";
import { sqlExcessivePrivilegeGrantRule } from "./sql-excessive-privilege-grant.js";
import { sqlMigrationRlsRemovalRule } from "./sql-migration-rls-removal.js";
import { sqlPermissiveRlsPolicyRule } from "./sql-permissive-rls-policy.js";
import { sqlSecurityDefinerSearchPathRule } from "./sql-security-definer-search-path.js";
import { sqlTableWithoutRlsRule } from "./sql-table-without-rls.js";
import { unsafeHtmlSinkRule } from "./unsafe-html-sink.js";

export const RULES: readonly Rule[] = [
  dynamicCodeExecutionRule,
  commandInjectionRule,
  unsafeHtmlSinkRule,
  phpDynamicCodeExecutionRule,
  phpCommandInjectionRule,
  pythonDynamicCodeExecutionRule,
  pythonCommandInjectionRule,
  sqlTableWithoutRlsRule,
  sqlPermissiveRlsPolicyRule,
  sqlExcessivePrivilegeGrantRule,
  sqlSecurityDefinerSearchPathRule,
  sqlMigrationRlsRemovalRule,
  clientExposedPrivilegedCredentialRule,
];
