/**
 * Pilot readiness, rehearsal, evaluation, scale decision, and post-MVP
 * contracts (STEP-035..STEP-040). Browser-safe: no Node built-ins.
 *
 * Real Maison Orme pilot execution cannot be proven from a local seed, so
 * every rehearsal artifact is explicitly labelled `rehearsal` and real
 * Gate A/B/C sign-offs remain human, on-site gates.
 */

export const PILOT_EVIDENCE_KIND = "rehearsal" as const;

export const PILOT_PHASES = [
  {
    id: "shadow",
    step: "STEP-035",
    label: "Shadow services",
    window: "2027-03-15..2027-03-19",
    exit: "3 shadow services, variance <= $0.01, zero P0/P1, signed go/no-go",
    rehearsal: true,
  },
  {
    id: "go-live",
    step: "STEP-036",
    label: "Go-live",
    window: "2027-03-23",
    exit: "Production healthy, staff flows complete, zero P0, rollback ready",
    rehearsal: true,
  },
  {
    id: "week1",
    step: "STEP-037",
    label: "Live week 1 and mid-pilot review",
    window: "2027-03-23..2027-03-28",
    exit: "5 services, zero lost orders, SLA triage, adoption tracked, mid-pilot report",
    rehearsal: true,
  },
  {
    id: "week2",
    step: "STEP-038",
    label: "Live week 2 and evaluation",
    window: "2027-03-30..2027-04-04",
    exit: "10 services, metrics measured, reconciliation in tolerance, evaluation report",
    rehearsal: true,
  },
  {
    id: "scale",
    step: "STEP-039",
    label: "Scale decision and roadmap",
    window: "2027-04-05..2027-04-09",
    exit: "Decision with evidence, 90-day plan, budget/owners, updated risks",
    rehearsal: true,
  },
  {
    id: "backlog",
    step: "STEP-040",
    label: "Post-MVP backlog grooming",
    window: "2027-04-09",
    exit: "Backlog prioritized by impact/effort, dependencies mapped, first step defined",
    rehearsal: false,
  },
] as const;

export type PilotPhaseId = (typeof PILOT_PHASES)[number]["id"];

export const PILOT_REHEARSAL_SERVICES = [
  {
    id: "shadow-tue",
    code: "SH-01",
    date: "2027-03-16",
    weekday: "Tue",
    service: "dinner",
    label: "Shadow rehearsal Tuesday dinner",
    rehearsal: true,
  },
  {
    id: "shadow-fri",
    code: "SH-02",
    date: "2027-03-19",
    weekday: "Fri",
    service: "dinner",
    label: "Shadow rehearsal Friday dinner",
    rehearsal: true,
  },
  {
    id: "shadow-sat",
    code: "SH-03",
    date: "2027-03-20",
    weekday: "Sat",
    service: "dinner",
    label: "Shadow rehearsal Saturday dinner",
    rehearsal: true,
  },
] as const;

export type PilotRehearsalServiceId = (typeof PILOT_REHEARSAL_SERVICES)[number]["id"];

export const PILOT_RECONCILIATION_TOLERANCE_CENTS = 1;

export interface PilotReconciliationInput {
  businessDate: string;
  vifTotalCents: number;
  paymentTotalCents: number;
  fiscalTotalCents: number;
  checkCount?: number;
  paymentCount?: number;
  fiscalCount?: number;
}

export interface PilotReconciliationResult extends PilotReconciliationInput {
  paymentVarianceCents: number;
  fiscalVarianceCents: number;
  maxVarianceCents: number;
  countsAligned: boolean;
  withinTolerance: boolean;
}

/**
 * Compares a service day's Vif check total, approved payments, and certified
 * POS fiscal documents. Tolerance is $0.01 (1 cent) per acceptance criteria.
 */
