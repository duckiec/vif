import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { emulateEscPos, PRINT_DOCUMENT_KINDS } from "@vif/domain/printing";
import { afterEach, describe, expect, it } from "vitest";
import { resolveHubConfig } from "./config.js";
import type { PrintJobRecord } from "./db.js";
import type { PrinterTransport, PrintResult } from "./print-spooler.js";
import { createHub, type Hub } from "./server.js";

interface HubFixture {
  hub: Hub;
  dir: string;
  logs: string[];
  close: () => Promise<void>;
}

const fixtures: HubFixture[] = [];
const servers: Server[] = [];

afterEach(async () => {
  for (const fixture of fixtures.splice(0)) {
    await fixture.close();
  }
  for (const server of servers.splice(0)) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

class FlakyTransport implements PrinterTransport {
  readonly id = "printer-hot";
  readonly name = "Chaud";
  readonly mode = "tcp" as const;
  readonly vendor = "epson" as const;
  online = true;
  failuresRemaining = 0;
  calls: string[] = [];

  isOnline(): boolean {
    return this.online;
  }

  async print(job: PrintJobRecord): Promise<PrintResult> {
    this.calls.push(job.id);
    if (this.failuresRemaining > 0) {
      this.failuresRemaining -= 1;
      throw new Error("paper_jam");
    }
    return {
      outputPath: `/tmp/spool/${job.id}.bin`,
      response: { transport: "flaky", bytes: 123 },
    };
  }
}

async function createFixture(
  options: {
    env?: Record<string, string>;
    now?: () => Date;
    transports?: ReadonlyArray<PrinterTransport>;
  } = {},
): Promise<HubFixture> {
  const dir = mkdtempSync(join(tmpdir(), "vif-hub-printer-"));
  const logs: string[] = [];
  const hub = await createHub({
    env: {
      HUB_DATA_DIR: dir,
      HUB_VENUE_ID: "ven_test",
      HUB_VENUE_NAME: "Bistro Test",
      HUB_MDNS_ENABLED: "0",
      HUB_LOG_LEVEL: "info",
      HUB_PRINT_INTERVAL_MS: "60000",
      HUB_SYNC_MAX_ATTEMPTS: "2",
      ...(options.env ?? {}),
    },
    cwd: dir,
    ...(options.now ? { now: options.now } : {}),
    ...(options.transports ? { printerTransports: options.transports } : {}),
    loggerDestination: {
      write(line: string) {
        logs.push(line);
      },
    },
  });
  const fixture: HubFixture = {
    hub,
    dir,
    logs,
    close: async () => {
      await hub.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
  fixtures.push(fixture);
  return fixture;
}

function printersJson(printers: unknown): string {
  return JSON.stringify(printers);
}

function kitchenPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    idempotencyKey: "hub_kitchen_fr_0001",
    ticketId: "kds_hub_000001",
    orderId: "ord_hub_000001",
    venueName: "Maison Orme",
    station: "chaud",
    course: "main",
    tableLabel: "C03",
    covers: 4,
    guestName: "Élise Tremblay",
    serverName: "Julien",
    firedAt: "2026-12-29T00:05:00.000Z",
    guestAllergens: [
      { allergen: "peanut", severity: "severe" },
      { allergen: "milk", severity: "mild" },
    ],
    items: [
      {
        id: "oit_1",
        qty: 2,
        nameFr: "Saumon grillé",
        nameEn: "Grilled salmon",
        seat: 2,
        notes: "Sans beurre",
        allergens: ["fish", "sulphites"],
        modifiers: [{ nameFr: "Sauce citron", nameEn: "Lemon sauce" }],
      },
      {
        id: "oit_2",
        qty: 1,
        nameFr: "Poulet rôti",
        nameEn: "Roast chicken",
        seat: 1,
        allergens: ["milk"],
      },
    ],
    ...overrides,
  };
}

function receiptPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    idempotencyKey: "hub_receipt_fr_0001",
    orderId: "ord_hub_000001",
    receiptId: "rcpt_hub_000001",
    venueName: "Maison Orme",
    tableLabel: "C03",
    serverName: "Julien",
    issuedAt: "2026-12-29T00:15:00.000Z",
    items: [
      { qty: 2, nameFr: "Saumon grillé", nameEn: "Grilled salmon", lineTotalCents: 5600 },
      {
        qty: 1,
        nameFr: "Poulet rôti",
        nameEn: "Roast chicken",
        lineTotalCents: 2800,
        modifiers: [{ nameFr: "Sauce citron", nameEn: "Lemon sauce" }],
      },
    ],
    subtotalCents: 8400,
    tipCents: 1500,
    totalCents: 9900,
    ...overrides,
  };
}

