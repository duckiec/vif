import { createHash, randomBytes } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, isAbsolute, join, relative, resolve } from "node:path";
import { composeCommand, ensureCommandSuccess, resolveProfiles } from "./compose.mjs";
import {
  BACKUP_FORMAT_VERSION,
  BACKUP_HELPER_IMAGE,
  BACKUP_TOOL_NAME,
  CLI_VERSION,
  COMPOSE_PROJECT,
  DEFAULT_BACKUP_ROOT,
  REPO_ROOT,
} from "./constants.mjs";

export class BackupError extends Error {
  constructor(message, code = "BACKUP_ERROR") {
    super(message);
    this.name = "BackupError";
    this.code = code;
  }
}

export function computeSha256(data) {
  return createHash("sha256")
    .update(typeof data === "string" ? Buffer.from(data, "utf8") : data)
    .digest("hex");
}

export function formatBackupTimestamp(date = new Date()) {
  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}

export function quoteIdent(identifier) {
  return `"${String(identifier).replaceAll('"', '""')}"`;
}

export function sanitizeVolumeFileName(volumeName) {
  return String(volumeName).replaceAll(/[^A-Za-z0-9_.-]/g, "_");
}

export function safeResolveRelative(rootDir, relativePath) {
  if (typeof relativePath !== "string" || relativePath.length === 0) {
    throw new BackupError("Backup manifest contains an invalid file path.");
  }
  if (relativePath.includes("\0")) {
    throw new BackupError("Backup manifest contains an unsafe file path.");
  }
  const normalized = relativePath.replaceAll("\\", "/");
  if (normalized.startsWith("/") || /^[A-Za-z]:/.test(normalized) || normalized.startsWith("//")) {
    throw new BackupError("Backup manifest contains an absolute file path.");
  }
  const parts = normalized.split("/");
  if (parts.some((part) => part === "" || part === "." || part === "..")) {
    throw new BackupError("Backup manifest contains an unsafe relative file path.");
  }
  const root = resolve(rootDir);
  const full = resolve(root, ...parts);
  const rel = relative(root, full);
  if (rel.startsWith("..") || isAbsolute(rel)) {
    throw new BackupError("Backup manifest path escapes the backup directory.");
  }
  return full;
}

function contextOptions({ composeFile, envFile, project = COMPOSE_PROJECT, profiles = [] }) {
  return { composeFile, envFile, project, profiles };
}

export function buildPgDumpArgs({
  composeFile,
  envFile,
  project = COMPOSE_PROJECT,
  profiles = [],
  env = {},
}) {
  const user = env.POSTGRES_USER?.trim() || "vif";
  const database = env.POSTGRES_DB?.trim() || "vif";
  return composeCommand(contextOptions({ composeFile, envFile, project, profiles }), [
    "exec",
    "-T",
    "postgres",
    "pg_dump",
    "-U",
    user,
    "-d",
    database,
    "--format=plain",
    "--no-owner",
  ]);
}

export function buildPsqlQueryArgs({
  composeFile,
  envFile,
  project = COMPOSE_PROJECT,
  profiles = [],
  env = {},
  database = env.POSTGRES_DB?.trim() || "vif",
  sql,
}) {
  const user = env.POSTGRES_USER?.trim() || "vif";
  return composeCommand(contextOptions({ composeFile, envFile, project, profiles }), [
    "exec",
    "-T",
    "postgres",
    "psql",
    "-X",
    "-q",
    "-t",
    "-A",
    "-v",
    "ON_ERROR_STOP=1",
    "-U",
    user,
    "-d",
    database,
    "-c",
    sql,
  ]);
}

export function buildPsqlRestoreArgs({
  composeFile,
  envFile,
  project = COMPOSE_PROJECT,
  profiles = [],
  env = {},
  database = env.POSTGRES_DB?.trim() || "vif",
}) {
  const user = env.POSTGRES_USER?.trim() || "vif";
  return composeCommand(contextOptions({ composeFile, envFile, project, profiles }), [
    "exec",
    "-T",
    "postgres",
    "psql",
    "-X",
    "-q",
    "-v",
    "ON_ERROR_STOP=1",
    "--single-transaction",
    "-U",
    user,
    "-d",
    database,
  ]);
}

