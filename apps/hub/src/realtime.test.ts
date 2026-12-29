import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { createHub, type Hub } from "./server.js";

interface HubFixture {
  hub: Hub;
  dir: string;
  url: string;
  clients: TestSocket[];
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

async function createFixture(dir?: string): Promise<HubFixture> {
  const dataDir = dir ?? mkdtempSync(join(tmpdir(), "vif-hub-ws-"));
  const hub = await createHub({
    env: {
      HUB_DATA_DIR: dataDir,
      HUB_VENUE_ID: "ven_test",
      HUB_VENUE_NAME: "Bistro Test",
      HUB_INSTANCE_NAME: "Hub Test",
      HUB_MDNS_ENABLED: "0",
      HUB_LOG_LEVEL: "silent",
      HUB_PRINT_INTERVAL_MS: "60000",
    },
    cwd: dataDir,
    fetchImpl: (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith("/health")) {
        return jsonResponse({ status: "ok" });
      }
      const body = JSON.parse(String(init?.body)) as {
        entries: Array<{ idempotencyKey: string }>;
      };
      return jsonResponse({
        results: body.entries.map((entry) => ({
          idempotencyKey: entry.idempotencyKey,
          status: "applied",
        })),
      });
    }) as typeof fetch,
  });
  await hub.app.listen({ port: 0, host: "127.0.0.1" });
  const address = hub.app.server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  const fixture: HubFixture = {
    hub,
    dir: dataDir,
    url: `ws://127.0.0.1:${port}/ws`,
    clients: [],
    close: async () => {
      for (const client of fixture.clients) {
        await client.close();
      }
      await hub.close();
      if (!dir) {
        rmSync(dataDir, { recursive: true, force: true });
      }
    },
  };
  fixtures.push(fixture);
  return fixture;
}

class TestSocket {
  private readonly ws: WebSocket;
  private readonly buffered: Array<Record<string, unknown>> = [];
  private readonly waiters: Array<{
    predicate: (message: Record<string, unknown>) => boolean;
    resolve: (message: Record<string, unknown>) => void;
    reject: (error: Error) => void;
    timer: NodeJS.Timeout;
  }> = [];

  constructor(url: string) {
    this.ws = new WebSocket(url);
    this.ws.on("message", (data) => {
      const message = JSON.parse(data.toString()) as Record<string, unknown>;
      const waiterIndex = this.waiters.findIndex((waiter) => waiter.predicate(message));
      if (waiterIndex >= 0) {
        const [waiter] = this.waiters.splice(waiterIndex, 1);
        if (waiter) {
          clearTimeout(waiter.timer);
          waiter.resolve(message);
        }
        return;
      }
      this.buffered.push(message);
    });
  }

  open(): Promise<void> {
    if (this.ws.readyState === WebSocket.OPEN) {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      this.ws.once("open", () => resolve());
      this.ws.once("error", (error) => reject(error));
    });
  }

  sendRaw(text: string): void {
    this.ws.send(text);
  }

  send(message: Record<string, unknown>): void {
    this.ws.send(JSON.stringify(message));
  }

  waitFor(
    predicate: (message: Record<string, unknown>) => boolean,
    timeoutMs = 2_000,
  ): Promise<Record<string, unknown>> {
    const existingIndex = this.buffered.findIndex(predicate);
    if (existingIndex >= 0) {
      const [existing] = this.buffered.splice(existingIndex, 1);
      if (existing) {
        return Promise.resolve(existing);
      }
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const index = this.waiters.findIndex((waiter) => waiter.timer === timer);
        if (index >= 0) {
          this.waiters.splice(index, 1);
        }
        reject(new Error("Timed out waiting for WebSocket message"));
      }, timeoutMs);
      this.waiters.push({ predicate, resolve, reject, timer });
    });
  }

  unread(): Array<Record<string, unknown>> {
    return [...this.buffered];
  }

  async close(): Promise<void> {
    if (this.ws.readyState === WebSocket.CLOSED) {
      return;
    }
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        this.ws.terminate();
        resolve();
      }, 500);
      this.ws.once("close", () => {
        clearTimeout(timer);
        resolve();
      });
      this.ws.close();
    });
  }
}

