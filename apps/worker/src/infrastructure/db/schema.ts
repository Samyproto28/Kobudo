import type { RuleId, Severity } from "@kobudo/rules";
import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type {
  FindingStatus,
  JobAction,
  ReviewJobKind,
  ReviewOutcome,
  ReviewRunStatus,
} from "../../domain/review-types.js";

export type JobStatus = "pending" | "leased" | "completed" | "failed";

export const jobs = pgTable(
  "jobs",
  {
    id: uuid("id").primaryKey(),
    kind: text("kind").$type<ReviewJobKind>().notNull(),
    installationId: integer("installation_id").notNull(),
    repositoryId: integer("repository_id").notNull(),
    repoFullName: text("repo_full_name").notNull(),
    prNumber: integer("pr_number").notNull(),
    headSha: text("head_sha").notNull(),
    action: text("action").$type<JobAction>().notNull(),
    dedupeKey: text("dedupe_key").notNull(),
    status: text("status").$type<JobStatus>().notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(5),
    availableAt: timestamp("available_at", { withTimezone: true }).notNull(),
    leaseOwner: text("lease_owner"),
    leaseUntil: timestamp("lease_until", { withTimezone: true }),
    lastErrorCode: text("last_error_code"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex("jobs_dedupe_key_unique").on(table.dedupeKey),
    index("jobs_claim_idx").on(table.status, table.availableAt, table.leaseUntil),
    check("jobs_kind_check", sql`${table.kind} = 'review_pull_request'`),
    check("jobs_action_check", sql`${table.action} in ('opened', 'synchronize', 'reopened')`),
    check("jobs_status_check", sql`${table.status} in ('pending', 'leased', 'completed', 'failed')`),
    check("jobs_attempts_check", sql`${table.attempts} >= 0 and ${table.maxAttempts} > 0`),
  ],
);

export const reviewRuns = pgTable(
  "review_runs",
  {
    id: uuid("id").primaryKey(),
    installationId: integer("installation_id").notNull(),
    repositoryId: integer("repository_id").notNull(),
    repoFullName: text("repo_full_name").notNull(),
    prNumber: integer("pr_number").notNull(),
    headSha: text("head_sha").notNull(),
    status: text("status").$type<ReviewRunStatus>().notNull(),
    outcome: text("outcome").$type<ReviewOutcome>(),
    checkRunId: text("check_run_id"),
    checkExternalId: text("check_external_id").notNull(),
    failureReason: text("failure_reason"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("review_runs_ref_head_unique").on(table.repositoryId, table.prNumber, table.headSha),
    check(
      "review_runs_status_check",
      sql`${table.status} in ('in_progress', 'completed', 'inconclusive')`,
    ),
    check(
      "review_runs_outcome_check",
      sql`${table.outcome} is null or ${table.outcome} in ('no_findings', 'findings')`,
    ),
  ],
);

export const pullRequestStates = pgTable(
  "pull_request_states",
  {
    installationId: integer("installation_id").notNull(),
    repositoryId: integer("repository_id").notNull(),
    repoFullName: text("repo_full_name").notNull(),
    prNumber: integer("pr_number").notNull(),
    commentId: text("comment_id"),
    commentUrl: text("comment_url"),
    latestReviewedHeadSha: text("latest_reviewed_head_sha"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex("pull_request_states_ref_unique").on(table.repositoryId, table.prNumber),
  ],
);

export const findings = pgTable(
  "findings",
  {
    id: text("id").primaryKey(),
    installationId: integer("installation_id").notNull(),
    repositoryId: integer("repository_id").notNull(),
    repoFullName: text("repo_full_name").notNull(),
    prNumber: integer("pr_number").notNull(),
    ruleId: text("rule_id").$type<RuleId>().notNull(),
    file: text("file").notNull(),
    line: integer("line").notNull(),
    severity: text("severity").$type<Severity>().notNull(),
    fingerprintHex: text("fingerprint_hex").notNull(),
    occurrence: integer("occurrence").notNull(),
    status: text("status").$type<FindingStatus>().notNull(),
    firstSeenHeadSha: text("first_seen_head_sha").notNull(),
    lastSeenHeadSha: text("last_seen_head_sha").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("findings_identity_unique").on(
      table.repositoryId,
      table.prNumber,
      table.ruleId,
      table.file,
      table.fingerprintHex,
      table.occurrence,
    ),
    check("findings_status_check", sql`${table.status} in ('open', 'resolved')`),
    check("findings_severity_check", sql`${table.severity} in ('high', 'medium', 'low')`),
    check("findings_line_check", sql`${table.line} >= 1`),
    check("findings_occurrence_check", sql`${table.occurrence} >= 1`),
  ],
);
