export type InstallationId = number;
export type RepositoryId = number;
export type PullRequestNumber = number;
export type HeadSha = string;
export type JobId = string;

export interface RepoPullRequestRef {
  readonly installationId: InstallationId;
  readonly repositoryId: RepositoryId;
  readonly repoFullName: string;
  readonly prNumber: PullRequestNumber;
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
