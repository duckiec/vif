import { performance } from "node:perf_hooks";
import { io as ioClient } from "socket.io-client";
import { createApp } from "../apps/api/dist/index.js";
import { RealtimeService } from "../apps/api/dist/realtime/realtime.service.js";
import {
  createDb,
  createPool,
  defaultSeedBatches,
  loadRootEnv,
  resolveDatabaseConfig,
  runMigrations,
  runSeedBatches,
} from "../packages/db/dist/index.js";
import {
  cleanupFixtures,
  EMAILS,
  installFixtures,
  PASSWORDS,
  TENANT_A,
  VENUE_A1,
} from "../tests/integration/auth-fixtures.mjs";

/**
 * Load checks (`pnpm test:load -- sockets`).
 *
 * AT-PERF-06: 200 simultaneous Socket.IO clients in one venue room receive
 * table/order/KDS events with p95 < 300 ms and no lost events.
 */

const scenario = process.argv[2] ?? "sockets";
if (scenario !== "sockets") {
  console.error(`Unknown load scenario "${scenario}". Supported: sockets`);
  process.exit(1);
}

// biome-ignore lint/suspicious/noUndeclaredEnvVars: optional local tuning for the socket load check.
const socketCount = Number.parseInt(process.env.VIF_LOAD_SOCKETS ?? "200", 10);
// biome-ignore lint/suspicious/noUndeclaredEnvVars: optional local tuning for the socket load check.
const eventCount = Number.parseInt(process.env.VIF_LOAD_EVENTS ?? "20", 10);
const socketConnectTimeoutMs = 30_000;
const eventTimeoutMs = 10_000;
const p95BudgetMs = 300;

loadRootEnv();
const pool = createPool(resolveDatabaseConfig());
const db = createDb(pool);
const sockets = [];
let app;

function percentile(sorted, ratio) {
  if (sorted.length === 0) {
    return 0;
  }
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(ratio * sorted.length) - 1));
  return sorted[index] ?? 0;
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

