import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const LOCAL_DATABASE_URL = "postgresql://vif:vif@localhost:5432/vif";

const ROOT_ENV_FILE = fileURLToPath(new URL("../../../.env", import.meta.url));

/** Loads the repository-root `.env` when present. Existing environment variables win. */
export function loadRootEnv(): void {
  if (existsSync(ROOT_ENV_FILE)) {
    process.loadEnvFile(ROOT_ENV_FILE);
  }
}

export interface DatabaseConfig {
  connectionString: string;
  max: number;
  idleTimeoutMillis: number;
  connectionTimeoutMillis: number;
}

function parsePositiveInt(raw: string | undefined, fallback: number, name: string): number {
  if (raw === undefined || raw === "") {
    return fallback;
  }
  const value = Number.parseInt(raw, 10);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer`);
  }
  return value;
}

export function resolveDatabaseConfig(env: NodeJS.ProcessEnv = process.env): DatabaseConfig {
  const connectionString =
    env.DATABASE_URL ?? (env.NODE_ENV === "production" ? undefined : LOCAL_DATABASE_URL);
  if (!connectionString) {
    throw new Error("DATABASE_URL is required when NODE_ENV=production");
  }
  return {
    connectionString,
    max: parsePositiveInt(env.DATABASE_POOL_MAX, 10, "DATABASE_POOL_MAX"),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  };
}
