import type { Severity } from "@kobudo/rules";
import type {
  FindingId,
  FindingRecord,
  HeadSha,
  ObservedFinding,
} from "./review-types.js";

export interface ReconcilePlan {
  readonly create: readonly ObservedFinding[];
  readonly keep: readonly {
    readonly id: FindingId;
    readonly line: number;
    readonly severity: Severity;
  }[];
  readonly resolve: readonly FindingId[];
  readonly ignoreResolved: readonly FindingId[];
  readonly activeForComment: readonly ObservedFinding[];
}

export function reconcileFindings(input: {
  readonly existing: readonly FindingRecord[];
  readonly observed: readonly ObservedFinding[];
  readonly headSha: HeadSha;
}): ReconcilePlan {
  const existingById = new Map<FindingId, FindingRecord>();
  for (const finding of input.existing) {
    if (!existingById.has(finding.id)) existingById.set(finding.id, finding);
  }

  const observedById = new Map<FindingId, ObservedFinding>();
  for (const finding of input.observed) {
    if (!observedById.has(finding.id)) observedById.set(finding.id, finding);
  }

  const create: ObservedFinding[] = [];
  const keep: { readonly id: FindingId; readonly line: number; readonly severity: Severity }[] = [];
  const resolve: FindingId[] = [];
  const ignoreResolved: FindingId[] = [];
  const activeForComment: ObservedFinding[] = [];

  for (const finding of observedById.values()) {
    const existing = existingById.get(finding.id);
    if (existing === undefined) {
      create.push(finding);
      activeForComment.push(finding);
      continue;
    }
    if (existing.status === "resolved") {
      ignoreResolved.push(finding.id);
      continue;
    }
    keep.push({ id: finding.id, line: finding.line, severity: finding.severity });
    activeForComment.push(finding);
  }

  for (const existing of existingById.values()) {
    if (existing.status === "resolved") {
      if (!ignoreResolved.includes(existing.id)) ignoreResolved.push(existing.id);
      continue;
    }
    if (!observedById.has(existing.id)) {
      resolve.push(existing.id);
    }
  }

  return { create, keep, resolve, ignoreResolved, activeForComment };
}
