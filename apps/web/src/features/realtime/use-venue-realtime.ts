"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";

/**
 * Manager-web Socket.IO client (STEP-014).
 *
 * Browser sessions keep their token in an HTTP-only cookie, so the client first
 * mints a short-lived realtime ticket through the same-origin
 * `/api/realtime/token` proxy, then opens an authenticated Socket.IO connection
 * directly to the API. Reconnects use exponential backoff with jitter and pass
 * `lastEventId` so the gateway replays missed events.
 */

export const REALTIME_RECONNECT_BASE_MS = 500;
export const REALTIME_RECONNECT_MAX_MS = 10_000;
export const REALTIME_RECONNECT_JITTER = 0.2;

export interface RealtimeEventEnvelope {
  id: string;
  type: string;
  version: number;
  tenantId: string;
  venueId: string;
  aggregateId: string | null;
  occurredAt: string;
  actorId: string | null;
  traceId: string | null;
  idempotencyKey: string | null;
  payload: Record<string, unknown>;
}

export interface RealtimePresenceViewer {
  connectionId: string;
  userId: string;
  name: string;
  role: string | null;
  venueId: string;
  surface: string;
  tableId: string | null;
  editing: boolean;
  since: string;
  lastSeenAt: string;
}

export interface RealtimePresenceSnapshot {
  venueId: string;
  viewers: RealtimePresenceViewer[];
  count: number;
}

export function apiBaseUrl(): string {
  const configured =
    process.env.NEXT_PUBLIC_API_URL?.trim() ?? process.env.VIF_PUBLIC_API_URL?.trim();
  const base = configured && configured.length > 0 ? configured : "http://127.0.0.1:3001";
  return base.replace(/\/+$/, "");
}

export function reconnectDelayMs(attempt: number, random: () => number = Math.random): number {
  const safeAttempt = Math.max(0, Math.floor(attempt));
  const exponential = Math.min(
    REALTIME_RECONNECT_MAX_MS,
    REALTIME_RECONNECT_BASE_MS * 2 ** Math.min(safeAttempt, 12),
  );
  const spread = exponential * REALTIME_RECONNECT_JITTER;
  const sample = Math.min(1, Math.max(0, random()));
  const jittered = exponential - spread + sample * spread * 2;
  return Math.max(0, Math.round(Math.min(REALTIME_RECONNECT_MAX_MS, jittered)));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isEnvelope(value: unknown): value is RealtimeEventEnvelope {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.type === "string" &&
    typeof value.venueId === "string"
  );
}

async function fetchRealtimeTicket(): Promise<string | null> {
  try {
    const response = await fetch("/api/realtime/token", {
      method: "POST",
      cache: "no-store",
    });
    if (!response.ok) {
      return null;
    }
    const body = (await response.json()) as { token?: unknown };
    return typeof body.token === "string" && body.token.length > 0 ? body.token : null;
  } catch {
    return null;
  }
}

export interface UseVenueRealtimeOptions {
  venueId: string;
  surface: string;
  onEvent?: (event: RealtimeEventEnvelope) => void;
  enabled?: boolean;
}

export interface UseVenueRealtimeResult {
  connected: boolean;
  viewers: RealtimePresenceViewer[];
  updatePresence: (patch: { tableId?: string | null; editing?: boolean }) => void;
}

export function useVenueRealtime({
  venueId,
  surface,
  onEvent,
  enabled = true,
}: UseVenueRealtimeOptions): UseVenueRealtimeResult {
  const [connected, setConnected] = useState(false);
  const [viewers, setViewers] = useState<RealtimePresenceViewer[]>([]);
  const onEventRef = useRef(onEvent);
  const socketRef = useRef<Socket | null>(null);
  onEventRef.current = onEvent;

  const applyPresence = useCallback((snapshot: unknown): void => {
    if (!isRecord(snapshot) || !Array.isArray(snapshot.viewers)) {
      return;
    }
    setViewers(snapshot.viewers as RealtimePresenceViewer[]);
  }, []);

  useEffect(() => {
    if (!enabled) {
      setConnected(false);
      setViewers([]);
      return;
    }
    let stopped = false;
    let attempt = 0;
    let retryTimer: number | null = null;
    let lastEventId: string | null = null;
    let socket: Socket | null = null;

    const closeSocket = (): void => {
      if (!socket) {
        return;
      }
      socket.removeAllListeners();
      socket.offAny();
      socket.close();
      if (socketRef.current === socket) {
        socketRef.current = null;
      }
      socket = null;
    };

    const scheduleReconnect = (): void => {
      if (stopped || retryTimer !== null) {
        return;
      }
      const delay = reconnectDelayMs(attempt);
      attempt += 1;
      retryTimer = window.setTimeout(() => {
        retryTimer = null;
        void connect();
      }, delay);
    };

    const dispatchEnvelope = (payload: unknown): void => {
      if (!isEnvelope(payload)) {
        return;
      }
      lastEventId = payload.id;
      onEventRef.current?.(payload);
    };

    const connect = async (): Promise<void> => {
      if (stopped) {
        return;
      }
      const token = await fetchRealtimeTicket();
      if (stopped) {
        return;
      }
      if (!token) {
        scheduleReconnect();
        return;
      }
      const nextSocket = io(apiBaseUrl(), {
        path: "/socket.io",
        auth: {
          token,
          venueId,
          surface,
          ...(lastEventId ? { lastEventId } : {}),
        },
        transports: ["websocket", "polling"],
        reconnection: false,
        forceNew: true,
        timeout: 5_000,
      });
      socket = nextSocket;
      socketRef.current = nextSocket;

      nextSocket.on("realtime.replay", (payload: unknown) => {
        if (!isRecord(payload)) {
          return;
        }
        if (typeof payload.lastEventId === "string" && payload.lastEventId.length > 0) {
          lastEventId = payload.lastEventId;
        }
        if (Array.isArray(payload.events)) {
          for (const event of payload.events) {
            if (isEnvelope(event)) {
              onEventRef.current?.(event);
            }
          }
        }
      });
      nextSocket.on("realtime.ready", (payload: unknown) => {
        if (isRecord(payload)) {
          if (typeof payload.headEventId === "string" && payload.headEventId.length > 0) {
            lastEventId = payload.headEventId;
          }
          applyPresence(payload.presence);
        }
        attempt = 0;
        setConnected(true);
      });
      nextSocket.on("presence.updated", (payload: unknown) => {
        applyPresence(payload);
      });
      nextSocket.onAny((eventName: string, payload: unknown) => {
        if (eventName.startsWith("realtime.") || eventName.startsWith("presence.")) {
          return;
        }
        dispatchEnvelope(payload);
      });
      nextSocket.on("disconnect", () => {
        setConnected(false);
        if (socket === nextSocket) {
          closeSocket();
        }
        scheduleReconnect();
      });
      nextSocket.on("connect_error", () => {
        setConnected(false);
        if (socket === nextSocket) {
          closeSocket();
        }
        scheduleReconnect();
      });
    };

    setConnected(false);
    void connect();

    return () => {
      stopped = true;
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
        retryTimer = null;
      }
      closeSocket();
    };
  }, [applyPresence, enabled, surface, venueId]);

  const updatePresence = useCallback(
    (patch: { tableId?: string | null; editing?: boolean }): void => {
      const socket = socketRef.current;
      if (socket?.connected) {
        socket.emit("presence.update", patch);
      }
    },
    [],
  );

  return { connected, viewers, updatePresence };
}
