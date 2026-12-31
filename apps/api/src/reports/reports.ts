import { isValidDateIso, REPORT_RANGE_MAX_DAYS, reportRangeDayCount } from "@vif/domain";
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

function validateRange(
  value: { from?: string | undefined; to?: string | undefined },
  context: z.RefinementCtx,
): void {
  if (value.from && value.to) {
    const days = reportRangeDayCount(value.from, value.to);
    if (days === null || days < 1) {
      context.addIssue({
        code: "custom",
        path: ["from"],
        message: "from must be on or before to.",
      });
    } else if (days > REPORT_RANGE_MAX_DAYS) {
      context.addIssue({
        code: "custom",
        path: ["to"],
        message: `Date range must not exceed ${REPORT_RANGE_MAX_DAYS} days.`,
      });
    }
  }
}

/** Range query shared by every v2 report JSON endpoint. */
export const reportQuerySchema = z
  .object({
    from: dateField.optional(),
    to: dateField.optional(),
    service: z.enum(REPORT_SERVICES).default("all"),
  })
  .strict()
  .superRefine(validateRange);

export type ReportQuery = z.infer<typeof reportQuerySchema>;

/** Export creation body mirrors the report query so the signed CSV matches the screen. */
export const reportExportSchema = z
  .object({
    from: dateField,
    to: dateField,
    service: z.enum(REPORT_SERVICES).default("all"),
  })
  .strict()
  .superRefine(validateRange);

export type ReportExportInput = z.infer<typeof reportExportSchema>;

export interface ReportExportResponse {
  export: {
    report: string;
    filename: string;
    token: string;
    url: string;
    expiresAt: string;
    expiresInSeconds: number;
  };
}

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
