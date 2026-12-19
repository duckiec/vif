/**
 * Locale contract for every Vif surface.
 *
 * Quebec French is the default (`fr-CA`); Canadian English (`en-CA`) is the
 * secondary locale. Strings live in `messages/` so no app hard-codes UI copy.
 */

export const locales = ["fr-CA", "en-CA"] as const;

export type Locale = (typeof locales)[number];

export const defaultLocale: Locale = "fr-CA";

export const localeShortLabels: Record<Locale, string> = {
  "fr-CA": "FR",
  "en-CA": "EN",
};

export const localeLabels: Record<Locale, string> = {
  "fr-CA": "Français",
  "en-CA": "English",
};

export const htmlLang: Record<Locale, string> = {
  "fr-CA": "fr-CA",
  "en-CA": "en-CA",
};

/** Cookie used by manager web to persist the locale between requests. */
export const localeCookieName = "vif_locale";

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (locales as ReadonlyArray<string>).includes(value);
}

/**
 * Normalizes a browser, device, or cookie value to a supported locale.
 * Bare `fr`/`en` and regional variants fall back to the closest Vif locale.
 */
export function resolveLocale(value: string | null | undefined): Locale {
  if (!value) {
    return defaultLocale;
  }

  const normalized = value.trim().toLowerCase();

  if (normalized === "fr" || normalized.startsWith("fr-")) {
    return "fr-CA";
  }

  if (normalized === "en" || normalized.startsWith("en-")) {
    return "en-CA";
  }

  return defaultLocale;
}
