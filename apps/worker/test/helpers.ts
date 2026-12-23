import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { DrizzleJobQueue } from "../src/infrastructure/db/drizzle-job-queue.js";
import { DrizzleReviewStore } from "../src/infrastructure/db/drizzle-review-store.js";
import { migrationsFolder } from "../src/infrastructure/db/migrations.js";
import * as schema from "../src/infrastructure/db/schema.js";
import type { Clock } from "../src/ports/clock.js";

export interface TestDatabase {
  readonly client: PGlite;
  readonly jobs: DrizzleJobQueue;
  readonly reviews: DrizzleReviewStore;
  close(): Promise<void>;
}

export async function createTestDatabase(): Promise<TestDatabase> {
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder });
  const jobs = new DrizzleJobQueue(db);
  const reviews = new DrizzleReviewStore(db);
  return {
    client,
    jobs,
    reviews,
    close: async () => {
      await client.close();
    },
  };
}

export class TestClock implements Clock {
  private current: Date;

  constructor(initial: Date) {
    this.current = new Date(initial.getTime());
  }

  now(): Date {
    return new Date(this.current.getTime());
  }

  set(date: Date): void {
    this.current = new Date(date.getTime());
  }

  advance(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }
}

export interface JobRow {
  readonly id: string;
  readonly status: string;
  readonly attempts: number;
  readonly max_attempts: number;
  readonly lease_owner: string | null;
  readonly lease_until: Date | null;
  readonly last_error_code: string | null;
  readonly available_at: Date;
  readonly head_sha: string;
  readonly pr_number: number;
  readonly repository_id: number;
  readonly installation_id: number;
  readonly repo_full_name: string;
  readonly action: string;
  readonly kind: string;
}

export async function selectJobs(client: PGlite): Promise<readonly JobRow[]> {
  const result = await client.query<JobRow>("SELECT * FROM jobs ORDER BY created_at, id");
  return result.rows;
}

export interface ReviewRunRow {
  readonly id: string;
  readonly installation_id: number;
  readonly repository_id: number;
  readonly repo_full_name: string;
  readonly pr_number: number;
  readonly head_sha: string;
  readonly status: string;
  readonly outcome: string | null;
  readonly check_run_id: string | null;
  readonly check_external_id: string;
  readonly failure_reason: string | null;
  readonly started_at: Date;
  readonly finished_at: Date | null;
}

export async function selectReviewRuns(client: PGlite): Promise<readonly ReviewRunRow[]> {
  const result = await client.query<ReviewRunRow>(
    "SELECT * FROM review_runs ORDER BY started_at, id",
  );
  return result.rows;
}

export interface PullRequestStateRow {
  readonly installation_id: number;
  readonly repository_id: number;
  readonly repo_full_name: string;
  readonly pr_number: number;
  readonly comment_id: string | null;
  readonly comment_url: string | null;
  readonly latest_reviewed_head_sha: string | null;
  readonly updated_at: Date;
}

export async function selectPullRequestStates(
  client: PGlite,
): Promise<readonly PullRequestStateRow[]> {
  const result = await client.query<PullRequestStateRow>(
    "SELECT * FROM pull_request_states ORDER BY repository_id, pr_number",
  );
  return result.rows;
}

export interface FindingRow {
  readonly id: string;
  readonly installation_id: number;
  readonly repository_id: number;
  readonly repo_full_name: string;
  readonly pr_number: number;
  readonly rule_id: string;
  readonly file: string;
  readonly line: number;
  readonly severity: string;
  readonly fingerprint_hex: string;
  readonly occurrence: number;
  readonly status: string;
  readonly first_seen_head_sha: string;
  readonly last_seen_head_sha: string;
  readonly created_at: Date;
  readonly updated_at: Date;
  readonly resolved_at: Date | null;
}

export async function selectFindings(client: PGlite): Promise<readonly FindingRow[]> {
  const result = await client.query<FindingRow>(
    "SELECT * FROM findings ORDER BY file, line, rule_id, occurrence, id",
  );
  return result.rows;
}