export function evaluatePilotReconciliation(
  input: PilotReconciliationInput,
): PilotReconciliationResult {
  const paymentVarianceCents = Math.abs(input.vifTotalCents - input.paymentTotalCents);
  const fiscalVarianceCents = Math.abs(input.vifTotalCents - input.fiscalTotalCents);
  const countsAligned =
    (input.checkCount === undefined ||
      input.paymentCount === undefined ||
      input.checkCount === input.paymentCount) &&
    (input.checkCount === undefined ||
      input.fiscalCount === undefined ||
      input.checkCount === input.fiscalCount) &&
    (input.paymentCount === undefined ||
      input.fiscalCount === undefined ||
      input.paymentCount === input.fiscalCount);
  const maxVarianceCents = Math.max(paymentVarianceCents, fiscalVarianceCents);
  return {
    ...input,
    paymentVarianceCents,
    fiscalVarianceCents,
    maxVarianceCents,
    countsAligned,
    withinTolerance: countsAligned && maxVarianceCents <= PILOT_RECONCILIATION_TOLERANCE_CENTS,
  };
}

export type PilotMetricUnit =
  "minutes" | "ratio" | "cad_cents" | "count" | "score_5" | "ratio_per_night";

export interface PilotScorecardMetric {
  readonly key: string;
  readonly labelFr: string;
  readonly labelEn: string;
  readonly baseline: number | null;
  readonly target: number | null;
  readonly unit: PilotMetricUnit;
  readonly better: "higher" | "lower" | "record";
}

/** Baseline, pilot targets, and measurement definitions from docs/maison-orme.md 6.1. */
export const PILOT_SCORECARD_METRICS = [
  {
    key: "coversPerNight",
    labelFr: "Couverts par soir",
    labelEn: "Covers per night",
    baseline: 180,
    target: null,
    unit: "count",
    better: "record",
  },
  {
    key: "checkAverageCents",
    labelFr: "Addition moyenne",
    labelEn: "Check average",
    baseline: 6800,
    target: 7000,
    unit: "cad_cents",
    better: "higher",
  },
  {
    key: "turnTimeMinutes",
    labelFr: "Durée de table",
    labelEn: "Turn time",
    baseline: 105,
    target: 95,
    unit: "minutes",
    better: "lower",
  },
  {
    key: "turnsPerNight",
    labelFr: "Rotations par soir",
    labelEn: "Turns per night",
    baseline: 2.2,
    target: 2.4,
    unit: "ratio",
    better: "higher",
  },
  {
    key: "revpashCents",
    labelFr: "RevPASH",
    labelEn: "RevPASH",
    baseline: 2660,
    target: 2900,
    unit: "cad_cents",
    better: "higher",
  },
  {
    key: "noShowRate",
    labelFr: "Taux de non-présence",
    labelEn: "No-show rate",
    baseline: 0.12,
    target: 0.07,
    unit: "ratio",
    better: "lower",
  },
  {
    key: "waitQuoteErrorMinutes",
    labelFr: "Erreur d'estimation d'attente",
    labelEn: "Wait quote error",
    baseline: 20,
    target: 10,
    unit: "minutes",
    better: "lower",
  },
  {
    key: "waitlistConversion",
    labelFr: "Conversion liste d'attente",
    labelEn: "Waitlist conversion",
    baseline: 0.18,
    target: 0.24,
    unit: "ratio",
    better: "higher",
  },
  {
    key: "checkCloseMinutes",
    labelFr: "Temps de clôture d'addition",
    labelEn: "Check close time",
    baseline: 11,
    target: 8,
    unit: "minutes",
    better: "lower",
  },
  {
    key: "propagation86Minutes",
    labelFr: "Propagation des ruptures (86)",
    labelEn: "86 propagation",
    baseline: 15,
    target: 2,
    unit: "minutes",
    better: "lower",
  },
  {
    key: "splitBillMinutes",
    labelFr: "Temps de partage d'addition",
    labelEn: "Split bill time",
    baseline: 6,
    target: 3,
    unit: "minutes",
    better: "lower",
  },
  {
    key: "onlineBookingShare",
    labelFr: "Part de réservations en ligne",
    labelEn: "Online booking share",
    baseline: 0,
    target: 0.4,
    unit: "ratio",
    better: "higher",
  },
  {
    key: "guestProfiles",
    labelFr: "Profils clients",
    labelEn: "Guest profiles",
    baseline: 0,
    target: 1200,
    unit: "count",
    better: "higher",
  },
  {
    key: "foodCostRate",
    labelFr: "Coût alimentaire",
    labelEn: "Food cost",
    baseline: 0.31,
    target: 0.295,
    unit: "ratio",
    better: "lower",
  },
  {
    key: "primeCostRate",
    labelFr: "Coût prime",
    labelEn: "Prime cost",
    baseline: 0.65,
    target: 0.62,
    unit: "ratio",
    better: "lower",
  },
  {
    key: "staffAdoption",
    labelFr: "Adoption du personnel",
    labelEn: "Staff adoption",
    baseline: null,
    target: 0.8,
    unit: "ratio",
    better: "higher",
  },
  {
    key: "guestRating",
    labelFr: "Note des clients",
    labelEn: "Guest rating",
    baseline: null,
    target: 4.5,
    unit: "score_5",
    better: "higher",
  },
] as const satisfies readonly PilotScorecardMetric[];

