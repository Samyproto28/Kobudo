import { randomUUID } from "node:crypto";
import { and, asc, eq, lte, or, sql } from "drizzle-orm";
import { toSafeErrorCode } from "../../domain/error-codes.js";
import type { JobAction, ReviewJob, ReviewJobKind } from "../../domain/review-types.js";
import type { EnqueueReviewInput, EnqueueReviewResult, JobQueue } from "../../ports/job-queue.js";
import type { AppDb } from "./database.js";
import { refFromRow } from "./row-refs.js";
import { jobs, type JobStatus } from "./schema.js";

type JobRow = typeof jobs.$inferSelect;

const DEFAULT_MAX_ATTEMPTS = 5;

export class DrizzleJobQueue implements JobQueue {
  constructor(private readonly db: AppDb) {}

  async enqueueReview(input: EnqueueReviewInput): Promise<EnqueueReviewResult> {
    const dedupeKey = `${input.ref.repositoryId}:${input.ref.prNumber}:${input.headSha}`;
    const inserted = await this.db
      .insert(jobs)
      .values({
        id: randomUUID(),
        kind: "review_pull_request" satisfies ReviewJobKind,
        installationId: input.ref.installationId,
        repositoryId: input.ref.repositoryId,
        repoFullName: input.ref.repoFullName,
        prNumber: input.ref.prNumber,
        headSha: input.headSha,
        action: input.action satisfies JobAction,
        dedupeKey,
        status: "pending" satisfies JobStatus,
        attempts: 0,
        maxAttempts: DEFAULT_MAX_ATTEMPTS,
        availableAt: input.now,
        createdAt: input.now,
        updatedAt: input.now,
      })
      .onConflictDoNothing({ target: jobs.dedupeKey })
      .returning();

    const createdRow = inserted[0];
    if (createdRow !== undefined) {
      return { job: rowToReviewJob(createdRow), created: true };
    }

    const existing = await this.db.select().from(jobs).where(eq(jobs.dedupeKey, dedupeKey)).limit(1);
    const existingRow = existing[0];
    if (existingRow === undefined) {
      throw new Error("job_enqueue_conflict_missing_row");
    }
    return { job: rowToReviewJob(existingRow), created: false };
  }

  async claimNext(input: { readonly owner: string; readonly now: Date; readonly leaseMs: number }): Promise<ReviewJob | null> {
    const leaseUntil = new Date(input.now.getTime() + input.leaseMs);
    return this.db.transaction(async (tx) => {
      const claimable = or(
        and(
          eq(jobs.status, "pending"),
          lte(jobs.availableAt, input.now),
          sql`${jobs.attempts} < ${jobs.maxAttempts}`,
        ),
        and(eq(jobs.status, "leased"), lte(jobs.leaseUntil, input.now)),
      );
      const selected = await tx
        .select({ id: jobs.id })
        .from(jobs)
        .where(claimable)
        .orderBy(asc(jobs.availableAt), asc(jobs.createdAt))
        .limit(1)
        .for("update", { skipLocked: true });

      const target = selected[0];
      if (target === undefined) return null;

      const updated = await tx
        .update(jobs)
        .set({
          status: "leased",
          attempts: sql<number>`least(${jobs.attempts} + 1, ${jobs.maxAttempts})`,
          leaseOwner: input.owner,
          leaseUntil,
          updatedAt: input.now,
        })
        .where(eq(jobs.id, target.id))
        .returning();

      const row = updated[0];
      return row === undefined ? null : rowToReviewJob(row);
    });
  }

  async complete(jobId: string, now: Date, owner?: string): Promise<void> {
    const conditions = [eq(jobs.id, jobId), eq(jobs.status, "leased")];
    if (owner !== undefined) conditions.push(eq(jobs.leaseOwner, owner));
    await this.db
      .update(jobs)
      .set({
        status: "completed",
        leaseOwner: null,
        leaseUntil: null,
        lastErrorCode: null,
        updatedAt: now,
      })
      .where(and(...conditions));
  }

  async scheduleRetry(input: {
    readonly jobId: string;
    readonly availableAt: Date;
    readonly errorCode: string;
    readonly owner?: string;
  }): Promise<void> {
    const conditions = [eq(jobs.id, input.jobId), eq(jobs.status, "leased")];
    if (input.owner !== undefined) conditions.push(eq(jobs.leaseOwner, input.owner));
    await this.db
      .update(jobs)
      .set({
        status: "pending",
        availableAt: input.availableAt,
        leaseOwner: null,
        leaseUntil: null,
        lastErrorCode: toSafeErrorCode(input.errorCode),
        updatedAt: input.availableAt,
      })
      .where(and(...conditions));
  }

  async markFailed(input: {
    readonly jobId: string;
    readonly now: Date;
    readonly errorCode: string;
    readonly owner?: string;
  }): Promise<void> {
    const conditions = [eq(jobs.id, input.jobId), eq(jobs.status, "leased")];
    if (input.owner !== undefined) conditions.push(eq(jobs.leaseOwner, input.owner));
    await this.db
      .update(jobs)
      .set({
        status: "failed",
        leaseOwner: null,
        leaseUntil: null,
        lastErrorCode: toSafeErrorCode(input.errorCode),
        updatedAt: input.now,
      })
      .where(and(...conditions));
  }
}

function rowToReviewJob(row: JobRow): ReviewJob {
  return {
    id: row.id,
    kind: row.kind,
    ref: refFromRow(row),
    headSha: row.headSha,
    action: row.action,
    attempts: row.attempts,
    maxAttempts: row.maxAttempts,
  };
}
