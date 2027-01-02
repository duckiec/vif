import { createDb, createPool } from "./client.js";
import { loadRootEnv, resolveDatabaseConfig } from "./env.js";
import { runMigrations } from "./migrate.js";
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
    console.log("Usage: pnpm db:reset [--demo]");
    console.log("  --demo  Also seed fictional/demo fixtures (Maison Orme, Bistro Test).");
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
    await pool.query(
      "drop schema if exists drizzle cascade; drop schema if exists public cascade; create schema public;",
    );
    const db = createDb(pool);
    await runMigrations(db);
    const result = await runSeedBatches({ db, pool }, seedBatchesForOptions({ demo }));
    console.log(
      `[db:reset] schema rebuilt; ${result.applied} seed batch(es) applied, ${result.skipped} skipped`,
    );
    if (demo) {
      console.log("[db:reset] demo fixtures explicitly enabled (--demo / VIF_SEED_DEMO).");
    } else {
      console.log(
        "[db:reset] demo fixtures skipped; pass --demo or set VIF_SEED_DEMO=1 to opt in.",
      );
    }
    printSeedOutput("[db:reset]", result);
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
