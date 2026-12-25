import { describe, expect, it } from "vitest";
import { analyzeDiff, type DiffInput, type RuleFinding } from "../src/index.js";

const RULE_ID = "client-exposed-privileged-credential";
const PUBLIC_URL = "https://demo.supabase.example.test";
const ANON_KEY = "anon_key_synthetic_ticket10";
const SERVICE_SECRET = "service_role_synthetic_key_ticket10";
const DATABASE_URL =
  "postgres://synthetic_user:synthetic_pass@db.example.test:5432/demo";
const DATABASE_URL_TLS =
  "postgresql://synthetic_user:synthetic_pass@db.example.test:5432/demo";

function diff(files: DiffInput["files"]): DiffInput {
  return { files };
}

function codeFile(path: string, texts: readonly string[], startLine = 1): DiffInput["files"][number] {
  return {
    path,
    addedLines: texts.map((text, index) => ({ line: startLine + index, text })),
  };
}

interface FindingProjection {
  readonly ruleId: string;
  readonly file: string;
  readonly line: number;
  readonly severity: string;
  readonly normalized: string;
  readonly occurrence: number;
}

function project(findings: readonly RuleFinding[]): readonly FindingProjection[] {
  return findings.map((finding) => ({
    ruleId: finding.ruleId,
    file: finding.file,
    line: finding.line,
    severity: finding.severity,
    normalized: finding.pattern.normalized,
    occurrence: finding.pattern.occurrence,
  }));
}