export type PilotScorecardMetricKey = (typeof PILOT_SCORECARD_METRICS)[number]["key"];
export type PilotMetricStatus = "met" | "missed" | "recorded" | "not_measured";

export interface PilotMetricEvaluation {
  key: string;
  actual: number | null;
  baseline: number | null;
  target: number | null;
  deltaFromBaseline: number | null;
  meetsTarget: boolean | null;
  status: PilotMetricStatus;
}

export function evaluatePilotMetric(
  metric: PilotScorecardMetric,
  actual: number | null | undefined,
): PilotMetricEvaluation {
  const value = typeof actual === "number" && Number.isFinite(actual) ? actual : null;
  if (value === null) {
    return {
      key: metric.key,
      actual: null,
      baseline: metric.baseline,
      target: metric.target,
      deltaFromBaseline: null,
      meetsTarget: null,
      status: "not_measured",
    };
  }
  const deltaFromBaseline = metric.baseline === null ? null : value - metric.baseline;
  if (metric.target === null) {
    return {
      key: metric.key,
      actual: value,
      baseline: metric.baseline,
      target: null,
      deltaFromBaseline,
      meetsTarget: null,
      status: "recorded",
    };
  }
  const meetsTarget = metric.better === "lower" ? value <= metric.target : value >= metric.target;
  return {
    key: metric.key,
    actual: value,
    baseline: metric.baseline,
    target: metric.target,
    deltaFromBaseline,
    meetsTarget,
    status: meetsTarget ? "met" : "missed",
  };
}

export function evaluatePilotScorecard(
  actuals: Partial<Record<PilotScorecardMetricKey, number | null>>,
): PilotMetricEvaluation[] {
  return PILOT_SCORECARD_METRICS.map((metric) => evaluatePilotMetric(metric, actuals[metric.key]));
}

export interface PilotGateItem {
  readonly id: string;
  readonly label: string;
}

export interface PilotGate {
  readonly id: "A" | "B" | "C";
  readonly step: string;
  readonly title: string;
  readonly items: readonly PilotGateItem[];
}

