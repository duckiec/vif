import { apiBaseUrl, HostApiError } from "../host/api";
import type {
  ManagerApprovalPurpose,
  OrderingApprovalResult,
  OrderingSendPayload,
  OrderingSendResult,
  OrderingSnapshot,
  OrderingUndoResult,
} from "./types";

interface RequestOptions {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function parseOrderingError(response: Response): Promise<HostApiError> {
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
  options: RequestOptions = {},
): Promise<T> {
  const headers: Record<string, string> = {
    accept: "application/json",
    authorization: `Bearer ${token}`,
    ...(options.headers ?? {}),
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
    throw await parseOrderingError(response);
  }
  return (await response.json()) as T;
}

export async function fetchOrdering(
  token: string,
  venueId: string,
  signal?: AbortSignal,
): Promise<OrderingSnapshot> {
  return requestJson<OrderingSnapshot>(
    `/v1/venues/${encodeURIComponent(venueId)}/ordering`,
    token,
    signal ? { signal } : {},
  );
}

export async function sendOrderRequest(
  token: string,
  venueId: string,
  payload: OrderingSendPayload,
  idempotencyKey: string,
): Promise<OrderingSendResult> {
  return requestJson<OrderingSendResult>(
    `/v1/venues/${encodeURIComponent(venueId)}/ordering/send`,
    token,
    {
      method: "POST",
      body: payload,
      headers: { "Idempotency-Key": idempotencyKey },
    },
  );
}

export async function undoOrderSendRequest(
  token: string,
  venueId: string,
  sendId: string,
  reason?: string,
): Promise<OrderingUndoResult> {
  const trimmed = reason?.trim();
  return requestJson<OrderingUndoResult>(
    `/v1/venues/${encodeURIComponent(venueId)}/ordering/sends/${encodeURIComponent(sendId)}/undo`,
    token,
    {
      method: "POST",
      body: trimmed && trimmed.length >= 3 ? { reason: trimmed } : {},
    },
  );
}

export async function verifyManagerApproval(
  token: string,
  venueId: string,
  input: {
    purpose: ManagerApprovalPurpose;
    pin: string;
    reason?: string;
    metadata?: Record<string, unknown>;
  },
): Promise<OrderingApprovalResult> {
  const body: {
    purpose: ManagerApprovalPurpose;
    pin: string;
    reason?: string;
    metadata?: Record<string, unknown>;
  } = { purpose: input.purpose, pin: input.pin };
  if (input.reason) {
    body.reason = input.reason;
  }
  if (input.metadata) {
    body.metadata = input.metadata;
  }
  return requestJson<OrderingApprovalResult>(
    `/v1/venues/${encodeURIComponent(venueId)}/approvals`,
    token,
    { method: "POST", body },
  );
}
