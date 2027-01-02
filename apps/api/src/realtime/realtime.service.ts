import { randomUUID } from "node:crypto";
import type { Server as HttpServer } from "node:http";
import { performance } from "node:perf_hooks";
import {
  Inject,
  Injectable,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
  Optional,
} from "@nestjs/common";
import { HttpAdapterHost } from "@nestjs/core";
import { createAdapter } from "@socket.io/redis-adapter";
import {
  normalizePresenceSurface,
  type PresenceSurface,
  type PresenceViewer,
  parseRealtimeEventId,
  presenceSnapshot,
  presenceUpdateSchema,
  REALTIME_CONTROL_EVENTS,
  REALTIME_EVENT_VERSION,
  type RealtimeEventEnvelope,
  type RealtimeEventType,
  realtimeEventId,
  realtimeEventTypeSchema,
  tenantRoom,
  userRoom,
  venueRoom,
} from "@vif/domain";
import type { FastifyInstance } from "fastify";
import { Redis } from "ioredis";
import { type Socket, Server as SocketIOServer } from "socket.io";
import { bearerToken } from "../auth/auth.guard.js";
import type { Actor } from "../auth/auth.types.js";
import { readSessionCookie } from "../auth/cookies.js";
import { PolicyService } from "../auth/policy.service.js";
import type { RequestMeta } from "../auth/request-meta.js";
import { SessionService } from "../auth/session.service.js";
import { API_CONFIG } from "../config/config.module.js";
import { isAllowedCorsOrigin } from "../cors.js";
import { DatabaseService } from "../database/database.service.js";
import type { ApiConfig } from "../env.js";
import { ProblemException } from "../problem.js";
import {
  REALTIME_LATENCY_SAMPLE_SIZE,
  REALTIME_PRESENCE_BROADCAST_MS,
  REALTIME_PRESENCE_HEARTBEAT_MS,
  REALTIME_PRESENCE_PEER_TTL_MS,
  REALTIME_REDIS_RETRY_MS,
  REALTIME_REPLAY_LIMIT,
  REALTIME_RETENTION_MS,
  type RealtimeEventsQuery,
  type RealtimeLatencyStats,
  type RealtimeStatus,
} from "./realtime.js";

interface RealtimeSocketData {
  actor: Actor;
  venueId: string;
  connectionId: string;
  surface: PresenceSurface;
  tableId: string | null;
  editing: boolean;
  since: string;
  lastEventId: string | null;
}

interface RealtimeEventRow {
  seq: string;
  tenant_id: string;
  venue_id: string;
  event_type: string;
  version: number;
  aggregate_id: string | null;
  actor_id: string | null;
  trace_id: string | null;
  idempotency_key: string | null;
  occurred_at: Date;
  payload: Record<string, unknown>;
}

interface PeerPresenceEntry {
  updatedAt: number;
  viewers: PresenceViewer[];
}

export interface PublishRealtimeEventInput {
  type: RealtimeEventType | string;
  tenantId: string;
  venueId: string;
  aggregateId?: string | null;
  actorId?: string | null;
  traceId?: string | null;
  idempotencyKey?: string | null;
  occurredAt?: string | Date;
  payload?: Record<string, unknown>;
}

export interface RealtimeReplayPayload {
  events: RealtimeEventEnvelope[];
  lastEventId: string | null;
  hasMore: boolean;
  reset: boolean;
}

export interface RealtimeEventsPage {
  venueId: string;
  events: RealtimeEventEnvelope[];
  lastEventId: string | null;
  hasMore: boolean;
}

const EVENT_COLUMNS = `seq, tenant_id, venue_id, event_type, version, aggregate_id, actor_id,
  trace_id, idempotency_key, occurred_at, payload`;

