/**
 * Pilot runbook contracts shared by the documentation audit, tests, and smoke
 * checks (STEP-034). Browser-safe: no Node built-ins.
 */

export const RUNBOOK_REQUIRED_SECTIONS = [
  "Trigger",
  "Symptoms",
  "Steps",
  "Owner",
  "Escalation",
  "Rollback",
] as const;
export type RunbookRequiredSection = (typeof RUNBOOK_REQUIRED_SECTIONS)[number];

export const PILOT_RUNBOOKS = [
  {
    id: "open-service",
    code: "RB-01",
    title: "Open service",
    file: "open-service.md",
    owner: "Manager on duty",
    escalation: "Pilot lead (P1) / engineering on-call (P0)",
    fallback: true,
  },
  {
    id: "close-service",
    code: "RB-02",
    title: "Close service and reconcile",
    file: "close-service.md",
    owner: "Manager on duty / accountant",
    escalation: "Pilot lead / engineering on-call (settlement failure, P0 double charge)",
    fallback: true,
  },
  {
    id: "wan-outage",
    code: "RB-03",
    title: "WAN outage",
    file: "wan-outage.md",
    owner: "Manager on duty + Vif pilot lead",
    escalation: "Pilot lead (P1) / engineering on-call & owner (P0)",
    fallback: true,
  },
  {
    id: "hub-restart",
    code: "RB-04",
    title: "Hub restart",
    file: "hub-restart.md",
    owner: "Vif engineering on-call / pilot lead",
    escalation: "Pilot lead & engineering on-call (P1) / owner (P0)",
    fallback: true,
  },
  {
    id: "printer-failure",
    code: "RB-05",
    title: "Printer failure",
    file: "printer-failure.md",
    owner: "Kitchen lead / manager on duty",
    escalation: "Pilot lead & engineering on-call during service (P1)",
    fallback: true,
  },
  {
    id: "payment-terminal-failure",
    code: "RB-06",
    title: "Payment terminal failure",
    file: "payment-terminal-failure.md",
    owner: "Server + manager on duty / accountant",
    escalation: "Pilot lead (P1) / engineering on-call & owner (P0 double charge)",
    fallback: true,
  },
  {
    id: "pos-sync-failure",
    code: "RB-07",
    title: "Lightspeed POS sync failure",
    file: "pos-sync-failure.md",
    owner: "Manager on duty / accountant",
    escalation: "Pilot lead & engineering on-call (P1) / owner (P0 legal-bill risk)",
    fallback: true,
  },
  {
    id: "duplicate-order",
    code: "RB-08",
    title: "Duplicate order",
    file: "duplicate-order.md",
    owner: "Server / manager on duty",
    escalation: "Pilot lead & engineering on-call (P1) / owner (P0 double charge)",
    fallback: true,
  },
  {
    id: "payment-stuck-unknown",
    code: "RB-09",
    title: "Payment stuck or unknown",
    file: "payment-stuck-unknown.md",
    owner: "Server + manager on duty / accountant",
    escalation: "Pilot lead (P1) / engineering on-call & owner (P0 double charge)",
    fallback: true,
  },
  {
    id: "kds-offline",
    code: "RB-10",
    title: "KDS offline",
    file: "kds-offline.md",
    owner: "Kitchen lead + manager on duty",
    escalation: "Pilot lead & engineering on-call (P1) / owner (P0 no fallback)",
    fallback: true,
  },
  {
    id: "no-show-waitlist",
    code: "RB-11",
    title: "No-show and waitlist promotion",
    file: "no-show-waitlist.md",
    owner: "Host on duty (Camille Tremblay) / manager",
    escalation: "Pilot lead (P1 system failure) / manager for overrides",
    fallback: true,
  },
  {
    id: "86-miscommunication",
    code: "RB-12",
    title: "86 miscommunication",
    file: "86-miscommunication.md",
    owner: "Kitchen lead / chef",
    escalation: "Pilot lead & engineering on-call (P1 propagation) / P0 safety",
    fallback: true,
  },
  {
    id: "allergen-incident",
    code: "RB-13",
    title: "Allergen incident",
    file: "allergen-incident.md",
    owner: "Manager on duty + chef",
    escalation: "Emergency services + owner + pilot lead + engineering on-call (P0)",
    fallback: true,
  },
  {
    id: "guest-data-request",
    code: "RB-14",
    title: "Guest data request",
    file: "guest-data-request.md",
    owner: "Privacy Officer (Élise Bouchard) / manager",
    escalation: "Privacy Officer immediately / engineering on-call & owner (P0 breach)",
    fallback: false,
  },
  {
    id: "security-incident",
    code: "RB-15",
    title: "Security incident",
    file: "security-incident.md",
    owner: "Vif engineering on-call + Privacy Officer",
    escalation: "Engineering on-call + pilot lead + owner / Privacy Officer (P0)",
    fallback: true,
  },
  {
    id: "support-escalation",
    code: "RB-16",
    title: "Support escalation",
    file: "support-escalation.md",
    owner: "Manager on duty / Vif pilot lead",
    escalation: "Pilot lead -> engineering on-call -> backup; Privacy Officer for PII",
    fallback: true,
  },
  {
    id: "certified-pos-fallback",
    code: "RB-17",
    title: "Certified POS fallback",
    file: "certified-pos-fallback.md",
    owner: "Owner / manager on duty",
    escalation: "Pilot lead + engineering on-call (P0) / accountant for reconciliation",
    fallback: true,
  },
] as const;

