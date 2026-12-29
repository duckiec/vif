import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { type HubConfig, resolveHubConfig } from "./config.js";
import type { PrintJobRecord } from "./db.js";
import { HubStore, PrintIdempotencyConflictError } from "./db.js";
import { createHubLogger } from "./logger.js";
import { type PrinterTransport, type PrintResult, PrintSpooler } from "./print-spooler.js";
import { HubRealtime } from "./realtime.js";

interface TestContext {
  dir: string;
  config: HubConfig;
  store: HubStore;
  realtime: HubRealtime;
  spooler: PrintSpooler;
  cleanup: () => void;
}

const contexts: TestContext[] = [];

afterEach(() => {
  for (const context of contexts.splice(0)) {
    context.cleanup();
  }
});

class FakeTransport implements PrinterTransport {
  readonly id = "default";
  readonly name = "Pass";
  readonly mode = "sandbox" as const;
  online = true;
  failuresRemaining = 0;
  calls: string[] = [];
  failMessage = "paper_jam";

  isOnline(): boolean {
    return this.online;
  }

  async print(job: PrintJobRecord): Promise<PrintResult> {
    this.calls.push(job.id);
    if (!this.online) {
      throw new Error("printer_offline");
    }
    if (this.failuresRemaining > 0) {
      this.failuresRemaining -= 1;
      throw new Error(this.failMessage);
    }
    return { outputPath: `/tmp/spool/${job.id}.txt`, response: { transport: "fake" } };
  }
}

