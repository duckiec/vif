import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { createConnection } from "node:net";
import { join } from "node:path";
import {
  ESCPOS_PROFILES,
  emulateEscPos,
  encodePrinterText,
  type PrinterVendor,
} from "@vif/domain/printing";
import type { Logger } from "pino";
import type { HubConfig } from "./config.js";
import type { HubStore, PrinterMode, PrintJobRecord, PrintPrinterRecord } from "./db.js";
import type { HubRealtime } from "./realtime.js";

/**
 * Durable print spooler and vendor transports for the Venue Hub (STEP-021).
 *
 * Jobs are persisted in SQLite before delivery, retried with the shared
 * exponential backoff/DLQ policy, and rendered using Epson/Star ESC/POS
 * profiles. Transports cover raw TCP (port 9100), file-backed sandbox,
 * the test emulator (decodes ESC/POS and writes capture files), and disabled
 * printers for offline drills. Print failures raise alerts and fall back to
 * the KDS (tickets remain on screen).
 */

export interface PrintResult {
  outputPath: string | null;
  response?: Record<string, unknown>;
}

export interface PrinterTransport {
  readonly id: string;
  readonly name: string;
  readonly mode: PrinterMode;
  readonly vendor?: PrinterVendor;
  isOnline(): boolean;
  print(job: PrintJobRecord): Promise<PrintResult>;
}

export function renderRawLinesEscPos(
  lines: ReadonlyArray<string>,
  vendor: PrinterVendor,
): Uint8Array {
  const profile = ESCPOS_PROFILES[vendor];
  const bytes: number[] = [...profile.init, ...profile.codePage];
  for (const line of lines) {
    bytes.push(...encodePrinterText(line));
    bytes.push(0x0a);
  }
  bytes.push(...profile.feedLines(2), ...profile.cut);
  return Uint8Array.from(bytes);
}

export function jobPrinterBytes(job: PrintJobRecord, vendor: PrinterVendor): Uint8Array {
  if (job.contentBase64) {
    return Uint8Array.from(Buffer.from(job.contentBase64, "base64"));
  }
  return renderRawLinesEscPos(job.lines, vendor);
}

export class SandboxFilePrinterTransport implements PrinterTransport {
  readonly mode: PrinterMode = "sandbox";

  constructor(
    readonly id: string,
    readonly name: string,
    private readonly spoolDir: string,
    readonly vendor: PrinterVendor = "epson",
  ) {}

  isOnline(): boolean {
    return true;
  }

  async print(job: PrintJobRecord): Promise<PrintResult> {
    mkdirSync(this.spoolDir, { recursive: true });
    const outputPath = join(this.spoolDir, `${job.id}.txt`);
    if (job.documentKind === "raw" && !job.contentBase64) {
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
    const bytes = jobPrinterBytes(job, this.vendor);
    const escposPath = join(this.spoolDir, `${job.id}.escpos`);
    writeFileSync(escposPath, bytes);
    const emulation = emulateEscPos(bytes, { vendor: this.vendor });
    const text = `${emulation.text}\n`;
    const tempPath = `${outputPath}.tmp`;
    writeFileSync(tempPath, text, "utf8");
    renameSync(tempPath, outputPath);
    return {
      outputPath,
      response: {
        transport: "sandbox",
        vendor: this.vendor,
        bytes: bytes.length,
        escposPath,
        text: emulation.text,
      },
    };
  }
}

export class EmulatorPrinterTransport implements PrinterTransport {
  readonly mode: PrinterMode = "emulator";

  constructor(
    readonly id: string,
    readonly name: string,
    readonly vendor: PrinterVendor,
    private readonly spoolDir: string,
    private readonly online = true,
  ) {}

  isOnline(): boolean {
    return this.online;
  }

  async print(job: PrintJobRecord): Promise<PrintResult> {
    mkdirSync(this.spoolDir, { recursive: true });
    const bytes = jobPrinterBytes(job, this.vendor);
    const emulation = emulateEscPos(bytes, { vendor: this.vendor });
    const outputPath = join(this.spoolDir, `${job.id}.escpos`);
    const textPath = join(this.spoolDir, `${job.id}.txt`);
    writeFileSync(outputPath, bytes);
    writeFileSync(textPath, `${emulation.text}\n`, "utf8");
    return {
      outputPath,
      response: {
        transport: "emulator",
        printerId: this.id,
        vendor: this.vendor,
        bytes: bytes.length,
        text: emulation.text,
        lines: emulation.lines,
        cuts: emulation.cuts,
        beeps: emulation.beeps,
        boldLines: emulation.boldLines,
        textPath,
      },
    };
  }
}

export class DisabledPrinterTransport implements PrinterTransport {
  readonly mode: PrinterMode = "disabled";

