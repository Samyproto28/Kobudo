import { describe, expect, it } from "vitest";
import { analyzeDiff, type RuleFinding } from "../src/index.js";
import { reverseInput } from "./helpers.js";
import {
  clientCredentialsNegativeDiff,
  clientCredentialsPositiveDiff,
} from "./client-credentials-fixtures.js";

function golden(findings: readonly RuleFinding[]): readonly Record<string, unknown>[] {
  return findings.map((finding) => ({
    ruleId: finding.ruleId,
    file: finding.file,
    line: finding.line,
    severity: finding.severity,
    normalized: finding.pattern.normalized,
    occurrence: finding.pattern.occurrence,
  }));
}

const expectedGolden = [
  {
    ruleId: "client-exposed-privileged-credential",
    file: ".env.example",
    line: 2,
    severity: "high",
    normalized: "client:env:service-role",
    occurrence: 1,
  },
  {
    ruleId: "client-exposed-privileged-credential",
    file: ".env.example",
    line: 3,
    severity: "high",
    normalized: "client:env:connection-string",
    occurrence: 1,
  },
  {
    ruleId: "client-exposed-privileged-credential",
    file: ".env.example",
    line: 4,
    severity: "high",
    normalized: "client:env:service-role",
    occurrence: 2,
  },
  {
    ruleId: "client-exposed-privileged-credential",
    file: ".env.example",
    line: 5,
    severity: "high",
    normalized: "client:env:connection-string",
    occurrence: 2,
  },
  {
    ruleId: "client-exposed-privileged-credential",
    file: ".env.example",
    line: 6,
    severity: "high",
    normalized: "client:env:service-role",
    occurrence: 3,
  },
  {
    ruleId: "client-exposed-privileged-credential",
    file: ".env.production",
    line: 1,
    severity: "high",
    normalized: "client:env:service-role",
    occurrence: 1,
  },
  {
    ruleId: "client-exposed-privileged-credential",
    file: ".env.production",
    line: 2,
    severity: "high",
    normalized: "client:env:connection-string",
    occurrence: 1,
  },
  {
    ruleId: "client-exposed-privileged-credential",
    file: "app/client.php",
    line: 2,
    severity: "high",
    normalized: "client:code:service-role",
    occurrence: 1,
  },
  {
    ruleId: "client-exposed-privileged-credential",
    file: "app/client.php",
    line: 3,
    severity: "high",
    normalized: "client:code:connection-string",
    occurrence: 1,
  },
  {
    ruleId: "client-exposed-privileged-credential",
    file: "app/client.php",
    line: 4,
    severity: "high",
    normalized: "client:code:service-role",
    occurrence: 2,
  },
  {
    ruleId: "client-exposed-privileged-credential",
    file: "app/client.php",
    line: 5,
    severity: "high",
    normalized: "client:code:connection-string",
    occurrence: 2,
  },
  {
    ruleId: "client-exposed-privileged-credential",
    file: "app/client.php",
    line: 6,
    severity: "high",
    normalized: "client:code:service-role",
    occurrence: 3,
  },
  {
    ruleId: "client-exposed-privileged-credential",
    file: "scripts/client.py",
    line: 2,
    severity: "high",
    normalized: "client:code:service-role",
    occurrence: 1,
  },
  {
    ruleId: "client-exposed-privileged-credential",
    file: "scripts/client.py",
    line: 3,
    severity: "high",
    normalized: "client:code:connection-string",
    occurrence: 1,
  },
  {
    ruleId: "client-exposed-privileged-credential",
    file: "scripts/client.py",
    line: 4,
    severity: "high",
    normalized: "client:code:service-role",
    occurrence: 2,
  },
  {
    ruleId: "client-exposed-privileged-credential",
    file: "scripts/client.py",
    line: 5,
    severity: "high",
    normalized: "client:code:connection-string",
    occurrence: 2,
  },
  {
    ruleId: "client-exposed-privileged-credential",
    file: "scripts/client.py",
    line: 6,
    severity: "high",
    normalized: "client:code:connection-string",
    occurrence: 3,
  },
  {
    ruleId: "client-exposed-privileged-credential",
    file: "src/client.ts",
    line: 2,
    severity: "high",
    normalized: "client:code:service-role",
    occurrence: 1,
  },
  {
    ruleId: "client-exposed-privileged-credential",
    file: "src/client.ts",
    line: 3,
    severity: "high",
    normalized: "client:code:service-role",
    occurrence: 2,
  },
  {
    ruleId: "client-exposed-privileged-credential",
    file: "src/client.ts",
    line: 4,
    severity: "high",
    normalized: "client:code:connection-string",
    occurrence: 1,
  },
  {
    ruleId: "client-exposed-privileged-credential",
    file: "src/client.ts",
    line: 5,
    severity: "high",
    normalized: "client:code:connection-string",
    occurrence: 2,
  },
  {
    ruleId: "client-exposed-privileged-credential",
    file: "src/client.ts",
    line: 6,
    severity: "high",
    normalized: "client:code:service-role",
    occurrence: 3,
  },
  {
    ruleId: "client-exposed-privileged-credential",
    file: "src/client.ts",
    line: 7,
    severity: "high",
    normalized: "client:code:connection-string",
    occurrence: 3,
  },
  {
    ruleId: "client-exposed-privileged-credential",
    file: "src/client.ts",
    line: 8,
    severity: "high",
    normalized: "client:code:connection-string",
    occurrence: 4,
  },
];

describe("client credential golden approval", () => {
  it("produces the approved deterministic findings for the positive multi-language fixture", () => {
    const first = analyzeDiff(clientCredentialsPositiveDiff);
    const second = analyzeDiff(reverseInput(clientCredentialsPositiveDiff));

    expect(golden(first)).toEqual(expectedGolden);
    expect(second).toEqual(first);

    const dump = JSON.stringify(first);
    for (const forbidden of [
      "service_role_synthetic_key_ticket10",
      "synthetic_user",
      "synthetic_pass",
      "db.example.test",
      "postgres://",
      "postgresql://",
      "service_role",
      "NEXT_PUBLIC_",
      "VITE_",
      "process.env",
      "os.getenv",
      "getenv(",
      "$_ENV",
      "<?php",
    ]) {
      expect(dump).not.toContain(forbidden);
    }
  });

  it("produces no findings for the negative multi-language fixture", () => {
    expect(analyzeDiff(clientCredentialsNegativeDiff)).toEqual([]);
  });
});
