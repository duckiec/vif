import { z } from "zod";

export const paymentIntentSchema = z
  .object({
    checkId: z.string().trim().min(1).max(128),
    method: z.enum(["terminal", "cash", "standalone"]).optional(),
    amountCents: z.number().int().positive().max(10_000_000).optional(),
    tipCents: z.number().int().min(0).max(1_000_000).optional(),
    terminalId: z.string().trim().min(1).max(64).optional(),
    standaloneReference: z.string().trim().min(3).max(80).optional(),
    cashTenderedCents: z.number().int().positive().max(10_000_000).optional(),
    idempotencyKey: z.string().trim().min(8).max(200).optional(),
  })
  .strict();

export const paymentRefundSchema = z
  .object({
    reason: z.string().trim().min(3).max(240),
    amountCents: z.number().int().positive().max(10_000_000).optional(),
  })
  .strict();

export const paymentReceiptSchema = z
  .object({
    channel: z.enum(["none", "email", "sms", "print"]),
    destination: z.string().trim().min(3).max(254).optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.channel === "email") {
      if (!value.destination || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.destination)) {
        context.addIssue({
          code: "custom",
          path: ["destination"],
          message: "A valid email destination is required for an email receipt.",
        });
      }
    }
    if (value.channel === "sms") {
      const digits = (value.destination ?? "").replace(/\D/g, "");
      if (!value.destination || digits.length < 10 || digits.length > 15) {
        context.addIssue({
          code: "custom",
          path: ["destination"],
          message: "A valid phone number is required for an SMS receipt.",
        });
      }
    }
  });

export const paymentContextQuerySchema = z
  .object({
    checkId: z.string().trim().min(1).max(128).optional(),
  })
  .strict();

export const paymentsListQuerySchema = z
  .object({
    checkId: z.string().trim().min(1).max(128).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  })
  .strict();

export const monerisConnectSchema = z
  .object({
    authorizationCode: z.string().trim().min(1).max(256).optional(),
    storeId: z.string().trim().min(1).max(128).optional(),
    apiToken: z.string().trim().min(1).max(512).optional(),
    terminalId: z.string().trim().min(1).max(64).optional(),
  })
  .strict();

export const monerisTerminalPairSchema = z
  .object({
    terminalId: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_-]{2,64}$/, "Terminal ID may contain letters, digits, _ and -.")
      .optional(),
    label: z.string().trim().min(1).max(120).optional(),
    sandboxOutcome: z.enum(["approved", "declined", "timeout", "offline"]).optional(),
  })
  .strict();

export const monerisSyncSchema = z
  .object({
    date: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must use YYYY-MM-DD.")
      .optional(),
  })
  .strict();

export const monerisRetrySchema = z
  .object({
    jobId: z.string().trim().min(1).max(128).optional(),
  })
  .strict();