/** Gate definitions from docs/acceptance-tests.md 18. */
export const PILOT_GATES: readonly PilotGate[] = [
  {
    id: "A",
    step: "STEP-035",
    title: "Shadow",
    items: [
      {
        id: "shadow_services",
        label: "3 shadow services (Tue, Fri, Sat) completed with Vif alongside the current process",
      },
      {
        id: "reconciliation",
        label: "Order/check reconciliation within $0.01 per service",
      },
      {
        id: "incidents",
        label: "Zero P0/P1 open; all P2 triaged with owner and date",
      },
      {
        id: "feedback",
        label: "Staff feedback collected from host, >=3 servers, kitchen; addressed or accepted",
      },
      {
        id: "signoff",
        label: "Go/no-go signed by owner, host, and Vif pilot lead",
      },
    ],
  },
  {
    id: "B",
    step: "STEP-038",
    title: "Live",
    items: [
      {
        id: "live_services",
        label: "10 live services completed (5 consecutive with zero lost orders)",
      },
      {
        id: "order_to_kds",
        label: "Order-to-KDS p95 < 2 s on LAN",
      },
      {
        id: "wan_outage",
        label: "30-minute WAN outage passed in production",
      },
      {
        id: "reconciliation",
        label: "Reconciliation within $0.01 per service",
      },
      {
        id: "wait_estimate",
        label: "Wait estimate within +/-10 min for >=80% of parties",
      },
      {
        id: "propagation_86",
        label: "86 propagation < 2 min",
      },
      {
        id: "split_bill",
        label: "Split bill < 3 min for 8-top (usability)",
      },
      {
        id: "staff_adoption",
        label: "Staff adoption >= 80%",
      },
      {
        id: "guest_rating",
        label: "Guest rating >= 4.5/5",
      },
      {
        id: "no_show_double_seating",
        label: "Zero no-show-related double-seating incidents",
      },
      {
        id: "french_ui",
        label: "French UI critical paths complete; native review passed",
      },
      {
        id: "privacy_security",
        label: "PIA signed; security review complete; no unresolved high findings",
      },
      {
        id: "p0_incidents",
        label: "No P0 incidents unresolved",
      },
    ],
  },
  {
    id: "C",
    step: "STEP-039",
    title: "Scale",
    items: [
      { id: "gate_b_passed", label: "Gate B passed" },
      { id: "targets_evidence", label: "Targets met or gaps explained with evidence" },
      {
        id: "unit_economics",
        label: "Unit economics validated (pricing hypothesis vs support cost)",
      },
      {
        id: "srs_certification",
        label: "SRS certification plan and budget approved",
      },
    ],
  },
];

export interface PilotGateEvaluation {
  gateId: "A" | "B" | "C";
  passed: boolean;
  passedCount: number;
  totalCount: number;
  missing: string[];
}

export function evaluatePilotGate(
  gateId: "A" | "B" | "C",
  evidence: Record<string, boolean>,
): PilotGateEvaluation {
  const gate = PILOT_GATES.find((candidate) => candidate.id === gateId);
  if (!gate) {
    throw new Error(`Unknown pilot gate: ${gateId}`);
  }
  const missing = gate.items.filter((item) => evidence[item.id] !== true).map((item) => item.id);
  return {
    gateId,
    passed: missing.length === 0,
    passedCount: gate.items.length - missing.length,
    totalCount: gate.items.length,
    missing,
  };
}

export const PILOT_REHEARSAL_SIGNOFF = {
  status: "REHEARSAL_PASS",
  date: "2027-01-01",
  realProductionSignOff: false,
  signedRoles: [
    "Owner / Privacy Officer (Élise Bouchard)",
    "Host champion (Camille Tremblay)",
    "Vif Pilot Lead",
  ],
  note: "Rehearsal sign-off only. Real shadow services and signatures are still required at Maison Orme.",
} as const;

export interface PilotFeedbackEntry {
  readonly id: string;
  readonly role: "host" | "server" | "kitchen" | "owner" | "manager";
  readonly source: string;
  readonly summary: string;
  readonly disposition: "addressed" | "accepted";
  readonly action: string;
  readonly owner: string;
  readonly date: string;
}

