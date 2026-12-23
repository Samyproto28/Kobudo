import { migrate } from "drizzle-orm/node-postgres/migrator";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type * as schema from "./schema.js";
import { migrationsFolder } from "./migrations.js";

export async function migrateNodeDatabase(db: NodePgDatabase<typeof schema>): Promise<void> {
  await migrate(db, { migrationsFolder });
}
