import { describe, expect, it } from "vitest";
import {
  assertPrintableDocumentKind,
  DEFAULT_STATION_PRINTER_MAP,
  decodePrinterText,
  ESCPOS_PROFILES,
  emulateEscPos,
  encodePrinterText,
  formatPrintMoneyCents,
  formatPrintTime,
  isSupportedPrintDocumentKind,
  LegalBillNotSupportedError,
  PRINT_DOCUMENT_KINDS,
  PRINTER_CONNECTIONS,
  PRINTER_VENDORS,
  type PrinterDefinition,
  type PrintTemplateMessages,
  renderEscPos,
  renderKitchenTicketDocument,
  renderNonFiscalReceiptDocument,
  resolveStationPrinterId,
  routeStationToPrinter,
} from "./printing.js";

function messages(locale: "fr-CA" | "en-CA"): PrintTemplateMessages {
  const fr = locale === "fr-CA";
  return {
    kitchenTicketTitle: fr ? "Billet cuisine" : "Kitchen ticket",
    receiptTitle: fr ? "Reçu de service — non fiscal" : "Service receipt — non-fiscal",
    nonFiscalNotice: fr
      ? "Document non fiscal. Le document fiscal officiel est émis par le SRS certifié."
      : "Non-fiscal document. The official fiscal document is issued by the certified SRS.",
    reprint: fr ? "RÉIMPRESSION" : "REPRINT",
    table: fr ? "Table" : "Table",
    covers: fr ? "couverts" : "covers",
    course: fr ? "Service" : "Course",
    station: fr ? "Poste" : "Station",
    server: fr ? "Serveur" : "Server",
    guest: fr ? "Client" : "Guest",
    firedAt: fr ? "Envoyé" : "Fired",
    seat: fr ? "Place" : "Seat",
    notes: fr ? "Note" : "Note",
    allergens: fr ? "Allergènes" : "Allergens",
    guestAllergens: fr ? "Allergies client" : "Guest allergies",
    order: fr ? "Commande" : "Order",
    subtotal: fr ? "Sous-total" : "Subtotal",
    tip: fr ? "Pourboire" : "Tip",
    total: fr ? "Total" : "Total",
    unknownAllergen: fr ? "allergène" : "allergen",
    severity: fr
      ? { mild: "léger", moderate: "modéré", severe: "sévère" }
      : { mild: "mild", moderate: "moderate", severe: "severe" },
    stationNames: {
      chaud: fr ? "Chaud" : "Hot",
      grill: fr ? "Grill" : "Grill",
      "garde-manger": fr ? "Garde-manger" : "Cold kitchen",
      patisserie: fr ? "Pâtisserie" : "Pastry",
      bar: "Bar",
      pass: "Pass",
    },
    courseNames: {
      starter: fr ? "Entrée" : "Starter",
      main: fr ? "Plat principal" : "Main",
      dessert: "Dessert",
      drink: fr ? "Boisson" : "Drink",
    },
    allergenNames: {
      peanut: fr ? "Arachides" : "Peanuts",
      tree_nuts: fr ? "Noix" : "Tree nuts",
      milk: fr ? "Lait" : "Milk",
      eggs: fr ? "Œufs" : "Eggs",
      fish: fr ? "Poisson" : "Fish",
      crustaceans: fr ? "Crustacés" : "Crustaceans",
      molluscs: fr ? "Mollusques" : "Molluscs",
      soy: fr ? "Soja" : "Soy",
      wheat: fr ? "Blé" : "Wheat",
      sesame: fr ? "Sésame" : "Sesame",
      mustard: fr ? "Moutarde" : "Mustard",
      sulphites: fr ? "Sulfites" : "Sulphites",
      celery: fr ? "Céleri" : "Celery",
      lupin: "Lupin",
      varies: fr ? "Varie selon le marché" : "Varies by market",
    },
  };
}

