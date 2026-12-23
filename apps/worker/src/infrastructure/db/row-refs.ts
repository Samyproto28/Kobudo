import type { RepoPullRequestRef } from "../../domain/review-types.js";

export interface RepoPullRequestRowFields {
  readonly installationId: number;
  readonly repositoryId: number;
  readonly repoFullName: string;
  readonly prNumber: number;
}

export function refFromRow(row: RepoPullRequestRowFields): RepoPullRequestRef {
  return {
    installationId: row.installationId,
    repositoryId: row.repositoryId,
    repoFullName: row.repoFullName,
    prNumber: row.prNumber,
  };
}
