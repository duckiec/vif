import { describe, expect, it } from "vitest";
import {
  isThemePreference,
  localeCookieString,
  nextThemePreference,
  resolveTheme,
  resolveThemePreference,
  themeBootstrapScript,
  themeCookieName,
  themeCookieString,
} from "./preferences.js";

describe("manager web preferences", () => {
  it("defaults to the system theme and validates stored values", () => {
    expect(resolveThemePreference(undefined)).toBe("system");
    expect(resolveThemePreference("nope")).toBe("system");
    expect(resolveThemePreference("light")).toBe("light");
    expect(resolveThemePreference("dark")).toBe("dark");
    expect(isThemePreference("system")).toBe(true);
    expect(isThemePreference("auto")).toBe(false);
  });

  it("resolves system preference and cycles light -> dark -> system", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");

    expect(nextThemePreference("light")).toBe("dark");
    expect(nextThemePreference("dark")).toBe("system");
    expect(nextThemePreference("system")).toBe("light");
  });

  it("serializes cookies for locale and theme", () => {
    expect(localeCookieString("fr-CA")).toBe(
      "vif_locale=fr-CA; path=/; max-age=31536000; samesite=lax",
    );
    expect(localeCookieString("en-CA")).toBe(
      "vif_locale=en-CA; path=/; max-age=31536000; samesite=lax",
    );
    expect(themeCookieString("dark")).toBe(
      `${themeCookieName}=dark; path=/; max-age=31536000; samesite=lax`,
    );
  });

  it("applies the stored theme before first paint", () => {
    expect(themeBootstrapScript).toContain(themeCookieName);
    expect(themeBootstrapScript).toContain("prefers-color-scheme: dark");
    expect(themeBootstrapScript).toContain("document.documentElement.dataset.theme");
  });
});
