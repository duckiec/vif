import { defaultLocale, type Locale, resolveLocale } from "@vif/i18n";

/** Local storage keys owned by the KDS device (sound mute is per device). */
export const kdsLocaleStorageKey = "vif.kds.locale";
export const kdsSoundStorageKey = "vif.kds.sound";

export interface StorageLike {
  getItem(key: string): string | null;
}

export function readStoredLocale(storage: StorageLike | null | undefined): Locale {
  if (!storage) {
    return defaultLocale;
  }

  try {
    return resolveLocale(storage.getItem(kdsLocaleStorageKey));
  } catch {
    return defaultLocale;
  }
}

/**
 * Sound is enabled by default on a new device; a stored `"off"` keeps the
 * pass quiet across reloads until someone explicitly turns it back on.
 */
export function readStoredSoundEnabled(storage: StorageLike | null | undefined): boolean {
  if (!storage) {
    return true;
  }

  try {
    return storage.getItem(kdsSoundStorageKey) !== "off";
  } catch {
    return true;
  }
}

export function soundStorageValue(enabled: boolean): "on" | "off" {
  return enabled ? "on" : "off";
}
