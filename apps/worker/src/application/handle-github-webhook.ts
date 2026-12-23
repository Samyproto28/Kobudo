import { createHmac, timingSafeEqual } from "node:crypto";
import type { JobAction, JobId, RepoPullRequestRef } from "../domain/review-types.js";
import type { Clock } from "../ports/clock.js";
import type { JobQueue } from "../ports/job-queue.js";

export type WebhookHandlingResult =
  | { readonly kind: "accepted"; readonly jobId: JobId; readonly duplicate: boolean }
  | { readonly kind: "ignored"; readonly reason: "unsupported_event" | "unsupported_action" }
  | {
      readonly kind: "rejected";
      readonly httpStatus: 400 | 401;
      readonly reason: "invalid_signature" | "invalid_payload";
    };

export async function handleGitHubWebhook(
  input: {
    readonly rawBody: Uint8Array;
    readonly signatureSha256: string | null;
    readonly eventName: string | null;
  },
  deps: {
    readonly webhookSecret: string;
    readonly jobs: JobQueue;
    readonly clock: Clock;
  },
): Promise<WebhookHandlingResult> {
  if (!isValidSignature(input.rawBody, input.signatureSha256, deps.webhookSecret)) {
    return { kind: "rejected", httpStatus: 401, reason: "invalid_signature" };
  }

  if (input.eventName !== "pull_request") {
    return { kind: "ignored", reason: "unsupported_event" };
  }

  const payload = parseJsonObject(input.rawBody);
  if (payload === null) {
    return { kind: "rejected", httpStatus: 400, reason: "invalid_payload" };
  }

  const action = parseAction(payload.action);
  if (action === "invalid") {
    return { kind: "rejected", httpStatus: 400, reason: "invalid_payload" };
  }
  if (action === "unsupported") {
    return { kind: "ignored", reason: "unsupported_action" };
  }

  const fields = parseMinimalFields(payload);
  if (fields === null) {
    return { kind: "rejected", httpStatus: 400, reason: "invalid_payload" };
  }

  const result = await deps.jobs.enqueueReview({
    ref: fields.ref,
    headSha: fields.headSha,
    action,
    now: deps.clock.now(),
  });

  return { kind: "accepted", jobId: result.job.id, duplicate: !result.created };
}

function isValidSignature(rawBody: Uint8Array, signatureSha256: string | null, secret: string): boolean {
  if (signatureSha256 === null || secret.length === 0) return false;
  const prefix = "sha256=";
  if (!signatureSha256.startsWith(prefix)) return false;
  const providedHex = signatureSha256.slice(prefix.length);
  if (!/^[0-9a-fA-F]{64}$/.test(providedHex)) return false;

  const expected = createHmac("sha256", secret).update(rawBody).digest();
  const provided = Buffer.from(providedHex, "hex");
  if (provided.length !== expected.length) return false;
  return timingSafeEqual(provided, expected);
}

function parseJsonObject(rawBody: Uint8Array): Record<string, unknown> | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder("utf-8").decode(rawBody));
  } catch {
    return null;
  }
  return isRecord(parsed) ? parsed : null;
}

function parseAction(value: unknown): JobAction | "unsupported" | "invalid" {
  if (typeof value !== "string" || value.trim().length === 0) return "invalid";
  if (value === "opened" || value === "synchronize" || value === "reopened") return value;
  return "unsupported";
}

function parseMinimalFields(
  payload: Record<string, unknown>,
): { readonly ref: RepoPullRequestRef; readonly headSha: string } | null {
  const installation = payload.installation;
  const repository = payload.repository;
  const pullRequest = payload.pull_request;
  if (!isRecord(installation) || !isRecord(repository) || !isRecord(pullRequest)) return null;

  const head = pullRequest.head;
  if (!isRecord(head)) return null;

  const installationId = installation.id;
  const repositoryId = repository.id;
  const repoFullName = repository.full_name;
  const prNumber = pullRequest.number;
  const headSha = head.sha;

  if (
    !isPositiveInteger(installationId) ||
    !isPositiveInteger(repositoryId) ||
    !isNonEmptyString(repoFullName) ||
    !isPositiveInteger(prNumber) ||
    !isNonEmptyString(headSha)
  ) {
    return null;
  }

  return {
    ref: { installationId, repositoryId, repoFullName, prNumber },
    headSha,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}
