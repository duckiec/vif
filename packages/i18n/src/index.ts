/**
 * @vif/i18n — FR/EN message catalogs, locale contract, and Intl formatters.
 *
 * Web consumes the catalogs through next-intl, tablet through i18n-js, and
 * KDS through the framework-agnostic translator. The catalogs are the single
 * source of truth for every user-facing string.
 */

export {
  defaultLocale,
  htmlLang,
  isLocale,
  type Locale,
  localeCookieName,
  localeLabels,
  localeShortLabels,
  locales,
  resolveLocale,
} from "./locales.js";
export {
  type AppMessages,
  catalogs,
  enCA,
  frCA,
  type MessageKey,
  messages,
} from "./messages/index.js";
export {
  createTranslator,
  defaultTimeZone,
  getMessage,
  interpolate,
  type MessageValues,
  type Translator,
} from "./translator.js";
