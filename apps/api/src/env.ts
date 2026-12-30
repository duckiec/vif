import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { type DatabaseConfig, resolveDatabaseConfig } from "@vif/db";

const ROOT_ENV_FILE = fileURLToPath(new URL("../../../.env", import.meta.url));
const LOCAL_REDIS_URL = "redis://localhost:6379";
const LOCAL_JWT_SECRET = "vif-local-only-jwt-secret-change-me-before-production";

export const DEFAULT_SESSION_TTL_SECONDS = 12 * 60 * 60;
export const DEFAULT_MFA_CHALLENGE_TTL_SECONDS = 5 * 60;
export const DEFAULT_INVITE_TTL_HOURS = 7 * 24;

/** Loads the repository-root `.env` when present. Existing environment variables win. */
export function loadRootEnv(): void {
  if (existsSync(ROOT_ENV_FILE)) {
    process.loadEnvFile(ROOT_ENV_FILE);
  }
}

export interface AuthConfig {
  jwtSecret: string;
  sessionTtlSeconds: number;
  mfaChallengeTtlSeconds: number;
  inviteTtlHours: number;
  secureCookies: boolean;
}

export const logLevels = ["fatal", "error", "warn", "info", "debug", "trace", "silent"] as const;
export type LogLevel = (typeof logLevels)[number];

export interface ObservabilityConfig {
  environment: string;
  release: string;
  serviceName: string;
  logLevel: LogLevel;
  otelEndpoint?: string;
  sentryDsn?: string;
  testRouteEnabled: boolean;
}

export interface IntegrationsConfig {
  lightspeedMode: "sandbox";
  encryptionKey: string;
  lightspeedWebhookSecret: string;
  lightspeedClientId: string | null;
  lightspeedClientSecret: string | null;
  lightspeedApiUrl: string | null;
  monerisMode: "sandbox";
  monerisWebhookSecret: string;
  monerisOfflineLimitCents: number;
  monerisStoreId: string | null;
  monerisApiToken: string | null;
}

export interface ApiConfig {
  host: string;
  port: number;
  database: DatabaseConfig;
  redisUrl: string;
  auth: AuthConfig;
  observability: ObservabilityConfig;
  integrations: IntegrationsConfig;
}

const LOCAL_INTEGRATION_ENCRYPTION_KEY = "vif-local-only-integration-encryption-key-change-me";
const LOCAL_LIGHTSPEED_WEBHOOK_SECRET = "vif-local-only-lightspeed-webhook-secret";
const LOCAL_MONERIS_WEBHOOK_SECRET = "vif-local-only-moneris-webhook-secret";
const DEFAULT_MONERIS_OFFLINE_LIMIT_CENTS = 10_000;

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

export function resolveAuthConfig(env: NodeJS.ProcessEnv = process.env): AuthConfig {
  const production = env.NODE_ENV === "production";
  const jwtSecret = env.AUTH_JWT_SECRET ?? (production ? undefined : LOCAL_JWT_SECRET);
  if (!jwtSecret) {
    throw new Error("AUTH_JWT_SECRET is required when NODE_ENV=production");
  }
  if (production && jwtSecret.length < 32) {
    throw new Error("AUTH_JWT_SECRET must be at least 32 characters in production");
  }
  return {
    jwtSecret,
    sessionTtlSeconds: parsePositiveInt(
      env.AUTH_SESSION_TTL_SECONDS,
      DEFAULT_SESSION_TTL_SECONDS,
      "AUTH_SESSION_TTL_SECONDS",
    ),
    mfaChallengeTtlSeconds: parsePositiveInt(
      env.AUTH_MFA_CHALLENGE_TTL_SECONDS,
      DEFAULT_MFA_CHALLENGE_TTL_SECONDS,
      "AUTH_MFA_CHALLENGE_TTL_SECONDS",
    ),
    inviteTtlHours: parsePositiveInt(
      env.AUTH_INVITE_TTL_HOURS,
      DEFAULT_INVITE_TTL_HOURS,
      "AUTH_INVITE_TTL_HOURS",
    ),
    secureCookies: production,
  };
}

function parseLogLevel(raw: string | undefined, fallback: LogLevel): LogLevel {
  if (raw === undefined || raw === "") {
    return fallback;
  }
  if (!(logLevels as ReadonlyArray<string>).includes(raw)) {
    throw new Error(`LOG_LEVEL must be one of: ${logLevels.join(", ")}`);
  }
  return raw as LogLevel;
}