export function buildVolumeBackupArgs(volumeName, image = BACKUP_HELPER_IMAGE) {
  return [
    "run",
    "--rm",
    "--user",
    "0:0",
    "-v",
    `${volumeName}:/source:ro`,
    image,
    "tar",
    "-C",
    "/source",
    "-czf",
    "-",
    ".",
  ];
}

export function buildVolumeRestoreArgs(volumeName, image = BACKUP_HELPER_IMAGE) {
  return [
    "run",
    "--rm",
    "-i",
    "--user",
    "0:0",
    "-v",
    `${volumeName}:/target`,
    image,
    "tar",
    "-C",
    "/target",
    "-xzf",
    "-",
  ];
}

export function buildComposeDownArgs(context) {
  return composeCommand(context, ["down", "--remove-orphans"]);
}

export function buildComposeUpDepsArgs(context) {
  return composeCommand(context, [
    "up",
    "-d",
    "--wait",
    "--wait-timeout",
    "120",
    "postgres",
    "redis",
  ]);
}

export function buildComposeUpArgs(context) {
  return composeCommand(context, ["up", "-d", "--wait", "--wait-timeout", "180"]);
}

export function buildMigrateArgs(context) {
  return composeCommand(context, ["run", "--rm", "migrate"]);
}

export const SQL_LIST_TABLES = `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name;`;

export const SQL_MIGRATIONS = `SELECT CASE WHEN to_regclass('drizzle.__drizzle_migrations') IS NULL THEN '0||' ELSE (SELECT count(*)::text || '|' || coalesce(max(created_at)::text, '') || '|' || coalesce((SELECT hash FROM drizzle.__drizzle_migrations ORDER BY created_at DESC, id DESC LIMIT 1), '') FROM drizzle.__drizzle_migrations) END;`;

/** Ensures the non-owner runtime role exists before restoring ACL grants from the dump. */
export const SQL_ENSURE_RUNTIME_ROLE = `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'vif_app') THEN CREATE ROLE vif_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS; END IF; END $$;`;

export function sqlTableStats(tableName) {
  return `SELECT count(*)::text || '|' || md5(coalesce(string_agg(md5(row_to_json(t)::text), '' ORDER BY md5(row_to_json(t)::text)), '')) FROM public.${quoteIdent(tableName)} AS t;`;
}

function runMetadataQuery(runner, context, env, database, sql) {
  const result = runner(
    buildPsqlQueryArgs({
      ...context,
      env,
      database,
      sql,
    }),
    { encoding: "utf8" },
  );
  ensureCommandSuccess(result, "psql metadata query");
  return String(result.stdout ?? "");
}

export function parseTableStats(text) {
  const line = String(text).trim().split(/\r?\n/)[0]?.trim() ?? "";
  const separator = line.indexOf("|");
  if (separator === -1) {
    throw new BackupError("Could not parse table row-count/hash metadata from Postgres.");
  }
  const rowCount = Number.parseInt(line.slice(0, separator), 10);
  const hash = line.slice(separator + 1).trim();
  if (!Number.isInteger(rowCount) || rowCount < 0 || !hash) {
    throw new BackupError("Could not parse table row-count/hash metadata from Postgres.");
  }
  return { rowCount, hash };
}

export function parseMigrationsRow(text) {
  const line = String(text).trim().split(/\r?\n/)[0]?.trim() ?? "";
  const parts = line.split("|");
  const count = Number.parseInt(parts[0] ?? "", 10);
  if (!Number.isInteger(count) || count < 0) {
    return { count: 0, lastCreatedAt: null, lastHash: null };
  }
  const lastCreatedAt = parts[1]?.trim() ? parts[1].trim() : null;
  const lastHash = parts.slice(2).join("|").trim() || null;
  return { count, lastCreatedAt, lastHash };
}

