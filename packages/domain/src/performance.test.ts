import { describe, expect, it } from "vitest";
import {
  API_LOAD_PROFILE,
  bytesToKb,
  errorRate,
  LIGHTHOUSE_KEY_ROUTE_IDS,
  meetsErrorRateBudget,
  meetsLatencyBudget,
  ORDER_TO_KDS_PROFILE,
  PERFORMANCE_BUDGETS,
  PERFORMANCE_LOAD_SCENARIOS,
  percentile,
  REPORT_QUERY_PROFILE,
  withinBundleBudget,
} from "./performance.js";

describe("performance budgets and measurement helpers", () => {
  it("encodes the STEP-031 acceptance budgets", () => {
    expect(PERFORMANCE_BUDGETS).toMatchObject({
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
    });
    expect(API_LOAD_PROFILE).toMatchObject({ targetRps: 100, concurrency: 16 });
    expect(ORDER_TO_KDS_PROFILE.p95BudgetMs).toBe(2000);
    expect(REPORT_QUERY_PROFILE.p95BudgetMs).toBe(1000);
    expect(LIGHTHOUSE_KEY_ROUTE_IDS).toContain("login");
    expect(LIGHTHOUSE_KEY_ROUTE_IDS).toContain("dashboard");
    expect(PERFORMANCE_LOAD_SCENARIOS).toContain("api_mixed");
    expect(PERFORMANCE_LOAD_SCENARIOS).toContain("order_to_kds");
  });

  it("computes nearest-rank percentiles and latency budgets", () => {
    expect(percentile([], 0.95)).toBe(0);
    expect(percentile([10, 20, 30, 40, 50], 0.5)).toBe(30);
    expect(percentile([50, 10, 40, 20, 30], 0.95)).toBe(50);
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.95)).toBe(10);
    expect(meetsLatencyBudget([100, 200, 299], 300)).toBe(true);
    expect(meetsLatencyBudget([100, 200, 301], 300)).toBe(false);
    expect(meetsLatencyBudget([], 300)).toBe(false);
  });

  it("evaluates API error-rate and bundle/font budgets", () => {
    expect(errorRate(0, 500)).toBe(0);
    expect(errorRate(1, 500)).toBe(0.002);
    expect(meetsErrorRateBudget(0, 500)).toBe(true);
    expect(meetsErrorRateBudget(1, 500)).toBe(false);
    expect(meetsErrorRateBudget(0, 0)).toBe(false);
    expect(bytesToKb(1024)).toBe(1);
    expect(withinBundleBudget(250 * 1024, 250)).toBe(true);
    expect(withinBundleBudget(250 * 1024 + 1, 250)).toBe(false);
  });
});
