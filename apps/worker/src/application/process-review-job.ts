import { analyzeDiff, type RuleFinding, type Severity } from "@kobudo/rules";
import { compareStrings } from "../domain/compare-strings.js";
import { normalizePullRequestDiff } from "../domain/diff-normalizer.js";
import { isSafeAppError, type SafeErrorCode } from "../domain/error-codes.js";
import { reconcileFindings } from "../domain/reconcile-findings.js";
import {
  inconclusiveReasonFor,
  renderReviewCheck,
  renderReviewComment,
  type KobudoCheckState,
} from "../domain/review-formatters.js";
import { isReviewSuperseded } from "../domain/review-supersession.js";
import type {
  CheckRunId,
  FindingId,
  JobId,
  ObservedFinding,
  PullRequestState,
  RepoPullRequestRef,
  ReviewJob,
  ReviewOutcome,
  ReviewRun,
  ReviewRunId,
} from "../domain/review-types.js";
import type { AnalyticsPort } from "../ports/analytics-port.js";
import type { Clock } from "../ports/clock.js";
import type { FingerprintService } from "../ports/fingerprint-service.js";
import type { GitHubGateway } from "../ports/github-gateway.js";
import type { JobQueue } from "../ports/job-queue.js";
import type { ReviewStore } from "../ports/review-store.js";
import type { SafeLogger } from "../ports/safe-logger.js";

export type WorkerTickResult =
  | { readonly kind: "idle" }
  | { readonly kind: "skipped_stale"; readonly jobId: JobId }
  | {
      readonly kind: "completed";
      readonly jobId: JobId;
      readonly reviewRunId: ReviewRunId;
      readonly outcome: ReviewOutcome;
    }
  | { readonly kind: "retried"; readonly jobId: JobId }
  | {
      readonly kind: "inconclusive";
      readonly jobId: JobId;
      readonly reviewRunId: ReviewRunId;
      readonly reason: string;
    };

export interface ProcessNextReviewJobDeps {
  readonly jobs: JobQueue;
  readonly reviews: ReviewStore;
  readonly github: GitHubGateway;
  readonly fingerprints: FingerprintService;
  readonly analytics: AnalyticsPort;
  readonly clock: Clock;
  readonly log: SafeLogger;
  readonly owner?: string;
  readonly leaseMs?: number;
}

const DEFAULT_OWNER = "kobudo-worker";
const DEFAULT_LEASE_MS = 60_000;
const RETRY_BACKOFF_BASE_MS = 1_000;
const RETRY_BACKOFF_MAX_MS = 60_000;

