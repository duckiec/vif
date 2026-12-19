import type { Locale } from "../locales.js";
import { enCA } from "./en-CA.js";
import { frCA } from "./fr-CA.js";
import type { AppMessages } from "./types.js";

export type { AppMessages, MessageKey } from "./types.js";

export const catalogs = {
  "fr-CA": frCA,
  "en-CA": enCA,
} as const satisfies Record<Locale, AppMessages>;

export const messages: Record<Locale, AppMessages> = catalogs;

export { enCA, frCA };
