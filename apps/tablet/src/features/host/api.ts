import type {
  BlockTableResult,
  HostBoardSnapshot,
  HostLoginSession,
  HostMe,
  HostMfaChallenge,
  MergeTablesResult,
  SeatPartyResult,
  TransferTableResult,
} from "./types";

const FALLBACK_API_URL = "http://127.0.0.1:3001";

export class HostApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fieldCode: string | null;
  readonly detail: string;

  constructor(options: {
    status: number;
    code: string;
    fieldCode?: string | null;
    detail: string;
  }) {
    super(options.detail);
    this.name = "HostApiError";
    this.status = options.status;
    this.code = options.code;
    this.fieldCode = options.fieldCode ?? null;
    this.detail = options.detail;
  }
}

interface ProblemBody {
  code?: unknown;
  detail?: unknown;
  errors?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function apiBaseUrl(): string {
  let configured: string | undefined;
  try {
    configured = process.env.EXPO_PUBLIC_API_URL?.trim();
  } catch {
    configured = undefined;
  }
  const base = configured && configured.length > 0 ? configured : FALLBACK_API_URL;
  return base.replace(/\/+$/, "");
}

export function isNetworkError(error: unknown): boolean {
  return error instanceof HostApiError && error.code === "network";
}

async function parseProblem(response: Response): Promise<HostApiError> {
  let body: ProblemBody = {};
  try {
    const parsed: unknown = await response.json();
    if (isRecord(parsed)) {
      body = parsed;
    }
  } catch {
    // Non-JSON error body; keep generic status details.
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

interface RequestOptions {
  method?: string;
  body?: unknown;
  token?: string | null;
  signal?: AbortSignal;
}

async function requestJson<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { accept: "application/json" };
  if (options.body !== undefined) {
    headers["content-type"] = "application/json";
  }
  if (options.token) {
    headers.authorization = `Bearer ${options.token}`;
  }
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl()}${path}`, {
      method: options.method ?? "GET",
      headers,
      cache: "no-store",
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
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

export async function loginHost(
  identifier: string,
  password: string,
): Promise<HostLoginSession | HostMfaChallenge> {
  const body = identifier.includes("@")
    ? { email: identifier, password }
    : { username: identifier, password };
  return requestJson<HostLoginSession | HostMfaChallenge>("/v1/auth/login", {
    method: "POST",
    body,
  });
}

export async function verifyHostMfa(
  challengeToken: string,
  code: string,
): Promise<HostLoginSession> {
  return requestJson<HostLoginSession>("/v1/auth/mfa/verify", {
    method: "POST",
    body: { challengeToken, code },
  });
}

export async function fetchHostMe(token: string, signal?: AbortSignal): Promise<HostMe> {
  return requestJson<HostMe>("/v1/me", { token, ...(signal ? { signal } : {}) });
}

export async function logoutHost(token: string): Promise<void> {
  try {
    await requestJson<{ ok: boolean }>("/v1/auth/logout", { method: "POST", token });
  } catch {
    // Local sign-out still clears the device token when the API is unreachable.
  }
}

export async function fetchHostBoard(
  token: string,
  venueId: string,
  serviceDate?: string,
): Promise<HostBoardSnapshot> {
  const query = serviceDate ? `?date=${encodeURIComponent(serviceDate)}` : "";
  return requestJson<HostBoardSnapshot>(
    `/v1/venues/${encodeURIComponent(venueId)}/host-board${query}`,
    { token },
  );
}

export async function seatHostParty(
  token: string,
  venueId: string,
  body: {
    tableId: string;
    covers: number;
    reservationId?: string;
    waitlistEntryId?: string;
    guestId?: string;
    serverId?: string;
    clientRequestId?: string;
  },
): Promise<SeatPartyResult> {
  return requestJson<SeatPartyResult>(`/v1/venues/${encodeURIComponent(venueId)}/host-board/seat`, {
    method: "POST",
    token,
    body,
  });
}

export async function transferHostTable(
  token: string,
  venueId: string,
  body: { fromTableId: string; toTableId: string },
): Promise<TransferTableResult> {
  return requestJson<TransferTableResult>(
    `/v1/venues/${encodeURIComponent(venueId)}/host-board/transfer`,
    { method: "POST", token, body },
  );
}

export async function mergeHostTables(
  token: string,
  venueId: string,
  body: { sourceTableId: string; targetTableId: string },
): Promise<MergeTablesResult> {
  return requestJson<MergeTablesResult>(
    `/v1/venues/${encodeURIComponent(venueId)}/host-board/merge`,
    { method: "POST", token, body },
  );
}

export async function blockHostTable(
  token: string,
  venueId: string,
  body: { tableId: string; blocked: true; reason: string } | { tableId: string; blocked: false },
): Promise<BlockTableResult> {
  return requestJson<BlockTableResult>(
    `/v1/venues/${encodeURIComponent(venueId)}/host-board/block`,
    { method: "POST", token, body },
  );
}

export async function patchHostReservation(
  token: string,
  venueId: string,
  reservationId: string,
  body: { startAt?: string; status?: "confirmed" | "cancelled"; cancelReason?: string },
): Promise<unknown> {
  return requestJson(
    `/v1/venues/${encodeURIComponent(venueId)}/reservations/${encodeURIComponent(reservationId)}`,
    { method: "PATCH", token, body },
  );
}

export async function noShowHostReservation(
  token: string,
  venueId: string,
  reservationId: string,
): Promise<unknown> {
  return requestJson(
    `/v1/venues/${encodeURIComponent(venueId)}/reservations/${encodeURIComponent(reservationId)}/no-show`,
    { method: "POST", token, body: { confirm: true } },
  );
}

export async function callHostWaitlist(
  token: string,
  venueId: string,
  waitlistId: string,
): Promise<unknown> {
  return requestJson(
    `/v1/venues/${encodeURIComponent(venueId)}/waitlist/${encodeURIComponent(waitlistId)}/call`,
    { method: "POST", token },
  );
}

export function hostBoardEventsUrl(venueId: string): string {
  return `${apiBaseUrl()}/v1/venues/${encodeURIComponent(venueId)}/host-board/events`;
}
