import type { Pool } from "pg";
import type { SeedBatch } from "./seed.js";

export const FEATURE_FLAG_SEED_KEY = "feature.flags";

export interface FeatureFlagDefinition {
  key: string;
  enabled: boolean;
  rules: { venues?: Record<string, boolean> };
}

/**
 * Feature flags from docs/maison-orme.md §9.5 for the Groupe Orme pilot
 * tenant. Venue overrides live in `rules.venues` (BR-A-05).
 */
export const maisonOrmeFeatureFlags: ReadonlyArray<FeatureFlagDefinition> = [
  {
    key: "training_mode",
    enabled: false,
    rules: { venues: { ven_maison_orme_training: true } },
  },
  { key: "public_booking", enabled: true, rules: {} },
  { key: "moneris_direct", enabled: false, rules: {} },
  { key: "google_reserve", enabled: false, rules: {} },
  { key: "delivery", enabled: false, rules: {} },
];

export interface FeatureFlagSeedResult {
  inserted: number;
  skipped: number;
  total: number;
}

/**
 * Idempotently inserts the Maison Orme flag set for `ten_orme`. If the tenant
 * fixtures have not been seeded yet there is nothing to attach flags to; the
 * runner reports all rows skipped and STEP-007's dataset completes the seed.
 */
export async function seedFeatureFlags(pool: Pool): Promise<FeatureFlagSeedResult> {
  const total = maisonOrmeFeatureFlags.length;
  const tenantResult = await pool.query<{ id: string }>(
    "select id from tenant where id = 'ten_orme' limit 1",
  );
  if (tenantResult.rows.length === 0) {
    return { inserted: 0, skipped: total, total };
  }

  let inserted = 0;
  for (const flag of maisonOrmeFeatureFlags) {
    const result = await pool.query(
      `insert into feature_flag (id, tenant_id, key, enabled, rules)
       values ($1, 'ten_orme', $2, $3, $4::jsonb)
       on conflict (tenant_id, key) do nothing
       returning id`,
      [`flag_ten_orme_${flag.key}`, flag.key, flag.enabled, JSON.stringify(flag.rules)],
    );
    if ((result.rowCount ?? 0) > 0) {
      inserted += 1;
    }
  }
  return { inserted, skipped: total - inserted, total };
}

export const featureFlagsBatch: SeedBatch = {
  key: FEATURE_FLAG_SEED_KEY,
  version: 1,
  checksum: "step-006-feature-flags-v1",
  description: "Maison Orme feature flags (training_mode, public_booking, integrations)",
  async run({ pool }) {
    const result = await seedFeatureFlags(pool);
    return {
      details: {
        source: "packages/db/src/seed-feature-flags.ts",
        step: "STEP-006",
        ...result,
      },
    };
  },
};
