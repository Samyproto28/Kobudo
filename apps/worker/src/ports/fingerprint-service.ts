import type { PatternDescriptor } from "@kobudo/rules";
import type {
  FindingId,
  FindingIdentity,
  FingerprintHex,
  HeadSha,
  RepoPullRequestRef,
} from "../domain/review-types.js";

export interface FingerprintService {
  fingerprint(descriptor: Pick<PatternDescriptor, "normalized">): FingerprintHex;
  findingId(identity: FindingIdentity): FindingId;
  checkExternalId(ref: RepoPullRequestRef, headSha: HeadSha): string;
}
