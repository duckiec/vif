import { afterAll, describe, expect, it } from "vitest";
import {
  BASELINE_SEED_KEY,
  createDb,
  createPool,
  loadRootEnv,
  resolveDatabaseConfig,
  runMigrations,
  runSeed,
} from "../../packages/db/dist/index.js";

loadRootEnv();
const pool = createPool(resolveDatabaseConfig());
const db = createDb(pool);

afterAll(async () => {
  await pool.end();
});

describe("database migrations and seed (requires `pnpm dev:infra`)", () => {
  it("creates the schema and tolerates repeated migrations", async () => {
    await runMigrations(db);
    await runMigrations(db);

    const table = await pool.query(
      "select table_name from information_schema.tables where table_schema = 'public' and table_name = 'seed_state'",
    );
    expect(table.rows).toHaveLength(1);

    const migrations = await pool.query(
      "select count(*)::int as count from drizzle.__drizzle_migrations",
    );
    expect(migrations.rows[0].count).toBeGreaterThan(0);
  });

  it("seeds idempotently and does not rewrite existing rows", async () => {
    await pool.query("delete from seed_state where seed_key = $1", [BASELINE_SEED_KEY]);

    const first = await runSeed(db);
    expect(first).toEqual({ inserted: 1, skipped: 0, total: 1 });

    const snapshot = async () =>
      (
        await pool.query(
          "select seed_key, version, checksum, details, applied_at from seed_state order by seed_key",
        )
      ).rows;
    const before = await snapshot();
    expect(before).toHaveLength(1);

    const second = await runSeed(db);
    expect(second).toEqual({ inserted: 0, skipped: 1, total: 1 });
    expect(await snapshot()).toEqual(before);
  });
});
