import { randomUUID } from "node:crypto";
import { and, asc, eq, sql } from "drizzle-orm";
import type { ReconcilePlan } from "../../domain/reconcile-findings.js";
import type {
  CheckRunId,
  CommentId,
  FindingRecord,
  HeadSha,
  PullRequestState,
  RepoPullRequestRef,
  ReviewOutcome,
  ReviewRun,
  ReviewRunId,
} from "../../domain/review-types.js";
import { SafeAppError } from "../../domain/error-codes.js";
import { isReviewSuperseded } from "../../domain/review-supersession.js";
import type { ReviewStore } from "../../ports/review-store.js";
import type { AppDb } from "./database.js";
import { refFromRow } from "./row-refs.js";
import { findings, pullRequestStates, reviewRuns } from "./schema.js";

type ReviewRunRow = typeof reviewRuns.$inferSelect;
type FindingRow = typeof findings.$inferSelect;
type PullRequestStateRow = typeof pullRequestStates.$inferSelect;

export class DrizzleReviewStore implements ReviewStore {
  constructor(private readonly db: AppDb) {}

  async getPullRequestState(ref: RepoPullRequestRef): Promise<PullRequestState | null> {
    const rows = await this.db
      .select()
      .from(pullRequestStates)
      .where(
        and(
          eq(pullRequestStates.repositoryId, ref.repositoryId),
          eq(pullRequestStates.prNumber, ref.prNumber),
        ),
      )
      .limit(1);
    const row = rows[0];
    return row === undefined ? null : rowToState(row);
  }

  async listFindings(ref: RepoPullRequestRef): Promise<readonly FindingRecord[]> {
    const rows = await this.db
      .select()
      .from(findings)
      .where(
        and(
          eq(findings.repositoryId, ref.repositoryId),
          eq(findings.prNumber, ref.prNumber),
        ),
      )
      .orderBy(asc(findings.file), asc(findings.line), asc(findings.ruleId), asc(findings.occurrence), asc(findings.id));
    return rows.map(rowToFinding);
  }

  async findReviewRun(ref: RepoPullRequestRef, headSha: HeadSha): Promise<ReviewRun | null> {
    const rows = await this.db
      .select()
      .from(reviewRuns)
      .where(
        and(
          eq(reviewRuns.repositoryId, ref.repositoryId),
          eq(reviewRuns.prNumber, ref.prNumber),
          eq(reviewRuns.headSha, headSha),
        ),
      )
      .limit(1);
    const row = rows[0];
    return row === undefined ? null : rowToReviewRun(row);
  }

  async beginReviewRun(input: {
    readonly ref: RepoPullRequestRef;
    readonly headSha: HeadSha;
    readonly checkExternalId: string;
    readonly now: Date;
  }): Promise<ReviewRun> {
    const inserted = await this.db
      .insert(reviewRuns)
      .values({
        id: randomUUID(),
        installationId: input.ref.installationId,
        repositoryId: input.ref.repositoryId,
        repoFullName: input.ref.repoFullName,
        prNumber: input.ref.prNumber,
        headSha: input.headSha,
        status: "in_progress",
        outcome: null,
        checkRunId: null,
        checkExternalId: input.checkExternalId,
        failureReason: null,
        startedAt: input.now,
        finishedAt: null,
      })
      .onConflictDoNothing({
        target: [reviewRuns.repositoryId, reviewRuns.prNumber, reviewRuns.headSha],
      })
      .returning();

    const created = inserted[0];
    if (created !== undefined) return rowToReviewRun(created);

    const existing = await this.db
      .select()
      .from(reviewRuns)
      .where(
        and(
          eq(reviewRuns.repositoryId, input.ref.repositoryId),
          eq(reviewRuns.prNumber, input.ref.prNumber),
          eq(reviewRuns.headSha, input.headSha),
        ),
      )
      .limit(1);
    const row = existing[0];
    if (row === undefined) {
      throw new SafeAppError("internal_error", "permanent");
    }
    return rowToReviewRun(row);
  }

