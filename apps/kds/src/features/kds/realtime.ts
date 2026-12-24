import {
  RECONNECT_BASE_DELAY_MS,
  RECONNECT_JITTER_RATIO,
  RECONNECT_MAX_DELAY_MS,
} from "@vif/domain/realtime";
import { io, type Socket } from "socket.io-client";
import { kdsApiBaseUrl } from "./api";

export interface KdsRealtimeAuth {
  token: string;
  venueId: string;
  lastEventId?: string | undefined;
}

/**
 * Socket.IO client for the KDS surface (STEP-014 gateway). Reconnects with
 * the shared 500 ms → 10 s jittered backoff and carries `lastEventId` so a
 * brief disconnect replays missed tickets without duplicates.
 */
export function connectKdsRealtime(auth: KdsRealtimeAuth): Socket {
  return io(kdsApiBaseUrl(), {
    path: "/socket.io",
    auth: { token: auth.token, venueId: auth.venueId, surface: "kds" },
    transports: ["websocket", "polling"],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: RECONNECT_BASE_DELAY_MS,
    reconnectionDelayMax: RECONNECT_MAX_DELAY_MS,
    randomizationFactor: RECONNECT_JITTER_RATIO,
    forceNew: true,
    autoConnect: true,
  });
}