export function fetchDatabaseMetadata({ runner, context, env, database }) {
  const targetDatabase = database ?? env.POSTGRES_DB?.trim() ?? "vif";
  const tablesText = runMetadataQuery(runner, context, env, targetDatabase, SQL_LIST_TABLES);
  const tableNames = tablesText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const tables = [];
  let totalRows = 0;
  for (const name of tableNames) {
    const stats = parseTableStats(
      runMetadataQuery(runner, context, env, targetDatabase, sqlTableStats(name)),
    );
    tables.push({ name, rowCount: stats.rowCount, hash: stats.hash });
    totalRows += stats.rowCount;
  }
  const migrations = parseMigrationsRow(
    runMetadataQuery(runner, context, env, targetDatabase, SQL_MIGRATIONS),
  );
  return { tables, totalRows, migrations };
}

function volumeExists(runner, volumeName) {
  const result = runner(["volume", "inspect", volumeName], { encoding: "utf8" });
  return result.status === 0;
}

function validateDockerVolumeName(name) {
  if (!/^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(name)) {
    throw new BackupError(`Invalid Docker volume name: ${name}`);
  }
  return name;
}

const EXCLUDED_VOLUME_KEY_PATTERN =
  /^(?:postgres|pgdata|redis|caddy|mailpit|prometheus|grafana|otel|loki|tempo)/i;

