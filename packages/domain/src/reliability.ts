/**
 * Reliability contracts shared by chaos drills, restore drills, docs, and
 * tests (STEP-032). Browser-safe: no Node built-ins.
 */

/** Technical targets from PLAN.md 1.5 plus restore/outage gates. */
export const RELIABILITY_TARGETS = {
  uptime: 0.999,
  syncSuccess: 0.999,
  apiP95Ms: 300,
  orderToKdsP95Ms: 2000,
  lostOrders: 0,
  reconciliationVarianceCents: 1,
  wanOutageMinutes: 30,
  rpoMinutes: 5,
  rtoMinutes: 60,
} as const;

export const ERROR_BUDGET_POLICY = {
  windowDays: 30,
  windowMinutes: 30 * 24 * 60,
  availabilityTarget: RELIABILITY_TARGETS.uptime,
  warningRemainingFraction: 0.25,
  criticalRemainingFraction: 0.1,
} as const;

export const BACKUP_POLICY = {
  pitrDays: 35,
  monthlyArchivesMonths: 12,
  rpoMinutes: RELIABILITY_TARGETS.rpoMinutes,
  rtoMinutes: RELIABILITY_TARGETS.rtoMinutes,
  drillCadence: "monthly",
} as const;

export const CHAOS_SCENARIO_IDS = [
  "AT-CHAOS-01",
  "AT-CHAOS-02",
  "AT-CHAOS-03",
  "AT-CHAOS-04",
  "AT-CHAOS-05",
  "AT-CHAOS-06",
  "AT-CHAOS-07",
  "AT-CHAOS-08",
  "AT-CHAOS-09",
  "AT-CHAOS-10",
] as const;
export type ChaosScenarioId = (typeof CHAOS_SCENARIO_IDS)[number];

export type ErrorBudgetStatus = "healthy" | "warning" | "critical" | "exhausted" | "breached";

export interface ErrorBudgetInput {
  totalEvents: number;
  failedEvents: number;
  /** Defaults to the 99.9 % availability target; pass syncSuccess for sync SLI. */
  target?: number;
  /** Defaults to the 30-day policy window. */
  windowMinutes?: number;
}

export interface ErrorBudgetEvaluation {
  availability: number;
  errorRate: number;
  allowedFailureEvents: number;
  consumedFraction: number;
  remainingFraction: number;
  burnRate: number;
  allowedDowntimeMinutes: number;
  status: ErrorBudgetStatus;
  meetsSlo: boolean;
}

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

/**
 * Evaluates an availability SLI against its error budget. `consumedFraction`
 * is failed events divided by the allowed failure events for the target;
 * remaining <=25 % warns, <=10 % is critical, 100 % is exhausted and going
 * over the budget or below the target is breached.
 */
export function evaluateErrorBudget(input: ErrorBudgetInput): ErrorBudgetEvaluation {
  const totalEvents = Math.max(0, Math.trunc(input.totalEvents));
  const failedEvents = Math.min(totalEvents, Math.max(0, Math.trunc(input.failedEvents)));
  const target =
    input.target === undefined || !Number.isFinite(input.target) || input.target <= 0
      ? RELIABILITY_TARGETS.uptime
      : Math.min(1, input.target);
  const windowMinutes =
    input.windowMinutes === undefined || input.windowMinutes <= 0
      ? ERROR_BUDGET_POLICY.windowMinutes
      : input.windowMinutes;
  const errorBudget = 1 - target;
  const availability = totalEvents === 0 ? 1 : (totalEvents - failedEvents) / totalEvents;
  const errorRate = totalEvents === 0 ? 0 : failedEvents / totalEvents;
  const allowedFailureEvents = totalEvents * errorBudget;
  const consumedFraction =
    allowedFailureEvents === 0
      ? failedEvents === 0
        ? 0
        : Number.POSITIVE_INFINITY
      : failedEvents / allowedFailureEvents;
  const remainingFraction = Math.max(0, 1 - consumedFraction);
  const burnRate =
    errorBudget === 0
      ? failedEvents === 0
        ? 0
        : Number.POSITIVE_INFINITY
      : errorRate / errorBudget;
  const allowedDowntimeMinutes = windowMinutes * errorBudget;
  const meetsSlo = availability + 1e-12 >= target;

  let status: ErrorBudgetStatus;
  if (!meetsSlo || consumedFraction > 1 + 1e-9) {
    status = "breached";
  } else if (consumedFraction >= 1 - 1e-9) {
    status = "exhausted";
  } else if (remainingFraction <= ERROR_BUDGET_POLICY.criticalRemainingFraction) {
    status = "critical";
  } else if (remainingFraction <= ERROR_BUDGET_POLICY.warningRemainingFraction) {
    status = "warning";
  } else {
    status = "healthy";
  }

  return {
    availability: round6(availability),
    errorRate: round6(errorRate),
    allowedFailureEvents: round6(allowedFailureEvents),
    consumedFraction: Number.isFinite(consumedFraction)
      ? round6(consumedFraction)
      : consumedFraction,
    remainingFraction: Number.isFinite(remainingFraction) ? round6(remainingFraction) : 0,
    burnRate: Number.isFinite(burnRate) ? round6(burnRate) : burnRate,
    allowedDowntimeMinutes: Math.round(allowedDowntimeMinutes * 100) / 100,
    status,
    meetsSlo,
  };
}

export interface RestoreDrillInput {
  backupAt: string | number | Date;
  incidentAt: string | number | Date;
  restoreFinishedAt: string | number | Date;
  verified: boolean;
}

export interface RestoreDrillEvaluation {
  rpoMinutes: number;
  rtoMinutes: number;
  meetsRpo: boolean;
  meetsRto: boolean;
  verified: boolean;
  passed: boolean;
}

function toMillis(value: string | number | Date, label: string): number {
  const millis = value instanceof Date ? value.getTime() : new Date(value).getTime();
  if (!Number.isFinite(millis)) {
    throw new RangeError(`${label} must be a valid date.`);
  }
  return millis;
}

/** RPO = incident time minus backup time; RTO = restore finish minus incident. */
export function evaluateRestoreDrill(input: RestoreDrillInput): RestoreDrillEvaluation {
  const backup = toMillis(input.backupAt, "backupAt");
  const incident = toMillis(input.incidentAt, "incidentAt");
  const restored = toMillis(input.restoreFinishedAt, "restoreFinishedAt");
  const rpoMinutes = Math.max(0, incident - backup) / 60_000;
  const rtoMinutes = Math.max(0, restored - incident) / 60_000;
  const meetsRpo = rpoMinutes <= RELIABILITY_TARGETS.rpoMinutes;
  const meetsRto = rtoMinutes <= RELIABILITY_TARGETS.rtoMinutes;
  const verified = Boolean(input.verified);
  return {
    rpoMinutes: Math.round(rpoMinutes * 100) / 100,
    rtoMinutes: Math.round(rtoMinutes * 100) / 100,
    meetsRpo,
    meetsRto,
    verified,
    passed: meetsRpo && meetsRto && verified,
  };
}
