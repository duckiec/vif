import { describe, expect, it } from "vitest";
import {
  ACCESSIBILITY_CONTRAST,
  ACCESSIBILITY_KEYBOARD_FLOW_IDS,
  ACCESSIBILITY_ROUTE_IDS,
  ACCESSIBILITY_STANDARD,
  ACCESSIBILITY_TOUCH,
  ACCESSIBILITY_ZOOM_PERCENT,
  BLOCKING_AXE_IMPACTS,
  isBlockingAxeImpact,
  summarizeAxeViolations,
} from "./accessibility.js";

describe("accessibility contracts", () => {
  it("targets WCAG 2.2 AA contrast, touch, zoom, and blocking axe impacts", () => {
    expect(ACCESSIBILITY_STANDARD).toBe("WCAG 2.2 AA");
    expect(ACCESSIBILITY_CONTRAST).toEqual({
      bodyText: 4.5,
      largeText: 3,
      uiComponent: 3,
      focusIndicator: 3,
    });
    expect(ACCESSIBILITY_TOUCH).toEqual({ minimumPx: 44, primaryPx: 56, gapPx: 8 });
    expect(ACCESSIBILITY_ZOOM_PERCENT).toBe(200);
    expect(BLOCKING_AXE_IMPACTS).toEqual(["serious", "critical"]);
    expect(isBlockingAxeImpact("serious")).toBe(true);
    expect(isBlockingAxeImpact("critical")).toBe(true);
    expect(isBlockingAxeImpact("moderate")).toBe(false);
    expect(isBlockingAxeImpact(null)).toBe(false);
  });

  it("splits axe findings into release-blocking and advisory buckets", () => {
    const summary = summarizeAxeViolations([
      {
        id: "color-contrast",
        impact: "serious",
        help: "Elements must meet contrast",
        nodes: [{}, {}],
      },
      { id: "label", impact: "critical", help: "Form elements must have labels", nodes: [{}] },
      { id: "region", impact: "moderate", help: "All content in landmarks", nodes: [{}] },
      { id: "heading-order", impact: null, help: "Heading levels", nodes: [] },
    ]);
    expect(summary.blocking.map((entry) => entry.id)).toEqual(["color-contrast", "label"]);
    expect(summary.advisory.map((entry) => entry.id)).toEqual(["region", "heading-order"]);
    expect(summary.totalBlockingNodes).toBe(3);
  });

  it("publishes stable route and keyboard-flow IDs for the audits", () => {
    expect(ACCESSIBILITY_ROUTE_IDS).toContain("login");
    expect(ACCESSIBILITY_ROUTE_IDS).toContain("privacy");
    expect(ACCESSIBILITY_ROUTE_IDS).toContain("booking");
    expect(ACCESSIBILITY_ROUTE_IDS).toContain("qr_menu");
    expect(ACCESSIBILITY_ROUTE_IDS).toContain("dashboard");
    expect(ACCESSIBILITY_ROUTE_IDS).toContain("settings");
    expect(ACCESSIBILITY_ROUTE_IDS).toContain("floor");
    expect(ACCESSIBILITY_ROUTE_IDS).toContain("reports");
    expect(new Set(ACCESSIBILITY_ROUTE_IDS).size).toBe(ACCESSIBILITY_ROUTE_IDS.length);
    expect(ACCESSIBILITY_KEYBOARD_FLOW_IDS).toEqual([
      "login_credentials",
      "login_venue",
      "manager_navigation",
      "booking_form",
      "settings_compliance_dialog",
    ]);
  });
});
