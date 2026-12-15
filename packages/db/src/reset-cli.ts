import { createDb, createPool } from "./client.js";
import { loadRootEnv, resolveDatabaseConfig } from "./env.js";
import { runMigrations } from "./migrate.js";
import { runSeed } from "./seed.js";

async function main(): Promise<void> {
  loadRootEnv();
  const pool = createPool(resolveDatabaseConfig());
  try {
    await pool.query(
      "drop schema if exists drizzle cascade; drop schema if exists public cascade; create schema public;",
    );
    const db = createDb(pool);
    await runMigrations(db);
    const result = await runSeed(db);
    console.log(`[db:reset] schema rebuilt; ${result.inserted} seed row(s) inserted`);
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[db:reset] failed: ${message}`);
  console.error("[db:reset] is the local stack running? try `pnpm dev:infra`.");
  process.exitCode = 1;
});