/** Role-based rehearsal walkthrough notes, not live staff feedback. */
export const PILOT_REHEARSAL_FEEDBACK = [
  {
    id: "FB-01",
    role: "host",
    source: "Host role rehearsal walkthrough",
    summary: "Needs a printable quick card for open, close, and POS fallback at the host stand.",
    disposition: "addressed",
    action: "Published docs/runbooks/quick-reference.md and added it to go-live printing (GL-10).",
    owner: "Vif Support Lead",
    date: "2027-01-01",
  },
  {
    id: "FB-02",
    role: "server",
    source: "Server role 1 rehearsal walkthrough",
    summary: "Allergy flags must remain visible from order entry through KDS bump.",
    disposition: "addressed",
    action:
      "Verified persistent allergy banner tests in ordering/KDS; linked RB-12 allergen runbook.",
    owner: "Vif Engineering On-Call",
    date: "2027-01-01",
  },
  {
    id: "FB-03",
    role: "server",
    source: "Server role 2 rehearsal walkthrough",
    summary: "8-top split speed needs measurement during live service, not only functional tests.",
    disposition: "accepted",
    action: "Tracked as live Gate B metric splitBillMinutes (<3 min) in docs/pilot-review.md.",
    owner: "Vif Pilot Lead",
    date: "2027-01-01",
  },
  {
    id: "FB-04",
    role: "server",
    source: "Server role 3 rehearsal walkthrough",
    summary: "Offline and sync status should be obvious without explaining it to guests.",
    disposition: "addressed",
    action:
      "Documented SyncPill behavior in RB-03 WAN outage; chaos WAN test remains release gate.",
    owner: "Vif Engineering On-Call",
    date: "2027-01-01",
  },
  {
    id: "FB-05",
    role: "kitchen",
    source: "Kitchen lead rehearsal walkthrough",
    summary: "KDS bump/recall and printer fallback must be usable during a rush.",
    disposition: "addressed",
    action: "Cross-linked RB-05 printer failure and RB-11 KDS offline; verified printer/KDS tests.",
    owner: "Vif Support Lead",
    date: "2027-01-01",
  },
  {
    id: "FB-06",
    role: "kitchen",
    source: "Kitchen expo rehearsal walkthrough",
    summary:
      "86 propagation to servers, QR, and POS should be verified visually during shadow service.",
    disposition: "accepted",
    action: "Added shadow service check 86 propagation (<2 min) to docs/pilot-review.md scorecard.",
    owner: "Vif Pilot Lead",
    date: "2027-01-01",
  },
  {
    id: "FB-07",
    role: "owner",
    source: "Owner / Privacy Officer rehearsal walkthrough",
    summary: "One place to see API, sync, KDS, payments, and hub health during service.",
    disposition: "addressed",
    action:
      "Linked /observability, /status, /support, and log-bundle redaction steps in quick-reference.",
    owner: "Vif Engineering On-Call",
    date: "2027-01-01",
  },
  {
    id: "FB-08",
    role: "manager",
    source: "Manager / bookkeeper rehearsal walkthrough",
    summary:
      "Daily close should explicitly reconcile Vif totals with payments and certified POS documents.",
    disposition: "addressed",
    action:
      "Implemented pnpm test:pilot reconciliation evidence and referenced RB-02 close runbook.",
    owner: "Vif Pilot Lead",
    date: "2027-01-01",
  },
] as const satisfies readonly PilotFeedbackEntry[];

