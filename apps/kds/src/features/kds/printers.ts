import type { KdsPrinterAlert, KdsPrinterInfo, KdsPrinterSummary } from "./types";

/**
 * Pure hub printer-status parsing and label mapping for the KDS fallback strip
 * (STEP-021). The KDS polls the LAN Venue Hub `/print/status` endpoint and
 * falls back silently when the hub is not reachable.
 */

export const KDS_HUB_URL_FALLBACK = "http://hub.local:4000";

export function kdsHubBaseUrl(): string {
  let configured: string | undefined;
  try {
    configured =
      import.meta.env.VITE_PUBLIC_HUB_URL?.trim() ?? import.meta.env.VITE_HUB_URL?.trim();
  } catch {
    configured = undefined;
  }
  const base = configured && configured.length > 0 ? configured : KDS_HUB_URL_FALLBACK;
  return base.replace(/\/+$/, "");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function parsePrinterStatus(value: unknown): "ok" | "degraded" | "offline" {
  return value === "degraded" || value === "offline" ? value : "ok";
}

function parsePrinterInfo(value: unknown): KdsPrinterInfo | null {
  if (!isRecord(value)) {
    return null;
  }
  const id = stringOrNull(value.id) ?? stringOrNull(value.printerId);
  if (!id) {
    return null;
  }
  const health = isRecord(value.health) ? value.health : value;
  const online = health.online === undefined ? value.online !== false : health.online === true;
  return {
    id,
    name: stringOrNull(value.name) ?? id,
    vendor: stringOrNull(health.vendor) ?? stringOrNull(value.vendor) ?? "epson",
    mode: stringOrNull(health.mode) ?? stringOrNull(value.mode) ?? "sandbox",
    station: stringOrNull(value.station) ?? stringOrNull(health.station),
    online,
    status: parsePrinterStatus(health.status ?? value.status),
    queueDepth: numberOr(health.queueDepth, 0),
    printed: numberOr(health.printed, 0),
    failed: numberOr(health.failed, 0),
    dlq: numberOr(health.dlq, 0),
    lastError: stringOrNull(health.lastError) ?? stringOrNull(value.lastError),
  };
}

function parseAlert(value: unknown, index: number): KdsPrinterAlert | null {
  if (!isRecord(value)) {
    return null;
  }
  const severity = value.severity === "critical" ? "critical" : "warning";
  const code = stringOrNull(value.code) ?? "print_alert";
  return {
    id: stringOrNull(value.id) ?? stringOrNull(value.alertId) ?? `alert_${index}`,
    severity,
    code,
    printerId: stringOrNull(value.printerId),
    printerName: stringOrNull(value.printerName),
    station: stringOrNull(value.station),
    jobId: stringOrNull(value.jobId),
    attempts: typeof value.attempts === "number" ? value.attempts : null,
    nextAttemptAt: stringOrNull(value.nextAttemptAt),
    error: stringOrNull(value.error),
  };
}

export function parseHubPrintStatus(value: unknown): KdsPrinterSummary | null {
  if (!isRecord(value)) {
    return null;
  }
  const printers: KdsPrinterInfo[] = [];
  if (Array.isArray(value.printers)) {
    for (const entry of value.printers) {
      const parsed = parsePrinterInfo(entry);
      if (parsed) {
        printers.push(parsed);
      }
    }
  } else if (value.printer && isRecord(value.printer)) {
    const parsed = parsePrinterInfo(value.printer);
    if (parsed) {
      printers.push(parsed);
    }
  }
  if (printers.length === 0 && !isRecord(value.printer) && !Array.isArray(value.printers)) {
    return null;
  }
  const alerts: KdsPrinterAlert[] = [];
  if (Array.isArray(value.alerts)) {
    for (const [index, entry] of value.alerts.entries()) {
      const parsed = parseAlert(entry, index);
      if (parsed) {
        alerts.push(parsed);
      }
    }
  }
  const anyOnline = printers.some((printer) => printer.online);
  const degraded =
    alerts.length > 0 || printers.some((printer) => !printer.online || printer.status !== "ok");
  const overall: KdsPrinterSummary["overall"] =
    printers.length > 0 && !anyOnline ? "offline" : degraded ? "degraded" : "ok";
  return {
    available: true,
    overall,
    printers,
    alerts,
    fallbackActive:
      alerts.length > 0 ||
      printers.some(
        (printer) =>
          !printer.online || printer.status === "offline" || printer.status === "degraded",
      ),
    updatedAt: stringOrNull(value.serverTime) ?? stringOrNull(value.timestamp),
  };
}

export function printerSummaryLabelKey(
  summary: Pick<KdsPrinterSummary, "overall">,
): "kds.printerOk" | "kds.printerWarning" | "kds.printerOffline" {
  if (summary.overall === "offline") {
    return "kds.printerOffline";
  }
  if (summary.overall === "degraded") {
    return "kds.printerWarning";
  }
  return "kds.printerOk";
}

export function printerAlertLabelKey(
  alert: Pick<KdsPrinterAlert, "code" | "severity">,
): "kds.printerOffline" | "kds.printerWarning" {
  return alert.code === "printer_offline" || alert.severity === "critical"
    ? "kds.printerOffline"
    : "kds.printerWarning";
}
