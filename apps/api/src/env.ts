import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { type DatabaseConfig, resolveDatabaseConfig } from "@vif/db";
import {
  parseCorsOrigins,
  SECURITY_RATE_LIMITS,
  validateProductionSecret,
} from "@vif/domain/security";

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
  cookieName: string;
  cookieDomain: string | null;
}

export interface RuntimeConfig {
  publicWebUrl: string;
  publicApiUrl: string;
  publicKdsUrl: string;
  corsOrigins: string[];
  trustProxy: boolean;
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

export const mailDrivers = ["log", "smtp", "postmark"] as const;
export type MailDriver = (typeof mailDrivers)[number];
export const smsDrivers = ["log", "twilio"] as const;
export type SmsDriver = (typeof smsDrivers)[number];
export const paymentDrivers = ["sandbox", "moneris"] as const;
export type PaymentDriver = (typeof paymentDrivers)[number];
export const posDrivers = ["sandbox", "lightspeed"] as const;
export type PosDriver = (typeof posDrivers)[number];
export const storageDrivers = ["local", "s3"] as const;
export type StorageDriver = (typeof storageDrivers)[number];

export interface IntegrationsConfig {
  posDriver: PosDriver;
  paymentDriver: PaymentDriver;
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
  mailDriver: MailDriver;
  smsDriver: SmsDriver;
  mailFrom: string;
  smtpHost: string | null;
  smtpPort: number;
  smtpUser: string | null;
  smtpPass: string | null;
  smtpSecure: boolean;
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

export interface S3StorageConfig {
  endpoint: string;
  region: string;
  bucket: string;
  accessKey: string;
  secretKey: string;
}

export interface StorageConfig {
  driver: StorageDriver;
  localDir: string;
  s3: S3StorageConfig | null;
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
  runtime: RuntimeConfig;
  auth: AuthConfig;
  security: SecurityConfig;
  compliance: ComplianceConfig;
  observability: ObservabilityConfig;
  integrations: IntegrationsConfig;
  notifications: NotificationsConfig;
  storage: StorageConfig;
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
const DEFAULT_STORAGE_LOCAL_DIR = ".vif-storage";
const DEFAULT_PUBLIC_WEB_URL = "http://localhost:3000";
const DEFAULT_PUBLIC_KDS_URL = "http://localhost:5174";
const DEFAULT_COOKIE_NAME = "vif_session";
const COOKIE_NAME_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const COOKIE_DOMAIN_PATTERN =
  /^\.?[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*$/;

export function parseBoolean(raw: string | undefined, fallback: boolean, name: string): boolean {
  if (raw === undefined || raw.trim() === "") {
    return fallback;
  }
  const value = raw.trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(value)) {
    return true;
  }
  if (["0", "false", "no", "off"].includes(value)) {
    return false;
  }
  throw new Error(`${name} must be a boolean (true/false, 1/0, yes/no, on/off)`);
}

export function parseDriver<T extends string>(
  raw: string | undefined,
  fallback: T,
  allowed: readonly T[],
  name: string,
): T {
  const value = raw?.trim().toLowerCase();
  if (!value) {
    return fallback;
  }
  if (!(allowed as ReadonlyArray<string>).includes(value)) {
    throw new Error(`${name} must be one of: ${allowed.join(", ")}`);
  }
  return value as T;
}

function parsePortNumber(raw: string | undefined, fallback: number, name: string): number {
  const value = raw?.trim();
  if (!value) {
    return fallback;
  }
  if (!/^\d+$/.test(value)) {
    throw new Error(`${name} must be an integer between 1 and 65535`);
  }
  const port = Number.parseInt(value, 10);
  if (!Number.isInteger(port) || port <= 0 || port > 65_535) {
    throw new Error(`${name} must be an integer between 1 and 65535`);
  }
  return port;
}

function optionalValue(raw: string | undefined): string | null {
  const trimmed = raw?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : null;
}

function validateMailFrom(value: string, name: string): void {
  if (/[\r\n]/.test(value)) {
    throw new Error(`${name} must not contain line breaks`);
  }
  const match = /<([^<>]+)>/.exec(value);
  const address = (match?.[1] ?? value).trim();
  if (!/^[^@\s<>(),;:\\"]+@[^@\s<>(),;:\\"]+$/.test(address)) {
    throw new Error(`${name} must be a valid email address`);
  }
}

/** Normalizes a public URL to a scheme://host[:port] origin (no path/query/credentials). */
export function normalizePublicUrl(
  raw: string | undefined,
  fallback: string,
  name: string,
  options: { requireHttps?: boolean } = {},
): string {
  const value = raw?.trim() ? raw.trim() : fallback;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} must be a valid http(s) URL`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`${name} must use http:// or https://`);
  }
  if (url.username || url.password) {
    throw new Error(`${name} must not include credentials`);
  }
  if (url.search || url.hash) {
    throw new Error(`${name} must not include a query string or hash`);
  }
  if (url.pathname !== "/") {
    throw new Error(`${name} must be an origin without a path`);
  }
  if (options.requireHttps && url.protocol !== "https:") {
    throw new Error(`${name} must use https:// in production`);
  }
  return url.origin;
}

function normalizeCookieDomain(raw: string | undefined): string | null {
  const value = raw?.trim();
  if (!value) {
    return null;
  }
  if (!COOKIE_DOMAIN_PATTERN.test(value)) {
    throw new Error("VIF_COOKIE_DOMAIN must be a valid cookie domain (for example .example.com)");
  }
  return value.toLowerCase();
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
  const cookieName = env.VIF_COOKIE_NAME?.trim() || DEFAULT_COOKIE_NAME;
  if (!COOKIE_NAME_PATTERN.test(cookieName)) {
    throw new Error(
      "VIF_COOKIE_NAME must contain only letters, digits, underscores, or hyphens (1-64 chars)",
    );
  }
  const cookieDomain = normalizeCookieDomain(env.VIF_COOKIE_DOMAIN);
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
    secureCookies: parseBoolean(env.VIF_COOKIE_SECURE, production, "VIF_COOKIE_SECURE"),
    cookieName,
    cookieDomain,
  };
}

