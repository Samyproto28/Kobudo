import { describe, expect, it } from "vitest";
import { RULES } from "../src/index.js";
import { RULE_INPUT_KINDS, ruleSupportsPath } from "../src/file-kinds.js";

describe("rule input kind registry", () => {
  it("maps every registered rule to explicit input kinds", () => {
    expect(Object.keys(RULE_INPUT_KINDS).sort()).toEqual(
      RULES.map((rule) => rule.id).sort(),
    );
    expect(RULE_INPUT_KINDS["js-dynamic-code-execution"]).toEqual(["js-ts"]);
    expect(RULE_INPUT_KINDS["js-command-injection"]).toEqual(["js-ts"]);
    expect(RULE_INPUT_KINDS["js-unsafe-html-sink"]).toEqual(["js-ts"]);
    expect(RULE_INPUT_KINDS["php-dynamic-code-execution"]).toEqual(["php"]);
    expect(RULE_INPUT_KINDS["php-command-injection"]).toEqual(["php"]);
    expect(RULE_INPUT_KINDS["py-dynamic-code-execution"]).toEqual(["python"]);
    expect(RULE_INPUT_KINDS["py-command-injection"]).toEqual(["python"]);
    expect(RULE_INPUT_KINDS["sql-table-without-rls"]).toEqual(["sql"]);
    expect(RULE_INPUT_KINDS["sql-permissive-rls-policy"]).toEqual(["sql"]);
    expect(RULE_INPUT_KINDS["sql-excessive-privilege-grant"]).toEqual(["sql"]);
    expect(RULE_INPUT_KINDS["sql-security-definer-search-path"]).toEqual(["sql"]);
    expect(RULE_INPUT_KINDS["sql-migration-rls-removal"]).toEqual(["sql"]);
    expect(RULE_INPUT_KINDS["client-exposed-privileged-credential"]).toEqual([
      "js-ts",
      "python",
      "php",
      "env-declaration",
    ]);
  });

  it("routes paths through the declared input kinds", () => {
    expect(ruleSupportsPath("js-command-injection", "src/app.ts")).toBe(true);
    expect(ruleSupportsPath("js-command-injection", "app.php")).toBe(false);
    expect(ruleSupportsPath("php-command-injection", "app.php")).toBe(true);
    expect(ruleSupportsPath("php-command-injection", "src/app.ts")).toBe(false);
    expect(ruleSupportsPath("py-command-injection", "scripts/app.py")).toBe(true);
    expect(ruleSupportsPath("sql-table-without-rls", "db/001.sql")).toBe(true);
    expect(ruleSupportsPath("sql-table-without-rls", "scripts/app.py")).toBe(false);
    expect(ruleSupportsPath("client-exposed-privileged-credential", ".env.production")).toBe(
      true,
    );
    expect(
      ruleSupportsPath("client-exposed-privileged-credential", ".env.production.local"),
    ).toBe(false);
    expect(ruleSupportsPath("client-exposed-privileged-credential", "app/client.php")).toBe(
      true,
    );
    expect(ruleSupportsPath("client-exposed-privileged-credential", "README.md")).toBe(false);
  });
});
