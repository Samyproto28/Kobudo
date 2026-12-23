import type { RuleId, Severity } from "@kobudo/rules";

export type InstallationId = number;
export type RepositoryId = number;
export type PullRequestNumber = number;
export type HeadSha = string;
export type CommentId = string;
export type CheckRunId = string;
export type FindingId = string;
export type FingerprintHex = string;
export type ReviewRunId = string;
export type JobId = string;

export interface RepoPullRequestRef {
  readonly installationId: InstallationId;
  readonly repositoryId: RepositoryId;
  readonly repoFullName: string;
  readonly prNumber: PullRequestNumber;
}

export interface PullRequestSnapshot {
  readonly ref: RepoPullRequestRef;
  readonly headSha: HeadSha;
  readonly htmlUrl: string;
  readonly files: readonly { readonly path: string; readonly patch: string | null }[];
}

export type FindingStatus = "open" | "resolved";
export type ReviewRunStatus = "in_progress" | "completed" | "inconclusive";
export type ReviewOutcome = "no_findings" | "findings";

export interface PullRequestState {
  readonly ref: RepoPullRequestRef;
  readonly commentId: CommentId | null;
  readonly commentUrl: string | null;
  readonly latestReviewedHeadSha: HeadSha | null;
  readonly updatedAt: Date;
}

export interface ReviewRun {
  readonly id: ReviewRunId;
  readonly ref: RepoPullRequestRef;
  readonly headSha: HeadSha;
  readonly status: ReviewRunStatus;
  readonly outcome: ReviewOutcome | null;
  readonly checkRunId: CheckRunId | null;
  readonly checkExternalId: string;
  readonly failureReason: string | null;
  readonly startedAt: Date;
  readonly finishedAt: Date | null;
}

export interface FindingIdentity {
  readonly repositoryId: RepositoryId;
  readonly prNumber: PullRequestNumber;
  readonly ruleId: RuleId;
  readonly file: string;
  readonly fingerprintHex: FingerprintHex;
  readonly occurrence: number;
}

export interface FindingRecord {
  readonly id: FindingId;
  readonly ref: RepoPullRequestRef;
  readonly ruleId: RuleId;
  readonly file: string;
  readonly line: number;
  readonly severity: Severity;
  readonly fingerprintHex: FingerprintHex;
  readonly occurrence: number;
  readonly status: FindingStatus;
  readonly firstSeenHeadSha: HeadSha;
  readonly lastSeenHeadSha: HeadSha;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly resolvedAt: Date | null;
}

export interface ObservedFinding {
  readonly id: FindingId;
  readonly identity: FindingIdentity;
  readonly ruleId: RuleId;
  readonly severity: Severity;
  readonly title: string;
  readonly file: string;
  readonly line: number;
  readonly explanation: string;
  readonly impact: string;
}

export type JobAction = "opened" | "synchronize" | "reopened";
export type ReviewJobKind = "review_pull_request";

export interface ReviewJob {
  readonly id: JobId;
  readonly kind: ReviewJobKind;
  readonly ref: RepoPullRequestRef;
  readonly headSha: HeadSha;
  readonly action: JobAction;
  readonly attempts: number;
  readonly maxAttempts: number;
}
