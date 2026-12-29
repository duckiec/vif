import { canonicalKdsStation, type KdsStation } from "./kds.js";

/**
 * Pure printing rules shared by the Venue Hub, KDS fallback UI, and tests
 * (`pnpm test:print`). Kept browser-safe so emulator previews and station
 * routing work in both Node and web builds.
 *
 * Scope (PLAN.md STEP-021):
 * - ESC/POS templates for kitchen tickets and non-fiscal receipts only.
 * - Epson and Star printer profiles (commands + code page + cut/beep).
 * - Station -> printer routing with KDS fallback metadata.
 * - FR/EN templates with prominent guest/item allergen handling.
 * - A test emulator that decodes ESC/POS bytes back into readable output.
 * - Never provide a legal Quebec bill / fiscal invoice template.
 */

export const PRINT_DOCUMENT_KINDS = ["kitchen_ticket", "non_fiscal_receipt"] as const;
export type PrintDocumentKind = (typeof PRINT_DOCUMENT_KINDS)[number];

export const PRINT_LOCALES = ["fr-CA", "en-CA"] as const;
export type PrintLocale = (typeof PRINT_LOCALES)[number];

export const PRINTER_VENDORS = ["epson", "star"] as const;
export type PrinterVendor = (typeof PRINTER_VENDORS)[number];

export const PRINTER_CONNECTIONS = ["sandbox", "emulator", "tcp", "disabled"] as const;
export type PrinterConnection = (typeof PRINTER_CONNECTIONS)[number];

export const PRINTER_PAPER_WIDTHS = [58, 80] as const;
export type PrinterPaperWidth = (typeof PRINTER_PAPER_WIDTHS)[number];

export const DEFAULT_PRINTER_PORT = 9100;
export const DEFAULT_PAPER_WIDTH_MM: PrinterPaperWidth = 80;

export function defaultPrinterColumns(
  paperWidthMm: PrinterPaperWidth = DEFAULT_PAPER_WIDTH_MM,
  _vendor: PrinterVendor = "epson",
): number {
  return paperWidthMm === 58 ? 32 : 48;
}

export class LegalBillNotSupportedError extends Error {
  readonly requestedKind: string;

  constructor(kind: unknown) {
    const requested =
      typeof kind === "string" && kind.trim().length > 0 ? kind.trim() : String(kind);
    super(
      `Unsupported print document kind "${requested}". Vif never prints a legal Quebec bill during the pilot; the certified SRS issues the official fiscal document.`,
    );
    this.name = "LegalBillNotSupportedError";
    this.requestedKind = requested;
  }
}

export function isSupportedPrintDocumentKind(value: unknown): value is PrintDocumentKind {
  return (
    typeof value === "string" && (PRINT_DOCUMENT_KINDS as ReadonlyArray<string>).includes(value)
  );
}

export function assertPrintableDocumentKind(value: unknown): PrintDocumentKind {
  if (isSupportedPrintDocumentKind(value)) {
    return value;
  }
  throw new LegalBillNotSupportedError(value);
}

// ---------------------------------------------------------------------------
// Printer definitions and station routing
// ---------------------------------------------------------------------------

export interface PrinterDefinition {
  id: string;
  name: string;
  vendor: PrinterVendor;
  connection: PrinterConnection;
  model?: string | null;
  host?: string | null;
  port?: number | null;
  station?: string | null;
  stationPrinterId?: string | null;
  paperWidthMm?: PrinterPaperWidth;
  columns?: number;
  online?: boolean;
}

export const DEFAULT_STATION_PRINTER_MAP: Readonly<Record<KdsStation, string>> = {
  "garde-manger": "printer-cold",
  chaud: "printer-hot",
  grill: "printer-grill",
  patisserie: "printer-pastry",
  bar: "printer-bar",
  pass: "printer-pass",
};

export type StationRouteSource =
  "route" | "station_printer_id" | "printer_station" | "fallback" | "none";

export type StationFallbackReason = "no_printer_for_station" | "printer_offline" | null;

export interface StationRouteResult {
  station: string | null;
  stationKey: KdsStation | null;
  printerId: string | null;
  printer: PrinterDefinition | null;
  source: StationRouteSource;
  fallbackToKds: boolean;
  reason: StationFallbackReason;
}

function normalizedStation(station: string | null | undefined): {
  raw: string;
  canonical: KdsStation | null;
} {
  const trimmed = typeof station === "string" ? station.trim() : "";
  if (!trimmed) {
    return { raw: "", canonical: null };
  }
  return {
    raw: trimmed.toLowerCase(),
    canonical: canonicalKdsStation(trimmed),
  };
}

function routeLookup(
  map: Readonly<Record<string, string>> | null | undefined,
  keys: ReadonlyArray<string>,
): string | null {
  if (!map) {
    return null;
  }
  for (const key of keys) {
    if (!key) {
      continue;
    }
    const value = map[key];
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
    const lower = map[key.toLowerCase()];
    if (typeof lower === "string" && lower.trim().length > 0) {
      return lower.trim();
    }
  }
  return null;
}