describe("client-exposed-privileged-credential env declarations", () => {
  it("flags public env declarations exposing service-role credentials and connection strings", () => {
    const findings = analyzeDiff(
      diff([
        codeFile(".env.example", [
          `NEXT_PUBLIC_SUPABASE_URL=${PUBLIC_URL}`,
          ` export NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY="${SERVICE_SECRET}" `,
          `NEXT_PUBLIC_DATABASE_URL=${DATABASE_URL}`,
          `VITE_SUPABASE_SERVICE_KEY='${SERVICE_SECRET}'`,
          `VITE_POSTGRES_URL=${DATABASE_URL_TLS}`,
          `NEXT_PUBLIC_SUPABASE_KEY=${SERVICE_SECRET}`,
          "VITE_DATABASE_URL=",
        ]),
      ]),
    );

    expect(project(findings)).toEqual([
      {
        ruleId: RULE_ID,
        file: ".env.example",
        line: 2,
        severity: "high",
        normalized: "client:env:service-role",
        occurrence: 1,
      },
      {
        ruleId: RULE_ID,
        file: ".env.example",
        line: 3,
        severity: "high",
        normalized: "client:env:connection-string",
        occurrence: 1,
      },
      {
        ruleId: RULE_ID,
        file: ".env.example",
        line: 4,
        severity: "high",
        normalized: "client:env:service-role",
        occurrence: 2,
      },
      {
        ruleId: RULE_ID,
        file: ".env.example",
        line: 5,
        severity: "high",
        normalized: "client:env:connection-string",
        occurrence: 2,
      },
      {
        ruleId: RULE_ID,
        file: ".env.example",
        line: 6,
        severity: "high",
        normalized: "client:env:service-role",
        occurrence: 3,
      },
      {
        ruleId: RULE_ID,
        file: ".env.example",
        line: 7,
        severity: "high",
        normalized: "client:env:connection-string",
        occurrence: 3,
      },
    ]);
  });

  it("accepts supported versioned public env declaration names and ignores local env files", () => {
    const supportedPaths = [
      ".env.example",
      ".env.sample",
      ".env.template",
      ".env.dist",
      ".env.defaults",
      ".env.production.example",
      ".env.production",
      ".env.development",
      ".env.staging",
      ".env.test",
      "config/.env.example",
      "config/.env.production",
      "env.example",
    ];
    const unsupportedPaths = [
      ".env",
      ".env.local",
      ".env.production.local",
      ".env.development.local",
      ".env.staging.local",
      ".env.example.local",
      "README.md",
      "config/.env.local",
      "data.json",
    ];
    const line = `NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY=${SERVICE_SECRET}`;

    const findings = analyzeDiff(
      diff(
        [...supportedPaths, ...unsupportedPaths].map((path) =>
          codeFile(path, [line]),
        ),
      ),
    );

    expect(
      findings.map((finding) => [finding.file, finding.pattern.normalized]),
    ).toEqual([
      [".env.defaults", "client:env:service-role"],
      [".env.development", "client:env:service-role"],
      [".env.dist", "client:env:service-role"],
      [".env.example", "client:env:service-role"],
      [".env.production", "client:env:service-role"],
      [".env.production.example", "client:env:service-role"],
      [".env.sample", "client:env:service-role"],
      [".env.staging", "client:env:service-role"],
      [".env.template", "client:env:service-role"],
      [".env.test", "client:env:service-role"],
      ["config/.env.example", "client:env:service-role"],
      ["config/.env.production", "client:env:service-role"],
      ["env.example", "client:env:service-role"],
    ]);
  });

  it("ignores safe public variables, server-only declarations, comments and non-credential values", () => {
    const findings = analyzeDiff(
      diff([
        codeFile(".env.example", [
          "# NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY=service_role_commented_ticket10",
          `NEXT_PUBLIC_SUPABASE_URL=${PUBLIC_URL}`,
          `NEXT_PUBLIC_SUPABASE_ANON_KEY=${ANON_KEY}`,
          "SUPABASE_SERVICE_ROLE_KEY=server_only_synthetic_ticket10",
          `DATABASE_URL=${DATABASE_URL}`,
          `VITE_SUPABASE_URL=${PUBLIC_URL}`,
          `VITE_SUPABASE_ANON_KEY=${ANON_KEY}`,
          "NEXT_PUBLIC_APP_NAME=Demo",
          "NEXT_PUBLIC_CONTACT_EMAIL=hello@example.test",
          `NEXT_PUBLIC_SUPABASE_URL="${PUBLIC_URL}" # postgres://commented_ticket10`,
          `NEXT_PUBLIC_SUPABASE_URL=${PUBLIC_URL} # postgres://commented_ticket10`,
          "NEXT_PUBLIC_FEATURE_FLAG=true",
          "NEXT_PUBLIC_PASSWORD_MIN_LENGTH=12",
          "",
        ]),
      ]),
    );

    expect(findings).toEqual([]);
  });

  it("handles quotes, export, spacing, inline comments and dangerous values without echoing secrets", () => {
    const findings = analyzeDiff(
      diff([
        codeFile(".env.example", [
          ` export NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY = "${SERVICE_SECRET}" `,
          `NEXT_PUBLIC_DATABASE_URL='${DATABASE_URL}'`,
          `NEXT_PUBLIC_SUPABASE_URL=${PUBLIC_URL} # postgres://synthetic_comment_ignored`,
          `NEXT_PUBLIC_SUPABASE_URL="${PUBLIC_URL}" # postgres://synthetic_comment_ignored`,
          `NEXT_PUBLIC_SUPABASE_URL=${DATABASE_URL}`,
          "NEXT_PUBLIC_DATABASE_URL=",
          `NEXT_PUBLIC_SUPABASE_ANON_KEY=${ANON_KEY}`,
          "# NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY=service_role_commented_ticket10",
        ]),
      ]),
    );

    expect(project(findings)).toEqual([
      {
        ruleId: RULE_ID,
        file: ".env.example",
        line: 1,
        severity: "high",
        normalized: "client:env:service-role",
        occurrence: 1,
      },
      {
        ruleId: RULE_ID,
        file: ".env.example",
        line: 2,
        severity: "high",
        normalized: "client:env:connection-string",
        occurrence: 1,
      },
      {
        ruleId: RULE_ID,
        file: ".env.example",
        line: 5,
        severity: "high",
        normalized: "client:env:connection-string",
        occurrence: 2,
      },
      {
        ruleId: RULE_ID,
        file: ".env.example",
        line: 6,
        severity: "high",
        normalized: "client:env:connection-string",
        occurrence: 3,
      },
    ]);

    const serviceFinding = findings.find(
      (finding) => finding.pattern.normalized === "client:env:service-role",
    );
    if (serviceFinding === undefined) throw new Error("expected env service-role finding");
    expect(serviceFinding.title).toBe("Credencial privilegiada expuesta en cliente");
    expect(serviceFinding.explanation).toBe(
      "El diff agrega una declaración de entorno público que expone una credencial privilegiada de servicio.",
    );
    expect(serviceFinding.impact).toBe(
      "La credencial privilegiada queda disponible para cualquier persona que pueda leer la configuración pública del cliente.",
    );

    const connectionFinding = findings.find(
      (finding) => finding.pattern.normalized === "client:env:connection-string",
    );
    if (connectionFinding === undefined) throw new Error("expected env connection finding");
    expect(connectionFinding.title).toBe("Connection string expuesta en cliente");
    expect(connectionFinding.explanation).toBe(
      "El diff agrega una declaración de entorno público que expone una connection string de base de datos.",
    );
    expect(connectionFinding.impact).toBe(
      "La connection string queda disponible para cualquier persona que pueda leer la configuración pública del cliente y permite acceder a la base de datos.",
    );

    const dump = JSON.stringify(findings);
    for (const forbidden of [
      SERVICE_SECRET,
      "synthetic_user",
      "synthetic_pass",
      "db.example.test",
      "postgres://",
      "postgresql://",
      "service_role",
      "NEXT_PUBLIC_",
      "VITE_",
      "DATABASE_URL",
      "SUPABASE_URL",
    ]) {
      expect(dump).not.toContain(forbidden);
    }
  });
});

