import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SafeAppError } from "../src/domain/error-codes.js";
import { REVIEW_COMMENT_MARKER } from "../src/domain/review-formatters.js";
import {
  createSeam2Context,
  HEAD_A,
  makeSnapshot,
  PR_HTML_URL,
  REF,
  type Seam2Context,
} from "./seam2-support.js";
import {
  selectFindings,
  selectPullRequestStates,
  selectReviewRuns,
} from "./helpers.js";

let ctx: Seam2Context;
let testDb: Seam2Context["db"];
let clock: Seam2Context["clock"];
let github: Seam2Context["github"];
let logEvents: Seam2Context["logEvents"];
let enqueueWebhook: Seam2Context["enqueueWebhook"];
let runWorkerPass: Seam2Context["runWorkerPass"];
let jobRow: Seam2Context["jobRow"];

beforeEach(async () => {
  ctx = await createSeam2Context();
  testDb = ctx.db;
  clock = ctx.clock;
  github = ctx.github;
  logEvents = ctx.logEvents;
  enqueueWebhook = ctx.enqueueWebhook;
  runWorkerPass = ctx.runWorkerPass;
  jobRow = ctx.jobRow;
});

afterEach(async () => {
  await ctx.close();
});

describe("Seam 2 worker retries, lease recovery and crash idempotency", () => {
  it("retries transient failures with exponential backoff and completes after a later success", async () => {
    github.setSnapshot(
      makeSnapshot(
        [
          {
            path: "src/auth.ts",
            patch: "@@ -0,0 +1 @@\n+eval(userInput);",
          },
        ],
        HEAD_A,
      ),
    );
    const accepted = await enqueueWebhook({ action: "opened", headSha: HEAD_A });
    const t0 = clock.now();
    github.setFetchFailure(new SafeAppError("github_unavailable", "transient"));

    const first = await runWorkerPass();
    expect(first).toEqual({ kind: "retried", jobId: accepted.jobId });
    expect(await jobRow(accepted.jobId)).toMatchObject({
      status: "pending",
      attempts: 1,
      lease_owner: null,
      lease_until: null,
      last_error_code: "github_unavailable",
    });
    expect((await jobRow(accepted.jobId)).available_at.getTime()).toBe(t0.getTime() + 1_000);
    expect(await selectReviewRuns(testDb.client)).toHaveLength(0);
    expect(await selectFindings(testDb.client)).toHaveLength(0);
    expect(github.commentsFor(REF)).toHaveLength(0);
    expect(github.checksFor(REF)).toHaveLength(0);
    expect(logEvents).toContainEqual({
      event: "job_retry_scheduled",
      jobId: accepted.jobId,
      errorCode: "github_unavailable",
    });
    expect(logEvents.some((event) => event.event === "job_completed")).toBe(false);

    clock.set(new Date(t0.getTime() + 999));
    expect(await runWorkerPass()).toEqual({ kind: "idle" });

    clock.set(new Date(t0.getTime() + 1_000));
    const second = await runWorkerPass();
    expect(second).toEqual({ kind: "retried", jobId: accepted.jobId });
    expect(await jobRow(accepted.jobId)).toMatchObject({
      status: "pending",
      attempts: 2,
      last_error_code: "github_unavailable",
    });
    expect((await jobRow(accepted.jobId)).available_at.getTime()).toBe(t0.getTime() + 3_000);

    clock.set(new Date(t0.getTime() + 2_999));
    expect(await runWorkerPass()).toEqual({ kind: "idle" });

    clock.set(new Date(t0.getTime() + 3_000));
    github.setFetchFailure(null);
    const third = await runWorkerPass();
    expect(third).toMatchObject({
      kind: "completed",
      jobId: accepted.jobId,
      outcome: "findings",
    });

    expect(await jobRow(accepted.jobId)).toMatchObject({
      status: "completed",
      attempts: 3,
      lease_owner: null,
      lease_until: null,
      last_error_code: null,
    });
    const runs = await selectReviewRuns(testDb.client);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      status: "completed",
      outcome: "findings",
      failure_reason: null,
    });
    expect(github.commentsFor(REF)).toHaveLength(1);
    const checks = github.checksFor(REF);
    expect(checks).toHaveLength(1);
    expect(checks[0]).toMatchObject({ status: "completed", conclusion: "neutral" });
    expect(checks[0]?.summary.toLowerCase()).not.toContain("inconcluso");
    expect(await selectFindings(testDb.client)).toHaveLength(1);
    expect(logEvents.filter((event) => event.event === "job_retry_scheduled")).toHaveLength(2);
    expect(logEvents.some((event) => event.event === "job_completed")).toBe(true);
  });

  it("recovers an expired lease with a new worker owner and completes the job", async () => {
    github.setSnapshot(
      makeSnapshot(
        [{ path: "src/safe.ts", patch: '@@ -0,0 +1 @@\n+const safeValue = "literal";' }],
        HEAD_A,
      ),
    );
    const accepted = await enqueueWebhook({ action: "opened", headSha: HEAD_A });
    const t0 = clock.now();
    const crashed = await testDb.jobs.claimNext({
      owner: "crashed-worker",
      now: t0,
      leaseMs: 1_000,
    });
    expect(crashed?.id).toBe(accepted.jobId);
    expect(crashed?.attempts).toBe(1);
    expect(await jobRow(accepted.jobId)).toMatchObject({
      status: "leased",
      attempts: 1,
      lease_owner: "crashed-worker",
      lease_until: new Date(t0.getTime() + 1_000),
    });

    const beforeExpiry = await testDb.jobs.claimNext({
      owner: "recovery-worker",
      now: new Date(t0.getTime() + 999),
      leaseMs: 1_000,
    });
    expect(beforeExpiry).toBeNull();

    clock.set(new Date(t0.getTime() + 1_000));
    const result = await runWorkerPass("recovery-worker");
    expect(result).toMatchObject({
      kind: "completed",
      jobId: accepted.jobId,
      outcome: "no_findings",
    });
    expect(await jobRow(accepted.jobId)).toMatchObject({
      status: "completed",
      attempts: 2,
      lease_owner: null,
      lease_until: null,
    });
    expect(await selectReviewRuns(testDb.client)).toHaveLength(1);
    expect(github.checksFor(REF)).toHaveLength(1);
    expect(logEvents).toContainEqual({
      event: "job_claimed",
      jobId: accepted.jobId,
    });
  });

  it("ignores settlement attempts from a stale owner after another worker reclaimed the lease", async () => {
    const accepted = await enqueueWebhook({ action: "opened", headSha: HEAD_A });
    const t0 = clock.now();
    const firstClaim = await testDb.jobs.claimNext({
      owner: "worker-a",
      now: t0,
      leaseMs: 1_000,
    });
    expect(firstClaim?.id).toBe(accepted.jobId);
    const reclaimedAt = new Date(t0.getTime() + 1_000);
    const secondClaim = await testDb.jobs.claimNext({
      owner: "worker-b",
      now: reclaimedAt,
      leaseMs: 5_000,
    });
    expect(secondClaim).toMatchObject({ id: accepted.jobId, attempts: 2 });
    expect(await jobRow(accepted.jobId)).toMatchObject({
      status: "leased",
      attempts: 2,
      lease_owner: "worker-b",
      lease_until: new Date(t0.getTime() + 6_000),
    });

    await testDb.jobs.complete(accepted.jobId, new Date(t0.getTime() + 2_000), "worker-a");
    await testDb.jobs.scheduleRetry({
      jobId: accepted.jobId,
      availableAt: new Date(t0.getTime() + 3_000),
      errorCode: "github_unavailable",
      owner: "worker-a",
    });
    await testDb.jobs.markFailed({
      jobId: accepted.jobId,
      now: new Date(t0.getTime() + 4_000),
      errorCode: "github_unavailable",
      owner: "worker-a",
    });

    const row = await jobRow(accepted.jobId);
    expect(row).toMatchObject({
      status: "leased",
      attempts: 2,
      lease_owner: "worker-b",
      last_error_code: null,
    });
    expect(row.lease_until?.getTime()).toBe(t0.getTime() + 6_000);
  });

  it("does not let a worker complete a job reclaimed by another owner mid-pass", async () => {
    github.setSnapshot(
      makeSnapshot(
        [{ path: "src/safe.ts", patch: '@@ -0,0 +1 @@\n+const safeValue = "literal";' }],
        HEAD_A,
      ),
    );
    const accepted = await enqueueWebhook({ action: "opened", headSha: HEAD_A });
    const t0 = clock.now();
    const originalFetch = github.fetchPullRequest.bind(github);
    let reclaimed = false;
    github.fetchPullRequest = async (input) => {
      const snapshot = await originalFetch(input);
      if (!reclaimed) {
        reclaimed = true;
        const reclaimedAt = new Date(t0.getTime() + 1_000);
        clock.set(reclaimedAt);
        const claimed = await testDb.jobs.claimNext({
          owner: "worker-b",
          now: reclaimedAt,
          leaseMs: 5_000,
        });
        expect(claimed?.id).toBe(accepted.jobId);
      }
      return snapshot;
    };

    const result = await runWorkerPass("worker-a", 1_000);
    expect(reclaimed).toBe(true);
    expect(result).toMatchObject({ kind: "completed", jobId: accepted.jobId });
    expect(await jobRow(accepted.jobId)).toMatchObject({
      status: "leased",
      attempts: 2,
      lease_owner: "worker-b",
    });
  });

  it("does not let a worker schedule a retry on a job reclaimed by another owner mid-pass", async () => {
    github.setSnapshot(makeSnapshot([], HEAD_A));
    const accepted = await enqueueWebhook({ action: "opened", headSha: HEAD_A });
    const t0 = clock.now();
    const originalFetch = github.fetchPullRequest.bind(github);
    let reclaimed = false;
    github.fetchPullRequest = async (input) => {
      if (!reclaimed) {
        reclaimed = true;
        const reclaimedAt = new Date(t0.getTime() + 1_000);
        clock.set(reclaimedAt);
        await testDb.jobs.claimNext({
          owner: "worker-b",
          now: reclaimedAt,
          leaseMs: 5_000,
        });
      }
      await originalFetch(input);
      throw new SafeAppError("github_unavailable", "transient");
    };

    const result = await runWorkerPass("worker-a", 1_000);
    expect(result).toEqual({ kind: "retried", jobId: accepted.jobId });
    expect(await jobRow(accepted.jobId)).toMatchObject({
      status: "leased",
      attempts: 2,
      lease_owner: "worker-b",
      last_error_code: null,
    });
  });

  it("does not let a worker mark failed a job reclaimed by another owner mid-pass", async () => {
    github.setSnapshot(makeSnapshot([], HEAD_A));
    const accepted = await enqueueWebhook({ action: "opened", headSha: HEAD_A });
    const t0 = clock.now();
    const originalFetch = github.fetchPullRequest.bind(github);
    let reclaimed = false;
    github.fetchPullRequest = async (input) => {
      if (!reclaimed) {
        reclaimed = true;
        const reclaimedAt = new Date(t0.getTime() + 1_000);
        clock.set(reclaimedAt);
        await testDb.jobs.claimNext({
          owner: "worker-b",
          now: reclaimedAt,
          leaseMs: 5_000,
        });
      }
      await originalFetch(input);
      throw new SafeAppError("github_auth_failed", "permanent");
    };

    const result = await runWorkerPass("worker-a", 1_000);
    expect(result.kind).toBe("inconclusive");
    expect(await jobRow(accepted.jobId)).toMatchObject({
      status: "leased",
      attempts: 2,
      lease_owner: "worker-b",
      last_error_code: null,
    });
  });

  it("does not claim a pending job that has reached max attempts", async () => {
    const accepted = await enqueueWebhook({ action: "opened", headSha: HEAD_A });
    await testDb.client.query(
      "UPDATE jobs SET attempts = max_attempts WHERE id = $1",
      [accepted.jobId],
    );
    expect(
      await testDb.jobs.claimNext({
        owner: "worker-x",
        now: clock.now(),
        leaseMs: 1_000,
      }),
    ).toBeNull();
    expect(await jobRow(accepted.jobId)).toMatchObject({
      status: "pending",
      attempts: 5,
      max_attempts: 5,
    });
  });

  it("clamps attempts on expired-lease recovery and ends inconclusive when retries are exhausted", async () => {
    github.setSnapshot(
      makeSnapshot(
        [{ path: "src/auth.ts", patch: "@@ -0,0 +1 @@\n+eval(userInput);" }],
        HEAD_A,
      ),
    );
    const accepted = await enqueueWebhook({ action: "opened", headSha: HEAD_A });
    github.setFetchFailure(new SafeAppError("github_unavailable", "transient"));

    for (let attempt = 1; attempt <= 4; attempt++) {
      if (attempt > 1) {
        clock.set((await jobRow(accepted.jobId)).available_at);
      }
      const result = await runWorkerPass();
      expect(result).toEqual({ kind: "retried", jobId: accepted.jobId });
      expect(await jobRow(accepted.jobId)).toMatchObject({
        status: "pending",
        attempts: attempt,
        max_attempts: 5,
      });
    }

    const beforeCrash = await jobRow(accepted.jobId);
    const crashed = await testDb.jobs.claimNext({
      owner: "crashed-worker",
      now: beforeCrash.available_at,
      leaseMs: 1_000,
    });
    expect(crashed?.id).toBe(accepted.jobId);
    expect(crashed?.attempts).toBe(5);

    clock.set(new Date(beforeCrash.available_at.getTime() + 1_000));
    const terminal = await runWorkerPass("recovery-worker");
    expect(terminal.kind).toBe("inconclusive");
    if (terminal.kind !== "inconclusive") throw new Error("expected inconclusive");
    expect(terminal.jobId).toBe(accepted.jobId);
    expect(terminal.reason).toContain("GitHub");

    expect(await jobRow(accepted.jobId)).toMatchObject({
      status: "failed",
      attempts: 5,
      max_attempts: 5,
      lease_owner: null,
      lease_until: null,
      last_error_code: "github_unavailable",
    });

    const runs = await selectReviewRuns(testDb.client);
    expect(runs).toHaveLength(1);
    const run = runs[0];
    if (run === undefined) throw new Error("expected review run");
    expect(run).toMatchObject({
      id: terminal.reviewRunId,
      head_sha: HEAD_A,
      status: "inconclusive",
      outcome: null,
      failure_reason: terminal.reason,
      check_external_id: `kobudo-review:v1:${REF.repositoryId}:${REF.prNumber}:${HEAD_A}`,
    });
    expect(run.finished_at).toBeInstanceOf(Date);

    const checks = github.checksFor(REF);
    expect(checks).toHaveLength(1);
    const check = checks[0];
    if (check === undefined) throw new Error("expected check");
    expect(run.check_run_id).toBe(check.id);
    expect(check).toMatchObject({
      headSha: HEAD_A,
      externalId: run.check_external_id,
      status: "completed",
      conclusion: "neutral",
      title: "Inconcluso",
      detailsUrl: PR_HTML_URL,
    });
    expect(check.summary).toContain(terminal.reason);
    expect(check.summary.toLowerCase()).not.toContain("sin hallazgos");
    expect(check.title.toLowerCase()).not.toContain("sin hallazgos");
    expect(github.commentsFor(REF)).toHaveLength(0);
    expect(await selectFindings(testDb.client)).toHaveLength(0);
    expect(logEvents.some((event) => event.event === "job_failed")).toBe(true);
    expect(logEvents.some((event) => event.event === "job_completed")).toBe(false);
    const logDump = JSON.stringify(logEvents);
    expect(logDump).not.toContain("userInput");
  });

  it("clears an earlier inconclusive run state when a recovery retry completes", async () => {
    github.setSnapshot(
      makeSnapshot(
        [{ path: "src/auth.ts", patch: "@@ -0,0 +1 @@\n+eval(userInput);" }],
        HEAD_A,
      ),
    );
    const accepted = await enqueueWebhook({ action: "opened", headSha: HEAD_A });
    github.setFetchFailure(new SafeAppError("github_not_found", "permanent"));

    const originalMarkFailed = testDb.jobs.markFailed.bind(testDb.jobs);
    let markFailedCalls = 0;
    testDb.jobs.markFailed = async (input) => {
      markFailedCalls += 1;
      if (markFailedCalls === 1) {
        throw new SafeAppError("internal_error", "transient");
      }
      return originalMarkFailed(input);
    };

    await expect(runWorkerPass()).rejects.toBeInstanceOf(SafeAppError);

    const runsAfterCrash = await selectReviewRuns(testDb.client);
    expect(runsAfterCrash).toHaveLength(1);
    const runAfterCrash = runsAfterCrash[0];
    if (runAfterCrash === undefined) throw new Error("expected run");
    expect(runAfterCrash).toMatchObject({
      status: "inconclusive",
      outcome: null,
      failure_reason: "No se encontró el Pull Request o su diff en GitHub.",
    });
    const checkId = runAfterCrash.check_run_id;
    if (checkId === null) throw new Error("expected persisted check id");
    const checksAfterCrash = github.checksFor(REF);
    expect(checksAfterCrash).toHaveLength(1);
    expect(checksAfterCrash[0]).toMatchObject({
      id: checkId,
      status: "completed",
      conclusion: "neutral",
      title: "Inconcluso",
    });
    const jobAfterCrash = await jobRow(accepted.jobId);
    expect(jobAfterCrash).toMatchObject({
      status: "leased",
      attempts: 1,
      lease_owner: "worker-test",
    });
    const leaseUntil = jobAfterCrash.lease_until;
    if (leaseUntil === null) throw new Error("expected active lease");

    github.setFetchFailure(null);
    clock.set(leaseUntil);
    const recovered = await runWorkerPass();
    expect(recovered).toMatchObject({
      kind: "completed",
      jobId: accepted.jobId,
      outcome: "findings",
    });

    const runs = await selectReviewRuns(testDb.client);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      id: runAfterCrash.id,
      status: "completed",
      outcome: "findings",
      failure_reason: null,
      check_run_id: checkId,
    });
    const checks = github.checksFor(REF);
    expect(checks).toHaveLength(1);
    expect(checks[0]).toMatchObject({
      id: checkId,
      status: "completed",
      conclusion: "neutral",
    });
    expect(checks[0]?.title).not.toContain("Inconcluso");
    expect(checks[0]?.summary).not.toContain("no pudo completarse");
    expect(checks[0]?.detailsUrl).toBe(github.commentsFor(REF)[0]?.url);
    expect(github.commentsFor(REF)).toHaveLength(1);
    expect(await selectFindings(testDb.client)).toHaveLength(1);
    expect(await jobRow(accepted.jobId)).toMatchObject({
      status: "completed",
      attempts: 2,
      last_error_code: null,
      lease_owner: null,
      lease_until: null,
    });
  });

  it("treats unknown errors as retryable internal errors without leaking error text", async () => {
    const secret = "UNKNOWN_ERROR_CODE_SENTINEL";
    github.setSnapshot(makeSnapshot([], HEAD_A));
    github.setFetchFailure(new Error(`boom ${secret}`));
    const accepted = await enqueueWebhook({ action: "opened", headSha: HEAD_A });
    const t0 = clock.now();

    const result = await runWorkerPass();
    expect(result).toEqual({ kind: "retried", jobId: accepted.jobId });
    const row = await jobRow(accepted.jobId);
    expect(row).toMatchObject({
      status: "pending",
      attempts: 1,
      last_error_code: "internal_error",
    });
    expect(row.available_at.getTime()).toBe(t0.getTime() + 1_000);
    expect(JSON.stringify(row)).not.toContain(secret);
    expect(JSON.stringify(logEvents)).not.toContain(secret);
    expect(await selectReviewRuns(testDb.client)).toHaveLength(0);
    expect(github.checksFor(REF)).toHaveLength(0);
    expect(github.commentsFor(REF)).toHaveLength(0);
  });

  it("retries a transient mid-flow failure and completes the same review run and Check on success", async () => {
    github.setSnapshot(
      makeSnapshot(
        [{ path: "src/auth.ts", patch: "@@ -0,0 +1 @@\n+eval(userInput);" }],
        HEAD_A,
      ),
    );
    const accepted = await enqueueWebhook({ action: "opened", headSha: HEAD_A });
    const t0 = clock.now();
    github.setCommentFailure(new SafeAppError("github_unavailable", "transient"));

    const first = await runWorkerPass();
    expect(first).toEqual({ kind: "retried", jobId: accepted.jobId });
    const runsAfterFailure = await selectReviewRuns(testDb.client);
    expect(runsAfterFailure).toHaveLength(1);
    const runAfterFailure = runsAfterFailure[0];
    if (runAfterFailure === undefined) throw new Error("expected review run");
    expect(runAfterFailure).toMatchObject({
      status: "in_progress",
      outcome: null,
      failure_reason: null,
    });
    expect(runAfterFailure.check_run_id).not.toBeNull();
    const checksAfterFailure = github.checksFor(REF);
    expect(checksAfterFailure).toHaveLength(1);
    const progressCheck = checksAfterFailure[0];
    if (progressCheck === undefined) throw new Error("expected progress check");
    expect(progressCheck.status).toBe("in_progress");
    expect(github.commentsFor(REF)).toHaveLength(0);
    expect(await selectFindings(testDb.client)).toHaveLength(1);
    expect(await jobRow(accepted.jobId)).toMatchObject({
      status: "pending",
      attempts: 1,
      last_error_code: "github_unavailable",
    });

    clock.set(new Date(t0.getTime() + 1_000));
    github.setCommentFailure(null);
    const second = await runWorkerPass();
    expect(second).toMatchObject({
      kind: "completed",
      jobId: accepted.jobId,
      outcome: "findings",
    });

    const runs = await selectReviewRuns(testDb.client);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      id: runAfterFailure.id,
      status: "completed",
      outcome: "findings",
      failure_reason: null,
      check_run_id: progressCheck.id,
    });
    const checks = github.checksFor(REF);
    expect(checks).toHaveLength(1);
    expect(checks[0]).toMatchObject({
      id: progressCheck.id,
      status: "completed",
      conclusion: "neutral",
    });
    expect(checks[0]?.title).not.toContain("Inconcluso");
    expect(github.commentsFor(REF)).toHaveLength(1);
    expect(github.commentCalls).toHaveLength(2);
    expect(github.commentCalls.every((call) => call.existingCommentId === null)).toBe(true);
    expect(await selectFindings(testDb.client)).toHaveLength(1);
    expect(await jobRow(accepted.jobId)).toMatchObject({
      status: "completed",
      attempts: 2,
      last_error_code: null,
    });
  });

  it("retries when Check publication fails transiently and publishes the final Check on recovery", async () => {
    github.setSnapshot(
      makeSnapshot(
        [{ path: "src/auth.ts", patch: "@@ -0,0 +1 @@\n+eval(userInput);" }],
        HEAD_A,
      ),
    );
    const accepted = await enqueueWebhook({ action: "opened", headSha: HEAD_A });
    const t0 = clock.now();
    github.setCheckFailure(new SafeAppError("github_unavailable", "transient"));

    const first = await runWorkerPass();
    expect(first).toEqual({ kind: "retried", jobId: accepted.jobId });
    const runsAfterFailure = await selectReviewRuns(testDb.client);
    expect(runsAfterFailure).toHaveLength(1);
    expect(runsAfterFailure[0]).toMatchObject({
      status: "in_progress",
      outcome: null,
      check_run_id: null,
    });
    expect(github.checksFor(REF)).toHaveLength(0);
    expect(github.commentsFor(REF)).toHaveLength(0);
    expect(await selectFindings(testDb.client)).toHaveLength(0);
    expect(await jobRow(accepted.jobId)).toMatchObject({
      status: "pending",
      attempts: 1,
      last_error_code: "github_unavailable",
    });

    clock.set(new Date(t0.getTime() + 1_000));
    github.setCheckFailure(null);
    const second = await runWorkerPass();
    expect(second).toMatchObject({
      kind: "completed",
      jobId: accepted.jobId,
      outcome: "findings",
    });

    const checks = github.checksFor(REF);
    expect(checks).toHaveLength(1);
    const check = checks[0];
    if (check === undefined) throw new Error("expected check");
    expect(check).toMatchObject({
      headSha: HEAD_A,
      status: "completed",
      conclusion: "neutral",
    });
    const runs = await selectReviewRuns(testDb.client);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      status: "completed",
      outcome: "findings",
      failure_reason: null,
      check_run_id: check.id,
    });
    expect(await selectFindings(testDb.client)).toHaveLength(1);
    expect(github.commentsFor(REF)).toHaveLength(1);
    expect(await jobRow(accepted.jobId)).toMatchObject({
      status: "completed",
      attempts: 2,
      last_error_code: null,
    });
  });

  it("does not duplicate the single comment when saveCommentRef fails after GitHub created it", async () => {
    const codeSentinel = "eval(userControlledSecretToken)";
    const tokenSentinel = "ghs_crash_comment_token";
    github.setSnapshot(
      makeSnapshot(
        [{ path: "src/auth.ts", patch: `@@ -0,0 +1 @@\n+${codeSentinel};` }],
        HEAD_A,
      ),
    );
    const accepted = await enqueueWebhook({ action: "opened", headSha: HEAD_A });
    const t0 = clock.now();

    const originalSaveCommentRef = testDb.reviews.saveCommentRef.bind(testDb.reviews);
    let saveCommentAttempts = 0;
    testDb.reviews.saveCommentRef = async (input) => {
      saveCommentAttempts += 1;
      if (saveCommentAttempts === 1) {
        throw new SafeAppError("github_unavailable", "transient");
      }
      return originalSaveCommentRef(input);
    };

    const first = await runWorkerPass();
    expect(first).toEqual({ kind: "retried", jobId: accepted.jobId });
    const commentsAfterCrash = github.commentsFor(REF);
    expect(commentsAfterCrash).toHaveLength(1);
    const comment = commentsAfterCrash[0];
    if (comment === undefined) throw new Error("expected comment");
    expect(github.commentCalls).toHaveLength(1);
    expect(github.commentCalls[0]).toMatchObject({
      existingCommentId: null,
      marker: REVIEW_COMMENT_MARKER,
    });
    const statesAfterCrash = await selectPullRequestStates(testDb.client);
    expect(statesAfterCrash[0]?.comment_id ?? null).toBeNull();
    const findingsAfterCrash = await selectFindings(testDb.client);
    expect(findingsAfterCrash).toHaveLength(1);
    const findingId = findingsAfterCrash[0]?.id;
    if (findingId === undefined) throw new Error("expected finding id");
    const runsAfterCrash = await selectReviewRuns(testDb.client);
    expect(runsAfterCrash).toHaveLength(1);
    const runId = runsAfterCrash[0]?.id;
    if (runId === undefined) throw new Error("expected run id");
    expect(runsAfterCrash[0]).toMatchObject({
      status: "in_progress",
      outcome: null,
      failure_reason: null,
    });
    const checksAfterCrash = github.checksFor(REF);
    expect(checksAfterCrash).toHaveLength(1);
    const checkId = checksAfterCrash[0]?.id;
    if (checkId === undefined) throw new Error("expected check id");

    clock.set(new Date(t0.getTime() + 1_000));
    const second = await runWorkerPass();
    expect(second).toMatchObject({
      kind: "completed",
      jobId: accepted.jobId,
      outcome: "findings",
    });
    expect(github.commentsFor(REF)).toHaveLength(1);
    expect(github.commentsFor(REF)[0]?.id).toBe(comment.id);
    expect(github.commentsFor(REF)[0]?.body).toContain(REVIEW_COMMENT_MARKER);
    expect(github.commentsFor(REF)[0]?.body).toContain("src/auth.ts:1");
    expect(github.commentCalls).toHaveLength(2);
    expect(github.commentCalls[1]?.existingCommentId).toBeNull();

    const states = await selectPullRequestStates(testDb.client);
    expect(states).toHaveLength(1);
    expect(states[0]).toMatchObject({
      comment_id: comment.id,
      comment_url: comment.url,
      latest_reviewed_head_sha: HEAD_A,
    });
    const runs = await selectReviewRuns(testDb.client);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      id: runId,
      status: "completed",
      outcome: "findings",
      failure_reason: null,
      check_run_id: checkId,
    });
    const findings = await selectFindings(testDb.client);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ id: findingId, status: "open" });
    const checks = github.checksFor(REF);
    expect(checks).toHaveLength(1);
    expect(checks[0]).toMatchObject({
      id: checkId,
      status: "completed",
      conclusion: "neutral",
      detailsUrl: comment.url,
    });
    expect(await jobRow(accepted.jobId)).toMatchObject({
      status: "completed",
      attempts: 2,
      last_error_code: null,
    });
    const recorderDump = JSON.stringify({
      calls: github.commentCalls,
      checks: github.checkCalls,
      fetch: github.fetchCalls,
    });
    expect(recorderDump).not.toContain(codeSentinel);
    expect(recorderDump).not.toContain(tokenSentinel);
    expect(recorderDump).not.toContain(github.commentsFor(REF)[0]?.body ?? "");
  });

  it("does not duplicate the Check when saveCheckRun fails after GitHub created it", async () => {
    github.setSnapshot(
      makeSnapshot(
        [{ path: "src/auth.ts", patch: "@@ -0,0 +1 @@\n+eval(userInput);" }],
        HEAD_A,
      ),
    );
    const accepted = await enqueueWebhook({ action: "opened", headSha: HEAD_A });
    const t0 = clock.now();

    const originalSaveCheckRun = testDb.reviews.saveCheckRun.bind(testDb.reviews);
    let saveCheckAttempts = 0;
    testDb.reviews.saveCheckRun = async (input) => {
      saveCheckAttempts += 1;
      if (saveCheckAttempts === 1) {
        throw new SafeAppError("github_unavailable", "transient");
      }
      return originalSaveCheckRun(input);
    };

    const first = await runWorkerPass();
    expect(first).toEqual({ kind: "retried", jobId: accepted.jobId });
    const checksAfterCrash = github.checksFor(REF);
    expect(checksAfterCrash).toHaveLength(1);
    const check = checksAfterCrash[0];
    if (check === undefined) throw new Error("expected check");
    expect(check.status).toBe("in_progress");
    expect(github.checkCalls).toHaveLength(1);
    expect(github.checkCalls[0]).toMatchObject({
      existingCheckRunId: null,
      status: "in_progress",
    });
    const runsAfterCrash = await selectReviewRuns(testDb.client);
    expect(runsAfterCrash).toHaveLength(1);
    const runId = runsAfterCrash[0]?.id;
    if (runId === undefined) throw new Error("expected run id");
    expect(runsAfterCrash[0]?.check_run_id).toBeNull();
    expect(github.commentsFor(REF)).toHaveLength(0);
    expect(await selectFindings(testDb.client)).toHaveLength(0);
    expect(await jobRow(accepted.jobId)).toMatchObject({
      status: "pending",
      attempts: 1,
      last_error_code: "github_unavailable",
    });

    clock.set(new Date(t0.getTime() + 1_000));
    const second = await runWorkerPass();
    expect(second).toMatchObject({
      kind: "completed",
      jobId: accepted.jobId,
      outcome: "findings",
    });
    const checks = github.checksFor(REF);
    expect(checks).toHaveLength(1);
    expect(checks[0]).toMatchObject({
      id: check.id,
      status: "completed",
      conclusion: "neutral",
    });
    expect(github.checkCalls).toHaveLength(3);
    expect(github.checkCalls[1]).toMatchObject({
      existingCheckRunId: null,
      headSha: HEAD_A,
      checkExternalId: `kobudo-review:v1:${REF.repositoryId}:${REF.prNumber}:${HEAD_A}`,
    });
    expect(github.checkCalls[2]).toMatchObject({
      existingCheckRunId: check.id,
      status: "completed",
      conclusion: "neutral",
    });
    const runs = await selectReviewRuns(testDb.client);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      id: runId,
      status: "completed",
      outcome: "findings",
      failure_reason: null,
      check_run_id: check.id,
    });
    expect(await selectFindings(testDb.client)).toHaveLength(1);
    expect(github.commentsFor(REF)).toHaveLength(1);
    expect(await jobRow(accepted.jobId)).toMatchObject({
      status: "completed",
      attempts: 2,
      last_error_code: null,
    });
  });

  it("converges after a crash following partial reconciliation without duplicating findings", async () => {
    github.setSnapshot(
      makeSnapshot(
        [{ path: "src/auth.ts", patch: "@@ -0,0 +1 @@\n+eval(userInput);" }],
        HEAD_A,
      ),
    );
    const accepted = await enqueueWebhook({ action: "opened", headSha: HEAD_A });
    const t0 = clock.now();

    const originalApply = testDb.reviews.applyReconcilePlan.bind(testDb.reviews);
    let applyAttempts = 0;
    testDb.reviews.applyReconcilePlan = async (input) => {
      applyAttempts += 1;
      await originalApply(input);
      if (applyAttempts === 1) {
        throw new SafeAppError("github_unavailable", "transient");
      }
    };

    const first = await runWorkerPass();
    expect(first).toEqual({ kind: "retried", jobId: accepted.jobId });
    const findingsAfterCrash = await selectFindings(testDb.client);
    expect(findingsAfterCrash).toHaveLength(1);
    const findingId = findingsAfterCrash[0]?.id;
    if (findingId === undefined) throw new Error("expected finding");
    expect(findingsAfterCrash[0]).toMatchObject({
      line: 1,
      status: "open",
      last_seen_head_sha: HEAD_A,
    });
    expect(github.commentsFor(REF)).toHaveLength(0);
    const runsAfterCrash = await selectReviewRuns(testDb.client);
    expect(runsAfterCrash).toHaveLength(1);
    const runId = runsAfterCrash[0]?.id;
    expect(runsAfterCrash[0]).toMatchObject({ status: "in_progress", outcome: null });
    const checksAfterCrash = github.checksFor(REF);
    expect(checksAfterCrash).toHaveLength(1);
    const checkId = checksAfterCrash[0]?.id;
    if (checkId === undefined) throw new Error("expected check");

    clock.set(new Date(t0.getTime() + 1_000));
    const second = await runWorkerPass();
    expect(second).toMatchObject({
      kind: "completed",
      jobId: accepted.jobId,
      outcome: "findings",
    });
    const findings = await selectFindings(testDb.client);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({
      id: findingId,
      line: 1,
      status: "open",
      last_seen_head_sha: HEAD_A,
    });
    const comments = github.commentsFor(REF);
    expect(comments).toHaveLength(1);
    expect(comments[0]?.body.match(/js-dynamic-code-execution/g) ?? []).toHaveLength(1);
    expect(github.commentsFor(REF)[0]?.body).toContain("Hallazgos activos: 1");
    const checks = github.checksFor(REF);
    expect(checks).toHaveLength(1);
    expect(checks[0]).toMatchObject({
      id: checkId,
      status: "completed",
      conclusion: "neutral",
    });
    const runs = await selectReviewRuns(testDb.client);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      id: runId,
      status: "completed",
      outcome: "findings",
      failure_reason: null,
      check_run_id: checkId,
    });
    expect(await jobRow(accepted.jobId)).toMatchObject({
      status: "completed",
      attempts: 2,
      last_error_code: null,
    });
  });
});