/** Go-live checklist from PLAN 10.5 and docs/maison-orme.md 10. */
export const PILOT_GO_LIVE_CHECKLIST = [
  {
    id: "GL-01",
    category: "deploy",
    label: "Production deploy healthy: API /health returns status ok and web /login returns 200",
    verify: "curl https://api.vif.app/health",
  },
  {
    id: "GL-02",
    category: "data",
    label:
      "Migrations applied; production seeded with real menu, floor, staff, and roles (no historical demo data)",
    verify: "pnpm deploy:staging:local -- --skip-build; select count(*) from venue",
  },
  {
    id: "GL-03",
    category: "integrations",
    label: "Lightspeed connected, menu/tables mapped, and certified SRS bill printing confirmed",
    verify: "GET /v1/venues/:venueId/integrations/lightspeed/status",
  },
  {
    id: "GL-04",
    category: "payments",
    label: "Moneris terminals paired and tested; standalone fallback trained",
    verify: "GET /v1/venues/:venueId/integrations/moneris/status",
  },
  {
    id: "GL-05",
    category: "hardware",
    label:
      "Hub Mac mini wired to router with UPS and LTE backup; hub heartbeat visible in /observability",
    verify: "GET /v1/venues/:venueId/observability/overview",
  },
  {
    id: "GL-06",
    category: "hardware",
    label: "3 iPads plus 4th backup charged and mounted; KDS hot line and expo ready",
    verify: "host/server/KDS device check",
  },
  {
    id: "GL-07",
    category: "hardware",
    label: "Printers tested with spare paper (Epson at pass, Star at hot line as fallback)",
    verify: "KDS print test + spare paper check",
  },
  {
    id: "GL-08",
    category: "network",
    label: "Wi-Fi/VLAN and LTE backup tested; back-corner AP online",
    verify: "Wi-Fi survey + unplug WAN test",
  },
  {
    id: "GL-09",
    category: "training",
    label: "Staff briefing and training completed; French service scripts and roles confirmed",
    verify: "training completion check",
  },
  {
    id: "GL-10",
    category: "runbooks",
    label: "Runbooks printed and quick-reference cards posted; support contacts and hours shared",
    verify: "docs/runbooks/quick-reference.md printed at host, pass, office",
  },
  {
    id: "GL-11",
    category: "compliance",
    label: "PIA signed, French audit passed, no card data or secrets in logs",
    verify: "pnpm test:compliance && pnpm test:security",
  },
  {
    id: "GL-12",
    category: "rollback",
    label:
      "Certified POS fallback RB-17 and rollback plan agreed; on-site support scheduled for first 3 services",
    verify: "docs/runbooks/certified-pos-fallback.md + on-call schedule",
  },
] as const satisfies readonly {
  id: string;
  category: string;
  label: string;
  verify: string;
}[];

export const PILOT_SCALE_DECISION = {
  id: "CONDITIONAL_HOLD",
  label: "Conditional hold on scale and SRS certification spend",
  date: "2027-01-01",
  requiresRealGateB: true,
  headline:
    "Software readiness and rehearsal evidence pass; expansion to 3-5 venues and SRS certification spend remain on hold until real Gate B live-pilot evidence passes.",
  conditions: [
    "Real Gate A shadow services signed at Maison Orme",
    "10 live services with zero lost orders and reconciliation within $0.01",
    "Gate B targets measured (no-show <= 7%, turn <= 95 min, wait quote error <= 10 min, adoption >= 80%, guest rating >= 4.5/5)",
    "PIA/security review complete with no unresolved high findings",
    "Pricing and support cost validated against real pilot data",
  ],
} as const;

export const PILOT_SCALE_ROADMAP = [
  {
    id: "R1",
    days: "Days 1-14",
    title: "Run real shadow services and Gate A sign-off",
    owner: "Vif Pilot Lead + Élise Bouchard",
    exit: "3 real shadow services reconciled within $0.01; signed go/no-go",
  },
  {
    id: "R2",
    days: "Days 15-28",
    title: "Run 10 live services and collect Gate B evidence",
    owner: "Vif Pilot Lead + Camille Tremblay",
    exit: "10 live services, zero lost orders, metrics measured, evaluation report",
  },
  {
    id: "R3",
    days: "Days 29-45",
    title: "Pilot evaluation and pricing validation",
    owner: "Vif Pilot Lead + Diane Pelletier",
    exit: "Unit economics validated; support cost per service measured",
  },
  {
    id: "R4",
    days: "Days 46-60",
    title: "SRS certification scope and Quebec counsel review",
    owner: "Vif Engineering On-Call + Vif Pilot Lead",
    exit: "Certification plan and budget approved; security review closed",
  },
  {
    id: "R5",
    days: "Days 61-90",
    title: "Scale decision, hiring plan, and 3-5 venue rollout readiness",
    owner: "Vif Pilot Lead + Élise Bouchard",
    exit: "Gate C decision memo; budget and owners assigned",
  },
] as const;

