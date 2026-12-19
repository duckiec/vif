import { describe, expect, it } from "vitest";
import {
  kdsLocaleStorageKey,
  kdsSoundStorageKey,
  readStoredLocale,
  readStoredSoundEnabled,
  type StorageLike,
  soundStorageValue,
} from "./preferences.js";

function storageWith(entries: Record<string, string>): StorageLike {
  return {
    getItem: (key) => entries[key] ?? null,
  };
}

describe("KDS device preferences", () => {
  it("defaults to French when nothing is stored or storage fails", () => {
    expect(readStoredLocale(storageWith({}))).toBe("fr-CA");
    expect(readStoredLocale(null)).toBe("fr-CA");
    expect(
      readStoredLocale({
        getItem: () => {
          throw new Error("storage blocked");
        },
      }),
    ).toBe("fr-CA");
  });

  it("resolves a stored locale and delegates to the shared locale contract", () => {
    expect(readStoredLocale(storageWith({ [kdsLocaleStorageKey]: "en-CA" }))).toBe("en-CA");
    expect(readStoredLocale(storageWith({ [kdsLocaleStorageKey]: "fr" }))).toBe("fr-CA");
    expect(readStoredLocale(storageWith({ [kdsLocaleStorageKey]: "de-DE" }))).toBe("fr-CA");
  });

  it("keeps sound enabled unless the device muted it", () => {
    expect(readStoredSoundEnabled(storageWith({}))).toBe(true);
    expect(readStoredSoundEnabled(storageWith({ [kdsSoundStorageKey]: "on" }))).toBe(true);
    expect(readStoredSoundEnabled(storageWith({ [kdsSoundStorageKey]: "off" }))).toBe(false);
    expect(readStoredSoundEnabled(null)).toBe(true);
    expect(soundStorageValue(true)).toBe("on");
    expect(soundStorageValue(false)).toBe("off");
  });
});