  constructor(
    readonly id: string,
    readonly name: string,
    readonly vendor: PrinterVendor = "epson",
  ) {}

  isOnline(): boolean {
    return false;
  }

  async print(_job: PrintJobRecord): Promise<PrintResult> {
    throw new Error("printer_offline");
  }
}

export interface TcpPrinterTransportOptions {
  host: string;
  port?: number;
  timeoutMs?: number;
  online?: boolean;
}

/** Raw ESC/POS over TCP (Epson/Star network printers, port 9100 by default). */
export class TcpPrinterTransport implements PrinterTransport {
  readonly mode: PrinterMode = "tcp";
  private readonly host: string;
  private readonly port: number;
  private readonly timeoutMs: number;
  private readonly online: boolean;

  constructor(
    readonly id: string,
    readonly name: string,
    readonly vendor: PrinterVendor,
    options: TcpPrinterTransportOptions,
  ) {
    this.host = options.host;
    this.port = options.port ?? 9100;
    this.timeoutMs = options.timeoutMs ?? 3_000;
    this.online = options.online ?? true;
  }

  isOnline(): boolean {
    return this.online;
  }

  async print(job: PrintJobRecord): Promise<PrintResult> {
    if (!this.online) {
      throw new Error("printer_offline");
    }
    const bytes = jobPrinterBytes(job, this.vendor);
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const socket = createConnection({ host: this.host, port: this.port });
      const finish = (error?: Error) => {
        if (settled) {
          return;
        }
        settled = true;
        socket.removeAllListeners();
        socket.destroy();
        if (error) {
          reject(error);
        } else {
          resolve();
        }
      };
      socket.setTimeout(this.timeoutMs);
      socket.once("timeout", () => finish(new Error("printer_timeout")));
      socket.once("error", () => finish(new Error("printer_unreachable")));
      socket.once("connect", () => {
        socket.write(bytes, (error) => {
          if (settled) {
            return;
          }
          if (error) {
            finish(new Error("printer_write_failed"));
            return;
          }
          settled = true;
          socket.setTimeout(0);
          socket.removeAllListeners();
          socket.on("error", () => {});
          socket.end();
          resolve();
        });
      });
    });
    return {
      outputPath: null,
      response: {
        transport: "tcp",
        printerId: this.id,
        vendor: this.vendor,
        host: this.host,
        port: this.port,
        bytes: bytes.length,
      },
    };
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
  vendor: PrinterVendor;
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
  transports?: ReadonlyArray<PrinterTransport> | Readonly<Record<string, PrinterTransport>>;
  now?: () => Date;
}

export class PrintSpooler {
  private readonly transports = new Map<string, PrinterTransport>();
  private readonly primaryPrinterId: string;
  private readonly now: () => Date;
  private timer: NodeJS.Timeout | null = null;
  private started = false;
  private inFlight: Promise<PrintSpoolSummary> | null = null;

  constructor(private readonly options: PrintSpoolerOptions) {
    this.now = options.now ?? (() => new Date());
    const { config, store } = options;
    const definitions =
      config.printers.length > 0
        ? config.printers
        : [
            {
              id: config.printerId,
              name: config.printerName,
              vendor: "epson" as const,
              connection:
                config.printerMode === "disabled" ? ("disabled" as const) : ("sandbox" as const),
              station: null,
              stationPrinterId: null,
              paperWidthMm: 80 as const,
              columns: 48,
              online: config.printerMode !== "disabled",
            },
          ];
    this.primaryPrinterId =
      definitions.find((definition) => definition.id === config.printerId)?.id ??
      definitions[0]?.id ??
      config.printerId;
    for (const definition of definitions) {
      store.ensurePrinter({
        id: definition.id,
        name: definition.name,
        connection: definition.connection,
        vendor: definition.vendor,
        station: definition.station ?? null,
        stationPrinterId: definition.stationPrinterId ?? null,
        model: definition.model ?? null,
        paperWidthMm: definition.paperWidthMm ?? 80,
        columns: definition.columns,
        online: definition.online ?? definition.connection !== "disabled",
        now: this.now(),
      });
    }
    const register = (transport: PrinterTransport): void => {
      this.transports.set(transport.id, transport);
    };
    if (options.transport) {
      register(options.transport);
    }
    if (options.transports) {
      const list = Array.isArray(options.transports)
        ? options.transports
        : Object.values(options.transports);
      for (const transport of list) {
        register(transport);
      }
    }
    for (const definition of definitions) {
      if (this.transports.has(definition.id)) {
        continue;
      }
      const online = definition.online ?? definition.connection !== "disabled";
      switch (definition.connection) {
        case "emulator":
          register(
            new EmulatorPrinterTransport(
              definition.id,
              definition.name,
              definition.vendor,
              config.spoolDir,
              online,
            ),
          );
          break;
        case "tcp":
          register(
            new TcpPrinterTransport(definition.id, definition.name, definition.vendor, {
              host: definition.host ?? "127.0.0.1",
              port: definition.port ?? 9100,
              online,
              timeoutMs: config.syncTimeoutMs,
            }),
          );
          break;
        case "disabled":
          register(new DisabledPrinterTransport(definition.id, definition.name, definition.vendor));
          break;
        default:
          register(
            new SandboxFilePrinterTransport(
              definition.id,
              definition.name,
              config.spoolDir,
              definition.vendor,
            ),
          );
          break;
      }
    }
  }

