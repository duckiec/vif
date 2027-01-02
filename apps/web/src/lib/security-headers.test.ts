import { describe, expect, it } from "vitest";
import { resolveWebSecurityHeaders } from "./security-headers";

describe("web security headers", () => {
  it("emits a strict production CSP with API/Sentry connect origins and HSTS", () => {
    const headers = resolveWebSecurityHeaders({
      NODE_ENV: "production",
      NEXT_PUBLIC_API_URL: "https://api.vif.test",
      NEXT_PUBLIC_SENTRY_DSN: "https://abc123@o1.ingest.sentry.io/42",
    });
    const csp = headers["content-security-policy"] ?? "";
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("script-src 'self' 'unsafe-inline'");
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).toContain("https://api.vif.test");
    expect(csp).toContain("wss://api.vif.test");
    expect(csp).toContain("https://o1.ingest.sentry.io");
    expect(csp).not.toContain("localhost");
    expect(csp).toContain("upgrade-insecure-requests");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["permissions-policy"]).toContain("geolocation=()");
    expect(headers["strict-transport-security"]).toContain("max-age=63072000");
  });

  it("uses VIF_PUBLIC_API_URL as the public CSP API origin alias", () => {
    const headers = resolveWebSecurityHeaders({
      NODE_ENV: "production",
      VIF_PUBLIC_API_URL: "https://api.example.test",
    });
    const csp = headers["content-security-policy"] ?? "";
    expect(csp).toContain("https://api.example.test");
    expect(csp).toContain("wss://api.example.test");
  });

  it("supports explicit insecure-HTTP local/LAN mode without forcing HTTPS upgrades", () => {
    const headers = resolveWebSecurityHeaders({
      NODE_ENV: "production",
      VIF_ALLOW_INSECURE_HTTP: "true",
      VIF_PUBLIC_API_URL: "http://localhost:8080",
    });
    const csp = headers["content-security-policy"] ?? "";
    expect(csp).toContain("http://localhost:8080");
    expect(csp).not.toContain("upgrade-insecure-requests");
    expect(headers["strict-transport-security"]).toBeUndefined();
    expect(headers["x-content-type-options"]).toBe("nosniff");
  });

  it("allows HMR eval and local websockets only outside production", () => {
    const headers = resolveWebSecurityHeaders({
      NODE_ENV: "development",
      NEXT_PUBLIC_API_URL: "http://127.0.0.1:3001",
    });
    const csp = headers["content-security-policy"] ?? "";
    expect(csp).toContain("script-src 'self' 'unsafe-inline' 'unsafe-eval'");
    expect(csp).toContain("http://127.0.0.1:3001");
    expect(csp).toContain("ws://127.0.0.1:3001");
    expect(csp).toContain("ws://localhost:*");
    expect(csp).not.toContain("upgrade-insecure-requests");
    expect(headers["strict-transport-security"]).toBeUndefined();
  });
});
