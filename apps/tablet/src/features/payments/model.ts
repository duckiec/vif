import { parseAmountInputCents } from "../checks/model";
import type {
  PaymentIntentPayload,
  PaymentMethod,
  PaymentReceiptPayload,
  ReceiptChannel,
} from "./types";

/**
 * Pure tablet payment math and payload helpers (`pnpm test -- payments`).
 * Mirrors `packages/domain/src/payments.ts` so the payment sheet recomputes
 * tips, change, and split-tender totals locally with integer cents only.
 */

export const TIP_PRESETS_BPS = [1500, 1800, 2000] as const;

export interface TipPreset {
  percentBps: number;
  percent: number;
  tipCents: number;
}

export function preTaxSubtotalCents(input: {
  subtotalCents: number;
  discountCents?: number;
}): number {
  const subtotal = Math.max(0, Math.round(input.subtotalCents));
  const discount = Math.max(0, Math.round(input.discountCents ?? 0));
  return Math.max(0, subtotal - discount);
}

export function calculateTipCents(subtotalCents: number, percentBps: number): number {
  const subtotal = Math.max(0, Math.round(subtotalCents));
  if (!Number.isInteger(percentBps) || percentBps < 0) {
    return 0;
  }
  return Math.round((subtotal * percentBps) / 10_000);
}

export function tipPresets(subtotalCents: number): TipPreset[] {
  return TIP_PRESETS_BPS.map((percentBps) => ({
    percentBps,
    percent: percentBps / 100,
    tipCents: calculateTipCents(subtotalCents, percentBps),
  }));
}

export function customTipCents(subtotalCents: number, text: string): number | null {
  const parsed = parseAmountInputCents(text);
  if (parsed === null) {
    return text.trim().length === 0 ? 0 : null;
  }
  if (parsed > Math.max(0, subtotalCents) * 10) {
    return null;
  }
  return parsed;
}

export function customTipPercentBps(subtotalCents: number, tipCents: number): number {
  if (!Number.isFinite(subtotalCents) || subtotalCents <= 0 || !Number.isFinite(tipCents)) {
    return 0;
  }
  return Math.max(0, Math.round((Math.max(0, tipCents) * 10_000) / subtotalCents));
}

export function paymentChargeCents(amountCents: number, tipCents: number): number {
  return Math.max(0, Math.round(amountCents)) + Math.max(0, Math.round(tipCents));
}

export function validateCashTender(
  chargeCents: number,
  tenderedCents: number,
): { ok: true; changeCents: number } | { ok: false; shortfallCents: number } {
  if (!Number.isInteger(chargeCents) || chargeCents < 0) {
    return { ok: false, shortfallCents: 0 };
  }
  if (!Number.isInteger(tenderedCents) || tenderedCents < chargeCents) {
    return { ok: false, shortfallCents: Math.max(0, chargeCents - (tenderedCents || 0)) };
  }
  return { ok: true, changeCents: tenderedCents - chargeCents };
}

/** Quick cash amounts: exact, rounded up to $5, $10, $20, and $50 (unique). */
export function quickCashAmounts(chargeCents: number): number[] {
  const charge = Math.max(0, Math.round(chargeCents));
  const amounts = new Set<number>([charge]);
  for (const step of [500, 1000, 2000, 5000]) {
    const rounded = Math.ceil(charge / step) * step;
    if (rounded > charge) {
      amounts.add(rounded);
    }
  }
  return [...amounts].sort((left, right) => left - right).slice(0, 5);
}

export function formatAmountInput(cents: number, locale: string = "fr-CA"): string {
  const safe = Math.max(0, Math.round(cents));
  const whole = Math.floor(safe / 100);
  const fraction = String(safe % 100).padStart(2, "0");
  return `${whole}${locale.startsWith("fr") ? "," : "."}${fraction}`;
}

export function parseAmountInput(text: string): number | null {
  return parseAmountInputCents(text);
}

