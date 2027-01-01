import { describe, expect, it } from "vitest";
import {
  classifyPostmarkEvent,
  evaluateNotificationConsent,
  fitSmsBody,
  isOptOutKeyword,
  isStartKeyword,
  mapTwilioStatus,
  NOTIFICATION_MAX_ATTEMPTS,
  NOTIFICATION_RATE_LIMITS,
  NOTIFICATION_SMS_MAX_LENGTH,
  normalizeNotificationRecipient,
  notificationChannelForProvider,
  notificationFailureOutcome,
  notificationProviderForChannel,
  notificationPurposeForTemplate,
  notificationRateLimitDelayMs,
  smsSegmentCount,
} from "./notifications.js";

describe("notification rules (STEP-027)", () => {
  it("maps templates, providers, channels, and recipients", () => {
    expect(notificationPurposeForTemplate("reservation_confirmation")).toBe("transactional");
    expect(notificationPurposeForTemplate("marketing_offer")).toBe("marketing");
    expect(notificationProviderForChannel("sms")).toBe("twilio");
    expect(notificationProviderForChannel("email")).toBe("postmark");
    expect(notificationChannelForProvider("twilio")).toBe("sms");
    expect(notificationChannelForProvider("postmark")).toBe("email");
    expect(notificationChannelForProvider("quickbooks")).toBeNull();
    expect(normalizeNotificationRecipient("sms", "(514) 555-0101")).toBe("+15145550101");
    expect(normalizeNotificationRecipient("email", " Guest@Example.TEST ")).toBe(
      "guest@example.test",
    );
  });

  it("enforces transactional/marketing consent, STOP opt-out and complaint suppression", () => {
    const marketingRecord = {
      channel: "email",
      purpose: "marketing",
      granted: false,
      source: "staff",
      createdAt: "2027-03-20T12:00:00.000Z",
    };
    const marketingFalse = [marketingRecord];
    // Withdrawn marketing consent never blocks a legitimate transactional message.
    expect(
      evaluateNotificationConsent({
        purpose: "transactional",
        channel: "email",
        consents: marketingFalse,
      }),
    ).toEqual({ allowed: true, basis: "legitimate_purpose", reason: null });

    // Marketing requires an express current grant.
    expect(
      evaluateNotificationConsent({
        purpose: "marketing",
        channel: "email",
        consents: marketingFalse,
      }),
    ).toEqual({ allowed: false, basis: "denied", reason: "marketing_consent_required" });
    const granted = [{ ...marketingRecord, granted: true }];
    expect(
      evaluateNotificationConsent({
        purpose: "marketing",
        channel: "email",
        consents: granted,
      }),
    ).toEqual({ allowed: true, basis: "consent", reason: null });

    // Explicit transactional denial suppresses transactional sends.
    const transactionalDenied = [
      {
        channel: "sms",
        purpose: "transactional",
        granted: false,
        source: "staff",
        createdAt: "2027-03-20T12:00:00.000Z",
      },
    ];
    expect(
      evaluateNotificationConsent({
        purpose: "transactional",
        channel: "sms",
        consents: transactionalDenied,
      }),
    ).toEqual({ allowed: false, basis: "denied", reason: "consent_withdrawn" });

    // STOP suppresses all SMS; a Postmark complaint suppresses marketing email only.
    expect(
      evaluateNotificationConsent({
        purpose: "transactional",
        channel: "sms",
        consents: [],
        suppressions: [{ channel: "sms", scope: "all", reason: "stop" }],
      }),
    ).toEqual({ allowed: false, basis: "denied", reason: "opt_out" });
    expect(
      evaluateNotificationConsent({
        purpose: "marketing",
        channel: "email",
        consents: granted,
        suppressions: [{ channel: "email", scope: "marketing", reason: "complaint" }],
      }),
    ).toEqual({ allowed: false, basis: "denied", reason: "complaint" });
    expect(
      evaluateNotificationConsent({
        purpose: "transactional",
        channel: "email",
        consents: [],
        suppressions: [{ channel: "email", scope: "marketing", reason: "complaint" }],
      }),
    ).toEqual({ allowed: true, basis: "legitimate_purpose", reason: null });
    expect(
      evaluateNotificationConsent({
        purpose: "transactional",
        channel: "email",
        consents: [],
        suppressions: [{ channel: "email", scope: "all", reason: "hard_bounce" }],
      }),
    ).toEqual({ allowed: false, basis: "denied", reason: "hard_bounce" });
  });

  it("parses STOP/START keywords and maps provider delivery statuses", () => {
    expect(isOptOutKeyword("STOP")).toBe(true);
    expect(isOptOutKeyword(" stop ")).toBe(true);
    expect(isOptOutKeyword("ARRÊT")).toBe(true);
    expect(isOptOutKeyword("unsubscribe")).toBe(true);
    expect(isOptOutKeyword("Bonjour")).toBe(false);
    expect(isStartKeyword("START")).toBe(true);
    expect(isStartKeyword("stop")).toBe(false);

    expect(mapTwilioStatus("queued")).toBe("queued");
    expect(mapTwilioStatus("sent")).toBe("sent");
    expect(mapTwilioStatus("delivered")).toBe("delivered");
    expect(mapTwilioStatus("undelivered")).toBe("failed");
    expect(mapTwilioStatus("failed")).toBe("failed");

    expect(classifyPostmarkEvent({ event: "Delivery" })).toEqual({
      eventType: "delivery",
      status: "delivered",
      suppression: null,
    });
    expect(classifyPostmarkEvent({ event: "Bounce", bounceType: "HardBounce" })).toEqual({
      eventType: "hard_bounce",
      status: "bounced",
      suppression: { scope: "all", reason: "hard_bounce" },
    });
    expect(classifyPostmarkEvent({ event: "SoftBounce" })).toEqual({
      eventType: "soft_bounce",
      status: "bounced",
      suppression: null,
    });
    expect(classifyPostmarkEvent({ event: "SpamComplaint" })).toEqual({
      eventType: "complaint",
      status: "complained",
      suppression: { scope: "marketing", reason: "complaint" },
    });
  });

  it("keeps SMS within 160 characters and computes retry/rate-limit backoff", () => {
    expect(NOTIFICATION_SMS_MAX_LENGTH).toBe(160);
    const long = "Bonjour ".repeat(40);
    const fitted = fitSmsBody(long);
    expect(fitted.length).toBeLessThanOrEqual(160);
    expect(fitted.endsWith("…")).toBe(true);
    expect(smsSegmentCount(fitted)).toBe(1);

    expect(
      notificationFailureOutcome({
        attempts: 1,
        now: "2027-03-21T12:00:00.000Z",
      }),
    ).toEqual({
      status: "retry",
      deadLettered: false,
      delayMs: 60_000,
      nextAttemptAt: "2027-03-21T12:01:00.000Z",
    });
    expect(
      notificationFailureOutcome({
        attempts: 2,
        now: "2027-03-21T12:00:00.000Z",
      }).delayMs,
    ).toBe(120_000);
    expect(
      notificationFailureOutcome({
        attempts: NOTIFICATION_MAX_ATTEMPTS,
        now: "2027-03-21T12:00:00.000Z",
      }),
    ).toEqual({
      status: "dlq",
      deadLettered: true,
      delayMs: 0,
      nextAttemptAt: null,
    });
    expect(NOTIFICATION_RATE_LIMITS.recipientPerHour).toBeGreaterThan(0);
    expect(
      notificationRateLimitDelayMs({
        windowStart: "2027-03-21T12:00:00.000Z",
        windowMs: 60_000,
        now: new Date("2027-03-21T12:00:20.000Z"),
      }),
    ).toBe(40_000);
  });
});
