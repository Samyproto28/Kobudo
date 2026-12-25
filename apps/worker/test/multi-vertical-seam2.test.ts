import { analyzeDiff } from "@kobudo/rules";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { normalizePullRequestDiff } from "../src/domain/diff-normalizer.js";
import { REVIEW_COMMENT_MARKER } from "../src/domain/review-formatters.js";
import { selectFindings, selectPullRequestStates, selectReviewRuns } from "./helpers.js";
import {
  analyticsRecorderDump,
  capturedLogsDump,
  createSeam2Context,
  expectNoLeaks,
  expectedFindingId,
  expectedFingerprint,
  githubEvidenceDump,
  HEAD_A,
  makeFileSnapshot,
  readDatabaseDump,
  REF,
  type Seam2Context,
} from "./seam2-support.js";

let ctx: Seam2Context;

beforeEach(async () => {
  ctx = await createSeam2Context();
});

afterEach(async () => {
  await ctx.close();
});

interface ExpectedFinding {
  readonly ruleId: string;
  readonly file: string;
  readonly line: number;
  readonly normalized: string;
  readonly occurrence: number;
}

const EXPECTED_FINDINGS: readonly ExpectedFinding[] = [
  {
    ruleId: "client-exposed-privileged-credential",
    file: "app/client/config.ts",
    line: 1,
    normalized: "client:code:service-role",
    occurrence: 1,
  },
  {
    ruleId: "client-exposed-privileged-credential",
    file: "app/client/config.ts",
    line: 2,
    normalized: "client:code:connection-string",
    occurrence: 1,
  },
  {
    ruleId: "php-dynamic-code-execution",
    file: "app/handler.php",
    line: 2,
    normalized: "php:eval:call",
    occurrence: 1,
  },
  {
    ruleId: "php-command-injection",
    file: "app/handler.php",
    line: 3,
    normalized: "php:shell_exec:dynamic-command",
    occurrence: 1,
  },
  {
    ruleId: "py-dynamic-code-execution",
    file: "app/tool.py",
    line: 4,
    normalized: "py:eval:call",
    occurrence: 1,
  },
  {
    ruleId: "py-dynamic-code-execution",
    file: "app/tool.py",
    line: 5,
    normalized: "py:eval:call",
    occurrence: 2,
  },
  {
    ruleId: "py-command-injection",
    file: "app/tool.py",
    line: 6,
    normalized: "py:os.system:dynamic-command",
    occurrence: 1,
  },
  {
    ruleId: "py-command-injection",
    file: "app/tool.py",
    line: 7,
    normalized: "py:subprocess.run:dynamic-command",
    occurrence: 1,
  },
  {
    ruleId: "client-exposed-privileged-credential",
    file: "client-public/.env.example",
    line: 1,
    normalized: "client:env:service-role",
    occurrence: 1,
  },
  {
    ruleId: "client-exposed-privileged-credential",
    file: "client-public/.env.example",
    line: 2,
    normalized: "client:env:connection-string",
    occurrence: 1,
  },
  {
    ruleId: "sql-table-without-rls",
    file: "db/migrations/001_public.sql",
    line: 2,
    normalized: "sql:table-public:no-rls",
    occurrence: 1,
  },
  {
    ruleId: "sql-permissive-rls-policy",
    file: "db/migrations/001_public.sql",
    line: 3,
    normalized: "sql:policy:using-true:anon",
    occurrence: 1,
  },
  {
    ruleId: "sql-migration-rls-removal",
    file: "db/migrations/001_public.sql",
    line: 4,
    normalized: "sql:migration:disable-rls",
    occurrence: 1,
  },
  {
    ruleId: "sql-excessive-privilege-grant",
    file: "db/migrations/001_public.sql",
    line: 5,
    normalized: "sql:grant:all:authenticated",
    occurrence: 1,
  },
  {
    ruleId: "sql-security-definer-search-path",
    file: "db/migrations/001_public.sql",
    line: 6,
    normalized: "sql:security-definer:search-path-missing",
    occurrence: 1,
  },
  {
    ruleId: "sql-table-without-rls",
    file: "db/migrations/001_public.sql",
    line: 7,
    normalized: "sql:table-public:no-rls",
    occurrence: 2,
  },
];

