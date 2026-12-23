import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type { JobAction, ReviewJobKind } from "../../domain/review-types.js";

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
