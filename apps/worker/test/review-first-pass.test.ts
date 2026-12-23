import { createHash, createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { handleGitHubWebhook } from "../src/application/handle-github-webhook.js";
import { processNextReviewJob } from "../src/application/process-review-job.js";
import { reconcileFindings } from "../src/domain/reconcile-findings.js";
import { REVIEW_COMMENT_MARKER } from "../src/domain/review-formatters.js";
import type {
  ObservedFinding,
  PullRequestSnapshot,
  RepoPullRequestRef,
} from "../src/domain/review-types.js";
import { FingerprintHmac } from "../src/infrastructure/fingerprint/fingerprint-hmac.js";
import { NoopAnalytics } from "../src/infrastructure/analytics/noop-analytics.js";
import type { SafeLogger, SafeLogEvent } from "../src/ports/safe-logger.js";
import { FakeGitHubGateway } from "./fakes.js";
import {
  createTestDatabase,
  selectFindings,
  selectJobs,
  selectPullRequestStates,
  selectReviewRuns,
  TestClock,
  type TestDatabase,
} from "./helpers.js";

const WEBHOOK_SECRET = "dummy-webhook-secret-ticket03";
const HMAC_SECRET = "dummy-finding-hmac-secret-ticket03";
const HEAD_SHA = "a".repeat(40);
const REF: RepoPullRequestRef = {
  installationId: 101,
  repositoryId: 202,
  repoFullName: "acme/demo",
  prNumber: 9,
};
const PR_HTML_URL = "https://github.com/acme/demo/pull/9";

interface WebhookPayloadOptions {
  readonly action?: string;
  readonly headSha?: string;
  readonly prNumber?: number;
  readonly repositoryId?: number;
  readonly installationId?: number;
  readonly extra?: Record<string, unknown>;
}

function makePayload(options: WebhookPayloadOptions = {}): Record<string, unknown> {
  return {
    action: options.action ?? "opened",
    installation: { id: options.installationId ?? 101 },
    repository: { id: options.repositoryId ?? 202, full_name: "acme/demo" },
    pull_request: {
      number: options.prNumber ?? 9,
      head: { sha: options.headSha ?? HEAD_SHA },
      html_url: PR_HTML_URL,
    },
    ...(options.extra ?? {}),
  };
}

function encodeBody(payload: unknown): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(payload));
}

function signBody(rawBody: Uint8Array): string {
  return `sha256=${createHmac("sha256", WEBHOOK_SECRET).update(rawBody).digest("hex")}`;
}

function makeSnapshot(
  files: PullRequestSnapshot["files"],
  headSha = HEAD_SHA,
  ref: RepoPullRequestRef = REF,
): PullRequestSnapshot {
  return { ref, headSha, htmlUrl: PR_HTML_URL, files };
}

function expectedFingerprint(normalized: string): string {
  return createHmac("sha256", HMAC_SECRET).update(normalized).digest("hex");
}

function expectedFindingId(
  ruleId: string,
  file: string,
  fingerprintHex: string,
  occurrence = 1,
): string {
  return createHash("sha256")
    .update(
      JSON.stringify([
        "kobudo:finding-id:v1",
        REF.repositoryId,
        REF.prNumber,
        ruleId,
        file,
        fingerprintHex,
        occurrence,
      ]),
    )
    .digest("hex");
}

function createRecorderLogger(): { readonly logger: SafeLogger; readonly events: SafeLogEvent[] } {
  const events: SafeLogEvent[] = [];
  const logger: SafeLogger = {
    log(event) {
      events.push(event);
    },
  };
  return { logger, events };
}

let testDb: TestDatabase;
let clock: TestClock;
let github: FakeGitHubGateway;
let fingerprints: FingerprintHmac;
let logger: SafeLogger;
let logEvents: SafeLogEvent[];

beforeEach(async () => {
  testDb = await createTestDatabase();
  clock = new TestClock(new Date("2026-12-23T12:00:00.000Z"));
  github = new FakeGitHubGateway();
  fingerprints = new FingerprintHmac(HMAC_SECRET);
  const recorder = createRecorderLogger();
  logger = recorder.logger;
  logEvents = recorder.events;
});