const SNAPSHOT_FILES = [
  {
    path: "app/client/config.ts",
    lines: [
      "const key = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY;",
      'const db = "postgres://synthetic_user:synthetic_pass@db.fixture.invalid:5432/demo";',
    ],
  },
  {
    path: "app/handler.php",
    lines: [
      "<?php",
      "eval($phpPayload);",
      "shell_exec($phpCommand);",
    ],
  },
  {
    path: "app/safe.php",
    lines: [
      "<?php",
      '$text = "eval($ignoredPhp)";',
      'shell_exec("ls -la");',
    ],
  },
  {
    path: "app/tool.py",
    lines: [
      "import os",
      "from subprocess import run",
      "def handle(payload, command):",
      "    eval(payload); eval(payload)",
      "    eval(payload)",
      "    os.system(command)",
      "    run(command, shell=True)",
    ],
  },
  {
    path: "app/safe.py",
    lines: [
      "import os",
      "import subprocess",
      "def handle(model, payload):",
      "    model.eval()",
      '    os.system("ls -la")',
      '    subprocess.run(["ls", "-l"], shell=False)',
    ],
  },
  {
    path: "db/migrations/001_public.sql",
    lines: [
      "-- synthetic multi-vertical fixture",
      "CREATE TABLE public.accounts (id int);",
      "CREATE POLICY accounts_read ON public.accounts FOR SELECT TO anon USING (true);",
      "ALTER TABLE public.accounts DISABLE ROW LEVEL SECURITY;",
      "GRANT ALL ON TABLE public.accounts TO authenticated;",
      `CREATE FUNCTION public.admin_action() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '"$user", public' AS $$ BEGIN PERFORM 1; END $$;`,
      "CREATE UNLOGGED TABLE public.events (id int);",
    ],
  },
  {
    path: "db/migrations/002_safe.sql",
    lines: [
      "CREATE TABLE public.accounts_safe (id int);",
      "ALTER TABLE public.accounts_safe ENABLE ROW LEVEL SECURITY;",
      "CREATE POLICY accounts_safe_owner ON public.accounts_safe FOR SELECT TO authenticated USING (owner_id = auth.uid());",
      "GRANT SELECT ON TABLE public.accounts_safe TO authenticated;",
      "CREATE FUNCTION public.safe_lookup() RETURNS int LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$ SELECT 1 $$;",
    ],
  },
  {
    path: "client-public/.env.example",
    lines: [
      "NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY=service_role_synthetic_multi_vertical",
      "NEXT_PUBLIC_DATABASE_URL=postgres://synthetic_user:synthetic_pass@db.fixture.invalid:5432/demo",
    ],
  },
  {
    path: "server-only/.env.example",
    lines: [
      "NEXT_PUBLIC_SUPABASE_URL=https://fixture.invalid",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY=anon_key_synthetic_multi_vertical",
      "SUPABASE_SERVICE_ROLE_KEY=service_role_server_only_multi_vertical",
      "DATABASE_URL=postgres://synthetic_user:synthetic_pass@db.fixture.invalid:5432/demo",
    ],
  },
] as const;

function projectFinding(finding: {
  readonly ruleId: string;
  readonly file: string;
  readonly line: number;
  readonly pattern: { readonly normalized: string; readonly occurrence: number };
}): ExpectedFinding {
  return {
    ruleId: finding.ruleId,
    file: finding.file,
    line: finding.line,
    normalized: finding.pattern.normalized,
    occurrence: finding.pattern.occurrence,
  };
}

