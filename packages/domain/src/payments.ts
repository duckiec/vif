/**
 * Pure payment presentment rules shared by the API and tests (`pnpm test --
 * payments`): pre-tax neutral tip presets, custom tip percentages, cash
 * change, and exact split-tender totals. All money values are integer cents.
 */

import { calculateTipCents, TIP_PRESET_BPS } from "./checks.js";

export type PaymentMethod = "terminal" | "cash" | "standalone";
export const PAYMENT_METHODS: ReadonlyArray<PaymentMethod> = ["terminal", "cash", "standalone"];

export interface TipPresetOption {
  percentBps: number;
  percent: number;
  tipCents: number;
}

export interface SplitTenderInput {
  amountCents: number;
  tipCents?: number;
}

export interface SplitTenderSummary {
  tenderCount: number;
  appliedCents: number;
  tipCents: number;
  chargeCents: number;
  paidBeforeCents: number;
  paidAfterCents: number;
  remainingCents: number;
  differenceCents: number;
  balanced: boolean;
  valid: boolean;
  errors: string[];
}

function isInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value);
}

/** Taxable pre-tax subtotal used as the tip basis (subtotal minus discounts). */
export function preTaxSubtotalCents(check: {
  subtotalCents: number;
  discountCents?: number;
}): number {
  const subtotal = Math.max(0, Math.round(check.subtotalCents));
  const discount = Math.max(0, Math.round(check.discountCents ?? 0));
  return Math.max(0, subtotal - discount);
}

/** Neutral, equal-weight tip presets computed only on the pre-tax subtotal. */
export function tipPresetOptions(
  subtotalCents: number,
  presetsBps: ReadonlyArray<number> = TIP_PRESET_BPS,
): TipPresetOption[] {
  return presetsBps.map((percentBps) => ({
    percentBps,
    percent: percentBps / 100,
    tipCents: calculateTipCents(subtotalCents, percentBps),
  }));
}

/** Live custom tip percentage in basis points (e.g. 1250 cents on 8400 => 1488). */
export function customTipPercentBps(subtotalCents: number, tipCents: number): number {
  if (!Number.isFinite(subtotalCents) || subtotalCents <= 0 || !Number.isFinite(tipCents)) {
    return 0;
  }
  return Math.max(0, Math.round((Math.max(0, tipCents) * 10_000) / subtotalCents));
}

export function paymentChargeCents(amountCents: number, tipCents: number): number {
  return Math.max(0, Math.round(amountCents)) + Math.max(0, Math.round(tipCents));
}

export function validateCashTender(input: {
  chargeCents: number;
  tenderedCents: number;
}):
  | { ok: true; changeCents: number }
  | { ok: false; code: "invalid_tender" | "insufficient_tender"; shortfallCents: number } {
  if (!isInteger(input.chargeCents) || input.chargeCents < 0) {
    return { ok: false, code: "invalid_tender", shortfallCents: 0 };
  }
  if (!isInteger(input.tenderedCents) || input.tenderedCents < 0) {
    return { ok: false, code: "invalid_tender", shortfallCents: 0 };
  }
  if (input.tenderedCents < input.chargeCents) {
    return {
      ok: false,
      code: "insufficient_tender",
      shortfallCents: input.chargeCents - input.tenderedCents,
    };
  }
  return { ok: true, changeCents: input.tenderedCents - input.chargeCents };
}

/**
 * Summarizes split tender entries against a check total. Partial tenders are
 * valid plans that leave a remaining balance; only an exact sum is balanced.
 * Overpayment and negative entries are rejected so totals always match.
 */
export function summarizeSplitTender(input: {
  checkTotalCents: number;
  paidCents?: number;
  tenders: ReadonlyArray<SplitTenderInput>;
}): SplitTenderSummary {
  const checkTotalCents = Math.max(0, Math.round(input.checkTotalCents));
  const paidBeforeCents = Math.max(0, Math.round(input.paidCents ?? 0));
  const errors: string[] = [];
  let appliedCents = 0;
  let tipCents = 0;
  for (const tender of input.tenders) {
    if (!isInteger(tender.amountCents) || tender.amountCents <= 0) {
      errors.push("invalid_amount");
      continue;
    }
    const tip = tender.tipCents ?? 0;
    if (!isInteger(tip) || tip < 0) {
      errors.push("invalid_tip");
      continue;
    }
    appliedCents += tender.amountCents;
    tipCents += tip;
  }
  const paidAfterCents = paidBeforeCents + appliedCents;
  const differenceCents = paidAfterCents - checkTotalCents;
  if (differenceCents > 0) {
    errors.push("amount_exceeds_balance");
  }
  const remainingCents = Math.max(0, checkTotalCents - paidAfterCents);
  const balanced = errors.length === 0 && differenceCents === 0;
  return {
    tenderCount: input.tenders.length,
    appliedCents,
    tipCents,
    chargeCents: appliedCents + tipCents,
    paidBeforeCents,
    paidAfterCents,
    remainingCents,
    differenceCents,
    balanced,
    valid: errors.length === 0,
    errors,
  };
}
