import { randomUUID } from "node:crypto";
import type { IncomingMessage, Server } from "node:http";
import type { Duplex } from "node:stream";
import type { Logger } from "pino";
import { WebSocket, WebSocketServer } from "ws";
import { HUB_PROTOCOL_VERSION, HUB_SERVICE_NAME, HUB_VERSION, type HubConfig } from "./config.js";
import {
  type AppendEventResult,
  EventIdempotencyConflictError,
  type HubEventRecord,
  type HubStore,
} from "./db.js";

/**
 * LAN WebSocket hub (STEP-020).
 *
 * Tablets and KDS connect to `/ws`, subscribe to the venue with optional channel
 * filters, and receive replayed and live events persisted in SQLite (`hub_event`)
 * so reconnects survive hub restarts without gaps.
 */

interface ClientState {
  connectionId: string;
  alive: boolean;
  subscribed: boolean;
  channels: Set<string> | null;
  surface: string | null;
  deviceId: string | null;
}

export interface PublishEventInput {
  venueId?: string;
  channel: string;
  event: string;
  data?: Record<string, unknown>;
  idempotencyKey?: string;
}

export interface PublishEventResult {
  event: HubEventRecord;
  duplicate: boolean;
  deliveredTo: number;
}

export interface HubRealtimeOptions {
  store: HubStore;
  config: HubConfig;
  logger: Logger;
  now?: () => Date;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export class EventConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EventConflictError";
  }
}

export class HubRealtime {
  private readonly wss = new WebSocketServer({
    noServer: true,
    perMessageDeflate: false,
    maxPayload: 128 * 1024,
  });
  private readonly clients = new Map<WebSocket, ClientState>();
  private readonly now: () => Date;
  private server: Server | null = null;
  private upgradeListener:
    | ((request: IncomingMessage, socket: Duplex, head: Buffer) => void)
    | null = null;
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private closing = false;

  constructor(private readonly options: HubRealtimeOptions) {
    this.now = options.now ?? (() => new Date());
    this.wss.on("connection", (ws, request) => this.handleConnection(ws, request));
  }

  attach(server: Server): void {
    if (this.server) {
      return;
    }
    this.server = server;
    this.upgradeListener = (request, socket, head) => this.handleUpgrade(request, socket, head);
    server.on("upgrade", this.upgradeListener);
  }

