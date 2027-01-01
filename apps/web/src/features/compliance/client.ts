import type { ComplianceRetentionResult, ComplianceStatus } from "@/features/compliance/model";

export class ComplianceApiError extends Error {
  readonly status: number;
  readonly code: string | null;

  constructor(status: number, code: string | null, message: string) {
    super(message);
    this.name = "ComplianceApiError";
    this.status = status;
    this.code = code;
  }
}

async function requestJson<T>(
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: options.method ?? "GET",
      headers: {
        accept: "application/json",
        ...(options.body !== undefined ? { "content-type": "application/json" } : {}),
      },
      cache: "no-store",
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    });
  } catch {
    throw new ComplianceApiError(0, "network", "Network request failed.");
  }
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  if (!response.ok) {
    const record = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
    const code = typeof record.code === "string" ? record.code : null;
    const detail = typeof record.detail === "string" ? record.detail : "Request failed.";
    throw new ComplianceApiError(response.status, code, detail);
  }
  return body as T;
}

export function fetchComplianceStatus(tenantId: string): Promise<ComplianceStatus> {
  return requestJson<ComplianceStatus>(`/api/tenants/${encodeURIComponent(tenantId)}/compliance`);
}

export function runRetention(
  tenantId: string,
  input: { dryRun?: boolean; asOf?: string } = {},
): Promise<ComplianceRetentionResult> {
  return requestJson<ComplianceRetentionResult>(
    `/api/tenants/${encodeURIComponent(tenantId)}/compliance/retention/run`,
    { method: "POST", body: input },
  );
}