const kitchenInput = {
  ticketId: "kds_hub_000123",
  orderId: "ord_hub_456789",
  venueName: "Maison Orme",
  locale: "fr-CA" as const,
  station: "chaud",
  course: "main",
  tableLabel: "C03",
  covers: 4,
  guestName: "Élise Tremblay",
  serverName: "Julien",
  firedAt: "2026-12-29T00:05:00.000Z",
  timeZone: "America/Toronto",
  guestAllergens: [
    { allergen: "peanut", severity: "severe" as const },
    { allergen: "milk", severity: "mild" as const },
  ],
  items: [
    {
      qty: 2,
      nameFr: "Saumon grillé",
      nameEn: "Grilled salmon",
      seat: 2,
      notes: "Sans beurre",
      allergens: ["fish", "sulphites"],
      modifiers: [{ nameFr: "Sauce citron", nameEn: "Lemon sauce" }],
    },
    {
      qty: 1,
      nameFr: "Poulet rôti",
      nameEn: "Roast chicken",
      seat: 1,
      allergens: ["milk"],
    },
  ],
};

const receiptInput = {
  orderId: "ord_hub_456789",
  receiptId: "rcpt_hub_000001",
  venueName: "Maison Orme",
  locale: "fr-CA" as const,
  tableLabel: "C03",
  serverName: "Julien",
  issuedAt: "2026-12-29T00:15:00.000Z",
  timeZone: "America/Toronto",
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
};

const printers: PrinterDefinition[] = [
  {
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
  },
  {
    id: "printer-cold",
    name: "Garde-manger",
    vendor: "star",
    connection: "tcp",
    host: "192.168.1.22",
    port: 9100,
    station: "garde-manger",
    stationPrinterId: "printer-cold",
    paperWidthMm: 80,
    columns: 48,
    online: true,
  },
  {
    id: "printer-bar-star",
    name: "Bar",
    vendor: "star",
    connection: "emulator",
    station: "bar",
    paperWidthMm: 58,
    columns: 32,
    online: true,
  },
  {
    id: "default",
    name: "Pass",
    vendor: "epson",
    connection: "sandbox",
    online: true,
  },
];