export type PilotRunbookId = (typeof PILOT_RUNBOOKS)[number]["id"];
export type PilotRunbookDefinition = (typeof PILOT_RUNBOOKS)[number];

export const PILOT_RUNBOOK_IDS: ReadonlyArray<PilotRunbookId> = PILOT_RUNBOOKS.map(
  (runbook) => runbook.id,
);

export const PILOT_REQUIRED_SCENARIO_IDS = [
  "open-service",
  "close-service",
  "wan-outage",
  "hub-restart",
  "printer-failure",
  "payment-terminal-failure",
  "pos-sync-failure",
  "duplicate-order",
  "payment-stuck-unknown",
  "kds-offline",
  "no-show-waitlist",
  "86-miscommunication",
  "allergen-incident",
  "guest-data-request",
  "security-incident",
  "support-escalation",
] as const;
export type PilotRequiredScenarioId = (typeof PILOT_REQUIRED_SCENARIO_IDS)[number];

export function isPilotRunbookId(value: unknown): value is PilotRunbookId {
  return typeof value === "string" && PILOT_RUNBOOKS.some((runbook) => runbook.id === value);
}

export function findPilotRunbook(id: PilotRunbookId): PilotRunbookDefinition {
  const runbook = PILOT_RUNBOOKS.find((entry) => entry.id === id);
  if (!runbook) {
    throw new RangeError(`Unknown runbook id: ${id}`);
  }
  return runbook;
}

export interface OnCallContact {
  id: string;
  name: string;
  role: string;
  organization: "vif" | "maison_orme";
  email: string;
  phone: string;
  hours: string;
}

export const PILOT_ONCALL_CONTACTS: ReadonlyArray<OnCallContact> = [
  {
    id: "pilot-lead",
    name: "Vif Pilot Lead",
    role: "Pilot lead / incident commander",
    organization: "vif",
    email: "pilot-lead@vif.example",
    phone: "514-555-0101",
    hours:
      "Tue-Sun 16:00-00:00 ET + brunch Sat-Sun 09:30-14:30 ET; on-site go-live + first 3 live services",
  },
  {
    id: "engineering-oncall",
    name: "Vif Engineering On-Call",
    role: "Engineering on-call (primary)",
    organization: "vif",
    email: "oncall@vif.example",
    phone: "514-555-0102",
    hours: "24/7 paging for confirmed P0; P1 during service hours; P2 next business day",
  },
  {
    id: "engineering-backup",
    name: "Vif Engineering On-Call Back-Up",
    role: "Engineering on-call (backup)",
    organization: "vif",
    email: "oncall-backup@vif.example",
    phone: "514-555-0103",
    hours: "Escalate if primary does not answer within 5 minutes; 24/7 for P0",
  },
  {
    id: "support-inbox",
    name: "Vif Support",
    role: "Non-urgent support inbox",
    organization: "vif",
    email: "soutien@vif.example",
    phone: "514-555-0104",
    hours: "Mon-Fri 09:00-17:00 ET; response next business day",
  },
  {
    id: "restaurant-owner",
    name: "Élise Bouchard",
    role: "Owner / incident owner / Privacy Officer",
    organization: "maison_orme",
    email: "elise@maison-orme.example",
    phone: "514-555-0110",
    hours: "Service hours Tue-Sun; on call for P0/P1",
  },
  {
    id: "floor-lead",
    name: "Camille Tremblay",
    role: "Host / pilot champion",
    organization: "maison_orme",
    email: "camille@maison-orme.example",
    phone: "514-555-0111",
    hours: "Service hours Tue-Sun (dinner + brunch)",
  },
  {
    id: "kitchen-lead",
    name: "Marc-Antoine Roy",
    role: "Chef / kitchen lead",
    organization: "maison_orme",
    email: "marc-antoine.roy@maison-orme.example",
    phone: "514-555-0112",
    hours: "Service hours Tue-Sun (dinner + brunch)",
  },
  {
    id: "privacy-officer",
    name: "Élise Bouchard",
    role: "Privacy Officer",
    organization: "maison_orme",
    email: "confidentialite@maison-orme.example",
    phone: "514-555-0110",
    hours: "Immediate for suspected breach; otherwise next business day",
  },
];

