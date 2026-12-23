import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type * as schema from "./schema.js";

export type AppDb<TQueryResult extends PgQueryResultHKT = PgQueryResultHKT> = PgDatabase<TQueryResult, typeof schema>;
