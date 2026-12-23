import type { FindingIdentity, HeadSha, RepoPullRequestRef } from "./review-types.js";

export function findingIdentityKey(identity: FindingIdentity): string {
  return JSON.stringify([
    "kobudo:finding-id:v1",
    identity.repositoryId,
    identity.prNumber,
    identity.ruleId,
    identity.file,
    identity.fingerprintHex,
    identity.occurrence,
  ]);
}

export function reviewCheckExternalId(ref: RepoPullRequestRef, headSha: HeadSha): string {
  return `kobudo-review:v1:${ref.repositoryId}:${ref.prNumber}:${headSha}`;
}