export function createPaymentIdempotencyKey(checkId: string): string {
  const cryptoObj = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  const raw =
    cryptoObj?.randomUUID?.() ??
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}-${Math.random().toString(36).slice(2, 8)}`;
  return `pay_${checkId}_${raw.replaceAll("-", "").slice(0, 40)}`.slice(0, 180);
}

export type PaymentValidationIssue =
  "amount_invalid" | "standalone_reference" | "cash_tendered" | "terminal_unavailable";

export function validatePaymentForm(input: {
  method: PaymentMethod;
  balanceCents: number;
  amountText: string;
  tipCents: number;
  standaloneReference: string;
  cashTenderedText: string;
  terminalAvailable: boolean;
}):
  | { ok: true; amountCents: number; cashTenderedCents: number | null }
  | {
      ok: false;
      issue: PaymentValidationIssue;
    } {
  const amountCents = parseAmountInputCents(input.amountText);
  if (
    amountCents === null ||
    amountCents <= 0 ||
    input.balanceCents <= 0 ||
    amountCents > input.balanceCents ||
    !Number.isInteger(input.tipCents) ||
    input.tipCents < 0
  ) {
    return { ok: false, issue: "amount_invalid" };
  }
  if (input.method === "terminal" && !input.terminalAvailable) {
    return { ok: false, issue: "terminal_unavailable" };
  }
  if (input.method === "standalone" && input.standaloneReference.trim().length < 3) {
    return { ok: false, issue: "standalone_reference" };
  }
  if (input.method === "cash") {
    const tendered = parseAmountInputCents(input.cashTenderedText);
    const charge = paymentChargeCents(amountCents, input.tipCents);
    if (tendered === null || tendered < charge) {
      return { ok: false, issue: "cash_tendered" };
    }
    return { ok: true, amountCents, cashTenderedCents: tendered };
  }
  return { ok: true, amountCents, cashTenderedCents: null };
}

export function buildPaymentIntentPayload(input: {
  checkId: string;
  method: PaymentMethod;
  amountCents: number;
  tipCents: number;
  terminalId?: string | null;
  standaloneReference?: string;
  cashTenderedCents?: number | null;
}): PaymentIntentPayload {
  const payload: PaymentIntentPayload = {
    checkId: input.checkId,
    method: input.method,
    amountCents: input.amountCents,
    tipCents: Math.max(0, input.tipCents),
  };
  if (input.method === "terminal" && input.terminalId) {
    payload.terminalId = input.terminalId;
  }
  if (input.method === "standalone") {
    payload.standaloneReference = (input.standaloneReference ?? "").trim();
  }
  if (input.method === "cash" && typeof input.cashTenderedCents === "number") {
    payload.cashTenderedCents = input.cashTenderedCents;
  }
  return payload;
}

export function buildReceiptPayload(
  channel: ReceiptChannel,
  destination: string,
): PaymentReceiptPayload {
  const payload: PaymentReceiptPayload = { channel };
  const trimmed = destination.trim();
  if ((channel === "email" || channel === "sms") && trimmed.length > 0) {
    payload.destination = trimmed;
  }
  return payload;
}

export function splitTenderTotals(
  entries: ReadonlyArray<{ amountCents: number; tipCents: number }>,
): { amountCents: number; tipCents: number; chargeCents: number; count: number } {
  const amountCents = entries.reduce((sum, entry) => sum + entry.amountCents, 0);
  const tipCents = entries.reduce((sum, entry) => sum + entry.tipCents, 0);
  return {
    amountCents,
    tipCents,
    chargeCents: amountCents + tipCents,
    count: entries.length,
  };
}

export function isTerminalOffline(health: string): boolean {
  return health === "offline";
}

export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

export function isValidPhone(value: string): boolean {
  const digits = value.replace(/\D/g, "");
  return digits.length >= 10 && digits.length <= 15;
}
