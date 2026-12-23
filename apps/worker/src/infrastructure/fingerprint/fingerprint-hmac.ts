import { createHash, createHmac } from "node:crypto";
import type { PatternDescriptor } from "@kobudo/rules";
import { findingIdentityKey, reviewCheckExternalId } from "../../domain/finding-identity.js";
import type {
  FindingId,
  FindingIdentity,
  FingerprintHex,
  HeadSha,
  RepoPullRequestRef,
} from "../../domain/review-types.js";
import type { FingerprintService } from "../../ports/fingerprint-service.js";

export class FingerprintHmac implements FingerprintService {
  private readonly secret: string;

  constructor(secret: string) {
    if (secret.trim().length === 0) {
      throw new Error("FINDING_HMAC_SECRET is required");
    }
    this.secret = secret;
  }

  fingerprint(descriptor: Pick<PatternDescriptor, "normalized">): FingerprintHex {
    return createHmac("sha256", this.secret).update(descriptor.normalized).digest("hex");
  }

  findingId(identity: FindingIdentity): FindingId {
    return createHash("sha256").update(findingIdentityKey(identity)).digest("hex");
  }

  checkExternalId(ref: RepoPullRequestRef, headSha: HeadSha): string {
    return reviewCheckExternalId(ref, headSha);
  }
}
