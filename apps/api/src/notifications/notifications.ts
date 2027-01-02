import { z } from "zod";

export const notificationProviderSchema = z.enum(["twilio", "postmark"]);
export type NotificationProvider = z.infer<typeof notificationProviderSchema>;

export const notificationConnectSchema = z
  .object({
    provider: notificationProviderSchema,
    authorizationCode: z.string().trim().min(1).max(512).optional(),
  })
  .strict();

export const notificationDisconnectSchema = z
  .object({
    provider: notificationProviderSchema,
  })
  .strict();

export const notificationRetrySchema = z
  .object({
    notificationId: z.string().trim().min(1).max(128).optional(),
  })
  .strict();

export const notificationProcessSchema = z.object({}).strict();

export const notificationMarketingSchema = z
  .object({
    guestId: z.string().trim().min(1).max(128),
    channels: z
      .array(z.enum(["email", "sms"]))
      .min(1)
      .max(2)
      .optional(),
  })
  .strict();

export type NotificationConnectInput = z.infer<typeof notificationConnectSchema>;
export type NotificationDisconnectInput = z.infer<typeof notificationDisconnectSchema>;
export type NotificationRetryInput = z.infer<typeof notificationRetrySchema>;
export type NotificationMarketingInput = z.infer<typeof notificationMarketingSchema>;

const optionalString = z.string().max(2048).optional();
const optionalCode = z.union([z.string().max(64), z.number()]).optional();

export const twilioWebhookSchema = z
  .object({
    MessageSid: optionalString,
    messageSid: optionalString,
    MessageStatus: optionalString,
    messageStatus: optionalString,
    SmsStatus: optionalString,
    smsStatus: optionalString,
    To: optionalString,
    to: optionalString,
    From: optionalString,
    from: optionalString,
    Body: z.string().max(2000).optional(),
    body: z.string().max(2000).optional(),
    ErrorCode: optionalCode,
    errorCode: optionalCode,
    ErrorMessage: optionalString,
    errorMessage: optionalString,
    venueId: optionalString,
  })
  .transform((value) => ({
    messageSid: value.MessageSid ?? value.messageSid ?? "",
    status:
      value.MessageStatus ?? value.messageStatus ?? value.SmsStatus ?? value.smsStatus ?? null,
    from: value.From ?? value.from ?? null,
    to: value.To ?? value.to ?? null,
    body: value.Body ?? value.body ?? null,
    errorCode:
      value.ErrorCode !== undefined
        ? String(value.ErrorCode)
        : value.errorCode !== undefined
          ? String(value.errorCode)
          : null,
    errorMessage: value.ErrorMessage ?? value.errorMessage ?? null,
    venueId: value.venueId ?? null,
  }))
  .refine((value) => value.messageSid.trim().length > 0, {
    message: "Twilio webhook requires MessageSid.",
    path: ["MessageSid"],
  })
  .refine((value) => value.status !== null || value.body !== null, {
    message: "Twilio webhook requires MessageStatus or Body.",
    path: ["MessageStatus"],
  });

export type TwilioWebhookInput = z.infer<typeof twilioWebhookSchema>;

export const postmarkWebhookSchema = z
  .object({
    id: optionalString,
    eventId: optionalString,
    MessageID: optionalString,
    messageId: optionalString,
    event: optionalString,
    RecordType: optionalString,
    Type: optionalString,
    type: optionalString,
    bounceType: optionalString,
    BounceType: optionalString,
    Recipient: optionalString,
    recipient: optionalString,
    Email: optionalString,
    Description: optionalString,
    description: optionalString,
    occurredAt: optionalString,
  })
  .transform((value) => {
    const recordType = value.RecordType ?? value.event ?? value.Type ?? value.type ?? "";
    const subtype = value.bounceType ?? value.BounceType ?? value.Type ?? value.type ?? "";
    const messageId = value.messageId ?? value.MessageID ?? "";
    const recipient = value.recipient ?? value.Recipient ?? value.Email ?? "";
    const event = value.event ?? recordType;
    return {
      eventId: value.id ?? value.eventId ?? "",
      messageId,
      event,
      bounceType: subtype || null,
      recipient,
      description: value.description ?? value.Description ?? null,
      occurredAt: value.occurredAt ?? null,
    };
  })
  .refine((value) => value.messageId.trim().length > 0, {
    message: "Postmark webhook requires MessageID.",
    path: ["MessageID"],
  })
  .refine((value) => value.event.trim().length > 0, {
    message: "Postmark webhook requires an event type.",
    path: ["RecordType"],
  })
  .refine((value) => value.recipient.trim().length > 0, {
    message: "Postmark webhook requires Recipient.",
    path: ["Recipient"],
  });

export type PostmarkWebhookInput = z.infer<typeof postmarkWebhookSchema>;

export interface NotificationDto {
  id: string;
  channel: string;
  template: string;
  purpose: string;
  status: string;
  locale: string;
  recipientMasked: string;
  attempts: number;
  maxAttempts: number;
  providerRef: string | null;
  lastError: string | null;
  nextAttemptAt: string | null;
  sentAt: string | null;
  deliveredAt: string | null;
  failedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationProviderStatusDto {
  provider: NotificationProvider;
  connected: boolean;
  state: "connected" | "disconnected" | "reauth_required";
  connection: {
    id: string;
    status: string;
    lastSyncAt: string | null;
    updatedAt: string | null;
    credentialsConfigured: boolean;
  } | null;
  token: {
    expiresAt: string | null;
    refreshedAt: string | null;
    revokedAt: string | null;
    hasRefreshToken: boolean;
  } | null;
  lastSyncAt: string | null;
  fromAddress: string;
}

export interface NotificationSuppressionDto {
  id: string;
  channel: string;
  recipientMasked: string;
  scope: string;
  reason: string;
  source: string;
  createdAt: string;
}

export interface NotificationDriversDto {
  sms: "log" | "twilio";
  email: "log" | "smtp" | "postmark";
}

export interface NotificationsStatusDto {
  venueId: string;
  mode: "sandbox";
  drivers: NotificationDriversDto;
  state: "connected" | "disconnected" | "warning" | "reauth_required";
  connected: boolean;
  reauthRequired: boolean;
  serverTime: string;
  providers: {
    twilio: NotificationProviderStatusDto;
    postmark: NotificationProviderStatusDto;
  };
  counts: {
    queued: number;
    processing: number;
    sent: number;
    retry: number;
    delivered: number;
    failed: number;
    dlq: number;
    bounced: number;
    complained: number;
    suppressed: number;
  };
  alerts: NotificationDto[];
  recent: NotificationDto[];
  suppressions: NotificationSuppressionDto[];
  rateLimits: {
    recipientPerHour: number;
    venuePerMinute: number;
  };
  retryPolicy: {
    maxAttempts: number;
    baseMs: number;
    maxMs: number;
  };
}

export interface NotificationWebhookResult {
  received: true;
  duplicate: boolean;
  matched: boolean;
  type: string;
  notificationId?: string;
  status?: string;
  suppressed?: string | null;
}

export interface NotificationProcessResult {
  processed: number;
  delivered: number;
  retried: number;
  deadLettered: number;
  alerts: number;
}

export interface NotificationRetryResult extends NotificationProcessResult {
  reset: number;
}

export interface NotificationSendResultDto {
  sent: Array<{
    id: string;
    channel: string;
    template: string;
    purpose: string;
    status: string;
    locale: string;
    recipient: string;
    providerRef: string | null;
    sentAt: string | null;
    consentBasis: string;
  }>;
  suppressed: Array<{
    channel: string;
    reason: string;
  }>;
}