describe("client-exposed-privileged-credential JS/TS code", () => {
  it("flags public env access to privileged names and literal connection strings or service_role", () => {
    const findings = analyzeDiff(
      diff([
        codeFile("src/client.ts", [
          "const key = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY;",
          'const bracket = process.env["NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY"];',
          "const db = import.meta.env.VITE_DATABASE_URL;",
          'const db2 = import.meta.env["VITE_SUPABASE_DB_URL"];',
          'const role = "service_role";',
          `const url = "${DATABASE_URL_TLS}";`,
          `const template = \`${DATABASE_URL}\`;`,
        ]),
      ]),
    );

    expect(project(findings)).toEqual([
      {
        ruleId: RULE_ID,
        file: "src/client.ts",
        line: 1,
        severity: "high",
        normalized: "client:code:service-role",
        occurrence: 1,
      },
      {
        ruleId: RULE_ID,
        file: "src/client.ts",
        line: 2,
        severity: "high",
        normalized: "client:code:service-role",
        occurrence: 2,
      },
      {
        ruleId: RULE_ID,
        file: "src/client.ts",
        line: 3,
        severity: "high",
        normalized: "client:code:connection-string",
        occurrence: 1,
      },
      {
        ruleId: RULE_ID,
        file: "src/client.ts",
        line: 4,
        severity: "high",
        normalized: "client:code:connection-string",
        occurrence: 2,
      },
      {
        ruleId: RULE_ID,
        file: "src/client.ts",
        line: 5,
        severity: "high",
        normalized: "client:code:service-role",
        occurrence: 3,
      },
      {
        ruleId: RULE_ID,
        file: "src/client.ts",
        line: 6,
        severity: "high",
        normalized: "client:code:connection-string",
        occurrence: 3,
      },
      {
        ruleId: RULE_ID,
        file: "src/client.ts",
        line: 7,
        severity: "high",
        normalized: "client:code:connection-string",
        occurrence: 4,
      },
    ]);
  });

  it("covers every supported JS/TS extension and ignores unsupported extensions", () => {
    const supported = ["src/a.ts", "src/a.tsx", "src/a.js", "src/a.jsx", "src/a.mjs", "src/a.cjs"];
    const unsupported = [
      "src/a.vue",
      "src/a.mts",
      "src/a.cts",
      "src/a.txt",
      "app/client.PHP",
      "scripts/client.PY",
      ".env.example",
    ];
    const line = "const key = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY;";

    const findings = analyzeDiff(
      diff(
        [...supported, ...unsupported].map((path) => codeFile(path, [line])),
      ),
    );

    expect(findings.map((finding) => [finding.file, finding.pattern.normalized])).toEqual([
      ["src/a.cjs", "client:code:service-role"],
      ["src/a.js", "client:code:service-role"],
      ["src/a.jsx", "client:code:service-role"],
      ["src/a.mjs", "client:code:service-role"],
      ["src/a.ts", "client:code:service-role"],
      ["src/a.tsx", "client:code:service-role"],
    ]);
  });

  it("ignores safe public access, server-side names, comments, unrelated strings and non-env patterns", () => {
    const findings = analyzeDiff(
      diff([
        codeFile("src/safe.ts", [
          "const url = process.env.NEXT_PUBLIC_SUPABASE_URL;",
          "const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;",
          'const anonBracket = process.env["NEXT_PUBLIC_SUPABASE_ANON_KEY"];',
          "const viteUrl = import.meta.env.VITE_SUPABASE_URL;",
          "const viteAnon = import.meta.env.VITE_SUPABASE_ANON_KEY;",
          "const service = process.env.SUPABASE_SERVICE_ROLE_KEY;",
          "const db = process.env.DATABASE_URL;",
          'const serverBracket = process.env["SUPABASE_SERVICE_ROLE_KEY"];',
          "const other = profile.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY;",
          "const object = config.process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY;",
          "const normal = process.env.NODE_ENV;",
          'const roleName = "NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY";',
          'const text = "service role docs";',
          'const safe = "hello world";',
          "// const bad = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY;",
          '/* const badUrl = "postgres://synthetic_user:synthetic_pass@db.example.test:5432/demo"; */',
        ]),
      ]),
    );

    expect(findings).toEqual([]);
  });

  it("handles multiline comments, continued strings and line gaps deterministically", () => {
    const lines = [
      { line: 1, text: "/* comment starts" },
      { line: 2, text: `const hidden = "${DATABASE_URL}";` },
      { line: 3, text: "const hiddenKey = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY;" },
      { line: 4, text: '*/ const visibleRole = "service_role";' },
      { line: 5, text: 'const continued = "line one \\' },
      { line: 6, text: "const hiddenInString = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY; \\" },
      { line: 7, text: `"; const visible = "${DATABASE_URL}";` },
    ];
    const findings = analyzeDiff(diff([{ path: "src/client/state.ts", addedLines: lines }]));
    const reversed = analyzeDiff(
      diff([{ path: "src/client/state.ts", addedLines: [...lines].reverse() }]),
    );

    expect(project(findings)).toEqual([
      {
        ruleId: RULE_ID,
        file: "src/client/state.ts",
        line: 4,
        severity: "high",
        normalized: "client:code:service-role",
        occurrence: 1,
      },
      {
        ruleId: RULE_ID,
        file: "src/client/state.ts",
        line: 7,
        severity: "high",
        normalized: "client:code:connection-string",
        occurrence: 1,
      },
    ]);
    expect(reversed).toEqual(findings);

    const gapped = analyzeDiff(
      diff([
        {
          path: "src/client/gaps.ts",
          addedLines: [
            { line: 1, text: "/* comment opens" },
            { line: 2, text: 'const hidden = "service_role";' },
            { line: 6, text: `const afterGap = "${DATABASE_URL}";` },
          ],
        },
      ]),
    );
    expect(
      project(gapped).map((finding) => [finding.line, finding.normalized]),
    ).toEqual([[6, "client:code:connection-string"]]);
  });

  it("uses code descriptor copy without echoing raw code or values", () => {
    const findings = analyzeDiff(
      diff([
        codeFile("src/client/copy.ts", [
          "const key = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY;",
          `const url = "${DATABASE_URL}";`,
        ]),
      ]),
    );

    const serviceFinding = findings.find(
      (finding) => finding.pattern.normalized === "client:code:service-role",
    );
    if (serviceFinding === undefined) throw new Error("expected code service-role finding");
    expect(serviceFinding.title).toBe("Credencial privilegiada expuesta en cliente");
    expect(serviceFinding.explanation).toBe(
      "El diff agrega código cliente que expone una credencial privilegiada de servicio.",
    );
    expect(serviceFinding.impact).toBe(
      "La credencial privilegiada puede quedar disponible en el navegador y usarse para acceder al servicio con permisos privilegiados.",
    );

    const connectionFinding = findings.find(
      (finding) => finding.pattern.normalized === "client:code:connection-string",
    );
    if (connectionFinding === undefined) throw new Error("expected code connection finding");
    expect(connectionFinding.title).toBe("Connection string expuesta en cliente");
    expect(connectionFinding.explanation).toBe(
      "El diff agrega código cliente que expone una connection string de base de datos.",
    );
    expect(connectionFinding.impact).toBe(
      "La connection string puede quedar disponible en el navegador y permitir el acceso directo a la base de datos.",
    );

    const dump = JSON.stringify(findings);
    for (const forbidden of [
      SERVICE_SECRET,
      "synthetic_user",
      "synthetic_pass",
      "db.example.test",
      "postgres://",
      "postgresql://",
      "service_role",
      "NEXT_PUBLIC_",
      "VITE_",
      "process.env",
      "import.meta",
    ]) {
      expect(dump).not.toContain(forbidden);
    }
  });
});

