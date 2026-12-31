export type PaymentMethod = "terminal" | "cash" | "standalone";

export type PaymentIntentStatus =
  | "pending"
  | "sent"
  | "waiting"
  | "approved"
  | "declined"
  | "timeout"
  | "queued_offline"
  | "failed";

export type PaymentIntentMode = "terminal" | "offline_queue" | "standalone" | "cash";

export type ReceiptChannel = "none" | "email" | "sms" | "print";

export type TerminalHealth = "healthy" | "degraded" | "offline" | "unknown";

export interface PaymentTerminal {
  id: string;
  terminalId: string;
  label: string;
  status: "paired" | "unpaired";
  health: TerminalHealth;
  lastHealthCheckAt: string | null;
  lastSeenAt: string | null;
}

export interface PaymentContext {
  venueId: string;
  serverTime: string;
  provider: "moneris";
  mode: "sandbox";
  state: "disconnected" | "connected" | "warning" | "reauth_required";
  connected: boolean;
  reauthRequired: boolean;
  terminals: PaymentTerminal[];
  offlineLimitCents: number;
}

export interface PaymentIntentTimelineEntry {
  status: string;
  at: string;
}

export interface PaymentIntent {
  id: string;
  checkId: string;
  provider: "moneris";
  method: PaymentMethod;
  terminalId: string | null;
  amountCents: number;
  tipCents: number;
  chargeCents: number;
  status: PaymentIntentStatus;
  providerRef: string | null;
  authCode: string | null;
  last4: string | null;
  failureCode: string | null;
  failureMessage: string | null;
  paymentId: string | null;
  manualReference: string | null;
  cashTenderedCents: number | null;
  changeCents: number | null;
  mode: PaymentIntentMode;
  duplicate: boolean;
  receiptChannel: ReceiptChannel;
  timeline: PaymentIntentTimelineEntry[];
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface PaymentRefund {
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

export interface PaymentRecord {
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
  refunds: PaymentRefund[];
  createdAt: string;
}

export interface PaymentList {
  venueId: string;
  serverTime: string;
  payments: PaymentRecord[];
  intents: PaymentIntent[];
  summary: {
    grossCents: number;
    refundsCents: number;
    netCents: number;
    count: number;
  };
}

export interface PaymentIntentPayload {
  checkId: string;
  method?: PaymentMethod;
  amountCents: number;
  tipCents: number;
  terminalId?: string;
  standaloneReference?: string;
  cashTenderedCents?: number;
}

export interface PaymentReceiptPayload {
  channel: ReceiptChannel;
  destination?: string;
}
