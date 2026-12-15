import { createDb, createPool } from "./client.js";
import { loadRootEnv, resolveDatabaseConfig } from "./env.js";
import { runMigrations } from "./migrate.js";

async function main(): Promise<void> {
  loadRootEnv();
  const pool = createPool(resolveDatabaseConfig());
  try {
    await runMigrations(createDb(pool));
    console.log("[db:migrate] migrations applied");
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[db:migrate] failed: ${message}`);
  console.error("[db:migrate] is the local stack running? try `pnpm dev:infra`.");
  process.exitCode = 1;
});
