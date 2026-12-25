import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { REVIEW_COMMENT_MARKER } from "../src/domain/review-formatters.js";
import { selectFindings, selectPullRequestStates, selectReviewRuns } from "./helpers.js";
import {
  createSeam2Context,
  expectedFindingId,
  expectedFingerprint,
  HEAD_A,
  HEAD_B,
  HEAD_C,
  makeSnapshot,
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

const RULE_ID = "client-exposed-privileged-credential";
const PUBLIC_URL = "https://demo.supabase.example.test";
const ANON_KEY = "anon_key_synthetic_ticket10";
const SERVICE_SECRET = "service_role_synthetic_secret_ticket10";
const DATABASE_URL =
  "postgres://synthetic_user:synthetic_pass@db.example.test:5432/demo";
const DATABASE_URL_TLS =
  "postgresql://synthetic_user:synthetic_pass@db.example.test:5432/demo";
const ENV_KEY_NAME = "NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY";
const ENV_CONNECTION_NAME = "NEXT_PUBLIC_DATABASE_URL";

function patch(lines: readonly string[]): string {
  return [`@@ -0,0 +1,${lines.length} @@`, ...lines.map((line) => `+${line}`)].join("\n");
}

function snapshotFor(headSha: string, files: readonly { path: string; lines: readonly string[] }[]) {
  return makeSnapshot(
    files.map((file) => ({ path: file.path, patch: patch(file.lines) })),
    headSha,
  );
}

async function readDatabaseDump(): Promise<string> {
  const tables = await Promise.all([
    ctx.db.client.query("SELECT * FROM jobs"),
    ctx.db.client.query("SELECT * FROM review_runs"),
    ctx.db.client.query("SELECT * FROM pull_request_states"),
    ctx.db.client.query("SELECT * FROM findings"),
  ]);
  return JSON.stringify(tables.map((table) => table.rows));
}

function analyticsDump(): string {
  return JSON.stringify({
    events: ctx.analyticsRecorder.events,
    violations: ctx.analyticsRecorder.violations,
  });
}

function githubEvidenceDump(): string {
  return JSON.stringify({
    comments: ctx.github.commentsFor(REF),
    checks: ctx.github.checksFor(REF),
    commentCalls: ctx.github.commentCalls,
    checkCalls: ctx.github.checkCalls,
  });
}

function expectNoLeaks(label: string, text: string, forbidden: readonly string[]): void {
  for (const value of forbidden) {
    expect(text, `${label} leaked raw value ${value}`).not.toContain(value);
  }
}

function forbiddenSecrets(): readonly string[] {
  return [
    SERVICE_SECRET,
    ANON_KEY,
    "synthetic_user",
    "synthetic_pass",
    "db.example.test",
    "postgres://",
    "postgresql://",
    ENV_KEY_NAME,
    ENV_CONNECTION_NAME,
    "NEXT_PUBLIC_",
    "VITE_",
    "service_role",
    "SUPABASE_SERVICE_ROLE_KEY",
    "DATABASE_URL",
    "process.env",
    "import.meta.env",
    "os.getenv",
    "$_ENV",
    "getenv(",
    "client:env:service-role",
    "client:env:connection-string",
    "client:code:service-role",
    "client:code:connection-string",
    "const key",
    "const db",
    "<?php",
    "@@",
  ];
}

describe("Seam 2 client credential review flow", () => {
  it("publishes one comment with client credential findings, a neutral Check and metadata-only findings", async () => {
    const envLines = [
      `NEXT_PUBLIC_SUPABASE_URL=${PUBLIC_URL}`,
      `${ENV_KEY_NAME}=${SERVICE_SECRET}`,
      `${ENV_CONNECTION_NAME}=${DATABASE_URL}`,
    ];
    const codeLines = [
      `const key = process.env.${ENV_KEY_NAME};`,
      `const db = "${DATABASE_URL}";`,
    ];
    ctx.github.setSnapshot(
      snapshotFor(HEAD_A, [
        { path: ".env.example", lines: envLines },
        { path: "src/client.ts", lines: codeLines },
      ]),
    );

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
    if (comment === undefined) throw new Error("expected one comment");
    expect(ctx.github.commentCalls).toHaveLength(1);
    expect(ctx.github.commentCalls[0]).toMatchObject({
      ref: REF,
      existingCommentId: null,
      marker: REVIEW_COMMENT_MARKER,
    });
    const body = comment.body;
    expect(body).toContain(REVIEW_COMMENT_MARKER);
    expect(body).toContain("Hallazgos activos: 4");
    expect(body).toContain("Alta (4)");
    expect(body).toContain(RULE_ID);
    expect(body).toContain(".env.example:2");
    expect(body).toContain(".env.example:3");
    expect(body).toContain("src/client.ts:1");
    expect(body).toContain("src/client.ts:2");
    expect(body).toContain(
      "El diff agrega una declaración de entorno público que expone una credencial privilegiada de servicio.",
    );
    expect(body).toContain(
      "La credencial privilegiada queda disponible para cualquier persona que pueda leer la configuración pública del cliente.",
    );
    expect(body).toContain(
      "El diff agrega una declaración de entorno público que expone una connection string de base de datos.",
    );
    expect(body).toContain(
      "La connection string queda disponible para cualquier persona que pueda leer la configuración pública del cliente y permite acceder a la base de datos.",
    );
    expect(body).toContain(
      "El diff agrega código cliente que expone una credencial privilegiada de servicio.",
    );
    expect(body).toContain(
      "La credencial privilegiada puede quedar disponible en el navegador y usarse para acceder al servicio con permisos privilegiados.",
    );
    expect(body).toContain(
      "El diff agrega código cliente que expone una connection string de base de datos.",
    );
    expect(body).toContain(
      "La connection string puede quedar disponible en el navegador y permitir el acceso directo a la base de datos.",
    );
    expect(body).not.toContain("client:env:service-role");
    expect(body).not.toContain("client:code:service-role");

    const checks = ctx.github.checksFor(REF);
    expect(checks).toHaveLength(1);
    const check = checks[0];
    if (check === undefined) throw new Error("expected one check");
    expect(check).toMatchObject({
      ref: REF,
      headSha: HEAD_A,
      status: "completed",
      conclusion: "neutral",
      externalId: `kobudo-review:v1:${REF.repositoryId}:${REF.prNumber}:${HEAD_A}`,
      detailsUrl: comment.url,
    });
    expect(check.summary).toContain("4 hallazgos activos");
    expect(check.summary).toContain("Alta 4");

    const fingerprints = {
      envServiceRole: expectedFingerprint("client:env:service-role"),
      envConnection: expectedFingerprint("client:env:connection-string"),
      codeServiceRole: expectedFingerprint("client:code:service-role"),
      codeConnection: expectedFingerprint("client:code:connection-string"),
    };
    for (const fingerprint of Object.values(fingerprints)) {
      expect(fingerprint).toMatch(/^[0-9a-f]{64}$/);
    }

    const findings = await selectFindings(ctx.db.client);
    expect(findings).toHaveLength(4);
    const byKey = new Map(findings.map((finding) => [`${finding.file}:${finding.line}`, finding]));
    expect(byKey.get(".env.example:2")).toMatchObject({
      id: expectedFindingId(RULE_ID, ".env.example", fingerprints.envServiceRole),
      rule_id: RULE_ID,
      file: ".env.example",
      line: 2,
      severity: "high",
      fingerprint_hex: fingerprints.envServiceRole,
      occurrence: 1,
      status: "open",
      first_seen_head_sha: HEAD_A,
      last_seen_head_sha: HEAD_A,
      resolved_at: null,
    });
    expect(byKey.get(".env.example:3")).toMatchObject({
      id: expectedFindingId(RULE_ID, ".env.example", fingerprints.envConnection),
      rule_id: RULE_ID,
      file: ".env.example",
      line: 3,
      severity: "high",
      fingerprint_hex: fingerprints.envConnection,
      occurrence: 1,
      status: "open",
      first_seen_head_sha: HEAD_A,
      last_seen_head_sha: HEAD_A,
      resolved_at: null,
    });
    expect(byKey.get("src/client.ts:1")).toMatchObject({
      id: expectedFindingId(RULE_ID, "src/client.ts", fingerprints.codeServiceRole),
      rule_id: RULE_ID,
      file: "src/client.ts",
      line: 1,
      severity: "high",
      fingerprint_hex: fingerprints.codeServiceRole,
      occurrence: 1,
      status: "open",
      first_seen_head_sha: HEAD_A,
      last_seen_head_sha: HEAD_A,
      resolved_at: null,
    });
    expect(byKey.get("src/client.ts:2")).toMatchObject({
      id: expectedFindingId(RULE_ID, "src/client.ts", fingerprints.codeConnection),
      rule_id: RULE_ID,
      file: "src/client.ts",
      line: 2,
      severity: "high",
      fingerprint_hex: fingerprints.codeConnection,
      occurrence: 1,
      status: "open",
      first_seen_head_sha: HEAD_A,
      last_seen_head_sha: HEAD_A,
      resolved_at: null,
    });
    for (const finding of findings) {
      const dump = JSON.stringify(finding);
      expect(dump).not.toContain("client:env:");
      expect(dump).not.toContain("client:code:");
      expect(dump).not.toContain("normalized");
    }

    const runs = await selectReviewRuns(ctx.db.client);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      head_sha: HEAD_A,
      status: "completed",
      outcome: "findings",
      check_run_id: check.id,
    });
    const states = await selectPullRequestStates(ctx.db.client);
    expect(states[0]).toMatchObject({
      comment_id: comment.id,
      comment_url: comment.url,
      latest_reviewed_head_sha: HEAD_A,
    });

    expect(ctx.logEvents.length).toBeGreaterThan(0);
    expect(ctx.analyticsRecorder.events).toHaveLength(0);
    expect(ctx.analyticsRecorder.violations).toHaveLength(0);

    const forbidden = [
      ...forbiddenSecrets(),
      ...envLines,
      ...codeLines,
    ];
    const commentCheckDump = JSON.stringify({
      commentBody: body,
      check: {
        title: check.title,
        summary: check.summary,
        detailsUrl: check.detailsUrl,
        conclusion: check.conclusion,
      },
    });
    expectNoLeaks("review comment and check", commentCheckDump, forbidden);
    expectNoLeaks("database dump", await readDatabaseDump(), forbidden);
    expectNoLeaks("captured logs", JSON.stringify(ctx.logEvents), forbidden);
    expectNoLeaks("analytics recorder", analyticsDump(), forbidden);
    expectNoLeaks("github evidence dump", githubEvidenceDump(), forbidden);
  });

  it("publishes a brief no-findings comment and a success Check for server-side and safe public values", async () => {
    const envLines = [
      `NEXT_PUBLIC_SUPABASE_URL=${PUBLIC_URL}`,
      `NEXT_PUBLIC_SUPABASE_ANON_KEY=${ANON_KEY}`,
      "SUPABASE_SERVICE_ROLE_KEY=server_only_synthetic_service_role_ticket10",
      `DATABASE_URL=${DATABASE_URL}`,
      `VITE_SUPABASE_URL=${PUBLIC_URL}`,
      `VITE_SUPABASE_ANON_KEY=${ANON_KEY}`,
      `# NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY=${SERVICE_SECRET}`,
    ];
    const codeLines = [
      "const url = process.env.NEXT_PUBLIC_SUPABASE_URL;",
      "const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;",
      "const service = process.env.SUPABASE_SERVICE_ROLE_KEY;",
      "const db = process.env.DATABASE_URL;",
      "const viteUrl = import.meta.env.VITE_SUPABASE_URL;",
      `// const ignored = "${DATABASE_URL}";`,
      'const note = "safe text";',
    ];
    ctx.github.setSnapshot(
      snapshotFor(HEAD_A, [
        { path: ".env.example", lines: envLines },
        { path: "src/config.ts", lines: codeLines },
        {
          path: "README.md",
          lines: [`NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY=${SERVICE_SECRET}`, DATABASE_URL],
        },
      ]),
    );

    const accepted = await ctx.enqueueWebhook({ action: "opened", headSha: HEAD_A });
    const result = await ctx.runWorkerPass();
    expect(result).toMatchObject({
      kind: "completed",
      jobId: accepted.jobId,
      outcome: "no_findings",
    });

    expect(await selectFindings(ctx.db.client)).toEqual([]);

    const comments = ctx.github.commentsFor(REF);
    expect(comments).toHaveLength(1);
    const comment = comments[0];
    if (comment === undefined) throw new Error("expected one comment");
    const body = comment.body;
    expect(body).toContain(REVIEW_COMMENT_MARKER);
    expect(body.toLowerCase()).toContain("sin hallazgos");
    expect(body.length).toBeLessThan(400);
    expect(body).not.toContain(RULE_ID);
    expect(body).not.toContain("client-exposed");
    expect(body).not.toContain("Hallazgos activos:");

    const checks = ctx.github.checksFor(REF);
    expect(checks).toHaveLength(1);
    const check = checks[0];
    if (check === undefined) throw new Error("expected one check");
    expect(check).toMatchObject({
      ref: REF,
      headSha: HEAD_A,
      status: "completed",
      conclusion: "success",
      detailsUrl: comment.url,
    });
    expect(check.title.toLowerCase()).toContain("sin hallazgos");
    expect(check.summary.toLowerCase()).toContain("sin hallazgos");
    expect(check.summary.toLowerCase()).not.toContain("inconcluso");

    const runs = await selectReviewRuns(ctx.db.client);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      head_sha: HEAD_A,
      status: "completed",
      outcome: "no_findings",
      check_run_id: check.id,
    });
    expect((await selectPullRequestStates(ctx.db.client))[0]).toMatchObject({
      comment_id: comment.id,
      comment_url: comment.url,
      latest_reviewed_head_sha: HEAD_A,
    });

    expect(ctx.logEvents.length).toBeGreaterThan(0);
    expect(ctx.analyticsRecorder.events).toHaveLength(0);
    expect(ctx.analyticsRecorder.violations).toHaveLength(0);

    const forbidden = [
      ...forbiddenSecrets(),
      ...envLines,
      ...codeLines,
      "server_only_synthetic_service_role_ticket10",
    ];
    const commentCheckDump = JSON.stringify({
      commentBody: body,
      check: {
        title: check.title,
        summary: check.summary,
        detailsUrl: check.detailsUrl,
        conclusion: check.conclusion,
      },
    });
    expectNoLeaks("review comment and check", commentCheckDump, forbidden);
    expectNoLeaks("database dump", await readDatabaseDump(), forbidden);
    expectNoLeaks("captured logs", JSON.stringify(ctx.logEvents), forbidden);
    expectNoLeaks("analytics recorder", analyticsDump(), forbidden);
    expectNoLeaks("github evidence dump", githubEvidenceDump(), forbidden);
  });

  it("resolves findings on a corrective push with the same comment ID, no duplicate or reopen, and preserves earlier Checks", async () => {
    const badEnvLines = [`${ENV_KEY_NAME}=${SERVICE_SECRET}`, `${ENV_CONNECTION_NAME}=${DATABASE_URL}`];
    const badCodeLines = [`const db = "${DATABASE_URL_TLS}";`];
    ctx.github.setSnapshot(
      snapshotFor(HEAD_A, [
        { path: ".env.example", lines: badEnvLines },
        { path: "src/client.ts", lines: badCodeLines },
      ]),
    );

    const acceptedA = await ctx.enqueueWebhook({ action: "opened", headSha: HEAD_A });
    const first = await ctx.runWorkerPass();
    expect(first).toMatchObject({
      kind: "completed",
      jobId: acceptedA.jobId,
      outcome: "findings",
    });

    const commentA = ctx.github.commentsFor(REF)[0];
    if (commentA === undefined) throw new Error("expected comment after push A");
    const bodyA = commentA.body;
    expect(bodyA).toContain("Hallazgos activos: 3");
    expect(bodyA).toContain(".env.example:1");
    expect(bodyA).toContain(".env.example:2");
    expect(bodyA).toContain("src/client.ts:1");

    const checksA = ctx.github.checksFor(REF);
    expect(checksA).toHaveLength(1);
    const checkA = checksA[0];
    if (checkA === undefined) throw new Error("expected check after push A");
    const checkASnapshot = {
      id: checkA.id,
      headSha: checkA.headSha,
      status: checkA.status,
      conclusion: checkA.conclusion,
      title: checkA.title,
      summary: checkA.summary,
      detailsUrl: checkA.detailsUrl,
    };
    expect(checkA).toMatchObject({
      headSha: HEAD_A,
      status: "completed",
      conclusion: "neutral",
    });

    const envServiceFingerprint = expectedFingerprint("client:env:service-role");
    const envConnectionFingerprint = expectedFingerprint("client:env:connection-string");
    const codeConnectionFingerprint = expectedFingerprint("client:code:connection-string");
    const envServiceId = expectedFindingId(RULE_ID, ".env.example", envServiceFingerprint);
    const envConnectionId = expectedFindingId(RULE_ID, ".env.example", envConnectionFingerprint);
    const codeConnectionId = expectedFindingId(RULE_ID, "src/client.ts", codeConnectionFingerprint);

    const findingsA = await selectFindings(ctx.db.client);
    expect(findingsA).toHaveLength(3);
    expect(findingsA.every((finding) => finding.status === "open")).toBe(true);

    ctx.clock.advance(10_000);
    const safeEnvLines = [
      `NEXT_PUBLIC_SUPABASE_URL=${PUBLIC_URL}`,
      `NEXT_PUBLIC_SUPABASE_ANON_KEY=${ANON_KEY}`,
      "SUPABASE_SERVICE_ROLE_KEY=server_only_synthetic_service_role_ticket10",
      `DATABASE_URL=${DATABASE_URL}`,
    ];
    const safeCodeLines = [
      "const url = process.env.NEXT_PUBLIC_SUPABASE_URL;",
      "const service = process.env.SUPABASE_SERVICE_ROLE_KEY;",
      'const note = "safe text";',
    ];
    ctx.github.setSnapshot(
      snapshotFor(HEAD_B, [
        { path: ".env.example", lines: safeEnvLines },
        { path: "src/client.ts", lines: safeCodeLines },
      ]),
    );
    const acceptedB = await ctx.enqueueWebhook({ action: "synchronize", headSha: HEAD_B });
    const second = await ctx.runWorkerPass();
    expect(second).toMatchObject({
      kind: "completed",
      jobId: acceptedB.jobId,
      outcome: "no_findings",
    });

    const commentsB = ctx.github.commentsFor(REF);
    expect(commentsB).toHaveLength(1);
    const commentB = commentsB[0];
    if (commentB === undefined) throw new Error("expected comment after push B");
    const bodyB = commentB.body;
    expect(commentB.id).toBe(commentA.id);
    expect(bodyB).toContain(REVIEW_COMMENT_MARKER);
    expect(bodyB.toLowerCase()).toContain("sin hallazgos");
    expect(bodyB).not.toContain("Hallazgos activos:");
    expect(bodyB).not.toContain(RULE_ID);
    expect(bodyB).not.toContain(".env.example");
    expect(bodyB).not.toContain("src/client.ts");
    expect(ctx.github.commentCalls).toHaveLength(2);
    expect(ctx.github.commentCalls[1]).toMatchObject({
      existingCommentId: commentA.id,
      marker: REVIEW_COMMENT_MARKER,
    });

    const findingsB = await selectFindings(ctx.db.client);
    expect(findingsB).toHaveLength(3);
    const resolvedEnvService = findingsB.find((finding) => finding.id === envServiceId);
    const resolvedEnvConnection = findingsB.find((finding) => finding.id === envConnectionId);
    const resolvedCodeConnection = findingsB.find((finding) => finding.id === codeConnectionId);
    if (
      resolvedEnvService === undefined ||
      resolvedEnvConnection === undefined ||
      resolvedCodeConnection === undefined
    ) {
      throw new Error("expected resolved findings after push B");
    }
    for (const finding of [resolvedEnvService, resolvedEnvConnection, resolvedCodeConnection]) {
      expect(finding).toMatchObject({
        rule_id: RULE_ID,
        severity: "high",
        occurrence: 1,
        status: "resolved",
        first_seen_head_sha: HEAD_A,
        last_seen_head_sha: HEAD_A,
      });
      expect(finding.resolved_at).toBeInstanceOf(Date);
    }
    expect(resolvedEnvService).toMatchObject({
      file: ".env.example",
      line: 1,
      fingerprint_hex: envServiceFingerprint,
    });
    expect(resolvedEnvConnection).toMatchObject({
      file: ".env.example",
      line: 2,
      fingerprint_hex: envConnectionFingerprint,
    });
    expect(resolvedCodeConnection).toMatchObject({
      file: "src/client.ts",
      line: 1,
      fingerprint_hex: codeConnectionFingerprint,
    });
    const resolvedAt = resolvedEnvService.resolved_at;
    const envConnectionResolvedAt = resolvedEnvConnection.resolved_at;
    const codeConnectionResolvedAt = resolvedCodeConnection.resolved_at;

    const checksB = ctx.github.checksFor(REF);
    expect(checksB).toHaveLength(2);
    const checkB = checksB.find((check) => check.headSha === HEAD_B);
    if (checkB === undefined) throw new Error("expected check after push B");
    expect(checkB.id).not.toBe(checkA.id);
    expect(checkB).toMatchObject({
      headSha: HEAD_B,
      status: "completed",
      conclusion: "success",
      detailsUrl: commentA.url,
    });
    expect(checkB.title.toLowerCase()).toContain("sin hallazgos");
    expect(checkA).toMatchObject(checkASnapshot);

    // Reintroducing the same patterns must not reopen or duplicate resolved findings.
    ctx.clock.advance(10_000);
    ctx.github.setSnapshot(
      snapshotFor(HEAD_C, [
        { path: ".env.example", lines: badEnvLines },
        { path: "src/client.ts", lines: badCodeLines },
      ]),
    );
    const acceptedC = await ctx.enqueueWebhook({ action: "synchronize", headSha: HEAD_C });
    const third = await ctx.runWorkerPass();
    expect(third).toMatchObject({
      kind: "completed",
      jobId: acceptedC.jobId,
      outcome: "no_findings",
    });

    const commentsC = ctx.github.commentsFor(REF);
    expect(commentsC).toHaveLength(1);
    const commentC = commentsC[0];
    if (commentC === undefined) throw new Error("expected comment after push C");
    const bodyC = commentC.body;
    expect(commentC.id).toBe(commentA.id);
    expect(bodyC.toLowerCase()).toContain("sin hallazgos");
    expect(bodyC).not.toContain(RULE_ID);
    expect(bodyC).not.toContain("Hallazgos activos:");
    expect(ctx.github.commentCalls).toHaveLength(3);
    expect(ctx.github.commentCalls.slice(1).map((call) => call.existingCommentId)).toEqual([
      commentA.id,
      commentA.id,
    ]);
    expect(ctx.github.commentCalls.every((call) => call.marker === REVIEW_COMMENT_MARKER)).toBe(true);

    const findingsC = await selectFindings(ctx.db.client);
    expect(findingsC).toHaveLength(3);
    expect(findingsC.find((finding) => finding.id === envServiceId)).toMatchObject({
      status: "resolved",
      line: 1,
      first_seen_head_sha: HEAD_A,
      last_seen_head_sha: HEAD_A,
    });
    expect(findingsC.find((finding) => finding.id === envConnectionId)).toMatchObject({
      status: "resolved",
      line: 2,
      first_seen_head_sha: HEAD_A,
      last_seen_head_sha: HEAD_A,
    });
    expect(findingsC.find((finding) => finding.id === codeConnectionId)).toMatchObject({
      status: "resolved",
      line: 1,
      first_seen_head_sha: HEAD_A,
      last_seen_head_sha: HEAD_A,
    });
    expect(findingsC.find((finding) => finding.id === envServiceId)?.resolved_at?.getTime()).toBe(
      resolvedAt?.getTime(),
    );
    expect(
      findingsC.find((finding) => finding.id === envConnectionId)?.resolved_at?.getTime(),
    ).toBe(envConnectionResolvedAt?.getTime());
    expect(
      findingsC.find((finding) => finding.id === codeConnectionId)?.resolved_at?.getTime(),
    ).toBe(codeConnectionResolvedAt?.getTime());

    const checksC = ctx.github.checksFor(REF);
    expect(checksC).toHaveLength(3);
    expect(new Set(checksC.map((check) => check.id)).size).toBe(3);
    expect(new Set(checksC.map((check) => check.headSha)).size).toBe(3);
    const checkC = checksC.find((check) => check.headSha === HEAD_C);
    if (checkC === undefined) throw new Error("expected check after push C");
    expect(checkC).toMatchObject({
      status: "completed",
      conclusion: "success",
      detailsUrl: commentA.url,
    });
    expect(checkA).toMatchObject(checkASnapshot);
    expect(checkB).toMatchObject({
      id: checkB.id,
      headSha: HEAD_B,
      status: "completed",
      conclusion: "success",
      detailsUrl: commentA.url,
    });

    const runs = await selectReviewRuns(ctx.db.client);
    expect(runs).toHaveLength(3);
    expect(runs.find((run) => run.head_sha === HEAD_A)).toMatchObject({
      outcome: "findings",
      status: "completed",
      check_run_id: checkA.id,
    });
    expect(runs.find((run) => run.head_sha === HEAD_B)).toMatchObject({
      outcome: "no_findings",
      status: "completed",
      check_run_id: checkB.id,
    });
    expect(runs.find((run) => run.head_sha === HEAD_C)).toMatchObject({
      outcome: "no_findings",
      status: "completed",
      check_run_id: checkC.id,
    });
    expect((await selectPullRequestStates(ctx.db.client))[0]).toMatchObject({
      comment_id: commentA.id,
      comment_url: commentA.url,
      latest_reviewed_head_sha: HEAD_C,
    });

    expect(ctx.logEvents.length).toBeGreaterThan(0);
    expect(ctx.analyticsRecorder.events).toHaveLength(0);
    expect(ctx.analyticsRecorder.violations).toHaveLength(0);

    const forbidden = [
      ...forbiddenSecrets(),
      ...badEnvLines,
      ...badCodeLines,
      ...safeEnvLines,
      ...safeCodeLines,
      "server_only_synthetic_service_role_ticket10",
    ];
    const commentCheckDump = JSON.stringify({
      initialCommentBody: bodyA,
      updatedCommentBody: bodyB,
      reintroducedCommentBody: bodyC,
      checkA: {
        title: checkA.title,
        summary: checkA.summary,
        detailsUrl: checkA.detailsUrl,
        conclusion: checkA.conclusion,
      },
      checkB: {
        title: checkB.title,
        summary: checkB.summary,
        detailsUrl: checkB.detailsUrl,
        conclusion: checkB.conclusion,
      },
      checkC: {
        title: checkC.title,
        summary: checkC.summary,
        detailsUrl: checkC.detailsUrl,
        conclusion: checkC.conclusion,
      },
    });
    expectNoLeaks("review comments and checks", commentCheckDump, forbidden);
    expectNoLeaks("database dump", await readDatabaseDump(), forbidden);
    expectNoLeaks("captured logs", JSON.stringify(ctx.logEvents), forbidden);
    expectNoLeaks("analytics recorder", analyticsDump(), forbidden);
    expectNoLeaks("github evidence dump", githubEvidenceDump(), forbidden);
  });
});