export function resolveRuntimeConfig(env: NodeJS.ProcessEnv = process.env): RuntimeConfig {
  const apiPort = parsePort(env.API_PORT);
  const production =
    env.VIF_ENV === "production" || (env.VIF_ENV === undefined && env.NODE_ENV === "production");
  const allowInsecureHttp = parseBoolean(
    env.VIF_ALLOW_INSECURE_HTTP,
    false,
    "VIF_ALLOW_INSECURE_HTTP",
  );
  const requireHttps = production && !allowInsecureHttp;
  const publicWebRaw = env.VIF_PUBLIC_WEB_URL?.trim();
  const publicApiRaw = env.VIF_PUBLIC_API_URL?.trim();
  if (production && !publicWebRaw) {
    throw new Error("VIF_PUBLIC_WEB_URL is required in production");
  }
  if (production && !publicApiRaw) {
    throw new Error("VIF_PUBLIC_API_URL is required in production");
  }
  const publicWebUrl = normalizePublicUrl(
    publicWebRaw,
    DEFAULT_PUBLIC_WEB_URL,
    "VIF_PUBLIC_WEB_URL",
    { requireHttps },
  );
  const publicApiUrl = normalizePublicUrl(
    publicApiRaw,
    `http://127.0.0.1:${apiPort}`,
    "VIF_PUBLIC_API_URL",
    { requireHttps },
  );
  const publicKdsUrl = normalizePublicUrl(
    env.VIF_PUBLIC_KDS_URL,
    production ? publicWebUrl : DEFAULT_PUBLIC_KDS_URL,
    "VIF_PUBLIC_KDS_URL",
    { requireHttps },
  );
  const parsedCors = parseCorsOrigins(env.VIF_CORS_ORIGINS);
  if (parsedCors.invalid.length > 0) {
    throw new Error(
      `VIF_CORS_ORIGINS contains invalid origin(s): ${parsedCors.invalid.join(", ")}. ` +
        "Use comma-separated scheme://host[:port] origins (no wildcards, paths, or credentials).",
    );
  }
  let corsOrigins = parsedCors.origins;
  if (corsOrigins.length === 0) {
    corsOrigins = [...new Set([publicWebUrl, publicKdsUrl])];
  }
  if (requireHttps) {
    const insecure = corsOrigins.filter((origin) => !origin.startsWith("https://"));
    if (insecure.length > 0) {
      throw new Error(
        `VIF_CORS_ORIGINS must use https:// origins in production: ${insecure.join(", ")}`,
      );
    }
  }
  return {
    publicWebUrl,
    publicApiUrl,
    publicKdsUrl,
    corsOrigins,
    trustProxy: parseBoolean(env.VIF_TRUST_PROXY, false, "VIF_TRUST_PROXY"),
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
  const posDriver = parseDriver(env.POS_DRIVER, "sandbox", posDrivers, "POS_DRIVER");
  const paymentDriver = parseDriver(
    env.PAYMENT_DRIVER,
    "sandbox",
    paymentDrivers,
    "PAYMENT_DRIVER",
  );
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
  return {
    posDriver,
    paymentDriver,
    lightspeedMode: "sandbox",
    encryptionKey,
    lightspeedWebhookSecret: webhookSecret,
    lightspeedClientId: optionalValue(env.LIGHTSPEED_CLIENT_ID),
    lightspeedClientSecret: optionalValue(env.LIGHTSPEED_CLIENT_SECRET),
    lightspeedApiUrl: optionalValue(env.LIGHTSPEED_API_URL),
    monerisMode: "sandbox",
    monerisWebhookSecret,
    monerisOfflineLimitCents,
    monerisStoreId: optionalValue(env.MONERIS_STORE_ID),
    monerisApiToken: optionalValue(env.MONERIS_API_TOKEN),
  };
}

export function resolveNotificationsConfig(
  env: NodeJS.ProcessEnv = process.env,
): NotificationsConfig {
  const production = env.NODE_ENV === "production";
  const mailDriver = parseDriver(env.MAIL_DRIVER, "log", mailDrivers, "MAIL_DRIVER");
  const smsDriver = parseDriver(env.SMS_DRIVER, "log", smsDrivers, "SMS_DRIVER");
  const smtpSecure = parseBoolean(env.SMTP_SECURE, false, "SMTP_SECURE");
  const smtpPort = parsePortNumber(env.SMTP_PORT, smtpSecure ? 465 : 587, "SMTP_PORT");
  const smtpHost = optionalValue(env.SMTP_HOST);
  const smtpUser = optionalValue(env.SMTP_USER);
  const smtpPass = env.SMTP_PASS !== undefined && env.SMTP_PASS.length > 0 ? env.SMTP_PASS : null;
  if ((smtpUser === null) !== (smtpPass === null)) {
    throw new Error("SMTP_USER and SMTP_PASS must be provided together");
  }
  const postmarkFromEmail = optionalValue(env.POSTMARK_FROM_EMAIL) ?? LOCAL_POSTMARK_FROM_EMAIL;
  const configuredMailFrom = optionalValue(env.SMTP_FROM) ?? optionalValue(env.SMTP_FROM_EMAIL);
  if (mailDriver === "smtp") {
    if (!smtpHost) {
      throw new Error("SMTP_HOST is required when MAIL_DRIVER=smtp");
    }
    if (!configuredMailFrom) {
      throw new Error("SMTP_FROM (or SMTP_FROM_EMAIL) is required when MAIL_DRIVER=smtp");
    }
  }
  const mailFrom = configuredMailFrom ?? postmarkFromEmail;
  validateMailFrom(mailFrom, mailDriver === "smtp" ? "SMTP_FROM" : "SMTP_FROM_EMAIL");
  if (production && smtpPass !== null) {
    const problem = validateProductionSecret(smtpPass);
    if (problem) {
      throw new Error(`SMTP_PASS ${problem} in production`);
    }
  }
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
  return {
    mailDriver,
    smsDriver,
    mailFrom,
    smtpHost,
    smtpPort,
    smtpUser,
    smtpPass,
    smtpSecure,
    twilioMode: "sandbox",
    twilioAccountSid: optionalValue(env.TWILIO_ACCOUNT_SID),
    twilioAuthToken: optionalValue(env.TWILIO_AUTH_TOKEN),
    twilioFromNumber: optionalValue(env.TWILIO_FROM_NUMBER) ?? LOCAL_TWILIO_FROM_NUMBER,
    twilioWebhookSecret,
    postmarkMode: "sandbox",
    postmarkServerToken: optionalValue(env.POSTMARK_SERVER_TOKEN),
    postmarkFromEmail,
    postmarkFromName: optionalValue(env.POSTMARK_FROM_NAME) ?? LOCAL_POSTMARK_FROM_NAME,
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

export function resolveStorageConfig(env: NodeJS.ProcessEnv = process.env): StorageConfig {
  const production = env.NODE_ENV === "production";
  const driver = parseDriver(env.STORAGE_DRIVER, "local", storageDrivers, "STORAGE_DRIVER");
  const localDir = optionalValue(env.STORAGE_LOCAL_DIR) ?? DEFAULT_STORAGE_LOCAL_DIR;
  if (localDir.includes("\0")) {
    throw new Error("STORAGE_LOCAL_DIR is invalid");
  }
  if (driver === "local") {
    return { driver, localDir, s3: null };
  }
  const endpoint = optionalValue(env.S3_ENDPOINT);
  if (!endpoint) {
    throw new Error("S3_ENDPOINT is required when STORAGE_DRIVER=s3");
  }
  let parsedEndpoint: URL;
  try {
    parsedEndpoint = new URL(endpoint);
  } catch {
    throw new Error("S3_ENDPOINT must be a valid http(s) URL");
  }
  if (parsedEndpoint.protocol !== "http:" && parsedEndpoint.protocol !== "https:") {
    throw new Error("S3_ENDPOINT must use http:// or https://");
  }
  if (parsedEndpoint.username || parsedEndpoint.password) {
    throw new Error("S3_ENDPOINT must not include credentials");
  }
  const bucket = optionalValue(env.S3_BUCKET);
  if (!bucket) {
    throw new Error("S3_BUCKET is required when STORAGE_DRIVER=s3");
  }
  const accessKey = optionalValue(env.S3_ACCESS_KEY);
  if (!accessKey) {
    throw new Error("S3_ACCESS_KEY is required when STORAGE_DRIVER=s3");
  }
  const secretKey = optionalValue(env.S3_SECRET_KEY);
  if (!secretKey) {
    throw new Error("S3_SECRET_KEY is required when STORAGE_DRIVER=s3");
  }
  if (production) {
    const problem = validateProductionSecret(secretKey);
    if (problem) {
      throw new Error(`S3_SECRET_KEY ${problem} in production`);
    }
  }
  return {
    driver,
    localDir,
    s3: {
      endpoint,
      region: optionalValue(env.S3_REGION) ?? "us-east-1",
      bucket,
      accessKey,
      secretKey,
    },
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
    runtime: resolveRuntimeConfig(env),
    auth: resolveAuthConfig(env),
    security: resolveSecurityConfig(env),
    compliance: resolveComplianceConfig(env),
    observability: resolveObservabilityConfig(env),
    integrations: resolveIntegrationsConfig(env),
    notifications: resolveNotificationsConfig(env),
    storage: resolveStorageConfig(env),
  };
}
