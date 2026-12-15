import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { type DatabaseConfig, resolveDatabaseConfig } from "@vif/db";

const ROOT_ENV_FILE = fileURLToPath(new URL("../../../.env", import.meta.url));
const LOCAL_REDIS_URL = "redis://localhost:6379";

/** Loads the repository-root `.env` when present. Existing environment variables win. */
export function loadRootEnv(): void {
  if (existsSync(ROOT_ENV_FILE)) {
    process.loadEnvFile(ROOT_ENV_FILE);
  }
}

export interface ApiConfig {
  host: string;
  port: number;
  database: DatabaseConfig;
  redisUrl: string;
}

function parsePort(raw: string | undefined): number {
  if (raw === undefined || raw === "") {
    return 3001;
  }
  const port = Number.parseInt(raw, 10);
  if (!Number.isInteger(port) || port <= 0 || port > 65_535) {
    throw new Error("API_PORT must be an integer between 1 and 65535");
  }
  return port;
}

export function resolveApiConfig(env: NodeJS.ProcessEnv = process.env): ApiConfig {
  const redisUrl = env.REDIS_URL ?? (env.NODE_ENV === "production" ? undefined : LOCAL_REDIS_URL);
  if (!redisUrl) {
    throw new Error("REDIS_URL is required when NODE_ENV=production");
  }
  return {
    host: env.API_HOST ?? "127.0.0.1",
    port: parsePort(env.API_PORT),
    database: resolveDatabaseConfig(env),
    redisUrl,
  };
}