  private handleUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer): void {
    let pathname = "/";
    try {
      pathname = new URL(request.url ?? "/", "http://hub.local").pathname;
    } catch {
      pathname = "";
    }
    if (pathname !== "/ws") {
      socket.write("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }
    this.wss.handleUpgrade(request, socket, head, (ws) => {
      this.wss.emit("connection", ws, request);
    });
  }

  startHeartbeat(): void {
    if (this.heartbeatTimer) {
      return;
    }
    const interval = Math.max(50, this.options.config.heartbeatMs);
    this.heartbeatTimer = setInterval(() => {
      for (const [ws, state] of this.clients.entries()) {
        if (!state.alive) {
          ws.terminate();
          this.clients.delete(ws);
          continue;
        }
        state.alive = false;
        try {
          ws.ping();
        } catch {
          ws.terminate();
        }
      }
    }, interval);
    this.heartbeatTimer.unref();
  }

  stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private handleConnection(ws: WebSocket, request: IncomingMessage): void {
    const connectionId = `ws_${randomUUID().replaceAll("-", "").slice(0, 12)}`;
    const state: ClientState = {
      connectionId,
      alive: true,
      subscribed: false,
      channels: null,
      surface: null,
      deviceId: null,
    };
    this.clients.set(ws, state);
    ws.on("pong", () => {
      state.alive = true;
    });
    ws.on("close", () => {
      this.clients.delete(ws);
      this.broadcastPresence();
    });
    ws.on("error", (error) => {
      this.options.logger.debug(
        { connectionId, err: error instanceof Error ? error.message : String(error) },
        "[hub-ws] socket error",
      );
      this.clients.delete(ws);
    });
    ws.on("message", (raw) => {
      this.handleMessage(ws, state, raw);
    });

    this.send(ws, {
      type: "welcome",
      service: HUB_SERVICE_NAME,
      protocolVersion: HUB_PROTOCOL_VERSION,
      version: HUB_VERSION,
      instanceId: this.options.config.instanceId,
      venueId: this.options.config.venueId,
      connectionId,
      serverTime: this.now().toISOString(),
      heartbeatMs: this.options.config.heartbeatMs,
      remoteAddress: request.socket.remoteAddress ?? null,
    });
  }

  private handleMessage(ws: WebSocket, state: ClientState, raw: WebSocket.RawData): void {
    let parsed: unknown;
    try {
      let text: string;
      if (typeof raw === "string") {
        text = raw;
      } else if (Buffer.isBuffer(raw)) {
        text = raw.toString("utf8");
      } else if (Array.isArray(raw)) {
        text = Buffer.concat(raw).toString("utf8");
      } else if (raw instanceof ArrayBuffer) {
        text = Buffer.from(raw).toString("utf8");
      } else {
        text = String(raw);
      }
      parsed = JSON.parse(text);
    } catch {
      this.sendError(ws, "invalid_json", "Message must be valid JSON.");
      return;
    }
    if (!isRecord(parsed) || typeof parsed.type !== "string") {
      this.sendError(ws, "invalid_message", "Message must include a type.");
      return;
    }
    if (parsed.type === "ping") {
      this.send(ws, {
        type: "pong",
        serverTime: this.now().toISOString(),
        ...(parsed.t !== undefined ? { t: parsed.t } : {}),
      });
      return;
    }
    if (parsed.type === "subscribe") {
      this.handleSubscribe(ws, state, parsed);
      return;
    }
    if (parsed.type === "unsubscribe") {
      state.subscribed = false;
      state.channels = null;
      this.send(ws, { type: "unsubscribed", connectionId: state.connectionId });
      this.broadcastPresence();
      return;
    }
    this.sendError(ws, "unsupported_message", `Unsupported message type "${parsed.type}".`);
  }

  private handleSubscribe(
    ws: WebSocket,
    state: ClientState,
    message: Record<string, unknown>,
  ): void {
    const config = this.options.config;
    if (message.venueId !== undefined) {
      if (typeof message.venueId !== "string" || message.venueId !== config.venueId) {
        this.sendError(ws, "venue_mismatch", "This hub only serves the configured venue.");
        return;
      }
    }
    let channels: Set<string> | null = null;
    if (message.channels !== undefined) {
      if (
        !Array.isArray(message.channels) ||
        !message.channels.every((entry) => typeof entry === "string" && entry.trim().length > 0)
      ) {
        this.sendError(ws, "invalid_channels", "channels must be an array of non-empty strings.");
        return;
      }
      if (message.channels.length > 0) {
        channels = new Set(message.channels.map((entry) => (entry as string).trim()));
      }
    }
    let lastEventId: number | null = null;
    if (message.lastEventId !== undefined) {
      if (
        typeof message.lastEventId !== "number" ||
        !Number.isInteger(message.lastEventId) ||
        message.lastEventId < 0
      ) {
        this.sendError(ws, "invalid_last_event_id", "lastEventId must be a non-negative integer.");
        return;
      }
      lastEventId = message.lastEventId;
    }
    state.subscribed = true;
    state.channels = channels;
    state.surface = typeof message.surface === "string" ? message.surface.slice(0, 64) : null;
    state.deviceId = typeof message.deviceId === "string" ? message.deviceId.slice(0, 128) : null;

    let replayed = 0;
    if (lastEventId !== null) {
      const events = this.options.store.listEvents(
        config.venueId,
        lastEventId,
        channels ? [...channels] : null,
        500,
      );
      for (const event of events) {
        this.send(ws, this.eventEnvelope(event, true));
        replayed += 1;
      }
    }
    this.send(ws, {
      type: "subscribed",
      venueId: config.venueId,
      connectionId: state.connectionId,
      channels: channels ? [...channels] : null,
      replayed,
      serverTime: this.now().toISOString(),
    });
    this.options.logger.info(
      {
        connectionId: state.connectionId,
        venueId: config.venueId,
        channels: channels ? [...channels] : null,
        surface: state.surface,
        deviceId: state.deviceId,
        replayed,
      },
      "[hub-ws] subscribed",
    );
    this.broadcastPresence();
  }

  private sendError(ws: WebSocket, code: string, detail: string): void {
    this.send(ws, { type: "error", code, detail });
  }

  private send(ws: WebSocket, message: Record<string, unknown>): boolean {
    if (ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    try {
      ws.send(JSON.stringify(message));
      return true;
    } catch {
      return false;
    }
  }

  private eventEnvelope(event: HubEventRecord, replay: boolean): Record<string, unknown> {
    return {
      type: "event",
      id: event.id,
      venueId: event.venueId,
      channel: event.channel,
      event: event.event,
      data: event.data,
      createdAt: event.createdAt,
      ...(replay ? { replay: true } : {}),
    };
  }

  private matches(state: ClientState, event: HubEventRecord, venueId: string): boolean {
    if (!state.subscribed || event.venueId !== venueId) {
      return false;
    }
    return state.channels === null || state.channels.has(event.channel);
  }

  private broadcastEvent(event: HubEventRecord): number {
    const envelope = this.eventEnvelope(event, false);
    let delivered = 0;
    for (const [ws, state] of this.clients.entries()) {
      if (!this.matches(state, event, this.options.config.venueId)) {
        continue;
      }
      if (this.send(ws, envelope)) {
        delivered += 1;
      }
    }
    return delivered;
  }

  private broadcastPresence(): void {
    const subscribers = this.subscriberCount(this.options.config.venueId);
    const message = {
      type: "presence",
      venueId: this.options.config.venueId,
      subscribers,
      serverTime: this.now().toISOString(),
    };
    for (const [ws, state] of this.clients.entries()) {
      if (state.subscribed) {
        this.send(ws, message);
      }
    }
  }

  publish(input: PublishEventInput): PublishEventResult {
    const config = this.options.config;
    const venueId = input.venueId ?? config.venueId;
    if (venueId !== config.venueId) {
      throw new Error(`Hub only serves venue ${config.venueId}.`);
    }
    let appended: AppendEventResult;
    try {
      appended = this.options.store.appendEvent({
        venueId,
        channel: input.channel,
        event: input.event,
        data: input.data ?? {},
        idempotencyKey: input.idempotencyKey ?? null,
        retentionLimit: config.eventRetentionLimit,
        now: this.now(),
      });
    } catch (error) {
      if (error instanceof EventIdempotencyConflictError) {
        throw new EventConflictError(error.message);
      }
      throw error;
    }
    if (appended.duplicate) {
      return { event: appended.event, duplicate: true, deliveredTo: 0 };
    }
    const deliveredTo = this.broadcastEvent(appended.event);
    this.options.logger.debug(
      {
        eventId: appended.event.id,
        channel: appended.event.channel,
        event: appended.event.event,
        deliveredTo,
      },
      "[hub-ws] published",
    );
    return { event: appended.event, duplicate: false, deliveredTo };
  }

  connectionCount(): number {
    return this.clients.size;
  }

  subscriberCount(venueId: string = this.options.config.venueId): number {
    let count = 0;
    for (const state of this.clients.values()) {
      if (state.subscribed && this.options.config.venueId === venueId) {
        count += 1;
      }
    }
    return count;
  }

  async close(): Promise<void> {
    if (this.closing) {
      return;
    }
    this.closing = true;
    this.stopHeartbeat();
    if (this.server && this.upgradeListener) {
      this.server.off("upgrade", this.upgradeListener);
      this.upgradeListener = null;
    }
    for (const ws of this.clients.keys()) {
      try {
        ws.terminate();
      } catch {
        // ignore sockets already closed
      }
    }
    this.clients.clear();
    await new Promise<void>((resolve) => {
      this.wss.close(() => resolve());
    });
  }
}
