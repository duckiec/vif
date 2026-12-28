import { apiBaseUrl, HostApiError } from "../host/api";
import {
  parseTabletSyncPushResponse,
  parseTabletSyncStatus,
  type TabletSyncEntry,
  type TabletSyncPushResponse,
  type TabletSyncStatus,
} from "./model";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function parseProblem(response: Response): Promise<HostApiError> {
  let body: Record<string, unknown> = {};
  try {
    const parsed: unknown = await response.json();
    if (isRecord(parsed)) {
      body = parsed;
    }
  } catch {
    // Keep generic status details for non-JSON failures.
  }
  const code =
    typeof body.code === "string"
      ? body.code
      : response.status === 401
        ? "unauthorized"
        : "internal";
  const detail =
    typeof body.detail === "string"
      ? body.detail
      : `Request failed with status ${response.status}.`;
  let fieldCode: string | null = null;
  if (Array.isArray(body.errors)) {
    const first: unknown = body.errors[0];
    if (isRecord(first) && typeof first.code === "string") {
      fieldCode = first.code;
    }
  }
  return new HostApiError({ status: response.status, code, fieldCode, detail });
}

async function requestJson<T>(
  path: string,
  token: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    accept: "application/json",
    authorization: `Bearer ${token}`,
  };
  if (options.body !== undefined) {
    headers["content-type"] = "application/json";
  }
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl()}${path}`, {
      method: options.method ?? "GET",
      headers,
      cache: "no-store",
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    });
  } catch {
    throw new HostApiError({
      status: 0,
      code: "network",
      detail: "Network request failed.",
    });
  }
  if (!response.ok) {
    throw await parseProblem(response);
  }
  return (await response.json()) as T;
}

function syncPath(venueId: string, suffix: string): string {
  return `/v1/venues/${encodeURIComponent(venueId)}/sync/${suffix}`;
}

export async function fetchTabletSyncStatus(
  token: string,
  venueId: string,
): Promise<TabletSyncStatus> {
  const raw = await requestJson<unknown>(syncPath(venueId, "status"), token);
  const parsed = parseTabletSyncStatus(raw);
  if (!parsed) {
    throw new HostApiError({
      status: 502,
      code: "invalid_response",
      detail: "Invalid sync status response.",
    });
  }
  return parsed;
}

export async function pushTabletSync(
  token: string,
  venueId: string,
  entries: ReadonlyArray<TabletSyncEntry>,
  deviceId?: string,
): Promise<TabletSyncPushResponse> {
  const raw = await requestJson<unknown>(syncPath(venueId, "push"), token, {
    method: "POST",
    body: {
      ...(deviceId ? { deviceId } : {}),
      entries,
    },
  });
  const parsed = parseTabletSyncPushResponse(raw);
  if (!parsed) {
    throw new HostApiError({
      status: 502,
      code: "invalid_response",
      detail: "Invalid sync push response.",
    });
  }
  return parsed;
}

export async function retryTabletSync(token: string, venueId: string): Promise<void> {
  await requestJson<unknown>(syncPath(venueId, "retry"), token, {
    method: "POST",
    body: {},
  });
}
