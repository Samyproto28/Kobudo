import path from "node:path";
import { pathToFileURL } from "node:url";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { runWorkerLoop } from "../application/worker-loop.js";
import { ConfigError, parseWorkerConfig } from "../infrastructure/config/env.js";
import { migrateNodeDatabase } from "../infrastructure/db/migrate.js";
import { DrizzleJobQueue } from "../infrastructure/db/drizzle-job-queue.js";
import * as schema from "../infrastructure/db/schema.js";
import { createSafeLogger } from "../infrastructure/logging/safe-logger.js";
import { systemClock } from "../infrastructure/system-clock.js";

const POLL_INTERVAL_MS = 2_000;
const LEASE_MS = 60_000;
const LEASE_OWNER = `worker-${process.pid}`;

async function main(): Promise<void> {
  const log = createSafeLogger();
  let config: ReturnType<typeof parseWorkerConfig>;
  try {
    config = parseWorkerConfig(process.env);
  } catch (error) {
    if (error instanceof ConfigError) {
      process.stderr.write(`${error.message}\n`);
      process.exitCode = 1;
      return;
    }
    throw error;
  }

  const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 5 });
  pool.on("error", () => {
    log.log({ event: "worker_error", errorCode: "internal_error" });
  });

  const controller = new AbortController();
  const stop = (): void => controller.abort();
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  let started = false;

  try {
    const db = drizzle(pool, { schema });
    await migrateNodeDatabase(db);
    const jobs = new DrizzleJobQueue(db);
    log.log({ event: "worker_started" });
    started = true;
    await runWorkerLoop({
      jobs,
      clock: systemClock,
      log,
      owner: LEASE_OWNER,
      leaseMs: LEASE_MS,
      pollIntervalMs: POLL_INTERVAL_MS,
      signal: controller.signal,
    });
  } finally {
    process.removeListener("SIGINT", stop);
    process.removeListener("SIGTERM", stop);
    if (started) {
      log.log({ event: "worker_stopped" });
    }
    await pool.end();
  }
}

const invokedPath = process.argv[1];
const isEntrypoint =
  invokedPath !== undefined && import.meta.url === pathToFileURL(path.resolve(invokedPath)).href;

if (isEntrypoint) {
  main().catch(() => {
    process.stderr.write("worker_fatal\n");
    process.exitCode = 1;
  });
}
