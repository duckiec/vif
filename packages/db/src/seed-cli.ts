import { createDb, createPool } from "./client.js";
import { loadRootEnv, resolveDatabaseConfig } from "./env.js";
import { printSeedOutput, runSeedBatches } from "./seed.js";

async function main(): Promise<void> {
  loadRootEnv();
  const pool = createPool(resolveDatabaseConfig());
  try {
    const result = await runSeedBatches({ db: createDb(pool), pool });
    for (const batch of result.batches) {
      console.log(`[db:seed] ${batch.key}: ${batch.status} (v${batch.version})`);
    }
    console.log(
      `[db:seed] ${result.applied} applied, ${result.skipped} skipped (${result.total} total)`,
    );
    printSeedOutput("[db:seed]", result);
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