export function resolveStationPrinterId(
  station: string | null | undefined,
  options: {
    stationPrinterIds?: Readonly<Record<string, string>> | null;
    routes?: Readonly<Record<string, string>> | null;
    fallbackPrinterId?: string | null;
  } = {},
): string | null {
  const { raw, canonical } = normalizedStation(station);
  const mappedFromStation = routeLookup(options.stationPrinterIds, [raw, canonical ?? ""]);
  const defaultMapped = canonical ? DEFAULT_STATION_PRINTER_MAP[canonical] : null;
  const mapped = mappedFromStation ?? defaultMapped ?? null;
  const routeKeys = [raw, canonical ?? "", mapped ?? ""].filter(Boolean);
  const routed = routeLookup(options.routes, routeKeys);
  if (routed) {
    return routed;
  }
  if (mapped) {
    return mapped;
  }
  const fallback = options.fallbackPrinterId?.trim();
  return fallback && fallback.length > 0 ? fallback : null;
}

export function routeStationToPrinter(input: {
  station?: string | null | undefined;
  stationPrinterId?: string | null | undefined;
  stationPrinterIds?: Readonly<Record<string, string>> | null | undefined;
  printers: ReadonlyArray<PrinterDefinition>;
  routes?: Readonly<Record<string, string>> | null | undefined;
  fallbackPrinterId?: string | null | undefined;
}): StationRouteResult {
  const { raw, canonical } = normalizedStation(input.station);
  const station = input.station?.trim() || null;
  const findById = (id: string | null | undefined): PrinterDefinition | null => {
    if (!id) {
      return null;
    }
    return input.printers.find((printer) => printer.id === id) ?? null;
  };
  const mappedFromStation = routeLookup(input.stationPrinterIds ?? null, [raw, canonical ?? ""]);
  const mappedPrinterId =
    input.stationPrinterId?.trim() ||
    mappedFromStation ||
    (canonical ? DEFAULT_STATION_PRINTER_MAP[canonical] : null) ||
    null;
  const routeKeys = [
    raw,
    canonical ?? "",
    input.stationPrinterId ?? "",
    mappedPrinterId ?? "",
  ].filter(Boolean);

  const finish = (
    printer: PrinterDefinition | null,
    source: StationRouteSource,
  ): StationRouteResult => {
    if (!printer) {
      return {
        station,
        stationKey: canonical,
        printerId: null,
        printer: null,
        source: "none",
        fallbackToKds: true,
        reason: "no_printer_for_station",
      };
    }
    const printerUnavailable = printer.connection === "disabled" || printer.online === false;
    return {
      station,
      stationKey: canonical,
      printerId: printer.id,
      printer,
      source,
      fallbackToKds: printerUnavailable,
      reason: printerUnavailable ? "printer_offline" : null,
    };
  };

  const routed = findById(routeLookup(input.routes, routeKeys));
  if (routed) {
    return finish(routed, "route");
  }
  if (input.stationPrinterId?.trim()) {
    const direct = findById(input.stationPrinterId.trim());
    if (direct) {
      return finish(direct, "station_printer_id");
    }
  }
  const mapped = findById(mappedPrinterId);
  if (mapped) {
    return finish(mapped, "station_printer_id");
  }
  const byStation = input.printers.find((printer) => {
    const printerStation = normalizedStation(printer.station);
    if (!printerStation.raw) {
      return false;
    }
    return (
      (raw.length > 0 && printerStation.raw === raw) ||
      (canonical !== null && printerStation.canonical === canonical)
    );
  });
  if (byStation) {
    return finish(byStation, "printer_station");
  }
  const fallback = findById(input.fallbackPrinterId);
  if (fallback) {
    return finish(fallback, "fallback");
  }
  return finish(null, "none");
}

// ---------------------------------------------------------------------------
// Localized template messages and document rendering
// ---------------------------------------------------------------------------

export type PrintAllergenSeverity = "mild" | "moderate" | "severe";

export interface PrintTemplateMessages {
  kitchenTicketTitle: string;
  receiptTitle: string;
  nonFiscalNotice: string;
  reprint: string;
  table: string;
  covers: string;
  course: string;
  station: string;
  server: string;
  guest: string;
  firedAt: string;
  seat: string;
  notes: string;
  allergens: string;
  guestAllergens: string;
  order: string;
  subtotal: string;
  tip: string;
  total: string;
  unknownAllergen: string;
  severity: Record<PrintAllergenSeverity, string>;
  stationNames: Record<string, string>;
  courseNames: Record<string, string>;
  allergenNames: Record<string, string>;
}

export interface PrintTicketModifierInput {
  nameFr: string;
  nameEn: string;
}

export interface PrintKitchenTicketItemInput {
  id?: string;
  qty: number;
  nameFr: string;
  nameEn: string;
  seat?: number | null;
  course?: string | null;
  notes?: string | null;
  allergens?: ReadonlyArray<string>;
  modifiers?: ReadonlyArray<PrintTicketModifierInput>;
}