afterEach(async () => {
  await testDb.close();
});

async function enqueueWebhook(
  options: WebhookPayloadOptions = {},
): Promise<{ readonly jobId: string; readonly duplicate: boolean }> {
  const body = encodeBody(makePayload(options));
  const result = await handleGitHubWebhook(
    {
      rawBody: body,
      signatureSha256: signBody(body),
      eventName: "pull_request",
    },
    {
      webhookSecret: WEBHOOK_SECRET,
      jobs: testDb.jobs,
      clock,
    },
  );
  if (result.kind !== "accepted") throw new Error(`expected accepted, got ${result.kind}`);
  return { jobId: result.jobId, duplicate: result.duplicate };
}

async function runWorkerPass() {
  return processNextReviewJob({
    jobs: testDb.jobs,
    reviews: testDb.reviews,
    github,
    fingerprints,
    analytics: new NoopAnalytics(),
    clock,
    log: logger,
  });
}

describe("Seam 2 first review: signed webhook -> job -> worker pass -> single comment", () => {
  it("reviews an opened PR with findings, persists metadata only and publishes one comment", async () => {
    const patch = [
      "@@ -1,4 +2,6 @@",
      " const keep = 1;",
      "-const removed = eval(removedInput);",
      "+eval(userInput);",
      "+execSync(commandFromUser);",
      " context",
      "+element.innerHTML = userHtml;",
      "\\ No newline at end of file",
    ].join("\n");
    github.setSnapshot(
      makeSnapshot([
        { path: "src/auth.ts", patch },
        {
          path: "docs/guide.md",
          patch: "@@ -0,0 +1 @@\n+eval(ignoredFromMarkdown);",
        },
      ]),
    );

    const accepted = await enqueueWebhook();
    expect(accepted.duplicate).toBe(false);
    expect(github.fetchCalls).toHaveLength(0);
    expect(github.commentsFor(REF)).toHaveLength(0);
    expect(await selectJobs(testDb.client)).toHaveLength(1);

    const result = await runWorkerPass();
    expect(result.kind).toBe("completed");
    if (result.kind !== "completed") throw new Error("expected completed");
    expect(result).toMatchObject({
      kind: "completed",
      jobId: accepted.jobId,
      outcome: "findings",
    });

    expect(github.fetchCalls).toHaveLength(1);
    expect(github.fetchCalls[0]?.ref).toEqual(REF);
    expect(github.commentCalls).toHaveLength(1);
    expect(github.commentCalls[0]).toMatchObject({
      ref: REF,
      existingCommentId: null,
      marker: REVIEW_COMMENT_MARKER,
    });

    const jobs = await selectJobs(testDb.client);
    expect(jobs[0]).toMatchObject({
      id: accepted.jobId,
      status: "completed",
      attempts: 1,
      lease_owner: null,
      lease_until: null,
    });

    const runs = await selectReviewRuns(testDb.client);
    expect(runs).toHaveLength(1);
    const run = runs[0];
    if (run === undefined) throw new Error("expected review run");
    expect(run).toMatchObject({
      installation_id: REF.installationId,
      repository_id: REF.repositoryId,
      repo_full_name: REF.repoFullName,
      pr_number: REF.prNumber,
      head_sha: HEAD_SHA,
      status: "completed",
      outcome: "findings",
      check_external_id: `kobudo-review:v1:${REF.repositoryId}:${REF.prNumber}:${HEAD_SHA}`,
      failure_reason: null,
    });
    expect(run.id).toBe(result.reviewRunId);
    expect(typeof run.check_run_id).toBe("string");
    expect((run.check_run_id ?? "").length).toBeGreaterThan(0);

    const reused = await testDb.reviews.beginReviewRun({
      ref: REF,
      headSha: HEAD_SHA,
      checkExternalId: fingerprints.checkExternalId(REF, HEAD_SHA),
      now: clock.now(),
    });
    expect(reused.id).toBe(run.id);

    const comments = github.commentsFor(REF);
    expect(comments).toHaveLength(1);
    const comment = comments[0];
    if (comment === undefined) throw new Error("expected one comment");
    expect(comment.body).toContain(REVIEW_COMMENT_MARKER);
    expect(comment.body).toContain("Revisión de PR");
    expect(comment.body).toContain("Hallazgos activos: 3");
    expect(comment.body).toContain("🔴 Alta (3)");
    expect(comment.body).toContain("js-dynamic-code-execution");
    expect(comment.body).toContain("js-command-injection");
    expect(comment.body).toContain("js-unsafe-html-sink");
    expect(comment.body).toContain("src/auth.ts:3");
    expect(comment.body).toContain("src/auth.ts:4");
    expect(comment.body).toContain("src/auth.ts:6");
    expect(comment.body).toContain("Explicación");
    expect(comment.body).toContain("Impacto");
    for (const forbidden of [
      "userInput",
      "commandFromUser",
      "userHtml",
      "ignoredFromMarkdown",
      "eval:call",
      "child_process.execSync:dynamic-command",
      "innerHTML:dynamic-value",
      "@@",
      "Abrir PR",
      "Apply suggestion",
      "Copiar",
      "feedback",
    ]) {
      expect(comment.body).not.toContain(forbidden);
    }

    const states = await selectPullRequestStates(testDb.client);
    expect(states).toHaveLength(1);
    expect(states[0]).toMatchObject({
      installation_id: REF.installationId,
      repository_id: REF.repositoryId,
      repo_full_name: REF.repoFullName,
      pr_number: REF.prNumber,
      comment_id: comment.id,
      comment_url: comment.url,
      latest_reviewed_head_sha: HEAD_SHA,
    });

    const findings = await selectFindings(testDb.client);
    expect(findings).toHaveLength(3);
    const expectedByLine = new Map<
      number,
      { readonly ruleId: string; readonly normalized: string }
    >([
      [3, { ruleId: "js-dynamic-code-execution", normalized: "eval:call" }],
      [
        4,
        {
          ruleId: "js-command-injection",
          normalized: "child_process.execSync:dynamic-command",
        },
      ],
      [6, { ruleId: "js-unsafe-html-sink", normalized: "innerHTML:dynamic-value" }],
    ]);
    for (const finding of findings) {
      const expected = expectedByLine.get(finding.line);
      if (expected === undefined) throw new Error(`unexpected line ${finding.line}`);
      const fingerprintHex = expectedFingerprint(expected.normalized);
      expect(finding).toMatchObject({
        id: expectedFindingId(expected.ruleId, "src/auth.ts", fingerprintHex),
        installation_id: REF.installationId,
        repository_id: REF.repositoryId,
        repo_full_name: REF.repoFullName,
        pr_number: REF.prNumber,
        rule_id: expected.ruleId,
        file: "src/auth.ts",
        severity: "high",
        fingerprint_hex: fingerprintHex,
        occurrence: 1,
        status: "open",
        first_seen_head_sha: HEAD_SHA,
        last_seen_head_sha: HEAD_SHA,
        resolved_at: null,
      });
    }
    expect(new Set(findings.map((finding) => finding.id)).size).toBe(3);
  });

  it("publishes a brief sin hallazgos comment when the current diff has no findings", async () => {
    github.setSnapshot(
      makeSnapshot(
        [
          {
            path: "src/safe.ts",
            patch: [
              "@@ -1,4 +2,4 @@",
              " const keep = 1;",
              "-const removed = eval(removedInput);",
              '+const safeValue = "literal";',
              " context",
              "+// eval(commentedOut);",
              "+const text = \"exec(cmd)\";",
            ].join("\n"),
          },
          {
            path: "docs/notes.md",
            patch: "@@ -0,0 +1 @@\n+eval(ignoredExtension);",
          },
          {
            path: "scripts/tool.py",
            patch: "@@ -0,0 +1 @@\n+exec(command);",
          },
          {
            path: "src/binary.ts",
            patch: null,
          },
        ],
        "b".repeat(40),
      ),
    );

    await enqueueWebhook({ headSha: "b".repeat(40) });
    const result = await runWorkerPass();
    expect(result).toMatchObject({ kind: "completed", outcome: "no_findings" });

    expect(await selectFindings(testDb.client)).toHaveLength(0);
    const runs = await selectReviewRuns(testDb.client);
    expect(runs[0]).toMatchObject({
      status: "completed",
      outcome: "no_findings",
      head_sha: "b".repeat(40),
    });

    const comments = github.commentsFor(REF);
    expect(comments).toHaveLength(1);
    const body = comments[0]?.body ?? "";
    expect(body).toContain(REVIEW_COMMENT_MARKER);
    expect(body).toContain("Revisión de PR");
    expect(body).toContain("sin hallazgos");
    expect(body.length).toBeLessThan(400);
    expect(body).not.toContain("removedInput");
    expect(body).not.toContain("ignoredExtension");
    expect(body).not.toContain("exec(command)");

    const states = await selectPullRequestStates(testDb.client);
    expect(states[0]?.latest_reviewed_head_sha).toBe("b".repeat(40));
  });

  it("updates the existing comment found by marker when no persisted comment id exists", async () => {
    const seeded = github.seedComment({
      ref: REF,
      id: "777",
      body: `${REVIEW_COMMENT_MARKER}\n<!-- stale body -->`,
    });
    github.setSnapshot(
      makeSnapshot([
        {
          path: "src/auth.ts",
          patch: "@@ -0,0 +1 @@\n+eval(userInput);",
        },
      ]),
    );

    await enqueueWebhook();
    const result = await runWorkerPass();
    expect(result).toMatchObject({ kind: "completed", outcome: "findings" });

    expect(github.commentCalls).toHaveLength(1);
    expect(github.commentCalls[0]).toMatchObject({
      ref: REF,
      existingCommentId: null,
      marker: REVIEW_COMMENT_MARKER,
    });
    expect(github.comments.size).toBe(1);
    expect(github.commentsFor(REF)).toHaveLength(1);
    expect(github.comments.get("777")?.body).toContain("src/auth.ts:1");
    expect(github.comments.get("777")?.body).not.toContain("stale body");

    const states = await selectPullRequestStates(testDb.client);
    expect(states[0]?.comment_id).toBe(seeded.id);
    expect(states[0]?.comment_url).toBe(seeded.url);
  });

  it("keeps resolved findings terminal in domain reconciliation and store updates", async () => {
    const fingerprintHex = expectedFingerprint("eval:call");
    const identity = {
      repositoryId: REF.repositoryId,
      prNumber: REF.prNumber,
      ruleId: "js-dynamic-code-execution" as const,
      file: "src/legacy.ts",
      fingerprintHex,
      occurrence: 1,
    };
    const observed: ObservedFinding = {
      id: expectedFindingId("js-dynamic-code-execution", "src/legacy.ts", fingerprintHex),
      identity,
      ruleId: "js-dynamic-code-execution",
      severity: "high",
      title: "Ejecución dinámica de código",
      file: "src/legacy.ts",
      line: 10,
      explanation: "Explicación de prueba.",
      impact: "Impacto de prueba.",
    };

    const run = await testDb.reviews.beginReviewRun({
      ref: REF,
      headSha: HEAD_SHA,
      checkExternalId: fingerprints.checkExternalId(REF, HEAD_SHA),
      now: clock.now(),
    });
    await testDb.reviews.applyReconcilePlan({
      ref: REF,
      runId: run.id,
      headSha: HEAD_SHA,
      plan: {
        create: [observed],
        keep: [],
        resolve: [],
        ignoreResolved: [],
        activeForComment: [observed],
      },
      now: clock.now(),
    });
    let stored = await testDb.reviews.listFindings(REF);
    expect(stored).toHaveLength(1);
    expect(stored[0]?.status).toBe("open");

    await testDb.reviews.applyReconcilePlan({
      ref: REF,
      runId: run.id,
      headSha: "c".repeat(40),
      plan: {
        create: [],
        keep: [],
        resolve: [observed.id],
        ignoreResolved: [],
        activeForComment: [],
      },
      now: clock.now(),
    });
    stored = await testDb.reviews.listFindings(REF);
    expect(stored[0]).toMatchObject({ status: "resolved" });
    const resolvedAt = stored[0]?.resolvedAt;
    expect(resolvedAt).toBeInstanceOf(Date);

    const plan = reconcileFindings({
      existing: stored,
      observed: [{ ...observed, line: 99 }],
      headSha: "c".repeat(40),
    });
    expect(plan).toEqual({
      create: [],
      keep: [],
      resolve: [],
      ignoreResolved: [observed.id],
      activeForComment: [],
    });

    await testDb.reviews.applyReconcilePlan({
      ref: REF,
      runId: run.id,
      headSha: "c".repeat(40),
      plan: {
        create: [{ ...observed, line: 99 }],
        keep: [{ id: observed.id, line: 99, severity: "low" }],
        resolve: [],
        ignoreResolved: [observed.id],
        activeForComment: [],
      },
      now: new Date(clock.now().getTime() + 60_000),
    });
    stored = await testDb.reviews.listFindings(REF);
    expect(stored[0]).toMatchObject({
      status: "resolved",
      line: 10,
      severity: "high",
    });
    expect(stored[0]?.resolvedAt?.getTime()).toBe(resolvedAt?.getTime());
  });

  it("leaves no code, diff, normalized pattern, token, secret or comment body in DB, logs or gateway recorder", async () => {
    const rawCodeSentinel = "eval(userControlledSecretToken)";
    const diffSentinel = `@@ -0,0 +1 @@\n+${rawCodeSentinel}`;
    const tokenSentinel = "ghs_ticket03_token_sentinel";
    const normalizedSentinel = "eval:call";

    github.setSnapshot(
      makeSnapshot([
        {
          path: "src/auth.ts",
          patch: diffSentinel,
        },
      ]),
    );

    await enqueueWebhook({
      extra: {
        token: tokenSentinel,
        diff: diffSentinel,
        code: rawCodeSentinel,
        pull_request_body: rawCodeSentinel,
      },
    });
    const result = await runWorkerPass();
    expect(result.kind).toBe("completed");

    const comment = github.commentsFor(REF)[0];
    if (comment === undefined) throw new Error("expected comment");
    const commentBody = comment.body;

    const tables = await Promise.all([
      testDb.client.query("SELECT * FROM jobs"),
      testDb.client.query("SELECT * FROM review_runs"),
      testDb.client.query("SELECT * FROM pull_request_states"),
      testDb.client.query("SELECT * FROM findings"),
    ]);
    const databaseDump = JSON.stringify(tables.map((result) => result.rows));
    const logDump = JSON.stringify(logEvents);
    const gatewayRecorderDump = JSON.stringify({
      fetch: github.fetchCalls,
      comment: github.commentCalls,
      check: github.checkCalls,
      checks: [...github.checks.values()],
    });

    for (const forbidden of [
      rawCodeSentinel,
      diffSentinel,
      normalizedSentinel,
      tokenSentinel,
      WEBHOOK_SECRET,
      HMAC_SECRET,
      commentBody,
    ]) {
      expect(databaseDump).not.toContain(forbidden);
      expect(logDump).not.toContain(forbidden);
      expect(gatewayRecorderDump).not.toContain(forbidden);
    }

    const columns = await testDb.client.query<{ table_name: string; column_name: string }>(
      "SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name IN ('jobs', 'review_runs', 'pull_request_states', 'findings') ORDER BY table_name, ordinal_position",
    );
    const tableNames = [...new Set(columns.rows.map((row) => row.table_name))].sort();
    expect(tableNames).toEqual(["findings", "jobs", "pull_request_states", "review_runs"]);
    const forbiddenColumns = new Set([
      "code",
      "diff",
      "patch",
      "body",
      "comment_body",
      "prompt",
      "prompts",
      "token",
      "access_token",
      "secret",
      "hmac_secret",
      "normalized_pattern",
      "normalizedpattern",
    ]);
    for (const row of columns.rows) {
      expect(forbiddenColumns.has(row.column_name)).toBe(false);
    }
  });
});
