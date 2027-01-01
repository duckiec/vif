import { describe, expect, it } from "vitest";
import {
  exchangeNotificationSandboxCode,
  NotificationAuthError,
  NotificationUnavailableError,
  PostmarkSandboxClient,
  signPostmarkWebhook,
  signTwilioWebhook,
  TwilioSandboxClient,
  verifyPostmarkWebhookSignature,
  verifyTwilioWebhookSignature,
} from "./index.js";

describe("notification sandbox contract fakes", () => {
  it("issues deterministic Twilio/Postmark credentials and never calls live vendors", async () => {
    const twilio = exchangeNotificationSandboxCode({
      provider: "twilio",
      code: "sandbox-connect",
      venueId: "ven_test",
    });
    expect(twilio).toMatchObject({
      provider: "twilio",
      tokenType: "Bearer",
      fromAddress: "+15145550100",
    });
    expect(twilio.accessToken).toMatch(/^tw_sbx_at_/);
    expect(twilio.scopes).toEqual(["sms:write"]);
    const smsClient = new TwilioSandboxClient();
    const request = {
      venueId: "ven_test",
      to: "+15145550101",
      from: twilio.fromAddress,
      body: "Maison Orme : reservation confirmee. Code VIF-ABC123.",
      idempotencyKey: "ntf_1",
      template: "reservation_confirmation",
      purpose: "transactional" as const,
    };
    const first = await smsClient.sendSms(twilio.accessToken, request);
    expect(first).toMatchObject({ status: "delivered", to: "+15145550101", segments: 1 });
    expect(first.sid).toMatch(/^twilio_sbx_/);
    const replay = await smsClient.sendSms(twilio.accessToken, request);
    expect(replay).toEqual(first);

    const postmark = exchangeNotificationSandboxCode({
      provider: "postmark",
      code: "sandbox-connect",
      venueId: "ven_test",
    });
    expect(postmark).toMatchObject({
      provider: "postmark",
      fromAddress: "reservations@maison-orme.example",
    });
    expect(postmark.accessToken).toMatch(/^pm_sbx_at_/);
    const emailClient = new PostmarkSandboxClient();
    const emailRequest = {
      venueId: "ven_test",
      to: "guest@example.test",
      fromEmail: postmark.fromAddress,
      fromName: "Maison Orme",
      subject: "Votre reservation",
      textBody: "Bonjour",
      idempotencyKey: "ntf_2",
      purpose: "transactional" as const,
    };
    const sent = await emailClient.sendEmail(postmark.accessToken, emailRequest);
    expect(sent).toMatchObject({ status: "delivered", to: "guest@example.test" });
    expect(sent.messageId).toMatch(/^postmark_sbx_/);
    expect(await emailClient.sendEmail(postmark.accessToken, emailRequest)).toEqual(sent);
  });

  it("simulates revoked credentials/outage and signs webhook payloads", async () => {
    expect(() => exchangeNotificationSandboxCode({ provider: "twilio", code: "denied" })).toThrow(
      NotificationAuthError,
    );
    const revoked = exchangeNotificationSandboxCode({
      provider: "postmark",
      code: "revoked-code",
    });
    const client = new PostmarkSandboxClient();
    await expect(
      client.sendEmail(revoked.accessToken, {
        venueId: "ven_test",
        to: "guest@example.test",
        fromEmail: revoked.fromAddress,
        fromName: "Maison Orme",
        subject: "Test",
        textBody: "Test",
        idempotencyKey: "ntf_revoked",
        purpose: "transactional",
      }),
    ).rejects.toBeInstanceOf(NotificationAuthError);

    const outage = exchangeNotificationSandboxCode({
      provider: "twilio",
      code: "outage-code",
    });
    await expect(
      new TwilioSandboxClient().sendSms(outage.accessToken, {
        venueId: "ven_test",
        to: "+15145550101",
        from: outage.fromAddress,
        body: "Test",
        idempotencyKey: "ntf_outage",
        template: "reservation_reminder",
        purpose: "transactional",
      }),
    ).rejects.toBeInstanceOf(NotificationUnavailableError);

    const twilioBody = JSON.stringify({ MessageSid: "SM123", MessageStatus: "delivered" });
    const twilioSecret = "twilio-test-secret";
    const twilioSignature = signTwilioWebhook(twilioBody, twilioSecret);
    expect(verifyTwilioWebhookSignature(twilioBody, twilioSignature, twilioSecret)).toBe(true);
    expect(
      verifyTwilioWebhookSignature(twilioBody, `sha256=${twilioSignature}`, twilioSecret),
    ).toBe(true);
    expect(verifyTwilioWebhookSignature(twilioBody, "deadbeef", twilioSecret)).toBe(false);

    const postmarkBody = JSON.stringify({ id: "pm_evt_1", event: "delivery" });
    const postmarkSecret = "postmark-test-secret";
    const postmarkSignature = signPostmarkWebhook(postmarkBody, postmarkSecret);
    expect(verifyPostmarkWebhookSignature(postmarkBody, postmarkSignature, postmarkSecret)).toBe(
      true,
    );
    expect(verifyPostmarkWebhookSignature(postmarkBody, postmarkSignature, "wrong-secret")).toBe(
      false,
    );
  });
});
