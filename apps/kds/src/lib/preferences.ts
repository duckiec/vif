import { defaultLocale, type Locale, resolveLocale } from "@vif/i18n";

/** Local storage keys owned by the KDS device (sound mute and station are per device). */
export const kdsLocaleStorageKey = "vif.kds.locale";
export const kdsSoundStorageKey = "vif.kds.sound";
export const kdsStationStorageKey = "vif.kds.station";
export const kdsViewStorageKey = "vif.kds.view";
export const kdsSessionStorageKey = "vif.kds.session";

export const KDS_STATION_VALUES = [
  "all",
  "garde-manger",
  "chaud",
  "grill",
  "patisserie",
  "bar",
  "pass",
] as const;
export type KdsStoredStation = (typeof KDS_STATION_VALUES)[number];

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

export function readStoredStation(storage: StorageLike | null | undefined): KdsStoredStation {
  if (!storage) {
    return "all";
  }
  try {
    const value = storage.getItem(kdsStationStorageKey);
    return (KDS_STATION_VALUES as ReadonlyArray<string>).includes(value ?? "")
      ? (value as KdsStoredStation)
      : "all";
  } catch {
    return "all";
  }
}

export function stationStorageValue(station: string): string {
  return (KDS_STATION_VALUES as ReadonlyArray<string>).includes(station) ? station : "all";
}

export function readStoredView(storage: StorageLike | null | undefined): "line" | "expo" {
  if (!storage) {
    return "line";
  }
  try {
    return storage.getItem(kdsViewStorageKey) === "expo" ? "expo" : "line";
  } catch {
    return "line";
  }
}

export function viewStorageValue(view: "line" | "expo"): "line" | "expo" {
  return view === "expo" ? "expo" : "line";
}