describe("client-exposed-privileged-credential Python code", () => {
  it("flags public env access, service role literals and connection strings in Python", () => {
    const findings = analyzeDiff(
      diff([
        codeFile("scripts/client.py", [
          'key = os.getenv("NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY")',
          'db = os.environ.get("VITE_DATABASE_URL")',
          'role = "service_role"',
          `url = "${DATABASE_URL_TLS}"`,
          'raw = os.environ["NEXT_PUBLIC_DATABASE_URL"]',
          `dynamic = f"${DATABASE_URL}"`,
          "key = os.environ.get(",
          '    "NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY"',
          ")",
        ]),
      ]),
    );

    expect(project(findings)).toEqual([
      {
        ruleId: RULE_ID,
        file: "scripts/client.py",
        line: 1,
        severity: "high",
        normalized: "client:code:service-role",
        occurrence: 1,
      },
      {
        ruleId: RULE_ID,
        file: "scripts/client.py",
        line: 2,
        severity: "high",
        normalized: "client:code:connection-string",
        occurrence: 1,
      },
      {
        ruleId: RULE_ID,
        file: "scripts/client.py",
        line: 3,
        severity: "high",
        normalized: "client:code:service-role",
        occurrence: 2,
      },
      {
        ruleId: RULE_ID,
        file: "scripts/client.py",
        line: 4,
        severity: "high",
        normalized: "client:code:connection-string",
        occurrence: 2,
      },
      {
        ruleId: RULE_ID,
        file: "scripts/client.py",
        line: 5,
        severity: "high",
        normalized: "client:code:connection-string",
        occurrence: 3,
      },
      {
        ruleId: RULE_ID,
        file: "scripts/client.py",
        line: 6,
        severity: "high",
        normalized: "client:code:connection-string",
        occurrence: 4,
      },
      {
        ruleId: RULE_ID,
        file: "scripts/client.py",
        line: 8,
        severity: "high",
        normalized: "client:code:service-role",
        occurrence: 3,
      },
    ]);
  });

  it("ignores safe public and server-side Python env access, comments, strings and lookalikes", () => {
    const findings = analyzeDiff(
      diff([
        codeFile("scripts/safe.py", [
          "import os, re",
          'url = os.getenv("NEXT_PUBLIC_SUPABASE_URL")',
          'anon = os.environ["NEXT_PUBLIC_SUPABASE_ANON_KEY"]',
          'service = os.getenv("SUPABASE_SERVICE_ROLE_KEY")',
          'db = os.environ.get("DATABASE_URL")',
          'note = "service role"',
          'safe = "hello world"',
          'label = "NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY"',
          '# os.getenv("NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY")',
          'pattern = re.compile("safeLiteral")',
          '# "postgres://synthetic_user:synthetic_pass@db.example.test:5432/demo"',
          'other = profile.os.getenv("NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY")',
        ]),
      ]),
    );

    expect(findings).toEqual([]);
  });

  it("resets multiline Python lexical state at gaps", () => {
    const lines = [
      { line: 1, text: 'text = """' },
      { line: 2, text: 'key = os.getenv("NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY")' },
      { line: 3, text: '"""' },
      { line: 4, text: `url = "${DATABASE_URL}"` },
      { line: 5, text: 'note = os.getenv("NEXT_PUBLIC_SUPABASE_URL")' },
      { line: 6, text: '# key = os.getenv("NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY")' },
      { line: 7, text: "text2 = '''" },
      { line: 11, text: `url2 = "${DATABASE_URL_TLS}"` },
    ];
    const findings = analyzeDiff(diff([{ path: "scripts/client/state.py", addedLines: lines }]));

    expect(
      findings.map((finding) => [finding.line, finding.pattern.normalized, finding.pattern.occurrence]),
    ).toEqual([
      [4, "client:code:connection-string", 1],
      [11, "client:code:connection-string", 2],
    ]);
  });
});