export function discoverBackupVolumes({ runner, context, explicitVolumes, log = () => {} }) {
  if (explicitVolumes !== undefined) {
    const list = (
      Array.isArray(explicitVolumes) ? explicitVolumes : String(explicitVolumes).split(",")
    )
      .map((entry) => String(entry).trim())
      .filter(Boolean);
    const volumes = [];
    for (const name of list) {
      const dockerName = validateDockerVolumeName(name);
      if (!volumeExists(runner, dockerName)) {
        throw new BackupError(`Configured backup volume not found: ${dockerName}`);
      }
      volumes.push({ name: dockerName, logicalName: null });
    }
    return { volumes, skipped: [] };
  }
  const result = runner(composeCommand(context, ["config", "--volumes"]), { encoding: "utf8" });
  ensureCommandSuccess(result, "docker compose config --volumes");
  const keys = String(result.stdout ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const volumes = [];
  const skipped = [];
  for (const key of keys) {
    if (EXCLUDED_VOLUME_KEY_PATTERN.test(key)) {
      continue;
    }
    const dockerName = validateDockerVolumeName(`${context.project}_${key}`);
    if (!volumeExists(runner, dockerName)) {
      skipped.push(key);
      log(`[selfhost:backup] Skipping missing volume ${dockerName}`);
      continue;
    }
    volumes.push({ name: dockerName, logicalName: key });
  }
  return { volumes, skipped };
}

function writeJsonAtomic(filePath, value) {
  const directory = resolve(filePath, "..");
  const tempPath = join(
    directory,
    `.${basename(filePath)}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`,
  );
  try {
    writeFileSync(tempPath, `${JSON.stringify(value, null, 2)}\n`, {
      encoding: "utf8",
      mode: 0o600,
      flag: "wx",
    });
    renameSync(tempPath, filePath);
  } finally {
    rmSync(tempPath, { force: true });
  }
}

function ensureUniqueBackupDir(root, timestamp) {
  let candidate = join(root, timestamp);
  let suffix = 2;
  while (existsSync(candidate)) {
    candidate = join(root, `${timestamp}-${suffix}`);
    suffix += 1;
  }
  return candidate;
}

export async function runBackup({
  env = {},
  envFile,
  composeFile,
  project = COMPOSE_PROJECT,
  profiles = [],
  runner,
  backupRoot,
  now = new Date(),
  volumes,
  repoRoot = REPO_ROOT,
  log = () => {},
}) {
  if (typeof runner !== "function") {
    throw new BackupError("Docker runner is required for backup.");
  }
  const user = env.POSTGRES_USER?.trim();
  const database = env.POSTGRES_DB?.trim();
  if (!user || !database) {
    throw new BackupError("POSTGRES_USER and POSTGRES_DB are required for backup.");
  }
  const date = typeof now === "function" ? now() : now;
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    throw new BackupError("Invalid backup timestamp.");
  }
  const effectiveProfiles = resolveProfiles(env, profiles);
  const context = contextOptions({
    composeFile,
    envFile,
    project,
    profiles: effectiveProfiles,
  });
  const root = resolve(backupRoot ?? join(repoRoot, DEFAULT_BACKUP_ROOT));
  const backupDir = ensureUniqueBackupDir(root, formatBackupTimestamp(date));
  const files = {};
  let createdDir = false;

  try {
    mkdirSync(join(backupDir, "volumes"), { recursive: true, mode: 0o700 });
    createdDir = true;

    log("[selfhost:backup] Dumping Postgres with pg_dump...");
    const dumpResult = runner(buildPgDumpArgs({ ...context, env }), {
      encoding: "utf8",
    });
    ensureCommandSuccess(dumpResult, "pg_dump");
    const dumpText = String(dumpResult.stdout ?? "");
    if (!dumpText.trim()) {
      throw new BackupError("pg_dump returned an empty dump.");
    }
    const dumpBuffer = Buffer.from(dumpText, "utf8");
    const dumpFile = "postgres.sql";
    writeFileSync(join(backupDir, dumpFile), dumpBuffer, { mode: 0o600 });
    const dumpSha = computeSha256(dumpBuffer);
    files[dumpFile] = { sha256: dumpSha, bytes: dumpBuffer.length };

    log("[selfhost:backup] Reading table and migration metadata...");
    const metadata = fetchDatabaseMetadata({ runner, context, env, database });

    let explicitVolumes = volumes;
    if (explicitVolumes === undefined && env.VIF_BACKUP_VOLUMES?.trim()) {
      explicitVolumes = env.VIF_BACKUP_VOLUMES.split(",")
        .map((entry) => entry.trim())
        .filter(Boolean);
    }
    log("[selfhost:backup] Archiving persistent storage volumes...");
    const discovered = discoverBackupVolumes({
      runner,
      context,
      explicitVolumes,
      log,
    });
    const volumeEntries = [];
    for (const volume of discovered.volumes) {
      const result = runner(buildVolumeBackupArgs(volume.name), { encoding: "buffer" });
      ensureCommandSuccess(result, `volume backup ${volume.name}`);
      const data = Buffer.isBuffer(result.stdout)
        ? result.stdout
        : Buffer.from(String(result.stdout ?? ""), "utf8");
      if (data.length === 0) {
        throw new BackupError(`Volume archive for ${volume.name} is empty.`);
      }
      const relativeFile = `volumes/${sanitizeVolumeFileName(volume.name)}.tar.gz`;
      const target = safeResolveRelative(backupDir, relativeFile);
      writeFileSync(target, data, { mode: 0o600 });
      const sha = computeSha256(data);
      files[relativeFile] = { sha256: sha, bytes: data.length };
      volumeEntries.push({
        name: volume.name,
        ...(volume.logicalName ? { logicalName: volume.logicalName } : {}),
        file: relativeFile,
        bytes: data.length,
        sha256: sha,
      });
    }

    const releaseVersion = env.VIF_VERSION?.trim() || CLI_VERSION;
    const manifest = {
      formatVersion: BACKUP_FORMAT_VERSION,
      tool: BACKUP_TOOL_NAME,
      version: releaseVersion,
      cliVersion: CLI_VERSION,
      createdAt: date.toISOString(),
      composeProject: project,
      checksumAlgorithm: "sha256",
      files,
      database: {
        engine: "postgresql",
        file: dumpFile,
        bytes: dumpBuffer.length,
        sha256: dumpSha,
        user,
        database,
        tables: metadata.tables,
        totalRows: metadata.totalRows,
        migrations: metadata.migrations,
      },
      volumes: volumeEntries,
      volumesSkipped: discovered.skipped,
    };
    validateManifestOrThrow(manifest);
    const manifestPath = join(backupDir, "manifest.json");
    writeJsonAtomic(manifestPath, manifest);
    log(
      `[selfhost:backup] Backup written to ${backupDir} (${metadata.totalRows} rows across ${metadata.tables.length} tables, ${volumeEntries.length} volume(s)).`,
    );
    return { backupDir, manifestPath, manifest };
  } catch (error) {
    if (createdDir) {
      rmSync(backupDir, { recursive: true, force: true });
    }
    throw error;
  }
}

