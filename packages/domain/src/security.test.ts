import { describe, expect, it } from "vitest";
import {
  API_CONTENT_SECURITY_POLICY,
  apiSecurityHeaders,
  areRateLimitsExemptPath,
  buildWebContentSecurityPolicy,
  evaluateRateLimit,
  isCorsOriginAllowed,
  isPrivilegedAuditAction,
  normalizeCorsOrigin,
  PRIVILEGED_AUDIT_ACTIONS,
  parseCorsOrigins,
  SECRET_SCAN_RULES,
  SECURITY_RATE_LIMIT_WINDOW_MS,
  SECURITY_RATE_LIMITS,
  SECURITY_SECRET_MIN_LENGTH,
  securityRateLimitBucketsForPath,
  validateProductionSecret,
  webSecurityHeaders,
} from "./security.js";

describe("security rate limiting and CORS rules", () => {
  it("uses layered default policies with public booking stricter than auth and global", () => {
    expect(SECURITY_RATE_LIMIT_WINDOW_MS).toBe(60_000);
    expect(SECURITY_RATE_LIMITS.globalPerMinute).toBe(1000);
    expect(SECURITY_RATE_LIMITS.authPerMinute).toBeLessThan(SECURITY_RATE_LIMITS.globalPerMinute);
    expect(SECURITY_RATE_LIMITS.publicBookingCreatePerMinute).toBe(60);
    expect(SECURITY_RATE_LIMITS.publicBookingCreatePerMinute).toBeLessThan(
      SECURITY_RATE_LIMITS.authPerMinute,
    );
    expect(SECURITY_RATE_LIMITS.publicExportPerMinute).toBeLessThan(
      SECURITY_RATE_LIMITS.globalPerMinute,
    );
    expect(areRateLimitsExemptPath("/health")).toBe(true);
    expect(areRateLimitsExemptPath("/health?verbose=1")).toBe(true);
    expect(areRateLimitsExemptPath("/healthz")).toBe(true);
    expect(areRateLimitsExemptPath("/readyz?full=1")).toBe(true);
    expect(areRateLimitsExemptPath("/readyz/extra")).toBe(false);
    expect(areRateLimitsExemptPath("/v1/venues/x")).toBe(false);
    expect(securityRateLimitBucketsForPath("/v1/auth/login")).toEqual(["auth"]);
    expect(securityRateLimitBucketsForPath("/v1/auth/mfa/verify")).toEqual(["auth"]);
    expect(securityRateLimitBucketsForPath("/v1/auth/invites/abc")).toEqual(["auth"]);
    expect(securityRateLimitBucketsForPath("/v1/auth/logout")).toEqual([]);
    expect(securityRateLimitBucketsForPath("/v1/public/guests/exports/tok")).toEqual([
      "public_export",
    ]);
    expect(securityRateLimitBucketsForPath("/v1/reports/exports/tok")).toEqual(["public_export"]);
    expect(securityRateLimitBucketsForPath("/v1/venues/v/health")).toEqual([]);
  });

  it("evaluates fixed-window buckets without extending windows and reports Retry-After", () => {
    const first = evaluateRateLimit(undefined, 2, 60_000, 1_000);
    expect(first).toMatchObject({ allowed: true, remaining: 1, resetAt: 61_000, retryAfterSec: 0 });
    const second = evaluateRateLimit(first.next, 2, 60_000, 2_000);
    expect(second).toMatchObject({ allowed: true, remaining: 0, retryAfterSec: 0 });
    const third = evaluateRateLimit(second.next, 2, 60_000, 3_000);
    expect(third).toMatchObject({
      allowed: false,
      remaining: 0,
      resetAt: 61_000,
      retryAfterSec: 58,
    });
    const fourth = evaluateRateLimit(third.next, 2, 60_000, 60_999);
    expect(fourth).toMatchObject({ allowed: false, retryAfterSec: 1 });
    const reset = evaluateRateLimit(fourth.next, 2, 60_000, 61_000);
    expect(reset).toMatchObject({
      allowed: true,
      remaining: 1,
      resetAt: 121_000,
      retryAfterSec: 0,
    });
  });

  it("normalizes CORS origins, rejects wildcards/paths, and never allows localhost in production", () => {
    expect(normalizeCorsOrigin("https://App.Example.com/")).toBe("https://app.example.com");
    expect(normalizeCorsOrigin("http://127.0.0.1:3001")).toBe("http://127.0.0.1:3001");
    expect(normalizeCorsOrigin("*")).toBeNull();
    expect(normalizeCorsOrigin("https://app.example.com/path")).toBeNull();
    expect(normalizeCorsOrigin("https://user@app.example.com")).toBeNull();
    expect(normalizeCorsOrigin("ftp://app.example.com")).toBeNull();
    expect(normalizeCorsOrigin("not a url")).toBeNull();

    const parsed = parseCorsOrigins(
      "https://app.vif.test/, https://app.vif.test, *, http://tablet.vif.test",
    );
    expect(parsed.origins).toEqual(["https://app.vif.test", "http://tablet.vif.test"]);
    expect(parsed.invalid).toEqual(["*"]);
    expect(isCorsOriginAllowed("https://app.vif.test", parsed.origins, { production: true })).toBe(
      true,
    );
    expect(isCorsOriginAllowed("https://evil.test", parsed.origins, { production: true })).toBe(
      false,
    );
    expect(isCorsOriginAllowed("http://localhost:8081", parsed.origins, { production: true })).toBe(
      false,
    );
    expect(
      isCorsOriginAllowed("http://localhost:8081", parsed.origins, { production: false }),
    ).toBe(true);
    expect(isCorsOriginAllowed("https://app.vif.test.evil", parsed.origins)).toBe(false);
  });
});