function forbiddenValues(): readonly string[] {
  return [
    "eval($phpPayload)",
    "shell_exec($phpCommand)",
    "eval(payload)",
    "os.system(command)",
    "run(command, shell=True)",
    "from subprocess import run",
    "const key = process.env",
    'const db = "postgres://',
    "$phpPayload",
    "$phpCommand",
    "<?php",
    "<?php eval",
    "CREATE TABLE",
    "CREATE UNLOGGED TABLE",
    "CREATE POLICY",
    "ALTER TABLE",
    "DISABLE ROW LEVEL SECURITY",
    "GRANT ALL",
    "SECURITY DEFINER",
    "SET search_path",
    '"$user"',
    "USING (true)",
    "accounts_read",
    "accounts_safe",
    "admin_action",
    "safe_lookup",
    "service_role_synthetic_multi_vertical",
    "anon_key_synthetic_multi_vertical",
    "service_role_server_only_multi_vertical",
    "synthetic_user",
    "synthetic_pass",
    "db.fixture.invalid",
    "postgres://",
    "postgresql://",
    "NEXT_PUBLIC_",
    "VITE_",
    "SUPABASE_SERVICE_ROLE_KEY",
    "NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY",
    "NEXT_PUBLIC_DATABASE_URL",
    "DATABASE_URL",
    "service_role",
    "process.env",
    "import.meta.env",
    "client:code:service-role",
    "client:code:connection-string",
    "client:env:service-role",
    "client:env:connection-string",
    "php:eval:call",
    "php:shell_exec:dynamic-command",
    "py:eval:call",
    "py:os.system:dynamic-command",
    "py:subprocess.run:dynamic-command",
    "sql:table-public:no-rls",
    "sql:policy:using-true:anon",
    "sql:migration:disable-rls",
    "sql:grant:all:authenticated",
    "sql:security-definer:search-path-missing",
    "@@",
    "diff --git",
    "+eval(",
    "+const ",
  ];
}

