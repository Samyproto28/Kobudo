import { createHmac, randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { handleGitHubWebhook } from "../src/application/handle-github-webhook.js";
import { runWorkerLoop, runWorkerTick } from "../src/application/worker-loop.js";
import type { PullRequestSnapshot } from "../src/domain/review-types.js";
import { parseWebConfig, parseWorkerConfig } from "../src/infrastructure/config/env.js";
import { FingerprintHmac } from "../src/infrastructure/fingerprint/fingerprint-hmac.js";
import { NoopAnalytics } from "../src/infrastructure/analytics/noop-analytics.js";
import { createSafeLogger } from "../src/infrastructure/logging/safe-logger.js";
import type { Clock } from "../src/ports/clock.js";
import type { SafeLogger, SafeLogEvent } from "../src/ports/safe-logger.js";
import { FakeGitHubGateway } from "./fakes.js";
import { createTestDatabase, selectJobs, TestClock, type TestDatabase } from "./helpers.js";

const WEBHOOK_SECRET = "dummy-webhook-secret";
const HMAC_SECRET = "dummy-finding-hmac-secret";
const HEAD_SHA = "a".repeat(40);
const DIFF_SENTINEL = "diff --git a/secret.ts b/secret.ts\n+eval(process.env.TOKEN)";
const CODE_SENTINEL = "eval(userControlledSecret)";
const TOKEN_SENTINEL = "ghs_dummy_token_must_never_persist";
const INGRESS_REF = {
  installationId: 101,
  repositoryId: 202,
  repoFullName: "acme/demo",
  prNumber: 9,
};

interface WebhookPayloadOptions {
  readonly action?: string;
  readonly headSha?: string;
  readonly prNumber?: number;
  readonly repositoryId?: number;
  readonly installationId?: number;
}

function makePayload(options: WebhookPayloadOptions = {}): Record<string, unknown> {
  return {
    action: options.action ?? "opened",
    installation: { id: options.installationId ?? 101 },
    repository: { id: options.repositoryId ?? 202, full_name: "acme/demo" },
    pull_request: {
      number: options.prNumber ?? 9,
      head: { sha: options.headSha ?? HEAD_SHA },
      html_url: "https://github.com/acme/demo/pull/9",
      body: CODE_SENTINEL,
      diff: DIFF_SENTINEL,
    },
    token: TOKEN_SENTINEL,
  };
}

function encodeBody(payload: unknown): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(payload));
}