export async function processNextReviewJob(
  deps: ProcessNextReviewJobDeps,
): Promise<WorkerTickResult> {
  const owner = deps.owner ?? DEFAULT_OWNER;
  const job = await deps.jobs.claimNext({
    owner,
    now: deps.clock.now(),
    leaseMs: deps.leaseMs ?? DEFAULT_LEASE_MS,
  });
  if (job === null) {
    deps.log.log({ event: "worker_idle" });
    return { kind: "idle" };
  }

  deps.log.log({ event: "job_claimed", jobId: job.id });

  let reviewRun: ReviewRun | null = null;
  let checkRunId: CheckRunId | null = null;
  let pullRequestUrl = pullRequestWebUrl(job.ref);
  let commentUrl: string | null = null;

  try {
    const snapshot = await deps.github.fetchPullRequest({ ref: job.ref });
    if (snapshot.htmlUrl.length > 0) pullRequestUrl = snapshot.htmlUrl;
    if (snapshot.headSha !== job.headSha) {
      await settleStaleReviewRun(deps, job, checkRunId, pullRequestUrl, deps.clock.now());
      await deps.jobs.complete(job.id, deps.clock.now(), owner);
      return { kind: "skipped_stale", jobId: job.id };
    }

    const run = await deps.reviews.beginReviewRun({
      ref: job.ref,
      headSha: job.headSha,
      checkExternalId: deps.fingerprints.checkExternalId(job.ref, job.headSha),
      now: deps.clock.now(),
    });
    reviewRun = run;
    checkRunId = run.checkRunId;

    const progressCheck = await deps.github.upsertReviewCheck({
      ref: job.ref,
      headSha: job.headSha,
      checkExternalId: run.checkExternalId,
      existingCheckRunId: checkRunId,
      presentation: renderReviewCheck({
        state: { kind: "in_progress" },
        detailsUrl: pullRequestUrl,
      }),
    });
    checkRunId = progressCheck.checkRunId;
    await deps.reviews.saveCheckRun({
      runId: run.id,
      checkRunId: progressCheck.checkRunId,
      now: deps.clock.now(),
    });

    const diffInput = normalizePullRequestDiff(snapshot.files);
    const ruleFindings = analyzeDiff(diffInput);
    const observed = buildObservedFindings(ruleFindings, job.ref, deps.fingerprints);

    const existing = await deps.reviews.listFindings(job.ref);
    const plan = reconcileFindings({
      existing,
      observed,
      headSha: job.headSha,
    });

    await deps.reviews.applyReconcilePlan({
      ref: job.ref,
      runId: run.id,
      headSha: job.headSha,
      plan,
      now: deps.clock.now(),
    });

    const state = await deps.reviews.getPullRequestState(job.ref);
    if (await isSupersededByNewerRun(deps.reviews, job.ref, job.headSha, run.startedAt, state)) {
      await settleStaleReviewRun(deps, job, checkRunId, pullRequestUrl, deps.clock.now());
      await deps.jobs.complete(job.id, deps.clock.now(), owner);
      return { kind: "skipped_stale", jobId: job.id };
    }

    const presentation = renderReviewComment({
      headSha: job.headSha,
      filesReviewed: diffInput.files.length,
      activeFindings: plan.activeForComment,
    });
    const comment = await deps.github.upsertReviewComment({
      ref: job.ref,
      existingCommentId: state?.commentId ?? null,
      presentation,
    });
    commentUrl = comment.url;
    await deps.reviews.saveCommentRef({
      ref: job.ref,
      commentId: comment.commentId,
      commentUrl: comment.url,
      now: deps.clock.now(),
    });

    const activeFindings = plan.activeForComment;
    const outcome: ReviewOutcome = activeFindings.length === 0 ? "no_findings" : "findings";
    const checkState: KobudoCheckState =
      activeFindings.length === 0
        ? { kind: "no_findings", filesReviewed: diffInput.files.length }
        : {
            kind: "findings",
            total: activeFindings.length,
            bySeverity: countBySeverity(activeFindings),
            filesReviewed: diffInput.files.length,
          };
    const finalCheck = await deps.github.upsertReviewCheck({
      ref: job.ref,
      headSha: job.headSha,
      checkExternalId: run.checkExternalId,
      existingCheckRunId: checkRunId,
      presentation: renderReviewCheck({ state: checkState, detailsUrl: comment.url }),
    });
    checkRunId = finalCheck.checkRunId;
    await deps.reviews.saveCheckRun({
      runId: run.id,
      checkRunId: finalCheck.checkRunId,
      now: deps.clock.now(),
    });
    await deps.reviews.completeReviewRun({
      runId: run.id,
      outcome,
      now: deps.clock.now(),
    });
    await deps.jobs.complete(job.id, deps.clock.now(), owner);
    deps.log.log({ event: "job_completed", jobId: job.id });

    return {
      kind: "completed",
      jobId: job.id,
      reviewRunId: run.id,
      outcome,
    };
  } catch (error) {
    if (isSafeAppError(error) && error.code === "stale_head") {
      try {
        await settleStaleReviewRun(
          deps,
          job,
          checkRunId,
          commentUrl ?? pullRequestUrl,
          deps.clock.now(),
        );
      } catch (settleError) {
        return handleJobFailure(
          deps,
          job,
          owner,
          reviewRun,
          checkRunId,
          pullRequestUrl,
          commentUrl,
          settleError,
        );
      }
      await deps.jobs.complete(job.id, deps.clock.now(), owner);
      return { kind: "skipped_stale", jobId: job.id };
    }
    return handleJobFailure(
      deps,
      job,
      owner,
      reviewRun,
      checkRunId,
      pullRequestUrl,
      commentUrl,
      error,
    );
  }
}

