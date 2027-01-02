import { SECURITY_RATE_LIMITS } from "@vif/domain/security";
import { describe, expect, it } from "vitest";
import {
  resolveAuthConfig,
  resolveComplianceConfig,
  resolveIntegrationsConfig,
  resolveNotificationsConfig,
  resolveRuntimeConfig,
  resolveSecurityConfig,
} from "./env.js";

const strong = {
  AUTH_JWT_SECRET: "K7pQ2mVx9LzR4tNw8HcF3yDs6JbG0aUeF1gHiJkLmNoPq",
  INTEGRATION_ENCRYPTION_KEY: "Q8wE4rT6yU0iO2pA5sD7fG9hJ1kL3zX5cV7bN9mQ2wE4",
  LIGHTSPEED_WEBHOOK_SECRET: "L2kM4nP6qR8sT0uV2wX4yZ6aB8cD0eF2gH4iJ6kL8mN0pQ2",
  MONERIS_WEBHOOK_SECRET: "M3nP5qR7sT9uV1wX3yZ5aB7cD9eF1gH3iJ5kL7mN9pQ1rS3",
  TWILIO_WEBHOOK_SECRET: "T4qR6sT8uV0wX2yZ4aB6cD8eF0gH2iJ4kL6mN8pQ0rS2tU4",
  POSTMARK_WEBHOOK_SECRET: "P5sT7uV9wX1yZ3aB5cD7eF9gH1iJ3kL5mN7pQ9rS1tU3vW5",
} as const;