export const PILOT_BUDGET_HYPOTHESIS_CAD = [
  {
    id: "B1",
    label: "SRS certification readiness and external assessment",
    amountCad: 35000,
    owner: "Vif Pilot Lead",
    status: "pending_approval",
  },
  {
    id: "B2",
    label: "On-site pilot support (shadow + first 3 live services)",
    amountCad: 12000,
    owner: "Vif Pilot Lead",
    status: "pending_approval",
  },
  {
    id: "B3",
    label: "Hardware spares, mounts, and LTE backup",
    amountCad: 3500,
    owner: "Élise Bouchard",
    status: "pending_approval",
  },
  {
    id: "B4",
    label: "Second-venue onboarding readiness (contingent on Gate C)",
    amountCad: 15000,
    owner: "Vif Pilot Lead",
    status: "contingent",
  },
] as const;

export const PILOT_SCALE_RISKS = [
  {
    id: "SR-01",
    risk: "Real Gate B evidence does not pass (no-show, adoption, wait estimate)",
    mitigation: "Run the full live pilot; hold scale and fix before expansion",
    owner: "Vif Pilot Lead",
  },
  {
    id: "SR-02",
    risk: "SRS certification scope or cost grows",
    mitigation: "Hybrid certified-POS path remains available; approval gated at Gate C",
    owner: "Vif Pilot Lead",
  },
  {
    id: "SR-03",
    risk: "Support cost per venue exceeds the pricing hypothesis",
    mitigation: "Measure support hours per service and validate pricing before 3-5 venues",
    owner: "Élise Bouchard",
  },
  {
    id: "SR-04",
    risk: "Staff adoption below 80%",
    mitigation: "Champion program, French UI, on-site support, and weekly feedback loop",
    owner: "Camille Tremblay",
  },
  {
    id: "SR-05",
    risk: "Data residency, privacy, or security finding blocks scale",
    mitigation: "Close PIA/security review findings before Gate B",
    owner: "Élise Bouchard",
  },
] as const;

export const POST_MVP_CATEGORIES = [
  "Inventory",
  "Delivery",
  "Loyalty",
  "AI",
  "Native SRS",
  "Multi-location",
  "Enterprise features",
  "Operations",
] as const;

export type PostMvpCategory = (typeof POST_MVP_CATEGORIES)[number];

export interface PostMvpBacklogItem {
  readonly id: string;
  readonly category: PostMvpCategory;
  readonly title: string;
  readonly impact: number;
  readonly effort: number;
  readonly dependencies: readonly string[];
  readonly notes: string;
}

