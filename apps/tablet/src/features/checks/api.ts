import { apiBaseUrl, HostApiError } from "../host/api";
import type { CheckDetail, CheckSplitConfigInput } from "./types";

interface RequestOptions {
  method?: string;
  body?: unknown;
  signal?: AbortSignal;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function parseCheckError(response: Response): Promise<HostApiError> {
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
    throw await parseCheckError(response);
  }
  return (await response.json()) as T;
}

function checkPath(venueId: string, checkId: string, suffix = ""): string {
  return `/v1/venues/${encodeURIComponent(venueId)}/checks/${encodeURIComponent(checkId)}${suffix}`;
}

export async function fetchCheckDetail(
  token: string,
  venueId: string,
  checkId: string,
  signal?: AbortSignal,
): Promise<CheckDetail> {
  return requestJson<CheckDetail>(checkPath(venueId, checkId), token, signal ? { signal } : {});
}

export async function voidCheckItemRequest(
  token: string,
  venueId: string,
  checkId: string,
  itemId: string,
  body: { reason: string; approvalId?: string },
): Promise<CheckDetail> {
  const payload: { reason: string; approvalId?: string } = { reason: body.reason };
  if (body.approvalId) {
    payload.approvalId = body.approvalId;
  }
  return requestJson<CheckDetail>(
    checkPath(venueId, checkId, `/items/${encodeURIComponent(itemId)}/void`),
    token,
    { method: "POST", body: payload },
  );
}

export async function applyCheckDiscountRequest(
  token: string,
  venueId: string,
  checkId: string,
  input:
    | { mode: "percent"; percentBps: number; reason: string; approvalId?: string }
    | { mode: "amount"; amountCents: number; reason: string; approvalId?: string },
): Promise<CheckDetail> {
  const body =
    input.mode === "percent"
      ? {
          mode: "percent" as const,
          percentBps: input.percentBps,
          reason: input.reason,
          ...(input.approvalId ? { approvalId: input.approvalId } : {}),
        }
      : {
          mode: "amount" as const,
          amountCents: input.amountCents,
          reason: input.reason,
          ...(input.approvalId ? { approvalId: input.approvalId } : {}),
        };
  return requestJson<CheckDetail>(checkPath(venueId, checkId, "/discounts"), token, {
    method: "POST",
    body,
  });
}

export async function applyCheckCompRequest(
  token: string,
  venueId: string,
  checkId: string,
  input: { orderItemId?: string; reason: string; approvalId?: string },
): Promise<CheckDetail> {
  const body: { reason: string; orderItemId?: string; approvalId?: string } = {
    reason: input.reason,
  };
  if (input.orderItemId) {
    body.orderItemId = input.orderItemId;
  }
  if (input.approvalId) {
    body.approvalId = input.approvalId;
  }
  return requestJson<CheckDetail>(checkPath(venueId, checkId, "/comps"), token, {
    method: "POST",
    body,
  });
}

export async function saveCheckSplitsRequest(
  token: string,
  venueId: string,
  checkId: string,
  config: CheckSplitConfigInput,
): Promise<CheckDetail> {
  return requestJson<CheckDetail>(checkPath(venueId, checkId, "/splits"), token, {
    method: "PUT",
    body: config,
  });
}

export async function clearCheckSplitsRequest(
  token: string,
  venueId: string,
  checkId: string,
): Promise<CheckDetail> {
  return requestJson<CheckDetail>(checkPath(venueId, checkId, "/splits"), token, {
    method: "DELETE",
  });
}

export async function closeCheckRequest(
  token: string,
  venueId: string,
  checkId: string,
): Promise<CheckDetail> {
  return requestJson<CheckDetail>(checkPath(venueId, checkId, "/close"), token, {
    method: "POST",
  });
}

export async function reopenCheckRequest(
  token: string,
  venueId: string,
  checkId: string,
  reason: string,
): Promise<CheckDetail> {
  return requestJson<CheckDetail>(checkPath(venueId, checkId, "/reopen"), token, {
    method: "POST",
    body: { reason },
  });
}
