import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { type HubConfig, resolveHubConfig } from "./config.js";
import { HubStore } from "./db.js";
import { createHubLogger } from "./logger.js";
import { HubRealtime } from "./realtime.js";
import { HubSyncAgent } from "./sync-agent.js";

interface TestContext {
  dir: string;
  config: HubConfig;
  store: HubStore;
  realtime: HubRealtime;
  agent: HubSyncAgent;
  logLines: string[];
  cleanup: () => void;
}

const contexts: TestContext[] = [];

afterEach(() => {
  for (const context of contexts.splice(0)) {
    context.cleanup();
  }
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function entry(key: string, aggregateId = "tses_1", payload: Record<string, unknown> = {}) {
  return {
    idempotencyKey: key,
    aggregateType: "order",
    aggregateId,
    eventType: "order.send",
    payload,
  } as const;
}

function createContext(
  options: {
    token?: string | null;
    fetchImpl?: typeof fetch;
    now?: () => Date;
    extraEnv?: Record<string, string>;
  } = {},
): TestContext {
  const dir = mkdtempSync(join(tmpdir(), "vif-hub-sync-"));
  const config = resolveHubConfig(
    {
      HUB_DATA_DIR: dir,
      HUB_VENUE_ID: "ven_test",
      HUB_CLOUD_API_URL: "http://cloud.test",
      HUB_MDNS_ENABLED: "0",
      HUB_LOG_LEVEL: "silent",
      HUB_SYNC_MAX_ATTEMPTS: "2",
      ...(options.token === null ? {} : { HUB_SYNC_TOKEN: options.token ?? "hub-secret-token" }),
      ...(options.extraEnv ?? {}),
    },
    { cwd: dir },
  );
  const logLines: string[] = [];
  const logger = createHubLogger(config, {
    destination: {
      write(line: string) {
        logLines.push(line);
      },
    },
  }).logger;
  const store = new HubStore(config.dbPath);
  const now = options.now ?? (() => new Date("2026-12-28T18:00:00.000Z"));
  const realtime = new HubRealtime({ store, config, logger, now });
  const agent = new HubSyncAgent({
    store,
    realtime,
    config,
    logger,
    now,
    ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
  });
  const context: TestContext = {
    dir,
    config,
    store,
    realtime,
    agent,
    logLines,
    cleanup: () => {
      store.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
  contexts.push(context);
  return context;
}

describe("hub sync agent", () => {
  it("keeps the queue intact during a WAN outage and replays once on restore", async () => {
    const t0 = new Date("2026-12-28T18:00:00.000Z");
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    let online = false;
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, ...(init ? { init } : {}) });
      if (!online) {
        throw new TypeError("fetch failed: ECONNREFUSED");
      }
      const body = JSON.parse(String(init?.body)) as {
        entries: Array<{ idempotencyKey: string }>;
      };
      return jsonResponse({
        venueId: "ven_test",
        serverTime: "2026-12-28T18:00:30.000Z",
        results: body.entries.map((item, index) => ({
          idempotencyKey: item.idempotencyKey,
          status: index === 1 ? "duplicate" : "applied",
          duplicate: index === 1,
          attempts: 1,
          retryable: false,
          result: { orderId: `ord_${index}` },
        })),
        pendingCount: 0,
        openConflicts: 0,
      });
    }) as typeof fetch;
    const context = createContext({ fetchImpl });

    context.store.enqueueSync(entry("wan_order_a_0001", "tses_a", { items: [] }), t0);
    context.store.enqueueSync(entry("wan_order_b_0002", "tses_b", { items: [] }), t0);

    const outage = await context.agent.runOnce(new Date(t0.getTime() + 30_000), {
      ignoreBackoff: true,
    });
    expect(outage).toMatchObject({
      configured: true,
      online: false,
      attempted: 0,
      pendingCount: 2,
      lastError: "wan_unreachable",
    });
    expect(context.store.outboxStatusCounts()).toEqual({ pending: 2 });
    expect(context.store.listOutbox().every((item) => item.attempts === 0)).toBe(true);
    expect(calls).toHaveLength(1);

    const statusDuringOutage = context.agent.status(new Date(t0.getTime() + 30_000));
    expect(statusDuringOutage).toMatchObject({
      configured: true,
      wanOnline: false,
      state: "offline",
      pendingCount: 2,
      lagMs: 30_000,
      lastError: "wan_unreachable",
    });
    expect(statusDuringOutage.nextAttemptAt).not.toBeNull();

    // Backoff prevents hammering the cloud while WAN is down.
    const backoffCall = await context.agent.runOnce(new Date(t0.getTime() + 30_500));
    expect(backoffCall.attempted).toBe(0);
    expect(calls).toHaveLength(1);

    online = true;
    const restored = await context.agent.runOnce(new Date(t0.getTime() + 35_000), {
      ignoreBackoff: true,
    });
    expect(restored).toMatchObject({
      online: true,
      attempted: 2,
      applied: 1,
      duplicate: 1,
      pendingCount: 0,
      lastError: null,
    });
    expect(calls[1]?.url).toBe("http://cloud.test/v1/venues/ven_test/sync/push");
    const headers = new Headers(calls[1]?.init?.headers);
    expect(headers.get("authorization")).toBe("Bearer hub-secret-token");
    const pushed = JSON.parse(String(calls[1]?.init?.body)) as {
      deviceId: string;
      entries: Array<{ idempotencyKey: string; aggregateType: string; eventType: string }>;
    };
    expect(pushed.deviceId).toBe("hub:hub_ven_test");
    expect(pushed.entries.map((item) => item.idempotencyKey).sort()).toEqual([
      "wan_order_a_0001",
      "wan_order_b_0002",
    ]);
    expect(pushed.entries.every((item) => item.aggregateType === "order")).toBe(true);
    expect(pushed.entries.every((item) => item.eventType === "order.send")).toBe(true);
    const statusAfter = context.agent.status(new Date(t0.getTime() + 35_000));
    expect(statusAfter).toMatchObject({
      state: "online",
      pendingCount: 0,
      wanOnline: true,
      lagMs: 0,
      lastError: null,
      counts: { synced: 2 },
    });
    const events = context.store.listEvents("ven_test", 0, ["sync"], 50);
    expect(events.map((event) => event.event)).toEqual(
      expect.arrayContaining(["sync.status", "sync.entry.synced"]),
    );
    expect(JSON.stringify(events)).not.toContain("hub-secret-token");
  });

  it("maps applied, duplicate, conflict, rejected, blocked, failed, and DLQ results", async () => {
    const now = new Date("2026-12-28T18:10:00.000Z");
    let mode: "mixed" | "retry-failed" = "mixed";
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith("/health")) {
        return jsonResponse({ status: "ok" });
      }
      const body = JSON.parse(String(init?.body)) as {
        entries: Array<{ idempotencyKey: string }>;
      };
      if (mode === "retry-failed") {
        return jsonResponse({
          results: body.entries.map((item) => ({
            idempotencyKey: item.idempotencyKey,
            status: "failed",
            code: "cloud_overloaded",
            detail: "Temporary cloud error",
            retryable: true,
          })),
        });
      }
      const byKey: Record<string, Record<string, unknown>> = {
        sync_applied_0001: { status: "applied", result: { orderId: "ord_1" } },
        sync_duplicate_002: { status: "duplicate", duplicate: true },
        sync_conflict_0003: {
          status: "conflict",
          code: "session_already_open",
          detail: "Table already seated",
          conflictId: "sconf_123",
          result: { localValue: { covers: 2 }, remoteValue: { covers: 4 } },
        },
        sync_rejected_0004: {
          status: "rejected",
          code: "validation_error",
          detail: "Invalid item",
          errors: [{ field: "items", code: "invalid", message: "bad" }],
        },
        sync_blocked_00005: {
          status: "blocked",
          code: "server_authoritative",
          domain: "payment",
          detail: "Server authoritative",
        },
        sync_failed_00006: {
          status: "failed",
          code: "conflict_retry",
          detail: "Try again",
          retryable: true,
        },
        sync_dlq_0000007: { status: "dlq", code: "dlq", detail: "Dead" },
      };
      return jsonResponse({
        results: body.entries.map((item) => ({
          idempotencyKey: item.idempotencyKey,
          ...(byKey[item.idempotencyKey] ?? { status: "rejected", code: "missing" }),
        })),
      });
    }) as typeof fetch;
    const context = createContext({ fetchImpl, now: () => now });

    const keys = [
      "sync_applied_0001",
      "sync_duplicate_002",
      "sync_conflict_0003",
      "sync_rejected_0004",
      "sync_blocked_00005",
      "sync_failed_00006",
      "sync_dlq_0000007",
    ];
    for (const key of keys) {
      context.store.enqueueSync({ ...entry(key, `agg_${key}`, { key }), maxAttempts: 2 }, now);
    }

    const summary = await context.agent.runOnce(now, { ignoreBackoff: true });
    expect(summary).toMatchObject({
      attempted: 7,
      applied: 1,
      duplicate: 1,
      conflict: 1,
      rejected: 1,
      blocked: 1,
      failed: 1,
      dlq: 1,
      online: true,
    });
    expect(context.store.getOutboxEntry("sync_applied_0001")?.status).toBe("synced");
    expect(context.store.getOutboxEntry("sync_duplicate_002")?.status).toBe("synced");
    expect(context.store.getOutboxEntry("sync_conflict_0003")?.status).toBe("conflict");
    expect(context.store.getOutboxEntry("sync_conflict_0003")?.response).toMatchObject({
      conflictId: "sconf_123",
      code: "session_already_open",
    });
    expect(context.store.getOutboxEntry("sync_rejected_0004")).toMatchObject({
      status: "rejected",
      lastError: "Invalid item",
    });
    expect(context.store.getOutboxEntry("sync_blocked_00005")).toMatchObject({
      status: "blocked",
      lastError: "server_authoritative",
    });
    expect(context.store.getOutboxEntry("sync_failed_00006")).toMatchObject({
      status: "failed",
      attempts: 1,
      lastError: "Try again",
    });
    expect(context.store.getOutboxEntry("sync_failed_00006")?.nextAttemptAt).toBe(
      "2026-12-28T18:10:01.000Z",
    );
    expect(context.store.getOutboxEntry("sync_dlq_0000007")).toMatchObject({
      status: "dlq",
      lastError: "Dead",
    });
    expect(context.store.getOutboxEntry("sync_dlq_0000007")?.deadLetteredAt).toBe(
      now.toISOString(),
    );

    const conflicts = context.store.listConflicts({ status: "open" });
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]).toMatchObject({
      entity: "cloud_sync_conflict",
      entityId: "sconf_123",
      localValue: { key: "sync_conflict_0003" },
    });
    const resolved = context.store.resolveConflict(conflicts[0]?.id ?? "", {
      resolution: "keep_remote",
      note: "Table already seated",
      now,
    });
    expect(resolved).toMatchObject({
      resolution: "keep_remote",
      resolutionNote: "Table already seated",
    });

    const events = context.store
      .listEvents("ven_test", 0, ["sync"], 100)
      .map((event) => event.event);
    expect(events).toEqual(
      expect.arrayContaining([
        "sync.entry.synced",
        "sync.conflict",
        "sync.entry.rejected",
        "sync.entry.blocked",
        "sync.entry.failed",
        "sync.entry.dlq",
        "sync.status",
      ]),
    );

    // Second cloud failure moves the retried entry past maxAttempts into DLQ.
    mode = "retry-failed";
    const second = await context.agent.runOnce(new Date(now.getTime() + 2_000), {
      ignoreBackoff: true,
    });
    expect(second).toMatchObject({ attempted: 1, dlq: 1, failed: 0 });
    const dead = context.store.getOutboxEntry("sync_failed_00006");
    expect(dead).toMatchObject({ status: "dlq", attempts: 2 });
    expect(dead?.deadLetteredAt).not.toBeNull();
    expect(context.logLines.join("\n")).not.toContain("hub-secret-token");
  });

  it("handles auth failures, rejected batches, idle health probes, and unconfigured mode", async () => {
    let responseStatus = 401;
    let healthStatus = 200;
    const fetchImpl = (async (input: RequestInfo | URL) => {
      if (String(input).endsWith("/health")) {
        return jsonResponse({ status: healthStatus === 200 ? "ok" : "degraded" }, healthStatus);
      }
      return jsonResponse({ code: "error" }, responseStatus);
    }) as typeof fetch;
    const now = new Date("2026-12-28T18:20:00.000Z");
    const context = createContext({ fetchImpl, now: () => now });
    context.store.enqueueSync(entry("auth_order_0001"), now);

    const unauthorized = await context.agent.runOnce(now, { ignoreBackoff: true });
    expect(unauthorized).toMatchObject({
      attempted: 0,
      online: true,
      pendingCount: 1,
      lastError: "cloud_auth_failed",
    });
    expect(context.store.getOutboxEntry("auth_order_0001")).toMatchObject({
      status: "pending",
      attempts: 0,
    });
    expect(context.agent.status(now)).toMatchObject({
      wanOnline: true,
      probed: true,
      lastError: "cloud_auth_failed",
      pendingCount: 1,
    });

    responseStatus = 422;
    const rejected = await context.agent.runOnce(now, { ignoreBackoff: true });
    expect(rejected).toMatchObject({ attempted: 1, rejected: 1, lastError: "cloud_rejected_422" });
    expect(context.store.getOutboxEntry("auth_order_0001")).toMatchObject({
      status: "rejected",
      lastError: "cloud_rejected_422",
    });

    healthStatus = 503;
    const probeDown = await context.agent.runOnce(now, { ignoreBackoff: true });
    expect(probeDown).toMatchObject({ attempted: 0, online: false, lastError: "cloud_http_503" });
    expect(context.agent.status(now).wanOnline).toBe(false);

    healthStatus = 200;
    const probeUp = await context.agent.runOnce(now, { ignoreBackoff: true });
    expect(probeUp).toMatchObject({ attempted: 0, online: true, lastError: null });
    expect(context.agent.status(now).wanOnline).toBe(true);

    const unconfigured = createContext({ token: null });
    const summary = await unconfigured.agent.flush();
    expect(summary).toMatchObject({ configured: false, attempted: 0 });
    expect(unconfigured.agent.status(now)).toMatchObject({
      configured: false,
      state: "online",
      pendingCount: 0,
    });
  });

  it("survives hub restarts with outbox, conflicts, and events intact", async () => {
    const now = new Date("2026-12-28T18:30:00.000Z");
    const context = createContext({
      now: () => now,
      fetchImpl: (async () => {
        throw new TypeError("offline");
      }) as typeof fetch,
    });
    context.store.enqueueSync(entry("restart_order_0001"), now);
    context.store.recordConflict({
      entity: "idempotency",
      entityId: "agg_1",
      localValue: { a: 1 },
      remoteValue: { a: 2 },
      now,
    });
    context.store.appendEvent({
      venueId: "ven_test",
      channel: "orders",
      event: "order.queued",
      data: { orderId: "ord_1" },
      idempotencyKey: "event_restart_0001",
      now,
    });
    context.store.close();
    const reopened = new HubStore(context.config.dbPath);
    expect(reopened.outboxStatusCounts()).toEqual({ pending: 1 });
    expect(reopened.listConflicts({ status: "open" })).toHaveLength(1);
    const events = reopened.listEvents("ven_test", 0, ["orders"], 10);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ event: "order.queued", data: { orderId: "ord_1" } });
    reopened.close();
    // The context cleanup closes its store again; recreate context cleanup by
    // removing it since we already closed and will recreate for cleanup.
    context.cleanup = () => {
      rmSync(context.dir, { recursive: true, force: true });
    };
    rmSync(context.dir, { recursive: true, force: true });
  });
});
