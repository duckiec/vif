import { eq } from "drizzle-orm";
import type { Pool } from "pg";
import type { Database } from "./client.js";
import { seedState } from "./schema.js";
import { type AuthSeedResult, authFixturesBatch, printAuthSeedCredentials } from "./seed-auth.js";
import { featureFlagsBatch } from "./seed-feature-flags.js";
import { maisonOrmeBatch } from "./seed-maison-orme.js";

export const BASELINE_SEED_KEY = "local.baseline";

export interface SeedContext {
  db: Database;
  pool: Pool;
}

export interface SeedBatchResult {
  /** Persisted with the seed_state row; never include credentials or PII. */
  details?: Record<string, unknown>;
  /** Returned to the caller for one-time console output; never persisted. */
  output?: unknown;
}

export interface SeedBatch {
  key: string;
  version: number;
  checksum: string;
  description: string;
  run(context: SeedContext): Promise<SeedBatchResult>;
}

export interface SeedBatchOutcome {
  key: string;
  status: "applied" | "skipped";
  version: number;
  checksum: string;
  details: Record<string, unknown>;
  output?: unknown;
}

export interface SeedRunResult {
  applied: number;
  skipped: number;
  total: number;
  batches: SeedBatchOutcome[];
}

/**
 * STEP-002 baseline marker. Domain migrations own the real data; this batch
 * stays as the first registered seed batch so older databases keep their row.
 */
export const baselineBatch: SeedBatch = {
  key: BASELINE_SEED_KEY,
  version: 1,
  checksum: "step-002-baseline-v1",
  description: "Baseline seed marker (STEP-002)",
  async run() {
    return { details: { source: "packages/db/src/seed.ts", step: "STEP-002" } };
  },
};

/**
 * Safe default seed batches: schema marker only. Fictional/demo data (Maison
 * Orme, Bistro Test, demo staff credentials) is strictly opt-in.
 */
export const defaultSeedBatches: ReadonlyArray<SeedBatch> = [baselineBatch];

/** Explicit opt-in demo/fixture batches (`pnpm db:seed:demo`, `pnpm db:reset:demo`). */
export const demoSeedBatches: ReadonlyArray<SeedBatch> = [
  baselineBatch,
  authFixturesBatch,
  featureFlagsBatch,
  maisonOrmeBatch,
];

/** Selects the batch list for a CLI invocation; demo data is never implicit. */
export function seedBatchesForOptions(options: { demo?: boolean } = {}): ReadonlyArray<SeedBatch> {
  return options.demo ? demoSeedBatches : defaultSeedBatches;
}

/** `--demo` or `VIF_SEED_DEMO=1|true|yes|on` explicitly opts into fictional data. */
export function resolveSeedDemoOption(
  args: ReadonlyArray<string>,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (args.includes("--demo")) {
    return true;
  }
  const raw = env.VIF_SEED_DEMO?.trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes" || raw === "on";
}

function extractAuthOutput(output: unknown): AuthSeedResult | null {
  if (typeof output !== "object" || output === null) {
    return null;
  }
  const candidate = output as Partial<AuthSeedResult>;
  return Array.isArray(candidate.credentials) ? (candidate as AuthSeedResult) : null;
}

/** Applies each batch once per version/checksum; re-runs are no-ops. */
export async function runSeedBatches(
  context: SeedContext,
  batches: ReadonlyArray<SeedBatch> = defaultSeedBatches,
): Promise<SeedRunResult> {
  const outcomes: SeedBatchOutcome[] = [];

  for (const batch of batches) {
    const existing = (
      await context.db.select().from(seedState).where(eq(seedState.seedKey, batch.key)).limit(1)
    )[0];

    if (existing && existing.version > batch.version) {
      outcomes.push({
        key: batch.key,
        status: "skipped",
        version: existing.version,
        checksum: existing.checksum,
        details: existing.details,
      });
      continue;
    }
    if (existing && existing.version === batch.version) {
      if (existing.checksum !== batch.checksum) {
        throw new Error(
          `Seed batch "${batch.key}" v${batch.version} checksum changed (${existing.checksum} -> ${batch.checksum}); bump the batch version instead of editing an applied seed.`,
        );
      }
      outcomes.push({
        key: batch.key,
        status: "skipped",
        version: existing.version,
        checksum: existing.checksum,
        details: existing.details,
      });
      continue;
    }

    const result = await batch.run(context);
    const details: Record<string, unknown> = {
      description: batch.description,
      ...(result.details ?? {}),
    };

    if (!existing) {
      await context.db
        .insert(seedState)
        .values({
          seedKey: batch.key,
          version: batch.version,
          checksum: batch.checksum,
          details,
        })
        .onConflictDoNothing({ target: seedState.seedKey });
    } else {
      await context.db
        .update(seedState)
        .set({
          version: batch.version,
          checksum: batch.checksum,
          details,
          appliedAt: new Date(),
        })
        .where(eq(seedState.seedKey, batch.key));
    }

    outcomes.push({
      key: batch.key,
      status: "applied",
      version: batch.version,
      checksum: batch.checksum,
      details,
      ...(result.output !== undefined ? { output: result.output } : {}),
    });
  }

  const applied = outcomes.filter((outcome) => outcome.status === "applied").length;
  return {
    applied,
    skipped: outcomes.length - applied,
    total: outcomes.length,
    batches: outcomes,
  };
}

/** Legacy helper kept for direct seed invocations; runs the default batch list. */
export async function runSeed(context: SeedContext): Promise<SeedRunResult> {
  return runSeedBatches(context, defaultSeedBatches);
}

/** Prints one-time credentials only for batches that actually applied. */
export function printSeedOutput(
  prefix: string,
  result: SeedRunResult,
  log: (line: string) => void = console.log,
): void {
  for (const outcome of result.batches) {
    const auth = extractAuthOutput(outcome.output);
    if (auth) {
      printAuthSeedCredentials(prefix, auth, log);
    }
  }
}
