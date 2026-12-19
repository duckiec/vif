import { defaultLocale, type Locale } from "./locales.js";
import { type AppMessages, type MessageKey, messages } from "./messages/index.js";

export type MessageValues = Record<string, string | number>;

function getNested(tree: AppMessages, key: string): string | undefined {
  let node: unknown = tree;

  for (const part of key.split(".")) {
    if (typeof node !== "object" || node === null) {
      return undefined;
    }
    node = (node as Record<string, unknown>)[part];
  }

  return typeof node === "string" ? node : undefined;
}

/** Reads a dotted catalog key, falling back to French when English is missing. */
export function getMessage(locale: Locale, key: MessageKey): string | undefined {
  return getNested(messages[locale], key) ?? getNested(messages[defaultLocale], key);
}

/** Replaces `{name}` placeholders; unknown placeholders stay visible in dev. */
export function interpolate(template: string, values?: MessageValues): string {
  if (!values) {
    return template;
  }

  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = values[name];
    return value === undefined ? match : String(value);
  });
}

/** Venue timezone used by every formatted date/time until venue settings land. */
export const defaultTimeZone = "America/Toronto";

export interface Translator {
  readonly locale: Locale;
  t(key: MessageKey, values?: MessageValues): string;
  formatNumber(value: number, options?: Intl.NumberFormatOptions): string;
  formatCurrency(value: number, options?: Intl.NumberFormatOptions): string;
  formatPercent(value: number, options?: Intl.NumberFormatOptions): string;
  formatDate(value: Date | number, options?: Intl.DateTimeFormatOptions): string;
  formatTime(value: Date | number, options?: Intl.DateTimeFormatOptions): string;
}

/**
 * Framework-agnostic translator shared by web, tablet, and KDS. It keeps
 * `Intl` formatting on the same locale as the catalog so a locale switch never
 * mixes French copy with English dates or currency.
 */
export function createTranslator(locale: Locale = defaultLocale): Translator {
  const t = (key: MessageKey, values?: MessageValues): string => {
    const template = getMessage(locale, key);
    return template === undefined ? key : interpolate(template, values);
  };

  const formatNumber = (value: number, options?: Intl.NumberFormatOptions): string =>
    new Intl.NumberFormat(locale, options).format(value);

  const formatCurrency = (value: number, options?: Intl.NumberFormatOptions): string =>
    new Intl.NumberFormat(locale, {
      style: "currency",
      currency: "CAD",
      ...options,
    }).format(value);

  const formatPercent = (value: number, options?: Intl.NumberFormatOptions): string =>
    new Intl.NumberFormat(locale, { style: "percent", ...options }).format(value);

  const formatDate = (value: Date | number, options?: Intl.DateTimeFormatOptions): string =>
    new Intl.DateTimeFormat(locale, { timeZone: defaultTimeZone, ...options }).format(value);

  const formatTime = (value: Date | number, options?: Intl.DateTimeFormatOptions): string => {
    const parts = new Intl.DateTimeFormat(locale, {
      timeZone: defaultTimeZone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      ...options,
    }).formatToParts(value);

    const hour = parts.find((part) => part.type === "hour")?.value ?? "00";
    const minute = parts.find((part) => part.type === "minute")?.value ?? "00";
    const second = parts.find((part) => part.type === "second")?.value;

    // DESIGN.md renders service clocks as 18:30, not the French "18 h 30".
    return second ? `${hour}:${minute}:${second}` : `${hour}:${minute}`;
  };

  return { locale, t, formatNumber, formatCurrency, formatPercent, formatDate, formatTime };
}
