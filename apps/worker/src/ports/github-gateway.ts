import type { CommentPresentation } from "../domain/review-formatters.js";
import type {
  CommentId,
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
}