export interface PrintKitchenTicketInput {
  documentKind?: PrintDocumentKind;
  ticketId: string;
  orderId: string;
  venueName?: string | null;
  locale: PrintLocale;
  station: string;
  stationName?: string | null;
  course: string;
  tableLabel: string;
  covers?: number | null;
  guestName?: string | null;
  serverName?: string | null;
  firedAt: string;
  timeZone?: string | null;
  guestAllergens?: ReadonlyArray<{ allergen: string; severity: PrintAllergenSeverity }>;
  items: ReadonlyArray<PrintKitchenTicketItemInput>;
  reprint?: boolean;
}

export interface PrintReceiptItemInput {
  qty: number;
  nameFr: string;
  nameEn: string;
  lineTotalCents: number;
  modifiers?: ReadonlyArray<PrintTicketModifierInput>;
}

export interface PrintNonFiscalReceiptInput {
  documentKind?: PrintDocumentKind;
  orderId: string;
  receiptId?: string | null;
  venueName?: string | null;
  locale: PrintLocale;
  tableLabel?: string | null;
  serverName?: string | null;
  issuedAt: string;
  timeZone?: string | null;
  items: ReadonlyArray<PrintReceiptItemInput>;
  subtotalCents: number;
  tipCents?: number;
  totalCents: number;
  reprint?: boolean;
}

export type PrintLineStyle =
  "title" | "heading" | "bold" | "normal" | "allergy" | "muted" | "divider";

export interface PrintDocumentLine {
  text: string;
  style: PrintLineStyle;
  align: "left" | "center" | "right";
}

export interface RenderedPrintDocument {
  kind: PrintDocumentKind;
  locale: PrintLocale;
  columns: number;
  lines: PrintDocumentLine[];
  plainText: string;
  allergyAlert: boolean;
  reprint: boolean;
}

const DEFAULT_COLUMNS = 42;

function localeName(locale: PrintLocale, nameFr: string, nameEn: string): string {
  const primary = locale === "en-CA" ? nameEn : nameFr;
  const fallback = locale === "en-CA" ? nameFr : nameEn;
  return (primary?.trim() || fallback?.trim() || "").trim();
}

function localizedAllergen(allergen: string, messages: PrintTemplateMessages): string {
  const key = allergen
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  const alias: Record<string, string> = {
    peanuts: "peanut",
    shellfish: "crustaceans",
    eggs: "eggs",
    egg: "eggs",
    treenuts: "tree_nuts",
    tree_nuts: "tree_nuts",
  };
  const candidates = [key, alias[key] ?? ""];
  for (const candidate of candidates) {
    if (candidate && messages.allergenNames[candidate]) {
      return messages.allergenNames[candidate] as string;
    }
  }
  return allergen.trim() || messages.unknownAllergen;
}

export function wrapPrintText(text: string, width: number, continuationPrefix = ""): string[] {
  const safeWidth = Math.max(8, Math.floor(width));
  const paragraphs = String(text ?? "")
    .replaceAll("\r\n", "\n")
    .replaceAll("\r", "\n")
    .split("\n");
  const lines: string[] = [];
  for (const paragraph of paragraphs) {
    if (paragraph.trim().length === 0) {
      lines.push("");
      continue;
    }
    const words = paragraph.trim().split(/\s+/);
    let current = "";
    let first = true;
    const startPrefix = () => (first ? "" : continuationPrefix);
    const flush = () => {
      if (current.length > 0 || !first) {
        lines.push(current);
        current = "";
        first = false;
      }
    };
    for (const word of words) {
      const prefix = startPrefix();
      if (current.length === 0) {
        let remaining = word;
        while (remaining.length + prefix.length > safeWidth) {
          const size = Math.max(1, safeWidth - prefix.length);
          lines.push(prefix + remaining.slice(0, size));
          remaining = remaining.slice(size);
          first = false;
        }
        current = (first ? "" : continuationPrefix) + remaining;
      } else if (current.length + 1 + word.length <= safeWidth) {
        current += ` ${word}`;
      } else {
        flush();
        const contPrefix = startPrefix();
        let remaining = word;
        while (remaining.length + contPrefix.length > safeWidth) {
          const size = Math.max(1, safeWidth - contPrefix.length);
          lines.push(contPrefix + remaining.slice(0, size));
          remaining = remaining.slice(size);
          first = false;
        }
        current = (first ? "" : continuationPrefix) + remaining;
      }
    }
    if (current.length > 0 || first) {
      lines.push(current);
    }
  }
  return lines.length > 0 ? lines : [""];
}

function pushLines(
  target: PrintDocumentLine[],
  text: string,
  style: PrintLineStyle,
  align: "left" | "center" | "right",
  columns: number,
  continuationPrefix = "",
): void {
  for (const line of wrapPrintText(text, columns, continuationPrefix)) {
    target.push({ text: line, style, align });
  }
}

