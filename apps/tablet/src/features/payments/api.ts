import { apiBaseUrl, HostApiError } from "../host/api";
import type {
  PaymentContext,
  PaymentIntent,
  PaymentIntentPayload,
  PaymentList,
  PaymentReceiptPayload,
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

async function parsePaymentError(response: Response): Promise<HostApiError> {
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
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new HostApiError({
        status: 0,
        code: "aborted",
        detail: "The request was cancelled.",
      });
    }
    throw new HostApiError({
      status: 0,
      code: "network",
      detail: "Network request failed.",
    });
  }
  if (!response.ok) {
    throw await parsePaymentError(response);
  }
  return (await response.json()) as T;
}

function paymentsPath(venueId: string, suffix = ""): string {
  return `/v1/venues/${encodeURIComponent(venueId)}/payments${suffix}`;
}

export async function fetchPaymentContext(
  token: string,
  venueId: string,
  signal?: AbortSignal,
): Promise<PaymentContext> {
  return requestJson<PaymentContext>(
    paymentsPath(venueId, "/context"),
    token,
    signal ? { signal } : {},
  );
}

export async function fetchPaymentList(
  token: string,
  venueId: string,
  checkId: string,
  signal?: AbortSignal,
): Promise<PaymentList> {
  return requestJson<PaymentList>(
    paymentsPath(venueId, `?checkId=${encodeURIComponent(checkId)}&limit=50`),
    token,
    signal ? { signal } : {},
  );
}

export async function createPaymentIntent(
  token: string,
  venueId: string,
  payload: PaymentIntentPayload,
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<PaymentIntent> {
  return requestJson<PaymentIntent>(paymentsPath(venueId, "/intent"), token, {
    method: "POST",
    body: payload,
    headers: { "Idempotency-Key": idempotencyKey },
    ...(signal ? { signal } : {}),
  });
}

export async function savePaymentReceipt(
  token: string,
  venueId: string,
  intentId: string,
  payload: PaymentReceiptPayload,
): Promise<PaymentIntent> {
  return requestJson<PaymentIntent>(
    paymentsPath(venueId, `/intent/${encodeURIComponent(intentId)}/receipt`),
    token,
    { method: "POST", body: payload },
  );
}
