import { createDb, createPool } from "./client.js";
import { loadRootEnv, resolveDatabaseConfig } from "./env.js";
import {
  printSeedOutput,
  resolveSeedDemoOption,
  runSeedBatches,
  seedBatchesForOptions,
} from "./seed.js";

async function main(): Promise<void> {
  loadRootEnv();
  const args = process.argv.slice(2);
  if (args.includes("-h") || args.includes("--help")) {
    console.log("Usage: pnpm db:seed [--demo]");
    console.log("  --demo  Opt in to fictional/demo fixtures (Maison Orme, Bistro Test).");
    console.log("          Or set VIF_SEED_DEMO=1. Never enable in production.");
    return;
  }
  const unknown = args.filter((arg) => arg !== "--demo");
  if (unknown.length > 0) {
    throw new Error(`Unknown argument(s): ${unknown.join(", ")}. Use --demo or --help.`);
  }
  const demo = resolveSeedDemoOption(args);
  const pool = createPool(resolveDatabaseConfig());
  try {
    const result = await runSeedBatches(
      { db: createDb(pool), pool },
      seedBatchesForOptions({ demo }),
    );
    for (const batch of result.batches) {
      console.log(`[db:seed] ${batch.key}: ${batch.status} (v${batch.version})`);
    }
    console.log(
      `[db:seed] ${result.applied} applied, ${result.skipped} skipped (${result.total} total)`,
    );
    if (demo) {
      console.log("[db:seed] demo fixtures explicitly enabled (--demo / VIF_SEED_DEMO).");
    } else {
      console.log("[db:seed] demo fixtures skipped; pass --demo or set VIF_SEED_DEMO=1 to opt in.");
    }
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
