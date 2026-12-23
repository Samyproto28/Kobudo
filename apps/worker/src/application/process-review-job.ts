import { analyzeDiff, type RuleFinding, type Severity } from "@kobudo/rules";
import { normalizePullRequestDiff } from "../domain/diff-normalizer.js";
import { isSafeAppError, SafeAppError } from "../domain/error-codes.js";
import { reconcileFindings } from "../domain/reconcile-findings.js";
import {
  inconclusiveReasonFor,
  renderReviewCheck,
  renderReviewComment,
  type KobudoCheckState,
} from "../domain/review-formatters.js";
import type {
  CheckRunId,
  FindingId,
  JobId,
  ObservedFinding,
  RepoPullRequestRef,
  ReviewJob,
  ReviewOutcome,
  ReviewRun,
  ReviewRunId,
} from "../domain/review-types.js";
import type { Clock } from "../ports/clock.js";
import type { FingerprintService } from "../ports/fingerprint-service.js";
import type { GitHubGateway } from "../ports/github-gateway.js";
import type { JobQueue } from "../ports/job-queue.js";
import type { ReviewStore } from "../ports/review-store.js";
import type { SafeLogger } from "../ports/safe-logger.js";

export type WorkerTickResult =
  | { readonly kind: "idle" }
  | {
      readonly kind: "completed";
      readonly jobId: JobId;
      readonly reviewRunId: ReviewRunId;
      readonly outcome: ReviewOutcome;
    }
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
  readonly clock: Clock;
  readonly log: SafeLogger;
  readonly owner?: string;
  readonly leaseMs?: number;
}

const DEFAULT_OWNER = "kobudo-worker";
const DEFAULT_LEASE_MS = 60_000;

export async function processNextReviewJob(
  deps: ProcessNextReviewJobDeps,
): Promise<WorkerTickResult> {
  const job = await deps.jobs.claimNext({
    owner: deps.owner ?? DEFAULT_OWNER,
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
  let detailsUrl = pullRequestWebUrl(job.ref);

  try {
    const snapshot = await deps.github.fetchPullRequest({ ref: job.ref });
    if (snapshot.htmlUrl.length > 0) detailsUrl = snapshot.htmlUrl;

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
        detailsUrl,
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
    detailsUrl = comment.url;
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
      presentation: renderReviewCheck({ state: checkState, detailsUrl }),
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
    await deps.jobs.complete(job.id, deps.clock.now());
    deps.log.log({ event: "job_completed", jobId: job.id });

    return {
      kind: "completed",
      jobId: job.id,
      reviewRunId: run.id,
      outcome,
    };
  } catch (error) {
    if (error instanceof SafeAppError && error.classification === "permanent") {
      return failReviewPermanently(deps, job, reviewRun, checkRunId, detailsUrl, error);
    }
    throw error;
  }
}

async function failReviewPermanently(
  deps: ProcessNextReviewJobDeps,
  job: ReviewJob,
  existingRun: ReviewRun | null,
  knownCheckRunId: CheckRunId | null,
  detailsUrl: string,
  error: SafeAppError,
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

  const reason = inconclusiveReasonFor(error.code);
  let checkRunId = knownCheckRunId ?? run.checkRunId;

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
    const errorCode = isSafeAppError(publishError) ? publishError.code : "internal_error";
    deps.log.log({ event: "worker_error", errorCode });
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
    errorCode: error.code,
  });
  deps.log.log({ event: "job_failed", jobId: job.id, errorCode: error.code });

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
  return [...byId.values()].sort((a, b) => {
    if (a.id < b.id) return -1;
    if (a.id > b.id) return 1;
    return 0;
  });
}
