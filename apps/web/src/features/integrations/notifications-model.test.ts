import { describe, expect, it } from "vitest";
import {
  isLogDriver,
  notificationChannelKey,
  notificationDriverKey,
  notificationProviderKey,
  notificationStatusKey,
  notificationStatusTone,
  notificationsErrorKey,
  notificationsStateKey,
  notificationsStateTone,
  notificationTemplateKey,
  parseNotificationsStatus,
  suppressionReasonKey,
} from "./notifications-model";

const PROVIDER = {
  provider: "twilio",
  connected: true,
  state: "connected",
  connection: {
    id: "int_1",
    status: "connected",
    lastSyncAt: "2027-03-21T12:00:00.000Z",
    updatedAt: "2027-03-21T12:00:00.000Z",
    credentialsConfigured: true,
  },
  token: {
    expiresAt: "2027-03-21T13:00:00.000Z",
    refreshedAt: "2027-03-21T12:00:00.000Z",
    revokedAt: null,
    hasRefreshToken: true,
  },
  lastSyncAt: "2027-03-21T12:00:00.000Z",
  fromAddress: "+15145550100",
};

const STATUS = {
  venueId: "ven_1",
  mode: "sandbox",
  state: "warning",
  connected: true,
  reauthRequired: false,
  serverTime: "2027-03-21T12:00:00.000Z",
  providers: {
    twilio: PROVIDER,
    postmark: { ...PROVIDER, provider: "postmark", state: "reauth_required" },
  },
  counts: {
    queued: 1,
    processing: 0,
    sent: 0,
    retry: 2,
    delivered: 8,
    failed: 1,
    dlq: 1,
    bounced: 0,
    complained: 1,
    suppressed: 0,
  },
  alerts: [
    {
      id: "ntf_1",
      channel: "email",
      template: "reservation_reminder",
      purpose: "transactional",
      status: "dlq",
      locale: "fr-CA",
      recipientMasked: "g***@example.test",
      attempts: 6,
      maxAttempts: 6,
      providerRef: null,
      lastError: "provider_unavailable",
      nextAttemptAt: null,
      sentAt: null,
      deliveredAt: null,
      failedAt: "2027-03-21T12:00:00.000Z",
      createdAt: "2027-03-21T11:00:00.000Z",
      updatedAt: "2027-03-21T12:00:00.000Z",
    },
  ],
  recent: [],
  suppressions: [
    {
      id: "nsu_1",
      channel: "sms",
      recipientMasked: "•••0101",
      scope: "all",
      reason: "stop",
      source: "twilio_inbound",
      createdAt: "2027-03-21T12:00:00.000Z",
    },
  ],
  rateLimits: { recipientPerHour: 8, venuePerMinute: 120 },
  retryPolicy: { maxAttempts: 6, baseMs: 60_000, maxMs: 3_600_000 },
};

describe("notifications web model", () => {
  it("parses the status payload and rejects malformed data", () => {
    const parsed = parseNotificationsStatus(STATUS);
    expect(parsed?.venueId).toBe("ven_1");
    expect(parsed?.providers.postmark.state).toBe("reauth_required");
    expect(parsed?.counts.delivered).toBe(8);
    expect(parsed?.alerts).toHaveLength(1);
    expect(parsed?.suppressions[0]?.reason).toBe("stop");
    expect(parseNotificationsStatus({ venueId: "ven_1" })).toBeNull();
    expect(parseNotificationsStatus(null)).toBeNull();
    expect(
      parseNotificationsStatus({
        ...STATUS,
        providers: { ...STATUS.providers, twilio: { ...PROVIDER, state: "broken" } },
      }),
    ).toBeNull();
  });

  it("maps states, statuses, channels, templates, suppressions, and errors to catalog keys", () => {
    expect(notificationsStateKey("connected")).toBe("stateConnected");
    expect(notificationsStateKey("reauth_required")).toBe("stateReauth");
    expect(notificationsStateTone("connected")).toBe("moss");
    expect(notificationsStateTone("reauth_required")).toBe("red");
    expect(notificationStatusKey("delivered")).toBe("statusDelivered");
    expect(notificationStatusKey("dlq")).toBe("statusDlq");
    expect(notificationStatusKey("weird")).toBe("statusUnknown");
    expect(notificationStatusTone("delivered")).toBe("moss");
    expect(notificationStatusTone("dlq")).toBe("red");
    expect(notificationChannelKey("sms")).toBe("channelSms");
    expect(notificationChannelKey("email")).toBe("channelEmail");
    expect(notificationTemplateKey("reservation_confirmation")).toBe(
      "templateReservationConfirmation",
    );
    expect(notificationTemplateKey("marketing_offer")).toBe("templateMarketingOffer");
    expect(notificationProviderKey("twilio")).toBe("providerTwilio");
    expect(notificationProviderKey("postmark")).toBe("providerPostmark");
    expect(suppressionReasonKey("stop")).toBe("suppressionStop");
    expect(suppressionReasonKey("complaint")).toBe("suppressionComplaint");
    expect(suppressionReasonKey("hard_bounce")).toBe("suppressionHardBounce");
    expect(notificationsErrorKey("reauth_required")).toBe("errorReauth");
    expect(notificationsErrorKey("not_connected")).toBe("errorNotConnected");
    expect(notificationsErrorKey("provider_unavailable")).toBe("errorUnavailable");
    expect(notificationsErrorKey("other")).toBe("errorGeneric");
    expect(notificationDriverKey("log")).toBe("driverLog");
    expect(notificationDriverKey("smtp")).toBe("driverSmtp");
    expect(notificationDriverKey("postmark")).toBe("driverPostmark");
    expect(notificationDriverKey("twilio")).toBe("driverTwilio");
    expect(notificationDriverKey("other")).toBe("driverUnknown");
    expect(isLogDriver("log")).toBe(true);
    expect(isLogDriver("smtp")).toBe(false);
  });

  it("parses active delivery drivers and defaults older payloads to local log", () => {
    expect(parseNotificationsStatus(STATUS)?.drivers).toEqual({ sms: "log", email: "log" });
    expect(
      parseNotificationsStatus({
        ...STATUS,
        drivers: { sms: "twilio", email: "smtp" },
      })?.drivers,
    ).toEqual({ sms: "twilio", email: "smtp" });
  });
});