async function handleJobFailure(
  deps: ProcessNextReviewJobDeps,
  job: ReviewJob,
  owner: string,
  existingRun: ReviewRun | null,
  knownCheckRunId: CheckRunId | null,
  pullRequestUrl: string,
  knownCommentUrl: string | null,
  error: unknown,
): Promise<WorkerTickResult> {
  const failure = classifyJobFailure(error);
  if (failure.retryable && job.attempts < job.maxAttempts) {
    return scheduleRetry(deps, job, owner, failure.errorCode);
  }
  return failReviewTerminally(
    deps,
    job,
    owner,
    existingRun,
    knownCheckRunId,
    pullRequestUrl,
    knownCommentUrl,
    failure.errorCode,
  );
}

async function settleStaleReviewRun(
  deps: ProcessNextReviewJobDeps,
  job: ReviewJob,
  knownCheckRunId: CheckRunId | null,
  pullRequestUrl: string,
  now: Date,
): Promise<void> {
  const run = await deps.reviews.findReviewRun(job.ref, job.headSha);
  if (run === null || run.status !== "in_progress") return;

  const reason = inconclusiveReasonFor("stale_head");
  let detailsUrl = pullRequestUrl;
  try {
    const state = await deps.reviews.getPullRequestState(job.ref);
    if (state?.commentUrl !== null && state?.commentUrl !== undefined) {
      detailsUrl = state.commentUrl;
    }
  } catch (error) {
    const errorCode = isSafeAppError(error) ? error.code : "internal_error";
    deps.log.log({ event: "worker_error", errorCode });
  }

  const published = await deps.github.upsertReviewCheck({
    ref: job.ref,
    headSha: job.headSha,
    checkExternalId: run.checkExternalId,
    existingCheckRunId: knownCheckRunId ?? run.checkRunId,
    presentation: renderReviewCheck({
      state: { kind: "inconclusive", reason },
      detailsUrl,
    }),
  });
  await deps.reviews.saveCheckRun({
    runId: run.id,
    checkRunId: published.checkRunId,
    now,
  });
  await deps.reviews.markReviewRunInconclusive({
    runId: run.id,
    reason,
    checkRunId: published.checkRunId,
    now,
  });
}

async function isSupersededByNewerRun(
  reviews: ReviewStore,
  ref: RepoPullRequestRef,
  headSha: string,
  startedAt: Date,
  state: PullRequestState | null,
): Promise<boolean> {
  const currentLatestHeadSha = state?.latestReviewedHeadSha ?? null;
  if (currentLatestHeadSha === null || currentLatestHeadSha === headSha) return false;
  const newerRun = await reviews.findReviewRun(ref, currentLatestHeadSha);
  return isReviewSuperseded({
    currentLatestHeadSha,
    currentHeadSha: headSha,
    newerRunFinishedAt: newerRun?.finishedAt ?? null,
    currentRunStartedAt: startedAt,
  });
}

interface JobFailureClassification {
  readonly errorCode: SafeErrorCode;
  readonly retryable: boolean;
}

function classifyJobFailure(error: unknown): JobFailureClassification {
  if (!isSafeAppError(error)) {
    return { errorCode: "internal_error", retryable: true };
  }
  if (error.code === "internal_error") {
    return { errorCode: "internal_error", retryable: true };
  }
  return { errorCode: error.code, retryable: error.classification === "transient" };
}

function retryBackoffMs(attempts: number): number {
  const exponent = Math.max(0, attempts - 1);
  const delay = RETRY_BACKOFF_BASE_MS * 2 ** exponent;
  return Math.min(delay, RETRY_BACKOFF_MAX_MS);
}

async function scheduleRetry(
  deps: ProcessNextReviewJobDeps,
  job: ReviewJob,
  owner: string,
  errorCode: SafeErrorCode,
): Promise<WorkerTickResult> {
  const now = deps.clock.now();
  const availableAt = new Date(now.getTime() + retryBackoffMs(job.attempts));
  await deps.jobs.scheduleRetry({
    jobId: job.id,
    availableAt,
    errorCode,
    owner,
  });
  deps.log.log({ event: "job_retry_scheduled", jobId: job.id, errorCode });
  return { kind: "retried", jobId: job.id };
}