describe("hub printing and station routing", () => {
  it("parses printer definitions, routes, locale, and rejects invalid HUB_PRINTERS", () => {
    const config = resolveHubConfig(
      {
        HUB_PRINTERS: printersJson([
          {
            id: "printer-hot",
            name: "Chaud",
            vendor: "epson",
            connection: "tcp",
            host: "192.168.1.21",
            station: "chaud",
            stationPrinterId: "printer-hot",
          },
          {
            id: "printer-bar",
            vendor: "star",
            connection: "emulator",
            station: "bar",
            paperWidthMm: 58,
            online: false,
          },
        ]),
        HUB_PRINTER_ROUTES: JSON.stringify({ grill: "printer-hot" }),
        HUB_PRINT_LOCALE: "en-CA",
        HUB_PRINT_TIMEZONE: "America/Toronto",
      },
      { cwd: "/tmp" },
    );
    expect(config.printers).toHaveLength(2);
    expect(config.printers[0]).toMatchObject({
      id: "printer-hot",
      name: "Chaud",
      vendor: "epson",
      connection: "tcp",
      host: "192.168.1.21",
      port: 9100,
      station: "chaud",
      stationPrinterId: "printer-hot",
      paperWidthMm: 80,
      columns: 48,
      online: true,
    });
    expect(config.printers[1]).toMatchObject({
      id: "printer-bar",
      name: "printer-bar",
      vendor: "star",
      connection: "emulator",
      paperWidthMm: 58,
      columns: 32,
      online: false,
    });
    expect(config.printerRoutes).toEqual({ grill: "printer-hot" });
    expect(config.printLocale).toBe("en-CA");
    expect(config.printTimeZone).toBe("America/Toronto");

    const defaults = resolveHubConfig({ NODE_ENV: "test" }, { cwd: "/tmp" });
    expect(defaults.printers).toHaveLength(1);
    expect(defaults.printers[0]).toMatchObject({
      id: "default",
      name: "Pass",
      vendor: "epson",
      connection: "sandbox",
      columns: 48,
      online: true,
    });
    expect(defaults.printerRoutes).toEqual({});
    expect(defaults.printLocale).toBe("fr-CA");

    expect(() => resolveHubConfig({ HUB_PRINTERS: "not-json" })).toThrow("HUB_PRINTERS");
    expect(() => resolveHubConfig({ HUB_PRINTERS: "{}" })).toThrow("HUB_PRINTERS");
    expect(() =>
      resolveHubConfig({ HUB_PRINTERS: printersJson([{ id: "a" }, { id: "a" }]) }),
    ).toThrow("duplicate printer id");
    expect(() =>
      resolveHubConfig({
        HUB_PRINTERS: printersJson([{ id: "a", connection: "tcp", vendor: "epson" }]),
      }),
    ).toThrow("requires host");
    expect(() =>
      resolveHubConfig({
        HUB_PRINTERS: printersJson([{ id: "a", vendor: "laser" }]),
      }),
    ).toThrow("HUB_PRINTERS[0]");
    expect(() => resolveHubConfig({ HUB_PRINTER_ROUTES: "[]" })).toThrow("HUB_PRINTER_ROUTES");
    expect(() => resolveHubConfig({ HUB_PRINTER_ROUTES: JSON.stringify({ chaud: "" }) })).toThrow(
      "HUB_PRINTER_ROUTES",
    );
    expect(() => resolveHubConfig({ HUB_PRINT_LOCALE: "de-DE" })).toThrow("HUB_PRINT_LOCALE");
  });

  it("renders FR/EN allergen-aware kitchen tickets and prints them on Epson and Star emulators", async () => {
    const now = new Date("2026-12-29T05:00:00.000Z");
    const fixture = await createFixture({
      now: () => now,
      env: {
        HUB_PRINTERS: printersJson([
          {
            id: "printer-hot",
            name: "Chaud",
            vendor: "epson",
            connection: "emulator",
            station: "chaud",
            stationPrinterId: "printer-hot",
            columns: 42,
          },
          {
            id: "printer-cold",
            name: "Garde-manger",
            vendor: "star",
            connection: "emulator",
            station: "garde-manger",
            stationPrinterId: "printer-cold",
            paperWidthMm: 58,
            columns: 32,
          },
          {
            id: "printer-bar",
            name: "Bar",
            vendor: "star",
            connection: "disabled",
            station: "bar",
            online: false,
          },
        ]),
      },
    });
    const app = fixture.hub.app;

    const fr = await app.inject({
      method: "POST",
      url: "/v1/venues/ven_test/print/kitchen-tickets",
      payload: kitchenPayload(),
    });
    expect(fr.statusCode, fr.body).toBe(202);
    const frBody = fr.json();
    expect(frBody).toMatchObject({
      venueId: "ven_test",
      kind: "kitchen_ticket",
      duplicate: false,
      printerId: "printer-hot",
      fallback: null,
      document: { kind: "kitchen_ticket", locale: "fr-CA", columns: 42, allergyAlert: true },
      job: {
        printerId: "printer-hot",
        printerVendor: "epson",
        documentKind: "kitchen_ticket",
        station: "chaud",
        status: "queued",
      },
      route: {
        stationKey: "chaud",
        printerId: "printer-hot",
        source: "station_printer_id",
        fallbackToKds: false,
        reason: null,
      },
    });
    const frText = frBody.document.plainText as string;
    expect(frText).toContain("Billet cuisine");
    expect(frText).toContain("Chaud");
    expect(frText).toContain("Table C03");
    expect(frText).toContain("4 couverts");
    expect(frText).toContain("ALLERGIES CLIENT");
    expect(frText).toContain("Arachides (sévère)");
    expect(frText).toContain("Lait (légère)");
    expect(frText).toContain("2x Saumon grillé [Place 2]");
    expect(frText).toContain("+ Sauce citron");
    expect(frText).toContain(">> Note: Sans beurre");
    expect(frText).toContain("! Allergènes: Poisson, Sulfites");
    expect(frText).toContain("2026-12-28 19:05");
    expect(frText).not.toMatch(/facture|invoice|\bTPS\b|\bTVQ\b/i);
    expect(frBody.escposBytes).toBeGreaterThan(100);
    expect(
      Math.max(
        ...(frBody.document.lines as Array<{ text: string }>).map((line) => line.text.length),
      ),
    ).toBeLessThanOrEqual(42);

    const firstProcess = await fixture.hub.spooler.processDue(now);
    expect(firstProcess).toMatchObject({ processed: 1, printed: 1, failed: 0, dlq: 0 });
    const frJob = await app.inject({
      method: "GET",
      url: `/v1/venues/ven_test/print/jobs/${frBody.job.id}`,
    });
    expect(frJob.json().job).toMatchObject({
      status: "printed",
      attempts: 1,
      printerId: "printer-hot",
      printerVendor: "epson",
      documentKind: "kitchen_ticket",
      response: {
        transport: "emulator",
        printerId: "printer-hot",
        vendor: "epson",
        cuts: 1,
        beeps: 1,
      },
    });
    const frResponse = frJob.json().job.response as { text: string; textPath: string };
    expect(frResponse.text).toContain("Billet cuisine");
    expect(frResponse.text).toContain("Saumon grillé");
    expect(frResponse.text).toContain("Arachides (sévère)");
    const epsonPath = frJob.json().job.outputPath as string;
    expect(existsSync(epsonPath)).toBe(true);
    expect(existsSync(frResponse.textPath)).toBe(true);
    const epsonBytes = readFileSync(epsonPath);
    expect(Array.from(epsonBytes.subarray(0, 2))).toEqual([0x1b, 0x40]);
    expect(Array.from(epsonBytes.subarray(-4))).toEqual([0x1d, 0x56, 0x42, 0x00]);
    expect(emulateEscPos(epsonBytes, { vendor: "epson" }).text).toContain("Poisson, Sulfites");

    const star = await app.inject({
      method: "POST",
      url: "/v1/venues/ven_test/print/documents",
      payload: {
        ...kitchenPayload({
          idempotencyKey: "hub_kitchen_en_0001",
          ticketId: "kds_hub_000002",
          orderId: "ord_hub_000002",
          locale: "en-CA",
          station: "garde-manger",
          course: "starter",
          tableLabel: "C07",
          covers: 2,
          guestName: "Alex",
          serverName: "Sam",
          items: [
            {
              qty: 1,
              nameFr: "Salade César",
              nameEn: "Caesar salad",
              allergens: ["milk", "eggs"],
              modifiers: [{ nameFr: "Sans croûtons", nameEn: "No croutons" }],
            },
          ],
        }),
        documentKind: "kitchen_ticket",
      },
    });
    expect(star.statusCode, star.body).toBe(202);
    const starBody = star.json();
    expect(starBody).toMatchObject({
      printerId: "printer-cold",
      job: { printerId: "printer-cold", printerVendor: "star", documentKind: "kitchen_ticket" },
      document: { locale: "en-CA", columns: 32 },
      route: { stationKey: "garde-manger", printerId: "printer-cold" },
    });
    const starText = starBody.document.plainText as string;
    expect(starText).toContain("Kitchen ticket");
    expect(starText).toContain("Garde-manger");
    expect(starText).toContain("GUEST ALLERGIES");
    expect(starText).toContain("Peanuts (severe)");
    expect(starText).toContain("Milk (mild)");
    expect(starText).toContain("1x Caesar salad");
    expect(starText).toContain("+ No croutons");
    expect(starText).toContain("! Allergens: Milk, Eggs");
    expect(
      Math.max(
        ...(starBody.document.lines as Array<{ text: string }>).map((line) => line.text.length),
      ),
    ).toBeLessThanOrEqual(32);

    const secondProcess = await fixture.hub.spooler.processDue(now);
    expect(secondProcess).toMatchObject({ processed: 1, printed: 1 });
    const starJob = await app.inject({
      method: "GET",
      url: `/v1/venues/ven_test/print/jobs/${starBody.job.id}`,
    });
    expect(starJob.json().job).toMatchObject({
      status: "printed",
      printerVendor: "star",
      response: { transport: "emulator", vendor: "star", cuts: 1, beeps: 1 },
    });
    const starBytes = readFileSync(starJob.json().job.outputPath as string);
    expect(Array.from(starBytes.subarray(0, 2))).toEqual([0x1b, 0x40]);
    expect(Array.from(starBytes.subarray(-3))).toEqual([0x1b, 0x64, 0x03]);
    expect(Array.from(starBytes)).toContain(0x07);
    expect(Array.from(starBytes)).not.toContain(0x1d);
    const starEmulation = emulateEscPos(starBytes, { vendor: "star" });
    expect(starEmulation.text).toContain("Caesar salad");
    expect(starEmulation.text).toContain("Milk, Eggs");

    const reprint = await app.inject({
      method: "POST",
      url: "/v1/venues/ven_test/print/kitchen-tickets",
      payload: kitchenPayload({
        idempotencyKey: "hub_kitchen_fr_reprint",
        reprint: true,
        guestAllergens: [],
      }),
    });
    expect(reprint.statusCode).toBe(202);
    expect(reprint.json().document.plainText).toContain("RÉIMPRESSION");
    expect(reprint.json().document.plainText).not.toContain("ALLERGIES CLIENT");
    const duplicate = await app.inject({
      method: "POST",
      url: "/v1/venues/ven_test/print/documents",
      payload: {
        ...kitchenPayload({
          idempotencyKey: "hub_kitchen_fr_reprint",
          reprint: true,
          guestAllergens: [],
        }),
        documentKind: "kitchen_ticket",
      },
    });
    expect(duplicate.statusCode).toBe(200);
    expect(duplicate.json()).toMatchObject({
      duplicate: true,
      job: { id: reprint.json().job.id },
    });
    const jobs = await app.inject({ method: "GET", url: "/v1/venues/ven_test/print/jobs" });
    expect(jobs.json().jobs).toHaveLength(3);
    const status = await app.inject({ method: "GET", url: "/v1/venues/ven_test/print/status" });
    expect(status.json()).toMatchObject({
      printer: { status: "degraded", printed: 2, vendor: "epson" },
      routes: expect.arrayContaining([
        expect.objectContaining({ station: "chaud", printerId: "printer-hot", vendor: "epson" }),
        expect.objectContaining({
          station: "garde-manger",
          printerId: "printer-cold",
          vendor: "star",
        }),
        expect.objectContaining({
          station: "bar",
          printerId: "printer-bar",
          fallbackToKds: true,
          reason: "printer_offline",
        }),
      ]),
    });
    expect(status.json().alerts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "printer_offline", printerId: "printer-bar" }),
      ]),
    );
    const printers = await app.inject({ method: "GET", url: "/v1/venues/ven_test/print/printers" });
    expect(printers.json().printers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "printer-hot",
          vendor: "epson",
          health: expect.objectContaining({ printed: 1, status: "ok" }),
        }),
        expect.objectContaining({
          id: "printer-cold",
          vendor: "star",
          health: expect.objectContaining({ printed: 1, status: "ok" }),
        }),
        expect.objectContaining({
          id: "printer-bar",
          mode: "disabled",
          health: expect.objectContaining({ status: "offline", online: false }),
        }),
      ]),
    );
    const health = await app.inject({ method: "GET", url: "/health" });
    expect(health.json().checks.printer).toMatchObject({
      status: "degraded",
      printed: 2,
      alertCount: 1,
      vendor: "epson",
    });
  });

  it("sends raw ESC/POS bytes over TCP to Epson and Star network printers", async () => {
    const received: Buffer[] = [];
    let notify: (() => void) | null = null;
    const server = createServer((socket) => {
      const chunks: Buffer[] = [];
      socket.on("data", (chunk) => chunks.push(chunk));
      socket.on("end", () => {
        received.push(Buffer.concat(chunks));
        notify?.();
      });
    });
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    const now = new Date("2026-12-29T06:00:00.000Z");
    const fixture = await createFixture({
      now: () => now,
      env: {
        HUB_PRINTERS: printersJson([
          {
            id: "printer-hot",
            name: "Chaud",
            vendor: "epson",
            connection: "tcp",
            host: "127.0.0.1",
            port,
            station: "chaud",
            columns: 42,
          },
          {
            id: "printer-cold",
            name: "Garde-manger",
            vendor: "star",
            connection: "tcp",
            host: "127.0.0.1",
            port,
            station: "garde-manger",
            columns: 42,
          },
        ]),
      },
    });
    const app = fixture.hub.app;
    const hot = await app.inject({
      method: "POST",
      url: "/v1/venues/ven_test/print/kitchen-tickets",
      payload: kitchenPayload({ idempotencyKey: "tcp_kitchen_hot_0001" }),
    });
    expect(hot.statusCode, hot.body).toBe(202);
    expect((await fixture.hub.spooler.processDue(now)).printed).toBe(1);
    const cold = await app.inject({
      method: "POST",
      url: "/v1/venues/ven_test/print/kitchen-tickets",
      payload: kitchenPayload({
        idempotencyKey: "tcp_kitchen_cold_001",
        ticketId: "kds_hub_000099",
        station: "garde-manger",
        course: "starter",
        locale: "en-CA",
        items: [
          {
            qty: 1,
            nameFr: "Salade César",
            nameEn: "Caesar salad",
            allergens: ["milk"],
          },
        ],
      }),
    });
    expect(cold.statusCode, cold.body).toBe(202);
    expect((await fixture.hub.spooler.processDue(now)).printed).toBe(1);
    if (received.length < 2) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 1_000);
        notify = () => {
          if (received.length >= 2) {
            clearTimeout(timer);
            resolve();
          }
        };
        notify();
      });
    }
    expect(received).toHaveLength(2);
    const epsonBuf = received.find((buffer) =>
      emulateEscPos(buffer, { vendor: "epson" }).text.includes("Billet cuisine"),
    );
    const starBuf = received.find((buffer) =>
      emulateEscPos(buffer, { vendor: "star" }).text.includes("Kitchen ticket"),
    );
    expect(epsonBuf).toBeDefined();
    expect(starBuf).toBeDefined();
    const epson = emulateEscPos(epsonBuf as Buffer, { vendor: "epson" });
    expect(epson.text).toContain("Saumon grillé");
    expect(epson.text).toContain("Allergènes: Poisson, Sulfites");
    expect(epson.cuts).toBe(1);
    expect(epson.beeps).toBe(1);
    expect(Array.from((epsonBuf as Buffer).subarray(-4))).toEqual([0x1d, 0x56, 0x42, 0x00]);
    const star = emulateEscPos(starBuf as Buffer, { vendor: "star" });
    expect(star.text).toContain("Caesar salad");
    expect(star.text).toContain("Allergens: Milk");
    expect(star.cuts).toBe(1);
    expect(star.beeps).toBe(1);
    expect(Array.from((starBuf as Buffer).subarray(-3))).toEqual([0x1b, 0x64, 0x03]);
    expect(Array.from(starBuf as Buffer)).toContain(0x07);

    const jobs = await app.inject({ method: "GET", url: "/v1/venues/ven_test/print/jobs" });
    expect(
      jobs
        .json()
        .jobs.every(
          (job: { status: string; response: { transport: string } }) =>
            job.status === "printed" && job.response.transport === "tcp",
        ),
    ).toBe(true);
  });

  it("retries failed prints with backoff, raises alerts, falls back to KDS, DLQs, and retries manually", async () => {
    let now = new Date("2026-12-29T07:00:00.000Z");
    const transport = new FlakyTransport();
    const fixture = await createFixture({
      now: () => now,
      transports: [transport],
      env: {
        HUB_PRINTERS: printersJson([
          {
            id: "printer-hot",
            name: "Chaud",
            vendor: "epson",
            connection: "tcp",
            host: "127.0.0.1",
            station: "chaud",
            columns: 42,
          },
        ]),
      },
    });
    const app = fixture.hub.app;
    const payload = kitchenPayload({ idempotencyKey: "flaky_ticket_00001" });
    const created = await app.inject({
      method: "POST",
      url: "/v1/venues/ven_test/print/kitchen-tickets",
      payload,
    });
    expect(created.statusCode).toBe(202);
    const jobId = created.json().job.id as string;

    transport.failuresRemaining = 1;
    const first = await fixture.hub.spooler.processDue(now);
    expect(first).toMatchObject({ processed: 1, printed: 0, failed: 1, dlq: 0 });
    const failedJob = await app.inject({
      method: "GET",
      url: `/v1/venues/ven_test/print/jobs/${jobId}`,
    });
    expect(failedJob.json().job).toMatchObject({
      status: "failed",
      attempts: 1,
      lastError: "paper_jam",
      nextAttemptAt: "2026-12-29T07:00:01.000Z",
    });
    const eventsAfterFailure = fixture.hub.store
      .listEvents("ven_test", 0, ["print"], 50)
      .map((event) => event.event);
    expect(eventsAfterFailure).toEqual(
      expect.arrayContaining([
        "print.job.queued",
        "print.job.failed",
        "print.alert",
        "print.fallback",
      ]),
    );
    const alertEvent = fixture.hub.store
      .listEvents("ven_test", 0, ["print"], 50)
      .find((event) => event.event === "print.alert");
    expect(alertEvent?.data).toMatchObject({
      severity: "warning",
      code: "print_job_failed",
      printerId: "printer-hot",
      jobId,
      attempts: 1,
      error: "paper_jam",
    });
    const fallbackEvent = fixture.hub.store
      .listEvents("ven_test", 0, ["print"], 50)
      .find((event) => event.event === "print.fallback");
    expect(fallbackEvent?.data).toMatchObject({
      mode: "kds",
      reason: "print_failed",
      jobId,
      printerId: "printer-hot",
    });
    const statusAfterFailure = await app.inject({
      method: "GET",
      url: "/v1/venues/ven_test/print/status",
    });
    expect(statusAfterFailure.json()).toMatchObject({
      printer: { status: "degraded", failed: 1, queueDepth: 1 },
      alerts: [
        expect.objectContaining({
          severity: "warning",
          code: "print_job_failed",
          jobId,
          attempts: 1,
        }),
      ],
    });
    const healthAfterFailure = await app.inject({ method: "GET", url: "/health" });
    expect(healthAfterFailure.json()).toMatchObject({
      status: "degraded",
      checks: { printer: { status: "degraded", alertCount: 1, failed: 1 } },
    });
    expect(fixture.logs.join("\n")).toContain("print job failed; retry scheduled");

    // Backoff not elapsed: no transport call.
    expect(await fixture.hub.spooler.processDue(now)).toMatchObject({ processed: 0 });
    expect(transport.calls).toHaveLength(1);

    now = new Date(now.getTime() + 1_001);
    const recovered = await fixture.hub.spooler.processDue(now);
    expect(recovered).toMatchObject({ processed: 1, printed: 1, failed: 0, dlq: 0 });
    const printed = await app.inject({
      method: "GET",
      url: `/v1/venues/ven_test/print/jobs/${jobId}`,
    });
    expect(printed.json().job).toMatchObject({
      status: "printed",
      attempts: 2,
      outputPath: `/tmp/spool/${jobId}.bin`,
    });
    expect(transport.calls).toHaveLength(2);
    const statusAfterRecovery = await app.inject({
      method: "GET",
      url: "/v1/venues/ven_test/print/status",
    });
    expect(statusAfterRecovery.json().alerts).toEqual([]);
    expect(transport.calls.filter((id) => id === jobId)).toHaveLength(2);
    expect(fixture.logs.join("\n")).toContain("[hub-print] job printed");
    expect(fixture.logs.join("\n")).not.toContain("HUB_SYNC_TOKEN");

    // Duplicate submission does not create or print a second job.
    const duplicate = await app.inject({
      method: "POST",
      url: "/v1/venues/ven_test/print/kitchen-tickets",
      payload,
    });
    expect(duplicate.statusCode).toBe(200);
    expect(duplicate.json()).toMatchObject({ duplicate: true, job: { id: jobId } });
    expect(await fixture.hub.spooler.processDue(now)).toMatchObject({ processed: 0 });
    expect(transport.calls.filter((id) => id === jobId)).toHaveLength(2);

    // Second job fails to DLQ then is manually retried and printed once.
    const secondPayload = kitchenPayload({ idempotencyKey: "flaky_ticket_00002" });
    const secondCreated = await app.inject({
      method: "POST",
      url: "/v1/venues/ven_test/print/kitchen-tickets",
      payload: secondPayload,
    });
    const secondJobId = secondCreated.json().job.id as string;
    transport.failuresRemaining = 2;
    await fixture.hub.spooler.processDue(now);
    now = new Date(now.getTime() + 1_001);
    const dlq = await fixture.hub.spooler.processDue(now);
    expect(dlq).toMatchObject({ processed: 1, printed: 0, failed: 0, dlq: 1 });
    const deadJob = await app.inject({
      method: "GET",
      url: `/v1/venues/ven_test/print/jobs/${secondJobId}`,
    });
    expect(deadJob.json().job).toMatchObject({
      status: "dlq",
      attempts: 2,
      lastError: "paper_jam",
    });
    expect(deadJob.json().job.deadLetteredAt).not.toBeNull();
    const eventsAfterDlq = fixture.hub.store
      .listEvents("ven_test", 0, ["print"], 100)
      .filter((event) => event.event === "print.alert")
      .map((event) => event.data);
    expect(eventsAfterDlq).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          severity: "critical",
          code: "print_job_dlq",
          jobId: secondJobId,
        }),
      ]),
    );
    const fallbackAfterDlq = fixture.hub.store
      .listEvents("ven_test", 0, ["print"], 100)
      .filter((event) => event.event === "print.fallback")
      .map((event) => event.data);
    expect(fallbackAfterDlq).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ reason: "print_dlq", jobId: secondJobId, mode: "kds" }),
      ]),
    );
    const statusAfterDlq = await app.inject({
      method: "GET",
      url: "/v1/venues/ven_test/print/status",
    });
    expect(statusAfterDlq.json().alerts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          severity: "critical",
          code: "print_job_dlq",
          jobId: secondJobId,
        }),
      ]),
    );
    expect(fixture.logs.join("\n")).toContain("print job moved to DLQ");

    const retry = await app.inject({
      method: "POST",
      url: `/v1/venues/ven_test/print/jobs/${secondJobId}/retry`,
    });
    expect(retry.statusCode).toBe(200);
    expect(retry.json().job).toMatchObject({ status: "queued", attempts: 0 });
    const afterRetry = await fixture.hub.spooler.processDue(now);
    expect(afterRetry).toMatchObject({ processed: 1, printed: 1 });
    expect(transport.calls.filter((id) => id === secondJobId)).toHaveLength(3);
    const statusFinal = await app.inject({
      method: "GET",
      url: "/v1/venues/ven_test/print/status",
    });
    expect(statusFinal.json().alerts).toEqual([]);
  });

  it("falls back to KDS for offline/disabled printers, rejects legal bills, and prints FR/EN non-fiscal receipts", async () => {
    const now = new Date("2026-12-29T08:00:00.000Z");
    const fixture = await createFixture({
      now: () => now,
      env: {
        HUB_PRINT_LOCALE: "fr-CA",
        HUB_PRINTER_ROUTES: JSON.stringify({ grill: "printer-bar" }),
        HUB_PRINTERS: printersJson([
          {
            id: "printer-hot",
            name: "Chaud",
            vendor: "epson",
            connection: "emulator",
            station: "chaud",
            columns: 42,
          },
          {
            id: "printer-bar",
            name: "Bar",
            vendor: "star",
            connection: "disabled",
            station: "bar",
            online: false,
          },
        ]),
      },
    });
    const app = fixture.hub.app;

    const offlineTicket = await app.inject({
      method: "POST",
      url: "/v1/venues/ven_test/print/kitchen-tickets",
      payload: kitchenPayload({
        idempotencyKey: "fallback_ticket_0001",
        station: "bar",
        course: "drink",
        locale: undefined,
        items: [{ qty: 2, nameFr: "Vin rouge", nameEn: "Red wine" }],
      }),
    });
    expect(offlineTicket.statusCode, offlineTicket.body).toBe(202);
    const offlineBody = offlineTicket.json();
    expect(offlineBody).toMatchObject({
      kind: "kitchen_ticket",
      printerId: "printer-bar",
      fallback: {
        mode: "kds",
        reason: "printer_offline",
        messageKey: "kds.printerFallback",
      },
      document: { locale: "fr-CA" },
      route: {
        stationKey: "bar",
        printerId: "printer-bar",
        fallbackToKds: true,
        reason: "printer_offline",
      },
      job: { printerId: "printer-bar", printerVendor: "star", documentKind: "kitchen_ticket" },
    });
    expect(offlineBody.document.plainText).toContain("Billet cuisine");
    const fallbackEvents = fixture.hub.store
      .listEvents("ven_test", 0, ["print"], 50)
      .filter((event) => event.event === "print.fallback");
    expect(fallbackEvents).toHaveLength(1);
    expect(fallbackEvents[0]?.data).toMatchObject({
      mode: "kds",
      reason: "printer_offline",
      jobId: offlineBody.job.id,
      printerId: "printer-bar",
    });

    const routed = await app.inject({
      method: "POST",
      url: "/v1/venues/ven_test/print/kitchen-tickets",
      payload: kitchenPayload({
        idempotencyKey: "fallback_ticket_0002",
        station: "grill",
        course: "main",
        items: [{ qty: 1, nameFr: "Entrecôte", nameEn: "Ribeye" }],
      }),
    });
    expect(routed.statusCode).toBe(202);
    expect(routed.json()).toMatchObject({
      printerId: "printer-bar",
      route: {
        stationKey: "grill",
        source: "route",
        printerId: "printer-bar",
        fallbackToKds: true,
      },
    });

    const status = await app.inject({ method: "GET", url: "/v1/venues/ven_test/print/status" });
    expect(status.json().alerts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "printer_offline", printerId: "printer-bar" }),
      ]),
    );
    expect(status.json().routes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          station: "grill",
          printerId: "printer-bar",
          source: "route",
          fallbackToKds: true,
          reason: "printer_offline",
        }),
        expect.objectContaining({
          station: "chaud",
          printerId: "printer-hot",
          fallbackToKds: false,
        }),
      ]),
    );

    for (const [documentKind, code] of [
      ["legal_bill", "legal_bill_not_supported"],
      ["fiscal_invoice", "legal_bill_not_supported"],
      ["invoice", "legal_bill_not_supported"],
      ["facture", "legal_bill_not_supported"],
      ["poster", "unsupported_document_kind"],
    ] as const) {
      const rejected = await app.inject({
        method: "POST",
        url: "/v1/venues/ven_test/print/documents",
        payload: { documentKind, ...kitchenPayload() },
      });
      expect(rejected.statusCode, documentKind).toBe(422);
      expect(rejected.json().code, documentKind).toBe(code);
    }
    const missingKind = await app.inject({
      method: "POST",
      url: "/v1/venues/ven_test/print/documents",
      payload: kitchenPayload(),
    });
    expect(missingKind.statusCode).toBe(422);
    expect(missingKind.json().code).toBe("validation_error");
    const noLegalRoute = await app.inject({
      method: "POST",
      url: "/v1/venues/ven_test/print/legal-bill",
      payload: kitchenPayload(),
    });
    expect(noLegalRoute.statusCode).toBe(404);
    expect(PRINT_DOCUMENT_KINDS).toEqual(["kitchen_ticket", "non_fiscal_receipt"]);

    const frReceipt = await app.inject({
      method: "POST",
      url: "/v1/venues/ven_test/print/receipts",
      payload: receiptPayload({ idempotencyKey: "hub_receipt_fr_0002" }),
    });
    expect(frReceipt.statusCode, frReceipt.body).toBe(202);
    const frReceiptBody = frReceipt.json();
    expect(frReceiptBody).toMatchObject({
      kind: "non_fiscal_receipt",
      printerId: "printer-hot",
      fallback: null,
      document: { kind: "non_fiscal_receipt", locale: "fr-CA", columns: 42 },
      job: {
        documentKind: "non_fiscal_receipt",
        printerVendor: "epson",
        printerId: "printer-hot",
      },
    });
    const frReceiptText = frReceiptBody.document.plainText as string;
    expect(frReceiptText).toContain("Reçu de service — non fiscal");
    expect(frReceiptText).toContain("Document non fiscal");
    expect(frReceiptText).toContain("Sous-total");
    expect(frReceiptText).toContain("Pourboire");
    expect(frReceiptText).toContain("99,00 $");
    expect(frReceiptText).toContain("2026-12-28 19:15");
    expect(frReceiptText).not.toMatch(/facture|invoice|\bTPS\b|\bTVQ\b|\bGST\b|\bQST\b/i);

    const enReceipt = await app.inject({
      method: "POST",
      url: "/v1/venues/ven_test/print/documents",
      payload: {
        documentKind: "non_fiscal_receipt",
        ...receiptPayload({
          idempotencyKey: "hub_receipt_en_0002",
          locale: "en-CA",
          receiptId: "rcpt_hub_000002",
        }),
      },
    });
    expect(enReceipt.statusCode, enReceipt.body).toBe(202);
    const enReceiptText = enReceipt.json().document.plainText as string;
    expect(enReceiptText).toContain("Service receipt — non-fiscal");
    expect(enReceiptText).toContain("Subtotal");
    expect(enReceiptText).toContain("$56.00");
    expect(enReceiptText).toContain("$99.00");
    expect(enReceiptText).not.toMatch(/facture|invoice|\bTPS\b|\bTVQ\b|\bGST\b|\bQST\b/i);

    const processed = await fixture.hub.spooler.processDue(now);
    expect(processed).toMatchObject({ processed: 4, printed: 2, failed: 2, dlq: 0 });
    const printedReceipt = await app.inject({
      method: "GET",
      url: `/v1/venues/ven_test/print/jobs/${frReceiptBody.job.id}`,
    });
    expect(printedReceipt.json().job).toMatchObject({
      status: "printed",
      documentKind: "non_fiscal_receipt",
      response: { transport: "emulator", vendor: "epson", cuts: 1, beeps: 0 },
    });
    expect(printedReceipt.json().job.response.text).toContain("Reçu de service - non fiscal");
    const duplicateReceipt = await app.inject({
      method: "POST",
      url: "/v1/venues/ven_test/print/receipts",
      payload: receiptPayload({ idempotencyKey: "hub_receipt_fr_0002" }),
    });
    expect(duplicateReceipt.statusCode).toBe(200);
    expect(duplicateReceipt.json()).toMatchObject({
      duplicate: true,
      job: { id: frReceiptBody.job.id },
    });
  });
});