describe("API security configuration", () => {
  it("resolves layered rate-limit defaults and positive overrides", () => {
    expect(resolveSecurityConfig({})).toEqual({
      production: false,
      rateLimitPerMinute: SECURITY_RATE_LIMITS.globalPerMinute,
      authRateLimitPerMinute: SECURITY_RATE_LIMITS.authPerMinute,
      publicExportRateLimitPerMinute: SECURITY_RATE_LIMITS.publicExportPerMinute,
    });
    expect(
      resolveSecurityConfig({
        NODE_ENV: "production",
        SECURITY_RATE_LIMIT_PER_MINUTE: "1500",
        SECURITY_AUTH_RATE_LIMIT_PER_MINUTE: "40",
        SECURITY_PUBLIC_EXPORT_RATE_LIMIT_PER_MINUTE: "15",
      }),
    ).toEqual({
      production: true,
      rateLimitPerMinute: 1500,
      authRateLimitPerMinute: 40,
      publicExportRateLimitPerMinute: 15,
    });
    for (const key of [
      "SECURITY_RATE_LIMIT_PER_MINUTE",
      "SECURITY_AUTH_RATE_LIMIT_PER_MINUTE",
      "SECURITY_PUBLIC_EXPORT_RATE_LIMIT_PER_MINUTE",
    ]) {
      expect(() => resolveSecurityConfig({ [key]: "0" }), key).toThrow("positive integer");
      expect(() => resolveSecurityConfig({ [key]: "nope" }), key).toThrow("positive integer");
    }
  });

  it("resolves the compliance retention scheduler interval", () => {
    expect(resolveComplianceConfig({})).toEqual({ retentionIntervalHours: 24 });
    expect(resolveComplianceConfig({ COMPLIANCE_RETENTION_INTERVAL_HOURS: "0" })).toEqual({
      retentionIntervalHours: 0,
    });
    expect(resolveComplianceConfig({ COMPLIANCE_RETENTION_INTERVAL_HOURS: "6" })).toEqual({
      retentionIntervalHours: 6,
    });
    expect(() => resolveComplianceConfig({ COMPLIANCE_RETENTION_INTERVAL_HOURS: "-1" })).toThrow(
      "non-negative integer",
    );
    expect(() => resolveComplianceConfig({ COMPLIANCE_RETENTION_INTERVAL_HOURS: "abc" })).toThrow(
      "non-negative integer",
    );
  });

  it("rejects missing, short, placeholder, and low-variety production auth secrets", () => {
    expect(() => resolveAuthConfig({ NODE_ENV: "production" })).toThrow(
      "AUTH_JWT_SECRET is required",
    );
    expect(() =>
      resolveAuthConfig({ NODE_ENV: "production", AUTH_JWT_SECRET: "too-short" }),
    ).toThrow("at least 32 characters");
    expect(() =>
      resolveAuthConfig({
        NODE_ENV: "production",
        AUTH_JWT_SECRET: "vif-local-only-jwt-secret-change-me-before-production",
      }),
    ).toThrow("development placeholder");
    expect(() =>
      resolveAuthConfig({ NODE_ENV: "production", AUTH_JWT_SECRET: "A".repeat(40) }),
    ).toThrow("variety");
    expect(resolveAuthConfig({ ...strong, NODE_ENV: "production" }).secureCookies).toBe(true);
    // Local development defaults remain usable.
    expect(resolveAuthConfig({ NODE_ENV: "development" }).secureCookies).toBe(false);
  });

  it("validates all integration and notification webhook secrets in production", () => {
    const integrations = resolveIntegrationsConfig({ ...strong, NODE_ENV: "production" });
    expect(integrations.lightspeedMode).toBe("sandbox");
    expect(integrations.monerisMode).toBe("sandbox");
    expect(() =>
      resolveIntegrationsConfig({
        ...strong,
        NODE_ENV: "production",
        LIGHTSPEED_WEBHOOK_SECRET: "vif-local-only-lightspeed-webhook-secret",
      }),
    ).toThrow("LIGHTSPEED_WEBHOOK_SECRET");
    expect(() =>
      resolveIntegrationsConfig({
        ...strong,
        NODE_ENV: "production",
        MONERIS_WEBHOOK_SECRET: "short",
      }),
    ).toThrow("MONERIS_WEBHOOK_SECRET");
    expect(() =>
      resolveIntegrationsConfig({
        ...strong,
        NODE_ENV: "production",
        INTEGRATION_ENCRYPTION_KEY: "vif-local-only-integration-encryption-key-change-me",
      }),
    ).toThrow("INTEGRATION_ENCRYPTION_KEY");

    const notifications = resolveNotificationsConfig({ ...strong, NODE_ENV: "production" });
    expect(notifications.twilioMode).toBe("sandbox");
    expect(notifications.postmarkMode).toBe("sandbox");
    expect(() =>
      resolveNotificationsConfig({
        ...strong,
        NODE_ENV: "production",
        TWILIO_WEBHOOK_SECRET: "short",
      }),
    ).toThrow("TWILIO_WEBHOOK_SECRET");
    expect(() =>
      resolveNotificationsConfig({
        ...strong,
        NODE_ENV: "production",
        POSTMARK_WEBHOOK_SECRET: "vif-local-only-postmark-webhook-secret",
      }),
    ).toThrow("POSTMARK_WEBHOOK_SECRET");
    expect(() =>
      resolveIntegrationsConfig({
        ...strong,
        NODE_ENV: "production",
        LIGHTSPEED_MODE: "live",
      }),
    ).toThrow("LIGHTSPEED_MODE must be sandbox");
  });

  it("resolves public URLs, derived CORS origins, and proxy trust for runtime contracts", () => {
    expect(resolveRuntimeConfig({})).toEqual({
      publicWebUrl: "http://localhost:3000",
      publicApiUrl: "http://127.0.0.1:3001",
      publicKdsUrl: "http://localhost:5174",
      corsOrigins: ["http://localhost:3000", "http://localhost:5174"],
      trustProxy: false,
    });
    expect(
      resolveRuntimeConfig({
        API_PORT: "3101",
        VIF_PUBLIC_WEB_URL: "https://app.example.test/",
        VIF_PUBLIC_API_URL: "https://api.example.test",
        VIF_PUBLIC_KDS_URL: "https://kds.example.test",
        VIF_TRUST_PROXY: "true",
      }),
    ).toEqual({
      publicWebUrl: "https://app.example.test",
      publicApiUrl: "https://api.example.test",
      publicKdsUrl: "https://kds.example.test",
      corsOrigins: ["https://app.example.test", "https://kds.example.test"],
      trustProxy: true,
    });
    expect(
      resolveRuntimeConfig({
        VIF_PUBLIC_WEB_URL: "https://app.example.test",
        VIF_PUBLIC_API_URL: "https://api.example.test",
        VIF_CORS_ORIGINS: "https://other.example.test",
      }).corsOrigins,
    ).toEqual(["https://other.example.test"]);
    expect(
      resolveRuntimeConfig({
        VIF_ENV: "production",
        NODE_ENV: "production",
        VIF_PUBLIC_WEB_URL: "https://app.example.test",
        VIF_PUBLIC_API_URL: "https://api.example.test",
      }),
    ).toMatchObject({
      publicWebUrl: "https://app.example.test",
      publicApiUrl: "https://api.example.test",
      publicKdsUrl: "https://app.example.test",
    });
    expect(() =>
      resolveRuntimeConfig({
        VIF_ENV: "production",
        NODE_ENV: "production",
        VIF_PUBLIC_WEB_URL: "http://app.example.test",
        VIF_PUBLIC_API_URL: "https://api.example.test",
      }),
    ).toThrow("VIF_PUBLIC_WEB_URL must use https:// in production");
    expect(() => resolveRuntimeConfig({ VIF_ENV: "production", NODE_ENV: "production" })).toThrow(
      "VIF_PUBLIC_WEB_URL is required in production",
    );
    expect(() =>
      resolveRuntimeConfig({ VIF_PUBLIC_WEB_URL: "https://app.example.test/path" }),
    ).toThrow("origin without a path");
    expect(() => resolveRuntimeConfig({ VIF_PUBLIC_API_URL: "ftp://api.example.test" })).toThrow(
      "http:// or https://",
    );
    expect(() => resolveRuntimeConfig({ VIF_PUBLIC_API_URL: "not a url" })).toThrow(
      "valid http(s) URL",
    );
    expect(() => resolveRuntimeConfig({ VIF_TRUST_PROXY: "sometimes" })).toThrow("boolean");
    expect(() => resolveRuntimeConfig({ VIF_CORS_ORIGINS: "*" })).toThrow("invalid origin");
  });

  it("validates configurable cookie name, domain, and secure flag", () => {
    expect(
      resolveAuthConfig({
        NODE_ENV: "development",
        VIF_COOKIE_NAME: "vif_custom",
        VIF_COOKIE_DOMAIN: ".Example.Test",
        VIF_COOKIE_SECURE: "true",
      }),
    ).toMatchObject({
      cookieName: "vif_custom",
      cookieDomain: ".example.test",
      secureCookies: true,
    });
    expect(resolveAuthConfig({})).toMatchObject({
      cookieName: "vif_session",
      cookieDomain: null,
      secureCookies: false,
    });
    expect(() => resolveAuthConfig({ VIF_COOKIE_NAME: "bad name" })).toThrow("VIF_COOKIE_NAME");
    expect(() => resolveAuthConfig({ VIF_COOKIE_DOMAIN: "https://example.test" })).toThrow(
      "VIF_COOKIE_DOMAIN",
    );
    expect(() => resolveAuthConfig({ VIF_COOKIE_SECURE: "sometimes" })).toThrow("boolean");
  });
});