function rowToEnvelope(row: RealtimeEventRow): RealtimeEventEnvelope {
  return {
    id: realtimeEventId(row.seq),
    type: row.event_type as RealtimeEventType,
    version: row.version,
    tenantId: row.tenant_id,
    venueId: row.venue_id,
    aggregateId: row.aggregate_id,
    occurredAt: new Date(row.occurred_at).toISOString(),
    actorId: row.actor_id,
    traceId: row.trace_id,
    idempotencyKey: row.idempotency_key,
    payload: row.payload ?? {},
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function isPresenceViewer(value: unknown): value is PresenceViewer {
  return (
    isRecord(value) &&
    typeof value.connectionId === "string" &&
    typeof value.userId === "string" &&
    typeof value.name === "string" &&
    typeof value.venueId === "string" &&
    typeof value.surface === "string" &&
    typeof value.lastSeenAt === "string" &&
    typeof value.since === "string"
  );
}

function handshakeError(code: string, message: string): Error {
  const error = new Error(message) as Error & { data?: { code: string; message: string } };
  error.data = { code, message };
  return error;
}

/**
 * `@socket.io/redis-adapter` fires `publish`/`subscribe`/`unsubscribe` without
 * awaiting the returned ioredis promise. During a Redis outage those promises
 * reject with "Connection is closed"; attaching a no-op catch keeps the
 * process free of unhandled rejections while the adapter degrades.
 */
function guardRedisClient(client: Redis): Redis {
  const commandNames = [
    "publish",
    "subscribe",
    "unsubscribe",
    "psubscribe",
    "punsubscribe",
  ] as const;
  const target = client as unknown as Record<string, (...args: unknown[]) => unknown>;
  for (const name of commandNames) {
    const original = target[name];
    if (typeof original !== "function") {
      continue;
    }
    const bound = original.bind(client);
    target[name] = (...args: unknown[]) => {
      const result = bound(...args);
      if (result && typeof (result as Promise<unknown>).catch === "function") {
        void (result as Promise<unknown>).catch(() => {});
      }
      return result;
    };
  }
  return client;
}

function percentile(sorted: ReadonlyArray<number>, ratio: number): number | null {
  if (sorted.length === 0) {
    return null;
  }
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(ratio * sorted.length) - 1));
  return sorted[index] ?? null;
}

/**
 * Socket.IO realtime gateway (PLAN.md §3.6, STEP-014).
 *
 * - Authenticated handshake (session JWT or short-lived realtime ticket) with
 *   venue membership re-checked in Postgres on every connection.
 * - Venue rooms (`venue:{id}`) for domain events; connections also join
 *   `tenant:{id}` and `user:{id}` rooms.
 * - `@socket.io/redis-adapter` fans events and presence out across API
 *   instances. If Redis is unavailable the gateway degrades to the in-memory
 *   adapter and retries in the background so local sockets keep receiving
 *   events (AT-CHAOS-07).
 * - Every event is appended to the RLS-protected `realtime_event` log before
 *   delivery; reconnecting clients replay missed events with `last_event_id`.
 * - Presence tracks who is viewing/editing each venue surface.
 */
@Injectable()
export class RealtimeService implements OnApplicationBootstrap, OnApplicationShutdown {
  readonly instanceId = `rts_${randomUUID()}`;
  private io: SocketIOServer | null = null;
  private memoryAdapterCtor: unknown = null;
  private adapterMode: "memory" | "redis" = "memory";
  private redisStatus: "disconnected" | "connecting" | "connected" | "degraded" = "disconnected";
  private redisPub: Redis | null = null;
  private redisSub: Redis | null = null;
  private redisRetryTimer: NodeJS.Timeout | null = null;
  private presenceTimer: NodeJS.Timeout | null = null;
  private retentionTimer: NodeJS.Timeout | null = null;
  private shuttingDown = false;
  private publishedEvents = 0;
  private readonly latencySamples: number[] = [];
  private readonly localPresence = new Map<string, Map<string, PresenceViewer>>();
  private readonly remotePresence = new Map<string, PeerPresenceEntry>();
  private readonly presenceBroadcastTimers = new Map<string, NodeJS.Timeout>();
  private readonly venueTenants = new Map<string, string>();

  constructor(
    @Inject(API_CONFIG) private readonly config: ApiConfig,
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(PolicyService) private readonly policies: PolicyService,
    @Optional() @Inject(HttpAdapterHost) private readonly adapterHost?: HttpAdapterHost,
  ) {}

  onApplicationBootstrap(): void {
    if (this.io) {
      return;
    }
    const adapter = this.adapterHost?.httpAdapter;
    const fastify = adapter?.getInstance<FastifyInstance>();
    const server = fastify?.server as HttpServer | undefined;
    if (!server) {
      return;
    }
    const io = new SocketIOServer(server, {
      path: "/socket.io",
      serveClient: false,
      cors: {
        origin: (origin, callback) => {
          if (
            !origin ||
            isAllowedCorsOrigin(origin, process.env, this.config.runtime.corsOrigins)
          ) {
            callback(null, true);
          } else {
            callback(null, false);
          }
        },
        credentials: true,
      },
      allowRequest: (request, callback) => {
        const origin = request.headers.origin;
        if (!origin || isAllowedCorsOrigin(origin, process.env, this.config.runtime.corsOrigins)) {
          callback(null, true);
        } else {
          callback("origin_not_allowed", false);
        }
      },
    });
    this.memoryAdapterCtor = io.of("/").adapter.constructor;
    io.use((socket, next) => {
      this.authenticateSocket(socket)
        .then(() => next())
        .catch((error: unknown) => {
          next(
            error instanceof Error ? error : handshakeError("unauthorized", "Unauthorized socket."),
          );
        });
    });
    io.on("connection", (socket) => {
      void this.handleConnection(socket);
    });
    io.on("realtime:presence:sync", (payload: unknown) => {
      this.handlePeerPresenceSync(payload);
    });
    io.on("realtime:presence:request", (payload: unknown) => {
      this.handlePeerPresenceRequest(payload);
    });
    this.io = io;
    this.startTimers();
    void this.enableRedisAdapter();
  }

