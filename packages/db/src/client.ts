import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { DatabaseConfig } from "./env.js";
import * as schema from "./schema.js";

export type Database = NodePgDatabase<typeof schema>;

/** Creates a bounded Postgres connection pool from DATABASE_* settings. */
export function createPool(config: DatabaseConfig): Pool {
  return new Pool({
    connectionString: config.connectionString,
    max: config.max,
    idleTimeoutMillis: config.idleTimeoutMillis,
    connectionTimeoutMillis: config.connectionTimeoutMillis,
    application_name: "vif",
  });
}

export function createDb(pool: Pool): Database {
  return drizzle(pool, { schema });
}
