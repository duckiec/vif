import { describe, expect, it } from "vitest";
import {
  discrepancyFieldKey,
  formatMoneyCents,
  formatVariancePercent,
  lightspeedErrorKey,
  lightspeedJobStatusKey,
  lightspeedJobTypeKey,
  lightspeedStateLabelKey,
  lightspeedStateTone,
  parseLightspeedStatus,
} from "./model";

describe("Lightspeed integration web model", () => {
  it("parses status payloads and rejects malformed data", () => {
    const parsed = parseLightspeedStatus({
      venueId: "ven_1",
      state: "connected",
      jobs: [],
      errors: [],
    });
    expect(parsed?.venueId).toBe("ven_1");
    expect(parseLightspeedStatus({ venueId: "ven_1", state: "connected" })).toBeNull();
    expect(parseLightspeedStatus(null)).toBeNull();
  });

  it("maps states, job types/statuses, and errors to catalog keys and tones", () => {
    expect(lightspeedStateLabelKey("connected")).toBe("stateConnected");
    expect(lightspeedStateLabelKey("warning")).toBe("stateWarning");
    expect(lightspeedStateLabelKey("reauth_required")).toBe("stateReauth");
    expect(lightspeedStateLabelKey("unknown")).toBe("stateDisconnected");
    expect(lightspeedStateTone("connected")).toBe("moss");
    expect(lightspeedStateTone("warning")).toBe("amber");
    expect(lightspeedStateTone("reauth_required")).toBe("red");
    expect(lightspeedJobTypeKey("order_inject")).toBe("jobTypeOrder");
    expect(lightspeedJobTypeKey("sales_readback")).toBe("jobTypeSales");
    expect(lightspeedJobStatusKey("dlq")).toBe("jobStatusDlq");
    expect(lightspeedErrorKey("reauth_required")).toBe("errorReauth");
    expect(lightspeedErrorKey("not_connected")).toBe("errorNotConnected");
    expect(lightspeedErrorKey("lightspeed_unavailable")).toBe("errorUnavailable");
    expect(lightspeedErrorKey("validation_error")).toBe("errorGeneric");
    expect(discrepancyFieldKey("netCents")).toBe("discrepancyNet");
    expect(discrepancyFieldKey("taxCents")).toBe("discrepancyTax");
    expect(discrepancyFieldKey("tipsCents")).toBe("discrepancyTips");
    expect(discrepancyFieldKey("totalCents")).toBe("discrepancyTotal");
  });

  it("formats variance percentages and cents for both locales", () => {
    expect(formatVariancePercent(100)).toBe("1.00");
    expect(formatVariancePercent(1250)).toBe("12.50");
    expect(formatMoneyCents("fr-CA", 11498)).toContain("114,98");
    expect(formatMoneyCents("en-CA", 11498)).toContain("114.98");
  });
});
