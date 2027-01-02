import { SECURITY_RATE_LIMITS } from "@vif/domain/security";
import { describe, expect, it } from "vitest";
import {
  resolveApiConfig,
  resolveAuthConfig,
  resolveComplianceConfig,
  resolveIntegrationsConfig,
  resolveNotificationsConfig,
  resolveRuntimeConfig,
  resolveSecurityConfig,
  resolveStorageConfig,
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
    expect(
      resolveRuntimeConfig({
        VIF_ENV: "production",
        NODE_ENV: "production",
        VIF_PUBLIC_WEB_URL: "http://localhost:8080",
        VIF_PUBLIC_API_URL: "http://localhost:8080",
        VIF_PUBLIC_KDS_URL: "http://localhost:8082",
        VIF_ALLOW_INSECURE_HTTP: "true",
      }),
    ).toMatchObject({
      publicWebUrl: "http://localhost:8080",
      publicApiUrl: "http://localhost:8080",
      publicKdsUrl: "http://localhost:8082",
      corsOrigins: ["http://localhost:8080", "http://localhost:8082"],
    });
    expect(() =>
      resolveRuntimeConfig({
        VIF_ENV: "production",
        NODE_ENV: "production",
        VIF_PUBLIC_WEB_URL: "https://app.example.test",
        VIF_PUBLIC_API_URL: "https://api.example.test",
        VIF_ALLOW_INSECURE_HTTP: "sometimes",
      }),
    ).toThrow("boolean");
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

  it("selects provider drivers with backwards-compatible local defaults", () => {
    expect(resolveIntegrationsConfig({})).toMatchObject({
      posDriver: "sandbox",
      paymentDriver: "sandbox",
      lightspeedMode: "sandbox",
      monerisMode: "sandbox",
    });
    expect(resolveNotificationsConfig({})).toMatchObject({
      mailDriver: "log",
      smsDriver: "log",
      twilioMode: "sandbox",
      postmarkMode: "sandbox",
      smtpHost: null,
      smtpPort: 587,
      smtpUser: null,
      smtpPass: null,
      smtpSecure: false,
      mailFrom: "reservations@maison-orme.example",
    });
    expect(resolveStorageConfig({})).toEqual({
      driver: "local",
      localDir: ".vif-storage",
      s3: null,
    });
    expect(resolveApiConfig({})).toMatchObject({
      integrations: { posDriver: "sandbox", paymentDriver: "sandbox" },
      notifications: { mailDriver: "log", smsDriver: "log" },
      storage: { driver: "local", localDir: ".vif-storage", s3: null },
    });

    expect(
      resolveIntegrationsConfig({
        POS_DRIVER: "LIGHTSPEED",
        PAYMENT_DRIVER: "moneris",
        LIGHTSPEED_MODE: "sandbox",
        MONERIS_MODE: "sandbox",
      }),
    ).toMatchObject({ posDriver: "lightspeed", paymentDriver: "moneris" });
    expect(resolveNotificationsConfig({ SMS_DRIVER: "twilio" }).smsDriver).toBe("twilio");
    expect(
      resolveNotificationsConfig({
        MAIL_DRIVER: "postmark",
        SMTP_FROM_EMAIL: "mailer@example.test",
      }),
    ).toMatchObject({ mailDriver: "postmark", mailFrom: "mailer@example.test" });
    expect(
      resolveStorageConfig({
        STORAGE_DRIVER: "local",
        STORAGE_LOCAL_DIR: "/var/lib/vif/storage",
      }),
    ).toEqual({ driver: "local", localDir: "/var/lib/vif/storage", s3: null });

    expect(resolveApiConfig({ API_PORT: "3099" }).port).toBe(3099);
  });

  it("validates SMTP configuration when MAIL_DRIVER=smtp and accepts local capture defaults", () => {
    const smtp = resolveNotificationsConfig({
      MAIL_DRIVER: "smtp",
      SMTP_HOST: "localhost",
      SMTP_PORT: "1025",
      SMTP_FROM_EMAIL: "temp.guest@example.test",
    });
    expect(smtp).toMatchObject({
      mailDriver: "smtp",
      smtpHost: "localhost",
      smtpPort: 1025,
      smtpSecure: false,
      smtpUser: null,
      smtpPass: null,
      mailFrom: "temp.guest@example.test",
    });
    expect(
      resolveNotificationsConfig({
        MAIL_DRIVER: "smtp",
        SMTP_HOST: "127.0.0.1",
        SMTP_FROM: "Maison Orme <reservations@maison-orme.example>",
        SMTP_USER: "mailer",
        SMTP_PASS: "smtp-secret",
        SMTP_SECURE: "true",
      }),
    ).toMatchObject({
      smtpSecure: true,
      smtpPort: 465,
      smtpUser: "mailer",
      smtpPass: "smtp-secret",
      mailFrom: "Maison Orme <reservations@maison-orme.example>",
    });

    expect(() => resolveNotificationsConfig({ MAIL_DRIVER: "smtp" })).toThrow(
      "SMTP_HOST is required when MAIL_DRIVER=smtp",
    );
    expect(() =>
      resolveNotificationsConfig({ MAIL_DRIVER: "smtp", SMTP_HOST: "localhost" }),
    ).toThrow("SMTP_FROM (or SMTP_FROM_EMAIL) is required when MAIL_DRIVER=smtp");
    expect(() =>
      resolveNotificationsConfig({
        MAIL_DRIVER: "smtp",
        SMTP_HOST: "localhost",
        SMTP_FROM: "reservations@example.test",
        SMTP_PORT: "not-a-port",
      }),
    ).toThrow("SMTP_PORT must be an integer between 1 and 65535");
    expect(() =>
      resolveNotificationsConfig({
        MAIL_DRIVER: "smtp",
        SMTP_HOST: "localhost",
        SMTP_FROM: "reservations@example.test",
        SMTP_PORT: "70000",
      }),
    ).toThrow("SMTP_PORT must be an integer between 1 and 65535");
    expect(() =>
      resolveNotificationsConfig({
        MAIL_DRIVER: "smtp",
        SMTP_HOST: "localhost",
        SMTP_FROM: "reservations@example.test",
        SMTP_SECURE: "sometimes",
      }),
    ).toThrow("SMTP_SECURE must be a boolean");
    expect(() =>
      resolveNotificationsConfig({
        MAIL_DRIVER: "smtp",
        SMTP_HOST: "localhost",
        SMTP_FROM: "reservations@example.test",
        SMTP_USER: "mailer",
      }),
    ).toThrow("SMTP_USER and SMTP_PASS must be provided together");
    expect(() =>
      resolveNotificationsConfig({
        ...strong,
        NODE_ENV: "production",
        MAIL_DRIVER: "smtp",
        SMTP_HOST: "smtp.example.test",
        SMTP_FROM: "reservations@example.test",
        SMTP_USER: "mailer",
        SMTP_PASS: "short",
      }),
    ).toThrow("SMTP_PASS");
  });

  it("validates unsupported driver values and required S3 configuration", () => {
    expect(() => resolveNotificationsConfig({ MAIL_DRIVER: "carrier-pigeon" })).toThrow(
      "MAIL_DRIVER must be one of: log, smtp, postmark",
    );
    expect(() => resolveNotificationsConfig({ SMS_DRIVER: "pigeon" })).toThrow(
      "SMS_DRIVER must be one of: log, twilio",
    );
    expect(() => resolveIntegrationsConfig({ POS_DRIVER: "square" })).toThrow(
      "POS_DRIVER must be one of: sandbox, lightspeed",
    );
    expect(() => resolveIntegrationsConfig({ PAYMENT_DRIVER: "stripe" })).toThrow(
      "PAYMENT_DRIVER must be one of: sandbox, moneris",
    );
    expect(() => resolveStorageConfig({ STORAGE_DRIVER: "dropbox" })).toThrow(
      "STORAGE_DRIVER must be one of: local, s3",
    );
    expect(() => resolveIntegrationsConfig({ LIGHTSPEED_MODE: "live" })).toThrow(
      "LIGHTSPEED_MODE must be sandbox",
    );
    expect(() => resolveIntegrationsConfig({ MONERIS_MODE: "live" })).toThrow(
      "MONERIS_MODE must be sandbox",
    );
    expect(() => resolveNotificationsConfig({ TWILIO_MODE: "live" })).toThrow(
      "TWILIO_MODE must be sandbox",
    );
    expect(() => resolveNotificationsConfig({ POSTMARK_MODE: "live" })).toThrow(
      "POSTMARK_MODE must be sandbox",
    );

    const s3 = resolveStorageConfig({
      STORAGE_DRIVER: "s3",
      S3_ENDPOINT: "http://localhost:9000",
      S3_BUCKET: "vif-local",
      S3_ACCESS_KEY: "vif-minio",
      S3_SECRET_KEY: "vif-minio-local",
    });
    expect(s3).toEqual({
      driver: "s3",
      localDir: ".vif-storage",
      s3: {
        endpoint: "http://localhost:9000",
        region: "us-east-1",
        bucket: "vif-local",
        accessKey: "vif-minio",
        secretKey: "vif-minio-local",
      },
    });
    expect(
      resolveStorageConfig({
        STORAGE_DRIVER: "s3",
        S3_ENDPOINT: "http://minio:9000",
        S3_REGION: "ca-central-1",
        S3_BUCKET: "vif",
        S3_ACCESS_KEY: "key",
        S3_SECRET_KEY: "secret",
      }).s3?.region,
    ).toBe("ca-central-1");

    const baseS3 = {
      STORAGE_DRIVER: "s3",
      S3_ENDPOINT: "http://localhost:9000",
      S3_BUCKET: "vif-local",
      S3_ACCESS_KEY: "vif-minio",
      S3_SECRET_KEY: "vif-minio-local",
    } as const;
    for (const [key, expected] of [
      ["S3_ENDPOINT", "S3_ENDPOINT is required when STORAGE_DRIVER=s3"],
      ["S3_BUCKET", "S3_BUCKET is required when STORAGE_DRIVER=s3"],
      ["S3_ACCESS_KEY", "S3_ACCESS_KEY is required when STORAGE_DRIVER=s3"],
      ["S3_SECRET_KEY", "S3_SECRET_KEY is required when STORAGE_DRIVER=s3"],
    ] as const) {
      const env: Record<string, string> = { ...baseS3 };
      delete env[key];
      expect(() => resolveStorageConfig(env), key).toThrow(expected);
    }
    expect(() => resolveStorageConfig({ ...baseS3, S3_ENDPOINT: "not-a-url" })).toThrow(
      "S3_ENDPOINT must be a valid http(s) URL",
    );
    expect(() => resolveStorageConfig({ ...baseS3, S3_ENDPOINT: "ftp://localhost:9000" })).toThrow(
      "S3_ENDPOINT must use http:// or https://",
    );
    expect(() =>
      resolveStorageConfig({ ...baseS3, S3_ENDPOINT: "http://user:pass@localhost:9000" }),
    ).toThrow("S3_ENDPOINT must not include credentials");
    expect(() =>
      resolveStorageConfig({
        ...strong,
        NODE_ENV: "production",
        ...baseS3,
        S3_SECRET_KEY: "short",
      }),
    ).toThrow("S3_SECRET_KEY");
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