function pushTwoColumns(
  target: PrintDocumentLine[],
  left: string,
  right: string,
  columns: number,
  style: PrintLineStyle = "normal",
): void {
  const safeRight = right.trim();
  const rightWidth = safeRight.length;
  const leftWidth = Math.max(8, columns - rightWidth - 1);
  const wrapped = wrapPrintText(left, leftWidth);
  if (wrapped.length === 0) {
    target.push({ text: safeRight.padStart(columns), style, align: "left" });
    return;
  }
  wrapped.forEach((line, index) => {
    if (index === wrapped.length - 1) {
      const gap = Math.max(1, columns - line.length - safeRight.length);
      target.push({ text: `${line}${" ".repeat(gap)}${safeRight}`, style, align: "left" });
    } else {
      target.push({ text: line, style, align: "left" });
    }
  });
}

export function formatPrintTime(
  iso: string,
  locale: PrintLocale,
  timeZone?: string | null,
): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return typeof iso === "string" ? iso : "";
  }
  try {
    const zone = timeZone?.trim() || "America/Toronto";
    const parts = new Intl.DateTimeFormat(locale, {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(date);
    const pick = (type: Intl.DateTimeFormatPartTypes): string =>
      parts.find((part) => part.type === type)?.value ?? "";
    return `${pick("year")}-${pick("month")}-${pick("day")} ${pick("hour")}:${pick("minute")}`;
  } catch {
    return date.toISOString().slice(0, 16).replace("T", " ");
  }
}

export function formatPrintMoneyCents(cents: number, locale: PrintLocale): string {
  const safe = Number.isFinite(cents) ? Math.round(cents) : 0;
  const negative = safe < 0;
  const absolute = Math.abs(safe);
  const amount = `${Math.floor(absolute / 100)}.${String(absolute % 100).padStart(2, "0")}`.replace(
    ".",
    locale === "fr-CA" ? "," : ".",
  );
  const formatted = locale === "fr-CA" ? `${amount} $` : `$${amount}`;
  return negative ? `-${formatted}` : formatted;
}

function shortRef(value: string): string {
  const compact = value.trim().replaceAll(/[^a-zA-Z0-9]/g, "");
  return compact.slice(-6).toUpperCase() || "------";
}

export function renderKitchenTicketDocument(
  input: PrintKitchenTicketInput,
  messages: PrintTemplateMessages,
  options: { columns?: number } = {},
): RenderedPrintDocument {
  const requestedKind = input.documentKind ?? "kitchen_ticket";
  assertPrintableDocumentKind(requestedKind);
  if (requestedKind !== "kitchen_ticket") {
    throw new Error(`Expected a kitchen_ticket document, received ${requestedKind}.`);
  }
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new Error("Kitchen ticket requires at least one item.");
  }
  const columns = Math.max(20, Math.floor(options.columns ?? DEFAULT_COLUMNS));
  const lines: PrintDocumentLine[] = [];
  const divider = () => lines.push({ text: "-".repeat(columns), style: "divider", align: "left" });
  const stationKey = canonicalKdsStation(input.station);
  const stationLabel =
    messages.stationNames[stationKey ?? input.station.trim().toLowerCase()] ??
    input.stationName?.trim() ??
    input.station;
  const courseLabel = messages.courseNames[input.course] ?? input.course;
  const fired = formatPrintTime(input.firedAt, input.locale, input.timeZone);
  const reprint = input.reprint === true;

  if (reprint) {
    pushLines(lines, `*** ${messages.reprint} ***`, "heading", "center", columns);
  }
  pushLines(lines, messages.kitchenTicketTitle, "title", "center", columns);
  pushLines(lines, stationLabel, "heading", "center", columns);
  divider();
  pushLines(lines, `${messages.table} ${input.tableLabel}`, "heading", "center", columns);
  if (typeof input.covers === "number" && input.covers > 0) {
    pushLines(lines, `${input.covers} ${messages.covers}`, "normal", "center", columns);
  }
  pushLines(
    lines,
    `${messages.course}: ${courseLabel} | ${messages.station}: ${stationLabel}`,
    "normal",
    "left",
    columns,
  );
  const meta: string[] = [];
  if (input.serverName) {
    meta.push(`${messages.server}: ${input.serverName}`);
  }
  if (input.guestName) {
    meta.push(`${messages.guest}: ${input.guestName}`);
  }
  meta.push(`${messages.firedAt}: ${fired}`);
  pushLines(lines, meta.join(" | "), "normal", "left", columns);
  divider();

  const guestAllergens = input.guestAllergens ?? [];
  const allergyAlert = guestAllergens.length > 0;
  if (allergyAlert) {
    pushLines(
      lines,
      `!!! ${messages.guestAllergens.toUpperCase()} !!!`,
      "allergy",
      "center",
      columns,
    );
    for (const entry of guestAllergens) {
      const label = localizedAllergen(entry.allergen, messages);
      const severity = messages.severity[entry.severity] ?? entry.severity;
      pushLines(lines, `- ${label} (${severity})`, "allergy", "left", columns);
    }
    divider();
  }

  for (const item of input.items) {
    const name = localeName(input.locale, item.nameFr, item.nameEn);
    const qty = Number.isFinite(item.qty) && item.qty > 0 ? Math.floor(item.qty) : 1;
    const seat = typeof item.seat === "number" ? ` [${messages.seat} ${item.seat}]` : "";
    pushLines(lines, `${qty}x ${name}${seat}`, "bold", "left", columns, "   ");
    for (const modifier of item.modifiers ?? []) {
      const modifierName = localeName(input.locale, modifier.nameFr, modifier.nameEn);
      if (modifierName) {
        pushLines(lines, `+ ${modifierName}`, "normal", "left", columns, "  ");
      }
    }
    if (item.notes?.trim()) {
      pushLines(
        lines,
        `>> ${messages.notes}: ${item.notes.trim()}`,
        "normal",
        "left",
        columns,
        "   ",
      );
    }
    const itemAllergens: string[] = [];
    for (const allergen of item.allergens ?? []) {
      const label = localizedAllergen(allergen, messages);
      if (label.length > 0 && !itemAllergens.includes(label)) {
        itemAllergens.push(label);
      }
    }
    if (itemAllergens.length > 0) {
      pushLines(
        lines,
        `! ${messages.allergens}: ${itemAllergens.join(", ")}`,
        "allergy",
        "left",
        columns,
        "  ",
      );
    }
  }

  divider();
  pushLines(
    lines,
    `${messages.order} ${shortRef(input.orderId)} | #${shortRef(input.ticketId)}${reprint ? ` | ${messages.reprint}` : ""}`,
    "muted",
    "center",
    columns,
  );
  return {
    kind: "kitchen_ticket",
    locale: input.locale,
    columns,
    lines,
    plainText: lines.map((line) => line.text).join("\n"),
    allergyAlert,
    reprint,
  };
}