describe("Seam 2 combined multi-vertical deterministic review", () => {
  it("reviews one multi-language PR snapshot deterministically with one comment, a neutral Check and metadata-only findings", async () => {
    const snapshot = makeFileSnapshot([...SNAPSHOT_FILES], HEAD_A);
    const diffInput = normalizePullRequestDiff(snapshot.files);
    const engineFindings = analyzeDiff(diffInput).map(projectFinding);
    expect(engineFindings).toEqual(EXPECTED_FINDINGS);
    expect(
      analyzeDiff({ files: [...diffInput.files].reverse() }).map(projectFinding),
    ).toEqual(engineFindings);
    expect(
      analyzeDiff({
        files: [...diffInput.files, ...diffInput.files],
      }).map(projectFinding),
    ).toEqual(engineFindings);

    ctx.github.setSnapshot(snapshot);
    const accepted = await ctx.enqueueWebhook({ action: "opened", headSha: HEAD_A });
    expect(accepted.duplicate).toBe(false);
    const result = await ctx.runWorkerPass();
    expect(result).toMatchObject({
      kind: "completed",
      jobId: accepted.jobId,
      outcome: "findings",
    });

    const comments = ctx.github.commentsFor(REF);
    expect(comments).toHaveLength(1);
    const comment = comments[0];
    if (comment === undefined) throw new Error("expected one combined comment");
    const body = comment.body;
    expect(body).toContain(REVIEW_COMMENT_MARKER);
    expect(body).toContain("Hallazgos activos: 16.");
    expect(body).toContain("Alta (16)");
    for (const expected of EXPECTED_FINDINGS) {
      expect(body).toContain(`- **Regla:** \`${expected.ruleId}\``);
      expect(body).toContain(`- **Ubicación:** \`${expected.file}:${expected.line}\``);
    }
    expect(body).toContain("**Explicación:**");
    expect(body).toContain("**Impacto:**");
    expect(ctx.github.commentCalls).toHaveLength(1);
    expect(ctx.github.commentCalls[0]).toMatchObject({
      ref: REF,
      existingCommentId: null,
      marker: REVIEW_COMMENT_MARKER,
    });

    const checks = ctx.github.checksFor(REF);
    expect(checks).toHaveLength(1);
    const check = checks[0];
    if (check === undefined) throw new Error("expected one combined check");
    expect(check).toMatchObject({
      ref: REF,
      headSha: HEAD_A,
      status: "completed",
      conclusion: "neutral",
      title: "Revisión de PR con hallazgos",
      detailsUrl: comment.url,
    });
    expect(check.summary).toContain("16 hallazgos activos");
    expect(check.summary).toContain("Alta 16");

    const findings = await selectFindings(ctx.db.client);
    expect(findings).toHaveLength(EXPECTED_FINDINGS.length);
    const projected = findings.map((finding) => ({
      ruleId: finding.rule_id,
      file: finding.file,
      line: finding.line,
      severity: finding.severity,
      occurrence: finding.occurrence,
      fingerprint: finding.fingerprint_hex,
      id: finding.id,
      status: finding.status,
      firstSeen: finding.first_seen_head_sha,
      lastSeen: finding.last_seen_head_sha,
    }));
    expect(
      projected.map(({ ruleId, file, line, severity, occurrence }) => ({
        ruleId,
        file,
        line,
        severity,
        occurrence,
      })),
    ).toEqual(
      EXPECTED_FINDINGS.map((expected) => ({
        ruleId: expected.ruleId,
        file: expected.file,
        line: expected.line,
        severity: "high",
        occurrence: expected.occurrence,
      })),
    );
    for (const [index, expected] of EXPECTED_FINDINGS.entries()) {
      const row = projected[index];
      if (row === undefined) throw new Error(`missing finding row ${index}`);
      const fingerprint = expectedFingerprint(expected.normalized);
      expect(row.fingerprint).toBe(fingerprint);
      expect(fingerprint).toMatch(/^[0-9a-f]{64}$/);
      expect(row.id).toBe(
        expectedFindingId(
          expected.ruleId,
          expected.file,
          fingerprint,
          expected.occurrence,
        ),
      );
      expect(row.status).toBe("open");
      expect(row.firstSeen).toBe(HEAD_A);
      expect(row.lastSeen).toBe(HEAD_A);
    }

    const runs = await selectReviewRuns(ctx.db.client);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      status: "completed",
      outcome: "findings",
      check_run_id: check.id,
    });
    const states = await selectPullRequestStates(ctx.db.client);
    expect(states).toHaveLength(1);
    expect(states[0]).toMatchObject({
      comment_id: comment.id,
      comment_url: comment.url,
      latest_reviewed_head_sha: HEAD_A,
    });

    const forbidden = forbiddenValues();
    const dbDump = await readDatabaseDump(ctx);
    const logDump = capturedLogsDump(ctx);
    const analyticsDump = analyticsRecorderDump(ctx);
    const githubDump = githubEvidenceDump(ctx);
    const commentAndCheckDump = JSON.stringify({
      comment: { id: comment.id, url: comment.url, body: comment.body },
      check: {
        id: check.id,
        title: check.title,
        summary: check.summary,
        status: check.status,
        conclusion: check.conclusion,
        detailsUrl: check.detailsUrl,
      },
    });
    expect(ctx.logEvents.length).toBeGreaterThan(0);
    expect(ctx.analyticsRecorder.events).toHaveLength(0);
    expect(ctx.analyticsRecorder.violations).toHaveLength(0);

    expectNoLeaks("combined review comment", comment.body, forbidden);
    expectNoLeaks("combined Check output", check.title, forbidden);
    expectNoLeaks("combined Check summary", check.summary, forbidden);
    expectNoLeaks("database dump", dbDump, forbidden);
    expectNoLeaks("captured logs", logDump, forbidden);
    expectNoLeaks("analytics recorder", analyticsDump, forbidden);
    expectNoLeaks("github evidence dump", githubDump, forbidden);
    expectNoLeaks("comment and check dump", commentAndCheckDump, forbidden);
  });
});