describe("security headers and CSP", () => {
  it("builds API hardening headers with HSTS only in production", () => {
    const api = apiSecurityHeaders();
    expect(api["content-security-policy"]).toBe(API_CONTENT_SECURITY_POLICY);
    expect(api["content-security-policy"]).toContain("default-src 'none'");
    expect(api["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(api["x-content-type-options"]).toBe("nosniff");
    expect(api["x-frame-options"]).toBe("DENY");
    expect(api["referrer-policy"]).toBe("no-referrer");
    expect(api["permissions-policy"]).toContain("camera=()");
    expect(api["cross-origin-opener-policy"]).toBe("same-origin");
    expect(api["strict-transport-security"]).toBeUndefined();
    expect(apiSecurityHeaders({ production: true })["strict-transport-security"]).toContain(
      "max-age=",
    );
  });

  it("builds the web CSP with explicit API/Sentry connect origins and dev-only eval", () => {
    const dev = buildWebContentSecurityPolicy({
      development: true,
      apiOrigins: ["http://127.0.0.1:3001/"],
      sentryDsn: "https://abc123@o1.ingest.sentry.io/42",
    });
    expect(dev).toContain("default-src 'self'");
    expect(dev).toContain("frame-ancestors 'none'");
    expect(dev).toContain("object-src 'none'");
    expect(dev).toContain("base-uri 'self'");
    expect(dev).toContain("form-action 'self'");
    expect(dev).toContain("script-src 'self' 'unsafe-inline' 'unsafe-eval'");
    expect(dev).toContain("http://127.0.0.1:3001");
    expect(dev).toContain("ws://127.0.0.1:3001");
    expect(dev).toContain("https://o1.ingest.sentry.io");
    expect(dev).toContain("ws://localhost:*");
    expect(dev).not.toContain("upgrade-insecure-requests");

    const prod = buildWebContentSecurityPolicy({
      production: true,
      apiOrigins: ["https://api.vif.test"],
      sentryDsn: "not-a-url",
    });
    expect(prod).toContain("script-src 'self' 'unsafe-inline'");
    expect(prod).not.toContain("unsafe-eval");
    expect(prod).toContain("https://api.vif.test");
    expect(prod).toContain("wss://api.vif.test");
    expect(prod).not.toContain("localhost");
    expect(prod).toContain("upgrade-insecure-requests");

    const web = webSecurityHeaders({ production: true });
    expect(web["content-security-policy"]).toContain("connect-src 'self'");
    expect(web["x-frame-options"]).toBe("DENY");
    expect(web["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(web["strict-transport-security"]).toContain("includeSubDomains");
    expect(webSecurityHeaders()["strict-transport-security"]).toBeUndefined();
  });
});

describe("security secrets, scan rules, and privileged audit catalog", () => {
  it("rejects missing, short, placeholder, and low-variety production secrets", () => {
    expect(SECURITY_SECRET_MIN_LENGTH).toBe(32);
    expect(validateProductionSecret(undefined)).toBe("is required");
    expect(validateProductionSecret("")).toBe("is required");
    expect(validateProductionSecret("short-secret")).toContain("at least 32 characters");
    expect(validateProductionSecret("vif-local-only-jwt-secret-change-me-before-production")).toBe(
      "must not use a development placeholder",
    );
    expect(validateProductionSecret("A".repeat(40))).toContain("insufficient character variety");
    expect(validateProductionSecret("K7pQ2mVx9LzR4tNw8HcF3yDs6JbG0aUe")).toBeNull();
  });

  it("detects common credential patterns without matching local placeholders", () => {
    const rules = SECRET_SCAN_RULES;
    const samples = [
      ["private-key", `-----BEGIN ${"RSA "}PRIVATE KEY-----`],
      ["aws-access-key", `AKIA${"ABCDEFGHIJKLMNOP"}`],
      ["github-token", `ghp_${"a".repeat(36)}`],
      ["github-pat", `github_pat_${"a".repeat(26)}`],
      ["slack-token", `xoxb-${"1234567890-abc"}`],
      ["stripe-live-key", `sk_live_${"a".repeat(24)}`],
      ["google-api-key", `AIza${"a".repeat(35)}`],
    ] as const;
    for (const [id, sample] of samples) {
      const rule = rules.find((candidate) => candidate.id === id);
      expect(rule, id).toBeTruthy();
      expect(rule?.pattern.test(sample), id).toBe(true);
    }
    expect(rules.every((rule) => !rule.pattern.test("vif-local-only-placeholder"))).toBe(true);
  });

  it("catalogues privileged audit actions and recognizes them", () => {
    expect(PRIVILEGED_AUDIT_ACTIONS.length).toBeGreaterThanOrEqual(20);
    for (const action of [
      "auth.login",
      "auth.bootstrap",
      "auth.password_reset",
      "rbac.denied",
      "staff.role_changed",
      "close.reopened",
      "payment.refunded",
      "training.reset",
      "integration.moneris.connected",
    ]) {
      expect(isPrivilegedAuditAction(action), action).toBe(true);
    }
    expect(isPrivilegedAuditAction("menu.category_created")).toBe(false);
  });
});