export function renderNonFiscalReceiptDocument(
  input: PrintNonFiscalReceiptInput,
  messages: PrintTemplateMessages,
  options: { columns?: number } = {},
): RenderedPrintDocument {
  const requestedKind = input.documentKind ?? "non_fiscal_receipt";
  assertPrintableDocumentKind(requestedKind);
  if (requestedKind !== "non_fiscal_receipt") {
    throw new Error(`Expected a non_fiscal_receipt document, received ${requestedKind}.`);
  }
  const columns = Math.max(20, Math.floor(options.columns ?? DEFAULT_COLUMNS));
  const lines: PrintDocumentLine[] = [];
  const divider = () => lines.push({ text: "-".repeat(columns), style: "divider", align: "left" });
  const reprint = input.reprint === true;

  if (reprint) {
    pushLines(lines, `*** ${messages.reprint} ***`, "heading", "center", columns);
  }
  pushLines(lines, messages.receiptTitle, "title", "center", columns);
  if (input.venueName?.trim()) {
    pushLines(lines, input.venueName.trim(), "heading", "center", columns);
  }
  divider();
  const meta: string[] = [];
  if (input.tableLabel?.trim()) {
    meta.push(`${messages.table} ${input.tableLabel.trim()}`);
  }
  meta.push(`${messages.order} ${shortRef(input.orderId)}`);
  if (input.serverName?.trim()) {
    meta.push(`${messages.server}: ${input.serverName.trim()}`);
  }
  pushLines(lines, meta.join(" | "), "normal", "center", columns);
  pushLines(
    lines,
    `${messages.firedAt}: ${formatPrintTime(input.issuedAt, input.locale, input.timeZone)}`,
    "normal",
    "center",
    columns,
  );
  divider();

  for (const item of input.items) {
    const name = localeName(input.locale, item.nameFr, item.nameEn);
    const qty = Number.isFinite(item.qty) && item.qty > 0 ? Math.floor(item.qty) : 1;
    pushTwoColumns(
      lines,
      `${qty}x ${name}`,
      formatPrintMoneyCents(item.lineTotalCents, input.locale),
      columns,
    );
    for (const modifier of item.modifiers ?? []) {
      const modifierName = localeName(input.locale, modifier.nameFr, modifier.nameEn);
      if (modifierName) {
        pushLines(lines, `+ ${modifierName}`, "muted", "left", columns, "  ");
      }
    }
  }
  divider();
  pushTwoColumns(
    lines,
    messages.subtotal,
    formatPrintMoneyCents(input.subtotalCents, input.locale),
    columns,
  );
  const tipCents = input.tipCents ?? 0;
  if (tipCents !== 0) {
    pushTwoColumns(lines, messages.tip, formatPrintMoneyCents(tipCents, input.locale), columns);
  }
  pushTwoColumns(
    lines,
    messages.total,
    formatPrintMoneyCents(input.totalCents, input.locale),
    columns,
    "bold",
  );
  divider();
  pushLines(lines, messages.nonFiscalNotice, "muted", "center", columns);
  if (input.receiptId?.trim()) {
    pushLines(lines, `#${shortRef(input.receiptId)}`, "muted", "center", columns);
  }
  return {
    kind: "non_fiscal_receipt",
    locale: input.locale,
    columns,
    lines,
    plainText: lines.map((line) => line.text).join("\n"),
    allergyAlert: false,
    reprint,
  };
}