export function validateManifest(manifest) {
  const problems = [];
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    return ["manifest is not an object"];
  }
  if (manifest.formatVersion !== BACKUP_FORMAT_VERSION) {
    problems.push(`unsupported formatVersion ${String(manifest.formatVersion)}`);
  }
  if (typeof manifest.createdAt !== "string" || Number.isNaN(Date.parse(manifest.createdAt))) {
    problems.push("createdAt must be an ISO timestamp");
  }
  if (!manifest.files || typeof manifest.files !== "object" || Array.isArray(manifest.files)) {
    problems.push("files must be an object");
  } else {
    for (const [file, entry] of Object.entries(manifest.files)) {
      try {
        safeResolveRelative("/backup-root", file);
      } catch (error) {
        problems.push(`unsafe file path ${file}: ${error.message}`);
      }
      if (
        !entry ||
        typeof entry !== "object" ||
        typeof entry.sha256 !== "string" ||
        !/^[a-f0-9]{64}$/.test(entry.sha256) ||
        !Number.isInteger(entry.bytes) ||
        entry.bytes < 0
      ) {
        problems.push(`invalid file entry for ${file}`);
      }
    }
  }
  const database = manifest.database;
  if (!database || typeof database !== "object") {
    problems.push("database metadata is missing");
  } else {
    if (typeof database.file !== "string" || !manifest.files?.[database.file]) {
      problems.push("database.file is not listed in files");
    }
    if (
      typeof database.sha256 !== "string" ||
      manifest.files?.[database.file]?.sha256 !== database.sha256
    ) {
      problems.push("database.sha256 does not match files metadata");
    }
    if (!Array.isArray(database.tables)) {
      problems.push("database.tables must be an array");
    } else {
      for (const table of database.tables) {
        if (
          !table ||
          typeof table !== "object" ||
          typeof table.name !== "string" ||
          !Number.isInteger(table.rowCount) ||
          table.rowCount < 0 ||
          typeof table.hash !== "string" ||
          table.hash.length === 0
        ) {
          problems.push("database.tables contains an invalid table entry");
          break;
        }
      }
    }
    if (
      !database.migrations ||
      typeof database.migrations !== "object" ||
      !Number.isInteger(database.migrations.count) ||
      database.migrations.count < 0
    ) {
      problems.push("database.migrations metadata is invalid");
    }
  }
  if (!Array.isArray(manifest.volumes)) {
    problems.push("volumes must be an array");
  } else {
    for (const volume of manifest.volumes) {
      if (
        !volume ||
        typeof volume !== "object" ||
        typeof volume.name !== "string" ||
        typeof volume.file !== "string" ||
        !manifest.files?.[volume.file]
      ) {
        problems.push("volumes contains an invalid entry");
        break;
      }
    }
  }
  return problems;
}

export function validateManifestOrThrow(manifest) {
  const problems = validateManifest(manifest);
  if (problems.length > 0) {
    throw new BackupError(`Invalid backup manifest: ${problems.join("; ")}`);
  }
  return manifest;
}

export function readBackupManifest(backupDir) {
  const manifestPath = join(resolve(backupDir), "manifest.json");
  if (!existsSync(manifestPath)) {
    throw new BackupError(`Backup manifest not found at ${manifestPath}`);
  }
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  } catch (error) {
    throw new BackupError(`Could not parse backup manifest: ${error.message}`);
  }
  validateManifestOrThrow(manifest);
  return { manifest, manifestPath, backupDir: resolve(backupDir) };
}

export function verifyBackupFiles(backupDir, manifest) {
  validateManifestOrThrow(manifest);
  const root = resolve(backupDir);
  const checks = [];
  for (const [file, entry] of Object.entries(manifest.files)) {
    const absolute = safeResolveRelative(root, file);
    if (!existsSync(absolute)) {
      throw new BackupError(`Backup file is missing: ${file}`);
    }
    const data = readFileSync(absolute);
    if (data.length !== entry.bytes) {
      throw new BackupError(`Backup file size mismatch for ${file}`);
    }
    const hash = computeSha256(data);
    if (hash !== entry.sha256) {
      throw new BackupError(`Backup checksum mismatch for ${file}`);
    }
    checks.push({ file, bytes: data.length, sha256: hash });
  }
  return checks;
}

