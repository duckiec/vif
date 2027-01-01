import type { TrainingResetResult, TrainingStatus } from "./model";

export class TrainingApiError extends Error {
  readonly status: number;
  readonly code: string | null;
  readonly fieldCode: string | null;
  readonly detail: string | null;

  constructor(status: number, body: { code?: unknown; detail?: unknown; errors?: unknown } = {}) {
    const detail = typeof body.detail === "string" ? body.detail : null;
    const code = typeof body.code === "string" ? body.code : null;
    let fieldCode: string | null = null;
    if (Array.isArray(body.errors)) {
      const first = body.errors[0] as { code?: unknown } | undefined;
      if (typeof first?.code === "string") {
        fieldCode = first.code;
      }
    }
    super(detail ?? code ?? `training_request_failed_${status}`);
    this.name = "TrainingApiError";
    this.status = status;
    this.code = code;
    this.fieldCode = fieldCode;
    this.detail = detail;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function requestJson(
  path: string,
  options: { method?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<unknown> {
  const headers: Record<string, string> = { accept: "application/json" };
  if (options.body !== undefined) {
    headers["content-type"] = "application/json";
  }
  let response: Response;
  try {
    response = await fetch(path, {
      method: options.method ?? "GET",
      headers,
      cache: "no-store",
      credentials: "same-origin",
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    });
  } catch {
    throw new TrainingApiError(0, { code: "network", detail: "Network request failed." });
  }
  if (!response.ok) {
    let body: Record<string, unknown> = {};
    try {
      const parsed: unknown = await response.json();
      if (isRecord(parsed)) {
        body = parsed;
      }
    } catch {
      body = {};
    }
    throw new TrainingApiError(response.status, body);
  }
  return response.json();
}

export function trainingApiPath(venueId: string): string {
  return `/api/venues/${encodeURIComponent(venueId)}/training`;
}

export async function fetchTrainingStatus(
  venueId: string,
  signal?: AbortSignal,
): Promise<TrainingStatus> {
  const body = await requestJson(trainingApiPath(venueId), {
    ...(signal ? { signal } : {}),
  });
  if (!isRecord(body) || typeof body.venueId !== "string") {
    throw new TrainingApiError(502, {
      code: "invalid_response",
      detail: "Invalid training status.",
    });
  }
  return body as unknown as TrainingStatus;
}

export async function resetTrainingDemo(venueId: string): Promise<TrainingResetResult> {
  const body = await requestJson(`${trainingApiPath(venueId)}/reset`, {
    method: "POST",
    body: {},
  });
  if (!isRecord(body) || typeof body.venueId !== "string") {
    throw new TrainingApiError(502, {
      code: "invalid_response",
      detail: "Invalid reset response.",
    });
  }
  return body as unknown as TrainingResetResult;
}
