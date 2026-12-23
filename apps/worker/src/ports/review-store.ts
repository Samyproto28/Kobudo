import type { ReconcilePlan } from "../domain/reconcile-findings.js";
import type {
  CheckRunId,
  CommentId,
  FindingRecord,
  HeadSha,
  PullRequestState,
  RepoPullRequestRef,
  ReviewOutcome,
  ReviewRun,
  ReviewRunId,
} from "../domain/review-types.js";

export interface ReviewStore {
  getPullRequestState(ref: RepoPullRequestRef): Promise<PullRequestState | null>;
  listFindings(ref: RepoPullRequestRef): Promise<readonly FindingRecord[]>;
  findReviewRun(ref: RepoPullRequestRef, headSha: HeadSha): Promise<ReviewRun | null>;
  beginReviewRun(input: {
    readonly ref: RepoPullRequestRef;
    readonly headSha: HeadSha;
    readonly checkExternalId: string;
    readonly now: Date;
  }): Promise<ReviewRun>;
  applyReconcilePlan(input: {
    readonly ref: RepoPullRequestRef;
    readonly runId: ReviewRunId;
    readonly headSha: HeadSha;
    readonly plan: ReconcilePlan;
    readonly now: Date;
  }): Promise<void>;
  saveCommentRef(input: {
    readonly ref: RepoPullRequestRef;
    readonly commentId: CommentId;
    readonly commentUrl: string;
    readonly now: Date;
  }): Promise<void>;
  saveCheckRun(input: {
    readonly runId: ReviewRunId;
    readonly checkRunId: CheckRunId;
    readonly now: Date;
  }): Promise<void>;
  completeReviewRun(input: {
    readonly runId: ReviewRunId;
    readonly outcome: ReviewOutcome;
    readonly now: Date;
  }): Promise<void>;
  markReviewRunInconclusive(input: {
    readonly runId: ReviewRunId;
    readonly reason: string;
    readonly checkRunId?: CheckRunId;
    readonly now: Date;
  }): Promise<void>;
}
