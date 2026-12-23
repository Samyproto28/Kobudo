import { randomUUID } from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { runWorkerLoop } from "../application/worker-loop.js";
import { NoopAnalytics } from "../infrastructure/analytics/noop-analytics.js";
import { ConfigError, parseWorkerConfig } from "../infrastructure/config/env.js";
import { migrateNodeDatabase } from "../infrastructure/db/migrate.js";
import { DrizzleJobQueue } from "../infrastructure/db/drizzle-job-queue.js";
import { DrizzleReviewStore } from "../infrastructure/db/drizzle-review-store.js";
import * as schema from "../infrastructure/db/schema.js";
import { FingerprintHmac } from "../infrastructure/fingerprint/fingerprint-hmac.js";
import { GitHubAppGateway } from "../infrastructure/github/github-app-gateway.js";
import { createSafeLogger } from "../infrastructure/logging/safe-logger.js";
import { systemClock } from "../infrastructure/system-clock.js";

const POLL_INTERVAL_MS = 2_000;
const LEASE_MS = 60_000;

export function createLeaseOwner(): string {
  return `worker-${process.pid}-${randomUUID()}`;
}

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
    const reviews = new DrizzleReviewStore(db);
    const github = new GitHubAppGateway({
      appId: config.githubAppId,
      privateKeyBase64: config.githubAppPrivateKeyBase64,
      clock: systemClock,
    });
    const fingerprints = new FingerprintHmac(config.findingHmacSecret);
    const analytics = new NoopAnalytics();
    log.log({ event: "worker_started" });
    started = true;
    await runWorkerLoop({
      jobs,
      reviews,
      github,
      fingerprints,
      analytics,
      clock: systemClock,
      log,
      owner: createLeaseOwner(),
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
