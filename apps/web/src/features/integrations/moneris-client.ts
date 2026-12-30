import {
  type MonerisStatus,
  type PaymentList,
  type PaymentRecord,
  parseMonerisStatus,
  parsePaymentList,
} from "./moneris-model";

export class MonerisApiError extends Error {
  readonly status: number;
  readonly code: string | null;
  readonly detail: string | null;

  constructor(status: number, body: { code?: unknown; detail?: unknown } = {}) {
    const detail = typeof body.detail === "string" ? body.detail : null;
    const code = typeof body.code === "string" ? body.code : null;
    super(detail ?? code ?? `moneris_request_failed_${status}`);
    this.name = "MonerisApiError";
    this.status = status;
    this.code = code;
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
  } catch (error) {
    if (options.signal?.aborted) {
      throw error;
    }
    throw new MonerisApiError(0, { code: "network", detail: "Network request failed." });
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
    throw new MonerisApiError(response.status, body);
  }
  return response.json();
}

function monerisBase(venueId: string): string {
  return `/api/venues/${encodeURIComponent(venueId)}/integrations/moneris`;
}

function paymentsBase(venueId: string): string {
  return `/api/venues/${encodeURIComponent(venueId)}/payments`;
}

async function requestStatus(
  venueId: string,
  suffix: string,
  options: { method?: string; body?: unknown } = {},
): Promise<MonerisStatus> {
  const body = await requestJson(`${monerisBase(venueId)}${suffix}`, options);
  const parsed = parseMonerisStatus(body);
  if (!parsed) {
    throw new MonerisApiError(502, { code: "invalid_response", detail: "Invalid Moneris status." });
  }
  return parsed;
}

export function fetchMonerisStatus(venueId: string, signal?: AbortSignal): Promise<MonerisStatus> {
  return (async () => {
    const body = await requestJson(`${monerisBase(venueId)}/status`, {
      ...(signal ? { signal } : {}),
    });
    const parsed = parseMonerisStatus(body);
    if (!parsed) {
      throw new MonerisApiError(502, {
        code: "invalid_response",
        detail: "Invalid Moneris status.",
      });
    }
    return parsed;
  })();
}

export function connectMoneris(venueId: string): Promise<MonerisStatus> {
  return requestStatus(venueId, "/connect", { method: "POST", body: {} });
}

export function disconnectMoneris(venueId: string): Promise<MonerisStatus> {
  return requestStatus(venueId, "/disconnect", { method: "POST" });
}

export function pairMonerisTerminal(
  venueId: string,
  input: { terminalId: string; label?: string },
): Promise<MonerisStatus> {
  return requestStatus(venueId, "/terminals", {
    method: "POST",
    body: {
      terminalId: input.terminalId,
      ...(input.label?.trim() ? { label: input.label.trim() } : {}),
    },
  });
}

export function unpairMonerisTerminal(venueId: string, terminalId: string): Promise<MonerisStatus> {
  return requestStatus(venueId, `/terminals/${encodeURIComponent(terminalId)}`, {
    method: "DELETE",
  });
}

export function checkMonerisTerminalHealth(
  venueId: string,
  terminalId: string,
): Promise<MonerisStatus> {
  return requestStatus(venueId, `/terminals/${encodeURIComponent(terminalId)}/health`, {
    method: "POST",
  });
}

export function syncMoneris(
  venueId: string,
  input: { date?: string } = {},
): Promise<MonerisStatus> {
  return requestStatus(venueId, "/sync", { method: "POST", body: input });
}

export function retryMoneris(
  venueId: string,
  input: { jobId?: string } = {},
): Promise<MonerisStatus> {
  return requestStatus(venueId, "/retry", { method: "POST", body: input });
}

export async function fetchPaymentList(
  venueId: string,
  signal?: AbortSignal,
): Promise<PaymentList> {
  const body = await requestJson(paymentsBase(venueId), {
    ...(signal ? { signal } : {}),
  });
  const parsed = parsePaymentList(body);
  if (!parsed) {
    throw new MonerisApiError(502, { code: "invalid_response", detail: "Invalid payments list." });
  }
  return parsed;
}

export async function refundPayment(
  venueId: string,
  paymentId: string,
  input: { reason: string },
): Promise<PaymentRecord> {
  const body = await requestJson(
    `${paymentsBase(venueId)}/${encodeURIComponent(paymentId)}/refund`,
    { method: "POST", body: { reason: input.reason.trim() } },
  );
  if (!isRecord(body) || typeof body.id !== "string") {
    throw new MonerisApiError(502, { code: "invalid_response", detail: "Invalid payment refund." });
  }
  return body as unknown as PaymentRecord;
}
