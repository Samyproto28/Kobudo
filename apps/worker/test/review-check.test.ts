import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { handleGitHubWebhook } from "../src/application/handle-github-webhook.js";
import { processNextReviewJob } from "../src/application/process-review-job.js";
import { SafeAppError } from "../src/domain/error-codes.js";
import type { PullRequestSnapshot, RepoPullRequestRef } from "../src/domain/review-types.js";
import { FingerprintHmac } from "../src/infrastructure/fingerprint/fingerprint-hmac.js";
import { NoopAnalytics } from "../src/infrastructure/analytics/noop-analytics.js";
import type { SafeLogger, SafeLogEvent } from "../src/ports/safe-logger.js";
import { FakeGitHubGateway } from "./fakes.js";
import {
  createTestDatabase,
  selectFindings,
  selectJobs,
  selectReviewRuns,
  TestClock,
  type TestDatabase,
} from "./helpers.js";

const WEBHOOK_SECRET = "dummy-webhook-secret-check";
const HMAC_SECRET = "dummy-finding-hmac-secret-check";
const HEAD_SHA = "a".repeat(40);
const REF: RepoPullRequestRef = {
  installationId: 101,
  repositoryId: 202,
  repoFullName: "acme/demo",
  prNumber: 9,
};
const PR_HTML_URL = "https://github.com/acme/demo/pull/9";

