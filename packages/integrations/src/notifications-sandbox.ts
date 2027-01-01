import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import {
  NotificationAuthError,
  type NotificationProviderCredentials,
  NotificationProviderError,
  NotificationUnavailableError,
  type PostmarkClient,
  type PostmarkSendEmailRequest,
  type PostmarkSendEmailResult,
  type TwilioClient,
  type TwilioSendSmsRequest,
  type TwilioSendSmsResult,
} from "./types.js";

function shortHash(value: string, length = 20): string {
  return createHash("sha256").update(value).digest("hex").slice(0, length);
}

function nowIso(): string {
  return new Date().toISOString();
}

function assertSandboxToken(provider: "twilio" | "postmark", accessToken: string): void {
  if (!accessToken || accessToken.trim().length === 0) {
    throw new NotificationAuthError(
      provider,
      "invalid_token",
      "A sandbox access token is required.",
    );
  }
  if (accessToken.includes("revoked") || accessToken.includes("denied")) {
    throw new NotificationAuthError(provider, "invalid_token", "Sandbox credentials were revoked.");
  }
  if (accessToken.includes("outage") || accessToken.includes("fail")) {
    throw new NotificationUnavailableError(
      provider,
      "Sandbox provider is temporarily unavailable.",
    );
  }
}

/**
 * Deterministic sandbox credentials for Twilio/Postmark. The API stores the
 * JSON object encrypted in `integration_oauth_token`; no live vendor request
 * is ever made.
 */
export function exchangeNotificationSandboxCode(input: {
  provider: "twilio" | "postmark";
  code: string;
  venueId?: string;
}): NotificationProviderCredentials {
  const provider = input.provider;
  const code = input.code.trim();
  if (!code) {
    throw new NotificationAuthError(provider, "invalid_request", "Authorization code is required.");
  }
  if (code.includes("denied")) {
    throw new NotificationAuthError(provider, "access_denied", "Sandbox authorization was denied.");
  }
  const scenario = code.includes("outage")
    ? "outage_"
    : code.includes("fail")
      ? "fail_"
      : code.includes("revoked")
        ? "revoked_"
        : "";
  const prefix = provider === "twilio" ? "tw" : "pm";
  const venue = input.venueId ?? "global";
  const accessToken = `${prefix}_sbx_at_${scenario}${shortHash(`${provider}|${code}|${venue}`, 24)}`;
  const refreshToken = `${prefix}_sbx_rt_${shortHash(`refresh|${provider}|${code}|${venue}`, 24)}`;
  return {
    provider,
    accessToken,
    refreshToken,
    tokenType: "Bearer",
    expiresInSeconds: 3600,
    scopes: provider === "twilio" ? ["sms:write"] : ["email:write"],
    fromAddress: provider === "twilio" ? "+15145550100" : "reservations@maison-orme.example",
  };
}

export class TwilioSandboxClient implements TwilioClient {
  private readonly results = new Map<string, TwilioSendSmsResult>();

  async sendSms(accessToken: string, request: TwilioSendSmsRequest): Promise<TwilioSendSmsResult> {
    assertSandboxToken("twilio", accessToken);
    const key = `${request.venueId}|${request.idempotencyKey}`;
    const existing = this.results.get(key);
    if (existing) {
      return existing;
    }
    const digest = shortHash(`${key}|${request.to}|${request.template}`, 20);
    const segments = Math.max(1, Math.ceil(request.body.length / 160));
    const result: TwilioSendSmsResult = {
      sid: `twilio_sbx_${digest}`,
      status: "delivered",
      to: request.to,
      segments,
    };
    this.results.set(key, result);
    return result;
  }
}

export class PostmarkSandboxClient implements PostmarkClient {
  private readonly results = new Map<string, PostmarkSendEmailResult>();

  async sendEmail(
    accessToken: string,
    request: PostmarkSendEmailRequest,
  ): Promise<PostmarkSendEmailResult> {
    assertSandboxToken("postmark", accessToken);
    const key = `${request.venueId}|${request.idempotencyKey}`;
    const existing = this.results.get(key);
    if (existing) {
      return existing;
    }
    const digest = shortHash(`${key}|${request.to}|${request.subject}|${request.tag ?? ""}`, 20);
    const result: PostmarkSendEmailResult = {
      messageId: `postmark_sbx_${digest}`,
      status: "delivered",
      to: request.to,
      submittedAt: nowIso(),
    };
    this.results.set(key, result);
    return result;
  }
}

export function signNotificationWebhook(rawBody: string, secret: string): string {
  return createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
}

/** Verifies `x-twilio-signature`/`x-postmark-signature` (optional `sha256=` prefix). */
export function verifyNotificationWebhookSignature(
  rawBody: string,
  signatureHeader: string | undefined,
  secret: string,
): boolean {
  if (!signatureHeader || !secret) {
    return false;
  }
  const provided = signatureHeader.trim().replace(/^sha256=/i, "");
  if (!/^[a-f0-9]{64}$/i.test(provided)) {
    return false;
  }
  const expected = signNotificationWebhook(rawBody, secret);
  const providedBuffer = Buffer.from(provided.toLowerCase(), "hex");
  const expectedBuffer = Buffer.from(expected, "hex");
  if (providedBuffer.length !== expectedBuffer.length) {
    return false;
  }
  return timingSafeEqual(providedBuffer, expectedBuffer);
}

export function signTwilioWebhook(rawBody: string, secret: string): string {
  return signNotificationWebhook(rawBody, secret);
}

export function verifyTwilioWebhookSignature(
  rawBody: string,
  signatureHeader: string | undefined,
  secret: string,
): boolean {
  return verifyNotificationWebhookSignature(rawBody, signatureHeader, secret);
}

export function signPostmarkWebhook(rawBody: string, secret: string): string {
  return signNotificationWebhook(rawBody, secret);
}

export function verifyPostmarkWebhookSignature(
  rawBody: string,
  signatureHeader: string | undefined,
  secret: string,
): boolean {
  return verifyNotificationWebhookSignature(rawBody, signatureHeader, secret);
}

export { NotificationProviderError };