describe("client-exposed-privileged-credential PHP code", () => {
  it("flags public env access, service role literals and connection strings in PHP", () => {
    const findings = analyzeDiff(
      diff([
        codeFile("app/client.php", [
          "<?php",
          '$key = getenv("NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY");',
          '$db = $_ENV["VITE_DATABASE_URL"];',
          '$role = "service_role";',
          `$url = '${DATABASE_URL_TLS}';`,
          "$server = $_SERVER['NEXT_PUBLIC_SUPABASE_SERVICE_KEY'];",
          '$v = env("VITE_SUPABASE_SERVICE_ROLE_KEY");',
          '$fn = getenv("NEXT_PUBLIC_DATABASE_URL");',
        ]),
      ]),
    );

    expect(project(findings)).toEqual([
      {
        ruleId: RULE_ID,
        file: "app/client.php",
        line: 2,
        severity: "high",
        normalized: "client:code:service-role",
        occurrence: 1,
      },
      {
        ruleId: RULE_ID,
        file: "app/client.php",
        line: 3,
        severity: "high",
        normalized: "client:code:connection-string",
        occurrence: 1,
      },
      {
        ruleId: RULE_ID,
        file: "app/client.php",
        line: 4,
        severity: "high",
        normalized: "client:code:service-role",
        occurrence: 2,
      },
      {
        ruleId: RULE_ID,
        file: "app/client.php",
        line: 5,
        severity: "high",
        normalized: "client:code:connection-string",
        occurrence: 2,
      },
      {
        ruleId: RULE_ID,
        file: "app/client.php",
        line: 6,
        severity: "high",
        normalized: "client:code:service-role",
        occurrence: 3,
      },
      {
        ruleId: RULE_ID,
        file: "app/client.php",
        line: 7,
        severity: "high",
        normalized: "client:code:service-role",
        occurrence: 4,
      },
      {
        ruleId: RULE_ID,
        file: "app/client.php",
        line: 8,
        severity: "high",
        normalized: "client:code:connection-string",
        occurrence: 3,
      },
    ]);
  });

  it("ignores safe public and server-side PHP env access, comments, strings and member calls", () => {
    const findings = analyzeDiff(
      diff([
        codeFile("app/safe.php", [
          "<?php",
          '$url = getenv("NEXT_PUBLIC_SUPABASE_URL");',
          '$anon = $_ENV["NEXT_PUBLIC_SUPABASE_ANON_KEY"];',
          '$service = getenv("SUPABASE_SERVICE_ROLE_KEY");',
          '$db = $_SERVER["DATABASE_URL"];',
          '// getenv("NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY");',
          '# $url = "postgres://synthetic_user:synthetic_pass@db.example.test:5432/demo";',
          '/* getenv("VITE_DATABASE_URL"); postgres://synthetic_user:synthetic_pass@db.example.test:5432/demo */',
          '$note = "safe string";',
          '$roleName = "NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY";',
          '$obj->getenv("NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY");',
          'SomeClass::getenv("NEXT_PUBLIC_DATABASE_URL");',
          'function getenv($name) { return $name; }',
          'Foo\\getenv("NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY");',
          'Foo\\env("VITE_SUPABASE_SERVICE_ROLE_KEY");',
          'Vendor\\Package\\env("NEXT_PUBLIC_DATABASE_URL");',
          '$namespaced = Foo\\getenv("NEXT_PUBLIC_DATABASE_URL");',
        ]),
      ]),
    );

    expect(findings).toEqual([]);
  });

  it("flags global namespace env calls and ignores namespaced calls", () => {
    const findings = analyzeDiff(
      diff([
        codeFile("app/client.php", [
          "<?php",
          '$globalGetenv = \\getenv("NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY");',
          '$globalEnv = \\env("VITE_SUPABASE_SERVICE_KEY");',
          '$namespacedGetenv = Foo\\getenv("NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY");',
          '$namespacedEnv = Foo\\env("VITE_SUPABASE_SERVICE_KEY");',
          '$deepNamespaced = Foo\\Bar\\getenv("NEXT_PUBLIC_DATABASE_URL");',
        ]),
      ]),
    );

    expect(project(findings)).toEqual([
      {
        ruleId: RULE_ID,
        file: "app/client.php",
        line: 2,
        severity: "high",
        normalized: "client:code:service-role",
        occurrence: 1,
      },
      {
        ruleId: RULE_ID,
        file: "app/client.php",
        line: 3,
        severity: "high",
        normalized: "client:code:service-role",
        occurrence: 2,
      },
    ]);
  });

  it("captures heredoc and multiline string content and resets state at gaps", () => {
    const lines = [
      { line: 1, text: "<?php" },
      { line: 2, text: "$secret = <<<KEY" },
      { line: 3, text: SERVICE_SECRET },
      { line: 4, text: "KEY;" },
      { line: 5, text: '$text = "multiline' },
      { line: 6, text: `${DATABASE_URL}";` },
      { line: 7, text: '// $ignored = "service_role";' },
      { line: 10, text: "/* comment opens" },
      { line: 11, text: '$hidden = "service_role";' },
      { line: 15, text: `<?php $afterGap = "${DATABASE_URL_TLS}";` },
    ];
    const findings = analyzeDiff(diff([{ path: "app/client/state.php", addedLines: lines }]));

    expect(
      project(findings).map((finding) => [
        finding.line,
        finding.normalized,
        finding.occurrence,
      ]),
    ).toEqual([
      [2, "client:code:service-role", 1],
      [5, "client:code:connection-string", 1],
      [15, "client:code:connection-string", 2],
    ]);
  });
});