  private transportFor(printerId: string): PrinterTransport | null {
    return this.transports.get(printerId) ?? null;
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
    const due = store.listDuePrintJobs(now, 25);
    const anyOnline = Array.from(this.transports.values()).some((transport) =>
      transport.isOnline(),
    );
    const summary: PrintSpoolSummary = {
      processed: 0,
      printed: 0,
      failed: 0,
      dlq: 0,
      online: anyOnline,
    };
    for (const candidate of due) {
      const job = store.claimPrintJob(candidate.id, now);
      if (!job) {
        continue;
      }
      summary.processed += 1;
      const transport = this.transportFor(job.printerId);
      if (!transport) {
        this.recordFailure(job, "printer_not_found", now, summary);
        continue;
      }
      if (!transport.isOnline()) {
        this.recordFailure(job, "printer_offline", now, summary);
        continue;
      }
      try {
        const result = await transport.print(job);
        const printed = store.completePrintJob(job.id, {
          outputPath: result.outputPath,
          ...(result.response ? { response: result.response } : {}),
          now,
        });
        summary.printed += 1;
        logger.info(
          {
            jobId: job.id,
            printerId: transport.id,
            vendor: transport.vendor ?? job.printerVendor,
            station: job.station,
            documentKind: job.documentKind,
            attempts: printed?.attempts ?? job.attempts + 1,
            outputPath: result.outputPath,
          },
          "[hub-print] job printed",
        );
        this.publish("print.job.printed", {
          jobId: job.id,
          printerId: transport.id,
          vendor: transport.vendor ?? job.printerVendor,
          station: job.station,
          title: job.title,
          documentKind: job.documentKind,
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
    for (const printer of store.listPrinters()) {
      const transport = this.transportFor(printer.id);
      const online = transport ? transport.isOnline() : printer.online;
      const counts = store.printCounts(now, printer.id);
      if (!online) {
        store.setPrinterStatus(printer.id, "offline", "printer_offline");
      } else if (counts.failed > 0 || counts.dlq > 0) {
        store.setPrinterStatus(printer.id, "degraded", counts.lastError);
      } else {
        store.setPrinterStatus(printer.id, "ready", null);
      }
    }
    summary.online = Array.from(this.transports.values()).some((transport) => transport.isOnline());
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
    const printer = this.options.store.getPrinter(job.printerId);
    const kitchenTicket = job.documentKind === "kitchen_ticket";
    if (failed.status === "dlq") {
      summary.dlq += 1;
      this.options.logger.error(
        {
          jobId: job.id,
          printerId: job.printerId,
          attempts: failed.attempts,
          error,
        },
        "[hub-print] print job moved to DLQ",
      );
      this.publish("print.job.dlq", {
        jobId: job.id,
        printerId: job.printerId,
        station: job.station,
        attempts: failed.attempts,
        error,
      });
      this.publish("print.alert", {
        alertId: `alert_job_${job.id}`,
        severity: "critical",
        code: "print_job_dlq",
        printerId: job.printerId,
        printerName: printer?.name ?? null,
        station: job.station,
        jobId: job.id,
        attempts: failed.attempts,
        nextAttemptAt: null,
        error,
        documentKind: job.documentKind,
      });
      if (kitchenTicket) {
        this.publish("print.fallback", {
          jobId: job.id,
          printerId: job.printerId,
          station: job.station,
          mode: "kds",
          reason: "print_dlq",
          error,
        });
      }
      return;
    }
    summary.failed += 1;
    this.options.logger.warn(
      {
        jobId: job.id,
        printerId: job.printerId,
        attempts: failed.attempts,
        nextAttemptAt: failed.nextAttemptAt,
        error,
      },
      "[hub-print] print job failed; retry scheduled",
    );
    this.publish("print.job.failed", {
      jobId: job.id,
      printerId: job.printerId,
      station: job.station,
      attempts: failed.attempts,
      nextAttemptAt: failed.nextAttemptAt,
      error,
    });
    this.publish("print.alert", {
      alertId: `alert_job_${job.id}`,
      severity: "warning",
      code: "print_job_failed",
      printerId: job.printerId,
      printerName: printer?.name ?? null,
      station: job.station,
      jobId: job.id,
      attempts: failed.attempts,
      nextAttemptAt: failed.nextAttemptAt,
      error,
      documentKind: job.documentKind,
    });
    if (kitchenTicket) {
      this.publish("print.fallback", {
        jobId: job.id,
        printerId: job.printerId,
        station: job.station,
        mode: "kds",
        reason: "print_failed",
        error,
      });
    }
  }

  notifyQueued(job: PrintJobRecord, duplicate: boolean): void {
    this.publish("print.job.queued", {
      jobId: job.id,
      printerId: job.printerId,
      station: job.station,
      title: job.title,
      status: job.status,
      documentKind: job.documentKind,
      duplicate,
    });
  }

  /** Whether a printer's transport is currently available (used by routing). */
  isPrinterOnline(printerId: string): boolean {
    const transport = this.transportFor(printerId);
    if (transport) {
      return transport.isOnline();
    }
    const printer = this.options.store.getPrinter(printerId);
    return printer?.online ?? false;
  }

  notifyRetry(job: PrintJobRecord): void {
    this.publish("print.job.retried", {
      jobId: job.id,
      printerId: job.printerId,
      station: job.station,
      status: job.status,
      documentKind: job.documentKind,
    });
  }

  notifyFallback(data: Record<string, unknown>): void {
    this.publish("print.fallback", data);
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

  private primaryPrinterRecord(
    printers: ReadonlyArray<PrintPrinterRecord>,
  ): PrintPrinterRecord | null {
    return (
      printers.find((printer) => printer.id === this.primaryPrinterId) ??
      printers.find((printer) => printer.id === this.options.config.printerId) ??
      printers[0] ??
      null
    );
  }

  status(now: Date = this.now()): PrinterHealthSnapshot {
    const printers = this.options.store.listPrinters();
    const primary = this.primaryPrinterRecord(printers);
    const counts = this.options.store.printCounts(now);
    const transportStates = printers.map((printer) => {
      const transport = this.transportFor(printer.id);
      return transport ? transport.isOnline() : printer.online;
    });
    const anyOnline = transportStates.some(Boolean);
    const anyOffline = transportStates.some((online) => !online);
    const primaryTransport = primary ? this.transportFor(primary.id) : null;
    const primaryTransportOnline = primaryTransport
      ? primaryTransport.isOnline()
      : (primary?.online ?? false);
    const status: PrinterHealthSnapshot["status"] = !anyOnline
      ? "offline"
      : anyOffline || counts.dlq > 0 || counts.failed > 0
        ? "degraded"
        : "ok";
    return {
      status,
      mode: primary?.mode ?? "sandbox",
      vendor: primary?.vendor ?? "epson",
      printerId: primary?.id ?? this.options.config.printerId,
      name: primary?.name ?? this.options.config.printerName,
      online: anyOnline,
      queueDepth: counts.queued + counts.printing + counts.failed,
      due: counts.due,
      total: counts.total,
      queued: counts.queued,
      printing: counts.printing,
      printed: counts.printed,
      failed: counts.failed,
      dlq: counts.dlq,
      lastError: counts.lastError ?? (primaryTransportOnline ? null : "printer_offline"),
      lastPrintedAt: counts.lastPrintedAt,
      oldestQueuedAt: counts.oldestQueuedAt,
    };
  }

  statusFor(printerId: string, now: Date = this.now()): PrinterHealthSnapshot | null {
    const printer = this.options.store.getPrinter(printerId);
    if (!printer) {
      return null;
    }
    const transport = this.transportFor(printerId);
    const online = transport ? transport.isOnline() : printer.online;
    const counts = this.options.store.printCounts(now, printerId);
    const status: PrinterHealthSnapshot["status"] = !online
      ? "offline"
      : counts.dlq > 0 || counts.failed > 0
        ? "degraded"
        : "ok";
    return {
      status,
      mode: printer.mode,
      vendor: transport?.vendor ?? printer.vendor,
      printerId: printer.id,
      name: printer.name,
      online,
      queueDepth: counts.queued + counts.printing + counts.failed,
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

  allStatuses(
    now: Date = this.now(),
  ): Array<PrintPrinterRecord & { health: PrinterHealthSnapshot }> {
    return this.options.store.listPrinters().map((printer) => ({
      ...printer,
      health: this.statusFor(printer.id, now) as PrinterHealthSnapshot,
    }));
  }
}
