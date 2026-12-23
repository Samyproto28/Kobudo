import type { CheckPresentation, CommentPresentation } from "../domain/review-formatters.js";
import type {
  CheckRunId,
  CommentId,
  HeadSha,
  PullRequestSnapshot,
  RepoPullRequestRef,
} from "../domain/review-types.js";

export interface GitHubGateway {
  fetchPullRequest(input: { readonly ref: RepoPullRequestRef }): Promise<PullRequestSnapshot>;

  upsertReviewComment(input: {
    readonly ref: RepoPullRequestRef;
    readonly existingCommentId: CommentId | null;
    readonly presentation: CommentPresentation;
  }): Promise<{ readonly commentId: CommentId; readonly url: string }>;

  upsertReviewCheck(input: {
    readonly ref: RepoPullRequestRef;
    readonly headSha: HeadSha;
    readonly checkExternalId: string;
    readonly existingCheckRunId: CheckRunId | null;
    readonly presentation: CheckPresentation;
  }): Promise<{ readonly checkRunId: CheckRunId }>;
}
