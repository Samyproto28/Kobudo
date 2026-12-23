import pg from "pg";
import type { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { handleGitHubWebhook, type WebhookHandlingResult } from "../application/handle-github-webhook.js";
import { parseWebConfig } from "../infrastructure/config/env.js";
import { DrizzleJobQueue } from "../infrastructure/db/drizzle-job-queue.js";
import * as schema from "../infrastructure/db/schema.js";
import { systemClock } from "../infrastructure/system-clock.js";

export type { WebhookHandlingResult };

export interface WebhookIngressInput {
  readonly rawBody: Uint8Array;
  readonly signatureSha256: string | null;
  readonly eventName: string | null;
}

interface IngressRuntime {
  readonly databaseUrl: string;
  readonly webhookSecret: string;
  readonly pool: Pool;
  readonly jobs: DrizzleJobQueue;
}

let runtime: IngressRuntime | null = null;

function getRuntime(): IngressRuntime {
  const config = parseWebConfig(process.env);
  if (runtime !== null && runtime.databaseUrl === config.databaseUrl && runtime.webhookSecret === config.webhookSecret) {
    return runtime;
  }
  if (runtime !== null) {
    void runtime.pool.end().catch(() => undefined);
  }
  const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 5 });
  pool.on("error", () => undefined);
  const db = drizzle(pool, { schema });
  runtime = {
    databaseUrl: config.databaseUrl,
    webhookSecret: config.webhookSecret,
    pool,
    jobs: new DrizzleJobQueue(db),
  };
  return runtime;
}

export async function handleWebhookIngress(input: WebhookIngressInput): Promise<WebhookHandlingResult> {
  const active = getRuntime();
  return handleGitHubWebhook(input, {
    webhookSecret: active.webhookSecret,
    jobs: active.jobs,
    clock: systemClock,
  });
}
