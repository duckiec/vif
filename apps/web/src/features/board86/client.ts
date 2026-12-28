import type { Board86Snapshot, Mark86Payload } from "./types";

export interface Board86ApiFieldError {
  field?: string;
  code?: string;
  message?: string;
}

export class Board86ApiError extends Error {
  readonly status: number;
  readonly code: string | null;
  readonly detail: string | null;
  readonly errors: Board86ApiFieldError[];

  constructor(status: number, body: { code?: unknown; detail?: unknown; errors?: unknown } = {}) {
    const detail = typeof body.detail === "string" ? body.detail : null;
    const code = typeof body.code === "string" ? body.code : null;
    super(detail ?? code ?? `board86_request_failed_${status}`);
    this.name = "Board86ApiError";
    this.status = status;
    this.code = code;
    this.detail = detail;
    this.errors = Array.isArray(body.errors) ? (body.errors as Board86ApiFieldError[]) : [];
  }
}

export function isBoard86NetworkError(error: unknown): boolean {
  return error instanceof Board86ApiError && (error.status === 0 || error.code === "network");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function board86Request<T>(
  path: string,
  options: { method?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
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
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    });
  } catch (error) {
    if (options.signal?.aborted) {
      throw error;
    }
    throw new Board86ApiError(0, { code: "network", detail: "Network request failed." });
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
    throw new Board86ApiError(response.status, body);
  }
  return (await response.json()) as T;
}

function boardBasePath(venueId: string): string {
  return `/api/venues/${encodeURIComponent(venueId)}/86`;
}

export function fetchBoard86(venueId: string, signal?: AbortSignal): Promise<Board86Snapshot> {
  return board86Request<Board86Snapshot>(boardBasePath(venueId), {
    ...(signal ? { signal } : {}),
  });
}

export function markBoard86(venueId: string, payload: Mark86Payload): Promise<Board86Snapshot> {
  return board86Request<Board86Snapshot>(boardBasePath(venueId), {
    method: "POST",
    body: payload,
  });
}

export function restoreBoard86(
  venueId: string,
  batchId: string,
  note?: string,
): Promise<Board86Snapshot> {
  return board86Request<Board86Snapshot>(
    `${boardBasePath(venueId)}/${encodeURIComponent(batchId)}`,
    {
      method: "DELETE",
      body: note?.trim() ? { note: note.trim() } : {},
    },
  );
}

export function retryBoard86(venueId: string, batchId: string): Promise<Board86Snapshot> {
  return board86Request<Board86Snapshot>(
    `${boardBasePath(venueId)}/${encodeURIComponent(batchId)}/retry`,
    { method: "POST" },
  );
}
