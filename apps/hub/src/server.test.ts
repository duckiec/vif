import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sha256Payload } from "@vif/db";
import { afterEach, describe, expect, it } from "vitest";
import { HUB_VERSION } from "./config.js";
import { createHub, type Hub } from "./server.js";

interface HubFixture {
  hub: Hub;
  dir: string;
  logs: string[];
  now: Date;
  close: () => Promise<void>;
}

const fixtures: HubFixture[] = [];

afterEach(async () => {
  for (const fixture of fixtures.splice(0)) {
    await fixture.close();
  }
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function createFixture(
  options: { env?: Record<string, string>; now?: Date; fetchImpl?: typeof fetch } = {},
): Promise<HubFixture> {
  const dir = mkdtempSync(join(tmpdir(), "vif-hub-server-"));
  const logs: string[] = [];
  const fixture: HubFixture = {
    hub: undefined as unknown as Hub,
    dir,
    logs,
    now: options.now ?? new Date("2026-12-28T20:00:00.000Z"),
    close: async () => {},
  };
  const hub = await createHub({
    env: {
      HUB_DATA_DIR: dir,
      HUB_VENUE_ID: "ven_test",
      HUB_VENUE_NAME: "Bistro Test",
      HUB_INSTANCE_NAME: "Hub Test",
      HUB_PORT: "4123",
      HUB_LOG_LEVEL: "info",
      HUB_MDNS_ENABLED: "0",
      HUB_CLOUD_API_URL: "http://cloud.test",
      HUB_SYNC_TOKEN: "hub-secret-token",
      HUB_PRINT_INTERVAL_MS: "60000",
      ...(options.env ?? {}),
    },
    cwd: dir,
    now: () => fixture.now,
    loggerDestination: {
      write(line: string) {
        logs.push(line);
      },
    },
    ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
  });
  fixture.hub = hub;
  fixture.close = async () => {
    await hub.close();
    rmSync(dir, { recursive: true, force: true });
  };
  fixtures.push(fixture);
  return fixture;
}

function syncPath(suffix: string): string {
  return `/v1/venues/ven_test/sync/${suffix}`;
}

function orderEntry(
  key: string,
  payload: Record<string, unknown> = {
    tableSessionId: "tses_1",
    items: [{ menuItemId: "mit_1", qty: 1 }],
  },
) {
  return {
    idempotencyKey: key,
    aggregateType: "order",
    aggregateId: "tses_1",
    eventType: "order.send",
    payload,
  };
}

describe("Venue Hub HTTP server", () => {
  it("sends a health heartbeat to the cloud with its token and no secrets", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), ...(init ? { init } : {}) });
      return jsonResponse({
        venueId: "ven_test",
        instanceId: "hub_test",
        recordedAt: "2027-01-01T00:00:00.000Z",
      });
    }) as typeof fetch;
    const fixture = await createFixture({ fetchImpl });
    const result = await fixture.hub.sendHeartbeat();
    expect(result).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("http://cloud.test/v1/venues/ven_test/hub/heartbeat");
    const headers = new Headers(calls[0]?.init?.headers);
    expect(headers.get("authorization")).toBe("Bearer hub-secret-token");
    expect(headers.get("content-type")).toBe("application/json");
    const body = JSON.parse(String(calls[0]?.init?.body)) as Record<string, unknown>;
    expect(body).toMatchObject({
      instanceName: "Hub Test",
      version: HUB_VERSION,
      status: "ok",
      checks: {
        database: "up",
        disk: "ok",
        printer: "ok",
        sync: expect.any(String),
        realtime: 0,
      },
    });
    expect(JSON.stringify(body)).not.toContain("hub-secret-token");
    expect(fixture.logs.join("\n")).not.toContain("hub-secret-token");

    const unconfigured = await createFixture({ env: { HUB_SYNC_TOKEN: "" }, fetchImpl });
    expect(await unconfigured.hub.sendHeartbeat()).toBe(false);
  });

  it("serves health with DB, disk, printer, sync lag, and version, plus discovery and redacted logs", async () => {
    const fixture = await createFixture();
    const health = await fixture.hub.app.inject({
      method: "GET",
      url: "/health",
      headers: { authorization: "Bearer super-secret-request-token" },
    });
    expect(health.statusCode).toBe(200);
    expect(health.headers["access-control-allow-origin"]).toBe("*");
    expect(health.headers["x-hub-version"]).toBe(HUB_VERSION);
    const body = health.json();
    expect(body).toMatchObject({
      status: "ok",
      service: "vif-hub",
      version: HUB_VERSION,
      venueId: "ven_test",
      venueName: "Bistro Test",
      instanceName: "Hub Test",
      port: 4123,
      syncLagMs: 0,
    });
    expect(typeof body.uptimeSeconds).toBe("number");
    expect(body.checks.database).toMatchObject({
      status: "up",
      engine: "sqlite",
      schemaVersion: 1,
    });
    expect(body.checks.disk).toMatchObject({ status: "ok" });
    expect(typeof body.checks.disk.freeBytes).toBe("number");
    expect(body.checks.printer).toMatchObject({
      status: "ok",
      mode: "sandbox",
      online: true,
      queueDepth: 0,
    });
    expect(body.checks.sync).toMatchObject({
      status: "starting",
      configured: true,
      state: "online",
      pendingCount: 0,
      openConflicts: 0,
      lagMs: 0,
      authority: "local",
      cloudApiUrl: "http://cloud.test",
    });
    expect(body.checks.sync.capabilities.serverAuthoritative).toEqual([
      "reservation",
      "payment",
      "fiscal",
    ]);
    expect(body.checks.discovery).toMatchObject({ enabled: false, active: false });
    expect(body.checks.realtime).toEqual({ connections: 0, subscribers: 0 });

    const discovery = await fixture.hub.app.inject({ method: "GET", url: "/.well-known/vif-hub" });
    expect(discovery.statusCode).toBe(200);
    expect(discovery.json()).toMatchObject({
      service: "vif-hub",
      protocolVersion: 1,
      venueId: "ven_test",
      host: "hub.local",
      port: 4123,
      httpUrl: "http://hub.local:4123",
      wsUrl: "ws://hub.local:4123/ws",
      healthUrl: "http://hub.local:4123/health",
      mDNS: { enabled: false, serviceType: "_vif-hub._tcp.local" },
    });
    const discover = await fixture.hub.app.inject({ method: "GET", url: "/discover" });
    expect(discover.json()).toEqual(discovery.json());

    const preflight = await fixture.hub.app.inject({ method: "OPTIONS", url: "/health" });
    expect(preflight.statusCode).toBe(204);
    const missing = await fixture.hub.app.inject({ method: "GET", url: "/nope" });
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toMatchObject({ code: "not_found", status: 404 });

    fixture.hub.logger.info(
      {
        token: "top-secret-token",
        syncToken: "another-secret",
        authorization: "Bearer hidden",
        password: "pw",
      },
      "redaction check",
    );
    const joined = fixture.logs.join("\n");
    expect(joined).toContain("vif-hub");
    expect(joined).toContain('"reqId"');
    expect(joined).toContain("[redacted]");
    expect(joined).not.toContain("super-secret-request-token");
    expect(joined).not.toContain("top-secret-token");
    expect(joined).not.toContain("another-secret");
    expect(joined).not.toContain("Bearer hidden");
  });

  it("queues offline writes idempotently, blocks server-authoritative domains, logs conflicts, and resolves them", async () => {
    const fixture = await createFixture();
    const app = fixture.hub.app;

    const first = await app.inject({
      method: "POST",
      url: syncPath("push"),
      payload: { deviceId: "tablet-1", entries: [orderEntry("queue_order_0001")] },
    });
    expect(first.statusCode).toBe(200);
    expect(first.json()).toMatchObject({
      venueId: "ven_test",
      pendingCount: 1,
      openConflicts: 0,
      state: "syncing",
      hub: { queued: 1, duplicates: 0, blocked: 0, conflicts: 0, rejected: 0 },
    });
    expect(first.json().results[0]).toMatchObject({
      idempotencyKey: "queue_order_0001",
      status: "applied",
      duplicate: false,
      result: { queued: true, localStatus: "pending" },
    });

    const duplicate = await app.inject({
      method: "POST",
      url: syncPath("push"),
      payload: { entries: [orderEntry("queue_order_0001")] },
    });
    expect(duplicate.json().results[0]).toMatchObject({
      status: "duplicate",
      duplicate: true,
    });
    expect(duplicate.json().hub).toMatchObject({ queued: 0, duplicates: 1 });

    const conflict = await app.inject({
      method: "POST",
      url: syncPath("push"),
      payload: {
        entries: [
          orderEntry("queue_order_0001", {
            tableSessionId: "tses_1",
            items: [{ menuItemId: "mit_2", qty: 2 }],
          }),
        ],
      },
    });
    expect(conflict.statusCode).toBe(200);
    const conflictResult = conflict.json().results[0];
    expect(conflictResult).toMatchObject({
      status: "conflict",
      code: "idempotency_conflict",
      duplicate: false,
    });
    expect(typeof conflictResult.conflictId).toBe("string");

    const blocked = await app.inject({
      method: "POST",
      url: syncPath("push"),
      payload: {
        entries: [
          {
            idempotencyKey: "queue_payment_001",
            aggregateType: "payment",
            aggregateId: "chk_1",
            eventType: "payment.completed",
            payload: { amountCents: 4200 },
          },
          {
            idempotencyKey: "queue_fiscal_0001",
            aggregateType: "fiscal_document",
            aggregateId: "fis_1",
            eventType: "fiscal.document.created",
            payload: { amountCents: 4200 },
          },
          {
            idempotencyKey: "queue_reserve_001",
            aggregateType: "reservation",
            aggregateId: "res_1",
            eventType: "reservation.created",
            payload: { partySize: 2 },
          },
          {
            ...orderEntry("queue_badhash_001"),
            payloadHash: "0".repeat(64),
          },
        ],
      },
    });
    expect(blocked.statusCode).toBe(200);
    expect(blocked.json().results.map((item: { status: string }) => item.status)).toEqual([
      "blocked",
      "blocked",
      "blocked",
      "rejected",
    ]);
    expect(blocked.json().results[0]).toMatchObject({
      code: "server_authoritative",
      domain: "payment",
    });
    expect(blocked.json().results[3]).toMatchObject({ code: "payload_hash_mismatch" });

    const withHash = await app.inject({
      method: "POST",
      url: syncPath("push"),
      payload: {
        entries: [
          {
            ...orderEntry("queue_order_0002", { tableSessionId: "tses_2", items: [] }),
            payloadHash: sha256Payload({ tableSessionId: "tses_2", items: [] }),
          },
        ],
      },
    });
    expect(withHash.json().results[0].status).toBe("applied");

    const outbox = await app.inject({ method: "GET", url: syncPath("outbox?status=pending") });
    expect(outbox.json().outbox).toHaveLength(2);
    expect(outbox.json().outbox[0]).toMatchObject({
      venueId: "ven_test",
      status: "pending",
      attempts: 0,
      origin: "hub",
    });
    expect(outbox.json().outbox[0].payloadHash).toMatch(/^[a-f0-9]{64}$/);
    const allOutbox = await app.inject({ method: "GET", url: syncPath("outbox") });
    expect(allOutbox.json().outbox).toHaveLength(2);

    const conflicts = await app.inject({ method: "GET", url: syncPath("conflicts?status=open") });
    expect(conflicts.json().openCount).toBe(1);
    const [conflictRow] = conflicts.json().conflicts;
    expect(conflictRow).toMatchObject({
      entity: "idempotency",
      entityId: "tses_1",
      resolution: null,
      open: true,
      localValue: {
        tableSessionId: "tses_1",
        items: [{ menuItemId: "mit_2", qty: 2 }],
      },
    });
    expect(conflictRow.remoteValue.payload).toMatchObject({ tableSessionId: "tses_1" });

    const invalidResolution = await app.inject({
      method: "POST",
      url: syncPath(`conflicts/${conflictRow.id}/resolve`),
      payload: { resolution: "keep_local" },
    });
    expect(invalidResolution.statusCode).toBe(422);
    const resolved = await app.inject({
      method: "POST",
      url: syncPath(`conflicts/${conflictRow.id}/resolve`),
      payload: { resolution: "keep_remote", note: "Keep first write" },
    });
    expect(resolved.statusCode).toBe(200);
    expect(resolved.json()).toMatchObject({
      openCount: 0,
      conflict: { resolution: "keep_remote", resolutionNote: "Keep first write", open: false },
    });
    const again = await app.inject({
      method: "POST",
      url: syncPath(`conflicts/${conflictRow.id}/resolve`),
      payload: { resolution: "dismissed" },
    });
    expect(again.statusCode).toBe(409);
    expect(again.json().code).toBe("conflict_already_resolved");
    const missingConflict = await app.inject({
      method: "POST",
      url: syncPath("conflicts/does_not_exist/resolve"),
      payload: { resolution: "dismissed" },
    });
    expect(missingConflict.statusCode).toBe(404);

    const status = await app.inject({ method: "GET", url: syncPath("status") });
    expect(status.json()).toMatchObject({
      venueId: "ven_test",
      state: "syncing",
      pendingCount: 2,
      failedCount: 0,
      dlqCount: 0,
      openConflicts: 0,
      counts: { pending: 2 },
      configured: true,
      wanOnline: true,
      probed: false,
      authority: "local",
      capabilities: {
        serverAuthoritative: ["reservation", "payment", "fiscal"],
      },
    });
    expect(status.json().retryPolicy.maxAttempts).toBe(6);

    const wrongVenue = await app.inject({
      method: "POST",
      url: "/v1/venues/ven_other/sync/push",
      payload: { entries: [orderEntry("queue_wrong_0001")] },
    });
    expect(wrongVenue.statusCode).toBe(404);
    expect(wrongVenue.json().code).toBe("venue_not_found");
    const empty = await app.inject({
      method: "POST",
      url: syncPath("push"),
      payload: { entries: [] },
    });
    expect(empty.statusCode).toBe(422);
    expect(empty.json().code).toBe("validation_error");
  });

  it("flushes queued batches to the cloud, handles rejected batches, and supports manual retry", async () => {
    let mode: "reject" | "apply" = "apply";
    let calls = 0;
    let authorized = false;
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls += 1;
      authorized = new Headers(init?.headers).get("authorization") === "Bearer hub-secret-token";
      if (String(input).endsWith("/health")) {
        return jsonResponse({ status: "ok" });
      }
      if (mode === "reject") {
        return jsonResponse({ code: "validation_error" }, 422);
      }
      const body = JSON.parse(String(init?.body)) as {
        entries: Array<{ idempotencyKey: string }>;
      };
      return jsonResponse({
        results: body.entries.map((entry, index) => ({
          idempotencyKey: entry.idempotencyKey,
          status: index === 0 ? "applied" : "duplicate",
          duplicate: index === 1,
          result: { pushed: true },
        })),
        pendingCount: 0,
        openConflicts: 0,
      });
    }) as typeof fetch;
    const fixture = await createFixture({ fetchImpl });
    const app = fixture.hub.app;

    mode = "reject";
    const queued = await app.inject({
      method: "POST",
      url: syncPath("push"),
      payload: {
        entries: [
          orderEntry("flush_order_0001"),
          orderEntry("flush_order_0002", { tableSessionId: "tses_2", items: [] }),
        ],
      },
    });
    expect(queued.json().pendingCount).toBe(2);
    const rejected = await app.inject({ method: "POST", url: syncPath("flush") });
    expect(rejected.statusCode).toBe(200);
    expect(authorized).toBe(true);
    expect(rejected.json().flush).toMatchObject({
      attempted: 2,
      rejected: 2,
      online: true,
      lastError: "cloud_rejected_422",
      pendingCount: 0,
    });
    expect(rejected.json().status.state).toBe("online");
    const afterReject = await app.inject({
      method: "GET",
      url: syncPath("outbox?status=rejected"),
    });
    expect(afterReject.json().outbox).toHaveLength(2);

    const retryOne = await app.inject({
      method: "POST",
      url: syncPath("retry"),
      payload: { idempotencyKey: "flush_order_0001" },
    });
    expect(retryOne.statusCode).toBe(200);
    expect(retryOne.json().reset).toBe(1);
    expect(retryOne.json().status.pendingCount).toBe(1);
    const retryAll = await app.inject({
      method: "POST",
      url: syncPath("retry"),
      payload: {},
    });
    expect(retryAll.json().reset).toBe(1);
    expect(retryAll.json().status.pendingCount).toBe(2);

    mode = "apply";
    const applied = await app.inject({ method: "POST", url: syncPath("flush") });
    expect(applied.json().flush).toMatchObject({
      attempted: 2,
      applied: 1,
      duplicate: 1,
      pendingCount: 0,
      online: true,
    });
    expect(applied.json().status).toMatchObject({
      state: "online",
      pendingCount: 0,
      lastSyncAt: fixture.now.toISOString(),
      lastSuccessAt: fixture.now.toISOString(),
      lastError: null,
      wanOnline: true,
      probed: true,
    });
    const synced = await app.inject({ method: "GET", url: syncPath("outbox?status=synced") });
    expect(synced.json().outbox).toHaveLength(2);
    expect(synced.json().outbox[0].response).toMatchObject({ status: expect.any(String) });
    expect(calls).toBe(2);
    expect(fixture.logs.join("\n")).not.toContain("hub-secret-token");
  });

  it("keeps LAN printing and events alive during a WAN outage and reports offline sync health", async () => {
    const fetchImpl = (async () => {
      throw new TypeError("fetch failed: ENETUNREACH");
    }) as typeof fetch;
    const fixture = await createFixture({ fetchImpl });
    const app = fixture.hub.app;

    await app.inject({
      method: "POST",
      url: syncPath("push"),
      payload: { entries: [orderEntry("outage_order_0001")] },
    });
    const flush = await app.inject({ method: "POST", url: syncPath("flush") });
    expect(flush.json().flush).toMatchObject({
      attempted: 0,
      online: false,
      lastError: "wan_unreachable",
      pendingCount: 1,
    });
    expect(flush.json().status).toMatchObject({
      state: "offline",
      wanOnline: false,
      pendingCount: 1,
    });

    const print = await app.inject({
      method: "POST",
      url: "/v1/venues/ven_test/print/jobs",
      payload: {
        idempotencyKey: "print_outage_0001",
        station: "chaud",
        title: "Ticket pendant panne",
        lines: ["Table C05", "1x Poulet rôti"],
      },
    });
    expect(print.statusCode).toBe(202);
    expect(print.json().job.status).toBe("queued");
    const processed = await fixture.hub.spooler.processDue(fixture.now);
    expect(processed).toMatchObject({ printed: 1 });
    const printedJobId = print.json().job.id;
    const fetchedJob = await app.inject({
      method: "GET",
      url: `/v1/venues/ven_test/print/jobs/${printedJobId}`,
    });
    expect(fetchedJob.json().job.status).toBe("printed");
    expect(existsSync(fetchedJob.json().job.outputPath ?? "")).toBe(true);

    const event = await app.inject({
      method: "POST",
      url: "/v1/venues/ven_test/events",
      payload: {
        channel: "orders",
        event: "order.queued",
        data: { orderId: "ord_outage_1" },
        idempotencyKey: "event_outage_0001",
      },
    });
    expect(event.statusCode).toBe(200);
    expect(event.json()).toMatchObject({ duplicate: false, deliveredTo: 0 });
    const duplicateEvent = await app.inject({
      method: "POST",
      url: "/v1/venues/ven_test/events",
      payload: {
        channel: "orders",
        event: "order.queued",
        data: { orderId: "ord_outage_1" },
        idempotencyKey: "event_outage_0001",
      },
    });
    expect(duplicateEvent.json().duplicate).toBe(true);
    const conflictingEvent = await app.inject({
      method: "POST",
      url: "/v1/venues/ven_test/events",
      payload: {
        channel: "orders",
        event: "order.queued",
        data: { orderId: "ord_other" },
        idempotencyKey: "event_outage_0001",
      },
    });
    expect(conflictingEvent.statusCode).toBe(409);

    fixture.now = new Date(fixture.now.getTime() + 70_000);
    const health = await app.inject({ method: "GET", url: "/health" });
    expect(health.statusCode).toBe(200);
    const healthBody = health.json();
    expect(healthBody.status).toBe("degraded");
    expect(healthBody.syncLagMs).toBeGreaterThan(60_000);
    expect(healthBody.checks.sync).toMatchObject({
      status: "offline",
      wanOnline: false,
      pendingCount: 1,
    });
    expect(healthBody.checks.printer.status).toBe("ok");
    expect(healthBody.checks.printer.printed).toBe(1);
  });

  it("validates print spooler endpoints, dedupes jobs, and retries failed jobs", async () => {
    const fixture = await createFixture();
    const app = fixture.hub.app;
    const printers = await app.inject({
      method: "GET",
      url: "/v1/venues/ven_test/print/printers",
    });
    expect(printers.json().printers[0]).toMatchObject({ id: "default", mode: "sandbox" });

    const created = await app.inject({
      method: "POST",
      url: "/v1/venues/ven_test/print/jobs",
      payload: {
        idempotencyKey: "print_api_00001",
        station: "froid",
        title: "Ticket froid",
        lines: ["Table C01", "1x Salade"],
        metadata: { orderId: "ord_1" },
      },
    });
    expect(created.statusCode).toBe(202);
    const job = created.json().job;
    expect(job).toMatchObject({
      status: "queued",
      printerId: "default",
      station: "froid",
      attempts: 0,
      maxAttempts: 6,
    });
    const duplicate = await app.inject({
      method: "POST",
      url: "/v1/venues/ven_test/print/jobs",
      payload: {
        idempotencyKey: "print_api_00001",
        station: "froid",
        title: "Ticket froid",
        lines: ["Table C01", "1x Salade"],
        metadata: { orderId: "ord_1" },
      },
    });
    expect(duplicate.statusCode).toBe(200);
    expect(duplicate.json()).toMatchObject({ duplicate: true, job: { id: job.id } });
    const conflict = await app.inject({
      method: "POST",
      url: "/v1/venues/ven_test/print/jobs",
      payload: {
        idempotencyKey: "print_api_00001",
        title: "Different",
        lines: ["Other"],
      },
    });
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json()).toMatchObject({ code: "idempotency_conflict", existingJobId: job.id });

    const unknownPrinter = await app.inject({
      method: "POST",
      url: "/v1/venues/ven_test/print/jobs",
      payload: { printerId: "ghost", title: "Test", lines: ["x"] },
    });
    expect(unknownPrinter.statusCode).toBe(404);
    expect(unknownPrinter.json().code).toBe("printer_not_found");

    const processed = await fixture.hub.spooler.processDue(fixture.now);
    expect(processed.printed).toBe(1);
    const jobAfter = await app.inject({
      method: "GET",
      url: `/v1/venues/ven_test/print/jobs/${job.id}`,
    });
    expect(jobAfter.json().job).toMatchObject({ status: "printed", attempts: 1 });
    const list = await app.inject({
      method: "GET",
      url: "/v1/venues/ven_test/print/jobs?status=printed",
    });
    expect(list.json().jobs).toHaveLength(1);
    const retryPrinted = await app.inject({
      method: "POST",
      url: `/v1/venues/ven_test/print/jobs/${job.id}/retry`,
    });
    expect(retryPrinted.statusCode).toBe(409);
    expect(retryPrinted.json().code).toBe("print_job_not_retryable");
    const missingJob = await app.inject({
      method: "GET",
      url: "/v1/venues/ven_test/print/jobs/prj_missing",
    });
    expect(missingJob.statusCode).toBe(404);
    const printStatus = await app.inject({
      method: "GET",
      url: "/v1/venues/ven_test/print/status",
    });
    expect(printStatus.json().printer).toMatchObject({ status: "ok", printed: 1 });

    const failedJob = fixture.hub.store.enqueuePrintJob({
      printerId: "default",
      title: "Retry me",
      lines: ["x"],
      idempotencyKey: "print_api_00002",
      now: fixture.now,
    }).job;
    fixture.hub.store.failPrintJob(failedJob.id, "paper_jam", fixture.now);
    const retried = await app.inject({
      method: "POST",
      url: `/v1/venues/ven_test/print/jobs/${failedJob.id}/retry`,
    });
    expect(retried.statusCode).toBe(200);
    expect(retried.json().job).toMatchObject({ status: "queued", attempts: 0, lastError: null });
  });
});