// ---------------------------------------------------------------------------
// ESC/POS profiles, text encoding, rendering, and test emulator
// ---------------------------------------------------------------------------

export interface EscPosProfile {
  vendor: PrinterVendor;
  init: ReadonlyArray<number>;
  codePage: ReadonlyArray<number>;
  align: {
    left: ReadonlyArray<number>;
    center: ReadonlyArray<number>;
    right: ReadonlyArray<number>;
  };
  boldOn: ReadonlyArray<number>;
  boldOff: ReadonlyArray<number>;
  largeOn: ReadonlyArray<number>;
  largeOff: ReadonlyArray<number>;
  cut: ReadonlyArray<number>;
  beep: ReadonlyArray<number>;
  feedLines(count: number): ReadonlyArray<number>;
}

function repeatByte(byte: number, count: number): number[] {
  const safe = Math.max(0, Math.min(255, Math.floor(count)));
  return Array.from({ length: safe }, () => byte);
}

export const ESCPOS_PROFILES: Readonly<Record<PrinterVendor, EscPosProfile>> = {
  epson: {
    vendor: "epson",
    init: [0x1b, 0x40],
    codePage: [0x1b, 0x74, 19], // ESC t 19 = CP858 (French accents + euro)
    align: {
      left: [0x1b, 0x61, 0x00],
      center: [0x1b, 0x61, 0x01],
      right: [0x1b, 0x61, 0x02],
    },
    boldOn: [0x1b, 0x45, 0x01],
    boldOff: [0x1b, 0x45, 0x00],
    largeOn: [0x1d, 0x21, 0x11],
    largeOff: [0x1d, 0x21, 0x00],
    cut: [0x1d, 0x56, 0x42, 0x00], // GS V B 0 (partial cut with feed)
    beep: [0x1b, 0x42, 0x03, 0x02], // ESC B 3 2
    feedLines: (count) => [0x1b, 0x64, Math.max(0, Math.min(255, Math.floor(count)))],
  },
  star: {
    vendor: "star",
    init: [0x1b, 0x40],
    codePage: [0x1b, 0x74, 19],
    align: {
      left: [0x1b, 0x61, 0x00],
      center: [0x1b, 0x61, 0x01],
      right: [0x1b, 0x61, 0x02],
    },
    boldOn: [0x1b, 0x45, 0x01],
    boldOff: [0x1b, 0x45, 0x00],
    largeOn: [0x1b, 0x57, 0x01], // ESC W 1 double width
    largeOff: [0x1b, 0x57, 0x00],
    cut: [0x1b, 0x64, 0x03], // ESC d 3 feed + cut (Star Line Mode)
    beep: [0x07], // BEL
    feedLines: (count) => repeatByte(0x0a, count),
  },
};

// CP858/CP850 high-byte mapping (covers French accents, punctuation, euro).
const CP858_EXTRA: Readonly<Record<string, number>> = {
  Ç: 0x80,
  ü: 0x81,
  é: 0x82,
  â: 0x83,
  ä: 0x84,
  à: 0x85,
  å: 0x86,
  ç: 0x87,
  ê: 0x88,
  ë: 0x89,
  è: 0x8a,
  ï: 0x8b,
  î: 0x8c,
  ì: 0x8d,
  Ä: 0x8e,
  Å: 0x8f,
  É: 0x90,
  æ: 0x91,
  Æ: 0x92,
  ô: 0x93,
  ö: 0x94,
  ò: 0x95,
  û: 0x96,
  ù: 0x97,
  ÿ: 0x98,
  Ö: 0x99,
  Ü: 0x9a,
  ø: 0x9b,
  "£": 0x9c,
  Ø: 0x9d,
  "×": 0x9e,
  ƒ: 0x9f,
  á: 0xa0,
  í: 0xa1,
  ó: 0xa2,
  ú: 0xa3,
  ñ: 0xa4,
  Ñ: 0xa5,
  ª: 0xa6,
  º: 0xa7,
  "¿": 0xa8,
  "®": 0xa9,
  "¬": 0xaa,
  "½": 0xab,
  "¼": 0xac,
  "¡": 0xad,
  "«": 0xae,
  "»": 0xaf,
  Á: 0xb5,
  Â: 0xb6,
  À: 0xb7,
  "©": 0xb8,
  "¢": 0xbd,
  "¥": 0xbe,
  ã: 0xc6,
  Ã: 0xc7,
  ð: 0xd0,
  Ð: 0xd1,
  Ê: 0xd2,
  Ë: 0xd3,
  È: 0xd4,
  "€": 0xd5,
  Í: 0xd6,
  Î: 0xd7,
  Ï: 0xd8,
  Ó: 0xe0,
  ß: 0xe1,
  Ô: 0xe2,
  Ò: 0xe3,
  õ: 0xe4,
  Õ: 0xe5,
  µ: 0xe6,
  þ: 0xe7,
  Þ: 0xe8,
  Ú: 0xe9,
  Û: 0xea,
  Ù: 0xeb,
  ý: 0xec,
  Ý: 0xed,
  "¯": 0xee,
  "´": 0xef,
  "±": 0xf1,
  "¾": 0xf3,
  "¶": 0xf4,
  "§": 0xf5,
  "÷": 0xf6,
  "¸": 0xf7,
  "°": 0xf8,
  "¨": 0xf9,
  "·": 0xfa,
  "¹": 0xfb,
  "³": 0xfc,
  "²": 0xfd,
  "■": 0xfe,
  "\u00a0": 0xff,
};

