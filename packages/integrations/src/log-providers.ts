import { createHash } from "node:crypto";
import type {
  PostmarkClient,
  PostmarkSendEmailRequest,
  PostmarkSendEmailResult,
  TwilioClient,
  TwilioSendSmsRequest,
  TwilioSendSmsResult,
} from "./types.js";

/**
 * Safe metadata emitted by local log drivers. Recipients, subjects, and bodies
 * are intentionally omitted so logs never contain PII or message content.
 */
export interface LogDriverEvent {
  driver: "log";
  channel: "email" | "sms";
  venueId: string;
  idempotencyKey: string;
  template: string;
  purpose: "transactional" | "marketing";
}

export type LogDriverSink = (event: LogDriverEvent) => void;

function digest(parts: readonly string[]): string {
  return createHash("sha256").update(parts.join("|"), "utf8").digest("hex").slice(0, 20);
}

export class LogMailAdapter implements PostmarkClient {
  private readonly results = new Map<string, PostmarkSendEmailResult>();

  constructor(private readonly sink: LogDriverSink = () => undefined) {}

  async sendEmail(
    _accessToken: string,
    request: PostmarkSendEmailRequest,
  ): Promise<PostmarkSendEmailResult> {
    const key = `${request.venueId}|${request.idempotencyKey}`;
    const existing = this.results.get(key);
    if (existing) {
      return existing;
    }
    const result: PostmarkSendEmailResult = {
      messageId: `log_email_${digest([key, request.tag ?? "", request.purpose])}`,
      status: "delivered",
      to: request.to,
      submittedAt: new Date().toISOString(),
    };
    this.sink({
      driver: "log",
      channel: "email",
      venueId: request.venueId,
      idempotencyKey: request.idempotencyKey,
      template: request.tag ?? "email",
      purpose: request.purpose,
    });
    this.results.set(key, result);
    return result;
  }
}

export class LogSmsAdapter implements TwilioClient {
  private readonly results = new Map<string, TwilioSendSmsResult>();

  constructor(private readonly sink: LogDriverSink = () => undefined) {}

  async sendSms(_accessToken: string, request: TwilioSendSmsRequest): Promise<TwilioSendSmsResult> {
    const key = `${request.venueId}|${request.idempotencyKey}`;
    const existing = this.results.get(key);
    if (existing) {
      return existing;
    }
    const result: TwilioSendSmsResult = {
      sid: `log_sms_${digest([key, request.template, request.purpose])}`,
      status: "delivered",
      to: request.to,
      segments: Math.max(1, Math.ceil(request.body.length / 160)),
    };
    this.sink({
      driver: "log",
      channel: "sms",
      venueId: request.venueId,
      idempotencyKey: request.idempotencyKey,
      template: request.template,
      purpose: request.purpose,
    });
    this.results.set(key, result);
    return result;
  }
}
