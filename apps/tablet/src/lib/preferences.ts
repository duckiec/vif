import { defaultLocale, type Locale, resolveLocale } from "@vif/i18n";

/** AsyncStorage keys for device preferences on host/server devices. */
export const tabletLocaleStorageKey = "vif.tablet.locale";
export const tabletThemeStorageKey = "vif.tablet.theme";

export const themePreferences = ["light", "dark", "system"] as const;
export type ThemePreference = (typeof themePreferences)[number];
export type ResolvedTheme = "light" | "dark";

/** Minimal async storage surface so preference loading can be unit-tested. */
export interface PreferenceStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

/** Manager/tablet theme defaults to following the OS (DESIGN.md section 5). */
export function readThemePreference(value: string | null | undefined): ThemePreference {
  return value === "light" || value === "dark" || value === "system" ? value : "system";
}

export function readLocalePreference(value: string | null | undefined): Locale {
  return resolveLocale(value);
}

export function resolveColorScheme(
  preference: ThemePreference,
  systemScheme: "light" | "dark" | null | undefined,
): ResolvedTheme {
  if (preference === "system") {
    return systemScheme === "dark" ? "dark" : "light";
  }
  return preference;
}

export function nextThemePreference(current: ThemePreference): ThemePreference {
  if (current === "light") {
    return "dark";
  }
  if (current === "dark") {
    return "system";
  }
  return "light";
}

export interface TabletPreferences {
  locale: Locale;
  theme: ThemePreference;
}

/** Loads both device preferences; falls back to French + system on any failure. */
export async function loadTabletPreferences(
  storage: Pick<PreferenceStorage, "getItem">,
): Promise<TabletPreferences> {
  try {
    const [localeValue, themeValue] = await Promise.all([
      storage.getItem(tabletLocaleStorageKey),
      storage.getItem(tabletThemeStorageKey),
    ]);

    return {
      locale: readLocalePreference(localeValue),
      theme: readThemePreference(themeValue),
    };
  } catch {
    return { locale: defaultLocale, theme: "system" };
  }
}
