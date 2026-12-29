import { existsSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Venue Hub runtime configuration (STEP-020).
 *
 * The hub is a single-venue LAN appliance. Configuration comes from
 * `HUB_*` environment variables (typically loaded from the service env file
 * created by the installer). Secrets stay in the env file and are never logged.
 */

export const HUB_APP_ID = "hub" as const;
export const HUB_SERVICE_NAME = "vif-hub" as const;
export const HUB_VERSION = "0.1.0" as const;
export const HUB_PROTOCOL_VERSION = 1 as const;

export const HUB_MDNS_SERVICE = "vif-hub" as const;
export const HUB_MDNS_SERVICE_TYPE = "_vif-hub._tcp.local" as const;
export const HUB_DEFAULT_PORT = 4000;
export const HUB_DEFAULT_HOST = "0.0.0.0";
export const HUB_DEFAULT_VENUE_ID = "ven_maison_orme";
export const HUB_DEFAULT_VENUE_NAME = "Maison Orme";
export const HUB_DEFAULT_INSTANCE_NAME = "Vif Hub Maison Orme";
export const HUB_DEFAULT_HOSTNAME = "hub.local";
export const HUB_DEFAULT_CLOUD_API_URL = "http://127.0.0.1:3001";

export const hubLogLevels = ["fatal", "error", "warn", "info", "debug", "trace", "silent"] as const;
export type HubLogLevel = (typeof hubLogLevels)[number];

export const hubPrinterModes = ["sandbox", "disabled"] as const;
export type HubPrinterMode = (typeof hubPrinterModes)[number];

export interface HubConfig {
  host: string;
  port: number;
  dataDir: string;
  dbPath: string;
  spoolDir: string;
  venueId: string;
  venueName: string;
  instanceId: string;
  instanceName: string;
  deviceId: string;
  cloudApiUrl: string;
  syncToken: string | null;
  syncIntervalMs: number;
  syncBatchSize: number;
  syncTimeoutMs: number;
  syncMaxAttempts: number;
  syncLagWarnMs: number;
  mdnsEnabled: boolean;
  mdnsHost: string;
  printerMode: HubPrinterMode;
  printerId: string;
  printerName: string;
  printIntervalMs: number;
  eventRetentionLimit: number;
  heartbeatMs: number;
  logLevel: HubLogLevel;
  logFile: string | null;
  environment: string;
  release: string;
  version: string;
  healthMinFreeBytes: number;
}

const ROOT_ENV_FILE = fileURLToPath(new URL("../../../.env", import.meta.url));

function parsePositiveInt(
  raw: string | undefined,
  fallback: number,
  name: string,
  max = Number.MAX_SAFE_INTEGER,
): number {
  if (raw === undefined || raw.trim() === "") {
    return fallback;
  }
  const value = Number.parseInt(raw, 10);
  if (!Number.isInteger(value) || value <= 0 || value > max) {
    throw new Error(`${name} must be an integer between 1 and ${max}`);
  }
  return value;
}

function parseNonNegativeInt(raw: string | undefined, fallback: number, name: string): number {
  if (raw === undefined || raw.trim() === "") {
    return fallback;
  }
  const value = Number.parseInt(raw, 10);
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${name} must be a non-negative integer`);
  }
  return value;
}

function parsePort(raw: string | undefined): number {
  return parsePositiveInt(raw, HUB_DEFAULT_PORT, "HUB_PORT", 65_535);
}

function parseBoolean(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined || raw.trim() === "") {
    return fallback;
  }
  const normalized = raw.trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) {
    return true;
  }
  if (["0", "false", "no", "off"].includes(normalized)) {
    return false;
  }
  return fallback;
}

function parseLogLevel(raw: string | undefined, fallback: HubLogLevel): HubLogLevel {
  if (raw === undefined || raw.trim() === "") {
    return fallback;
  }
  const value = raw.trim().toLowerCase();
  if (!(hubLogLevels as ReadonlyArray<string>).includes(value)) {
    throw new Error(`HUB_LOG_LEVEL must be one of: ${hubLogLevels.join(", ")}`);
  }
  return value as HubLogLevel;
}

function parsePrinterMode(raw: string | undefined): HubPrinterMode {
  if (raw === undefined || raw.trim() === "") {
    return "sandbox";
  }
  const value = raw.trim().toLowerCase();
  if (!(hubPrinterModes as ReadonlyArray<string>).includes(value)) {
    throw new Error(`HUB_PRINTER_MODE must be one of: ${hubPrinterModes.join(", ")}`);
  }
  return value as HubPrinterMode;
}

function resolvePath(raw: string | undefined, fallback: string, cwd: string): string {
  if (raw === undefined || raw.trim() === "") {
    return resolve(cwd, fallback);
  }
  return isAbsolute(raw) ? raw : resolve(cwd, raw);
}

function normalizeBaseUrl(raw: string | undefined): string {
  const value = raw?.trim() ? raw.trim() : HUB_DEFAULT_CLOUD_API_URL;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("HUB_CLOUD_API_URL must be a valid http(s) URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("HUB_CLOUD_API_URL must use http or https");
  }
  return url.toString().replace(/\/+$/, "");
}

/** Loads `HUB_ENV_FILE` when set, otherwise the repo-root `.env` if present. */
export function loadHubEnv(env: NodeJS.ProcessEnv = process.env): void {
  const explicit = env.HUB_ENV_FILE?.trim();
  if (explicit && existsSync(explicit)) {
    process.loadEnvFile(explicit);
    return;
  }
  if (!explicit && existsSync(ROOT_ENV_FILE)) {
    process.loadEnvFile(ROOT_ENV_FILE);
  }
}

export function resolveHubConfig(
  env: NodeJS.ProcessEnv = process.env,
  options: { cwd?: string } = {},
): HubConfig {
  const cwd = options.cwd ?? process.cwd();
  const port = parsePort(env.HUB_PORT);
  const host = env.HUB_HOST?.trim() || HUB_DEFAULT_HOST;
  const dataDir = resolvePath(env.HUB_DATA_DIR, ".hub-data", cwd);
  const dbPath = resolvePath(env.HUB_DB_PATH, `${dataDir}/hub.sqlite`, cwd);
  const spoolDir = resolvePath(env.HUB_SPOOL_DIR, `${dataDir}/spool`, cwd);
  const venueId = env.HUB_VENUE_ID?.trim() || HUB_DEFAULT_VENUE_ID;
  const venueName = env.HUB_VENUE_NAME?.trim() || HUB_DEFAULT_VENUE_NAME;
  const instanceName = env.HUB_INSTANCE_NAME?.trim() || HUB_DEFAULT_INSTANCE_NAME;
  const instanceId =
    env.HUB_INSTANCE_ID?.trim() || `hub_${venueId.replaceAll(/[^a-zA-Z0-9_-]/g, "_")}`;
  const deviceId = env.HUB_DEVICE_ID?.trim() || `hub:${instanceId}`;
  const cloudApiUrl = normalizeBaseUrl(env.HUB_CLOUD_API_URL);
  const syncToken = env.HUB_SYNC_TOKEN?.trim() ? env.HUB_SYNC_TOKEN.trim() : null;
  const logLevelRaw = env.HUB_LOG_LEVEL ?? env.LOG_LEVEL;
  const logLevel = parseLogLevel(logLevelRaw, env.NODE_ENV === "test" ? "silent" : "info");
  const logFileRaw = env.HUB_LOG_FILE?.trim();
  const logFile = logFileRaw
    ? isAbsolute(logFileRaw)
      ? logFileRaw
      : resolve(cwd, logFileRaw)
    : null;
  const environment = env.VIF_ENV ?? env.NODE_ENV ?? "development";
  const release = env.VIF_RELEASE ?? env.GITHUB_SHA ?? "dev";
  const healthMinFreeBytes =
    parseNonNegativeInt(env.HUB_MIN_FREE_MB, 256, "HUB_MIN_FREE_MB") * 1024 * 1024;

  return {
    host,
    port,
    dataDir,
    dbPath,
    spoolDir,
    venueId,
    venueName,
    instanceId,
    instanceName,
    deviceId,
    cloudApiUrl,
    syncToken,
    syncIntervalMs: parsePositiveInt(env.HUB_SYNC_INTERVAL_MS, 5_000, "HUB_SYNC_INTERVAL_MS"),
    syncBatchSize: parsePositiveInt(env.HUB_SYNC_BATCH_SIZE, 50, "HUB_SYNC_BATCH_SIZE", 100),
    syncTimeoutMs: parsePositiveInt(env.HUB_SYNC_TIMEOUT_MS, 8_000, "HUB_SYNC_TIMEOUT_MS"),
    syncMaxAttempts: parsePositiveInt(env.HUB_SYNC_MAX_ATTEMPTS, 6, "HUB_SYNC_MAX_ATTEMPTS", 50),
    syncLagWarnMs: parsePositiveInt(env.HUB_SYNC_LAG_WARN_MS, 60_000, "HUB_SYNC_LAG_WARN_MS"),
    mdnsEnabled: parseBoolean(env.HUB_MDNS_ENABLED, true),
    mdnsHost: env.HUB_MDNS_HOST?.trim() || HUB_DEFAULT_HOSTNAME,
    printerMode: parsePrinterMode(env.HUB_PRINTER_MODE),
    printerId: env.HUB_PRINTER_ID?.trim() || "default",
    printerName: env.HUB_PRINTER_NAME?.trim() || "Pass",
    printIntervalMs: parsePositiveInt(env.HUB_PRINT_INTERVAL_MS, 2_000, "HUB_PRINT_INTERVAL_MS"),
    eventRetentionLimit: parsePositiveInt(env.HUB_EVENT_RETENTION, 5_000, "HUB_EVENT_RETENTION"),
    heartbeatMs: parsePositiveInt(env.HUB_WS_HEARTBEAT_MS, 15_000, "HUB_WS_HEARTBEAT_MS"),
    logLevel,
    logFile,
    environment,
    release,
    version: HUB_VERSION,
    healthMinFreeBytes,
  };
}
