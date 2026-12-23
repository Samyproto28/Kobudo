import type { CommentId, PullRequestSnapshot, RepoPullRequestRef } from "../src/domain/review-types.js";
import type { GitHubGateway } from "../src/ports/github-gateway.js";

export interface RecordedFetchCall {
  readonly ref: RepoPullRequestRef;
}

export interface RecordedCommentCall {
  readonly ref: RepoPullRequestRef;
  readonly existingCommentId: CommentId | null;
  readonly marker: string;
}

export interface FakeComment {
  readonly id: CommentId;
  readonly ref: RepoPullRequestRef;
  readonly url: string;
  body: string;
}

export class FakeGitHubGateway implements GitHubGateway {
  private snapshot: PullRequestSnapshot | null = null;
  private nextId = 1000;
  readonly fetchCalls: RecordedFetchCall[] = [];
  readonly commentCalls: RecordedCommentCall[] = [];
  readonly comments = new Map<CommentId, FakeComment>();

  setSnapshot(snapshot: PullRequestSnapshot): void {
    this.snapshot = snapshot;
  }

  seedComment(input: {
    readonly ref: RepoPullRequestRef;
    readonly body: string;
    readonly id?: CommentId;
    readonly url?: string;
  }): FakeComment {
    const id = input.id ?? String(++this.nextId);
    const comment: FakeComment = {
      id,
      ref: input.ref,
      url:
        input.url ??
        `https://github.com/${input.ref.repoFullName}/pull/${input.ref.prNumber}#issuecomment-${id}`,
      body: input.body,
    };
    this.comments.set(id, comment);
    return comment;
  }

  commentsFor(ref: RepoPullRequestRef): readonly FakeComment[] {
    return [...this.comments.values()].filter(
      (comment) =>
        comment.ref.repositoryId === ref.repositoryId && comment.ref.prNumber === ref.prNumber,
    );
  }

  async fetchPullRequest(input: { readonly ref: RepoPullRequestRef }): Promise<PullRequestSnapshot> {
    this.fetchCalls.push({ ref: input.ref });
    if (this.snapshot === null) throw new Error("fake_github_snapshot_missing");
    return this.snapshot;
  }

  async upsertReviewComment(input: {
    readonly ref: RepoPullRequestRef;
    readonly existingCommentId: CommentId | null;
    readonly presentation: { readonly marker: string; readonly body: string };
  }): Promise<{ readonly commentId: CommentId; readonly url: string }> {
    this.commentCalls.push({
      ref: input.ref,
      existingCommentId: input.existingCommentId,
      marker: input.presentation.marker,
    });

    let existing: FakeComment | undefined;
    if (input.existingCommentId !== null) {
      existing = this.comments.get(input.existingCommentId);
      if (existing === undefined) throw new Error("fake_github_comment_missing");
    } else {
      existing = this.commentsFor(input.ref).find((comment) =>
        comment.body.includes(input.presentation.marker),
      );
    }

    if (existing !== undefined) {
      existing.body = input.presentation.body;
      return { commentId: existing.id, url: existing.url };
    }

    if (this.commentsFor(input.ref).length > 0) {
      throw new Error("fake_github_second_comment_forbidden");
    }

    const id = String(++this.nextId);
    const url = `https://github.com/${input.ref.repoFullName}/pull/${input.ref.prNumber}#issuecomment-${id}`;
    this.comments.set(id, {
      id,
      ref: input.ref,
      url,
      body: input.presentation.body,
    });
    return { commentId: id, url };
  }
}
