import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import {
  createDb,
  createPool,
  loadRootEnv,
  resolveDatabaseConfig,
  runMigrations,
} from "../packages/db/dist/index.js";
import {
  BACKUP_POLICY,
  evaluateRestoreDrill,
  RELIABILITY_TARGETS,
} from "../packages/domain/dist/reliability.js";

/**
 * STEP-032 restore drill (`pnpm test:restore`).
 *
 * Takes a logical snapshot of every public table from the local seeded
 * Postgres database (plus its migration version), writes a backup artifact,
 * simulates a post-backup committed write and an incident, then restores the
 * snapshot into a fresh database created from migrations. Data content is
 * verified table-by-table with SHA-256 row hashes, the post-backup marker must
 * be absent (within the RPO window), migrations/RLS/sequence state are checked,
 * and RPO <= 5 min / RTO <= 60 min are evaluated by the shared reliability rule.
 *
 * Production uses Fly Postgres PITR (35 days) + monthly archives (12 months)
 * per docs/reliability.md; this drill proves the application restore path and
 * verification gates locally without cloud credentials.
 */

const sourceConfig = resolveDatabaseConfig();
const tempDir = mkdtempSync(join(tmpdir(), "vif-restore-drill-"));
const backupPath = join(tempDir, "backup.json");
const suffix = `${Date.now()}_${process.pid}`.toLowerCase().replaceAll(/[^a-z0-9_]/g, "_");
const targetDatabase = `vif_restore_drill_${suffix}`;
let sourcePool;
let maintenancePool;
let targetPool;
let markupId = null;
let markerTenantId = null;

function quoteIdent(value) {
  return `"${String(value).replaceAll('"', '""')}"`;
}