function createContext(
  options: {
    now?: () => Date;
    transport?: PrinterTransport;
    printerMode?: "sandbox" | "disabled";
  } = {},
): TestContext {
  const dir = mkdtempSync(join(tmpdir(), "vif-hub-print-"));
  const config = resolveHubConfig(
    {
      HUB_DATA_DIR: dir,
      HUB_VENUE_ID: "ven_test",
      HUB_LOG_LEVEL: "silent",
      HUB_MDNS_ENABLED: "0",
      HUB_SYNC_MAX_ATTEMPTS: "2",
      HUB_PRINT_INTERVAL_MS: "60000",
      ...(options.printerMode ? { HUB_PRINTER_MODE: options.printerMode } : {}),
    },
    { cwd: dir },
  );
  const logger = createHubLogger(config, {
    destination: { write: () => {} },
  }).logger;
  const store = new HubStore(config.dbPath);
  const now = options.now ?? (() => new Date("2026-12-28T19:00:00.000Z"));
  const realtime = new HubRealtime({ store, config, logger, now });
  const spooler = new PrintSpooler({
    store,
    config,
    logger,
    realtime,
    now,
    ...(options.transport ? { transport: options.transport } : {}),
  });
  const context: TestContext = {
    dir,
    config,
    store,
    realtime,
    spooler,
    cleanup: () => {
      store.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
  contexts.push(context);
  return context;
}

describe("hub print spooler", () => {
  it("prints a queued job through the sandbox spool file", async () => {
    const context = createContext();
    const now = new Date("2026-12-28T19:00:00.000Z");
    const { job } = context.store.enqueuePrintJob({
      printerId: "default",
      station: "chaud",
      title: "Ticket cuisine",
      lines: ["Table C03", "2x Poulet rôti", "Sans arachides"],
      idempotencyKey: "print_sandbox_0001",
      now,
    });
    expect(job.status).toBe("queued");
    expect(context.spooler.status(now)).toMatchObject({
      status: "ok",
      online: true,
      queueDepth: 1,
      queued: 1,
      printed: 0,
    });

    const summary = await context.spooler.processDue(now);
    expect(summary).toMatchObject({ processed: 1, printed: 1, failed: 0, dlq: 0, online: true });
    const printed = context.store.getPrintJob(job.id);
    expect(printed?.status).toBe("printed");
    expect(printed?.attempts).toBe(1);
    expect(printed?.printedAt).toBe(now.toISOString());
    expect(printed?.outputPath).toBe(join(context.config.spoolDir, `${job.id}.txt`));
    expect(existsSync(printed?.outputPath ?? "")).toBe(true);
    const content = readFileSync(printed?.outputPath ?? "", "utf8");
    expect(content).toContain("VIF VENUE HUB PRINT SPOOL");
    expect(content).toContain("Ticket cuisine");
    expect(content).toContain("2x Poulet rôti");
    expect(content).toContain("Sans arachides");
    expect(context.spooler.status(now)).toMatchObject({
      status: "ok",
      queueDepth: 0,
      printed: 1,
      lastError: null,
    });
    const events = context.store
      .listEvents("ven_test", 0, ["print"], 20)
      .map((event) => event.event);
    expect(events).toContain("print.job.printed");
  });

  it("dedupes print jobs by idempotency key and rejects key reuse with a different body", () => {
    const context = createContext();
    const now = new Date("2026-12-28T19:05:00.000Z");
    const first = context.store.enqueuePrintJob({
      printerId: "default",
      title: "Ticket bar",
      lines: ["Table B02", "2x Vin rouge"],
      idempotencyKey: "print_dup_00001",
      now,
    });
    expect(first.duplicate).toBe(false);
    const duplicate = context.store.enqueuePrintJob({
      printerId: "default",
      title: "Ticket bar",
      lines: ["Table B02", "2x Vin rouge"],
      idempotencyKey: "print_dup_00001",
      now: new Date(now.getTime() + 5_000),
    });
    expect(duplicate.duplicate).toBe(true);
    expect(duplicate.job.id).toBe(first.job.id);
    expect(context.store.listPrintJobs()).toHaveLength(1);

    expect(() =>
      context.store.enqueuePrintJob({
        printerId: "default",
        title: "Ticket bar",
        lines: ["Table B02", "3x Vin rouge"],
        idempotencyKey: "print_dup_00001",
        now,
      }),
    ).toThrow(PrintIdempotencyConflictError);
  });

  it("retries failed prints with backoff, moves to DLQ, and supports manual retry", async () => {
    const transport = new FakeTransport();
    transport.failuresRemaining = 2;
    const now = new Date("2026-12-28T19:10:00.000Z");
    const context = createContext({ transport, now: () => now });
    const { job } = context.store.enqueuePrintJob({
      printerId: "default",
      title: "Ticket chaud",
      lines: ["1x Saumon"],
      idempotencyKey: "print_fail_00001",
      maxAttempts: 2,
      now,
    });

    const first = await context.spooler.processDue(now);
    expect(first).toMatchObject({ printed: 0, failed: 1, dlq: 0 });
    const failed = context.store.getPrintJob(job.id);
    expect(failed).toMatchObject({
      status: "failed",
      attempts: 1,
      lastError: "paper_jam",
      nextAttemptAt: "2026-12-28T19:10:01.000Z",
    });
    expect(context.spooler.status(now)).toMatchObject({ status: "degraded", failed: 1 });

    // Not due yet: spooler does not hammer a failing printer.
    expect(await context.spooler.processDue(now)).toMatchObject({ processed: 0 });
    expect(transport.calls).toHaveLength(1);

    const second = await context.spooler.processDue(new Date(now.getTime() + 1_001));
    expect(second).toMatchObject({ printed: 0, failed: 0, dlq: 1 });
    const dead = context.store.getPrintJob(job.id);
    expect(dead).toMatchObject({ status: "dlq", attempts: 2 });
    expect(dead?.deadLetteredAt).not.toBeNull();
    expect(context.spooler.status(now)).toMatchObject({ status: "degraded", dlq: 1 });

    const retried = context.store.retryPrintJob(job.id, now);
    expect(retried).toMatchObject({
      status: "queued",
      attempts: 0,
      lastError: null,
      deadLetteredAt: null,
    });
    const eventNames = context.store
      .listEvents("ven_test", 0, ["print"], 20)
      .map((event) => event.event);
    expect(eventNames).toEqual(expect.arrayContaining(["print.job.failed", "print.job.dlq"]));
  });

  it("reports offline printers, records failures without calling the transport, and recovers interrupted jobs", async () => {
    const transport = new FakeTransport();
    transport.online = false;
    const now = new Date("2026-12-28T19:20:00.000Z");
    const context = createContext({ transport, now: () => now });
    expect(context.spooler.status(now)).toMatchObject({
      status: "offline",
      online: false,
      lastError: "printer_offline",
    });
    const { job } = context.store.enqueuePrintJob({
      printerId: "default",
      title: "Ticket froid",
      lines: ["1x Salade"],
      idempotencyKey: "print_offline_001",
      maxAttempts: 2,
      now,
    });
    const summary = await context.spooler.processDue(now);
    expect(summary).toMatchObject({ processed: 1, failed: 1, online: false });
    expect(transport.calls).toHaveLength(0);
    expect(context.store.getPrintJob(job.id)).toMatchObject({
      status: "failed",
      lastError: "printer_offline",
    });

    // A job interrupted while "printing" is recovered after a hub restart.
    const { job: interrupted } = context.store.enqueuePrintJob({
      printerId: "default",
      title: "Ticket dessert",
      lines: ["1x Tarte"],
      idempotencyKey: "print_restart_001",
      maxAttempts: 3,
      now,
    });
    context.store.claimPrintJob(interrupted.id, now);
    expect(context.store.getPrintJob(interrupted.id)?.status).toBe("printing");
    const recovered = context.store.recoverInterruptedPrintJobs(now);
    expect(recovered).toBe(1);
    expect(context.store.getPrintJob(interrupted.id)).toMatchObject({
      status: "failed",
      attempts: 1,
      lastError: "hub_restart_interrupted",
    });
  });

  it("marks explicitly disabled printers offline in health", () => {
    const context = createContext({ printerMode: "disabled" });
    const now = new Date("2026-12-28T19:30:00.000Z");
    expect(context.spooler.status(now)).toMatchObject({
      status: "offline",
      mode: "disabled",
      online: false,
    });
    expect(context.store.listPrinters()).toHaveLength(1);
    expect(context.store.listPrinters()[0]).toMatchObject({ id: "default", mode: "disabled" });
  });
});