function makePayload(options: { readonly headSha?: string } = {}): Record<string, unknown> {
  return {
    action: "opened",
    installation: { id: REF.installationId },
    repository: { id: REF.repositoryId, full_name: REF.repoFullName },
    pull_request: {
      number: REF.prNumber,
      head: { sha: options.headSha ?? HEAD_SHA },
      html_url: PR_HTML_URL,
    },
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
): PullRequestSnapshot {
  return { ref: REF, headSha, htmlUrl: PR_HTML_URL, files };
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
  options: { readonly headSha?: string } = {},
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

describe("Seam 2 Kobudo Check result per PR head SHA", () => {
  it("publishes an in_progress Check and completes it neutral with findings summary and comment link", async () => {
    github.setSnapshot(
      makeSnapshot([
        {
          path: "src/auth.ts",
          patch: "@@ -0,0 +1,3 @@\n+eval(userInput);\n+execSync(commandFromUser);\n+element.innerHTML = userHtml;",
        },
      ]),
    );

    const accepted = await enqueueWebhook();
    const result = await runWorkerPass();
    expect(result).toMatchObject({
      kind: "completed",
      jobId: accepted.jobId,
      outcome: "findings",
    });

    const comments = github.commentsFor(REF);
    expect(comments).toHaveLength(1);
    const comment = comments[0];
    if (comment === undefined) throw new Error("expected one comment");

    const checks = github.checksFor(REF);
    expect(checks).toHaveLength(1);
    const check = checks[0];
    if (check === undefined) throw new Error("expected one check");

    const runs = await selectReviewRuns(testDb.client);
    expect(runs).toHaveLength(1);
    const run = runs[0];
    if (run === undefined) throw new Error("expected one review run");
    expect(run.check_run_id).toBe(check.id);
    expect(run.check_external_id).toBe(
      `kobudo-review:v1:${REF.repositoryId}:${REF.prNumber}:${HEAD_SHA}`,
    );
    expect(run.status).toBe("completed");
    expect(run.outcome).toBe("findings");
    expect(run.failure_reason).toBeNull();

    expect(github.checkCalls).toHaveLength(2);
    const progressCall = github.checkCalls[0];
    const finalCall = github.checkCalls[1];
    if (progressCall === undefined || finalCall === undefined) {
      throw new Error("expected progress and final check calls");
    }

    expect(progressCall).toMatchObject({
      ref: REF,
      headSha: HEAD_SHA,
      checkExternalId: run.check_external_id,
      existingCheckRunId: null,
      status: "in_progress",
      conclusion: null,
      detailsUrl: PR_HTML_URL,
    });
    expect(progressCall.title.length).toBeGreaterThan(0);
    expect(progressCall.summary.length).toBeGreaterThan(0);
    expect(progressCall.title).not.toContain("sin hallazgos");

    expect(finalCall).toMatchObject({
      ref: REF,
      headSha: HEAD_SHA,
      checkExternalId: run.check_external_id,
      existingCheckRunId: check.id,
      status: "completed",
      conclusion: "neutral",
      detailsUrl: comment.url,
    });
    expect(finalCall.title).toContain("hallazgos");
    expect(finalCall.title).not.toContain("sin hallazgos");
    expect(finalCall.summary).toContain("3");
    expect(finalCall.summary).toContain("Alta 3");
    expect(finalCall.summary).toContain("Media 0");
    expect(finalCall.summary).toContain("Baja 0");
    expect(finalCall.summary).toContain("1 archivo revisado");
    expect(finalCall.summary.toLowerCase()).not.toContain("seguro");
    expect(finalCall.summary.toLowerCase()).not.toContain("fix");

    expect(check).toMatchObject({
      id: check.id,
      ref: REF,
      headSha: HEAD_SHA,
      externalId: run.check_external_id,
      status: "completed",
      conclusion: "neutral",
      title: finalCall.title,
      summary: finalCall.summary,
      detailsUrl: comment.url,
    });
    expect(() => JSON.parse(check.summary)).toThrow();
    expect(() => JSON.parse(check.title)).toThrow();
    expect(JSON.stringify(check)).not.toContain("actions");
    expect(JSON.stringify(check)).not.toContain("output");
  });

  it("completes the Check with success and sin hallazgos when the PR diff has no findings", async () => {
    github.setSnapshot(
      makeSnapshot([
        {
          path: "src/safe.ts",
          patch: "@@ -0,0 +1,2 @@\n+const safeValue = \"literal\";\n+// eval(commentedOut);",
        },
        { path: "docs/guide.md", patch: "@@ -0,0 +1 @@\n+eval(ignoredMarkdown);" },
      ]),
    );

    const accepted = await enqueueWebhook();
    const result = await runWorkerPass();
    expect(result).toMatchObject({
      kind: "completed",
      jobId: accepted.jobId,
      outcome: "no_findings",
    });

    const comment = github.commentsFor(REF)[0];
    if (comment === undefined) throw new Error("expected one comment");
    const checks = github.checksFor(REF);
    expect(checks).toHaveLength(1);
    const check = checks[0];
    if (check === undefined) throw new Error("expected one check");

    const run = (await selectReviewRuns(testDb.client))[0];
    if (run === undefined) throw new Error("expected one review run");
    expect(run).toMatchObject({
      status: "completed",
      outcome: "no_findings",
      check_run_id: check.id,
      failure_reason: null,
    });

    expect(github.checkCalls).toHaveLength(2);
    const progressCall = github.checkCalls[0];
    const finalCall = github.checkCalls[1];
    if (progressCall === undefined || finalCall === undefined) {
      throw new Error("expected progress and final check calls");
    }
    expect(progressCall).toMatchObject({
      existingCheckRunId: null,
      status: "in_progress",
      conclusion: null,
      detailsUrl: PR_HTML_URL,
    });
    expect(finalCall).toMatchObject({
      existingCheckRunId: check.id,
      status: "completed",
      conclusion: "success",
      detailsUrl: comment.url,
    });
    expect(finalCall.title.toLowerCase()).toContain("sin hallazgos");
    expect(finalCall.summary.toLowerCase()).toContain("sin hallazgos");
    expect(finalCall.summary).toContain("2 archivos revisados");
    expect(finalCall.summary).not.toContain("Inconcluso");
    expect(finalCall.title).not.toContain("Inconcluso");
    expect(check).toMatchObject({
      status: "completed",
      conclusion: "success",
      detailsUrl: comment.url,
      title: finalCall.title,
      summary: finalCall.summary,
    });
    expect(github.commentCalls).toHaveLength(1);
  });

  it("leaves the Check inconcluso with a visible mapped reason on a permanent failure before the review starts", async () => {
    github.setSnapshot(
      makeSnapshot([
        { path: "src/auth.ts", patch: "@@ -0,0 +1 @@\n+eval(userInput);" },
      ]),
    );
    const rawFailure = "github_not_found";
    github.setFetchFailure(new SafeAppError("github_not_found", "permanent"));

    const accepted = await enqueueWebhook();
    const result = await runWorkerPass();
    expect(result.kind).toBe("inconclusive");
    if (result.kind !== "inconclusive") throw new Error("expected inconclusive");
    expect(result.jobId).toBe(accepted.jobId);
    expect(result.reason.length).toBeGreaterThan(0);
    expect(result.reason).not.toBe(rawFailure);
    expect(result.reason).toContain("GitHub");

    const jobs = await selectJobs(testDb.client);
    expect(jobs[0]).toMatchObject({
      id: accepted.jobId,
      status: "failed",
      attempts: 1,
      lease_owner: null,
      lease_until: null,
      last_error_code: "github_not_found",
    });

    const runs = await selectReviewRuns(testDb.client);
    expect(runs).toHaveLength(1);
    const run = runs[0];
    if (run === undefined) throw new Error("expected one review run");
    expect(run).toMatchObject({
      id: result.reviewRunId,
      status: "inconclusive",
      outcome: null,
      failure_reason: result.reason,
      head_sha: HEAD_SHA,
      check_external_id: `kobudo-review:v1:${REF.repositoryId}:${REF.prNumber}:${HEAD_SHA}`,
    });
    expect(run.check_run_id).not.toBeNull();
    expect(run.finished_at).toBeInstanceOf(Date);

    expect(github.commentsFor(REF)).toHaveLength(0);
    expect(await selectFindings(testDb.client)).toHaveLength(0);
    const checks = github.checksFor(REF);
    expect(checks).toHaveLength(1);
    const check = checks[0];
    if (check === undefined) throw new Error("expected one check");
    expect(run.check_run_id).toBe(check.id);
    expect(check).toMatchObject({
      id: check.id,
      ref: REF,
      headSha: HEAD_SHA,
      externalId: run.check_external_id,
      status: "completed",
      conclusion: "neutral",
      title: "Inconcluso",
      detailsUrl: PR_HTML_URL,
    });
    expect(check.summary).toContain(result.reason);
    expect(check.summary.toLowerCase()).not.toContain("sin hallazgos");
    expect(check.title.toLowerCase()).not.toContain("sin hallazgos");

    expect(github.checkCalls).toHaveLength(1);
    const call = github.checkCalls[0];
    if (call === undefined) throw new Error("expected one check call");
    expect(call).toMatchObject({
      ref: REF,
      headSha: HEAD_SHA,
      checkExternalId: run.check_external_id,
      existingCheckRunId: null,
      status: "completed",
      conclusion: "neutral",
      title: "Inconcluso",
      detailsUrl: PR_HTML_URL,
    });
    expect(call.summary).toContain(result.reason);

    expect(logEvents.some((event) => event.event === "job_failed")).toBe(true);
    expect(logEvents.some((event) => event.event === "job_completed")).toBe(false);
    const logDump = JSON.stringify(logEvents);
    expect(logDump).not.toContain("userInput");
  });

  it("updates the same Check and comment when the same head SHA job is processed again", async () => {
    github.setSnapshot(
      makeSnapshot([
        { path: "src/auth.ts", patch: "@@ -0,0 +1 @@\n+eval(userInput);" },
      ]),
    );

    const accepted = await enqueueWebhook();
    const first = await runWorkerPass();
    expect(first).toMatchObject({ kind: "completed", outcome: "findings" });

    const firstChecks = github.checksFor(REF);
    expect(firstChecks).toHaveLength(1);
    const checkId = firstChecks[0]?.id;
    if (checkId === undefined) throw new Error("expected check id");
    const commentId = github.commentsFor(REF)[0]?.id;
    if (commentId === undefined) throw new Error("expected comment id");
    const firstRun = (await selectReviewRuns(testDb.client))[0];
    if (firstRun === undefined) throw new Error("expected review run");
    expect(firstRun.check_run_id).toBe(checkId);
    const findingIds = (await selectFindings(testDb.client)).map((finding) => finding.id);
    expect(github.checkCalls).toHaveLength(2);

    await testDb.client.query(
      "UPDATE jobs SET status = 'pending', lease_owner = NULL, lease_until = NULL WHERE id = $1",
      [accepted.jobId],
    );

    const second = await runWorkerPass();
    expect(second).toMatchObject({
      kind: "completed",
      jobId: accepted.jobId,
      reviewRunId: firstRun.id,
      outcome: "findings",
    });

    const runs = await selectReviewRuns(testDb.client);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ id: firstRun.id, check_run_id: checkId });

    const checks = github.checksFor(REF);
    expect(checks).toHaveLength(1);
    expect(checks[0]).toMatchObject({ id: checkId, status: "completed", conclusion: "neutral" });

    const comments = github.commentsFor(REF);
    expect(comments).toHaveLength(1);
    expect(comments[0]?.id).toBe(commentId);

    expect(github.checkCalls).toHaveLength(4);
    const secondPassCalls = github.checkCalls.slice(2);
    for (const call of secondPassCalls) {
      expect(call).toMatchObject({
        ref: REF,
        headSha: HEAD_SHA,
        checkExternalId: firstRun.check_external_id,
        existingCheckRunId: checkId,
      });
    }
    expect(secondPassCalls[0]?.status).toBe("in_progress");
    expect(secondPassCalls[1]).toMatchObject({
      status: "completed",
      conclusion: "neutral",
      detailsUrl: comments[0]?.url,
    });

    const finalFindings = await selectFindings(testDb.client);
    expect(finalFindings.map((finding) => finding.id)).toEqual(findingIds);
    const jobs = await selectJobs(testDb.client);
    expect(jobs[0]).toMatchObject({ id: accepted.jobId, status: "completed", attempts: 2 });
  });

  it("reuses the existing Check by external_id when the persisted check id is missing", async () => {
    github.setSnapshot(
      makeSnapshot([
        { path: "src/auth.ts", patch: "@@ -0,0 +1 @@\n+eval(userInput);" },
      ]),
    );

    const accepted = await enqueueWebhook();
    const first = await runWorkerPass();
    expect(first).toMatchObject({ kind: "completed", outcome: "findings" });
    const checkId = github.checksFor(REF)[0]?.id;
    if (checkId === undefined) throw new Error("expected check id");

    await testDb.client.query("UPDATE review_runs SET check_run_id = NULL");
    await testDb.client.query(
      "UPDATE jobs SET status = 'pending', lease_owner = NULL, lease_until = NULL WHERE id = $1",
      [accepted.jobId],
    );

    const second = await runWorkerPass();
    expect(second).toMatchObject({ kind: "completed", outcome: "findings" });

    const checks = github.checksFor(REF);
    expect(checks).toHaveLength(1);
    expect(checks[0]?.id).toBe(checkId);
    const runs = await selectReviewRuns(testDb.client);
    expect(runs).toHaveLength(1);
    expect(runs[0]?.check_run_id).toBe(checkId);
    expect(github.checkCalls).toHaveLength(4);
    expect(github.checkCalls[2]).toMatchObject({
      existingCheckRunId: null,
      headSha: HEAD_SHA,
      checkExternalId: runs[0]?.check_external_id,
    });
    expect(github.checkCalls[3]).toMatchObject({
      existingCheckRunId: checkId,
      status: "completed",
      conclusion: "neutral",
    });
  });

  it("updates the in_progress Check to inconcluso when a permanent failure happens after the review starts", async () => {
    github.setSnapshot(
      makeSnapshot([
        { path: "src/auth.ts", patch: "@@ -0,0 +1 @@\n+eval(userInput);" },
      ]),
    );
    github.setCommentFailure(new SafeAppError("github_auth_failed", "permanent"));

    const accepted = await enqueueWebhook();
    const result = await runWorkerPass();
    expect(result.kind).toBe("inconclusive");
    if (result.kind !== "inconclusive") throw new Error("expected inconclusive");
    expect(result.reason).toContain("GitHub");

    const runs = await selectReviewRuns(testDb.client);
    expect(runs).toHaveLength(1);
    const run = runs[0];
    if (run === undefined) throw new Error("expected one review run");
    expect(run).toMatchObject({
      id: result.reviewRunId,
      status: "inconclusive",
      outcome: null,
      failure_reason: result.reason,
    });
    expect(run.finished_at).toBeInstanceOf(Date);

    const checks = github.checksFor(REF);
    expect(checks).toHaveLength(1);
    const check = checks[0];
    if (check === undefined) throw new Error("expected one check");
    expect(run.check_run_id).toBe(check.id);
    expect(check).toMatchObject({
      id: check.id,
      status: "completed",
      conclusion: "neutral",
      title: "Inconcluso",
      detailsUrl: PR_HTML_URL,
    });
    expect(check.summary).toContain(result.reason);
    expect(check.summary.toLowerCase()).not.toContain("sin hallazgos");

    expect(github.checkCalls).toHaveLength(2);
    expect(github.checkCalls[0]).toMatchObject({
      existingCheckRunId: null,
      status: "in_progress",
    });
    expect(github.checkCalls[1]).toMatchObject({
      existingCheckRunId: check.id,
      status: "completed",
      conclusion: "neutral",
      title: "Inconcluso",
    });
    expect(github.commentsFor(REF)).toHaveLength(0);

    const jobs = await selectJobs(testDb.client);
    expect(jobs[0]).toMatchObject({
      id: accepted.jobId,
      status: "failed",
      last_error_code: "github_auth_failed",
    });
  });
});
