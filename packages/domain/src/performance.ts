/**
 * Performance budgets and measurement helpers shared by the performance
 * audit script, web bundle checks, and tests (STEP-031, AT-PERF-01..08).
 * Browser-safe: no Node built-ins.
 */

export const PERFORMANCE_BUDGETS = {
  routeBundleGzipKb: 250,
  fontGzipKb: 120,
  lighthousePerformance: 90,
  apiP95Ms: 300,
  apiErrorRate: 0.001,
  orderToKdsP95Ms: 2000,
  realtimeFanoutP95Ms: 300,
  reportQueryP95Ms: 1000,
  publicBooking4gCompletionMs: 45_000,
  publicBookingConfirmationMs: 2000,
  hostBoardInteractiveMs: 2000,
} as const;

export const LIGHTHOUSE_KEY_ROUTE_IDS = [
  "login",
  "privacy",
  "booking",
  "qr_menu",
  "dashboard",
] as const;
export type LighthouseKeyRouteId = (typeof LIGHTHOUSE_KEY_ROUTE_IDS)[number];

export const PERFORMANCE_LOAD_SCENARIOS = [
  "api_mixed",
  "order_to_kds",
  "reports",
  "bundle",
  "lighthouse",
] as const;
export type PerformanceLoadScenario = (typeof PERFORMANCE_LOAD_SCENARIOS)[number];

export const API_LOAD_PROFILE = {
  targetRps: 100,
  durationSeconds: 5,
  concurrency: 16,
  warmupRequests: 100,
  maxErrorRate: PERFORMANCE_BUDGETS.apiErrorRate,
  p95BudgetMs: PERFORMANCE_BUDGETS.apiP95Ms,
} as const;

export const ORDER_TO_KDS_PROFILE = {
  iterations: 10,
  p95BudgetMs: PERFORMANCE_BUDGETS.orderToKdsP95Ms,
} as const;

export const REPORT_QUERY_PROFILE = {
  iterations: 5,
  p95BudgetMs: PERFORMANCE_BUDGETS.reportQueryP95Ms,
} as const;

/** Nearest-rank percentile on a pre-sorted or unsorted sample array. */
export function percentile(samples: ReadonlyArray<number>, ratio: number): number {
  if (samples.length === 0) {
    return 0;
  }
  const sorted = [...samples].sort((left, right) => left - right);
  const clamped = Math.min(1, Math.max(0, ratio));
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(clamped * sorted.length) - 1));
  return sorted[index] ?? 0;
}

export function meetsLatencyBudget(samples: ReadonlyArray<number>, budgetMs: number): boolean {
  return samples.length > 0 && percentile(samples, 0.95) <= budgetMs;
}

export function errorRate(failed: number, total: number): number {
  return total <= 0 ? 0 : failed / total;
}

export function meetsErrorRateBudget(
  failed: number,
  total: number,
  maxRate: number = PERFORMANCE_BUDGETS.apiErrorRate,
): boolean {
  return total > 0 && errorRate(failed, total) <= maxRate;
}

/** Converts a byte count to kibibytes rounded to one decimal for budget reports. */
export function bytesToKb(bytes: number): number {
  return Math.round((bytes / 1024) * 10) / 10;
}

export function withinBundleBudget(bytes: number, budgetKb: number): boolean {
  return bytes <= budgetKb * 1024;
}