async function login(baseUrl, email, password) {
  const response = await fetch(`${baseUrl}/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) {
    throw new Error(`Login failed with status ${response.status}.`);
  }
  const body = await response.json();
  return body.token;
}

function fail(message) {
  console.error(`[load:sockets] FAIL ${message}`);
  process.exitCode = 1;
}

async function main() {
  await runMigrations(db);
  await runSeedBatches({ db, pool }, defaultSeedBatches);
  await installFixtures(pool);

  app = await createApp();
  await app.init();
  await app.listen(0, "127.0.0.1");
  const address = app.getHttpServer().address();
  const port = typeof address === "object" && address ? address.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;
  const token = await login(baseUrl, EMAILS.ownerA, PASSWORDS.ownerA);
  const realtime = app.get(RealtimeService);

  const adapterDeadline = Date.now() + 8_000;
  while (realtime.status().adapter !== "redis" && Date.now() < adapterDeadline) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  if (realtime.status().adapter !== "redis") {
    throw new Error("Redis adapter did not connect; is `pnpm dev:infra` running?");
  }

  const startedAt = performance.now();
  const readyPromises = [];
  for (let index = 0; index < socketCount; index += 1) {
    const socket = ioClient(baseUrl, {
      path: "/socket.io",
      transports: ["websocket"],
      reconnection: false,
      forceNew: true,
      timeout: socketConnectTimeoutMs,
      auth: { token, venueId: VENUE_A1, surface: "host_board" },
    });
    sockets.push(socket);
    readyPromises.push(
      new Promise((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error(`Socket ${index} did not receive realtime.ready.`)),
          socketConnectTimeoutMs,
        );
        socket.once("realtime.ready", () => {
          clearTimeout(timer);
          resolve();
        });
        socket.once("connect_error", (error) => {
          clearTimeout(timer);
          reject(new Error(`Socket ${index} connect_error: ${error.message}`));
        });
      }),
    );
  }
  await Promise.all(readyPromises);
  const connectMs = performance.now() - startedAt;

  const eventTypes = [
    "table.state.changed",
    "order.sent",
    "order.item.fired",
    "order.item.bumped",
    "item.86ed",
  ];
  const receiveCounts = new Array(socketCount).fill(0);
  let activeReceipts = null;
  const allSamples = [];
  const eventLatencyP95 = [];

  sockets.forEach((socket, index) => {
    for (const type of eventTypes) {
      socket.on(type, (event) => {
        receiveCounts[index] += 1;
        activeReceipts?.(event);
      });
    }
  });

  for (let eventIndex = 0; eventIndex < eventCount; eventIndex += 1) {
    const type = eventTypes[eventIndex % eventTypes.length];
    const label = `load-${eventIndex}`;
    const samples = [];
    const received = new Promise((resolve, reject) => {
      const timer = setTimeout(
        () =>
          reject(
            new Error(
              `Event ${label} timed out for some sockets (${samples.length}/${socketCount}).`,
            ),
          ),
        eventTimeoutMs,
      );
      activeReceipts = (event) => {
        if (event?.payload?.loadLabel !== label) {
          return;
        }
        samples.push(performance.now() - sentAt);
        if (samples.length === socketCount) {
          clearTimeout(timer);
          activeReceipts = null;
          resolve();
        }
      };
    });
    const sentAt = performance.now();
    await realtime.publish({
      tenantId: TENANT_A,
      venueId: VENUE_A1,
      type,
      aggregateId: `load_${eventIndex}`,
      payload: { loadLabel: label, eventIndex },
    });
    await received;
    eventLatencyP95.push(
      percentile(
        [...samples].sort((a, b) => a - b),
        0.95,
      ),
    );
    allSamples.push(...samples);
  }

  const sorted = [...allSamples].sort((a, b) => a - b);
  const stats = {
    scenario: "sockets",
    venueId: VENUE_A1,
    sockets: socketCount,
    events: eventCount,
    receipts: allSamples.length,
    expectedReceipts: socketCount * eventCount,
    connectMs: round2(connectMs),
    p50Ms: round2(percentile(sorted, 0.5)),
    p95Ms: round2(percentile(sorted, 0.95)),
    p99Ms: round2(percentile(sorted, 0.99)),
    maxMs: round2(sorted.at(-1) ?? 0),
    worstEventP95Ms: round2(Math.max(0, ...eventLatencyP95)),
    budgetP95Ms: p95BudgetMs,
    adapter: realtime.status().adapter,
    redis: realtime.status().redis,
    serverLatency: realtime.latencyStats(),
  };

  if (stats.receipts !== stats.expectedReceipts) {
    fail(`expected ${stats.expectedReceipts} receipts, got ${stats.receipts}`);
  }
  if (stats.p95Ms >= p95BudgetMs) {
    fail(`p95 ${stats.p95Ms} ms exceeds ${p95BudgetMs} ms budget`);
  }
  if (socketCount >= 200 && stats.adapter !== "redis") {
    fail(`expected the Redis adapter for ${socketCount} sockets, got ${stats.adapter}`);
  }
  if (!process.exitCode) {
    console.log(JSON.stringify({ ...stats, passed: true }, null, 2));
  } else {
    console.log(JSON.stringify({ ...stats, passed: false }, null, 2));
  }
}

async function cleanup() {
  while (sockets.length > 0) {
    const socket = sockets.pop();
    try {
      socket.removeAllListeners();
      socket.close();
    } catch {
      // Ignore already-closed sockets.
    }
  }
  if (app) {
    try {
      await Promise.race([app.close(), new Promise((resolve) => setTimeout(resolve, 3_000))]);
    } catch {
      // Ignore shutdown errors during cleanup.
    }
  }
  try {
    await cleanupFixtures(pool);
  } catch {
    // Fixtures may not have been installed yet.
  }
  await pool.end().catch(() => {});
}

const hardTimeout = setTimeout(() => {
  fail(`timed out after 120 s`);
  process.exit(1);
}, 120_000);
hardTimeout.unref?.();

try {
  await main();
} catch (error) {
  fail(error instanceof Error ? (error.stack ?? error.message) : String(error));
} finally {
  await cleanup();
  clearTimeout(hardTimeout);
  process.exit(process.exitCode ?? 0);
}