async function failReviewTerminally(
  deps: ProcessNextReviewJobDeps,
  job: ReviewJob,
  owner: string,
  existingRun: ReviewRun | null,
  knownCheckRunId: CheckRunId | null,
  pullRequestUrl: string,
  knownCommentUrl: string | null,
  errorCode: SafeErrorCode,
): Promise<WorkerTickResult> {
  const now = deps.clock.now();
  const run =
    existingRun ??
    (await deps.reviews.beginReviewRun({
      ref: job.ref,
      headSha: job.headSha,
      checkExternalId: deps.fingerprints.checkExternalId(job.ref, job.headSha),
      now,
    }));

  const reason = inconclusiveReasonFor(errorCode);
  let checkRunId = knownCheckRunId ?? run.checkRunId;
  let detailsUrl = knownCommentUrl ?? pullRequestUrl;
  if (knownCommentUrl === null) {
    try {
      const state = await deps.reviews.getPullRequestState(job.ref);
      if (state?.commentUrl !== null && state?.commentUrl !== undefined) {
        detailsUrl = state.commentUrl;
      }
    } catch (stateError) {
      const stateErrorCode = isSafeAppError(stateError) ? stateError.code : "internal_error";
      deps.log.log({ event: "worker_error", errorCode: stateErrorCode });
    }
  }

  try {
    const published = await deps.github.upsertReviewCheck({
      ref: job.ref,
      headSha: job.headSha,
      checkExternalId: run.checkExternalId,
      existingCheckRunId: checkRunId,
      presentation: renderReviewCheck({
        state: { kind: "inconclusive", reason },
        detailsUrl,
      }),
    });
    checkRunId = published.checkRunId;
    await deps.reviews.saveCheckRun({
      runId: run.id,
      checkRunId: published.checkRunId,
      now,
    });
  } catch (publishError) {
    const publishErrorCode = isSafeAppError(publishError) ? publishError.code : "internal_error";
    deps.log.log({ event: "worker_error", errorCode: publishErrorCode });
  }

  if (checkRunId !== null) {
    await deps.reviews.markReviewRunInconclusive({
      runId: run.id,
      reason,
      checkRunId,
      now,
    });
  } else {
    await deps.reviews.markReviewRunInconclusive({ runId: run.id, reason, now });
  }
  await deps.jobs.markFailed({
    jobId: job.id,
    now,
    errorCode,
    owner,
  });
  deps.log.log({ event: "job_failed", jobId: job.id, errorCode });

  return {
    kind: "inconclusive",
    jobId: job.id,
    reviewRunId: run.id,
    reason,
  };
}

function pullRequestWebUrl(ref: RepoPullRequestRef): string {
  return `https://github.com/${ref.repoFullName}/pull/${ref.prNumber}`;
}

function countBySeverity(
  findings: readonly ObservedFinding[],
): Readonly<Record<Severity, number>> {
  const counts: Record<Severity, number> = { high: 0, medium: 0, low: 0 };
  for (const finding of findings) {
    counts[finding.severity] += 1;
  }
  return counts;
}

export function buildObservedFindings(
  ruleFindings: readonly RuleFinding[],
  ref: { readonly repositoryId: number; readonly prNumber: number },
  fingerprints: FingerprintService,
): readonly ObservedFinding[] {
  const byId = new Map<FindingId, ObservedFinding>();
  for (const finding of ruleFindings) {
    const fingerprintHex = fingerprints.fingerprint({ normalized: finding.pattern.normalized });
    const identity = {
      repositoryId: ref.repositoryId,
      prNumber: ref.prNumber,
      ruleId: finding.ruleId,
      file: finding.file,
      fingerprintHex,
      occurrence: finding.pattern.occurrence,
    };
    const id = fingerprints.findingId(identity);
    if (byId.has(id)) continue;
    byId.set(id, {
      id,
      identity,
      ruleId: finding.ruleId,
      severity: finding.severity,
      title: finding.title,
      file: finding.file,
      line: finding.line,
      explanation: finding.explanation,
      impact: finding.impact,
    });
  }
  return [...byId.values()].sort((a, b) => compareStrings(a.id, b.id));
}