describe("client-exposed-privileged-credential browser classification", () => {
  it("flags literals in path-classified client and browser files", () => {
    const paths = [
      "src/client.ts",
      "src/browser.ts",
      "src/components/Banner.tsx",
      "web/public/widget.js",
      "frontend/app.ts",
      "src/foo.browser.ts",
      "src/db.client.ts",
    ];
    const findings = analyzeDiff(
      diff(paths.map((path) => codeFile(path, ['const role = "service_role";']))),
    );

    expect(
      findings.map((finding) => [finding.file, finding.pattern.normalized]),
    ).toEqual(
      [...paths].sort().map((path) => [path, "client:code:service-role"]),
    );
  });

  it("classifies JS/TS files by use client directive or browser globals", () => {
    const findings = analyzeDiff(
      diff([
        codeFile("src/features/panel.tsx", [
          '"use client";',
          'export const role = "service_role";',
        ]),
        codeFile("src/features/single-quote.tsx", [
          "  'use client'  ",
          `export const url = "${DATABASE_URL_TLS}";`,
        ]),
        codeFile("src/features/widget.ts", [
          'const el = document.createElement("div");',
          'const role = "service_role";',
        ]),
        codeFile("src/features/server-panel.tsx", [
          'export const role = "service_role";',
        ]),
      ]),
    );

    expect(
      findings.map((finding) => [
        finding.file,
        finding.line,
        finding.pattern.normalized,
      ]),
    ).toEqual([
      ["src/features/panel.tsx", 2, "client:code:service-role"],
      ["src/features/single-quote.tsx", 2, "client:code:connection-string"],
      ["src/features/widget.ts", 2, "client:code:service-role"],
    ]);
  });

  it("does not flag literals or server-only env access in server-only code", () => {
    const findings = analyzeDiff(
      diff([
        codeFile("src/server/db.ts", [
          'const role = "service_role";',
          `const url = "${DATABASE_URL}";`,
          `const tlsUrl = "${DATABASE_URL_TLS}";`,
          "const service = process.env.SUPABASE_SERVICE_ROLE_KEY;",
          "const db = process.env.DATABASE_URL;",
        ]),
        codeFile("scripts/server.py", [
          'role = "service_role"',
          `url = "${DATABASE_URL}"`,
          'key = os.getenv("SUPABASE_SERVICE_ROLE_KEY")',
          'db = os.environ["DATABASE_URL"]',
        ]),
        codeFile("app/server.php", [
          "<?php",
          '$role = "service_role";',
          `$url = '${DATABASE_URL_TLS}';`,
          '$key = getenv("SUPABASE_SERVICE_ROLE_KEY");',
          '$db = $_ENV["DATABASE_URL"];',
        ]),
      ]),
    );

    expect(findings).toEqual([]);
  });

  it("keeps public env-name access flagged in server-only code without flagging literals", () => {
    const findings = analyzeDiff(
      diff([
        codeFile("src/server/config.ts", [
          "const key = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY;",
          'const role = "service_role";',
          `const url = "${DATABASE_URL}";`,
        ]),
      ]),
    );

    expect(project(findings)).toEqual([
      {
        ruleId: RULE_ID,
        file: "src/server/config.ts",
        line: 1,
        severity: "high",
        normalized: "client:code:service-role",
        occurrence: 1,
      },
    ]);
  });
});

