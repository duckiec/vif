/**
 * Pure security rules shared by the API, web, scripts, and tests:
 * fixed-window rate-limit math and policies, CORS origin normalization,
 * API/Next security headers and CSP, production secret validation, and the
 * privileged audit-action catalog.
 *
 * Browser-safe: no Node built-ins.
 */

export const SECURITY_RATE_LIMIT_WINDOW_MS = 60_000;

/**
 * Layered per-IP minute limits. The global bucket protects every API route;
 * auth, public-booking, and public-export buckets are stricter. Public booking
 * creation is deliberately the most restrictive unauthenticated mutation.
 */
export const SECURITY_RATE_LIMITS = {
  globalPerMinute: 1000,
  authPerMinute: 100,
  publicExportPerMinute: 60,
  publicVenueProfilePerMinute: 600,
  publicAvailabilityPerMinute: 600,
  publicBookingCreatePerMinute: 60,
  publicBookingManagePerMinute: 180,
  publicBookingCancelPerMinute: 60,
  publicMenuPerMinute: 600,
} as const;

export type SecurityRateLimitBucket = "auth" | "public_export";

export function areRateLimitsExemptPath(path: string): boolean {
  const pathname = path.split("?")[0] ?? path;
  return (
    pathname === "/health" ||
    pathname === "/healthz" ||
    pathname === "/readyz" ||
    pathname.startsWith("/health/")
  );
}

/** Returns the stricter buckets that apply in addition to the global bucket. */
export function securityRateLimitBucketsForPath(path: string): SecurityRateLimitBucket[] {
  const pathname = path.split("?")[0] ?? path;
  if (
    pathname === "/v1/auth/login" ||
    pathname.startsWith("/v1/auth/login/") ||
    pathname === "/v1/auth/mfa/verify" ||
    pathname.startsWith("/v1/auth/mfa/verify/") ||
    pathname === "/v1/auth/invites" ||
    pathname.startsWith("/v1/auth/invites/")
  ) {
    return ["auth"];
  }
  if (
    pathname.startsWith("/v1/public/guests/exports/") ||
    pathname.startsWith("/v1/reports/exports/")
  ) {
    return ["public_export"];
  }
  return [];
}

export interface RateLimitBucketState {
  count: number;
  resetAt: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
  resetAt: number;
  retryAfterSec: number;
  next: RateLimitBucketState;
}

/**
 * Increments a fixed-window bucket. A denied request does not extend the
 * window and reports at least one second of Retry-After.
 */
export function evaluateRateLimit(
  current: RateLimitBucketState | undefined,
  limit: number,
  windowMs: number,
  nowMs: number,
): RateLimitDecision {
  if (!current || current.resetAt <= nowMs) {
    const resetAt = nowMs + windowMs;
    const next = { count: 1, resetAt };
    return {
      allowed: true,
      remaining: Math.max(0, limit - 1),
      resetAt,
      retryAfterSec: 0,
      next,
    };
  }
  if (current.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      resetAt: current.resetAt,
      retryAfterSec: Math.max(1, Math.ceil((current.resetAt - nowMs) / 1000)),
      next: current,
    };
  }
  const next = { count: current.count + 1, resetAt: current.resetAt };
  return {
    allowed: true,
    remaining: Math.max(0, limit - next.count),
    resetAt: next.resetAt,
    retryAfterSec: 0,
    next,
  };
}

export interface ParsedCorsOrigins {
  origins: string[];
  invalid: string[];
}

