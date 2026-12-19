import { describe, expect, it } from "vitest";
import {
  catalogs,
  createTranslator,
  defaultLocale,
  getMessage,
  htmlLang,
  interpolate,
  isLocale,
  localeCookieName,
  localeShortLabels,
  messages,
  resolveLocale,
} from "./index.js";
import { enCA } from "./messages/en-CA.js";
import { frCA } from "./messages/fr-CA.js";
import type { MessageKey } from "./messages/types.js";

function flattenKeys(value: unknown, prefix = ""): string[] {
  if (typeof value !== "object" || value === null) {
    return [prefix];
  }

  return Object.entries(value).flatMap(([key, child]) =>
    flattenKeys(child, prefix ? `${prefix}.${key}` : key),
  );
}

function flattenStrings(value: unknown, prefix = ""): Array<[string, string]> {
  if (typeof value === "string") {
    return [[prefix, value]];
  }

  if (typeof value !== "object" || value === null) {
    return [];
  }

  return Object.entries(value).flatMap(([key, child]) =>
    flattenStrings(child, prefix ? `${prefix}.${key}` : key),
  );
}

function normalizeSpaces(value: string): string {
  return value.replace(/[\u00a0\u202f]/g, " ");
}

describe("locale contract", () => {
  it("defaults to Quebec French and exposes Canadian English", () => {
    expect(defaultLocale).toBe("fr-CA");
    expect(Object.keys(messages)).toEqual(["fr-CA", "en-CA"]);
    expect(htmlLang["fr-CA"]).toBe("fr-CA");
    expect(htmlLang["en-CA"]).toBe("en-CA");
    expect(localeShortLabels["fr-CA"]).toBe("FR");
    expect(localeShortLabels["en-CA"]).toBe("EN");
    expect(localeCookieName).toBe("vif_locale");
  });

  it("validates and normalizes locale values", () => {
    expect(isLocale("fr-CA")).toBe(true);
    expect(isLocale("en-CA")).toBe(true);
    expect(isLocale("fr")).toBe(false);
    expect(isLocale(null)).toBe(false);

    expect(resolveLocale("fr")).toBe("fr-CA");
    expect(resolveLocale("fr-FR")).toBe("fr-CA");
    expect(resolveLocale("en-US")).toBe("en-CA");
    expect(resolveLocale("EN-ca")).toBe("en-CA");
    expect(resolveLocale("es-MX")).toBe("fr-CA");
    expect(resolveLocale(undefined)).toBe("fr-CA");
  });
});

describe("message catalogs", () => {
  it("keeps French and English key sets in exact parity", () => {
    const frenchKeys = flattenKeys(frCA).sort();
    const englishKeys = flattenKeys(enCA).sort();

    expect(englishKeys).toEqual(frenchKeys);
  });

  it("has no empty strings in either catalog", () => {
    for (const [locale, catalog] of Object.entries(catalogs)) {
      for (const [key, value] of flattenStrings(catalog)) {
        expect(value.trim(), `${locale} -> ${key}`).not.toBe("");
      }
    }
  });

  it("covers every shell surface", () => {
    for (const key of [
      "nav.dashboard",
      "nav.floor",
      "nav.reservations",
      "nav.guests",
      "nav.menu",
      "nav.reports",
      "nav.settings",
      "nav.host",
      "nav.server",
      "tablet.hostTitle",
      "tablet.serverTitle",
      "kds.title",
      "kds.noTicketsTitle",
      "errors.title",
      "errors.notFoundTitle",
      "auth.loginTitle",
    ] satisfies MessageKey[]) {
      expect(getMessage("fr-CA", key), key).toBeTruthy();
      expect(getMessage("en-CA", key), key).toBeTruthy();
    }
  });
});

describe("translator", () => {
  it("translates the same key in both locales", () => {
    expect(createTranslator("fr-CA").t("nav.dashboard")).toBe("Tableau de bord");
    expect(createTranslator("en-CA").t("nav.dashboard")).toBe("Dashboard");
    expect(createTranslator("fr-CA").t("kds.expo")).toBe("Expo");
    expect(createTranslator("en-CA").t("kds.expo")).toBe("Expo");
  });

  it("interpolates named values and leaves unknown placeholders visible", () => {
    expect(interpolate("Bonjour, {name}.", { name: "Orme" })).toBe("Bonjour, Orme.");
    expect(interpolate("{count} billets", { count: 3 })).toBe("3 billets");
    expect(interpolate("{missing} reste", {})).toBe("{missing} reste");
  });

  it("formats money exactly as the menu acceptance test expects", () => {
    const french = createTranslator("fr-CA");
    const english = createTranslator("en-CA");

    expect(normalizeSpaces(french.formatCurrency(24))).toBe("24,00 $");
    expect(english.formatCurrency(24)).toBe("$24.00");
  });

  it("formats dates and times in the venue timezone", () => {
    const french = createTranslator("fr-CA");
    const instant = new Date("2026-12-19T23:30:00.000Z");

    expect(french.formatTime(instant)).toBe("18:30");
    expect(french.formatDate(instant, { weekday: "long", day: "numeric", month: "long" })).toBe(
      "samedi 19 décembre",
    );
  });

  it("returns the key when a message is missing in both locales", () => {
    const translator = createTranslator("en-CA");
    expect(translator.t("missing.key" as MessageKey)).toBe("missing.key");
  });
});