describe("client-exposed-privileged-credential multiline string content", () => {
  it("inspects Python triple-quoted and backslash-continued string content", () => {
    const findings = analyzeDiff(
      diff([
        codeFile("scripts/client.py", [
          'doc = """synthetic documentation', // 1
          `eval(hidden) ${"postgres://synthetic_user:synthetic_pass@db.example.test:5432/demo"}`, // 2
          '"""', // 3
          'role = "service_\\', // 4
          'role"', // 5
          'url = "prefix \\', // 6
          'postgresql://synthetic_user:synthetic_pass@db.example.test:5432/demo";', // 7
        ]),
      ]),
    );

    expect(
      project(findings).map((finding) => [
        finding.line,
        finding.normalized,
        finding.occurrence,
      ]),
    ).toEqual([
      [1, "client:code:connection-string", 1],
      [4, "client:code:service-role", 1],
      [6, "client:code:connection-string", 2],
    ]);
    const dump = JSON.stringify(findings);
    for (const forbidden of [
      "postgres://",
      "postgresql://",
      "service_role",
      "synthetic_user",
      "synthetic_pass",
      "db.example.test",
      "eval(hidden)",
    ]) {
      expect(dump).not.toContain(forbidden);
    }
  });

  it("inspects JS/TS backslash-continued and multiline template string content", () => {
    const findings = analyzeDiff(
      diff([
        codeFile("src/client.ts", [
          'const role = "service_\\', // 1
          'role";', // 2
          'const url = "prefix \\', // 3
          'postgresql://synthetic_user:synthetic_pass@db.example.test:5432/demo";', // 4
          "const tpl = `synthetic eval(hidden)", // 5
          "postgres://synthetic_user:synthetic_pass@db.example.test:5432/demo`;", // 6
        ]),
      ]),
    );

    expect(
      project(findings).map((finding) => [
        finding.line,
        finding.normalized,
        finding.occurrence,
      ]),
    ).toEqual([
      [1, "client:code:service-role", 1],
      [3, "client:code:connection-string", 1],
      [5, "client:code:connection-string", 2],
    ]);
    const dump = JSON.stringify(findings);
    for (const forbidden of [
      "postgres://",
      "postgresql://",
      "service_role",
      "synthetic_user",
      "synthetic_pass",
      "db.example.test",
      "eval(hidden)",
    ]) {
      expect(dump).not.toContain(forbidden);
    }
  });
});