  async applyReconcilePlan(input: {
    readonly ref: RepoPullRequestRef;
    readonly runId: ReviewRunId;
    readonly headSha: HeadSha;
    readonly plan: ReconcilePlan;
    readonly now: Date;
  }): Promise<void> {
    const { ref, headSha, plan, now } = input;
    await this.db.transaction(async (tx) => {
      const lockKey = `kobudo:pr:${ref.repositoryId}:${ref.prNumber}`;
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${lockKey}))`);

      const runRows = await tx
        .select()
        .from(reviewRuns)
        .where(eq(reviewRuns.id, input.runId))
        .limit(1);
      const currentRun = runRows[0];
      if (currentRun === undefined) {
        throw new SafeAppError("internal_error", "permanent");
      }

      const stateRows = await tx
        .select()
        .from(pullRequestStates)
        .where(
          and(
            eq(pullRequestStates.repositoryId, ref.repositoryId),
            eq(pullRequestStates.prNumber, ref.prNumber),
          ),
        )
        .limit(1);
      const currentState = stateRows[0];
      const currentLatestHeadSha = currentState?.latestReviewedHeadSha ?? null;
      let newerRunFinishedAt: Date | null = null;
      if (currentLatestHeadSha !== null && currentLatestHeadSha !== headSha) {
        const latestRows = await tx
          .select()
          .from(reviewRuns)
          .where(
            and(
              eq(reviewRuns.repositoryId, ref.repositoryId),
              eq(reviewRuns.prNumber, ref.prNumber),
              eq(reviewRuns.headSha, currentLatestHeadSha),
            ),
          )
          .limit(1);
        newerRunFinishedAt = latestRows[0]?.finishedAt ?? null;
      }
      if (
        isReviewSuperseded({
          currentLatestHeadSha,
          currentHeadSha: headSha,
          newerRunFinishedAt,
          currentRunStartedAt: currentRun.startedAt,
        })
      ) {
        throw new SafeAppError("stale_head", "permanent");
      }

      for (const observed of plan.create) {
        const inserted = await tx
          .insert(findings)
          .values({
            id: observed.id,
            installationId: ref.installationId,
            repositoryId: ref.repositoryId,
            repoFullName: ref.repoFullName,
            prNumber: ref.prNumber,
            ruleId: observed.ruleId,
            file: observed.file,
            line: observed.line,
            severity: observed.severity,
            fingerprintHex: observed.identity.fingerprintHex,
            occurrence: observed.identity.occurrence,
            status: "open",
            firstSeenHeadSha: headSha,
            lastSeenHeadSha: headSha,
            createdAt: now,
            updatedAt: now,
            resolvedAt: null,
          })
          .onConflictDoNothing()
          .returning({ id: findings.id });

        if (inserted.length === 0) {
          await tx
            .update(findings)
            .set({
              line: observed.line,
              severity: observed.severity,
              lastSeenHeadSha: headSha,
              updatedAt: now,
            })
            .where(
              and(
                eq(findings.repositoryId, ref.repositoryId),
                eq(findings.prNumber, ref.prNumber),
                eq(findings.ruleId, observed.ruleId),
                eq(findings.file, observed.file),
                eq(findings.fingerprintHex, observed.identity.fingerprintHex),
                eq(findings.occurrence, observed.identity.occurrence),
                eq(findings.status, "open"),
              ),
            );
        }
      }

      for (const kept of plan.keep) {
        await tx
          .update(findings)
          .set({
            line: kept.line,
            severity: kept.severity,
            lastSeenHeadSha: headSha,
            updatedAt: now,
          })
          .where(
            and(
              eq(findings.id, kept.id),
              eq(findings.repositoryId, ref.repositoryId),
              eq(findings.prNumber, ref.prNumber),
              eq(findings.status, "open"),
            ),
          );
      }

      for (const resolvedId of plan.resolve) {
        await tx
          .update(findings)
          .set({
            status: "resolved",
            resolvedAt: now,
            updatedAt: now,
          })
          .where(
            and(
              eq(findings.id, resolvedId),
              eq(findings.repositoryId, ref.repositoryId),
              eq(findings.prNumber, ref.prNumber),
              eq(findings.status, "open"),
            ),
          );
      }
    });
  }

  async saveCommentRef(input: {
    readonly ref: RepoPullRequestRef;
    readonly commentId: CommentId;
    readonly commentUrl: string;
    readonly now: Date;
  }): Promise<void> {
    await this.db
      .insert(pullRequestStates)
      .values({
        installationId: input.ref.installationId,
        repositoryId: input.ref.repositoryId,
        repoFullName: input.ref.repoFullName,
        prNumber: input.ref.prNumber,
        commentId: input.commentId,
        commentUrl: input.commentUrl,
        latestReviewedHeadSha: null,
        updatedAt: input.now,
      })
      .onConflictDoUpdate({
        target: [pullRequestStates.repositoryId, pullRequestStates.prNumber],
        set: {
          installationId: input.ref.installationId,
          repoFullName: input.ref.repoFullName,
          commentId: input.commentId,
          commentUrl: input.commentUrl,
          updatedAt: input.now,
        },
      });
  }

  async saveCheckRun(input: {
    readonly runId: ReviewRunId;
    readonly checkRunId: CheckRunId;
    readonly now: Date;
  }): Promise<void> {
    await this.db
      .update(reviewRuns)
      .set({ checkRunId: input.checkRunId })
      .where(eq(reviewRuns.id, input.runId));
  }

  async completeReviewRun(input: {
    readonly runId: ReviewRunId;
    readonly outcome: ReviewOutcome;
    readonly now: Date;
  }): Promise<void> {
    await this.db.transaction(async (tx) => {
      const runRows = await tx
        .select()
        .from(reviewRuns)
        .where(eq(reviewRuns.id, input.runId))
        .limit(1);
      const run = runRows[0];
      if (run === undefined) {
        throw new SafeAppError("internal_error", "permanent");
      }

      const lockKey = `kobudo:pr:${run.repositoryId}:${run.prNumber}`;
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${lockKey}))`);