export const monerisWebhookSchema = z
  .object({
    id: z.string().trim().min(1).max(160),
    type: z.string().trim().min(1).max(120),
    venueId: z.string().trim().min(1).max(128),
    createdAt: z.string().trim().min(1).max(64).optional(),
    data: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

export type PaymentIntentInput = z.infer<typeof paymentIntentSchema>;
export type PaymentRefundInput = z.infer<typeof paymentRefundSchema>;
export type PaymentReceiptInput = z.infer<typeof paymentReceiptSchema>;
export type PaymentContextQuery = z.infer<typeof paymentContextQuerySchema>;
export type PaymentsListQuery = z.infer<typeof paymentsListQuerySchema>;
export type PaymentIntentMethod = "terminal" | "cash" | "standalone";
export type ReceiptChannel = "none" | "email" | "sms" | "print";
export type MonerisConnectInput = z.infer<typeof monerisConnectSchema>;
export type MonerisTerminalPairInput = z.infer<typeof monerisTerminalPairSchema>;
export type MonerisSyncInput = z.infer<typeof monerisSyncSchema>;
export type MonerisRetryInput = z.infer<typeof monerisRetrySchema>;

export type TerminalHealth = "healthy" | "degraded" | "offline" | "unknown";

export interface TerminalDto {
  id: string;
  terminalId: string;
  label: string;
  status: "paired" | "unpaired";
  health: TerminalHealth;
  lastHealthCheckAt: string | null;
  lastSeenAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MonerisJobDto {
  id: string;
  jobType: string;
  status: string;
  aggregateType: string;
  aggregateId: string;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  externalRef: string | null;
  nextAttemptAt: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface SettlementDiscrepancy {
  field: string;
  localCents: number | null;
  remoteCents: number | null;
  deltaCents: number;
  toleranceCents: number;
  message: string;
}

export interface SettlementDto {
  id: string;
  businessDate: string;
  batchRef: string;
  status: "matched" | "discrepancy";
  remoteGrossCents: number;
  remoteRefundCents: number;
  remoteNetCents: number;
  remoteTipsCents: number;
  localGrossCents: number;
  localRefundCents: number;
  localNetCents: number;
  localTipsCents: number;
  posSalesCents: number | null;
  varianceCents: number;
  toleranceCents: number;
  discrepancies: SettlementDiscrepancy[];
  readbackAt: string;
}

export interface MonerisStatusDto {
  venueId: string;
  provider: "moneris";
  mode: "sandbox";
  state: "disconnected" | "connected" | "warning" | "reauth_required";
  connected: boolean;
  reauthRequired: boolean;
  serverTime: string;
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
  terminals: TerminalDto[];
  connectivity: {
    pairedTerminals: number;
    healthyTerminals: number;
    offlineTerminals: number;
  };
  offlineQueue: {
    limitCents: number;
    queuedCount: number;
    oldestQueuedAt: string | null;
  };
  counts: {
    pending: number;
    processing: number;
    succeeded: number;
    failed: number;
    dlq: number;
  };
  jobs: MonerisJobDto[];
  errors: MonerisJobDto[];
  lastSyncAt: string | null;
  lastError: string | null;
  settlement: SettlementDto | null;
  retryPolicy: {
    maxAttempts: number;
    baseMs: number;
    maxMs: number;
  };
}

export interface PaymentIntentTimelineEntry {
  status: string;
  at: string;
}

export interface PaymentIntentDto {
  id: string;
  checkId: string;
  provider: "moneris";
  method: PaymentIntentMethod;
  terminalId: string | null;
  amountCents: number;
  tipCents: number;
  chargeCents: number;
  status: string;
  providerRef: string | null;
  authCode: string | null;
  last4: string | null;
  failureCode: string | null;
  failureMessage: string | null;
  paymentId: string | null;
  manualReference: string | null;
  cashTenderedCents: number | null;
  changeCents: number | null;
  receiptChannel: ReceiptChannel;
  mode: "terminal" | "offline_queue" | "standalone" | "cash";
  duplicate: boolean;
  timeline: PaymentIntentTimelineEntry[];
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface PaymentContextDto {
  venueId: string;
  serverTime: string;
  provider: "moneris";
  mode: "sandbox";
  state: "disconnected" | "connected" | "warning" | "reauth_required";
  connected: boolean;
  reauthRequired: boolean;
  terminals: TerminalDto[];
  offlineLimitCents: number;
}

export interface PaymentRefundDto {
  id: string;
  paymentId: string;
  provider: "moneris";
  providerRef: string;
  amountCents: number;
  tipCents: number;
  reason: string;
  status: string;
  authCode: string | null;
  requestedBy: string | null;
  approvedBy: string | null;
  createdAt: string;
}

export interface PaymentDto {
  id: string;
  checkId: string;
  provider: string;
  providerRef: string | null;
  amountCents: number;
  tipCents: number;
  totalCents: number;
  status: string;
  authCode: string | null;
  refundedCents: number;
  refundStatus: "none" | "partial" | "full";
  refunds: PaymentRefundDto[];
  createdAt: string;
}

export interface PaymentListDto {
  venueId: string;
  serverTime: string;
  payments: PaymentDto[];
  intents: PaymentIntentDto[];
  summary: {
    grossCents: number;
    refundsCents: number;
    netCents: number;
    count: number;
  };
}
