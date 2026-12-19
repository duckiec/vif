import { describe, expect, it } from "vitest";
import {
  loadTabletPreferences,
  nextThemePreference,
  type PreferenceStorage,
  readLocalePreference,
  readThemePreference,
  resolveColorScheme,
  tabletLocaleStorageKey,
  tabletThemeStorageKey,
} from "./preferences.js";

function memoryStorage(entries: Record<string, string>): PreferenceStorage {
  return {
    getItem: async (key) => entries[key] ?? null,
    setItem: async (key, value) => {
      entries[key] = value;
    },
  };
}

describe("tablet preferences", () => {
  it("defaults to French and system theme", async () => {
    const loaded = await loadTabletPreferences(memoryStorage({}));
    expect(loaded).toEqual({ locale: "fr-CA", theme: "system" });
    expect(readThemePreference("nope")).toBe("system");
    expect(readLocalePreference("")).toBe("fr-CA");
  });

  it("loads stored locale and theme, normalizing legacy values", async () => {
    const loaded = await loadTabletPreferences(
      memoryStorage({
        [tabletLocaleStorageKey]: "en",
        [tabletThemeStorageKey]: "dark",
      }),
    );
    expect(loaded).toEqual({ locale: "en-CA", theme: "dark" });
    expect(readLocalePreference("fr-CA")).toBe("fr-CA");
  });

  it("falls back safely when storage rejects", async () => {
    const loaded = await loadTabletPreferences({
      getItem: async () => {
        throw new Error("storage unavailable");
      },
    });
    expect(loaded).toEqual({ locale: "fr-CA", theme: "system" });
  });

  it("resolves system theme and cycles light -> dark -> system", () => {
    expect(resolveColorScheme("system", "dark")).toBe("dark");
    expect(resolveColorScheme("system", "light")).toBe("light");
    expect(resolveColorScheme("system", null)).toBe("light");
    expect(resolveColorScheme("light", "dark")).toBe("light");
    expect(resolveColorScheme("dark", "light")).toBe("dark");

    expect(nextThemePreference("light")).toBe("dark");
    expect(nextThemePreference("dark")).toBe("system");
    expect(nextThemePreference("system")).toBe("light");
  });
});