function databaseUrlFor(connectionString, databaseName) {
  const url = new URL(connectionString);
  url.pathname = `/${databaseName}`;
  return url.toString();
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

async function tableNames(pool) {
  const result = await pool.query(
    `select table_name
     from information_schema.tables
     where table_schema = 'public' and table_type = 'BASE TABLE'
     order by table_name`,
  );
  return result.rows.map((row) => row.table_name);
}

async function tableColumns(pool, tableName) {
  const result = await pool.query(
    `select column_name
     from information_schema.columns
     where table_schema = 'public' and table_name = $1 and is_generated = 'NEVER'
     order by ordinal_position`,
    [tableName],
  );
  return result.rows.map((row) => row.column_name);
}

async function snapshotTables(pool, names) {
  const tables = [];
  let totalRows = 0;
  for (const name of names) {
    const columns = await tableColumns(pool, name);
    const columnList = columns.map(quoteIdent).join(", ");
    const result = await pool.query(
      `select coalesce(json_agg(row_to_json(t)), '[]'::json) as rows
       from (select ${columnList} from public.${quoteIdent(name)}) t`,
    );
    const rows = result.rows[0]?.rows ?? [];
    const canonical = rows.map((row) => JSON.stringify(row)).sort();
    const hash = createHash("sha256").update(canonical.join("\n")).digest("hex");
    tables.push({ name, columns, rows, rowCount: rows.length, hash });
    totalRows += rows.length;
  }
  return { tables, totalRows };
}

async function migrationCount(pool) {
  const result = await pool.query(
    "select count(*)::int as count from drizzle.__drizzle_migrations",
  );
  return Number(result.rows[0]?.count ?? 0);
}

async function rlsTableCount(pool) {
  const result = await pool.query(
    `select count(*)::int as count
     from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity`,
  );
  return Number(result.rows[0]?.count ?? 0);
}

async function restoreSequences(client) {
  const sequences = await client.query(
    `select c.relname as sequence_name, t.relname as table_name, a.attname as column_name
     from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
     join pg_depend d on d.objid = c.oid and d.deptype in ('a', 'i')
     join pg_class t on t.oid = d.refobjid
     join pg_attribute a on a.attrelid = t.oid and a.attnum = d.refobjsubid
     where c.relkind = 'S' and n.nspname = 'public'`,
  );
  for (const sequence of sequences.rows) {
    const maximum = await client.query(
      `select max(${quoteIdent(sequence.column_name)}) as value from public.${quoteIdent(sequence.table_name)}`,
    );
    const value = maximum.rows[0]?.value;
    const regclass = `public.${quoteIdent(sequence.sequence_name)}`;
    if (value === null || value === undefined) {
      await client.query("select setval($1::regclass, 1, false)", [regclass]);
    } else {
      await client.query("select setval($1::regclass, $2::bigint, true)", [regclass, value]);
    }
  }
}

async function dropTargetDatabase() {
  if (!maintenancePool) {
    return;
  }
  await maintenancePool
    .query(`drop database if exists ${quoteIdent(targetDatabase)} with (force)`)
    .catch(() => undefined);
}

async function main() {
  loadRootEnv();
  sourcePool = createPool({ ...sourceConfig, max: 4 });
  const sourceDb = createDb(sourcePool);
  await runMigrations(sourceDb);
  const sourceDatabase = (await sourcePool.query("select current_database() as name")).rows[0]
    ?.name;
  if (!sourceDatabase) {
    throw new Error("Could not resolve source database name.");
  }
  const names = await tableNames(sourcePool);
  const sourceMigrations = await migrationCount(sourcePool);
  const sourceRlsTables = await rlsTableCount(sourcePool);

  const backupStarted = performance.now();
  const snapshot = await snapshotTables(sourcePool, names);
  const backupAt = new Date();
  writeFileSync(
    backupPath,
    JSON.stringify({
      version: 1,
      createdAt: backupAt.toISOString(),
      sourceDatabase,
      migrations: sourceMigrations,
      tables: snapshot.tables.map(({ name, columns, rows }) => ({ name, columns, rows })),
    }),
    "utf8",
  );
  const backupMs = performance.now() - backupStarted;
  const backupBytes = statSync(backupPath).size;

  // Commit a marker after the backup: it represents writes inside the RPO
  // window that are not in a logical snapshot backup.
  const markerId = `audit_restore_marker_${suffix}`;
  markerTenantId = (await sourcePool.query("select id from tenant order by id limit 1")).rows[0]
    ?.id;
  if (!markerTenantId) {
    throw new Error("Restore drill requires a seeded demo database; run pnpm db:reset:demo first.");
  }
  await sourcePool.query(
    `insert into audit_event (id, tenant_id, action, entity, entity_id, after, created_at)
     values ($1, $2, 'restore.drill.post_backup_marker', 'restore_drill', $1, $3::jsonb, now())`,
    [markerId, markerTenantId, JSON.stringify({ marker: true, source: "restore-drill" })],
  );
  markupId = markerId;
  const incidentAt = new Date();

  const maintenanceConfig = {
    ...sourceConfig,
    connectionString: databaseUrlFor(sourceConfig.connectionString, "postgres"),
    max: 2,
  };
  maintenancePool = createPool(maintenanceConfig);
  await maintenancePool.query(`create database ${quoteIdent(targetDatabase)}`);
  const targetConfig = {
    ...sourceConfig,
    connectionString: databaseUrlFor(sourceConfig.connectionString, targetDatabase),
    max: 4,
  };
  targetPool = createPool(targetConfig);
  await runMigrations(createDb(targetPool));

  const restoreStarted = performance.now();
  const client = await targetPool.connect();
  try {
    await client.query("begin");
    await client.query("set local session_replication_role = replica");
    for (const table of snapshot.tables) {
      if (table.rows.length === 0) {
        continue;
      }
      const columnList = table.columns.map(quoteIdent).join(", ");
      await client.query(
        `insert into public.${quoteIdent(table.name)} (${columnList})
         select ${columnList}
         from json_populate_recordset(null::public.${quoteIdent(table.name)}, $1::json)`,
        [JSON.stringify(table.rows)],
      );
    }
    await restoreSequences(client);
    await client.query("commit");
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }

  const restoredSnapshot = await snapshotTables(targetPool, names);
  const restoredMigrations = await migrationCount(targetPool);
  const restoredRlsTables = await rlsTableCount(targetPool);
  const markerInTarget = Number(
    (
      await targetPool.query("select count(*)::int as count from audit_event where id = $1", [
        markerId,
      ])
    ).rows[0]?.count ?? 0,
  );
  const restoreFinishedAt = new Date();
  const restoreMs = performance.now() - restoreStarted;

  const mismatches = [];
  if (restoredSnapshot.tables.length !== snapshot.tables.length) {
    mismatches.push("table-count");
  }
  for (const table of snapshot.tables) {
    const restored = restoredSnapshot.tables.find((entry) => entry.name === table.name);
    if (!restored) {
      mismatches.push(`missing:${table.name}`);
      continue;
    }
    if (restored.rowCount !== table.rowCount) {
      mismatches.push(`rows:${table.name}:${restored.rowCount}!==${table.rowCount}`);
    }
    if (restored.hash !== table.hash) {
      mismatches.push(`hash:${table.name}`);
    }
  }
  const verified =
    mismatches.length === 0 &&
    markerInTarget === 0 &&
    restoredMigrations === sourceMigrations &&
    restoredRlsTables === sourceRlsTables &&
    snapshot.totalRows === restoredSnapshot.totalRows;
  const evaluation = evaluateRestoreDrill({
    backupAt,
    incidentAt,
    restoreFinishedAt,
    verified,
  });

  const report = {
    scenario: "restore-drill",
    result: evaluation.passed ? "PASS" : "FAIL",
    sourceDatabase,
    at: backupAt.toISOString(),
    backupBytes,
    backupMs: round2(backupMs),
    restoreMs: round2(restoreMs),
    rpoSeconds: round2((incidentAt.getTime() - backupAt.getTime()) / 1000),
    rtoSeconds: round2((restoreFinishedAt.getTime() - incidentAt.getTime()) / 1000),
    rpoMinutes: evaluation.rpoMinutes,
    rtoMinutes: evaluation.rtoMinutes,
    budgets: {
      rpoMinutes: RELIABILITY_TARGETS.rpoMinutes,
      rtoMinutes: RELIABILITY_TARGETS.rtoMinutes,
      pitrDays: BACKUP_POLICY.pitrDays,
      monthlyArchivesMonths: BACKUP_POLICY.monthlyArchivesMonths,
    },
    tablesRestored: snapshot.tables.length,
    rowsRestored: restoredSnapshot.totalRows,
    migrations: restoredMigrations,
    rlsTables: restoredRlsTables,
    postBackupMarkerAbsent: markerInTarget === 0,
    dataHashVerified: mismatches.length === 0,
    verified,
    mismatches,
  };
  console.log(JSON.stringify(report, null, 2));
  if (!evaluation.passed) {
    throw new Error(
      `Restore drill failed: ${mismatches.join(", ") || "verification/RPO/RTO gate"}`,
    );
  }
}

let failed = false;
try {
  await main();
} catch (error) {
  failed = true;
  console.error(
    `[restore:drill] FAIL ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`,
  );
} finally {
  if (targetPool) {
    await targetPool.end().catch(() => undefined);
  }
  await dropTargetDatabase();
  if (maintenancePool) {
    await maintenancePool.end().catch(() => undefined);
  }
  if (markupId && sourcePool) {
    await sourcePool
      .query("delete from audit_event where id = $1", [markupId])
      .catch(() => undefined);
  }
  if (sourcePool) {
    await sourcePool.end().catch(() => undefined);
  }
  rmSync(tempDir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