describe("printing domain rules", () => {
  it("supports only kitchen tickets and non-fiscal receipts and never a legal bill", () => {
    expect(PRINT_DOCUMENT_KINDS).toEqual(["kitchen_ticket", "non_fiscal_receipt"]);
    expect(PRINTER_VENDORS).toEqual(["epson", "star"]);
    expect(PRINTER_CONNECTIONS).toContain("emulator");
    expect(isSupportedPrintDocumentKind("kitchen_ticket")).toBe(true);
    expect(isSupportedPrintDocumentKind("non_fiscal_receipt")).toBe(true);
    for (const forbidden of [
      "legal_bill",
      "fiscal_bill",
      "fiscal_invoice",
      "invoice",
      "bill",
      "facture",
      "receipt_fiscal",
      "",
      null,
      undefined,
    ]) {
      expect(isSupportedPrintDocumentKind(forbidden)).toBe(false);
      expect(() => assertPrintableDocumentKind(forbidden)).toThrow(LegalBillNotSupportedError);
    }
    expect(() =>
      renderKitchenTicketDocument(
        { ...kitchenInput, documentKind: "legal_bill" as never },
        messages("fr-CA"),
      ),
    ).toThrow(LegalBillNotSupportedError);
    expect(() =>
      renderNonFiscalReceiptDocument(
        { ...receiptInput, documentKind: "invoice" as never },
        messages("fr-CA"),
      ),
    ).toThrow(LegalBillNotSupportedError);
    expect(() =>
      renderNonFiscalReceiptDocument(
        { ...receiptInput, documentKind: "kitchen_ticket" },
        messages("fr-CA"),
      ),
    ).toThrow(/Expected a non_fiscal_receipt/);
  });

  it("routes stations to their printers with explicit overrides and KDS fallback metadata", () => {
    expect(DEFAULT_STATION_PRINTER_MAP.chaud).toBe("printer-hot");
    expect(resolveStationPrinterId("chaud")).toBe("printer-hot");
    expect(resolveStationPrinterId("garde-manger")).toBe("printer-cold");
    expect(resolveStationPrinterId("hot", { routes: { chaud: "printer-bar-star" } })).toBe(
      "printer-bar-star",
    );
    expect(
      resolveStationPrinterId("chaud", {
        stationPrinterIds: { chaud: "custom-hot" },
        routes: { "custom-hot": "printer-bar-star" },
      }),
    ).toBe("printer-bar-star");
    expect(resolveStationPrinterId("dessert", { fallbackPrinterId: "default" })).toBe(
      "printer-pastry",
    );
    expect(resolveStationPrinterId("unknown", { fallbackPrinterId: "default" })).toBe("default");
    expect(resolveStationPrinterId("")).toBeNull();

    const hot = routeStationToPrinter({ station: "chaud", printers });
    expect(hot).toMatchObject({
      stationKey: "chaud",
      printerId: "printer-hot",
      source: "station_printer_id",
      fallbackToKds: false,
      reason: null,
    });
    const cold = routeStationToPrinter({
      station: "cold",
      stationPrinterId: "printer-cold",
      printers,
    });
    expect(cold).toMatchObject({
      stationKey: "garde-manger",
      printerId: "printer-cold",
      source: "station_printer_id",
    });
    const bar = routeStationToPrinter({ station: "boisson", printers });
    expect(bar).toMatchObject({
      printerId: "printer-bar-star",
      source: "printer_station",
      fallbackToKds: false,
    });
    const explicit = routeStationToPrinter({
      station: "chaud",
      printers,
      routes: { chaud: "printer-bar-star" },
    });
    expect(explicit).toMatchObject({ printerId: "printer-bar-star", source: "route" });
    const fallback = routeStationToPrinter({ station: "unknown", printers });
    expect(fallback).toMatchObject({
      printerId: null,
      source: "none",
      fallbackToKds: true,
      reason: "no_printer_for_station",
    });
    expect(
      routeStationToPrinter({ station: "unknown", printers, fallbackPrinterId: "default" }),
    ).toMatchObject({ printerId: "default", source: "fallback", fallbackToKds: false });

    const offline = routeStationToPrinter({
      station: "chaud",
      printers: printers.map((printer) =>
        printer.id === "printer-hot" ? { ...printer, online: false } : printer,
      ),
    });
    expect(offline).toMatchObject({
      printerId: "printer-hot",
      fallbackToKds: true,
      reason: "printer_offline",
    });
    const hotPrinter = printers.find((printer) => printer.id === "printer-hot");
    if (!hotPrinter) {
      throw new Error("Expected printer-hot fixture");
    }
    const disabled = routeStationToPrinter({
      station: "chaud",
      printers: [{ ...hotPrinter, id: "p-disabled", connection: "disabled" }],
    });
    expect(disabled.fallbackToKds).toBe(true);
  });

  it("renders FR and EN kitchen tickets that are allergen-aware and width-bounded", () => {
    const fr = renderKitchenTicketDocument(kitchenInput, messages("fr-CA"), { columns: 42 });
    expect(fr.kind).toBe("kitchen_ticket");
    expect(fr.locale).toBe("fr-CA");
    expect(fr.allergyAlert).toBe(true);
    expect(fr.plainText).toContain("Billet cuisine");
    expect(fr.plainText).toContain("Chaud");
    expect(fr.plainText).toContain("Table C03");
    expect(fr.plainText).toContain("4 couverts");
    expect(fr.plainText).toContain("Service: Plat principal | Poste: Chaud");
    expect(fr.plainText).toContain("Serveur: Julien | Client: Élise Tremblay");
    expect(fr.plainText).toContain("2026-12-28 19:05");
    expect(fr.plainText).toContain("!!! ALLERGIES CLIENT !!!");
    expect(fr.plainText).toContain("Arachides (sévère)");
    expect(fr.plainText).toContain("Lait (léger)");
    expect(fr.plainText).toContain("2x Saumon grillé [Place 2]");
    expect(fr.plainText).toContain("+ Sauce citron");
    expect(fr.plainText).toContain(">> Note: Sans beurre");
    expect(fr.plainText).toContain("! Allergènes: Poisson, Sulfites");
    expect(fr.plainText).toContain("1x Poulet rôti [Place 1]");
    expect(fr.plainText).toContain("! Allergènes: Lait");
    expect(fr.lines.some((line) => line.style === "allergy")).toBe(true);
    expect(fr.lines.some((line) => line.align === "center")).toBe(true);
    expect(Math.max(...fr.lines.map((line) => line.text.length))).toBeLessThanOrEqual(42);
    expect(fr.plainText).not.toMatch(/facture|invoice|\bTPS\b|\bTVQ\b/i);

    const en = renderKitchenTicketDocument(
      { ...kitchenInput, locale: "en-CA" },
      messages("en-CA"),
      {
        columns: 42,
      },
    );
    expect(en.plainText).toContain("Kitchen ticket");
    expect(en.plainText).toContain("Hot");
    expect(en.plainText).toContain("Table C03");
    expect(en.plainText).toContain("Course: Main | Station: Hot");
    expect(en.plainText).toContain("GUEST ALLERGIES");
    expect(en.plainText).toContain("Peanuts (severe)");
    expect(en.plainText).toContain("Milk (mild)");
    expect(en.plainText).toContain("2x Grilled salmon [Seat 2]");
    expect(en.plainText).toContain("+ Lemon sauce");
    expect(en.plainText).toContain(">> Note: Sans beurre");
    expect(en.plainText).toContain("! Allergens: Fish, Sulphites");
    expect(en.plainText).toContain("1x Roast chicken [Seat 1]");

    const reprint = renderKitchenTicketDocument(
      { ...kitchenInput, reprint: true, guestAllergens: [] },
      messages("fr-CA"),
    );
    expect(reprint.reprint).toBe(true);
    expect(reprint.allergyAlert).toBe(false);
    expect(reprint.plainText).toContain("*** RÉIMPRESSION ***");
    expect(reprint.plainText).not.toContain("ALLERGIES CLIENT");
    expect(() =>
      renderKitchenTicketDocument({ ...kitchenInput, items: [] }, messages("fr-CA")),
    ).toThrow(/at least one item/);
  });

  it("renders non-fiscal receipts in FR and EN without legal bill wording", () => {
    const fr = renderNonFiscalReceiptDocument(receiptInput, messages("fr-CA"), { columns: 42 });
    expect(fr.kind).toBe("non_fiscal_receipt");
    expect(fr.plainText).toContain("Reçu de service — non fiscal");
    expect(fr.plainText).toContain("Maison Orme");
    expect(fr.plainText).toContain("Table C03");
    expect(fr.plainText).toContain("Commande 456789");
    expect(fr.plainText).toContain("Serveur:");
    expect(fr.plainText).toContain("Julien");
    expect(fr.plainText).toContain("2x Saumon grillé");
    expect(fr.plainText).toContain("56,00 $");
    expect(fr.plainText).toContain("Sous-total");
    expect(fr.plainText).toContain("Pourboire");
    expect(fr.plainText).toContain("99,00 $");
    expect(fr.plainText).toContain("SRS certifié");
    expect(fr.plainText).not.toMatch(/facture|invoice|\bTPS\b|\bTVQ\b|\bGST\b|\bQST\b/i);
    expect(Math.max(...fr.lines.map((line) => line.text.length))).toBeLessThanOrEqual(42);

    const en = renderNonFiscalReceiptDocument(
      { ...receiptInput, locale: "en-CA", reprint: true },
      messages("en-CA"),
    );
    expect(en.plainText).toContain("Service receipt — non-fiscal");
    expect(en.plainText).toContain("*** REPRINT ***");
    expect(en.plainText).toContain("2x Grilled salmon");
    expect(en.plainText).toContain("$56.00");
    expect(en.plainText).toContain("$99.00");
    expect(en.plainText).toContain("Subtotal");
    expect(en.plainText).toContain("Tip");
    expect(en.plainText).toContain("certified SRS");
    expect(en.plainText).not.toMatch(/facture|invoice|\bTPS\b|\bTVQ\b|\bGST\b|\bQST\b/i);
    expect(formatPrintMoneyCents(2800, "fr-CA")).toBe("28,00 $");
    expect(formatPrintMoneyCents(2800, "en-CA")).toBe("$28.00");
    expect(formatPrintMoneyCents(-500, "en-CA")).toBe("-$5.00");
    expect(formatPrintTime("2026-12-29T00:05:00.000Z", "fr-CA", "America/Toronto")).toBe(
      "2026-12-28 19:05",
    );
  });

  it("encodes CP858 accents for Epson and Star and emits distinct vendor command profiles", () => {
    const fr = renderKitchenTicketDocument(kitchenInput, messages("fr-CA"), { columns: 42 });
    const epsonBytes = renderEscPos(fr, { vendor: "epson" });
    const starBytes = renderEscPos(fr, { vendor: "star" });
    expect(epsonBytes).not.toEqual(starBytes);

    expect(Array.from(epsonBytes.slice(0, 2))).toEqual([0x1b, 0x40]);
    expect(Array.from(epsonBytes).slice(0, 12)).toEqual(
      expect.arrayContaining([0x1b, 0x42, 0x03, 0x02]),
    );
    expect(Array.from(epsonBytes)).toEqual(
      expect.arrayContaining([0x1b, 0x74, 19, 0x1b, 0x61, 0x01, 0x1d, 0x21, 0x11]),
    );
    expect(Array.from(epsonBytes).slice(-4)).toEqual([0x1d, 0x56, 0x42, 0x00]);
    expect(Array.from(epsonBytes)).not.toContain(0x07);

    const starArray = Array.from(starBytes);
    expect(starArray).toEqual(expect.arrayContaining([0x1b, 0x57, 0x01, 0x1b, 0x61, 0x01, 0x07]));
    expect(starArray.slice(-3)).toEqual([0x1b, 0x64, 0x03]);
    expect(starArray).not.toContain(0x1d);
    expect(ESCPOS_PROFILES.epson.cut).not.toEqual(ESCPOS_PROFILES.star.cut);

    for (const [vendor, bytes] of [
      ["epson", epsonBytes],
      ["star", starBytes],
    ] as const) {
      const emulation = emulateEscPos(bytes, { vendor });
      expect(emulation.vendor).toBe(vendor);
      expect(emulation.cuts).toBe(1);
      expect(emulation.beeps).toBe(1);
      expect(emulation.text).toContain("Billet cuisine");
      expect(emulation.text).toContain("2x Saumon grillé [Place 2]");
      expect(emulation.text).toContain("Arachides (sévère)");
      expect(emulation.text).toContain("Allergènes: Poisson, Sulfites");
      expect(emulation.text).toContain("Élise Tremblay");
      expect(emulation.boldLines.some((line) => line.includes("ALLERGIES CLIENT"))).toBe(true);
      expect(emulation.boldLines.some((line) => line.includes("Arachides (sévère)"))).toBe(true);
      expect(emulation.lineRecords.some((record) => record.align === "center")).toBe(true);
    }
  });

  it("decodes accented text, receipts, and plain emulator input across vendor profiles", () => {
    const encoded = encodePrinterText("Allergènes: Crustacés, Sésame — Élise 28,00 € (œuf)");
    expect(encoded).toContain(0x82);
    expect(encoded).toContain(0x8a);
    expect(encoded).toContain(0x90);
    expect(encoded).toContain(0xd5);
    const decoded = decodePrinterText(encoded);
    expect(decoded).toBe("Allergènes: Crustacés, Sésame - Élise 28,00 € (oeuf)");

    const frReceipt = renderNonFiscalReceiptDocument(receiptInput, messages("fr-CA"), {
      columns: 42,
    });
    const epsonReceipt = renderEscPos(frReceipt, { vendor: "epson" });
    const starReceipt = renderEscPos(frReceipt, { vendor: "star" });
    for (const [vendor, bytes] of [
      ["epson", epsonReceipt],
      ["star", starReceipt],
    ] as const) {
      const emulation = emulateEscPos(bytes, { vendor });
      expect(emulation.cuts).toBe(1);
      expect(emulation.beeps).toBe(0);
      expect(emulation.text).toContain("Reçu de service - non fiscal");
      expect(emulation.text).toContain("56,00 $");
      expect(emulation.text).not.toMatch(/facture|invoice/i);
    }

    const plain = emulateEscPos(encodePrinterText("Ligne simple\nDeuxième ligne"));
    expect(plain.vendor).toBeNull();
    expect(plain.lines).toEqual(["Ligne simple", "Deuxième ligne"]);
    expect(plain.cuts).toBe(0);

    const starCut = emulateEscPos(Uint8Array.from([0x41, 0x0a, 0x1b, 0x64, 0x03]), {
      vendor: "star",
    });
    expect(starCut.cuts).toBe(1);
    expect(starCut.vendor).toBe("star");
    const epsonFeed = emulateEscPos(Uint8Array.from([0x41, 0x0a, 0x1b, 0x64, 0x03]), {
      vendor: "epson",
    });
    expect(epsonFeed.cuts).toBe(0);
    expect(epsonFeed.events.some((event) => event.type === "feed")).toBe(true);
  });
});
