import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type { Database } from "./client.js";

/** Works from both `src/` (tsx) and `dist/` (compiled). */
export const defaultMigrationsFolder = fileURLToPath(new URL("../migrations", import.meta.url));

export async function runMigrations(
  db: Database,
  migrationsFolder: string = defaultMigrationsFolder,
): Promise<void> {
  await migrate(db, { migrationsFolder });
}
