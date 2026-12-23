import { z } from "zod";

export const realtimeEventsQuerySchema = z
  .object({
    after: z.string().trim().max(80).optional(),
    last_event_id: z.string().trim().max(80).optional(),
    limit: z.coerce.number().int().min(1).max(200).optional(),
  })
  .strict();

export type RealtimeEventsQuery = z.infer<typeof realtimeEventsQuerySchema>;

export const REALTIME_REPLAY_LIMIT = 200;
export const REALTIME_RETENTION_MS = 24 * 60 * 60 * 1000;
export const REALTIME_REDIS_RETRY_MS = 5_000;
export const REALTIME_PRESENCE_HEARTBEAT_MS = 20_000;
export const REALTIME_PRESENCE_PEER_TTL_MS = 3 * 60 * 1000;
/** Coalesces presence broadcasts during connection bursts (e.g. 200 sockets joining). */
export const REALTIME_PRESENCE_BROADCAST_MS = 100;
export const REALTIME_LATENCY_SAMPLE_SIZE = 2_000;

export interface RealtimeLatencyStats {
  samples: number;
  p50Ms: number | null;
  p95Ms: number | null;
  p99Ms: number | null;
  maxMs: number | null;
}

export interface RealtimeStatus {
  instanceId: string;
  adapter: "memory" | "redis";
  redis: "disconnected" | "connecting" | "connected" | "degraded";
  connectedSockets: number;
  venues: number;
  presenceViewers: number;
  publishedEvents: number;
  latency: RealtimeLatencyStats;
}