  async onApplicationShutdown(): Promise<void> {
    this.shuttingDown = true;
    if (this.redisRetryTimer) {
      clearTimeout(this.redisRetryTimer);
      this.redisRetryTimer = null;
    }
    if (this.presenceTimer) {
      clearInterval(this.presenceTimer);
      this.presenceTimer = null;
    }
    if (this.retentionTimer) {
      clearInterval(this.retentionTimer);
      this.retentionTimer = null;
    }
    const io = this.io;
    this.io = null;
    if (io) {
      try {
        io.disconnectSockets(true);
      } catch {
        // Ignore sockets already closing.
      }
      try {
        await Promise.race([
          Promise.resolve(io.close()).catch(() => undefined),
          new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, 2_000);
            timer.unref?.();
          }),
        ]);
      } catch {
        // HTTP server may already be closing.
      }
    }
    this.redisPub?.disconnect();
    this.redisSub?.disconnect();
    this.redisPub = null;
    this.redisSub = null;
    this.adapterMode = "memory";
    this.redisStatus = "disconnected";
    for (const timer of this.presenceBroadcastTimers.values()) {
      clearTimeout(timer);
    }
    this.presenceBroadcastTimers.clear();
    this.localPresence.clear();
    this.remotePresence.clear();
  }

  // ---------------------------------------------------------------------------
  // Handshake authentication
  // ---------------------------------------------------------------------------

  private extractToken(socket: Socket): string | null {
    const auth = isRecord(socket.handshake.auth) ? socket.handshake.auth : {};
    const rawAuth = readString(auth.token);
    if (rawAuth) {
      return rawAuth.replace(/^Bearer\s+/i, "");
    }
    const header = socket.handshake.headers.authorization;
    if (typeof header === "string") {
      const token = bearerToken(header);
      if (token) {
        return token;
      }
    }
    const cookie = socket.handshake.headers.cookie;
    return (
      readSessionCookie(
        typeof cookie === "string" ? cookie : undefined,
        this.config.auth.cookieName,
      ) ?? null
    );
  }

  private async authenticateSocket(socket: Socket): Promise<void> {
    const token = this.extractToken(socket);
    if (!token) {
      throw handshakeError("unauthorized", "Authentication is required.");
    }
    const actor = await this.sessions.resolveRealtimeActor(token);
    if (!actor) {
      throw handshakeError("unauthorized", "Your session is invalid or has expired.");
    }
    const auth = isRecord(socket.handshake.auth) ? socket.handshake.auth : {};
    const query = isRecord(socket.handshake.query) ? socket.handshake.query : {};
    const venueId = readString(auth.venueId) ?? readString(query.venueId);
    if (!venueId) {
      throw handshakeError("venue_required", "A venueId is required for realtime connections.");
    }
    const userAgent = socket.handshake.headers["user-agent"];
    const meta: RequestMeta = {
      ip: socket.handshake.address || null,
      device: typeof userAgent === "string" ? userAgent.slice(0, 240) : null,
      traceId: randomUUID(),
    };
    try {
      await this.policies.assertVenueAccess(actor, venueId, meta);
    } catch {
      throw handshakeError("forbidden", "You do not have access to this venue.");
    }
    const lastEventId =
      readString(auth.lastEventId) ??
      readString(auth.last_event_id) ??
      readString(query.last_event_id) ??
      readString(query.lastEventId);
    const data: RealtimeSocketData = {
      actor,
      venueId,
      connectionId: `rc_${randomUUID()}`,
      surface: normalizePresenceSurface(auth.surface ?? query.surface),
      tableId: null,
      editing: false,
      since: new Date().toISOString(),
      lastEventId,
    };
    socket.data = data;
  }

  // ---------------------------------------------------------------------------
  // Connection lifecycle, replay, presence
  // ---------------------------------------------------------------------------

  private async handleConnection(socket: Socket): Promise<void> {
    if (!this.io) {
      return;
    }
    const data = socket.data as RealtimeSocketData;
    const { actor, venueId } = data;
    const rooms = [venueRoom(venueId), tenantRoom(actor.tenantId), userRoom(actor.userId)];
    let replay: RealtimeReplayPayload = {
      events: [],
      lastEventId: null,
      hasMore: false,
      reset: false,
    };
    if (data.lastEventId) {
      try {
        replay = await this.buildReplay(actor.tenantId, venueId, data.lastEventId);
      } catch {
        replay = { events: [], lastEventId: null, hasMore: false, reset: true };
      }
      socket.emit(REALTIME_CONTROL_EVENTS.replay, replay);
    }
    try {
      await socket.join(rooms);
    } catch {
      // Socket closed while replaying.
      return;
    }
    socket.on(REALTIME_CONTROL_EVENTS.presenceUpdate, (payload: unknown) => {
      this.handlePresenceUpdate(socket, payload);
    });
    socket.on(REALTIME_CONTROL_EVENTS.presenceRequest, () => {
      socket.emit(REALTIME_CONTROL_EVENTS.presenceUpdated, this.presenceForVenue(venueId));
    });
    socket.on("disconnect", () => {
      this.handleDisconnect(socket);
    });
    this.addLocalPresence(socket);
    this.broadcastPresence(venueId);

    // Catch events appended between the replay query and the room join. A live
    // event may also arrive here; clients dedupe by event id.
    const sentIds = new Set(replay.events.map((event) => event.id));
    const cursorId = replay.lastEventId ?? data.lastEventId;
    if (cursorId) {
      const parsed = parseRealtimeEventId(cursorId);
      if (parsed) {
        try {
          const catchUp = await this.queryEventsAfter(
            actor.tenantId,
            venueId,
            parsed,
            REALTIME_REPLAY_LIMIT,
          );
          for (const event of catchUp.events) {
            if (!sentIds.has(event.id)) {
              socket.emit(event.type, event);
            }
          }
        } catch {
          // Replay is best-effort; live delivery and REST catch-up remain.
        }
      }
    }

    let headEventId: string | null = null;
    try {
      headEventId = await this.headEventIdFor(actor.tenantId, venueId);
    } catch {
      headEventId = null;
    }
    socket.emit(REALTIME_CONTROL_EVENTS.ready, {
      connectionId: data.connectionId,
      userId: actor.userId,
      tenantId: actor.tenantId,
      venueId,
      rooms,
      headEventId,
      replay: {
        count: replay.events.length,
        reset: replay.reset,
        hasMore: replay.hasMore,
      },
      presence: this.presenceForVenue(venueId),
      adapter: this.adapterMode,
    });
    if (this.adapterMode === "redis") {
      this.requestPeerPresence(venueId);
    }
  }

  private async buildReplay(
    tenantId: string,
    venueId: string,
    lastEventId: string,
  ): Promise<RealtimeReplayPayload> {
    const seq = parseRealtimeEventId(lastEventId);
    if (!seq) {
      return { events: [], lastEventId: null, hasMore: false, reset: true };
    }
    const page = await this.queryEventsAfter(tenantId, venueId, seq, REALTIME_REPLAY_LIMIT);
    return {
      events: page.events,
      lastEventId: page.events.at(-1)?.id ?? lastEventId,
      hasMore: page.hasMore,
      reset: false,
    };
  }

  private async queryEventsAfter(
    tenantId: string,
    venueId: string,
    afterSeq: string,
    limit: number,
  ): Promise<{ events: RealtimeEventEnvelope[]; hasMore: boolean }> {
    const capped = Math.max(1, Math.min(REALTIME_REPLAY_LIMIT, Math.floor(limit)));
    return this.database.withAppContext({ tenantId }, async (client) => {
      const result = await client.query<RealtimeEventRow>(
        `select ${EVENT_COLUMNS}
         from realtime_event
         where venue_id = $1 and seq > $2::bigint
         order by seq asc
         limit $3`,
        [venueId, afterSeq, capped + 1],
      );
      const hasMore = result.rows.length > capped;
      return {
        events: result.rows.slice(0, capped).map(rowToEnvelope),
        hasMore,
      };
    });
  }

  private async headEventIdFor(tenantId: string, venueId: string): Promise<string | null> {
    return this.database.withAppContext({ tenantId }, async (client) => {
      const result = await client.query<{ head: string | null }>(
        "select max(seq)::text as head from realtime_event where venue_id = $1",
        [venueId],
      );
      const head = result.rows[0]?.head;
      return head ? realtimeEventId(head) : null;
    });
  }

  private addLocalPresence(socket: Socket): void {
    const data = socket.data as RealtimeSocketData;
    let venueMap = this.localPresence.get(data.venueId);
    if (!venueMap) {
      venueMap = new Map<string, PresenceViewer>();
      this.localPresence.set(data.venueId, venueMap);
    }
    const nowIso = new Date().toISOString();
    venueMap.set(data.connectionId, {
      connectionId: data.connectionId,
      userId: data.actor.userId,
      name: data.actor.name,
      role: data.actor.roles[0] ?? null,
      venueId: data.venueId,
      surface: data.surface,
      tableId: data.tableId,
      editing: data.editing,
      since: nowIso,
      lastSeenAt: nowIso,
    });
  }

  private handlePresenceUpdate(socket: Socket, payload: unknown): void {
    const parsed = presenceUpdateSchema.safeParse(payload ?? {});
    if (!parsed.success) {
      socket.emit(REALTIME_CONTROL_EVENTS.error, {
        code: "validation",
        errors: parsed.error.issues.map((issue) => ({
          field: issue.path.join("."),
          code: issue.code,
          message: issue.message,
        })),
      });
      return;
    }
    const data = socket.data as RealtimeSocketData;
    const venueMap = this.localPresence.get(data.venueId);
    const viewer = venueMap?.get(data.connectionId);
    if (!venueMap || !viewer) {
      return;
    }
    if (parsed.data.surface !== undefined) {
      viewer.surface = parsed.data.surface;
      data.surface = parsed.data.surface;
    }
    if (parsed.data.tableId !== undefined) {
      viewer.tableId = parsed.data.tableId;
      data.tableId = parsed.data.tableId;
    }
    if (parsed.data.editing !== undefined) {
      viewer.editing = parsed.data.editing;
      data.editing = parsed.data.editing;
    }
    viewer.lastSeenAt = new Date().toISOString();
    venueMap.set(data.connectionId, viewer);
    this.broadcastPresence(data.venueId);
  }

  private handleDisconnect(socket: Socket): void {
    const data = socket.data as Partial<RealtimeSocketData>;
    if (!data.venueId || !data.connectionId) {
      return;
    }
    const venueMap = this.localPresence.get(data.venueId);
    venueMap?.delete(data.connectionId);
    if (venueMap && venueMap.size === 0) {
      this.localPresence.delete(data.venueId);
    }
    this.broadcastPresence(data.venueId);
  }

  presenceForVenue(venueId: string): ReturnType<typeof presenceSnapshot> {
    const now = Date.now();
    const local = [...(this.localPresence.get(venueId)?.values() ?? [])];
    const remote: PresenceViewer[] = [];
    for (const [key, entry] of this.remotePresence) {
      if (!key.endsWith(`:${venueId}`)) {
        continue;
      }
      if (now - entry.updatedAt > REALTIME_PRESENCE_PEER_TTL_MS) {
        this.remotePresence.delete(key);
        continue;
      }
      remote.push(...entry.viewers);
    }
    return presenceSnapshot(venueId, [...local, ...remote], now);
  }

  private emitPresenceSnapshot(venueId: string): void {
    this.io
      ?.to(venueRoom(venueId))
      .emit(REALTIME_CONTROL_EVENTS.presenceUpdated, this.presenceForVenue(venueId));
  }

  private broadcastPresence(venueId: string): void {
    // Trailing throttle: 200 simultaneous joins produce ~1 snapshot instead of
    // O(n²) full snapshots that would saturate Redis and client sockets.
    if (this.shuttingDown || this.presenceBroadcastTimers.has(venueId)) {
      return;
    }
    const timer = setTimeout(() => {
      this.presenceBroadcastTimers.delete(venueId);
      if (this.shuttingDown) {
        return;
      }
      this.emitPresenceSnapshot(venueId);
      this.syncPresenceToPeers(venueId);
    }, REALTIME_PRESENCE_BROADCAST_MS);
    timer.unref?.();
    this.presenceBroadcastTimers.set(venueId, timer);
  }

  private syncPresenceToPeers(venueId: string): void {
    if (this.adapterMode !== "redis") {
      return;
    }
    const viewers = [...(this.localPresence.get(venueId)?.values() ?? [])];
    this.serverSideEmit("realtime:presence:sync", {
      instanceId: this.instanceId,
      venueId,
      viewers,
      updatedAt: Date.now(),
    });
  }

  private requestPeerPresence(venueId: string): void {
    this.serverSideEmit("realtime:presence:request", {
      instanceId: this.instanceId,
      venueId,
    });
  }

  private announcePresenceToPeers(): void {
    for (const venueId of this.localPresence.keys()) {
      this.syncPresenceToPeers(venueId);
      this.requestPeerPresence(venueId);
    }
  }

  private handlePeerPresenceSync(payload: unknown): void {
    if (!isRecord(payload)) {
      return;
    }
    const instanceId = readString(payload.instanceId);
    const venueId = readString(payload.venueId);
    if (!instanceId || !venueId || instanceId === this.instanceId) {
      return;
    }
    const viewers = Array.isArray(payload.viewers) ? payload.viewers.filter(isPresenceViewer) : [];
    const updatedAt =
      typeof payload.updatedAt === "number" && Number.isFinite(payload.updatedAt)
        ? payload.updatedAt
        : Date.now();
    this.remotePresence.set(`${instanceId}:${venueId}`, { updatedAt, viewers });
    this.emitPresenceSnapshot(venueId);
  }

  private handlePeerPresenceRequest(payload: unknown): void {
    if (!isRecord(payload)) {
      return;
    }
    const instanceId = readString(payload.instanceId);
    const venueId = readString(payload.venueId);
    if (!venueId || instanceId === this.instanceId) {
      return;
    }
    this.syncPresenceToPeers(venueId);
  }

  private serverSideEmit(event: string, payload: unknown): void {
    if (!this.io || this.adapterMode !== "redis") {
      return;
    }
    try {
      const emitter = this.io as unknown as {
        serverSideEmit: (name: string, ...args: unknown[]) => void;
      };
      emitter.serverSideEmit(event, payload);
    } catch {
      // Redis adapter unavailable; local delivery continues.
    }
  }

  private startTimers(): void {
    this.presenceTimer = setInterval(() => {
      const nowIso = new Date().toISOString();
      for (const [venueId, venueMap] of this.localPresence) {
        if (venueMap.size === 0) {
          continue;
        }
        for (const viewer of venueMap.values()) {
          viewer.lastSeenAt = nowIso;
        }
        this.emitPresenceSnapshot(venueId);
        this.syncPresenceToPeers(venueId);
      }
    }, REALTIME_PRESENCE_HEARTBEAT_MS);
    this.presenceTimer.unref?.();
    this.retentionTimer = setInterval(
      () => {
        void this.pruneExpiredEvents();
      },
      60 * 60 * 1000,
    );
    this.retentionTimer.unref?.();
  }

  private async pruneExpiredEvents(): Promise<void> {
    try {
      await this.database.query(
        "delete from realtime_event where created_at < now() - ($1::bigint * interval '1 millisecond')",
        [REALTIME_RETENTION_MS],
      );
    } catch {
      // Retention is best-effort maintenance and never affects delivery.
    }
  }

  // ---------------------------------------------------------------------------
  // Redis adapter (multi-instance fan-out with in-memory fallback)
  // ---------------------------------------------------------------------------

  private async enableRedisAdapter(): Promise<void> {
    if (
      !this.io ||
      this.shuttingDown ||
      this.redisStatus === "connecting" ||
      this.redisStatus === "connected"
    ) {
      return;
    }
    this.redisStatus = "connecting";
    const options = {
      lazyConnect: true,
      connectTimeout: 1_000,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      retryStrategy: () => null,
    };
    const pub = guardRedisClient(new Redis(this.config.redisUrl, options));
    const sub = guardRedisClient(pub.duplicate());
    const onFailure = (): void => {
      if (this.redisPub === pub || this.redisSub === sub) {
        this.degradeRedisAdapter();
      }
    };
    for (const client of [pub, sub]) {
      client.on("error", () => {});
      client.on("close", onFailure);
      client.on("end", onFailure);
    }
    try {
      await Promise.all([pub.connect(), sub.connect()]);
      if (!this.io || this.shuttingDown) {
        pub.disconnect();
        sub.disconnect();
        return;
      }
      this.redisPub = pub;
      this.redisSub = sub;
      this.io.adapter(createAdapter(pub, sub));
      // The Redis adapter queues its pSubscribe/subscribe calls in the
      // constructor; wait until they are active before advertising redis mode
      // so early direct emits (realtime.ready) are never published to a
      // subscription that does not exist yet.
      await sub.ping();
      if (!this.io || this.shuttingDown) {
        return;
      }
      this.adapterMode = "redis";
      this.redisStatus = "connected";
      this.rejoinRooms();
      this.announcePresenceToPeers();
    } catch {
      pub.disconnect();
      sub.disconnect();
      if (this.redisPub === pub) {
        this.redisPub = null;
      }
      if (this.redisSub === sub) {
        this.redisSub = null;
      }
      this.redisStatus = "degraded";
      this.scheduleRedisRetry();
    }
  }

  private degradeRedisAdapter(): void {
    const pub = this.redisPub;
    const sub = this.redisSub;
    this.redisPub = null;
    this.redisSub = null;
    pub?.disconnect();
    sub?.disconnect();
    if (this.adapterMode === "redis" && this.io) {
      try {
        this.io.adapter(this.memoryAdapterCtor as never);
        this.adapterMode = "memory";
        this.remotePresence.clear();
        for (const venueId of this.localPresence.keys()) {
          this.emitPresenceSnapshot(venueId);
        }
        this.rejoinRooms();
      } catch {
        // Keep serving with whichever adapter is active.
      }
    } else {
      this.adapterMode = "memory";
    }
    this.redisStatus = "degraded";
    if (!this.shuttingDown) {
      this.scheduleRedisRetry();
    }
  }

  private scheduleRedisRetry(): void {
    if (this.redisRetryTimer || this.shuttingDown) {
      return;
    }
    this.redisRetryTimer = setTimeout(() => {
      this.redisRetryTimer = null;
      void this.enableRedisAdapter();
    }, REALTIME_REDIS_RETRY_MS);
    this.redisRetryTimer.unref?.();
  }

  private rejoinRooms(): void {
    const io = this.io;
    if (!io) {
      return;
    }
    const nsp = io.of("/");
    for (const socket of nsp.sockets.values()) {
      const data = socket.data as Partial<RealtimeSocketData>;
      if (!data.actor || !data.venueId) {
        continue;
      }
      // Socket.IO caches the namespace adapter on each Socket instance at
      // connection time; after swapping adapters we must refresh it so room
      // joins and direct emits address the active adapter.
      (socket as unknown as { adapter: unknown }).adapter = nsp.adapter;
      const rooms = [
        socket.id,
        venueRoom(data.venueId),
        tenantRoom(data.actor.tenantId),
        userRoom(data.actor.userId),
      ];
      void Promise.resolve(socket.join(rooms)).catch(() => {});
    }
  }

  // ---------------------------------------------------------------------------
  // Event log + delivery
  // ---------------------------------------------------------------------------

  private emitEnvelope(event: RealtimeEventEnvelope): void {
    this.io?.to(venueRoom(event.venueId)).emit(event.type, event);
  }

  private recordLatency(durationMs: number): void {
    this.latencySamples.push(durationMs);
    if (this.latencySamples.length > REALTIME_LATENCY_SAMPLE_SIZE) {
      this.latencySamples.shift();
    }
  }

  /** Resolves a venue's tenant for event bridges; the insert itself runs under RLS. */
  private async tenantIdForVenue(venueId: string): Promise<string | null> {
    const cached = this.venueTenants.get(venueId);
    if (cached) {
      return cached;
    }
    const rows = await this.database.query<{ tenant_id: string }>(
      "select tenant_id from venue where id = $1 limit 1",
      [venueId],
    );
    const tenantId = rows[0]?.tenant_id ?? null;
    if (tenantId) {
      if (this.venueTenants.size >= 500) {
        const oldest = this.venueTenants.keys().next().value;
        if (oldest) {
          this.venueTenants.delete(oldest);
        }
      }
      this.venueTenants.set(venueId, tenantId);
    }
    return tenantId;
  }

  async publish(input: PublishRealtimeEventInput): Promise<RealtimeEventEnvelope> {
    const startedAt = performance.now();
    const typeResult = realtimeEventTypeSchema.safeParse(input.type);
    if (!typeResult.success) {
      throw new ProblemException("validation", {
        detail: "Unknown realtime event type.",
        errors: [
          {
            field: "type",
            code: "invalid_event_type",
            message: `Unknown event type "${String(input.type)}".`,
          },
        ],
      });
    }
    const occurredAt =
      input.occurredAt instanceof Date
        ? input.occurredAt
        : input.occurredAt
          ? new Date(input.occurredAt)
          : new Date();
    if (Number.isNaN(occurredAt.getTime())) {
      throw new ProblemException("validation", {
        detail: "Invalid event timestamp.",
        errors: [
          {
            field: "occurredAt",
            code: "invalid_timestamp",
            message: "occurredAt must be a valid ISO timestamp.",
          },
        ],
      });
    }
    const idempotencyKey = input.idempotencyKey ?? null;
    const payload = input.payload ?? {};
    const context = {
      tenantId: input.tenantId,
      ...(input.actorId ? { userId: input.actorId } : {}),
    };
    const inserted = await this.database.withAppContext(context, async (client) => {
      const result = await client.query<RealtimeEventRow>(
        `insert into realtime_event
           (tenant_id, venue_id, event_type, version, aggregate_id, actor_id, trace_id,
            idempotency_key, occurred_at, payload)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)
         on conflict (venue_id, idempotency_key) do nothing
         returning ${EVENT_COLUMNS}`,
        [
          input.tenantId,
          input.venueId,
          typeResult.data,
          REALTIME_EVENT_VERSION,
          input.aggregateId ?? null,
          input.actorId ?? null,
          input.traceId ?? null,
          idempotencyKey,
          occurredAt,
          JSON.stringify(payload),
        ],
      );
      if (result.rows[0]) {
        return { row: result.rows[0], created: true };
      }
      if (idempotencyKey) {
        const existing = await client.query<RealtimeEventRow>(
          `select ${EVENT_COLUMNS}
           from realtime_event
           where venue_id = $1 and idempotency_key = $2
           limit 1`,
          [input.venueId, idempotencyKey],
        );
        if (existing.rows[0]) {
          return { row: existing.rows[0], created: false };
        }
      }
      return null;
    });
    if (!inserted) {
      throw new Error("Realtime event insert returned no row.");
    }
    const envelope = rowToEnvelope(inserted.row);
    if (inserted.created) {
      this.emitEnvelope(envelope);
      this.publishedEvents += 1;
      this.recordLatency(performance.now() - startedAt);
    }
    return envelope;
  }

  /** Publishes an event when only the venue id is known (bridge from in-process services). */
  async publishForVenue(
    input: Omit<PublishRealtimeEventInput, "tenantId">,
  ): Promise<RealtimeEventEnvelope | null> {
    const tenantId = await this.tenantIdForVenue(input.venueId);
    if (!tenantId) {
      return null;
    }
    return this.publish({ ...input, tenantId });
  }

  async listEvents(
    actor: Actor,
    venueId: string,
    query: RealtimeEventsQuery,
    meta: RequestMeta,
  ): Promise<RealtimeEventsPage> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    const rawAfter = query.after?.trim() || query.last_event_id?.trim() || undefined;
    if (rawAfter !== undefined) {
      const seq = parseRealtimeEventId(rawAfter);
      if (!seq) {
        throw new ProblemException("validation", {
          detail: "Invalid last_event_id cursor.",
          errors: [
            {
              field: "after",
              code: "invalid_event_cursor",
              message: "Use an evt_... id returned by this venue.",
            },
          ],
        });
      }
      const page = await this.queryEventsAfter(actor.tenantId, venueId, seq, query.limit ?? 100);
      return {
        venueId,
        events: page.events,
        lastEventId: page.events.at(-1)?.id ?? rawAfter,
        hasMore: page.hasMore,
      };
    }
    const limit = Math.max(1, Math.min(REALTIME_REPLAY_LIMIT, query.limit ?? 50));
    const events = await this.database.withAppContext(
      { tenantId: actor.tenantId },
      async (client) => {
        const result = await client.query<RealtimeEventRow>(
          `select ${EVENT_COLUMNS}
         from realtime_event
         where venue_id = $1
         order by seq desc
         limit $2`,
          [venueId, limit],
        );
        return result.rows.reverse().map(rowToEnvelope);
      },
    );
    return {
      venueId,
      events,
      lastEventId: events.at(-1)?.id ?? null,
      hasMore: false,
    };
  }

  async getPresence(
    actor: Actor,
    venueId: string,
    meta: RequestMeta,
  ): Promise<ReturnType<typeof presenceSnapshot>> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    return this.presenceForVenue(venueId);
  }

  latencyStats(): RealtimeLatencyStats {
    const sorted = [...this.latencySamples].sort((a, b) => a - b);
    return {
      samples: sorted.length,
      p50Ms: percentile(sorted, 0.5),
      p95Ms: percentile(sorted, 0.95),
      p99Ms: percentile(sorted, 0.99),
      maxMs: sorted.length > 0 ? (sorted[sorted.length - 1] ?? null) : null,
    };
  }

  status(): RealtimeStatus {
    let presenceViewers = 0;
    for (const venueMap of this.localPresence.values()) {
      presenceViewers += venueMap.size;
    }
    return {
      instanceId: this.instanceId,
      adapter: this.adapterMode,
      redis: this.redisStatus,
      connectedSockets: this.io?.of("/").sockets.size ?? 0,
      venues: this.localPresence.size,
      presenceViewers,
      publishedEvents: this.publishedEvents,
      latency: this.latencyStats(),
    };
  }
}
