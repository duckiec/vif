import { type LightspeedStatus, parseLightspeedStatus } from "./model";

export class LightspeedApiError extends Error {
  readonly status: number;
  readonly code: string | null;
  readonly detail: string | null;

  constructor(status: number, body: { code?: unknown; detail?: unknown } = {}) {
    const detail = typeof body.detail === "string" ? body.detail : null;
    const code = typeof body.code === "string" ? body.code : null;
    super(detail ?? code ?? `lightspeed_request_failed_${status}`);
    this.name = "LightspeedApiError";
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function requestStatus(
  venueId: string,
  suffix: string,
  options: { method?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<LightspeedStatus> {
  const headers: Record<string, string> = { accept: "application/json" };
  if (options.body !== undefined) {
    headers["content-type"] = "application/json";
  }
  let response: Response;
  try {
    response = await fetch(
      `/api/venues/${encodeURIComponent(venueId)}/integrations/lightspeed${suffix}`,
      {
        method: options.method ?? "GET",
        headers,
        cache: "no-store",
        credentials: "same-origin",
        ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
        ...(options.signal ? { signal: options.signal } : {}),
      },
    );
  } catch (error) {
    if (options.signal?.aborted) {
      throw error;
    }
    throw new LightspeedApiError(0, { code: "network", detail: "Network request failed." });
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
    throw new LightspeedApiError(response.status, body);
  }
  const parsed = parseLightspeedStatus(await response.json());
  if (!parsed) {
    throw new LightspeedApiError(502, {
      code: "invalid_response",
      detail: "Invalid Lightspeed status.",
    });
  }
  return parsed;
}

export function fetchLightspeedStatus(
  venueId: string,
  signal?: AbortSignal,
): Promise<LightspeedStatus> {
  return requestStatus(venueId, "/status", { ...(signal ? { signal } : {}) });
}

export function connectLightspeed(
  venueId: string,
  input: { authorizationCode?: string } = {},
): Promise<LightspeedStatus> {
  return requestStatus(venueId, "/connect", {
    method: "POST",
    body: { authorizationCode: input.authorizationCode ?? "sandbox-ui-connect" },
  });
}

export function disconnectLightspeed(venueId: string): Promise<LightspeedStatus> {
  return requestStatus(venueId, "/disconnect", { method: "POST" });
}

export function syncLightspeed(
  venueId: string,
  input: { scopes?: Array<"menu" | "tables" | "sales" | "jobs">; date?: string } = {},
): Promise<LightspeedStatus> {
  return requestStatus(venueId, "/sync", {
    method: "POST",
    body: input,
  });
}

export function retryLightspeed(
  venueId: string,
  input: { jobId?: string } = {},
): Promise<LightspeedStatus> {
  return requestStatus(venueId, "/retry", {
    method: "POST",
    body: input,
  });
}
