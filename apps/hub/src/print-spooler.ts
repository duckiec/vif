import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Logger } from "pino";
import type { HubConfig } from "./config.js";
import type { HubStore, PrinterMode, PrintJobRecord } from "./db.js";
import type { HubRealtime } from "./realtime.js";

/**
 * Durable print spooler for the Venue Hub (STEP-020).
 *
 * Jobs are persisted in SQLite before delivery, retried with the shared
 * exponential backoff/DLQ policy, and can be drained while the WAN is down.
 * STEP-021 adds ESC/POS templates and Epson/Star transports; this step ships
 * the spooler queue, retry/backoff/DLQ, printer status, and a file-backed
 * sandbox transport for local verification.
 */

export interface PrintResult {
  outputPath: string | null;
  response?: Record<string, unknown>;
}

export interface PrinterTransport {
  readonly id: string;
  readonly name: string;
  readonly mode: PrinterMode;
  isOnline(): boolean;
  print(job: PrintJobRecord): Promise<PrintResult>;
}

export class SandboxFilePrinterTransport implements PrinterTransport {
  readonly mode: PrinterMode = "sandbox";

  constructor(
    readonly id: string,
    readonly name: string,
    private readonly spoolDir: string,
  ) {}

  isOnline(): boolean {
    return true;
  }

  async print(job: PrintJobRecord): Promise<PrintResult> {
    mkdirSync(this.spoolDir, { recursive: true });
    const outputPath = join(this.spoolDir, `${job.id}.txt`);
    const text = [
      "VIF VENUE HUB PRINT SPOOL (sandbox)",
      `Job: ${job.id}`,
      `Printer: ${this.name} (${this.id})`,
      `Station: ${job.station ?? "-"}`,
      `Title: ${job.title}`,
      "---",
      ...job.lines,
      "",
    ].join("\n");
    const tempPath = `${outputPath}.tmp`;
    writeFileSync(tempPath, text, "utf8");
    renameSync(tempPath, outputPath);
    return {
      outputPath,
      response: { transport: "sandbox", bytes: Buffer.byteLength(text, "utf8") },
    };
  }
}

export class DisabledPrinterTransport implements PrinterTransport {
  readonly mode: PrinterMode = "disabled";

  constructor(
    readonly id: string,
    readonly name: string,
  ) {}

  isOnline(): boolean {
    return false;
  }

  async print(_job: PrintJobRecord): Promise<PrintResult> {
    throw new Error("printer_offline");
  }
}

export interface PrintSpoolSummary {
  processed: number;
  printed: number;
  failed: number;
  dlq: number;
  online: boolean;
}

export interface PrinterHealthSnapshot {
  status: "ok" | "degraded" | "offline";
  mode: PrinterMode;
  printerId: string;
  name: string;
  online: boolean;
  queueDepth: number;
  due: number;
  total: number;
  queued: number;
  printing: number;
  printed: number;
  failed: number;
  dlq: number;
  lastError: string | null;
  lastPrintedAt: string | null;
  oldestQueuedAt: string | null;
}

export interface PrintSpoolerOptions {
  store: HubStore;
  config: HubConfig;
  logger: Logger;
  realtime: HubRealtime;
  transport?: PrinterTransport;
  now?: () => Date;
}

export class PrintSpooler {
  private readonly transport: PrinterTransport;
  private readonly now: () => Date;
  private timer: NodeJS.Timeout | null = null;
  private started = false;
  private inFlight: Promise<PrintSpoolSummary> | null = null;

  constructor(private readonly options: PrintSpoolerOptions) {
    this.now = options.now ?? (() => new Date());
    const { config } = options;
    this.transport =
      options.transport ??
      (config.printerMode === "disabled"
        ? new DisabledPrinterTransport(config.printerId, config.printerName)
        : new SandboxFilePrinterTransport(config.printerId, config.printerName, config.spoolDir));
    options.store.ensurePrinter({
      id: this.transport.id,
      name: this.transport.name,
      mode: this.transport.mode,
      now: this.now(),
    });
  }

  start(): void {
    if (this.started) {
      return;
    }
    this.started = true;
    const recovered = this.options.store.recoverInterruptedPrintJobs(this.now());
    if (recovered > 0) {
      this.options.logger.warn({ recovered }, "[hub-print] recovered interrupted print jobs");
    }
    void this.processDue(this.now()).catch((error: unknown) => {
      this.options.logger.error(
        { err: error instanceof Error ? error.message : String(error) },
        "[hub-print] spool tick failed",
      );
    });
    this.timer = setInterval(() => {
      void this.processDue(this.now()).catch((error: unknown) => {
        this.options.logger.error(
          { err: error instanceof Error ? error.message : String(error) },
          "[hub-print] spool tick failed",
        );
      });
    }, this.options.config.printIntervalMs);
    this.timer.unref();
  }

  async stop(): Promise<void> {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.started = false;
    if (this.inFlight) {
      try {
        await this.inFlight;
      } catch {
        // errors are logged by processDue
      }
    }
  }

