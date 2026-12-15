import type { Database } from "./client.js";
import { type NewSeedState, seedState } from "./schema.js";

export const BASELINE_SEED_KEY = "local.baseline";

/**
 * STEP-002 baseline seed. The full Maison Orme dataset replaces this batch in
 * STEP-007; the natural key `seed_key` keeps repeated runs idempotent.
 */
export const baselineSeeds: NewSeedState[] = [
  {
    seedKey: BASELINE_SEED_KEY,
    version: 1,
    checksum: "step-002-baseline-v1",
    details: { source: "packages/db/src/seed.ts", step: "STEP-002" },
  },
];

export interface SeedResult {
  inserted: number;
  skipped: number;
  total: number;
}

export async function runSeed(db: Database): Promise<SeedResult> {
  const inserted = await db
    .insert(seedState)
    .values(baselineSeeds)
    .onConflictDoNothing({ target: seedState.seedKey })
    .returning({ seedKey: seedState.seedKey });

  const total = baselineSeeds.length;
  return { inserted: inserted.length, skipped: total - inserted.length, total };
}
