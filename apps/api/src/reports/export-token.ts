import { createHmac, timingSafeEqual } from "node:crypto";
import { REPORT_EXPORT_TTL_SECONDS, type ReportService } from "@vif/domain";
import { REPORT_IDS, type ReportId } from "./report-documents.js";

export interface ReportExportPayload {
  typ: "report_export";
  /** Tenant id, used to bind the export to the owning tenant under RLS. */
  tid: string;
  /** Venue id. */
  vid: string;
  report: ReportId;
  from: string;
  to: string;
  service: ReportService;
  iat: number;
  exp: number;
}

export interface ReportExportTokenInput {
  tenantId: string;
  venueId: string;
  report: ReportId;
  from: string;
  to: string;
  service: ReportService;
}

function exportSecret(baseSecret: string): Buffer {
  return createHmac("sha256", baseSecret).update("vif-report-export-v1").digest();
}

function signBody(body: string, baseSecret: string): string {
  return createHmac("sha256", exportSecret(baseSecret)).update(body).digest("base64url");
}

/** Creates a tamper-resistant signed export token valid for exactly 15 minutes. */
export function createReportExportToken(
  input: ReportExportTokenInput,
  baseSecret: string,
  nowMs: number = Date.now(),
): { token: string; expiresAt: Date } {
  const iat = Math.floor(nowMs / 1000);
  const exp = iat + REPORT_EXPORT_TTL_SECONDS;
  const payload: ReportExportPayload = {
    typ: "report_export",
    tid: input.tenantId,
    vid: input.venueId,
    report: input.report,
    from: input.from,
    to: input.to,
    service: input.service,
    iat,
    exp,
  };
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return {
    token: `${body}.${signBody(body, baseSecret)}`,
    expiresAt: new Date(exp * 1000),
  };
}

/** Verifies signature, shape, report id, and expiry. Returns null for any invalid token. */
export function verifyReportExportToken(
  token: string,
  baseSecret: string,
  nowMs: number = Date.now(),
): ReportExportPayload | null {
  if (token.length < 32 || token.length > 1024) {
    return null;
  }
  const parts = token.split(".");
  if (parts.length !== 2) {
    return null;
  }
  const [body, signature] = parts as [string, string];
  if (!body || !signature) {
    return null;
  }
  const expected = Buffer.from(signBody(body, baseSecret), "utf8");
  const provided = Buffer.from(signature, "utf8");
  if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) {
    return null;
  }
  const record = parsed as Record<string, unknown>;
  if (
    record.typ !== "report_export" ||
    typeof record.tid !== "string" ||
    typeof record.vid !== "string" ||
    typeof record.report !== "string" ||
    !(REPORT_IDS as ReadonlyArray<string>).includes(record.report) ||
    typeof record.from !== "string" ||
    typeof record.to !== "string" ||
    (record.service !== "all" && record.service !== "dinner" && record.service !== "brunch") ||
    typeof record.iat !== "number" ||
    typeof record.exp !== "number"
  ) {
    return null;
  }
  if (record.exp * 1000 <= nowMs) {
    return null;
  }
  return {
    typ: "report_export",
    tid: record.tid,
    vid: record.vid,
    report: record.report as ReportId,
    from: record.from,
    to: record.to,
    service: record.service,
    iat: record.iat,
    exp: record.exp,
  };
}