export function resolveObservabilityConfig(
  env: NodeJS.ProcessEnv = process.env,
): ObservabilityConfig {
  const environment = env.VIF_ENV ?? (env.NODE_ENV === "production" ? "production" : "development");
  const defaultLevel: LogLevel = env.NODE_ENV === "test" ? "silent" : "info";
  const otelEndpoint = env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT ?? env.OTEL_EXPORTER_OTLP_ENDPOINT;
  const sentryDsn = env.SENTRY_DSN;
  const serviceName = env.OTEL_SERVICE_NAME ?? "vif-api";
  const release = env.VIF_RELEASE ?? env.GITHUB_SHA ?? "dev";
  return {
    environment,
    release,
    serviceName,
    logLevel: parseLogLevel(env.LOG_LEVEL, defaultLevel),
    ...(otelEndpoint ? { otelEndpoint } : {}),
    ...(sentryDsn ? { sentryDsn } : {}),
    testRouteEnabled: env.OBSERVABILITY_TEST_ROUTE === "1" && environment !== "production",
  };
}

export function resolveIntegrationsConfig(
  env: NodeJS.ProcessEnv = process.env,
): IntegrationsConfig {
  const production = env.NODE_ENV === "production";
  const modeRaw = (env.LIGHTSPEED_MODE ?? "sandbox").trim().toLowerCase();
  if (modeRaw !== "sandbox") {
    throw new Error(
      "LIGHTSPEED_MODE must be sandbox (contract fake; no live Lightspeed calls in tests).",
    );
  }
  const encryptionKey =
    env.INTEGRATION_ENCRYPTION_KEY ?? (production ? undefined : LOCAL_INTEGRATION_ENCRYPTION_KEY);
  if (!encryptionKey) {
    throw new Error("INTEGRATION_ENCRYPTION_KEY is required when NODE_ENV=production");
  }
  if (production && encryptionKey.length < 32) {
    throw new Error("INTEGRATION_ENCRYPTION_KEY must be at least 32 characters in production");
  }
  const webhookSecret =
    env.LIGHTSPEED_WEBHOOK_SECRET ?? (production ? undefined : LOCAL_LIGHTSPEED_WEBHOOK_SECRET);
  if (!webhookSecret) {
    throw new Error("LIGHTSPEED_WEBHOOK_SECRET is required when NODE_ENV=production");
  }
  const monerisModeRaw = (env.MONERIS_MODE ?? "sandbox").trim().toLowerCase();
  if (monerisModeRaw !== "sandbox") {
    throw new Error(
      "MONERIS_MODE must be sandbox (contract fake; no live Moneris calls in tests).",
    );
  }
  const monerisWebhookSecret =
    env.MONERIS_WEBHOOK_SECRET ?? (production ? undefined : LOCAL_MONERIS_WEBHOOK_SECRET);
  if (!monerisWebhookSecret) {
    throw new Error("MONERIS_WEBHOOK_SECRET is required when NODE_ENV=production");
  }
  const monerisOfflineLimitCents = parsePositiveInt(
    env.MONERIS_OFFLINE_LIMIT_CENTS,
    DEFAULT_MONERIS_OFFLINE_LIMIT_CENTS,
    "MONERIS_OFFLINE_LIMIT_CENTS",
  );
  const optional = (value: string | undefined): string | null => {
    const trimmed = value?.trim();
    return trimmed && trimmed.length > 0 ? trimmed : null;
  };
  return {
    lightspeedMode: "sandbox",
    encryptionKey,
    lightspeedWebhookSecret: webhookSecret,
    lightspeedClientId: optional(env.LIGHTSPEED_CLIENT_ID),
    lightspeedClientSecret: optional(env.LIGHTSPEED_CLIENT_SECRET),
    lightspeedApiUrl: optional(env.LIGHTSPEED_API_URL),
    monerisMode: "sandbox",
    monerisWebhookSecret,
    monerisOfflineLimitCents,
    monerisStoreId: optional(env.MONERIS_STORE_ID),
    monerisApiToken: optional(env.MONERIS_API_TOKEN),
  };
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
    auth: resolveAuthConfig(env),
    observability: resolveObservabilityConfig(env),
    integrations: resolveIntegrationsConfig(env),
  };
}
