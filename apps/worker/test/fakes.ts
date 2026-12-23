import type { CheckPresentation } from "../src/domain/review-formatters.js";
import type {
  CheckRunId,
  CommentId,
  HeadSha,
  PullRequestSnapshot,
  RepoPullRequestRef,
} from "../src/domain/review-types.js";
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

export interface RecordedCheckCall {
  readonly ref: RepoPullRequestRef;
  readonly headSha: HeadSha;
  readonly checkExternalId: string;
  readonly existingCheckRunId: CheckRunId | null;
  readonly status: CheckPresentation["status"];
  readonly conclusion: CheckPresentation["conclusion"] | null;
  readonly title: string;
  readonly summary: string;
  readonly detailsUrl: string;
}

export interface FakeCheckRun {
  readonly id: CheckRunId;
  readonly ref: RepoPullRequestRef;
  readonly headSha: HeadSha;
  readonly externalId: string;
  status: CheckPresentation["status"];
  conclusion: CheckPresentation["conclusion"] | null;
  title: string;
  summary: string;
  detailsUrl: string;
}

export class FakeGitHubGateway implements GitHubGateway {
  private snapshot: PullRequestSnapshot | null = null;
  private fetchFailure: unknown | null = null;
  private commentFailure: unknown | null = null;
  private checkFailure: unknown | null = null;
  private nextId = 1000;
  readonly fetchCalls: RecordedFetchCall[] = [];
  readonly commentCalls: RecordedCommentCall[] = [];
  readonly checkCalls: RecordedCheckCall[] = [];
  readonly comments = new Map<CommentId, FakeComment>();
  readonly checks = new Map<CheckRunId, FakeCheckRun>();

  setSnapshot(snapshot: PullRequestSnapshot): void {
    this.snapshot = snapshot;
  }

  setFetchFailure(error: unknown): void {
    this.fetchFailure = error;
  }

  setCommentFailure(error: unknown): void {
    this.commentFailure = error;
  }

  setCheckFailure(error: unknown): void {
    this.checkFailure = error;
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
    if (this.fetchFailure !== null) throw this.fetchFailure;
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
    if (this.commentFailure !== null) throw this.commentFailure;

    let existing: FakeComment | undefined;
    if (input.existingCommentId !== null) {
      existing = this.comments.get(input.existingCommentId);
      if (existing === undefined) throw new Error("fake_github_comment_missing");
      if (
        existing.ref.repositoryId !== input.ref.repositoryId ||
        existing.ref.prNumber !== input.ref.prNumber
      ) {
        throw new Error("fake_github_comment_mismatch");
      }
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

  checksFor(ref: RepoPullRequestRef): readonly FakeCheckRun[] {
    return [...this.checks.values()].filter(
      (check) =>
        check.ref.repositoryId === ref.repositoryId && check.ref.prNumber === ref.prNumber,
    );
  }

  async upsertReviewCheck(input: {
    readonly ref: RepoPullRequestRef;
    readonly headSha: HeadSha;
    readonly checkExternalId: string;
    readonly existingCheckRunId: CheckRunId | null;
    readonly presentation: CheckPresentation;
  }): Promise<{ readonly checkRunId: CheckRunId }> {
    const { ref, headSha, checkExternalId, existingCheckRunId, presentation } = input;
    this.checkCalls.push({
      ref,
      headSha,
      checkExternalId,
      existingCheckRunId,
      status: presentation.status,
      conclusion: presentation.conclusion ?? null,
      title: presentation.title,
      summary: presentation.summary,
      detailsUrl: presentation.detailsUrl,
    });
    if (this.checkFailure !== null) throw this.checkFailure;

    const matchesKey = (check: FakeCheckRun): boolean =>
      check.ref.repositoryId === ref.repositoryId &&
      check.ref.prNumber === ref.prNumber &&
      check.headSha === headSha &&
      check.externalId === checkExternalId;

    let existing: FakeCheckRun | undefined;
    if (existingCheckRunId !== null) {
      existing = this.checks.get(existingCheckRunId);
      if (existing === undefined) throw new Error("fake_github_check_missing");
      if (!matchesKey(existing)) throw new Error("fake_github_check_mismatch");
      if (
        [...this.checks.values()].some((check) => check.id !== existing?.id && matchesKey(check))
      ) {
        throw new Error("fake_github_second_check_forbidden");
      }
    } else {
      existing = [...this.checks.values()].find((check) => matchesKey(check));
    }

    if (existing !== undefined) {
      existing.status = presentation.status;
      existing.conclusion = presentation.conclusion ?? null;
      existing.title = presentation.title;
      existing.summary = presentation.summary;
      existing.detailsUrl = presentation.detailsUrl;
      return { checkRunId: existing.id };
    }

    if ([...this.checks.values()].some((check) => matchesKey(check))) {
      throw new Error("fake_github_second_check_forbidden");
    }

    const id = String(++this.nextId);
    this.checks.set(id, {
      id,
      ref,
      headSha,
      externalId: checkExternalId,
      status: presentation.status,
      conclusion: presentation.conclusion ?? null,
      title: presentation.title,
      summary: presentation.summary,
      detailsUrl: presentation.detailsUrl,
    });
    return { checkRunId: id };
  }
}
