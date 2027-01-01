import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { type DatabaseConfig, resolveDatabaseConfig } from "@vif/db";
import { SECURITY_RATE_LIMITS, validateProductionSecret } from "@vif/domain/security";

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
  alertIntervalSeconds: number;
  statusVenueId: string;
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

export interface NotificationsConfig {
  twilioMode: "sandbox";
  twilioAccountSid: string | null;
  twilioAuthToken: string | null;
  twilioFromNumber: string;
  twilioWebhookSecret: string;
  postmarkMode: "sandbox";
  postmarkServerToken: string | null;
  postmarkFromEmail: string;
  postmarkFromName: string;
  postmarkWebhookSecret: string;
  recipientHourlyLimit: number;
  venueMinuteLimit: number;
}

export interface SecurityConfig {
  production: boolean;
  rateLimitPerMinute: number;
  authRateLimitPerMinute: number;
  publicExportRateLimitPerMinute: number;
}

export interface ComplianceConfig {
  retentionIntervalHours: number;
}

export interface ApiConfig {
  host: string;
  port: number;
  database: DatabaseConfig;
  redisUrl: string;
  auth: AuthConfig;
  security: SecurityConfig;
  compliance: ComplianceConfig;
  observability: ObservabilityConfig;
  integrations: IntegrationsConfig;
  notifications: NotificationsConfig;
}

const LOCAL_INTEGRATION_ENCRYPTION_KEY = "vif-local-only-integration-encryption-key-change-me";
const LOCAL_LIGHTSPEED_WEBHOOK_SECRET = "vif-local-only-lightspeed-webhook-secret";
const LOCAL_MONERIS_WEBHOOK_SECRET = "vif-local-only-moneris-webhook-secret";
const LOCAL_TWILIO_WEBHOOK_SECRET = "vif-local-only-twilio-webhook-secret";
const LOCAL_POSTMARK_WEBHOOK_SECRET = "vif-local-only-postmark-webhook-secret";
const LOCAL_TWILIO_FROM_NUMBER = "+15145550100";
const LOCAL_POSTMARK_FROM_EMAIL = "reservations@maison-orme.example";
const LOCAL_POSTMARK_FROM_NAME = "Maison Orme";
const DEFAULT_MONERIS_OFFLINE_LIMIT_CENTS = 10_000;
const DEFAULT_NOTIFICATION_RECIPIENT_HOURLY_LIMIT = 8;
const DEFAULT_NOTIFICATION_VENUE_MINUTE_LIMIT = 120;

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