describe("Venue Hub LAN WebSocket", () => {
  it("welcomes clients, filters channel subscriptions, rejects bad messages, and replays missed events", async () => {
    const fixture = await createFixture();
    const app = fixture.hub.app;

    const client = new TestSocket(fixture.url);
    fixture.clients.push(client);
    await client.open();
    const welcome = await client.waitFor((message) => message.type === "welcome");
    expect(welcome).toMatchObject({
      type: "welcome",
      service: "vif-hub",
      protocolVersion: 1,
      venueId: "ven_test",
      heartbeatMs: 15000,
    });
    expect(typeof welcome.connectionId).toBe("string");

    client.send({ type: "ping", t: 123 });
    const pong = await client.waitFor((message) => message.type === "pong");
    expect(pong).toMatchObject({ type: "pong", t: 123 });

    client.send({
      type: "subscribe",
      venueId: "ven_test",
      channels: ["orders"],
      surface: "kds",
      deviceId: "kds-1",
    });
    const subscribed = await client.waitFor((message) => message.type === "subscribed");
    expect(subscribed).toMatchObject({
      venueId: "ven_test",
      channels: ["orders"],
      replayed: 0,
      connectionId: welcome.connectionId,
    });
    expect(fixture.hub.realtime.connectionCount()).toBe(1);
    expect(fixture.hub.realtime.subscriberCount("ven_test")).toBe(1);

    const published = await app.inject({
      method: "POST",
      url: "/v1/venues/ven_test/events",
      payload: {
        channel: "orders",
        event: "order.fired",
        data: { orderId: "ord_1", table: "C01" },
        idempotencyKey: "ws_event_fired_1",
      },
    });
    expect(published.statusCode).toBe(200);
    expect(published.json().deliveredTo).toBe(1);
    const fired = await client.waitFor(
      (message) => message.type === "event" && message.event === "order.fired",
    );
    expect(fired).toMatchObject({
      type: "event",
      venueId: "ven_test",
      channel: "orders",
      event: "order.fired",
      data: { orderId: "ord_1", table: "C01" },
    });
    expect(fired.replay).toBeUndefined();
    const firedId = fired.id;

    await app.inject({
      method: "POST",
      url: "/v1/venues/ven_test/events",
      payload: {
        channel: "print",
        event: "print.job.printed",
        data: { jobId: "prj_1" },
      },
    });
    await app.inject({
      method: "POST",
      url: "/v1/venues/ven_test/events",
      payload: {
        channel: "orders",
        event: "order.marker",
        data: { marker: true },
      },
    });
    const marker = await client.waitFor(
      (message) => message.type === "event" && message.event === "order.marker",
    );
    expect(marker.channel).toBe("orders");
    expect(client.unread().some((message) => message.channel === "print")).toBe(false);

    client.sendRaw("{not json");
    const invalidJson = await client.waitFor(
      (message) => message.type === "error" && message.code === "invalid_json",
    );
    expect(invalidJson.code).toBe("invalid_json");
    client.send({ type: "subscribe", venueId: "ven_other" });
    const mismatch = await client.waitFor(
      (message) => message.type === "error" && message.code === "venue_mismatch",
    );
    expect(mismatch.code).toBe("venue_mismatch");
    client.send({ type: "subscribe", channels: "orders" });
    const invalidChannels = await client.waitFor(
      (message) => message.type === "error" && message.code === "invalid_channels",
    );
    expect(invalidChannels.code).toBe("invalid_channels");

    // Two more events are persisted while the client is disconnected.
    for (const suffix of ["2", "3"]) {
      await app.inject({
        method: "POST",
        url: "/v1/venues/ven_test/events",
        payload: {
          channel: "orders",
          event: "order.fired",
          data: { orderId: `ord_${suffix}` },
        },
      });
    }
    await client.close();
    fixture.clients.splice(fixture.clients.indexOf(client), 1);

    const reconnecting = new TestSocket(fixture.url);
    fixture.clients.push(reconnecting);
    await reconnecting.open();
    await reconnecting.waitFor((message) => message.type === "welcome");
    reconnecting.send({
      type: "subscribe",
      venueId: "ven_test",
      channels: ["orders"],
      lastEventId: marker.id,
    });
    const replaySubscribed = await reconnecting.waitFor((message) => message.type === "subscribed");
    expect(replaySubscribed.replayed).toBe(2);
    const replayOne = await reconnecting.waitFor(
      (message) => message.type === "event" && message.id !== marker.id,
    );
    expect(replayOne).toMatchObject({
      type: "event",
      channel: "orders",
      event: "order.fired",
      replay: true,
      data: { orderId: "ord_2" },
    });
    const replayTwo = await reconnecting.waitFor(
      (message) =>
        message.type === "event" &&
        message.data !== undefined &&
        (message.data as Record<string, unknown>).orderId === "ord_3",
    );
    expect(replayTwo.replay).toBe(true);
    expect(typeof firedId).toBe("number");

    const health = await app.inject({ method: "GET", url: "/health" });
    expect(health.json().checks.realtime).toMatchObject({ connections: 1, subscribers: 1 });
  });

  it("replays persisted events after a hub process restart", async () => {
    const dir = mkdtempSync(join(tmpdir(), "vif-hub-ws-restart-"));
    try {
      const first = await createFixture(dir);
      const firstApp = first.hub.app;
      const created = await firstApp.inject({
        method: "POST",
        url: "/v1/venues/ven_test/events",
        payload: { channel: "orders", event: "order.fired", data: { orderId: "before" } },
      });
      const beforeId = created.json().event.id as number;
      await firstApp.inject({
        method: "POST",
        url: "/v1/venues/ven_test/events",
        payload: { channel: "orders", event: "order.fired", data: { orderId: "after" } },
      });
      await first.close();
      fixtures.splice(
        fixtures.findIndex((fixture) => fixture.hub === first.hub),
        1,
      );

      const second = await createFixture(dir);
      const client = new TestSocket(second.url);
      second.clients.push(client);
      await client.open();
      await client.waitFor((message) => message.type === "welcome");
      client.send({
        type: "subscribe",
        venueId: "ven_test",
        channels: ["orders"],
        lastEventId: beforeId,
      });
      const subscribed = await client.waitFor((message) => message.type === "subscribed");
      expect(subscribed.replayed).toBe(1);
      const replay = await client.waitFor((message) => message.type === "event");
      expect(replay).toMatchObject({
        type: "event",
        event: "order.fired",
        replay: true,
        data: { orderId: "after" },
      });
      await second.close();
      fixtures.splice(
        fixtures.findIndex((fixture) => fixture.hub === second.hub),
        1,
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