      const stateRows = await tx
        .select()
        .from(pullRequestStates)
        .where(
          and(
            eq(pullRequestStates.repositoryId, run.repositoryId),
            eq(pullRequestStates.prNumber, run.prNumber),
          ),
        )
        .limit(1);
      const currentLatestHeadSha = stateRows[0]?.latestReviewedHeadSha ?? null;
      let newerRunFinishedAt: Date | null = null;
      if (currentLatestHeadSha !== null && currentLatestHeadSha !== run.headSha) {
        const latestRows = await tx
          .select()
          .from(reviewRuns)
          .where(
            and(
              eq(reviewRuns.repositoryId, run.repositoryId),
              eq(reviewRuns.prNumber, run.prNumber),
              eq(reviewRuns.headSha, currentLatestHeadSha),
            ),
          )
          .limit(1);
        newerRunFinishedAt = latestRows[0]?.finishedAt ?? null;
      }
      if (
        isReviewSuperseded({
          currentLatestHeadSha,
          currentHeadSha: run.headSha,
          newerRunFinishedAt,
          currentRunStartedAt: run.startedAt,
        })
      ) {
        throw new SafeAppError("stale_head", "permanent");
      }

      await tx
        .update(reviewRuns)
        .set({
          status: "completed",
          outcome: input.outcome,
          failureReason: null,
          finishedAt: input.now,
        })
        .where(eq(reviewRuns.id, input.runId));

      await tx
        .insert(pullRequestStates)
        .values({
          installationId: run.installationId,
          repositoryId: run.repositoryId,
          repoFullName: run.repoFullName,
          prNumber: run.prNumber,
          commentId: null,
          commentUrl: null,
          latestReviewedHeadSha: run.headSha,
          updatedAt: input.now,
        })
        .onConflictDoUpdate({
          target: [pullRequestStates.repositoryId, pullRequestStates.prNumber],
          set: {
            latestReviewedHeadSha: run.headSha,
            updatedAt: input.now,
          },
        });
    });
  }

  async markReviewRunInconclusive(input: {
    readonly runId: ReviewRunId;
    readonly reason: string;
    readonly checkRunId?: CheckRunId;
    readonly now: Date;
  }): Promise<void> {
    const update: {
      status: "inconclusive";
      outcome: null;
      failureReason: string;
      finishedAt: Date;
      checkRunId?: CheckRunId;
    } = {
      status: "inconclusive",
      outcome: null,
      failureReason: input.reason,
      finishedAt: input.now,
    };
    if (input.checkRunId !== undefined) update.checkRunId = input.checkRunId;
    await this.db.update(reviewRuns).set(update).where(eq(reviewRuns.id, input.runId));
  }
}

function rowToReviewRun(row: ReviewRunRow): ReviewRun {
  return {
    id: row.id,
    ref: refFromRow(row),
    headSha: row.headSha,
    status: row.status,
    outcome: row.outcome,
    checkRunId: row.checkRunId,
    checkExternalId: row.checkExternalId,
    failureReason: row.failureReason,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
  };
}

function rowToFinding(row: FindingRow): FindingRecord {
  return {
    id: row.id,
    ref: refFromRow(row),
    ruleId: row.ruleId,
    file: row.file,
    line: row.line,
    severity: row.severity,
    fingerprintHex: row.fingerprintHex,
    occurrence: row.occurrence,
    status: row.status,
    firstSeenHeadSha: row.firstSeenHeadSha,
    lastSeenHeadSha: row.lastSeenHeadSha,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    resolvedAt: row.resolvedAt,
  };
}

function rowToState(row: PullRequestStateRow): PullRequestState {
  return {
    ref: refFromRow(row),
    commentId: row.commentId,
    commentUrl: row.commentUrl,
    latestReviewedHeadSha: row.latestReviewedHeadSha,
    updatedAt: row.updatedAt,
  };
}
