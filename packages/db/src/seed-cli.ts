import { createDb, createPool } from "./client.js";
import { loadRootEnv, resolveDatabaseConfig } from "./env.js";
import { runSeed } from "./seed.js";

async function main(): Promise<void> {
  loadRootEnv();
  const pool = createPool(resolveDatabaseConfig());
  try {
    const result = await runSeed(createDb(pool));
    console.log(
      `[db:seed] ${result.inserted} inserted, ${result.skipped} skipped (${result.total} total)`,
    );
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[db:seed] failed: ${message}`);
  console.error("[db:seed] is the local stack running? try `pnpm dev:infra`.");
  process.exitCode = 1;
});
