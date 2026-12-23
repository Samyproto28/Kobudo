import type { HeadSha, JobAction, JobId, RepoPullRequestRef, ReviewJob } from "../domain/review-types.js";

export interface EnqueueReviewInput {
  readonly ref: RepoPullRequestRef;
  readonly headSha: HeadSha;
  readonly action: JobAction;
  readonly now: Date;
}

export interface EnqueueReviewResult {
  readonly job: ReviewJob;
  readonly created: boolean;
}

export interface JobQueue {
  enqueueReview(input: EnqueueReviewInput): Promise<EnqueueReviewResult>;
  claimNext(input: { readonly owner: string; readonly now: Date; readonly leaseMs: number }): Promise<ReviewJob | null>;
  complete(jobId: JobId, now: Date, owner?: string): Promise<void>;
  scheduleRetry(input: {
    readonly jobId: JobId;
    readonly availableAt: Date;
    readonly errorCode: string;
    readonly owner?: string;
  }): Promise<void>;
  markFailed(input: {
    readonly jobId: JobId;
    readonly now: Date;
    readonly errorCode: string;
    readonly owner?: string;
  }): Promise<void>;
}
