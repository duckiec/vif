import { KDS_STATIONS } from "@vif/domain";
import {
  type PrintAllergenSeverity,
  type PrintDocumentKind,
  type PrinterDefinition,
  type PrintKitchenTicketInput,
  type PrintLocale,
  type PrintNonFiscalReceiptInput,
  type PrintTemplateMessages,
  type RenderedPrintDocument,
  renderEscPos,
  renderKitchenTicketDocument,
  renderNonFiscalReceiptDocument,
  routeStationToPrinter,
  type StationRouteResult,
} from "@vif/domain/printing";
import { createTranslator, type MessageKey } from "@vif/i18n";
import type { Logger } from "pino";
import type { HubConfig } from "./config.js";
import type { HubStore, PrintJobRecord, PrintPrinterRecord } from "./db.js";
import type { PrintSpooler } from "./print-spooler.js";
import type { HubRealtime } from "./realtime.js";

/**
 * Hub printing service (STEP-021): localized FR/EN template rendering,
 * Epson/Star ESC/POS encoding, station routing, queueing, alerts, and KDS
 * fallback metadata.
 */

const STATION_MESSAGE_KEYS: Record<string, MessageKey> = {
  "garde-manger": "kds.stationCold",
  chaud: "kds.stationHot",
  grill: "kds.stationGrill",
  patisserie: "kds.stationPastry",
  bar: "kds.stationBar",
  pass: "kds.stationPass",
};

const COURSE_MESSAGE_KEYS: Record<string, MessageKey> = {
  starter: "kds.courseStarter",
  main: "kds.courseMain",
  dessert: "kds.courseDessert",
  drink: "kds.courseDrink",
};

const ALLERGEN_MESSAGE_KEYS: Record<string, MessageKey> = {
  peanut: "kds.allergenPeanut",
  tree_nuts: "kds.allergenTreeNuts",
  milk: "kds.allergenMilk",
  eggs: "kds.allergenEggs",
  fish: "kds.allergenFish",
  crustaceans: "kds.allergenCrustaceans",
  molluscs: "kds.allergenMolluscs",
  soy: "kds.allergenSoy",
  wheat: "kds.allergenWheat",
  sesame: "kds.allergenSesame",
  mustard: "kds.allergenMustard",
  sulphites: "kds.allergenSulphites",
  celery: "kds.allergenCelery",
  lupin: "kds.allergenLupin",
  varies: "kds.allergenVaries",
};

export function printTemplateMessages(locale: PrintLocale): PrintTemplateMessages {
  const t = createTranslator(locale).t;
  const stationNames: Record<string, string> = {};
  for (const [key, messageKey] of Object.entries(STATION_MESSAGE_KEYS)) {
    stationNames[key] = t(messageKey);
  }
  const courseNames: Record<string, string> = {};
  for (const [key, messageKey] of Object.entries(COURSE_MESSAGE_KEYS)) {
    courseNames[key] = t(messageKey);
  }
  const allergenNames: Record<string, string> = {};
  for (const [key, messageKey] of Object.entries(ALLERGEN_MESSAGE_KEYS)) {
    allergenNames[key] = t(messageKey);
  }
  return {
    kitchenTicketTitle: t("printing.kitchenTicketTitle"),
    receiptTitle: t("printing.receiptTitle"),
    nonFiscalNotice: t("printing.nonFiscalNotice"),
    reprint: t("printing.reprint"),
    table: t("printing.table"),
    covers: t("printing.covers"),
    course: t("printing.course"),
    station: t("printing.station"),
    server: t("printing.server"),
    guest: t("printing.guest"),
    firedAt: t("printing.firedAt"),
    seat: t("printing.seat"),
    notes: t("printing.notes"),
    allergens: t("printing.allergens"),
    guestAllergens: t("printing.guestAllergens"),
    order: t("printing.order"),
    subtotal: t("printing.subtotal"),
    tip: t("printing.tip"),
    total: t("printing.total"),
    unknownAllergen: t("printing.unknownAllergen"),
    severity: {
      mild: t("kds.severityMild"),
      moderate: t("kds.severityModerate"),
      severe: t("kds.severitySevere"),
    },
    stationNames,
    courseNames,
    allergenNames,
  };
}

