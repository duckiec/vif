import { kdsHubBaseUrl, parseHubPrintStatus } from "./printers";
import type { KdsPrinterSummary, KdsSession, KdsSnapshot, KdsVenue } from "./types";

const FALLBACK_API_URL = "http://127.0.0.1:3001";
const KDS_ROLES = new Set(["owner", "manager", "kitchen_manager", "kitchen"]);

export class KdsApiError extends Error {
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
    this.name = "KdsApiError";
    this.status = options.status;
    this.code = options.code;
    this.fieldCode = options.fieldCode ?? null;
    this.detail = options.detail;
  }
}

export function isKdsNetworkError(error: unknown): boolean {
  return error instanceof KdsApiError && (error.status === 0 || error.code === "network");
}

export function kdsApiBaseUrl(): string {
  let configured: string | undefined;
  try {
    configured =
      import.meta.env.VITE_PUBLIC_API_URL?.trim() ?? import.meta.env.VITE_API_URL?.trim();
  } catch {
    configured = undefined;
  }
  const base = configured && configured.length > 0 ? configured : FALLBACK_API_URL;
  return base.replace(/\/+$/, "");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function parseProblem(response: Response): Promise<KdsApiError> {
  let body: Record<string, unknown> = {};
  try {
    const parsed: unknown = await response.json();
    if (isRecord(parsed)) {
      body = parsed;
    }
  } catch {
    // Non-JSON responses keep status-based defaults.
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
  return new KdsApiError({ status: response.status, code, fieldCode, detail });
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
    response = await fetch(`${kdsApiBaseUrl()}${path}`, {
      method: options.method ?? "GET",
      headers,
      cache: "no-store",
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    });
  } catch {
    throw new KdsApiError({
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

export function parseKdsVenue(raw: unknown): KdsVenue | null {
  if (!isRecord(raw) || typeof raw.id !== "string" || typeof raw.name !== "string") {
    return null;
  }
  const roles = Array.isArray(raw.roles)
    ? raw.roles.filter((role): role is string => typeof role === "string")
    : [];
  if (!roles.some((role) => KDS_ROLES.has(role))) {
    return null;
  }
  return {
    id: raw.id,
    name: raw.name,
    timezone: typeof raw.timezone === "string" ? raw.timezone : "America/Toronto",
    roles,
    training: raw.training === true,
  };
}

function venuesFromAccess(value: unknown): KdsVenue[] {
  if (!isRecord(value) || !Array.isArray(value.venues)) {
    return [];
  }
  const venues: KdsVenue[] = [];
  for (const raw of value.venues) {
    const venue = parseKdsVenue(raw);
    if (venue) {
      venues.push(venue);
    }
  }
  return venues;
}

function sessionFromLoginResponse(value: unknown): KdsSession {
  if (!isRecord(value)) {
    throw new KdsApiError({
      status: 0,
      code: "internal",
      detail: "Unexpected sign-in response.",
    });
  }
  if (value.mfaRequired === true) {
    throw new KdsApiError({
      status: 403,
      code: "mfa_required",
      detail: "This account requires two-step verification.",
    });
  }
  if (typeof value.token !== "string" || typeof value.expiresAt !== "string") {
    throw new KdsApiError({
      status: 0,
      code: "internal",
      detail: "Sign-in response did not include a session.",
    });
  }
  const venues = venuesFromAccess(value);
  const venue = venues[0];
  if (!venue) {
    throw new KdsApiError({
      status: 403,
      code: "kds_forbidden",
      detail: "This account cannot open the kitchen pass.",
    });
  }
  const user = isRecord(value.user) ? value.user : {};
  return {
    token: value.token,
    expiresAt: value.expiresAt,
    venue,
    venues,
    user: {
      id: typeof user.id === "string" ? user.id : "",
      name: typeof user.name === "string" ? user.name : "",
    },
  };
}

export interface KdsSyncStatus {
  openConflicts: number;
  pendingCount: number;
}

export async function fetchKdsSyncStatus(token: string, venueId: string): Promise<KdsSyncStatus> {
  const raw = await requestJson<unknown>(`/v1/venues/${encodeURIComponent(venueId)}/sync/status`, {
    token,
  });
  if (!isRecord(raw)) {
    return { openConflicts: 0, pendingCount: 0 };
  }
  return {
    openConflicts: typeof raw.openConflicts === "number" ? raw.openConflicts : 0,
    pendingCount: typeof raw.pendingCount === "number" ? raw.pendingCount : 0,
  };
}

export async function signInKds(identifier: string, password: string): Promise<KdsSession> {
  const body = identifier.includes("@")
    ? { email: identifier, password }
    : { username: identifier, password };
  const response = await requestJson<unknown>("/v1/auth/login", {
    method: "POST",
    body,
  });
  return sessionFromLoginResponse(response);
}

export async function signOutKds(token: string): Promise<void> {
  try {
    await requestJson<{ ok: boolean }>("/v1/auth/logout", { method: "POST", token });
  } catch {
    // Signing out locally still clears the device session when offline.
  }
}

/**
 * Reads the LAN Venue Hub printer status for KDS fallback alerts. Returns
 * null when the hub is not reachable (e.g. cloud-only development or offline).
 */
export async function fetchHubPrintStatus(
  venueId: string,
  options: { baseUrl?: string; signal?: AbortSignal } = {},
): Promise<KdsPrinterSummary | null> {
  const base = (options.baseUrl ?? kdsHubBaseUrl()).replace(/\/+$/, "");
  try {
    const response = await fetch(`${base}/v1/venues/${encodeURIComponent(venueId)}/print/status`, {
      method: "GET",
      headers: { accept: "application/json" },
      cache: "no-store",
      ...(options.signal ? { signal: options.signal } : {}),
    });
    if (!response.ok) {
      return null;
    }
    return parseHubPrintStatus(await response.json());
  } catch {
    return null;
  }
}

export async function fetchKdsSnapshot(
  token: string,
  venueId: string,
  signal?: AbortSignal,
): Promise<KdsSnapshot> {
  return requestJson<KdsSnapshot>(`/v1/venues/${encodeURIComponent(venueId)}/kds/tickets`, {
    token,
    ...(signal ? { signal } : {}),
  });
}

function ticketPath(venueId: string, ticketId: string, action: "bump" | "recall"): string {
  return `/v1/venues/${encodeURIComponent(venueId)}/kds/tickets/${encodeURIComponent(ticketId)}/${action}`;
}

export async function bumpKdsTicket(
  token: string,
  venueId: string,
  ticketId: string,
): Promise<KdsSnapshot> {
  return requestJson<KdsSnapshot>(ticketPath(venueId, ticketId, "bump"), {
    method: "POST",
    token,
  });
}

export async function recallKdsTicket(
  token: string,
  venueId: string,
  ticketId: string,
): Promise<KdsSnapshot> {
  return requestJson<KdsSnapshot>(ticketPath(venueId, ticketId, "recall"), {
    method: "POST",
    token,
  });
}

export async function fireKdsCourse(
  token: string,
  venueId: string,
  orderId: string,
  course: string,
): Promise<KdsSnapshot> {
  return requestJson<KdsSnapshot>(`/v1/venues/${encodeURIComponent(venueId)}/kds/courses/ready`, {
    method: "POST",
    token,
    body: { orderId, course },
  });
}