export function verifyBackup(backupDir) {
  const loaded = readBackupManifest(backupDir);
  const files = verifyBackupFiles(loaded.backupDir, loaded.manifest);
  return { ...loaded, files };
}

export function findLatestBackup(backupRoot = join(REPO_ROOT, DEFAULT_BACKUP_ROOT)) {
  const root = resolve(backupRoot);
  if (!existsSync(root)) {
    return null;
  }
  const candidates = [];
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) {
      continue;
    }
    const dir = join(root, entry.name);
    if (!existsSync(join(dir, "manifest.json"))) {
      continue;
    }
    try {
      const { manifest } = readBackupManifest(dir);
      candidates.push({ dir, createdAt: Date.parse(manifest.createdAt) });
    } catch {
      // Ignore incomplete/invalid backup directories when picking the latest.
    }
  }
  candidates.sort(
    (left, right) => right.createdAt - left.createdAt || right.dir.localeCompare(left.dir),
  );
  return candidates[0]?.dir ?? null;
}

export function compareDatabaseMetadata(expected, actual) {
  const mismatches = [];
  const expectedTables = new Map((expected.tables ?? []).map((table) => [table.name, table]));
  const actualTables = new Map((actual.tables ?? []).map((table) => [table.name, table]));
  for (const [name, table] of expectedTables) {
    const restored = actualTables.get(name);
    if (!restored) {
      mismatches.push(`missing:${name}`);
      continue;
    }
    if (restored.rowCount !== table.rowCount) {
      mismatches.push(`rows:${name}:${restored.rowCount}!==${table.rowCount}`);
    }
    if (restored.hash !== table.hash) {
      mismatches.push(`hash:${name}`);
    }
  }
  const expectedMigrations = expected.migrations ?? { count: 0, lastHash: null };
  const actualMigrations = actual.migrations ?? { count: 0, lastHash: null };
  if (actualMigrations.count < expectedMigrations.count) {
    mismatches.push(`migrations:${actualMigrations.count}<${expectedMigrations.count}`);
  } else if (
    actualMigrations.count === expectedMigrations.count &&
    expectedMigrations.lastHash &&
    actualMigrations.lastHash &&
    expectedMigrations.lastHash !== actualMigrations.lastHash
  ) {
    mismatches.push("migration-hash");
  }
  const extraTables = [...actualTables.keys()].filter((name) => !expectedTables.has(name));
  return {
    ok: mismatches.length === 0,
    mismatches,
    tablesChecked: expectedTables.size,
    expectedTotalRows: expected.totalRows ?? 0,
    actualTotalRows: actual.totalRows ?? 0,
    extraTables,
  };
}