export interface KitchenTicketPrintRequest {
  idempotencyKey?: string | undefined;
  printerId?: string | undefined;
  locale?: PrintLocale | undefined;
  ticketId: string;
  orderId: string;
  venueName?: string | undefined;
  station: string;
  stationName?: string | undefined;
  stationPrinterId?: string | undefined;
  course: string;
  tableLabel: string;
  covers?: number | undefined;
  guestName?: string | undefined;
  serverName?: string | undefined;
  firedAt: string;
  timeZone?: string | undefined;
  guestAllergens?: ReadonlyArray<{ allergen: string; severity: PrintAllergenSeverity }> | undefined;
  items: ReadonlyArray<{
    id?: string | undefined;
    qty: number;
    nameFr: string;
    nameEn: string;
    seat?: number | null | undefined;
    course?: string | null | undefined;
    notes?: string | null | undefined;
    allergens?: ReadonlyArray<string> | undefined;
    modifiers?: ReadonlyArray<{ nameFr: string; nameEn: string }> | undefined;
  }>;
  reprint?: boolean | undefined;
}

export interface NonFiscalReceiptPrintRequest {
  idempotencyKey?: string | undefined;
  printerId?: string | undefined;
  locale?: PrintLocale | undefined;
  orderId: string;
  receiptId?: string | undefined;
  venueName?: string | undefined;
  tableLabel?: string | undefined;
  serverName?: string | undefined;
  issuedAt: string;
  timeZone?: string | undefined;
  items: ReadonlyArray<{
    qty: number;
    nameFr: string;
    nameEn: string;
    lineTotalCents: number;
    modifiers?: ReadonlyArray<{ nameFr: string; nameEn: string }> | undefined;
  }>;
  subtotalCents: number;
  tipCents?: number | undefined;
  totalCents: number;
  reprint?: boolean | undefined;
}

export interface PrintFallback {
  mode: "kds";
  reason: string;
  messageKey: string;
}

export interface PrintDocumentOutcome {
  kind: PrintDocumentKind;
  job: PrintJobRecord | null;
  duplicate: boolean;
  printerId: string | null;
  printer: PrintPrinterRecord | null;
  route: StationRouteResult | null;
  document: RenderedPrintDocument;
  escposBytes: number;
  fallback: PrintFallback | null;
}

export interface PrinterRouteSummary {
  station: string;
  printerId: string | null;
  printerName: string | null;
  vendor: string | null;
  source: StationRouteResult["source"];
  fallbackToKds: boolean;
  reason: StationRouteResult["reason"];
}

export interface HubPrintingOptions {
  config: HubConfig;
  store: HubStore;
  spooler: PrintSpooler;
  realtime: HubRealtime;
  logger: Logger;
  now?: () => Date;
}

export class HubPrintingService {
  private readonly now: () => Date;

  constructor(private readonly options: HubPrintingOptions) {
    this.now = options.now ?? (() => new Date());
  }

  private printerDefinitions(): PrinterDefinition[] {
    return this.options.store.listPrinters().map((printer) => ({
      id: printer.id,
      name: printer.name,
      vendor: printer.vendor,
      connection: printer.mode,
      model: printer.model,
      station: printer.station,
      stationPrinterId: printer.stationPrinterId,
      paperWidthMm: printer.paperWidthMm,
      columns: printer.columns,
      online: printer.online && this.options.spooler.isPrinterOnline(printer.id),
    }));
  }

  defaultPrinterId(): string {
    const { config } = this.options;
    if (config.printers.some((printer) => printer.id === config.printerId)) {
      return config.printerId;
    }
    return config.printers[0]?.id ?? config.printerId;
  }

  routeFor(input: {
    station?: string | null | undefined;
    stationPrinterId?: string | null | undefined;
    printerId?: string | null | undefined;
  }): StationRouteResult {
    const printers = this.printerDefinitions();
    if (input.printerId?.trim()) {
      const printerId = input.printerId.trim();
      const printer = printers.find((entry) => entry.id === printerId) ?? null;
      const offline = !printer || printer.connection === "disabled" || printer.online === false;
      return {
        station: input.station?.trim() || null,
        stationKey: null,
        printerId: printer?.id ?? printerId,
        printer,
        source: printer ? "route" : "none",
        fallbackToKds: offline,
        reason: !printer ? "no_printer_for_station" : offline ? "printer_offline" : null,
      };
    }
    return routeStationToPrinter({
      station: input.station,
      stationPrinterId: input.stationPrinterId,
      printers,
      routes: this.options.config.printerRoutes,
      fallbackPrinterId: this.defaultPrinterId(),
    });
  }

  routes(): PrinterRouteSummary[] {
    return KDS_STATIONS.map((station) => {
      const route = this.routeFor({ station });
      return {
        station,
        printerId: route.printerId,
        printerName: route.printer?.name ?? null,
        vendor: route.printer?.vendor ?? null,
        source: route.source,
        fallbackToKds: route.fallbackToKds,
        reason: route.reason,
      };
    });
  }

  alerts(): ReturnType<HubStore["listPrintAlerts"]> {
    return this.options.store.listPrintAlerts();
  }

  private publishFallback(data: Record<string, unknown>): void {
    this.options.spooler.notifyFallback(data);
  }