describe("client-exposed-privileged-credential scope, dedupe and privacy", () => {
  it("only scans supported files and added lines, ignoring removed/context data and unsupported extensions", () => {
    const supported = [
      codeFile(".env.example", [`NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY=${SERVICE_SECRET}`]),
      codeFile(".env.production", [`NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY=${SERVICE_SECRET}`]),
      codeFile("src/app.ts", ["const key = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY;"]),
      codeFile("scripts/app.py", ['key = os.getenv("NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY")']),
      codeFile("app/app.php", [
        "<?php",
        '$key = getenv("NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY");',
      ]),
    ];
    const unsupportedPaths = [
      ".env",
      ".env.local",
      ".env.production.local",
      ".env.example.local",
      "README.md",
      "data.json",
      "migrations/001.sql",
      "app.vue",
      "script.pyc",
      "style.css",
      "app.PHP",
      "script.PY",
    ];
    const unsupported = unsupportedPaths.map((path) =>
      codeFile(path, [
        `NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY=${SERVICE_SECRET} ${DATABASE_URL}`,
      ]),
    );

    const findings = analyzeDiff(diff([...unsupported, ...supported]));

    expect(project(findings)).toEqual([
      {
        ruleId: RULE_ID,
        file: ".env.example",
        line: 1,
        severity: "high",
        normalized: "client:env:service-role",
        occurrence: 1,
      },
      {
        ruleId: RULE_ID,
        file: ".env.production",
        line: 1,
        severity: "high",
        normalized: "client:env:service-role",
        occurrence: 1,
      },
      {
        ruleId: RULE_ID,
        file: "app/app.php",
        line: 2,
        severity: "high",
        normalized: "client:code:service-role",
        occurrence: 1,
      },
      {
        ruleId: RULE_ID,
        file: "scripts/app.py",
        line: 1,
        severity: "high",
        normalized: "client:code:service-role",
        occurrence: 1,
      },
      {
        ruleId: RULE_ID,
        file: "src/app.ts",
        line: 1,
        severity: "high",
        normalized: "client:code:service-role",
        occurrence: 1,
      },
    ]);

    const removedOrContext = {
      files: [
        {
          path: ".env.example",
          addedLines: [],
          removedLines: [{ line: 1, text: `NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY=${SERVICE_SECRET}` }],
          contextLines: [{ line: 2, text: `NEXT_PUBLIC_DATABASE_URL=${DATABASE_URL}` }],
        },
        {
          path: "src/context.ts",
          addedLines: [],
          removedLines: [{ line: 1, text: "const key = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY;" }],
        },
      ],
    } as unknown as DiffInput;

    expect(analyzeDiff(removedOrContext)).toEqual([]);
    expect(analyzeDiff({ files: [] })).toEqual([]);
  });

  it("dedupes repeated patterns on the same line and assigns stable occurrences across lines", () => {
    const lines = [
      { line: 3, text: "const a = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY; const b = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY;" },
      {
        line: 5,
        text: `const c = "service_role"; const url = "${DATABASE_URL}";`,
      },
      { line: 7, text: "const e = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY;" },
      { line: 7, text: "const e = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY;" },
    ];
    const first = analyzeDiff(diff([{ path: "src/client/dedupe.ts", addedLines: lines }]));
    const reversed = analyzeDiff(
      diff([{ path: "src/client/dedupe.ts", addedLines: [...lines].reverse() }]),
    );

    expect(project(first)).toEqual([
      {
        ruleId: RULE_ID,
        file: "src/client/dedupe.ts",
        line: 3,
        severity: "high",
        normalized: "client:code:service-role",
        occurrence: 1,
      },
      {
        ruleId: RULE_ID,
        file: "src/client/dedupe.ts",
        line: 5,
        severity: "high",
        normalized: "client:code:connection-string",
        occurrence: 1,
      },
      {
        ruleId: RULE_ID,
        file: "src/client/dedupe.ts",
        line: 5,
        severity: "high",
        normalized: "client:code:service-role",
        occurrence: 2,
      },
      {
        ruleId: RULE_ID,
        file: "src/client/dedupe.ts",
        line: 7,
        severity: "high",
        normalized: "client:code:service-role",
        occurrence: 3,
      },
    ]);
    expect(reversed).toEqual(first);
  });

  it("emits canonical high-severity descriptors without raw code, env names or secret values", () => {
    const findings = analyzeDiff(
      diff([
        codeFile(".env.example", [
          `NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY=${SERVICE_SECRET}`,
          `NEXT_PUBLIC_DATABASE_URL=${DATABASE_URL}`,
        ]),
        codeFile("src/client.ts", [
          "const key = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY;",
          `const url = "${DATABASE_URL_TLS}";`,
        ]),
        codeFile("scripts/client.py", [
          'key = os.getenv("NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY")',
          `url = "${DATABASE_URL}"`,
        ]),
        codeFile("app/client.php", [
          "<?php",
          '$key = getenv("NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY");',
          `$url = '${DATABASE_URL_TLS}';`,
        ]),
      ]),
    );

    expect(findings).toHaveLength(8);
    for (const finding of findings) {
      expect(finding.ruleId).toBe(RULE_ID);
      expect(finding.severity).toBe("high");
      expect(finding.pattern.ruleId).toBe(RULE_ID);
      expect(finding.pattern.normalized).toMatch(
        /^client:(?:env|code):(?:service-role|connection-string)$/,
      );
      expect(finding.title.length).toBeGreaterThan(0);
      expect(finding.explanation.length).toBeGreaterThan(0);
      expect(finding.impact.length).toBeGreaterThan(0);
      expect("normalizedPattern" in finding).toBe(false);
    }

    const dump = JSON.stringify(findings);
    for (const forbidden of [
      SERVICE_SECRET,
      ANON_KEY,
      "synthetic_user",
      "synthetic_pass",
      "db.example.test",
      "postgres://",
      "postgresql://",
      "service_role",
      "NEXT_PUBLIC_",
      "VITE_",
      "SUPABASE_SERVICE_ROLE_KEY",
      "DATABASE_URL",
      "process.env",
      "import.meta",
      "os.getenv",
      "getenv(",
      "$_ENV",
      "<?php",
      "const key",
      "url =",
    ]) {
      expect(dump).not.toContain(forbidden);
    }
  });
});