export const PILOT_SUPPORT_HOURS = {
  timeZone: "America/Toronto",
  onSite:
    "On-site go-live service + first 3 live services: dinner 15:30-23:30 ET, brunch 09:30-14:30 ET",
  chat: "WhatsApp/Slack pilot support: Tue-Sun 16:00-00:00 ET + Sat-Sun 09:30-14:30 ET brunch",
  phoneP0:
    "Phone P0 line: service hours Tue-Sun 16:00-00:00 ET + brunch 09:30-14:30 ET; engineering on-call 24/7 for confirmed P0",
  email: "Non-urgent email: Mon-Fri 09:00-17:00 ET; response next business day",
  afterHours:
    "After hours: P0 call on-call phone then backup after 5 min unanswered; P1/P2 wait for next service window/business day",
  handoff: "Daily 15-minute standup during pilot; P0/P1 incident log and post-mortem within 24 h",
} as const;

export const ESCALATION_SEVERITIES = [
  {
    id: "P0",
    label: "P0 - Critical",
    response: "5 min phone page; 24/7",
    examples:
      "Service down, payments unusable, lost/double-charged order, data breach, allergen emergency",
  },
  {
    id: "P1",
    label: "P1 - High",
    response: "15 min during service hours",
    examples:
      "Sync backlog/DLQ, KDS offline during service, hub offline, payment failure spike, POS sync failure",
  },
  {
    id: "P2",
    label: "P2 - Normal",
    response: "Next business day",
    examples: "Single declined payment, non-service degradation, documentation/policy question",
  },
] as const;

export const CERTIFIED_POS_FALLBACK = {
  primary: "Lightspeed Restaurant K-Series (certified Quebec SRS/POS assumed for pilot)",
  secondary: "Auphan or Maitre'D certified POS",
  lastResort: "Manual check opening in the certified POS",
  rule: "Vif never presents a receipt, bill, or invoice as a legal Quebec bill; the certified POS/SRS issues the legal bill and handles WEB-SRM transmission.",
  reconciliation:
    "Reconcile Vif/certified POS/Moneris totals within $0.01 per service before closing the incident.",
} as const;

export interface RunbookDocumentEvaluation {
  ok: boolean;
  missingSections: RunbookRequiredSection[];
  stepCount: number;
  emptySections: RunbookRequiredSection[];
}

function normalizeHeading(value: string): string {
  return value.trim().toLowerCase();
}

/**
 * Pure structural validation used by the runbook audit script and tests:
 * every runbook needs Trigger, Symptoms, Steps, Owner, Escalation, and Rollback
 * sections with content, and at least three numbered steps.
 */
export function evaluateRunbookDocument(markdown: string): RunbookDocumentEvaluation {
  const sections = new Map<string, string[]>();
  let current: string | null = null;
  for (const line of markdown.split(/\r?\n/)) {
    const heading = /^##\s+(.+?)\s*$/.exec(line);
    if (heading) {
      current = normalizeHeading(heading[1] ?? "");
      if (!sections.has(current)) {
        sections.set(current, []);
      }
      continue;
    }
    if (current) {
      sections.get(current)?.push(line);
    }
  }
  const missingSections: RunbookRequiredSection[] = [];
  const emptySections: RunbookRequiredSection[] = [];
  for (const section of RUNBOOK_REQUIRED_SECTIONS) {
    const content = sections.get(normalizeHeading(section));
    if (!content) {
      missingSections.push(section);
      continue;
    }
    if (content.join("\n").trim().length === 0) {
      emptySections.push(section);
    }
  }
  const stepsContent = (sections.get(normalizeHeading("Steps")) ?? []).join("\n");
  const stepCount = stepsContent
    .split(/\r?\n/)
    .filter((line) => /^\s*\d+\.\s+\S/.test(line)).length;
  return {
    ok: missingSections.length === 0 && emptySections.length === 0 && stepCount >= 3,
    missingSections,
    emptySections,
    stepCount,
  };
}
