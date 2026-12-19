import { type Locale, localeCookieName } from "@vif/i18n";

/** Cookie used by manager web to persist the theme preference server-side. */
export const themeCookieName = "vif_theme";

export const themePreferences = ["light", "dark", "system"] as const;

export type ThemePreference = (typeof themePreferences)[number];
export type ResolvedTheme = "light" | "dark";

export function isThemePreference(value: unknown): value is ThemePreference {
  return typeof value === "string" && (themePreferences as ReadonlyArray<string>).includes(value);
}

/** Manager web follows the OS by default, per DESIGN.md section 5. */
export function resolveThemePreference(value: string | null | undefined): ThemePreference {
  return isThemePreference(value) ? value : "system";
}

export function resolveTheme(
  preference: ThemePreference,
  systemPrefersDark: boolean,
): ResolvedTheme {
  if (preference === "system") {
    return systemPrefersDark ? "dark" : "light";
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

export function localeCookieString(locale: Locale): string {
  return `${localeCookieName}=${encodeURIComponent(locale)}; path=/; max-age=31536000; samesite=lax`;
}

export function themeCookieString(theme: ThemePreference): string {
  return `${themeCookieName}=${encodeURIComponent(theme)}; path=/; max-age=31536000; samesite=lax`;
}

/**
 * Runs before first paint so a dark system preference never flashes light.
 * Kept dependency-free and inside the layout head.
 */
export const themeBootstrapScript = `(function(){try{var m=document.cookie.match(/(?:^|; )${themeCookieName}=([^;]+)/);var p=m?decodeURIComponent(m[1]):"system";var d=p==="dark"||(p==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.dataset.theme=d?"dark":"light";}catch(e){}})();`;
