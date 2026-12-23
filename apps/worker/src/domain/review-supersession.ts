import type { HeadSha } from "./review-types.js";

export interface ReviewSupersessionInput {
  readonly currentLatestHeadSha: HeadSha | null;
  readonly currentHeadSha: HeadSha;
  readonly newerRunFinishedAt: Date | null;
  readonly currentRunStartedAt: Date;
}

export function isReviewSuperseded(input: ReviewSupersessionInput): boolean {
  if (input.currentLatestHeadSha === null || input.currentLatestHeadSha === input.currentHeadSha) {
    return false;
  }
  if (input.newerRunFinishedAt === null) return false;
  return input.newerRunFinishedAt.getTime() > input.currentRunStartedAt.getTime();
}
