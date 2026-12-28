import {
  parseSyncConflictList,
  parseSyncStatus,
  type SyncConflict,
  type SyncConflictList,
  type SyncConflictResolution,
  type SyncLocalEntry,
  type SyncPushItemResult,
  type SyncStatus,
} from "./model";

export class SyncApiError extends Error {
  readonly status: number;
  readonly code: string | null;
  readonly detail: string | null;

  constructor(status: number, body: { code?: unknown; detail?: unknown } = {}) {
    const detail = typeof body.detail === "string" ? body.detail : null;
    const code = typeof body.code === "string" ? body.code : null;
    super(detail ?? code ?? `sync_request_failed_${status}`);
    this.name = "SyncApiError";
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
}

export function isSyncNetworkError(error: unknown): boolean {
  return (
    error instanceof SyncApiError &&
    (error.status === 0 || error.status === 503 || error.code === "network")
  );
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
  } catch (error) {
    if (options.signal?.aborted) {
      throw error;
    }
    throw new SyncApiError(0, { code: "network", detail: "Network request failed." });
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
    throw new SyncApiError(response.status, body);
  }
  return response.json();
}

function syncBasePath(venueId: string): string {
  return `/api/venues/${encodeURIComponent(venueId)}/sync`;
}

export async function fetchSyncStatus(venueId: string, signal?: AbortSignal): Promise<SyncStatus> {
  const body = await requestJson(`${syncBasePath(venueId)}/status`, {
    ...(signal ? { signal } : {}),
  });
  const parsed = parseSyncStatus(body);
  if (!parsed) {
    throw new SyncApiError(502, { code: "invalid_response", detail: "Invalid sync status." });
  }
  return parsed;
}

export async function fetchSyncConflicts(
  venueId: string,
  status: "open" | "resolved" | "all" = "open",
  signal?: AbortSignal,
): Promise<SyncConflictList> {
  const body = await requestJson(
    `${syncBasePath(venueId)}/conflicts?status=${encodeURIComponent(status)}`,
    { ...(signal ? { signal } : {}) },
  );
  const parsed = parseSyncConflictList(body);
  if (!parsed) {
    throw new SyncApiError(502, {
      code: "invalid_response",
      detail: "Invalid sync conflicts.",
    });
  }
  return parsed;
}

export async function resolveSyncConflict(
  venueId: string,
  conflictId: string,
  input: { resolution: SyncConflictResolution; note?: string },
): Promise<SyncConflict> {
  const body = await requestJson(
    `${syncBasePath(venueId)}/conflicts/${encodeURIComponent(conflictId)}/resolve`,
    {
      method: "POST",
      body: {
        resolution: input.resolution,
        ...(input.note?.trim() ? { note: input.note.trim() } : {}),
      },
    },
  );
  const parsed = parseSyncConflictList({
    venueId,
    conflicts: [body],
    openCount: 0,
  });
  const conflict = parsed?.conflicts[0];
  if (!conflict) {
    throw new SyncApiError(502, { code: "invalid_response", detail: "Invalid conflict." });
  }
  return conflict;
}

export async function retrySyncOutbox(
  venueId: string,
  outboxId?: string,
): Promise<{ reset: number }> {
  const body = await requestJson(`${syncBasePath(venueId)}/retry`, {
    method: "POST",
    body: outboxId ? { outboxId } : {},
  });
  if (!isRecord(body)) {
    return { reset: 0 };
  }
  return { reset: typeof body.reset === "number" ? body.reset : 0 };
}

export async function pushSyncEntries(
  venueId: string,
  input: { deviceId?: string; entries: SyncLocalEntry[] },
): Promise<{ results: SyncPushItemResult[] }> {
  const body = await requestJson(`${syncBasePath(venueId)}/push`, {
    method: "POST",
    body: {
      ...(input.deviceId ? { deviceId: input.deviceId } : {}),
      entries: input.entries.map((entry) => ({
        idempotencyKey: entry.idempotencyKey,
        aggregateType: entry.aggregateType,
        aggregateId: entry.aggregateId,
        eventType: entry.eventType,
        payload: entry.payload,
        createdAt: entry.createdAt,
      })),
    },
  });
  if (!isRecord(body) || !Array.isArray(body.results)) {
    return { results: [] };
  }
  return { results: body.results as SyncPushItemResult[] };
}