  printKitchenTicket(input: KitchenTicketPrintRequest): PrintDocumentOutcome {
    const locale = input.locale ?? this.options.config.printLocale;
    const messages = printTemplateMessages(locale);
    const domainInput: PrintKitchenTicketInput = {
      documentKind: "kitchen_ticket",
      ticketId: input.ticketId,
      orderId: input.orderId,
      locale,
      station: input.station,
      course: input.course,
      tableLabel: input.tableLabel,
      firedAt: input.firedAt,
      ...(input.venueName !== undefined ? { venueName: input.venueName } : {}),
      ...(input.stationName !== undefined ? { stationName: input.stationName } : {}),
      ...(input.covers !== undefined ? { covers: input.covers } : {}),
      ...(input.guestName !== undefined ? { guestName: input.guestName } : {}),
      ...(input.serverName !== undefined ? { serverName: input.serverName } : {}),
      ...(input.timeZone !== undefined
        ? { timeZone: input.timeZone }
        : this.options.config.printTimeZone
          ? { timeZone: this.options.config.printTimeZone }
          : {}),
      ...(input.guestAllergens !== undefined ? { guestAllergens: input.guestAllergens } : {}),
      ...(input.reprint !== undefined ? { reprint: input.reprint } : {}),
      items: input.items.map((item) => ({
        ...(item.id !== undefined ? { id: item.id } : {}),
        qty: item.qty,
        nameFr: item.nameFr,
        nameEn: item.nameEn,
        ...(item.seat !== undefined ? { seat: item.seat } : {}),
        ...(item.course !== undefined ? { course: item.course } : {}),
        ...(item.notes !== undefined ? { notes: item.notes } : {}),
        ...(item.allergens !== undefined ? { allergens: item.allergens } : {}),
        ...(item.modifiers !== undefined ? { modifiers: item.modifiers } : {}),
      })),
    };
    const route = this.routeFor({
      station: input.station,
      stationPrinterId: input.stationPrinterId,
      printerId: input.printerId,
    });
    const printerRecord = route.printerId ? this.options.store.getPrinter(route.printerId) : null;
    const columns = printerRecord?.columns ?? 42;
    const document = renderKitchenTicketDocument(domainInput, messages, { columns });
    const vendor = printerRecord?.vendor ?? "epson";
    const fallbackReason = route.fallbackToKds ? (route.reason ?? "printer_offline") : null;

    if (!printerRecord) {
      const fallback: PrintFallback = {
        mode: "kds",
        reason: fallbackReason ?? "no_printer_for_station",
        messageKey: "kds.printerFallback",
      };
      this.publishFallback({
        mode: "kds",
        reason: fallback.reason,
        ticketId: input.ticketId,
        orderId: input.orderId,
        station: input.station,
        printerId: route.printerId,
      });
      return {
        kind: "kitchen_ticket",
        job: null,
        duplicate: false,
        printerId: null,
        printer: null,
        route,
        document,
        escposBytes: 0,
        fallback,
      };
    }

    const escpos = renderEscPos(document, { vendor, cut: true, beep: true });
    const contentBase64 = Buffer.from(escpos).toString("base64");
    const stationLabel = messages.stationNames[route.stationKey ?? input.station] ?? input.station;
    const result = this.options.store.enqueuePrintJob({
      idempotencyKey:
        input.idempotencyKey ??
        `print_kitchen_${input.ticketId}_${input.reprint ? "reprint" : "first"}`,
      printerId: printerRecord.id,
      station: input.station,
      title: `${messages.kitchenTicketTitle} ${input.tableLabel} - ${stationLabel}`,
      lines: document.lines.map((line) => line.text),
      metadata: {
        documentKind: "kitchen_ticket",
        locale,
        ticketId: input.ticketId,
        orderId: input.orderId,
        station: input.station,
        course: input.course,
        tableLabel: input.tableLabel,
        allergyAlert: document.allergyAlert,
        printerVendor: vendor,
        stationPrinterId: route.stationKey ?? null,
        fallbackReason,
      },
      documentKind: "kitchen_ticket",
      printerVendor: vendor,
      contentBase64,
      maxAttempts: this.options.config.syncMaxAttempts,
      now: this.now(),
    });
    this.options.spooler.notifyQueued(result.job, result.duplicate);
    let fallback: PrintFallback | null = null;
    if (fallbackReason) {
      fallback = {
        mode: "kds",
        reason: fallbackReason,
        messageKey: "kds.printerFallback",
      };
      if (!result.duplicate) {
        this.publishFallback({
          mode: "kds",
          reason: fallbackReason,
          jobId: result.job.id,
          printerId: result.job.printerId,
          station: input.station,
          ticketId: input.ticketId,
          orderId: input.orderId,
        });
      }
    }
    return {
      kind: "kitchen_ticket",
      job: result.job,
      duplicate: result.duplicate,
      printerId: result.job.printerId,
      printer: this.options.store.getPrinter(result.job.printerId),
      route,
      document,
      escposBytes: escpos.length,
      fallback,
    };
  }