export async function runRestore({
  env = {},
  envFile,
  composeFile,
  project = COMPOSE_PROJECT,
  profiles = [],
  runner,
  backupDir,
  yes = false,
  confirm,
  dryRun = false,
  noStart = false,
  log = () => {},
}) {
  if (!backupDir) {
    throw new BackupError("Restore requires a backup directory (use --from <dir>).");
  }
  if (typeof runner !== "function") {
    throw new BackupError("Docker runner is required for restore.");
  }
  const user = env.POSTGRES_USER?.trim();
  const database = env.POSTGRES_DB?.trim();
  if (!user || !database) {
    throw new BackupError("POSTGRES_USER and POSTGRES_DB are required for restore.");
  }
  const verified = verifyBackup(backupDir);
  const { manifest } = verified;
  if (dryRun) {
    return {
      dryRun: true,
      backupDir: verified.backupDir,
      manifest,
      verified: true,
    };
  }
  if (!yes) {
    if (typeof confirm === "function") {
      const accepted = await confirm({ backupDir: verified.backupDir, manifest });
      if (!accepted) {
        throw new BackupError("Restore cancelled.", "ECANCELLED");
      }
    } else if (confirm !== true) {
      throw new BackupError(
        "Restore is destructive and requires explicit confirmation; re-run with --yes.",
        "ECONFIRM",
      );
    }
  }

  const effectiveProfiles = resolveProfiles(env, profiles);
  const root = verified.backupDir;
  const context = contextOptions({
    composeFile,
    envFile,
    project,
    profiles: effectiveProfiles,
  });

  log("[selfhost:restore] Stopping the stack...");
  ensureCommandSuccess(runner(buildComposeDownArgs(context), { encoding: "utf8" }), "compose down");
  log("[selfhost:restore] Starting Postgres and Redis...");
  ensureCommandSuccess(
    runner(buildComposeUpDepsArgs(context), { encoding: "utf8" }),
    "compose up postgres redis",
  );

  log("[selfhost:restore] Recreating a fresh database...");
  const dropSql = `DROP DATABASE IF EXISTS ${quoteIdent(database)} WITH (FORCE)`;
  const createSql = `CREATE DATABASE ${quoteIdent(database)}`;
  ensureCommandSuccess(
    runner(buildPsqlQueryArgs({ ...context, env, database: "postgres", sql: dropSql }), {
      encoding: "utf8",
    }),
    "drop database",
  );
  ensureCommandSuccess(
    runner(buildPsqlQueryArgs({ ...context, env, database: "postgres", sql: createSql }), {
      encoding: "utf8",
    }),
    "create database",
  );
  ensureCommandSuccess(
    runner(
      buildPsqlQueryArgs({
        ...context,
        env,
        database: "postgres",
        sql: SQL_ENSURE_RUNTIME_ROLE,
      }),
      { encoding: "utf8" },
    ),
    "ensure runtime role",
  );

  let volumesRestored = 0;
  for (const volume of manifest.volumes) {
    const targetVolume = validateDockerVolumeName(
      volume.logicalName ? `${project}_${volume.logicalName}` : volume.name,
    );
    const data = readFileSync(safeResolveRelative(root, volume.file));
    if (volumeExists(runner, targetVolume)) {
      ensureCommandSuccess(
        runner(["volume", "rm", targetVolume], { encoding: "utf8" }),
        `remove volume ${targetVolume}`,
      );
    }
    ensureCommandSuccess(
      runner(["volume", "create", targetVolume], { encoding: "utf8" }),
      `create volume ${targetVolume}`,
    );
    ensureCommandSuccess(
      runner(buildVolumeRestoreArgs(targetVolume), {
        encoding: "utf8",
        input: data,
      }),
      `restore volume ${targetVolume}`,
    );
    volumesRestored += 1;
  }

  log("[selfhost:restore] Restoring Postgres dump...");
  const dumpSql = readFileSync(safeResolveRelative(root, manifest.database.file), "utf8");
  ensureCommandSuccess(
    runner(buildPsqlRestoreArgs({ ...context, env, database }), {
      encoding: "utf8",
      input: dumpSql,
    }),
    "restore Postgres dump",
  );

  log("[selfhost:restore] Running migrations...");
  ensureCommandSuccess(runner(buildMigrateArgs(context), { encoding: "utf8" }), "run migrations");

  log("[selfhost:restore] Verifying row counts and data hashes...");
  const restoredMetadata = fetchDatabaseMetadata({ runner, context, env, database });
  const comparison = compareDatabaseMetadata(manifest.database, restoredMetadata);
  if (!comparison.ok) {
    throw new BackupError(
      `Restore verification failed: ${comparison.mismatches.join(", ")}`,
      "EVERIFY",
    );
  }

  if (!noStart) {
    log("[selfhost:restore] Starting the stack...");
    ensureCommandSuccess(runner(buildComposeUpArgs(context), { encoding: "utf8" }), "compose up");
  }

  log(
    `[selfhost:restore] Restore verified: ${comparison.tablesChecked} table(s), ${restoredMetadata.totalRows} row(s), ${volumesRestored} volume(s).`,
  );
  return {
    backupDir: root,
    manifest,
    verified: true,
    tablesChecked: comparison.tablesChecked,
    totalRows: restoredMetadata.totalRows,
    volumesRestored,
    started: !noStart,
    migrations: {
      expected: manifest.database.migrations,
      actual: restoredMetadata.migrations,
    },
  };
}
