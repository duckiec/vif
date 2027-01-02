import { describe, expect, it } from "vitest";
import { resolveApiConfig } from "../env.js";
import { MetaService } from "./meta.service.js";

describe("MetaService capability reporting", () => {
  it("reports local default adapters without requiring any vendor account", () => {
    const meta = new MetaService(resolveApiConfig({})).getMeta();
    expect(meta.capabilities.adapters).toEqual({
      pos: "sandbox",
      payments: "sandbox",
      sms: "log",
      email: "log",
      storage: "local",
    });
  });

  it("reports selected drivers and never exposes secrets", () => {
    const meta = new MetaService(
      resolveApiConfig({
        POS_DRIVER: "lightspeed",
        PAYMENT_DRIVER: "moneris",
        SMS_DRIVER: "twilio",
        MAIL_DRIVER: "smtp",
        SMTP_HOST: "smtp.example.test",
        SMTP_PORT: "587",
        SMTP_FROM: "reservations@example.test",
        SMTP_USER: "mailer",
        SMTP_PASS: "super-secret-smtp-password",
        STORAGE_DRIVER: "s3",
        S3_ENDPOINT: "http://localhost:9000",
        S3_BUCKET: "vif-local",
        S3_ACCESS_KEY: "access-key",
        S3_SECRET_KEY: "super-secret-s3-key",
      }),
    ).getMeta();
    expect(meta.capabilities.adapters).toEqual({
      pos: "lightspeed",
      payments: "moneris",
      sms: "twilio",
      email: "smtp",
      storage: "s3",
    });
    const serialized = JSON.stringify(meta);
    expect(serialized).not.toContain("super-secret-smtp-password");
    expect(serialized).not.toContain("super-secret-s3-key");
    expect(serialized).not.toContain("access-key");
  });
});
