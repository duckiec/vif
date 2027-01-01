import {
  type AlertEvaluationResult,
  type ObservabilityOverview,
  type PublicStatus,
  parseAlertEvaluationResult,
  parseObservabilityOverview,
  parsePublicStatus,
} from "./model";

export class ObservabilityApiError extends Error {
  readonly status: number;
  readonly code: string | null;

  constructor(status: number, code: string | null, message: string) {
    super(message);
    this.name = "ObservabilityApiError";
    this.status = status;
    this.code = code;
  }
}

async function requestJson<T>(
  path: string,
  options: { method?: string; signal?: AbortSignal } = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: options.method ?? "GET",
      cache: "no-store",
      credentials: "same-origin",
      ...(options.signal ? { signal: options.signal } : {}),
    });
  } catch (error) {
    if (options.signal?.aborted) {
      throw error;
    }
    throw new ObservabilityApiError(503, "unreachable", "The Vif API did not respond.");
  }
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  if (!response.ok) {
    const code =
      typeof body === "object" && body !== null && "code" in body && typeof body.code === "string"
        ? body.code
        : null;
    throw new ObservabilityApiError(response.status, code, "Observability request failed.");
  }
  return body as T;
}

function basePath(venueId: string): string {
  return `/api/venues/${encodeURIComponent(venueId)}/observability`;
}

export async function fetchOverview(
  venueId: string,
  signal?: AbortSignal,
): Promise<ObservabilityOverview> {
  const body = await requestJson<unknown>(`${basePath(venueId)}/overview`, {
    ...(signal ? { signal } : {}),
  });
  const parsed = parseObservabilityOverview(body);
  if (!parsed) {
    throw new ObservabilityApiError(502, "invalid_response", "Invalid observability overview.");
  }
  return parsed;
}

export async function evaluateObservabilityAlerts(
  venueId: string,
  signal?: AbortSignal,
): Promise<AlertEvaluationResult> {
  const body = await requestJson<unknown>(`${basePath(venueId)}/alerts/evaluate`, {
    method: "POST",
    ...(signal ? { signal } : {}),
  });
  const parsed = parseAlertEvaluationResult(body);
  if (!parsed) {
    throw new ObservabilityApiError(502, "invalid_response", "Invalid alert evaluation.");
  }
  return parsed;
}

export async function fetchPublicStatus(signal?: AbortSignal): Promise<PublicStatus> {
  const body = await requestJson<unknown>("/api/public/status", {
    ...(signal ? { signal } : {}),
  });
  const parsed = parsePublicStatus(body);
  if (!parsed) {
    throw new ObservabilityApiError(502, "invalid_response", "Invalid public status.");
  }
  return parsed;
}

export async function downloadDiagnostics(venueId: string): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`${basePath(venueId)}/diagnostics`, {
      cache: "no-store",
      credentials: "same-origin",
    });
  } catch {
    throw new ObservabilityApiError(503, "unreachable", "The Vif API did not respond.");
  }
  if (!response.ok) {
    throw new ObservabilityApiError(response.status, null, "Diagnostics export failed.");
  }
  const blob = await response.blob();
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = `vif-diagnostics-${venueId}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(href);
}
