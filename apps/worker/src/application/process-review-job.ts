import { analyzeDiff, type RuleFinding } from "@kobudo/rules";
import { normalizePullRequestDiff } from "../domain/diff-normalizer.js";
import { reconcileFindings } from "../domain/reconcile-findings.js";
import { renderReviewComment } from "../domain/review-formatters.js";
import type {
  FindingId,
  JobId,
  ObservedFinding,
  ReviewOutcome,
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

  const snapshot = await deps.github.fetchPullRequest({ ref: job.ref });
  const reviewRun = await deps.reviews.beginReviewRun({
    ref: job.ref,
    headSha: job.headSha,
    checkExternalId: deps.fingerprints.checkExternalId(job.ref, job.headSha),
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
    runId: reviewRun.id,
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
  await deps.reviews.saveCommentRef({
    ref: job.ref,
    commentId: comment.commentId,
    commentUrl: comment.url,
    now: deps.clock.now(),
  });

  const outcome: ReviewOutcome = plan.activeForComment.length === 0 ? "no_findings" : "findings";
  await deps.reviews.completeReviewRun({
    runId: reviewRun.id,
    outcome,
    now: deps.clock.now(),
  });
  await deps.jobs.complete(job.id, deps.clock.now());
  deps.log.log({ event: "job_completed", jobId: job.id });

  return {
    kind: "completed",
    jobId: job.id,
    reviewRunId: reviewRun.id,
    outcome,
  };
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