function signBody(rawBody: Uint8Array, secret = WEBHOOK_SECRET): string {
  return `sha256=${createHmac("sha256", secret).update(rawBody).digest("hex")}`;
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

beforeEach(async () => {
  testDb = await createTestDatabase();
  clock = new TestClock(new Date("2026-12-23T12:00:00.000Z"));
});

afterEach(async () => {
  await testDb.close();
});

function handlerDeps() {
  return {
    webhookSecret: WEBHOOK_SECRET,
    jobs: testDb.jobs,
    clock,
  };
}

describe("Seam 2 ingress phase: signed webhook -> jobs -> worker pass", () => {
  it("rejects a missing, malformed or invalid signature with 401 and enqueues no job", async () => {
    const body = encodeBody(makePayload());

    const missing = await handleGitHubWebhook(
      { rawBody: body, signatureSha256: null, eventName: "pull_request" },
      handlerDeps(),
    );
    expect(missing).toEqual({ kind: "rejected", httpStatus: 401, reason: "invalid_signature" });

    const malformed = await handleGitHubWebhook(
      { rawBody: body, signatureSha256: "sha256=not-hex", eventName: "pull_request" },
      handlerDeps(),
    );
    expect(malformed).toEqual({ kind: "rejected", httpStatus: 401, reason: "invalid_signature" });

    const wrongSecret = await handleGitHubWebhook(
      { rawBody: body, signatureSha256: signBody(body, "another-secret"), eventName: "pull_request" },
      handlerDeps(),
    );
    expect(wrongSecret).toEqual({ kind: "rejected", httpStatus: 401, reason: "invalid_signature" });

    expect(await selectJobs(testDb.client)).toHaveLength(0);
  });

  it("accepts a signed pull_request webhook once and dedupes by repo, PR and head SHA", async () => {
    const body = encodeBody(makePayload());
    const signatureSha256 = signBody(body);

    const accepted = await handleGitHubWebhook(
      { rawBody: body, signatureSha256, eventName: "pull_request" },
      handlerDeps(),
    );
    expect(accepted.kind).toBe("accepted");
    if (accepted.kind !== "accepted") throw new Error("expected accepted");
    expect(accepted.duplicate).toBe(false);

    const rows = await selectJobs(testDb.client);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: accepted.jobId,
      kind: "review_pull_request",
      status: "pending",
      attempts: 0,
      max_attempts: 5,
      installation_id: 101,
      repository_id: 202,
      repo_full_name: "acme/demo",
      pr_number: 9,
      head_sha: HEAD_SHA,
      action: "opened",
      lease_owner: null,
      lease_until: null,
      last_error_code: null,
    });

    const duplicate = await handleGitHubWebhook(
      { rawBody: body, signatureSha256, eventName: "pull_request" },
      handlerDeps(),
    );
    expect(duplicate).toEqual({ kind: "accepted", jobId: accepted.jobId, duplicate: true });
    expect(await selectJobs(testDb.client)).toHaveLength(1);

    const directDuplicate = await testDb.jobs.enqueueReview({
      ref: {
        installationId: 101,
        repositoryId: 202,
        repoFullName: "acme/demo",
        prNumber: 9,
      },
      headSha: HEAD_SHA,
      action: "opened",
      now: clock.now(),
    });
    expect(directDuplicate.created).toBe(false);
    expect(directDuplicate.job.id).toBe(accepted.jobId);

    const movedHeadBody = encodeBody(makePayload({ headSha: "b".repeat(40) }));
    const movedHead = await handleGitHubWebhook(
      { rawBody: movedHeadBody, signatureSha256: signBody(movedHeadBody), eventName: "pull_request" },
      handlerDeps(),
    );
    expect(movedHead.kind).toBe("accepted");
    expect(await selectJobs(testDb.client)).toHaveLength(2);
  });

  it("accepts synchronize and reopened actions", async () => {
    for (const [index, action] of (["synchronize", "reopened"] as const).entries()) {
      const body = encodeBody(makePayload({ action, headSha: `${index + 1}`.repeat(40) }));
      const result = await handleGitHubWebhook(
        { rawBody: body, signatureSha256: signBody(body), eventName: "pull_request" },
        handlerDeps(),
      );
      expect(result.kind).toBe("accepted");
    }
    expect(await selectJobs(testDb.client)).toHaveLength(2);
  });

  it("rejects malformed or invalid signed payloads with 400 and enqueues no job", async () => {
    const malformedBody = new TextEncoder().encode("{not-json");
    const malformed = await handleGitHubWebhook(
      {
        rawBody: malformedBody,
        signatureSha256: signBody(malformedBody),
        eventName: "pull_request",
      },
      handlerDeps(),
    );
    expect(malformed).toEqual({ kind: "rejected", httpStatus: 400, reason: "invalid_payload" });

    const incompleteBody = encodeBody({ action: "opened", installation: { id: 101 } });
    const incomplete = await handleGitHubWebhook(
      {
        rawBody: incompleteBody,
        signatureSha256: signBody(incompleteBody),
        eventName: "pull_request",
      },
      handlerDeps(),
    );
    expect(incomplete).toEqual({ kind: "rejected", httpStatus: 400, reason: "invalid_payload" });

    const wrongTypesBody = encodeBody({
      action: "opened",
      installation: { id: "101" },
      repository: { id: 202, full_name: "acme/demo" },
      pull_request: { number: 9, head: { sha: HEAD_SHA } },
    });
    const wrongTypes = await handleGitHubWebhook(
      {
        rawBody: wrongTypesBody,
        signatureSha256: signBody(wrongTypesBody),
        eventName: "pull_request",
      },
      handlerDeps(),
    );
    expect(wrongTypes).toEqual({ kind: "rejected", httpStatus: 400, reason: "invalid_payload" });

    expect(await selectJobs(testDb.client)).toHaveLength(0);
  });

  it("ignores unsupported events and actions without enqueueing", async () => {
    const pushBody = encodeBody(makePayload());
    const push = await handleGitHubWebhook(
      { rawBody: pushBody, signatureSha256: signBody(pushBody), eventName: "push" },
      handlerDeps(),
    );
    expect(push).toEqual({ kind: "ignored", reason: "unsupported_event" });

    const closedBody = encodeBody(makePayload({ action: "closed" }));
    const closed = await handleGitHubWebhook(
      {
        rawBody: closedBody,
        signatureSha256: signBody(closedBody),
        eventName: "pull_request",
      },
      handlerDeps(),
    );
    expect(closed).toEqual({ kind: "ignored", reason: "unsupported_action" });

    expect(await selectJobs(testDb.client)).toHaveLength(0);
  });

  it("worker tick claims and completes one ingress job, then reports idle", async () => {
    const body = encodeBody(makePayload());
    const accepted = await handleGitHubWebhook(
      { rawBody: body, signatureSha256: signBody(body), eventName: "pull_request" },
      handlerDeps(),
    );
    if (accepted.kind !== "accepted") throw new Error("expected accepted");
    const { logger, events } = createRecorderLogger();
    const github = new FakeGitHubGateway();
    const emptySnapshot: PullRequestSnapshot = {
      ref: INGRESS_REF,
      headSha: HEAD_SHA,
      htmlUrl: "https://github.com/acme/demo/pull/9",
      files: [],
    };
    github.setSnapshot(emptySnapshot);
    const workerDeps = {
      jobs: testDb.jobs,
      reviews: testDb.reviews,
      github,
      fingerprints: new FingerprintHmac(HMAC_SECRET),
      analytics: new NoopAnalytics(),
      clock,
      log: logger,
      owner: "worker-test",
      leaseMs: 30_000,
    };

    const completed = await runWorkerTick(workerDeps);
    expect(completed).toMatchObject({
      kind: "completed",
      jobId: accepted.jobId,
      outcome: "no_findings",
    });
    if (completed.kind !== "completed") throw new Error("expected completed");
    expect(typeof completed.reviewRunId).toBe("string");

    const rows = await selectJobs(testDb.client);
    expect(rows[0]).toMatchObject({
      id: accepted.jobId,
      status: "completed",
      attempts: 1,
      lease_owner: null,
      lease_until: null,
    });

    const idle = await runWorkerTick(workerDeps);
    expect(idle).toEqual({ kind: "idle" });

    const databaseDump = JSON.stringify(rows);
    const logDump = JSON.stringify(events);
    for (const forbidden of [DIFF_SENTINEL, CODE_SENTINEL, TOKEN_SENTINEL, WEBHOOK_SECRET]) {
      expect(databaseDump).not.toContain(forbidden);
      expect(logDump).not.toContain(forbidden);
    }
    expect(databaseDump).toContain("acme/demo");
  });

  it("recovers expired leases, increments attempts, and persists only safe error codes", async () => {
    const ref = {
      installationId: 101,
      repositoryId: 202,
      repoFullName: "acme/demo",
      prNumber: 9,
    };
    const enqueued = await testDb.jobs.enqueueReview({
      ref,
      headSha: HEAD_SHA,
      action: "opened",
      now: clock.now(),
    });
    expect(enqueued.created).toBe(true);

    const firstClaim = await testDb.jobs.claimNext({
      owner: "worker-a",
      now: clock.now(),
      leaseMs: 1_000,
    });
    expect(firstClaim?.id).toBe(enqueued.job.id);
    expect(firstClaim?.attempts).toBe(1);

    const early = await testDb.jobs.claimNext({
      owner: "worker-b",
      now: new Date(clock.now().getTime() + 500),
      leaseMs: 1_000,
    });
    expect(early).toBeNull();

    const lateNow = new Date(clock.now().getTime() + 1_001);
    const secondClaim = await testDb.jobs.claimNext({
      owner: "worker-b",
      now: lateNow,
      leaseMs: 1_000,
    });
    expect(secondClaim?.id).toBe(enqueued.job.id);
    expect(secondClaim?.attempts).toBe(2);

    await testDb.jobs.scheduleRetry({
      jobId: enqueued.job.id,
      availableAt: new Date(lateNow.getTime() + 5_000),
      errorCode: CODE_SENTINEL,
    });
    let rows = await selectJobs(testDb.client);
    expect(rows[0]).toMatchObject({
      status: "pending",
      lease_owner: null,
      lease_until: null,
      last_error_code: "internal_error",
    });

    const beforeAvailable = await testDb.jobs.claimNext({
      owner: "worker-c",
      now: new Date(lateNow.getTime() + 4_999),
      leaseMs: 1_000,
    });
    expect(beforeAvailable).toBeNull();

    const retried = await testDb.jobs.claimNext({
      owner: "worker-c",
      now: new Date(lateNow.getTime() + 5_000),
      leaseMs: 1_000,
    });
    expect(retried?.attempts).toBe(3);

    await testDb.jobs.markFailed({
      jobId: enqueued.job.id,
      now: new Date(lateNow.getTime() + 6_000),
      errorCode: TOKEN_SENTINEL,
    });
    rows = await selectJobs(testDb.client);
    expect(rows[0]).toMatchObject({
      status: "failed",
      lease_owner: null,
      lease_until: null,
      last_error_code: "internal_error",
    });
    expect(JSON.stringify(rows)).not.toContain(TOKEN_SENTINEL);

    const afterFailed = await testDb.jobs.claimNext({
      owner: "worker-d",
      now: new Date(lateNow.getTime() + 60_000),
      leaseMs: 1_000,
    });
    expect(afterFailed).toBeNull();
  });

  it("validates env lazily by naming only missing keys and never values", () => {
    const webConfig = parseWebConfig({
      DATABASE_URL: "postgres://dummy/db",
      GITHUB_WEBHOOK_SECRET: WEBHOOK_SECRET,
    });
    expect(webConfig).toEqual({
      databaseUrl: "postgres://dummy/db",
      webhookSecret: WEBHOOK_SECRET,
    });

    let webError: unknown;
    try {
      parseWebConfig({ GITHUB_WEBHOOK_SECRET: WEBHOOK_SECRET });
    } catch (error) {
      webError = error;
    }
    expect(webError).toBeInstanceOf(Error);
    const webErrorText = `${webError instanceof Error ? webError.message : ""} ${String(webError)}`;
    expect(webErrorText).toContain("DATABASE_URL");
    expect(webErrorText).not.toContain(WEBHOOK_SECRET);

    const workerConfig = parseWorkerConfig({
      DATABASE_URL: "postgres://dummy/db",
      GITHUB_APP_ID: "12345",
      GITHUB_APP_PRIVATE_KEY_BASE64: "ZHVtbXkta2V5",
      FINDING_HMAC_SECRET: HMAC_SECRET,
    });
    expect(workerConfig).toEqual({
      databaseUrl: "postgres://dummy/db",
      githubAppId: "12345",
      githubAppPrivateKeyBase64: "ZHVtbXkta2V5",
      findingHmacSecret: HMAC_SECRET,
    });

    let workerError: unknown;
    try {
      parseWorkerConfig({
        GITHUB_APP_ID: "12345",
        GITHUB_APP_PRIVATE_KEY_BASE64: "ZHVtbXkta2V5",
        FINDING_HMAC_SECRET: HMAC_SECRET,
        GITHUB_WEBHOOK_SECRET: WEBHOOK_SECRET,
        DATABASE_URL: "   ",
      });
    } catch (error) {
      workerError = error;
    }
    expect(workerError).toBeInstanceOf(Error);
    const workerErrorText = `${workerError instanceof Error ? workerError.message : ""} ${String(workerError)}`;
    expect(workerErrorText).toContain("DATABASE_URL");
    for (const secret of [WEBHOOK_SECRET, HMAC_SECRET, "12345", "ZHVtbXkta2V5"]) {
      expect(workerErrorText).not.toContain(secret);
    }

    let missingKeysError: unknown;
    try {
      parseWorkerConfig({ DATABASE_URL: "postgres://dummy/db" });
    } catch (error) {
      missingKeysError = error;
    }
    const missingKeysText = `${missingKeysError instanceof Error ? missingKeysError.message : ""} ${String(missingKeysError)}`;
    for (const key of [
      "GITHUB_APP_ID",
      "GITHUB_APP_PRIVATE_KEY_BASE64",
      "FINDING_HMAC_SECRET",
    ]) {
      expect(missingKeysText).toContain(key);
    }
    expect(missingKeysText).not.toContain("postgres://dummy/db");
  });

  it("safe logger emits only allowlisted structured events and rejects rogue payloads", () => {
    const lines: string[] = [];
    const logger = createSafeLogger((line) => lines.push(line));
    const jobId = randomUUID();

    logger.log({ event: "job_completed", jobId });
    expect(JSON.parse(lines[0] ?? "{}")).toEqual({ event: "job_completed", jobId });

    const withExtras = {
      event: "job_completed",
      jobId,
      code: CODE_SENTINEL,
      diff: DIFF_SENTINEL,
      token: TOKEN_SENTINEL,
      message: WEBHOOK_SECRET,
    } as unknown as SafeLogEvent;
    let extrasError: unknown;
    try {
      logger.log(withExtras);
    } catch (error) {
      extrasError = error;
    }
    expect(extrasError).toBeInstanceOf(Error);
    const extrasErrorText = `${extrasError instanceof Error ? extrasError.message : ""} ${String(extrasError)}`;
    expect(extrasErrorText).not.toContain(CODE_SENTINEL);
    expect(extrasErrorText).not.toContain(DIFF_SENTINEL);
    expect(extrasErrorText).not.toContain(TOKEN_SENTINEL);
    expect(extrasErrorText).not.toContain(WEBHOOK_SECRET);

    const badJobId = { event: "job_completed", jobId: CODE_SENTINEL } as unknown as SafeLogEvent;
    expect(() => logger.log(badJobId)).toThrow();
    expect(lines).toHaveLength(1);
    expect(JSON.stringify(lines)).not.toContain(CODE_SENTINEL);
    expect(JSON.stringify(lines)).not.toContain(DIFF_SENTINEL);
    expect(JSON.stringify(lines)).not.toContain(TOKEN_SENTINEL);
    expect(JSON.stringify(lines)).not.toContain(WEBHOOK_SECRET);
  });

  it("worker loop polls, handles idle ticks, and stops gracefully on abort", async () => {
    const { logger, events } = createRecorderLogger();
    const github = new FakeGitHubGateway();
    const controller = new AbortController();
    const loop = runWorkerLoop({
      jobs: testDb.jobs,
      reviews: testDb.reviews,
      github,
      fingerprints: new FingerprintHmac(HMAC_SECRET),
      analytics: new NoopAnalytics(),
      clock: clock as Clock,
      log: logger,
      owner: "worker-loop-test",
      leaseMs: 30_000,
      pollIntervalMs: 10,
      signal: controller.signal,
    });
    await new Promise((resolve) => setTimeout(resolve, 35));
    controller.abort();
    await loop;
    expect(events.some((event) => event.event === "worker_idle")).toBe(true);
  });
});