const CP858_DECODE: ReadonlyArray<string> = (() => {
  const table = Array.from({ length: 256 }, (_, index) => String.fromCharCode(index));
  for (const [char, byte] of Object.entries(CP858_EXTRA)) {
    table[byte] = char;
  }
  return table;
})();

function normalizePrintableChar(char: string): string {
  if (char === "\u2019" || char === "\u2018") return "'";
  if (char === "\u201c" || char === "\u201d") return '"';
  if (char === "\u2013" || char === "\u2014") return "-";
  if (char === "\u2026") return "...";
  if (char === "œ") return "oe";
  if (char === "Œ") return "OE";
  return char;
}

/** Encodes text for ESC/POS CP858 printing (strips unsupported accents to ASCII). */
export function encodePrinterText(text: string): number[] {
  const bytes: number[] = [];
  for (const rawChar of String(text ?? "")) {
    for (const char of normalizePrintableChar(rawChar)) {
      const direct = CP858_EXTRA[char];
      if (direct !== undefined) {
        bytes.push(direct);
        continue;
      }
      const code = char.codePointAt(0) ?? 0x3f;
      if (code === 0x0a) {
        bytes.push(0x0a);
        continue;
      }
      if (code >= 0x20 && code <= 0x7e) {
        bytes.push(code);
        continue;
      }
      const ascii = char
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^\x20-\x7e]/g, "?");
      for (const fallback of ascii.length > 0 ? ascii : "?") {
        bytes.push(fallback.codePointAt(0) ?? 0x3f);
      }
    }
  }
  return bytes;
}

export function decodePrinterText(bytes: ReadonlyArray<number>): string {
  let text = "";
  for (const byte of bytes) {
    const value = byte & 0xff;
    if (value === 0x0a) {
      text += "\n";
      continue;
    }
    if (value < 0x20) {
      continue;
    }
    text += CP858_DECODE[value] ?? "?";
  }
  return text;
}

export interface EscPosRenderOptions {
  vendor: PrinterVendor;
  columns?: number;
  cut?: boolean;
  beep?: boolean;
}

/** Renders a previously formatted document to vendor-specific ESC/POS bytes. */
export function renderEscPos(
  document: RenderedPrintDocument,
  options: EscPosRenderOptions,
): Uint8Array {
  const profile = ESCPOS_PROFILES[options.vendor];
  const bytes: number[] = [...profile.init];
  const cut = options.cut ?? true;
  const beep = options.beep ?? document.kind === "kitchen_ticket";
  if (beep) {
    bytes.push(...profile.beep);
  }
  bytes.push(...profile.codePage);

  let bold = false;
  let large = false;
  let align: "left" | "center" | "right" = "left";
  const setBold = (next: boolean) => {
    if (bold !== next) {
      bytes.push(...(next ? profile.boldOn : profile.boldOff));
      bold = next;
    }
  };
  const setLarge = (next: boolean) => {
    if (large !== next) {
      bytes.push(...(next ? profile.largeOn : profile.largeOff));
      large = next;
    }
  };
  const setAlign = (next: "left" | "center" | "right") => {
    if (align !== next) {
      bytes.push(...profile.align[next]);
      align = next;
    }
  };

  setAlign("left");
  for (const line of document.lines) {
    setAlign(line.align);
    const wantLarge = line.style === "title";
    const wantBold =
      line.style === "title" ||
      line.style === "heading" ||
      line.style === "bold" ||
      line.style === "allergy";
    setLarge(wantLarge);
    setBold(wantBold);
    bytes.push(...encodePrinterText(line.text));
    bytes.push(0x0a);
  }
  setBold(false);
  setLarge(false);
  setAlign("left");
  bytes.push(...profile.feedLines(2));
  if (cut) {
    bytes.push(...profile.cut);
  }
  return Uint8Array.from(bytes);
}

export interface EscPosLineRecord {
  text: string;
  align: "left" | "center" | "right";
  bold: boolean;
  large: boolean;
}

export interface EscPosEvent {
  type:
    | "init"
    | "code_page"
    | "align"
    | "bold"
    | "large"
    | "text"
    | "newline"
    | "feed"
    | "cut"
    | "beep"
    | "unknown";
  value?: string | number | boolean;
}

