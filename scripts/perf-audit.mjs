import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import http from "node:http";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import lighthouse, { desktopConfig } from "lighthouse";
import puppeteer from "puppeteer-core";
import { io as ioClient } from "socket.io-client";
import { createApp } from "../apps/api/dist/index.js";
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
  API_LOAD_PROFILE,
  bytesToKb,
  errorRate,
  meetsErrorRateBudget,
  meetsLatencyBudget,
  ORDER_TO_KDS_PROFILE,
  PERFORMANCE_BUDGETS,
  percentile,
  REPORT_QUERY_PROFILE,
} from "../packages/domain/dist/performance.js";
import {
  cleanupFixtures,
  EMAILS,
  installFixtures,
  PASSWORDS,
  TENANT_A,
  VENUE_A1,
} from "../tests/integration/auth-fixtures.mjs";

/**
 * STEP-031 performance audit (`pnpm test:perf`):
 * - bundle budgets (each web route <= 250 KB gzip, fonts <= 120 KB gzip)
 * - 100 rps mixed API load (p95 < 300 ms, error rate < 0.1%)
 * - order-to-KDS p95 < 2 s
 * - 6-week report query p95 < 1 s
 * - Lighthouse performance > 90 on key screens (production build)
 *
 * Run scenarios selectively with: node scripts/perf-audit.mjs bundle api
 * Scenarios: bundle, api, order, reports, lighthouse (default: all)
 */

const root = fileURLToPath(new URL("..", import.meta.url));
const requestedScenarios = process.argv.slice(2);
const scenarios = new Set(
  requestedScenarios.length > 0
    ? requestedScenarios
    : ["bundle", "api", "order", "reports", "lighthouse"],
);
for (const scenario of scenarios) {
  if (!["bundle", "api", "order", "reports", "lighthouse"].includes(scenario)) {
    console.error(`[perf] Unknown scenario "${scenario}".`);
    process.exit(2);
  }
}

const ORME_EMAIL = "perf-orme@perf.vif.test";
const ORME_PASSWORD = "Perf-Orme-Owner-2026!";
const ORME_VENUE = "ven_maison_orme";
const REPORT_FROM = "2027-02-08";
const REPORT_TO = "2027-03-26";
const MANAGE_SERVICE_DATE = "2027-04-02";

