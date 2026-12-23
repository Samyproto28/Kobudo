import path from "node:path";
import { pathToFileURL } from "node:url";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { ConfigError, parseMigrationConfig } from "../infrastructure/config/env.js";
import { migrateNodeDatabase } from "../infrastructure/db/migrate.js";
import * as schema from "../infrastructure/db/schema.js";

async function main(): Promise<void> {
  let config: ReturnType<typeof parseMigrationConfig>;
  try {
    config = parseMigrationConfig(process.env);
  } catch (error) {
    if (error instanceof ConfigError) {
      process.stderr.write(`${error.message}\n`);
      process.exitCode = 1;
      return;
    }
    throw error;
  }

  const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 1 });
  pool.on("error", () => undefined);
  try {
    const db = drizzle(pool, { schema });
    await migrateNodeDatabase(db);
    process.stdout.write("migrations_applied\n");
  } catch {
    process.stderr.write("migrations_failed\n");
    process.exitCode = 1;
  } finally {
    await pool.end().catch(() => undefined);
  }
}

const invokedPath = process.argv[1];
const isEntrypoint =
  invokedPath !== undefined && import.meta.url === pathToFileURL(path.resolve(invokedPath)).href;

if (isEntrypoint) {
  main().catch(() => {
    process.stderr.write("migrations_failed\n");
    process.exitCode = 1;
  });
}