export interface EscPosEmulationResult {
  vendor: PrinterVendor | null;
  bytes: number;
  text: string;
  lines: string[];
  lineRecords: EscPosLineRecord[];
  cuts: number;
  beeps: number;
  boldLines: string[];
  events: EscPosEvent[];
}

/**
 * Parses ESC/POS bytes for tests, previews, and the hub test emulator. Supports
 * both Epson and Star profiles emitted by `renderEscPos` (plus plain text).
 */
export function emulateEscPos(
  bytes: Uint8Array | ReadonlyArray<number>,
  options: { vendor?: PrinterVendor } = {},
): EscPosEmulationResult {
  const data = bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes);
  const vendor = options.vendor ?? null;
  const events: EscPosEvent[] = [];
  const lineRecords: EscPosLineRecord[] = [];
  let currentBytes: number[] = [];
  let align: "left" | "center" | "right" = "left";
  let bold = false;
  let large = false;
  let cuts = 0;
  let beeps = 0;
  let detectedVendor: PrinterVendor | null = vendor;

  const flushLine = () => {
    const text = decodePrinterText(currentBytes);
    currentBytes = [];
    lineRecords.push({ text, align, bold, large });
    events.push({ type: "newline" });
  };
  const ensureFlushIfNeeded = () => {
    if (currentBytes.length > 0) {
      flushLine();
    }
  };

  let index = 0;
  while (index < data.length) {
    const byte = data[index] ?? 0;
    if (byte === 0x0a) {
      flushLine();
      index += 1;
      continue;
    }
    if (byte === 0x0d) {
      index += 1;
      continue;
    }
    if (byte === 0x07) {
      beeps += 1;
      events.push({ type: "beep", value: "bel" });
      index += 1;
      continue;
    }
    if (byte === 0x1b) {
      const cmd = data[index + 1];
      if (cmd === 0x40) {
        events.push({ type: "init" });
        index += 2;
        continue;
      }
      if (cmd === 0x74) {
        const n = data[index + 2] ?? 0;
        events.push({ type: "code_page", value: n });
        index += 3;
        continue;
      }
      if (cmd === 0x61) {
        const n = data[index + 2] ?? 0;
        align = n === 1 ? "center" : n === 2 ? "right" : "left";
        events.push({ type: "align", value: align });
        index += 3;
        continue;
      }
      if (cmd === 0x45) {
        bold = (data[index + 2] ?? 0) !== 0;
        events.push({ type: "bold", value: bold });
        index += 3;
        continue;
      }
      if (cmd === 0x57) {
        large = (data[index + 2] ?? 0) !== 0;
        detectedVendor = "star";
        events.push({ type: "large", value: large });
        index += 3;
        continue;
      }
      if (cmd === 0x64) {
        const n = data[index + 2] ?? 0;
        if (vendor === "star" || (!vendor && n === 3)) {
          ensureFlushIfNeeded();
          cuts += 1;
          detectedVendor = "star";
          events.push({ type: "cut", value: "star_esc_d" });
        } else {
          events.push({ type: "feed", value: n });
        }
        index += 3;
        continue;
      }
      if (cmd === 0x4a) {
        events.push({ type: "feed", value: data[index + 2] ?? 0 });
        index += 3;
        continue;
      }
      if (cmd === 0x42) {
        ensureFlushIfNeeded();
        beeps += 1;
        detectedVendor = "epson";
        events.push({ type: "beep", value: "epson_esc_b" });
        index += 4;
        continue;
      }
      events.push({ type: "unknown", value: `esc_${cmd ?? 0}` });
      index += 2;
      continue;
    }
    if (byte === 0x1d) {
      const cmd = data[index + 1];
      if (cmd === 0x21) {
        large = (data[index + 2] ?? 0) !== 0;
        detectedVendor = "epson";
        events.push({ type: "large", value: large });
        index += 3;
        continue;
      }
      if (cmd === 0x56) {
        const m = data[index + 2] ?? 0;
        const needsExtra = m === 65 || m === 66 || m === 97 || m === 103;
        ensureFlushIfNeeded();
        cuts += 1;
        detectedVendor = "epson";
        events.push({ type: "cut", value: `epson_gs_v_${m}` });
        index += needsExtra ? 4 : 3;
        continue;
      }
      events.push({ type: "unknown", value: `gs_${cmd ?? 0}` });
      index += 2;
      continue;
    }
    if (byte < 0x20) {
      events.push({ type: "unknown", value: byte });
      index += 1;
      continue;
    }
    currentBytes.push(byte);
    index += 1;
  }
  ensureFlushIfNeeded();
  const lines = lineRecords.map((record) => record.text);
  const text = lines.join("\n");
  return {
    vendor: detectedVendor,
    bytes: data.length,
    text,
    lines,
    lineRecords,
    cuts,
    beeps,
    boldLines: lineRecords.filter((record) => record.bold).map((record) => record.text),
    events,
  };
}
