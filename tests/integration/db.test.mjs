import { afterAll, describe, expect, it } from "vitest";
import {
  AUTH_SEED_KEY,
  BASELINE_SEED_KEY,
  createDb,
  createPool,
  defaultSeedBatches,
  demoSeedBatches,
  FEATURE_FLAG_SEED_KEY,
  loadRootEnv,
  resolveDatabaseConfig,
  resolveSeedDemoOption,
  runMigrations,
  runSeedBatches,
  seedBatchesForOptions,
  seedFeatureFlags,
} from "../../packages/db/dist/index.js";

loadRootEnv();
const pool = createPool(resolveDatabaseConfig());
const db = createDb(pool);
const context = { db, pool };

async function snapshotSeedState() {
  return (
    await pool.query(
      "select seed_key, version, checksum, details, applied_at from seed_state order by seed_key",
    )
  ).rows;
}

afterAll(async () => {
  await pool.end();
});

describe("database migrations, RLS, and seed runner (requires `pnpm dev:infra`)", () => {
  it("creates the schema and tolerates repeated migrations", async () => {
    await runMigrations(db);
    await runMigrations(db);

    const tables = await pool.query(
      "select table_name from information_schema.tables where table_schema = 'public' and table_name in ('seed_state', 'tenant', 'feature_flag') order by table_name",
    );
    expect(tables.rows.map((row) => row.table_name)).toEqual([
      "feature_flag",
      "seed_state",
      "tenant",
    ]);

    const migrations = await pool.query(
      "select count(*)::int as count from drizzle.__drizzle_migrations",
    );
    expect(migrations.rows[0].count).toBeGreaterThanOrEqual(3);

    const featureFlagRls = await pool.query(
      "select relrowsecurity, relforcerowsecurity from pg_class where relname = 'feature_flag'",
    );
    expect(featureFlagRls.rows[0]).toEqual({ relrowsecurity: true, relforcerowsecurity: true });
    const policy = await pool.query(
      "select policyname from pg_policies where tablename = 'feature_flag' and policyname = 'feature_flag_tenant_isolation'",
    );
    expect(policy.rows).toHaveLength(1);
  });

  it("runs the seed runner idempotently and skips applied batches", async () => {
    await runSeedBatches(context, demoSeedBatches);
    const before = await snapshotSeedState();
    const keys = before.map((row) => row.seed_key);
    expect(keys).toEqual(
      expect.arrayContaining([BASELINE_SEED_KEY, AUTH_SEED_KEY, FEATURE_FLAG_SEED_KEY]),
    );

    const second = await runSeedBatches(context, demoSeedBatches);
    expect(second).toMatchObject({ applied: 0, skipped: 4, total: 4 });
    expect(second.batches.every((batch) => batch.status === "skipped")).toBe(true);
    expect(await snapshotSeedState()).toEqual(before);
  });

  it("re-applies a deleted batch, rejects checksum drift, and never persists credentials", async () => {
    await runSeedBatches(context, demoSeedBatches);

    await pool.query("delete from seed_state where seed_key = $1", [BASELINE_SEED_KEY]);
    const reapplied = await runSeedBatches(context, demoSeedBatches);
    expect(reapplied).toMatchObject({ applied: 1, skipped: 3, total: 4 });
    expect(reapplied.batches[0]).toMatchObject({
      key: BASELINE_SEED_KEY,
      status: "applied",
      version: 1,
      checksum: "step-002-baseline-v1",
    });

    const baselineRow = await pool.query(
      "select version, checksum, details from seed_state where seed_key = $1",
      [BASELINE_SEED_KEY],
    );
    expect(baselineRow.rows[0].details).toMatchObject({ step: "STEP-002" });

    // Credentials may only be returned as one-time output, never persisted in seed_state.
    const stored = JSON.stringify(await snapshotSeedState());
    expect(stored).not.toContain("password");
    expect(stored).not.toContain("mfa=");
    expect(stored).not.toContain("otpauth://");

    await pool.query("update seed_state set checksum = 'drifted' where seed_key = $1", [
      BASELINE_SEED_KEY,
    ]);
    await expect(runSeedBatches(context, demoSeedBatches)).rejects.toThrow(/checksum changed/);
    await pool.query("delete from seed_state where seed_key = $1", [BASELINE_SEED_KEY]);
    await runSeedBatches(context, demoSeedBatches);
  });

  it("seeds the Maison Orme feature flags once and keeps venue overrides", async () => {
    await runSeedBatches(context, demoSeedBatches);

    const flags = await pool.query(
      "select key, enabled, rules from feature_flag where tenant_id = 'ten_orme' order by key asc",
    );
    expect(flags.rows.map((row) => row.key)).toEqual([
      "delivery",
      "google_reserve",
      "moneris_direct",
      "public_booking",
      "training_mode",
    ]);
    const byKey = Object.fromEntries(flags.rows.map((row) => [row.key, row]));
    expect(byKey.training_mode).toEqual({
      key: "training_mode",
      enabled: false,
      rules: { venues: { ven_maison_orme_training: true } },
    });
    expect(byKey.public_booking.enabled).toBe(true);
    expect(byKey.moneris_direct.enabled).toBe(false);
    expect(byKey.google_reserve.enabled).toBe(false);
    expect(byKey.delivery.enabled).toBe(false);

    const rerun = await seedFeatureFlags(pool);
    expect(rerun).toEqual({ inserted: 0, skipped: 5, total: 5 });
  });

  it("keeps fictional Maison Orme demo data strictly opt-in and never default in production", () => {
    expect(defaultSeedBatches.map((batch) => batch.key)).toEqual([BASELINE_SEED_KEY]);
    expect(demoSeedBatches.map((batch) => batch.key)).toEqual([
      BASELINE_SEED_KEY,
      AUTH_SEED_KEY,
      FEATURE_FLAG_SEED_KEY,
      "maison-orme.dataset",
    ]);
    expect(seedBatchesForOptions({ demo: false })).toBe(defaultSeedBatches);
    expect(seedBatchesForOptions({})).toBe(defaultSeedBatches);
    expect(seedBatchesForOptions({ demo: true })).toBe(demoSeedBatches);

    expect(resolveSeedDemoOption([], { NODE_ENV: "production" })).toBe(false);
    expect(resolveSeedDemoOption([], { VIF_SEED_DEMO: "0" })).toBe(false);
    expect(resolveSeedDemoOption([], { VIF_SEED_DEMO: "false" })).toBe(false);
    expect(resolveSeedDemoOption(["--demo"], { NODE_ENV: "production" })).toBe(true);
    expect(resolveSeedDemoOption([], { VIF_SEED_DEMO: "1" })).toBe(true);
    expect(resolveSeedDemoOption([], { VIF_SEED_DEMO: "true" })).toBe(true);
  });
});
