import { describe, expect, it } from "vitest";
import {
  intentModeKey,
  intentStatusKey,
  monerisErrorKey,
  monerisJobTypeKey,
  monerisStateLabelKey,
  monerisStateTone,
  parseMonerisStatus,
  parsePaymentList,
  paymentStatusKey,
  paymentStatusTone,
  refundStatusKey,
  settlementDiscrepancyAmounts,
  settlementFieldKey,
  terminalHealthKey,
  terminalHealthTone,
} from "./moneris-model";

describe("Moneris integration web model", () => {
  it("parses status and payments payloads and rejects malformed data", () => {
    const status = parseMonerisStatus({
      venueId: "ven_1",
      state: "connected",
      terminals: [],
      errors: [],
    });
    expect(status?.venueId).toBe("ven_1");
    expect(parseMonerisStatus({ venueId: "ven_1", state: "connected" })).toBeNull();
    expect(parsePaymentList({ venueId: "ven_1", payments: [], intents: [] })?.payments).toEqual([]);
    expect(parsePaymentList({ venueId: "ven_1", payments: [] })).toBeNull();
    expect(parsePaymentList(null)).toBeNull();
  });

  it("maps states, terminal health, jobs, and errors to catalog keys and tones", () => {
    expect(monerisStateLabelKey("connected")).toBe("stateConnected");
    expect(monerisStateLabelKey("warning")).toBe("stateWarning");
    expect(monerisStateLabelKey("reauth_required")).toBe("stateReauth");
    expect(monerisStateTone("connected")).toBe("moss");
    expect(monerisStateTone("reauth_required")).toBe("red");
    expect(terminalHealthKey("healthy")).toBe("healthHealthy");
    expect(terminalHealthKey("offline")).toBe("healthOffline");
    expect(terminalHealthTone("healthy")).toBe("moss");
    expect(terminalHealthTone("offline")).toBe("red");
    expect(monerisJobTypeKey("payment_forward")).toBe("jobTypePaymentForward");
    expect(monerisJobTypeKey("settlement_readback")).toBe("jobTypeSettlement");
    expect(monerisErrorKey("reauth_required")).toBe("errorReauth");
    expect(monerisErrorKey("not_connected")).toBe("errorNotConnected");
    expect(monerisErrorKey("terminal_offline")).toBe("errorTerminalOffline");
    expect(monerisErrorKey("moneris_unavailable")).toBe("errorUnavailable");
    expect(monerisErrorKey("other")).toBe("errorGeneric");
  });

  it("maps payment, refund, intent, and settlement helpers for the UI", () => {
    expect(paymentStatusKey("approved")).toBe("paymentStatusApproved");
    expect(paymentStatusKey("refunded")).toBe("paymentStatusRefunded");
    expect(paymentStatusKey("partially_refunded")).toBe("paymentStatusPartiallyRefunded");
    expect(paymentStatusTone("approved")).toBe("moss");
    expect(paymentStatusTone("refunded")).toBe("red");
    expect(refundStatusKey("full")).toBe("refundStatusFull");
    expect(refundStatusKey("partial")).toBe("refundStatusPartial");
    expect(refundStatusKey("none")).toBe("refundStatusNone");
    expect(intentStatusKey("queued_offline")).toBe("intentStatusQueuedOffline");
    expect(intentModeKey("offline_queue")).toBe("intentModeOffline");
    expect(intentModeKey("standalone")).toBe("intentModeStandalone");
    expect(settlementFieldKey("moneris_vs_vif")).toBe("settlementFieldMoneris");
    expect(settlementFieldKey("pos_vs_vif")).toBe("settlementFieldPos");
    const amounts = settlementDiscrepancyAmounts(
      {
        field: "moneris_vs_vif",
        localCents: 10000,
        remoteCents: 10500,
        deltaCents: 500,
        toleranceCents: 1,
        message: "diff",
      },
      "fr-CA",
    );
    expect(amounts.local).toContain("100,00");
    expect(amounts.other).toContain("105,00");
  });
});