  printNonFiscalReceipt(input: NonFiscalReceiptPrintRequest): PrintDocumentOutcome {
    const locale = input.locale ?? this.options.config.printLocale;
    const messages = printTemplateMessages(locale);
    const domainInput: PrintNonFiscalReceiptInput = {
      documentKind: "non_fiscal_receipt",
      orderId: input.orderId,
      locale,
      issuedAt: input.issuedAt,
      subtotalCents: input.subtotalCents,
      totalCents: input.totalCents,
      ...(input.receiptId !== undefined ? { receiptId: input.receiptId } : {}),
      ...(input.venueName !== undefined ? { venueName: input.venueName } : {}),
      ...(input.tableLabel !== undefined ? { tableLabel: input.tableLabel } : {}),
      ...(input.serverName !== undefined ? { serverName: input.serverName } : {}),
      ...(input.tipCents !== undefined ? { tipCents: input.tipCents } : {}),
      ...(input.timeZone !== undefined
        ? { timeZone: input.timeZone }
        : this.options.config.printTimeZone
          ? { timeZone: this.options.config.printTimeZone }
          : {}),
      ...(input.reprint !== undefined ? { reprint: input.reprint } : {}),
      items: input.items.map((item) => ({
        qty: item.qty,
        nameFr: item.nameFr,
        nameEn: item.nameEn,
        lineTotalCents: item.lineTotalCents,
        ...(item.modifiers !== undefined ? { modifiers: item.modifiers } : {}),
      })),
    };
    const printerId = input.printerId ?? this.defaultPrinterId();
    const printerRecord = this.options.store.getPrinter(printerId);
    const route = this.routeFor({ printerId });
    const columns = printerRecord?.columns ?? 42;
    const document = renderNonFiscalReceiptDocument(domainInput, messages, { columns });
    const vendor = printerRecord?.vendor ?? "epson";
    const printerOnline = printerRecord
      ? printerRecord.online && this.options.spooler.isPrinterOnline(printerRecord.id)
      : false;
    const fallbackReason = !printerRecord
      ? "no_printer_for_station"
      : printerRecord.mode === "disabled" || !printerOnline
        ? "printer_offline"
        : null;

    if (!printerRecord) {
      const fallback: PrintFallback = {
        mode: "kds",
        reason: fallbackReason ?? "no_printer_for_station",
        messageKey: "kds.printerFallback",
      };
      this.publishFallback({
        mode: "kds",
        reason: fallback.reason,
        orderId: input.orderId,
        receiptId: input.receiptId ?? null,
        printerId,
      });
      return {
        kind: "non_fiscal_receipt",
        job: null,
        duplicate: false,
        printerId: null,
        printer: null,
        route,
        document,
        escposBytes: 0,
        fallback,
      };
    }

    const escpos = renderEscPos(document, { vendor, cut: true, beep: false });
    const contentBase64 = Buffer.from(escpos).toString("base64");
    const result = this.options.store.enqueuePrintJob({
      idempotencyKey:
        input.idempotencyKey ??
        `print_receipt_${input.receiptId ?? input.orderId}_${input.reprint ? "reprint" : "first"}`,
      printerId: printerRecord.id,
      station: null,
      title: messages.receiptTitle,
      lines: document.lines.map((line) => line.text),
      metadata: {
        documentKind: "non_fiscal_receipt",
        locale,
        orderId: input.orderId,
        receiptId: input.receiptId ?? null,
        printerVendor: vendor,
        fallbackReason,
      },
      documentKind: "non_fiscal_receipt",
      printerVendor: vendor,
      contentBase64,
      maxAttempts: this.options.config.syncMaxAttempts,
      now: this.now(),
    });
    this.options.spooler.notifyQueued(result.job, result.duplicate);
    let fallback: PrintFallback | null = null;
    if (fallbackReason) {
      fallback = { mode: "kds", reason: fallbackReason, messageKey: "kds.printerFallback" };
      if (!result.duplicate) {
        this.publishFallback({
          mode: "kds",
          reason: fallbackReason,
          jobId: result.job.id,
          printerId: result.job.printerId,
          orderId: input.orderId,
          receiptId: input.receiptId ?? null,
        });
      }
    }
    return {
      kind: "non_fiscal_receipt",
      job: result.job,
      duplicate: result.duplicate,
      printerId: result.job.printerId,
      printer: printerRecord,
      route,
      document,
      escposBytes: escpos.length,
      fallback,
    };
  }
}