function parseNonNegativeInt(raw: string | undefined, fallback: number, name: string): number {
  if (raw === undefined || raw === "") {
    return fallback;
  }
  const value = Number.parseInt(raw, 10);
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${name} must be a non-negative integer`);
  }
  return value;
}

export function resolveAuthConfig(env: NodeJS.ProcessEnv = process.env): AuthConfig {
  const production = env.NODE_ENV === "production";
  const jwtSecret = env.AUTH_JWT_SECRET ?? (production ? undefined : LOCAL_JWT_SECRET);
  if (!jwtSecret) {
    throw new Error("AUTH_JWT_SECRET is required when NODE_ENV=production");
  }
  if (production) {
    const problem = validateProductionSecret(jwtSecret);
    if (problem) {
      throw new Error(`AUTH_JWT_SECRET ${problem} in production`);
    }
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
  const statusVenueId = env.OBSERVABILITY_STATUS_VENUE_ID?.trim();
  return {
    environment,
    release,
    serviceName,
    logLevel: parseLogLevel(env.LOG_LEVEL, defaultLevel),
    ...(otelEndpoint ? { otelEndpoint } : {}),
    ...(sentryDsn ? { sentryDsn } : {}),
    testRouteEnabled: env.OBSERVABILITY_TEST_ROUTE === "1" && environment !== "production",
    alertIntervalSeconds: parseNonNegativeInt(
      env.OBSERVABILITY_ALERT_INTERVAL_SECONDS,
      60,
      "OBSERVABILITY_ALERT_INTERVAL_SECONDS",
    ),
    statusVenueId: statusVenueId && statusVenueId.length > 0 ? statusVenueId : "ven_maison_orme",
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
  if (production) {
    const problem = validateProductionSecret(encryptionKey);
    if (problem) {
      throw new Error(`INTEGRATION_ENCRYPTION_KEY ${problem} in production`);
    }
  }
  const webhookSecret =
    env.LIGHTSPEED_WEBHOOK_SECRET ?? (production ? undefined : LOCAL_LIGHTSPEED_WEBHOOK_SECRET);
  if (!webhookSecret) {
    throw new Error("LIGHTSPEED_WEBHOOK_SECRET is required when NODE_ENV=production");
  }
  if (production) {
    const problem = validateProductionSecret(webhookSecret);
    if (problem) {
      throw new Error(`LIGHTSPEED_WEBHOOK_SECRET ${problem} in production`);
    }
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
  if (production) {
    const problem = validateProductionSecret(monerisWebhookSecret);
    if (problem) {
      throw new Error(`MONERIS_WEBHOOK_SECRET ${problem} in production`);
    }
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

export function resolveNotificationsConfig(
  env: NodeJS.ProcessEnv = process.env,
): NotificationsConfig {
  const production = env.NODE_ENV === "production";
  const twilioModeRaw = (env.TWILIO_MODE ?? "sandbox").trim().toLowerCase();
  if (twilioModeRaw !== "sandbox") {
    throw new Error("TWILIO_MODE must be sandbox (contract fake; no live Twilio calls in tests).");
  }
  const postmarkModeRaw = (env.POSTMARK_MODE ?? "sandbox").trim().toLowerCase();
  if (postmarkModeRaw !== "sandbox") {
    throw new Error(
      "POSTMARK_MODE must be sandbox (contract fake; no live Postmark calls in tests).",
    );
  }
  const twilioWebhookSecret =
    env.TWILIO_WEBHOOK_SECRET ?? (production ? undefined : LOCAL_TWILIO_WEBHOOK_SECRET);
  if (!twilioWebhookSecret) {
    throw new Error("TWILIO_WEBHOOK_SECRET is required when NODE_ENV=production");
  }
  if (production) {
    const problem = validateProductionSecret(twilioWebhookSecret);
    if (problem) {
      throw new Error(`TWILIO_WEBHOOK_SECRET ${problem} in production`);
    }
  }
  const postmarkWebhookSecret =
    env.POSTMARK_WEBHOOK_SECRET ?? (production ? undefined : LOCAL_POSTMARK_WEBHOOK_SECRET);
  if (!postmarkWebhookSecret) {
    throw new Error("POSTMARK_WEBHOOK_SECRET is required when NODE_ENV=production");
  }
  if (production) {
    const problem = validateProductionSecret(postmarkWebhookSecret);
    if (problem) {
      throw new Error(`POSTMARK_WEBHOOK_SECRET ${problem} in production`);
    }
  }
  const optional = (value: string | undefined): string | null => {
    const trimmed = value?.trim();
    return trimmed && trimmed.length > 0 ? trimmed : null;
  };
  return {
    twilioMode: "sandbox",
    twilioAccountSid: optional(env.TWILIO_ACCOUNT_SID),
    twilioAuthToken: optional(env.TWILIO_AUTH_TOKEN),
    twilioFromNumber: optional(env.TWILIO_FROM_NUMBER) ?? LOCAL_TWILIO_FROM_NUMBER,
    twilioWebhookSecret,
    postmarkMode: "sandbox",
    postmarkServerToken: optional(env.POSTMARK_SERVER_TOKEN),
    postmarkFromEmail: optional(env.POSTMARK_FROM_EMAIL) ?? LOCAL_POSTMARK_FROM_EMAIL,
    postmarkFromName: optional(env.POSTMARK_FROM_NAME) ?? LOCAL_POSTMARK_FROM_NAME,
    postmarkWebhookSecret,
    recipientHourlyLimit: parsePositiveInt(
      env.NOTIFICATION_RECIPIENT_HOURLY_LIMIT,
      DEFAULT_NOTIFICATION_RECIPIENT_HOURLY_LIMIT,
      "NOTIFICATION_RECIPIENT_HOURLY_LIMIT",
    ),
    venueMinuteLimit: parsePositiveInt(
      env.NOTIFICATION_VENUE_MINUTE_LIMIT,
      DEFAULT_NOTIFICATION_VENUE_MINUTE_LIMIT,
      "NOTIFICATION_VENUE_MINUTE_LIMIT",
    ),
  };
}

export function resolveSecurityConfig(env: NodeJS.ProcessEnv = process.env): SecurityConfig {
  return {
    production: env.NODE_ENV === "production",
    rateLimitPerMinute: parsePositiveInt(
      env.SECURITY_RATE_LIMIT_PER_MINUTE,
      SECURITY_RATE_LIMITS.globalPerMinute,
      "SECURITY_RATE_LIMIT_PER_MINUTE",
    ),
    authRateLimitPerMinute: parsePositiveInt(
      env.SECURITY_AUTH_RATE_LIMIT_PER_MINUTE,
      SECURITY_RATE_LIMITS.authPerMinute,
      "SECURITY_AUTH_RATE_LIMIT_PER_MINUTE",
    ),
    publicExportRateLimitPerMinute: parsePositiveInt(
      env.SECURITY_PUBLIC_EXPORT_RATE_LIMIT_PER_MINUTE,
      SECURITY_RATE_LIMITS.publicExportPerMinute,
      "SECURITY_PUBLIC_EXPORT_RATE_LIMIT_PER_MINUTE",
    ),
  };
}

export function resolveComplianceConfig(env: NodeJS.ProcessEnv = process.env): ComplianceConfig {
  return {
    retentionIntervalHours: parseNonNegativeInt(
      env.COMPLIANCE_RETENTION_INTERVAL_HOURS,
      24,
      "COMPLIANCE_RETENTION_INTERVAL_HOURS",
    ),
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
    security: resolveSecurityConfig(env),
    compliance: resolveComplianceConfig(env),
    observability: resolveObservabilityConfig(env),
    integrations: resolveIntegrationsConfig(env),
    notifications: resolveNotificationsConfig(env),
  };
}