  processDue(now: Date = this.now()): Promise<PrintSpoolSummary> {
    if (this.inFlight) {
      return this.inFlight;
    }
    const promise = this.execute(now).finally(() => {
      this.inFlight = null;
    });
    this.inFlight = promise;
    return promise;
  }

  private async execute(now: Date): Promise<PrintSpoolSummary> {
    const { store, logger } = this.options;
    const online = this.transport.isOnline();
    const due = store.listDuePrintJobs(now, 25);
    const summary: PrintSpoolSummary = {
      processed: 0,
      printed: 0,
      failed: 0,
      dlq: 0,
      online,
    };
    for (const candidate of due) {
      const job = store.claimPrintJob(candidate.id, now);
      if (!job) {
        continue;
      }
      summary.processed += 1;
      if (!online) {
        this.recordFailure(job, "printer_offline", now, summary);
        continue;
      }
      try {
        const result = await this.transport.print(job);
        const printed = store.completePrintJob(job.id, {
          outputPath: result.outputPath,
          ...(result.response ? { response: result.response } : {}),
          now,
        });
        summary.printed += 1;
        logger.info(
          {
            jobId: job.id,
            printerId: this.transport.id,
            station: job.station,
            attempts: printed?.attempts ?? job.attempts + 1,
            outputPath: result.outputPath,
          },
          "[hub-print] job printed",
        );
        this.publish("print.job.printed", {
          jobId: job.id,
          printerId: this.transport.id,
          station: job.station,
          title: job.title,
          attempts: printed?.attempts ?? job.attempts + 1,
          outputPath: result.outputPath,
        });
      } catch (error) {
        const message =
          error instanceof Error && error.message.trim().length > 0
            ? error.message
            : "print_failed";
        this.recordFailure(job, message, now, summary);
      }
    }
    const counts = store.printCounts(now);
    if (!online) {
      store.setPrinterStatus(this.transport.id, "offline", "printer_offline");
    } else if (counts.failed > 0 || counts.dlq > 0) {
      store.setPrinterStatus(this.transport.id, "degraded", counts.lastError);
    } else {
      store.setPrinterStatus(this.transport.id, "ready", null);
    }
    return summary;
  }

  private recordFailure(
    job: PrintJobRecord,
    error: string,
    now: Date,
    summary: PrintSpoolSummary,
  ): void {
    const failed = this.options.store.failPrintJob(job.id, error, now);
    if (!failed) {
      return;
    }
    if (failed.status === "dlq") {
      summary.dlq += 1;
      this.options.logger.error(
        {
          jobId: job.id,
          printerId: this.transport.id,
          attempts: failed.attempts,
          error,
        },
        "[hub-print] print job moved to DLQ",
      );
      this.publish("print.job.dlq", {
        jobId: job.id,
        printerId: this.transport.id,
        station: job.station,
        attempts: failed.attempts,
        error,
      });
      return;
    }
    summary.failed += 1;
    this.options.logger.warn(
      {
        jobId: job.id,
        printerId: this.transport.id,
        attempts: failed.attempts,
        nextAttemptAt: failed.nextAttemptAt,
        error,
      },
      "[hub-print] print job failed; retry scheduled",
    );
    this.publish("print.job.failed", {
      jobId: job.id,
      printerId: this.transport.id,
      station: job.station,
      attempts: failed.attempts,
      nextAttemptAt: failed.nextAttemptAt,
      error,
    });
  }

  notifyQueued(job: PrintJobRecord, duplicate: boolean): void {
    this.publish("print.job.queued", {
      jobId: job.id,
      printerId: job.printerId,
      station: job.station,
      title: job.title,
      status: job.status,
      duplicate,
    });
  }

  notifyRetry(job: PrintJobRecord): void {
    this.publish("print.job.retried", {
      jobId: job.id,
      printerId: job.printerId,
      station: job.station,
      status: job.status,
    });
  }

  private publish(event: string, data: Record<string, unknown>): void {
    try {
      this.options.realtime.publish({ channel: "print", event, data });
    } catch (error) {
      this.options.logger.warn(
        { event, err: error instanceof Error ? error.message : String(error) },
        "[hub-print] event publish failed",
      );
    }
  }

  status(now: Date = this.now()): PrinterHealthSnapshot {
    const counts = this.options.store.printCounts(now);
    const online = this.transport.isOnline();
    const queueDepth = counts.queued + counts.printing + counts.failed;
    const status: PrinterHealthSnapshot["status"] = !online
      ? "offline"
      : counts.dlq > 0 || counts.failed > 0
        ? "degraded"
        : "ok";
    return {
      status,
      mode: this.transport.mode,
      printerId: this.transport.id,
      name: this.transport.name,
      online,
      queueDepth,
      due: counts.due,
      total: counts.total,
      queued: counts.queued,
      printing: counts.printing,
      printed: counts.printed,
      failed: counts.failed,
      dlq: counts.dlq,
      lastError: counts.lastError ?? (online ? null : "printer_offline"),
      lastPrintedAt: counts.lastPrintedAt,
      oldestQueuedAt: counts.oldestQueuedAt,
    };
  }
}