const failures = [];
function check(name, passed, details) {
  console.log(`[perf:${name}] ${passed ? "PASS" : "FAIL"} ${JSON.stringify(details ?? {})}`);
  if (!passed) {
    failures.push(name);
  }
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function login(baseUrl, email, password) {
  const response = await fetch(`${baseUrl}/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const raw = await response.text();
  if (!response.ok) {
    throw new Error(`Login failed for ${email}: ${response.status} ${raw}`);
  }
  return JSON.parse(raw).token;
}

// ---------------------------------------------------------------------------
// Bundle budgets
// ---------------------------------------------------------------------------
function routePathFromManifestKey(key) {
  const parts = key.replace(/^\/+/, "").split("/");
  const groups = new Set(["(auth)", "(manager)", "(public)"]);
  const filtered = parts.filter((part) => !groups.has(part));
  if (filtered.at(-1) === "page") {
    filtered.pop();
  }
  const route = `/${filtered.join("/")}`;
  return route === "/" ? "/" : route;
}

function runBundleAudit() {
  const webRoot = join(root, "apps", "web");
  const manifestPath = join(webRoot, ".next", "app-build-manifest.json");
  if (!existsSync(manifestPath)) {
    check("bundle", false, {
      error: "apps/web/.next/app-build-manifest.json missing; run pnpm build",
    });
    return;
  }
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const gzipCache = new Map();
  const gzipBytes = (file) => {
    if (gzipCache.has(file)) {
      return gzipCache.get(file);
    }
    const absolute = join(webRoot, ".next", file);
    if (!existsSync(absolute)) {
      gzipCache.set(file, 0);
      return 0;
    }
    const stats = statSync(absolute);
    const size = stats.isFile() ? gzipSync(readFileSync(absolute)).length : 0;
    gzipCache.set(file, size);
    return size;
  };
  const globalCss = (manifest.pages?.["/layout"] ?? []).filter((file) => file.endsWith(".css"));
  const routes = [];
  for (const [key, files] of Object.entries(manifest.pages ?? {})) {
    if (!key.endsWith("/page")) {
      continue;
    }
    const all = new Set([...files, ...globalCss]);
    let bytes = 0;
    for (const file of all) {
      if (file.endsWith(".js") || file.endsWith(".css")) {
        bytes += gzipBytes(file);
      }
    }
    routes.push({
      route: routePathFromManifestKey(key),
      gzipKb: bytesToKb(bytes),
      bytes,
    });
  }
  routes.sort((left, right) => right.gzipKb - left.gzipKb);
  const maxRoute = routes[0];
  const routeBudgetOk =
    routes.length > 0 &&
    routes.every((entry) => entry.gzipKb <= PERFORMANCE_BUDGETS.routeBundleGzipKb);

  const fontDir = join(root, "packages", "tokens", "src", "fonts");
  let fontBytes = 0;
  for (const file of readdirSync(fontDir)) {
    if (file.endsWith(".woff2")) {
      fontBytes += gzipSync(readFileSync(join(fontDir, file))).length;
    }
  }
  const fontsKb = bytesToKb(fontBytes);
  const fontBudgetOk = fontsKb <= PERFORMANCE_BUDGETS.fontGzipKb;

  check("bundle", routeBudgetOk && fontBudgetOk, {
    routes: routes.length,
    maxRoute: maxRoute?.route ?? null,
    maxRouteGzipKb: maxRoute?.gzipKb ?? 0,
    routeBudgetKb: PERFORMANCE_BUDGETS.routeBundleGzipKb,
    fontsGzipKb: fontsKb,
    fontBudgetKb: PERFORMANCE_BUDGETS.fontGzipKb,
  });
}

// ---------------------------------------------------------------------------
// API and data scenarios
// ---------------------------------------------------------------------------
async function setupOrderingFixture(pool) {
  await pool.query(
    `insert into floor (id, tenant_id, venue_id, name, width, height, version, status, published_at)
     values ('flr_perf_salle', $1, $2, 'Salle', 1200, 800, 1, 'published', now())
     on conflict (id) do nothing`,
    [TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into section (id, tenant_id, venue_id, floor_id, code, name, color, sort_order)
     values ('sec_perf_a', $1, $2, 'flr_perf_salle', 'A', 'Fa\u00e7ade', 'amber', 1)
     on conflict (id) do nothing`,
    [TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into "table"
       (id, tenant_id, venue_id, floor_id, section_id, label, seats, shape, x, y, w, h, status)
     values ('tbl_perf_d02', $1, $2, 'flr_perf_salle', 'sec_perf_a', 'D02', 4, 'square',
             60, 60, 96, 72, 'seated')
     on conflict (id) do nothing`,
    [TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into station (id, tenant_id, venue_id, name, sort_order)
     values ('stn_perf_chaud', $1, $2, 'chaud', 1)
     on conflict (id) do nothing`,
    [TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into menu (id, tenant_id, venue_id, name, locale, version, status, published_at)
     values ('menu_perf_v1', $1, $2, 'D\u00eener', 'fr-CA', 1, 'published', now())
     on conflict (id) do nothing`,
    [TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into category (id, tenant_id, venue_id, menu_id, name, name_en, sort_order)
     values ('cat_perf_plats', $1, $2, 'menu_perf_v1', 'Plats principaux', 'Mains', 1)
     on conflict (id) do nothing`,
    [TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into menu_item
       (id, tenant_id, venue_id, category_id, name_fr, name_en, description_fr, description_en,
        price_cents, cost_cents, tax_class, allergens, dietary, available, station_id, metadata, sort_order)
     values ('mit_perf_poulet', $1, $2, 'cat_perf_plats', 'Poulet r\u00f4ti', 'Roast chicken',
             'Poulet r\u00f4ti.', 'Roast chicken.', 2800, 500, 'prepared_food', '[]'::jsonb,
             '[]'::jsonb, true, 'stn_perf_chaud', '{"kind":"food","food":true}'::jsonb, 1)
     on conflict (id) do nothing`,
    [TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into table_session (id, tenant_id, venue_id, table_id, covers, server_id, status)
     values ('tses_perf_1', $1, $2, 'tbl_perf_d02', 2, 'usr_t_server_a', 'open')
     on conflict (id) do nothing`,
    [TENANT_A, VENUE_A1],
  );
}

async function setupOrmeUser(pool, hashPassword) {
  const hash = await hashPassword(ORME_PASSWORD);
  await pool.query(
    `insert into app_user (id, email, name, password_hash, locale)
     values ('usr_perf_orme', $1, 'Perf Orme Owner', $2, 'fr-CA')
     on conflict (id) do update set password_hash = excluded.password_hash`,
    [ORME_EMAIL, hash],
  );
  await pool.query(
    `insert into membership (id, user_id, tenant_id, venue_id, role)
     values ('mem_perf_orme', 'usr_perf_orme', 'ten_orme', null, 'owner')
     on conflict (id) do nothing`,
  );
}

async function runApiLoad(baseUrl) {
  const token = await login(baseUrl, EMAILS.ownerA, PASSWORDS.ownerA);
  const endpoints = [
    { path: "/health", auth: false },
    { path: "/v1/me", auth: true },
    { path: `/v1/venues/${VENUE_A1}/floors`, auth: true },
    { path: `/v1/venues/${VENUE_A1}/host-board?date=${MANAGE_SERVICE_DATE}`, auth: true },
    { path: `/v1/venues/${VENUE_A1}/guests?limit=20`, auth: true },
    { path: `/v1/venues/${VENUE_A1}/reservations?date=${MANAGE_SERVICE_DATE}`, auth: true },
  ];
  const requestHeaders = (endpoint) => ({
    accept: "application/json",
    ...(endpoint.auth ? { authorization: `Bearer ${token}` } : {}),
  });
  const call = async (endpoint) => {
    const response = await fetch(`${baseUrl}${endpoint.path}`, {
      headers: requestHeaders(endpoint),
    });
    await response.text();
    return response.status;
  };

  // Warmup across every endpoint so route compilation/database caches are hot.
  for (let index = 0; index < API_LOAD_PROFILE.warmupRequests; index += 1) {
    const endpoint = endpoints[index % endpoints.length];
    const status = await call(endpoint);
    if (status < 200 || status >= 300) {
      check("api", false, {
        error: `warmup ${endpoint.path} returned ${status}`,
      });
      return;
    }
  }

  const total = API_LOAD_PROFILE.targetRps * API_LOAD_PROFILE.durationSeconds;
  const intervalMs = 1000 / API_LOAD_PROFILE.targetRps;
  const startedAt = performance.now();
  let nextIndex = 0;
  let failed = 0;
  const samples = [];
  const statusFailures = new Map();
  const worker = async () => {
    while (true) {
      const index = nextIndex;
      nextIndex += 1;
      if (index >= total) {
        return;
      }
      const dueAt = startedAt + index * intervalMs;
      const wait = dueAt - performance.now();
      if (wait > 0) {
        await sleep(wait);
      }
      const endpoint = endpoints[index % endpoints.length];
      const requestStarted = performance.now();
      try {
        const status = await call(endpoint);
        if (status < 200 || status >= 300) {
          failed += 1;
          statusFailures.set(status, (statusFailures.get(status) ?? 0) + 1);
        }
      } catch (error) {
        failed += 1;
        statusFailures.set(String(error), (statusFailures.get(String(error)) ?? 0) + 1);
      }
      samples.push(performance.now() - requestStarted);
    }
  };
  await Promise.all(Array.from({ length: API_LOAD_PROFILE.concurrency }, () => worker()));
  const elapsedMs = performance.now() - startedAt;
  const p50 = percentile(samples, 0.5);
  const p95 = percentile(samples, 0.95);
  const p99 = percentile(samples, 0.99);
  const passed =
    samples.length === total &&
    meetsLatencyBudget(samples, API_LOAD_PROFILE.p95BudgetMs) &&
    meetsErrorRateBudget(failed, total, API_LOAD_PROFILE.maxErrorRate);
  check("api", passed, {
    targetRps: API_LOAD_PROFILE.targetRps,
    requests: total,
    completed: samples.length,
    elapsedMs: round2(elapsedMs),
    achievedRps: round2((samples.length / elapsedMs) * 1000),
    p50Ms: round2(p50),
    p95Ms: round2(p95),
    p99Ms: round2(p99),
    budgetMs: API_LOAD_PROFILE.p95BudgetMs,
    failed,
    errorRate: errorRate(failed, total),
    statusFailures: Object.fromEntries(statusFailures),
  });
}

async function runReportQueries(baseUrl) {
  const token = await login(baseUrl, ORME_EMAIL, ORME_PASSWORD);
  const endpoints = [
    `/v1/venues/${ORME_VENUE}/reports/sales?from=${REPORT_FROM}&to=${REPORT_TO}`,
    `/v1/venues/${ORME_VENUE}/reports/revpash?from=${REPORT_FROM}&to=${REPORT_TO}`,
    `/v1/venues/${ORME_VENUE}/reports/sales-mix?from=${REPORT_FROM}&to=${REPORT_TO}`,
    `/v1/venues/${ORME_VENUE}/reports/menu-engineering?from=${REPORT_FROM}&to=${REPORT_TO}`,
    `/v1/venues/${ORME_VENUE}/reports/summary?date=${REPORT_TO}`,
  ];
  // One warmup pass, then measured iterations.
  for (const path of endpoints) {
    const response = await fetch(`${baseUrl}${path}`, {
      headers: { authorization: `Bearer ${token}`, accept: "application/json" },
    });
    await response.text();
    if (!response.ok) {
      check("reports", false, { path, status: response.status });
      return;
    }
  }
  const samples = [];
  let failed = 0;
  for (let iteration = 0; iteration < REPORT_QUERY_PROFILE.iterations; iteration += 1) {
    for (const path of endpoints) {
      const startedAt = performance.now();
      const response = await fetch(`${baseUrl}${path}`, {
        headers: { authorization: `Bearer ${token}`, accept: "application/json" },
      });
      const body = await response.text();
      samples.push(performance.now() - startedAt);
      if (!response.ok || body.length === 0) {
        failed += 1;
      }
    }
  }
  const p95 = percentile(samples, 0.95);
  check("reports", failed === 0 && meetsLatencyBudget(samples, REPORT_QUERY_PROFILE.p95BudgetMs), {
    queries: samples.length,
    p50Ms: round2(percentile(samples, 0.5)),
    p95Ms: round2(p95),
    budgetMs: REPORT_QUERY_PROFILE.p95BudgetMs,
    failed,
    range: { from: REPORT_FROM, to: REPORT_TO },
  });
}

function waitForEvent(events, predicate, timeoutMs, label) {
  return new Promise((resolve, reject) => {
    const startedAt = performance.now();
    const timer = setInterval(() => {
      const found = events.find(predicate);
      if (found) {
        clearInterval(timer);
        resolve(performance.now() - startedAt);
        return;
      }
      if (performance.now() - startedAt > timeoutMs) {
        clearInterval(timer);
        reject(new Error(`Timed out waiting for ${label}.`));
      }
    }, 2);
  });
}

async function runOrderToKds(baseUrl) {
  const serverToken = await login(baseUrl, EMAILS.serverA, PASSWORDS.serverA);
  const kdsToken = await login(baseUrl, EMAILS.kitchenManagerA, PASSWORDS.kitchenManagerA);
  const socket = ioClient(baseUrl, {
    path: "/socket.io",
    transports: ["websocket"],
    reconnection: false,
    forceNew: true,
    timeout: 20_000,
    auth: { token: kdsToken, venueId: VENUE_A1, surface: "kds" },
  });
  const events = [];
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("KDS socket realtime.ready timeout.")),
        20_000,
      );
      socket.once("realtime.ready", () => {
        clearTimeout(timer);
        resolve();
      });
      socket.once("connect_error", (error) => {
        clearTimeout(timer);
        reject(new Error(`KDS socket connect_error: ${error.message}`));
      });
    });
    socket.on("order.sent", (event) => {
      events.push({ at: performance.now(), event });
    });

    const sendItem = async (iteration, measure) => {
      const startedAt = performance.now();
      const response = await fetch(`${baseUrl}/v1/venues/${VENUE_A1}/ordering/send`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${serverToken}`,
          "content-type": "application/json",
          "idempotency-key": `perf-order-send-${iteration}-${Date.now()}`,
        },
        body: JSON.stringify({
          tableSessionId: "tses_perf_1",
          items: [
            {
              menuItemId: "mit_perf_poulet",
              seat: 1,
              course: "main",
              qty: 1,
              modifierOptionIds: [],
            },
          ],
        }),
      });
      const raw = await response.text();
      if (!response.ok) {
        throw new Error(`Order send failed: ${response.status} ${raw}`);
      }
      const body = JSON.parse(raw);
      const eventWait = waitForEvent(
        events,
        (entry) => entry.event?.payload?.sendId === body.sendId,
        10_000,
        `order.sent ${body.sendId}`,
      );
      await eventWait;
      const eventAt = performance.now();
      const eventLatency = eventAt - startedAt;
      // KDS visibility: ticket for the order is present on the KDS tickets endpoint.
      const ticketsResponse = await fetch(`${baseUrl}/v1/venues/${VENUE_A1}/kds/tickets`, {
        headers: { authorization: `Bearer ${kdsToken}`, accept: "application/json" },
      });
      const ticketsText = await ticketsResponse.text();
      if (!ticketsResponse.ok) {
        throw new Error(`KDS tickets failed: ${ticketsResponse.status} ${ticketsText}`);
      }
      const snapshot = JSON.parse(ticketsText);
      const visible = Array.isArray(snapshot.tickets)
        ? snapshot.tickets.some((ticket) => ticket.orderId === body.orderId)
        : false;
      const ticketLatency = performance.now() - startedAt;
      if (measure) {
        return { eventLatency, ticketLatency, visible };
      }
      return { eventLatency, ticketLatency, visible };
    };

    // Warmup one send so menu/menu-item/table caches and sockets are hot.
    await sendItem("warmup", false);
    const samples = [];
    let missingTickets = 0;
    for (let iteration = 0; iteration < ORDER_TO_KDS_PROFILE.iterations; iteration += 1) {
      const result = await sendItem(iteration, true);
      samples.push(Math.max(result.eventLatency, result.ticketLatency));
      if (!result.visible) {
        missingTickets += 1;
      }
    }
    const p95 = percentile(samples, 0.95);
    check(
      "order",
      missingTickets === 0 && meetsLatencyBudget(samples, ORDER_TO_KDS_PROFILE.p95BudgetMs),
      {
        iterations: samples.length,
        p50Ms: round2(percentile(samples, 0.5)),
        p95Ms: round2(p95),
        budgetMs: ORDER_TO_KDS_PROFILE.p95BudgetMs,
        missingTickets,
      },
    );
  } catch (error) {
    check("order", false, { error: error instanceof Error ? error.message : String(error) });
  } finally {
    socket.removeAllListeners();
    socket.close();
  }
}

// ---------------------------------------------------------------------------
// Lighthouse on the production web build
// ---------------------------------------------------------------------------
function findBrowserExecutable() {
  const candidates = [
    // biome-ignore lint/suspicious/noUndeclaredEnvVars: optional browser path override for the Lighthouse harness.
    process.env.VIF_E2E_CHROME_PATH,
    // biome-ignore lint/suspicious/noUndeclaredEnvVars: optional browser path override for the Lighthouse harness.
    process.env.CHROME_PATH,
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].filter(Boolean);
  return candidates.find((candidate) => existsSync(candidate)) ?? null;
}

async function waitForUrl(url, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) {
        return;
      }
    } catch {
      // Server still starting.
    }
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function startHeaderStripProxy(targetPort) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const headers = { ...req.headers };
      headers.host = req.headers.host ?? `localhost:${targetPort}`;
      const upstream = http.request(
        {
          host: "127.0.0.1",
          port: targetPort,
          path: req.url,
          method: req.method,
          headers,
        },
        (upstreamRes) => {
          const responseHeaders = { ...upstreamRes.headers };
          // Lighthouse 13 + Edge loses the navigation trace when COOP is present.
          // Strip the header on the local measurement proxy only; production keeps it.
          delete responseHeaders["cross-origin-opener-policy"];
          res.writeHead(upstreamRes.statusCode ?? 502, responseHeaders);
          upstreamRes.pipe(res);
        },
      );
      upstream.on("error", () => {
        if (!res.headersSent) {
          res.writeHead(502);
        }
        res.end();
      });
      req.pipe(upstream);
    });
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve({ server, port: typeof address === "object" && address ? address.port : 0 });
    });
  });
}

async function runLighthouse(apiBaseUrl) {
  // biome-ignore lint/suspicious/noUndeclaredEnvVars: optional port override for the local Lighthouse harness.
  const webPort = Number(process.env.VIF_PERF_WEB_PORT ?? "3110");
  const webBaseUrl = `http://localhost:${webPort}`;
  const nextBin = join(root, "apps", "web", "node_modules", "next", "dist", "bin", "next");
  if (!existsSync(join(root, "apps", "web", ".next", "BUILD_ID"))) {
    check("lighthouse", false, { error: "apps/web/.next missing; run pnpm build" });
    return;
  }
  const browserPath = findBrowserExecutable();
  if (!browserPath) {
    check("lighthouse", false, {
      error: "No Chrome/Edge executable found; set CHROME_PATH or VIF_E2E_CHROME_PATH.",
    });
    return;
  }
  const webServer = spawn(process.execPath, [nextBin, "start", "-p", String(webPort)], {
    cwd: join(root, "apps", "web"),
    env: {
      ...process.env,
      VIF_API_URL: apiBaseUrl,
      API_URL: apiBaseUrl,
      PORT: String(webPort),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let webLogs = "";
  webServer.stdout.on("data", (chunk) => {
    webLogs += chunk.toString();
  });
  webServer.stderr.on("data", (chunk) => {
    webLogs += chunk.toString();
  });
  let browser;
  let proxy;
  try {
    await waitForUrl(`${webBaseUrl}/login`, 60_000);
    proxy = await startHeaderStripProxy(webPort);
    const measuredBaseUrl = `http://localhost:${proxy.port}`;
    const token = await login(apiBaseUrl, ORME_EMAIL, ORME_PASSWORD);
    // biome-ignore lint/suspicious/noUndeclaredEnvVars: optional remote debugging port for the local Lighthouse harness.
    const debugPort = Number(process.env.VIF_PERF_DEBUG_PORT ?? "9333");
    browser = await puppeteer.launch({
      executablePath: browserPath,
      headless: true,
      args: [
        "--no-sandbox",
        "--disable-gpu",
        "--disable-dev-shm-usage",
        `--remote-debugging-port=${debugPort}`,
      ],
      defaultViewport: { width: 1350, height: 940, deviceScaleFactor: 1 },
    });
    const setupPage = await browser.newPage();
    await setupPage.setCookie(
      { name: "vif_session", value: token, domain: "localhost", path: "/" },
      { name: "vif_venue", value: ORME_VENUE, domain: "localhost", path: "/" },
      { name: "vif_theme", value: "light", domain: "localhost", path: "/" },
    );
    await setupPage.close();
    const routes = [
      { id: "login", path: "/login" },
      { id: "privacy", path: "/privacy" },
      { id: "booking", path: "/book/maison-orme" },
      { id: "qr_menu", path: "/qr/maison-orme" },
      { id: "dashboard", path: "/dashboard" },
    ];
    const scores = [];
    for (const route of routes) {
      const result = await lighthouse(
        `${measuredBaseUrl}${route.path}`,
        {
          output: "json",
          logLevel: "error",
          onlyCategories: ["performance"],
          port: debugPort,
          hostname: "127.0.0.1",
        },
        desktopConfig,
      );
      const score = Math.round((result.lhr.categories.performance?.score ?? 0) * 1000) / 10;
      const metrics = result.lhr.audits;
      scores.push({
        id: route.id,
        path: route.path,
        performance: score,
        fcpMs: metrics["first-contentful-paint"]?.numericValue ?? null,
        lcpMs: metrics["largest-contentful-paint"]?.numericValue ?? null,
        cls: metrics["cumulative-layout-shift"]?.numericValue ?? null,
        tbtMs: metrics["total-blocking-time"]?.numericValue ?? null,
        finalUrl: result.lhr.finalDisplayedUrl ?? null,
        runtimeError: result.lhr.runtimeError?.message ?? null,
        warnings: result.lhr.runWarnings ?? [],
        categories: Object.keys(result.lhr.categories ?? {}),
      });
    }
    const worst = scores.reduce(
      (lowest, entry) => (entry.performance < lowest.performance ? entry : lowest),
      scores[0],
    );
    const passed = scores.every(
      (entry) => entry.performance >= PERFORMANCE_BUDGETS.lighthousePerformance,
    );
    check("lighthouse", passed, {
      routes: scores,
      worst: worst ?? null,
      budget: PERFORMANCE_BUDGETS.lighthousePerformance,
      ...(passed ? {} : { webLogs: webLogs.slice(-1500) }),
    });
  } catch (error) {
    check("lighthouse", false, {
      error: error instanceof Error ? error.message : String(error),
      webLogs: webLogs.slice(-2000),
    });
  } finally {
    if (browser) {
      await browser.close().catch(() => undefined);
    }
    proxy?.server.close();
    webServer.kill();
    await sleep(300);
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
let pool;
let app;
let db;
let serverBaseUrl;

async function main() {
  if (scenarios.has("bundle")) {
    runBundleAudit();
  }
  const needsServer =
    scenarios.has("api") ||
    scenarios.has("order") ||
    scenarios.has("reports") ||
    scenarios.has("lighthouse");
  if (!needsServer) {
    return;
  }
  loadRootEnv();
  pool = createPool(resolveDatabaseConfig());
  db = createDb(pool);
  await runMigrations(db);
  await runSeedBatches({ db, pool }, defaultSeedBatches);
  await installFixtures(pool);
  await setupOrderingFixture(pool);
  const domain = await import("../packages/domain/dist/index.js");
  await setupOrmeUser(pool, domain.hashPassword);

  app = await createApp();
  await app.init();
  await app.listen(0, "127.0.0.1");
  const address = app.getHttpServer().address();
  const apiPort = typeof address === "object" && address ? address.port : 0;
  serverBaseUrl = `http://127.0.0.1:${apiPort}`;

  if (scenarios.has("api")) {
    await runApiLoad(serverBaseUrl);
  }
  if (scenarios.has("reports")) {
    await runReportQueries(serverBaseUrl);
  }
  if (scenarios.has("order")) {
    await runOrderToKds(serverBaseUrl);
  }
  if (scenarios.has("lighthouse")) {
    await runLighthouse(serverBaseUrl);
  }
}

async function cleanup() {
  if (pool) {
    await cleanupFixtures(pool).catch(() => undefined);
    await pool.query("delete from app_user where id = 'usr_perf_orme'").catch(() => undefined);
  }
  if (app) {
    await Promise.race([app.close(), sleep(3000)]).catch(() => undefined);
  }
  if (pool) {
    await pool.end().catch(() => undefined);
  }
}

const hardTimeout = setTimeout(() => {
  console.error("[perf] FAIL timed out after 300 s");
  process.exitCode = 1;
}, 300_000);
hardTimeout.unref?.();

try {
  await main();
} catch (error) {
  console.error(
    `[perf] FAIL ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`,
  );
  process.exitCode = 1;
} finally {
  await cleanup();
  clearTimeout(hardTimeout);
  if (failures.length > 0) {
    console.error(`[perf] ${failures.length} scenario(s) failed: ${failures.join(", ")}`);
    process.exitCode = 1;
  } else if (process.exitCode === undefined || process.exitCode === 0) {
    console.log("[perf] PASS all selected performance budgets.");
  }
  process.exit(process.exitCode ?? 0);
}