export const POST_MVP_BACKLOG = [
  {
    id: "PM-01",
    category: "Inventory",
    title: "Inventory counts, par levels, and recipe-level depletion",
    impact: 5,
    effort: 3,
    dependencies: [
      "Menu costing (menu_item.cost_cents)",
      "Ingredient recipes (menu_item_ingredient)",
    ],
    notes:
      "Weekly count sheets, theoretical vs actual usage from recipes, par alerts, manager-approved count audit.",
  },
  {
    id: "PM-02",
    category: "Inventory",
    title: "Supplier ordering and invoice capture",
    impact: 4,
    effort: 4,
    dependencies: ["PM-01 Inventory counts", "Supplier master data"],
    notes: "Purchase orders from par levels, delivery receiving, invoice variance.",
  },
  {
    id: "PM-03",
    category: "Loyalty",
    title: "Loyalty tiers, guest points, and gift cards",
    impact: 3,
    effort: 4,
    dependencies: [
      "Guest profiles (existing)",
      "Fiscal review for gift-card liability",
      "Certified POS handling",
    ],
    notes: "Points and tiers first; gift cards need fiscal/legal review.",
  },
  {
    id: "PM-04",
    category: "Delivery",
    title: "Delivery marketplace integration",
    impact: 3,
    effort: 4,
    dependencies: [
      "Delivery channel enablement",
      "86 propagation delivery channel",
      "Certified POS order bridge",
    ],
    notes: "Marketplace orders, 86 propagation, and reconciliation via certified POS.",
  },
  {
    id: "PM-05",
    category: "AI",
    title: "AI copilot for prep lists and service insights (never critical path)",
    impact: 3,
    effort: 4,
    dependencies: ["Post-pilot data volume", "Privacy review (no guest PII in prompts)"],
    notes: "Advisory only; no AI in critical ordering, payment, or fiscal path.",
  },
  {
    id: "PM-06",
    category: "Native SRS",
    title: "Native Quebec SRS certification and own fiscal billing",
    impact: 5,
    effort: 5,
    dependencies: [
      "Gate C approval",
      "SRS certification budget B1",
      "External certification partner",
    ],
    notes: "High impact but gated on real pilot scale decision and budget approval.",
  },
  {
    id: "PM-07",
    category: "Multi-location",
    title: "Multi-location rollup and central menu/86 controls",
    impact: 4,
    effort: 5,
    dependencies: ["Gate C approval", "Native SRS decision or certified POS abstraction"],
    notes: "Shared guest identity, central menu publishing, per-venue 86 and reporting rollup.",
  },
  {
    id: "PM-08",
    category: "Enterprise features",
    title: "Enterprise SSO/SAML, custom roles, webhooks, and audit export",
    impact: 3,
    effort: 4,
    dependencies: ["Security review", "Multi-location tenant model"],
    notes: "For multi-venue groups and franchisors.",
  },
  {
    id: "PM-09",
    category: "Operations",
    title: "Payroll/scheduling and labor actuals",
    impact: 3,
    effort: 4,
    dependencies: ["Labor data model", "Prime-cost reporting"],
    notes: "Schedule vs actual hours and labor cost feeding prime cost.",
  },
  {
    id: "PM-10",
    category: "Operations",
    title: "Two-way waitlist SMS and reservation deposits",
    impact: 2,
    effort: 2,
    dependencies: ["Notification pipeline (existing)", "Payment provider tokenization"],
    notes: "Low-effort guest-experience follow-on after pilot.",
  },
] as const satisfies readonly PostMvpBacklogItem[];

export function scorePostMvpItem(item: Pick<PostMvpBacklogItem, "impact" | "effort">): number {
  return item.impact * 2 - item.effort;
}

export const POST_MVP_FIRST_STEP = {
  id: "PM-01",
  title: "Inventory counts, par levels, and recipe-level depletion",
  objective:
    "Give managers a weekly count and par-level view that subtracts theoretical usage from sales using existing ingredient recipes.",
  scope: [
    "count sheets by storage area",
    "theoretical vs actual variance",
    "par-level alerts",
    "manager-approved count audit and RBAC",
  ],
  acceptance: [
    "Counts reconcile to the cent against seeded recipes",
    "Variance report matches theoretical usage from sales",
    "Manager-only count approval with audit event",
    "Accessible 390 px manager UI and FR/EN copy parity",
  ],
  estimate: "2 weeks",
  owner: "Vif Pilot Lead",
  dependencies: ["Menu costing", "Ingredient recipes", "Post-pilot Gate C decision"],
} as const;

export const POST_MVP_PRIORITY_ORDER = [...POST_MVP_BACKLOG]
  .map((item) => ({ id: item.id, score: scorePostMvpItem(item) }))
  .sort((left, right) => right.score - left.score || left.id.localeCompare(right.id));
