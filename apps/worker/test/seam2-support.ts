import { createHash, createHmac } from "node:crypto";
import { expect } from "vitest";
import { handleGitHubWebhook } from "../src/application/handle-github-webhook.js";
import {
  processNextReviewJob,
  type WorkerTickResult,
} from "../src/application/process-review-job.js";
import type { PullRequestSnapshot, RepoPullRequestRef } from "../src/domain/review-types.js";
import { FingerprintHmac } from "../src/infrastructure/fingerprint/fingerprint-hmac.js";
import type { SafeLogger, SafeLogEvent } from "../src/ports/safe-logger.js";
import {
  createAnalyticsRecorder,
  type AnalyticsRecorder,
} from "./analytics-recorder.js";
import { FakeGitHubGateway } from "./fakes.js";
import {
  createTestDatabase,
  selectJobs,
  TestClock,
  type JobRow,
  type TestDatabase,
} from "./helpers.js";

export const WEBHOOK_SECRET = "dummy-webhook-secret-ticket05";
export const HMAC_SECRET = "dummy-finding-hmac-secret-ticket05";
export const HEAD_A = "a".repeat(40);
export const HEAD_B = "b".repeat(40);
export const HEAD_C = "c".repeat(40);
export const HEAD_D = "d".repeat(40);
export const REF: RepoPullRequestRef = {
  installationId: 101,
  repositoryId: 202,
  repoFullName: "acme/demo",
  prNumber: 9,
};
export const PR_HTML_URL = "https://github.com/acme/demo/pull/9";

export type WebhookAction = "opened" | "synchronize" | "reopened";

export interface WebhookPayloadOptions {
  readonly action?: string;
  readonly headSha?: string;
  readonly prNumber?: number;
  readonly repositoryId?: number;
  readonly installationId?: number;
  readonly repoFullName?: string;
  readonly pullRequest?: Record<string, unknown>;
  readonly extra?: Record<string, unknown>;
}

export function makePayload(options: WebhookPayloadOptions = {}): Record<string, unknown> {
  return {
    action: options.action ?? "opened",
    installation: { id: options.installationId ?? REF.installationId },
    repository: {
      id: options.repositoryId ?? REF.repositoryId,
      full_name: options.repoFullName ?? REF.repoFullName,
    },
    pull_request: {
      number: options.prNumber ?? REF.prNumber,
      head: { sha: options.headSha ?? HEAD_A },
      html_url: PR_HTML_URL,
      ...(options.pullRequest ?? {}),
    },
    ...(options.extra ?? {}),
  };
}

export function encodeBody(payload: unknown): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(payload));
}

export function signBody(rawBody: Uint8Array, secret: string = WEBHOOK_SECRET): string {
  return `sha256=${createHmac("sha256", secret).update(rawBody).digest("hex")}`;
}

export function makeSnapshot(
  files: PullRequestSnapshot["files"],
  headSha: string = HEAD_A,
): PullRequestSnapshot {
  return { ref: REF, headSha, htmlUrl: PR_HTML_URL, files };
}

export interface AddedFileInput {
  readonly path: string;
  readonly lines: readonly string[];
}

export function makeAddedFilePatch(lines: readonly string[]): string {
  return [`@@ -0,0 +1,${lines.length} @@`, ...lines.map((line) => `+${line}`)].join("\n");
}

export function makeFileSnapshot(
  files: readonly AddedFileInput[],
  headSha: string = HEAD_A,
): PullRequestSnapshot {
  return makeSnapshot(
    files.map((file) => ({ path: file.path, patch: makeAddedFilePatch(file.lines) })),
    headSha,
  );
}

export function expectedFingerprint(normalized: string): string {
  return createHmac("sha256", HMAC_SECRET).update(normalized).digest("hex");
}

export function expectedFindingId(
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

export function createRecorderLogger(): {
  readonly logger: SafeLogger;
  readonly events: SafeLogEvent[];
} {
  const events: SafeLogEvent[] = [];
  const logger: SafeLogger = {
    log(event) {
      events.push(event);
    },
  };
  return { logger, events };
}

export interface Seam2Context {
  readonly db: TestDatabase;
  readonly clock: TestClock;
  readonly github: FakeGitHubGateway;
  readonly fingerprints: FingerprintHmac;
  readonly analyticsRecorder: AnalyticsRecorder;
  readonly logger: SafeLogger;
  readonly logEvents: SafeLogEvent[];
  enqueueWebhook(options?: WebhookPayloadOptions): Promise<{ readonly jobId: string; readonly duplicate: boolean }>;
  runWorkerPass(owner?: string, leaseMs?: number): Promise<WorkerTickResult>;
  jobRow(jobId: string): Promise<JobRow>;
  close(): Promise<void>;
}

export async function createSeam2Context(): Promise<Seam2Context> {
  const db = await createTestDatabase();
  const clock = new TestClock(new Date("2026-12-23T12:00:00.000Z"));
  const github = new FakeGitHubGateway();
  const fingerprints = new FingerprintHmac(HMAC_SECRET);
  const analyticsRecorder = createAnalyticsRecorder();
  const logEvents: SafeLogEvent[] = [];
  const logger: SafeLogger = {
    log(event) {
      logEvents.push(event);
    },
  };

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
        jobs: db.jobs,
        clock,
      },
    );
    if (result.kind !== "accepted") throw new Error(`expected accepted, got ${result.kind}`);
    return { jobId: result.jobId, duplicate: result.duplicate };
  }

  async function runWorkerPass(owner = "worker-test", leaseMs = 60_000): Promise<WorkerTickResult> {
    return processNextReviewJob({
      jobs: db.jobs,
      reviews: db.reviews,
      github,
      fingerprints,
      analytics: analyticsRecorder.analytics,
      clock,
      log: logger,
      owner,
      leaseMs,
    });
  }

  async function jobRow(jobId: string): Promise<JobRow> {
    const rows = await selectJobs(db.client);
    const row = rows.find((candidate) => candidate.id === jobId);
    if (row === undefined) throw new Error(`job ${jobId} missing`);
    return row;
  }

  return {
    db,
    clock,
    github,
    fingerprints,
    analyticsRecorder,
    logger,
    logEvents,
    enqueueWebhook,
    runWorkerPass,
    jobRow,
    close: () => db.close(),
  };
}

export function expectNoLeaks(
  label: string,
  text: string,
  forbidden: readonly string[],
): void {
  for (const value of forbidden) {
    expect(text, `${label} leaked raw value ${value}`).not.toContain(value);
  }
}

export async function readDatabaseDump(context: Seam2Context): Promise<string> {
  const tables = await Promise.all([
    context.db.client.query("SELECT * FROM jobs"),
    context.db.client.query("SELECT * FROM review_runs"),
    context.db.client.query("SELECT * FROM pull_request_states"),
    context.db.client.query("SELECT * FROM findings"),
  ]);
  return JSON.stringify(tables.map((table) => table.rows));
}

export function analyticsRecorderDump(context: Seam2Context): string {
  return JSON.stringify({
    events: context.analyticsRecorder.events,
    violations: context.analyticsRecorder.violations,
  });
}

export function capturedLogsDump(context: Seam2Context): string {
  return JSON.stringify(context.logEvents);
}

export function githubEvidenceDump(context: Seam2Context): string {
  return JSON.stringify({
    comments: context.github.commentsFor(REF),
    checks: context.github.checksFor(REF),
    commentCalls: context.github.commentCalls,
    checkCalls: context.github.checkCalls,
  });
}
