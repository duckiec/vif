import { isValidDateIso } from "@vif/domain";
import { z } from "zod";

const dateField = z.string().trim().refine(isValidDateIso, "Use a valid YYYY-MM-DD date.");

export const REPORT_SERVICES = ["all", "dinner", "brunch"] as const;
export const REPORT_COMPARE_MODES = ["previous", "none"] as const;
export const REPORT_FORMATS = ["json", "csv"] as const;
export const REPORT_CSV_SECTIONS = ["kpis", "covers", "turns", "sales-mix", "waitlist"] as const;
export const REPORT_KPI_METRICS = ["covers", "check_average", "turn_time", "revpash"] as const;

export type ReportCsvSection = (typeof REPORT_CSV_SECTIONS)[number];
export type ReportKpiMetric = (typeof REPORT_KPI_METRICS)[number];

export const reportSummaryQuerySchema = z
  .object({
    date: dateField.optional(),
    service: z.enum(REPORT_SERVICES).default("all"),
    compare: z.enum(REPORT_COMPARE_MODES).default("previous"),
    format: z.enum(REPORT_FORMATS).default("json"),
    section: z.enum(REPORT_CSV_SECTIONS).default("kpis"),
    metric: z.enum(REPORT_KPI_METRICS).optional(),
  })
  .strict();

export type ReportSummaryQuery = z.infer<typeof reportSummaryQuerySchema>;

export interface ReportCsvResult {
  format: "csv";
  filename: string;
  content: string;
}

export function isReportCsvResult(value: unknown): value is ReportCsvResult {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    record.format === "csv" &&
    typeof record.filename === "string" &&
    typeof record.content === "string"
  );
}
