import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { DrizzleJobQueue } from "../src/infrastructure/db/drizzle-job-queue.js";
import { migrationsFolder } from "../src/infrastructure/db/migrations.js";
import * as schema from "../src/infrastructure/db/schema.js";
import type { Clock } from "../src/ports/clock.js";

export interface TestDatabase {
  readonly client: PGlite;
  readonly jobs: DrizzleJobQueue;
  close(): Promise<void>;
}

export async function createTestDatabase(): Promise<TestDatabase> {
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder });
  const jobs = new DrizzleJobQueue(db);
  return {
    client,
    jobs,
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