/** Normalizes a single origin (`https://app.example.com`); rejects paths, wildcards, and credentials. */
export function normalizeCorsOrigin(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "*") {
    return null;
  }
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null;
    }
    if (url.username || url.password || url.search || url.hash || url.pathname !== "/") {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

export function parseCorsOrigins(raw: string | undefined): ParsedCorsOrigins {
  const origins: string[] = [];
  const invalid: string[] = [];
  for (const entry of (raw ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter((value) => value.length > 0)) {
    const normalized = normalizeCorsOrigin(entry);
    if (!normalized) {
      invalid.push(entry);
      continue;
    }
    if (!origins.includes(normalized)) {
      origins.push(normalized);
    }
  }
  return { origins, invalid };
}

const LOCAL_ORIGIN_PATTERN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

/** Explicit allow-list wins; localhost/127.0.0.1 is allowed only outside production. */
export function isCorsOriginAllowed(
  origin: string,
  configuredOrigins: ReadonlyArray<string>,
  options: { production?: boolean } = {},
): boolean {
  const normalized = normalizeCorsOrigin(origin);
  if (!normalized) {
    return false;
  }
  if (configuredOrigins.includes(normalized)) {
    return true;
  }
  return options.production !== true && LOCAL_ORIGIN_PATTERN.test(normalized);
}

export const API_CONTENT_SECURITY_POLICY =
  "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

export interface SecurityHeaderOptions {
  production?: boolean;
  contentSecurityPolicy?: string;
}

/** Response hardening headers for API JSON/problem/SSE responses. */
export function apiSecurityHeaders(options: SecurityHeaderOptions = {}): Record<string, string> {
  const headers: Record<string, string> = {
    "content-security-policy": options.contentSecurityPolicy ?? API_CONTENT_SECURITY_POLICY,
    "cross-origin-opener-policy": "same-origin",
    "permissions-policy": "camera=(), microphone=(), geolocation=()",
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "x-permitted-cross-domain-policies": "none",
  };
  if (options.production) {
    headers["strict-transport-security"] = "max-age=63072000; includeSubDomains";
  }
  return headers;
}

export interface WebSecurityOptions {
  production?: boolean;
  development?: boolean;
  /** Explicit self-host/local/LAN opt-in: keep production headers without forcing HTTPS upgrades. */
  allowInsecureHttp?: boolean;
  apiOrigins?: ReadonlyArray<string | null | undefined>;
  sentryDsn?: string | null | undefined;
}

function originFromUrl(raw: string | null | undefined): string | null {
  if (!raw) {
    return null;
  }
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

function websocketOrigin(origin: string): string {
  return origin.replace(/^http:/, "ws:").replace(/^https:/, "wss:");
}

/**
 * Next.js manager-web CSP. Next's App Router requires inline hydration scripts
 * and inline style attributes, so script/style include 'unsafe-inline';
 * development additionally allows eval and local dev websockets. Everything
 * else (objects, frames, base, forms) stays locked down.
 */
export function buildWebContentSecurityPolicy(options: WebSecurityOptions = {}): string {
  const connect = new Set<string>(["'self'"]);
  for (const candidate of options.apiOrigins ?? []) {
    const origin = originFromUrl(candidate);
    if (origin) {
      connect.add(origin);
      connect.add(websocketOrigin(origin));
    }
  }
  const sentryOrigin = originFromUrl(options.sentryDsn);
  if (sentryOrigin) {
    connect.add(sentryOrigin);
    connect.add(websocketOrigin(sentryOrigin));
  }
  if (options.development) {
    connect.add("http://localhost:*");
    connect.add("http://127.0.0.1:*");
    connect.add("ws://localhost:*");
    connect.add("ws://127.0.0.1:*");
  }
  const scriptSources = ["'self'", "'unsafe-inline'"];
  if (options.development) {
    scriptSources.push("'unsafe-eval'");
  }
  const directives = [
    "default-src 'self'",
    `script-src ${scriptSources.join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src ${[...connect].join(" ")}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
  ];
  if (options.production && !options.allowInsecureHttp) {
    directives.push("upgrade-insecure-requests");
  }
  return directives.join("; ");
}

export function webSecurityHeaders(options: WebSecurityOptions = {}): Record<string, string> {
  const headers: Record<string, string> = {
    "content-security-policy": buildWebContentSecurityPolicy(options),
    "cross-origin-opener-policy": "same-origin",
    "permissions-policy": "camera=(), microphone=(), geolocation=()",
    "referrer-policy": "strict-origin-when-cross-origin",
    "x-content-type-options": "nosniff",
    "x-dns-prefetch-control": "off",
    "x-frame-options": "DENY",
  };
  if (options.production && !options.allowInsecureHttp) {
    headers["strict-transport-security"] = "max-age=63072000; includeSubDomains";
  }
  return headers;
}

export const SECURITY_SECRET_MIN_LENGTH = 32;

const PLACEHOLDER_SECRET_PATTERN =
  /(change[-_ ]?me|local[-_ ]?only|placeholder|replace[-_ ]?me|example[-_ ]?secret|dev[-_ ]?secret)/i;

/**
 * Returns a human-readable problem for an unsafe production secret, or null
 * when it is acceptable. Empty/too-short/placeholder/low-variety values fail.
 */
export function validateProductionSecret(
  value: string | null | undefined,
  minLength: number = SECURITY_SECRET_MIN_LENGTH,
): string | null {
  if (!value || value.trim().length === 0) {
    return "is required";
  }
  if (value.length < minLength) {
    return `must be at least ${minLength} characters`;
  }
  if (PLACEHOLDER_SECRET_PATTERN.test(value)) {
    return "must not use a development placeholder";
  }
  if (new Set(value).size < 8) {
    return "has insufficient character variety";
  }
  return null;
}

export interface SecretScanRule {
  id: string;
  label: string;
  pattern: RegExp;
}

/** High-confidence credential formats scanned by `scripts/security-scan.mjs`. */
export const SECRET_SCAN_RULES: ReadonlyArray<SecretScanRule> = [
  {
    id: "private-key",
    label: "Private key block",
    pattern: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/,
  },
  { id: "aws-access-key", label: "AWS access key id", pattern: /\bAKIA[0-9A-Z]{16}\b/ },
  {
    id: "github-token",
    label: "GitHub token",
    pattern: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b/,
  },
  {
    id: "github-pat",
    label: "GitHub fine-grained token",
    pattern: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/,
  },
  { id: "slack-token", label: "Slack token", pattern: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/ },
  {
    id: "stripe-live-key",
    label: "Stripe live secret key",
    pattern: /\bsk_live_[A-Za-z0-9]{16,}\b/,
  },
  { id: "google-api-key", label: "Google API key", pattern: /\bAIza[0-9A-Za-z_-]{30,}\b/ },
];

/** Privileged/security-relevant audit actions that must stay in append-only `audit_event`. */
export const PRIVILEGED_AUDIT_ACTIONS = [
  "auth.login",
  "auth.logout",
  "auth.mfa_enabled",
  "auth.bootstrap",
  "auth.password_reset",
  "staff.invited",
  "staff.invite_accepted",
  "staff.role_changed",
  "venue.updated",
  "rbac.denied",
  "approval.granted",
  "approval.pin_rejected",
  "floor.created",
  "floor.published",
  "floor.deleted",
  "menu.published",
  "guest.merged",
  "guest.exported",
  "guest.anonymized",
  "check.closed",
  "check.reopened",
  "check.comp_applied",
  "check.discount_applied",
  "close.completed",
  "close.reopened",
  "payment.refunded",
  "training.reset",
  "integration.lightspeed.connected",
  "integration.lightspeed.disconnected",
  "integration.moneris.connected",
  "integration.moneris.disconnected",
  "integration.notifications.connected",
  "integration.notifications.disconnected",
  "integration.quickbooks.connected",
  "integration.quickbooks.disconnected",
  "sync.conflict.resolved",
] as const;

export type PrivilegedAuditAction = (typeof PRIVILEGED_AUDIT_ACTIONS)[number];

export function isPrivilegedAuditAction(action: string): action is PrivilegedAuditAction {
  return (PRIVILEGED_AUDIT_ACTIONS as ReadonlyArray<string>).includes(action);
}
