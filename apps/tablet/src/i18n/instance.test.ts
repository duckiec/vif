import { describe, expect, it } from "vitest";
import { createTabletI18n } from "./instance.js";

function normalizeSpaces(value: string): string {
  return value.replace(/[\u00a0\u202f]/g, " ");
}

describe("tablet i18n-js instance", () => {
  it("translates shared catalog keys in French and English", () => {
    const french = createTabletI18n("fr-CA");
    const english = createTabletI18n("en-CA");

    expect(french.t("tablet.hostTitle")).toBe("Accueil");
    expect(english.t("tablet.hostTitle")).toBe("Host");
    expect(french.t("tablet.serverTitle")).toBe("Serveur");
    expect(english.t("tablet.serverTitle")).toBe("Server");
    expect(french.t("nav.host")).toBe("Hôte");
    expect(english.t("nav.server")).toBe("Server");
  });

  it("interpolates `{name}` placeholders instead of i18n-js `%{name}`", () => {
    const french = createTabletI18n("fr-CA");
    const english = createTabletI18n("en-CA");

    expect(french.t("common.themeCurrent", { theme: "sombre" })).toBe("Thème : sombre");
    expect(english.t("common.themeCurrent", { theme: "dark" })).toBe("Theme: dark");
  });

  it("keeps venue-timezone formatting aligned with the shared translator", () => {
    const french = createTabletI18n("fr-CA");
    const english = createTabletI18n("en-CA");
    const instant = new Date("2026-12-19T23:30:00.000Z");

    expect(normalizeSpaces(french.formatCurrency(24))).toBe("24,00 $");
    expect(english.formatCurrency(24)).toBe("$24.00");
    expect(french.formatTime(instant)).toBe("18:30");
    expect(french.formatDate(instant, { weekday: "short", day: "numeric", month: "short" })).toBe(
      "sam. 19 déc.",
    );
    expect(english.formatDate(instant, { weekday: "short", day: "numeric", month: "short" })).toBe(
      "Sat, Dec 19",
    );
  });
});
