import { type NotificationsStatus, parseNotificationsStatus } from "./notifications-model";

export class NotificationsApiError extends Error {
  readonly status: number;
  readonly code: string | null;
  readonly detail: string | null;

  constructor(status: number, body: { code?: unknown; detail?: unknown } = {}) {
    const detail = typeof body.detail === "string" ? body.detail : null;
    const code = typeof body.code === "string" ? body.code : null;
    super(detail ?? code ?? `notifications_request_failed_${status}`);
    this.name = "NotificationsApiError";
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
    throw new NotificationsApiError(0, { code: "network", detail: "Network request failed." });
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
    throw new NotificationsApiError(response.status, body);
  }
  return response.json();
}

function notificationsBase(venueId: string): string {
  return `/api/venues/${encodeURIComponent(venueId)}/integrations/notifications`;
}

function venueBase(venueId: string): string {
  return `/api/venues/${encodeURIComponent(venueId)}/notifications`;
}

function parseStatus(body: unknown): NotificationsStatus {
  const parsed = parseNotificationsStatus(body);
  if (!parsed) {
    throw new NotificationsApiError(502, {
      code: "invalid_response",
      detail: "Invalid notifications status.",
    });
  }
  return parsed;
}

export async function fetchNotificationsStatus(
  venueId: string,
  signal?: AbortSignal,
): Promise<NotificationsStatus> {
  const body = await requestJson(`${notificationsBase(venueId)}/status`, {
    ...(signal ? { signal } : {}),
  });
  return parseStatus(body);
}

export async function connectNotificationProvider(
  venueId: string,
  provider: "twilio" | "postmark",
): Promise<NotificationsStatus> {
  const body = await requestJson(`${notificationsBase(venueId)}/connect`, {
    method: "POST",
    body: { provider },
  });
  return parseStatus(body);
}

export async function disconnectNotificationProvider(
  venueId: string,
  provider: "twilio" | "postmark",
): Promise<NotificationsStatus> {
  const body = await requestJson(`${notificationsBase(venueId)}/disconnect`, {
    method: "POST",
    body: { provider },
  });
  return parseStatus(body);
}

export async function retryNotifications(
  venueId: string,
  notificationId?: string,
): Promise<NotificationsStatus> {
  await requestJson(`${venueBase(venueId)}/retry`, {
    method: "POST",
    body: notificationId ? { notificationId } : {},
  });
  return fetchNotificationsStatus(venueId);
}

export async function processDueNotifications(venueId: string): Promise<NotificationsStatus> {
  await requestJson(`${venueBase(venueId)}/process`, { method: "POST", body: {} });
  return fetchNotificationsStatus(venueId);
}
