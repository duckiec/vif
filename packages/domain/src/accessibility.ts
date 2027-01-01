/**
 * Accessibility contracts shared by the web app, audit scripts, and tests
 * (STEP-031). Browser-safe: no Node built-ins.
 */

export const ACCESSIBILITY_STANDARD = "WCAG 2.2 AA" as const;

export const AXE_IMPACT_LEVELS = ["minor", "moderate", "serious", "critical"] as const;
export type AxeImpact = (typeof AXE_IMPACT_LEVELS)[number];

/** Acceptance blocks on serious/critical axe findings (AT-A11Y-01). */
export const BLOCKING_AXE_IMPACTS: ReadonlyArray<AxeImpact> = ["serious", "critical"];

export const ACCESSIBILITY_THEMES = ["light", "dark", "pass"] as const;
export type AccessibilityTheme = (typeof ACCESSIBILITY_THEMES)[number];

export const ACCESSIBILITY_CONTRAST = {
  bodyText: 4.5,
  largeText: 3,
  uiComponent: 3,
  focusIndicator: 3,
} as const;

export const ACCESSIBILITY_TOUCH = {
  minimumPx: 44,
  primaryPx: 56,
  gapPx: 8,
} as const;

export const ACCESSIBILITY_ZOOM_PERCENT = 200;

export const ACCESSIBILITY_REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)" as const;

export const ACCESSIBILITY_KEYBOARD_FLOW_IDS = [
  "login_credentials",
  "login_venue",
  "manager_navigation",
  "booking_form",
  "settings_compliance_dialog",
] as const;
export type AccessibilityKeyboardFlowId = (typeof ACCESSIBILITY_KEYBOARD_FLOW_IDS)[number];

export const ACCESSIBILITY_ROUTE_IDS = [
  "login",
  "invite",
  "privacy",
  "booking",
  "booking_manage",
  "qr_menu",
  "dashboard",
  "board_86",
  "floor",
  "reservations",
  "guests",
  "menu",
  "reports",
  "close",
  "training",
  "settings",
  "settings_staff",
] as const;
export type AccessibilityRouteId = (typeof ACCESSIBILITY_ROUTE_IDS)[number];

export const ACCESSIBILITY_LIVE_REGIONS = [
  "toast",
  "sync_status",
  "sync_offline_banner",
  "kds_announcement",
  "report_chart_status",
  "booking_status",
] as const;

export function isBlockingAxeImpact(impact: string | null | undefined): boolean {
  return impact === "serious" || impact === "critical";
}

export interface AxeViolationLike {
  readonly id: string;
  readonly impact?: string | null;
  readonly help?: string;
  readonly nodes?: ReadonlyArray<unknown>;
}

export interface AxeAuditSummary {
  readonly blocking: Array<{
    id: string;
    impact: AxeImpact;
    help: string;
    nodes: number;
  }>;
  readonly advisory: Array<{
    id: string;
    impact: AxeImpact;
    help: string;
    nodes: number;
  }>;
  readonly totalBlockingNodes: number;
}

/** Splits axe violations into release-blocking (serious/critical) and advisory. */
export function summarizeAxeViolations(
  violations: ReadonlyArray<AxeViolationLike>,
): AxeAuditSummary {
  const blocking: AxeAuditSummary["blocking"] = [];
  const advisory: AxeAuditSummary["advisory"] = [];
  let totalBlockingNodes = 0;
  for (const violation of violations) {
    const impact = (AXE_IMPACT_LEVELS as ReadonlyArray<string>).includes(violation.impact ?? "")
      ? (violation.impact as AxeImpact)
      : "minor";
    const entry = {
      id: violation.id,
      impact,
      help: violation.help ?? "",
      nodes: violation.nodes?.length ?? 0,
    };
    if (isBlockingAxeImpact(impact)) {
      blocking.push(entry);
      totalBlockingNodes += entry.nodes;
    } else {
      advisory.push(entry);
    }
  }
  return { blocking, advisory, totalBlockingNodes };
}
