import { describe, expect, it } from "vitest";
import { type LogDriverEvent, LogMailAdapter, LogSmsAdapter } from "./log-providers.js";

describe("local log notification drivers", () => {
  it("never logs recipient, subject, or body content and returns idempotent local refs", async () => {
    const events: LogDriverEvent[] = [];
    const mail = new LogMailAdapter((event) => events.push(event));
    const sms = new LogSmsAdapter((event) => events.push(event));
    const emailRequest = {
      venueId: "ven_test",
      to: "secret.guest@example.test",
      fromEmail: "reservations@maison-orme.example",
      fromName: "Maison Orme",
      subject: "Private subject",
      textBody: "Private body",
      idempotencyKey: "ntf_log_1",
      purpose: "transactional" as const,
    };
    const first = await mail.sendEmail("ignored-token", emailRequest);
    const replay = await mail.sendEmail("ignored-token", emailRequest);
    expect(first.messageId).toMatch(/^log_email_[a-f0-9]{20}$/);
    expect(replay).toEqual(first);

    const smsRequest = {
      venueId: "ven_test",
      to: "+15145550101",
      from: "+15145550100",
      body: "Private SMS body",
      idempotencyKey: "ntf_log_2",
      template: "reservation_confirmation",
      purpose: "marketing" as const,
    };
    const smsFirst = await sms.sendSms("ignored-token", smsRequest);
    expect(smsFirst.sid).toMatch(/^log_sms_[a-f0-9]{20}$/);
    expect(await sms.sendSms("ignored-token", smsRequest)).toEqual(smsFirst);

    expect(events).toHaveLength(2);
    const serialized = JSON.stringify(events);
    for (const secret of [
      "secret.guest",
      "Private subject",
      "Private body",
      "+15145550101",
      "Private SMS body",
    ]) {
      expect(serialized).not.toContain(secret);
    }
    expect(events.map((event) => event.channel)).toEqual(["email", "sms"]);
  });
});
