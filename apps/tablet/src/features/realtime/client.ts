import { io, type Socket } from "socket.io-client";
import { apiBaseUrl } from "../host/api";

/**
 * Tablet Socket.IO client for the STEP-014 realtime layer.
 *
 * Uses the authenticated handshake (`auth.token`, `venueId`, `surface`),
 * exponential reconnect backoff (500 ms → 10 s, ±20 % jitter, matching
 * `@vif/domain` reconnectDelayMs), and `lastEventId` so a reconnect replays
 * missed events instead of relying on polling.
 */
export const REALTIME_RECONNECT_BASE_MS = 500;
export const REALTIME_RECONNECT_MAX_MS = 10_000;
export const REALTIME_RECONNECT_JITTER = 0.2;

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

export interface RealtimeAuthState {
  token: string;
  venueId: string;
  surface: string;
  lastEventId?: string | undefined;
}

export function connectVenueRealtime(auth: RealtimeAuthState): Socket {
  return io(apiBaseUrl(), {
    path: "/socket.io",
    auth,
    transports: ["websocket", "polling"],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: REALTIME_RECONNECT_BASE_MS,
    reconnectionDelayMax: REALTIME_RECONNECT_MAX_MS,
    randomizationFactor: REALTIME_RECONNECT_JITTER,
    forceNew: true,
    autoConnect: true,
  });
}
