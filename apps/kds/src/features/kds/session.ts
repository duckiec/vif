import { parseKdsVenue } from "./api";
import type { KdsSession } from "./types";

export interface SessionStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseStoredSession(raw: string | null): KdsSession | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) {
      return null;
    }
    const venue = parsed.venue;
    const user = parsed.user;
    if (
      typeof parsed.token !== "string" ||
      typeof parsed.expiresAt !== "string" ||
      !isRecord(venue) ||
      typeof venue.id !== "string" ||
      typeof venue.name !== "string" ||
      !Array.isArray(venue.roles) ||
      !isRecord(user) ||
      typeof user.id !== "string" ||
      typeof user.name !== "string"
    ) {
      return null;
    }
    const roles = venue.roles.filter((role): role is string => typeof role === "string");
    const parsedVenue = {
      id: venue.id,
      name: venue.name,
      timezone: typeof venue.timezone === "string" ? venue.timezone : "America/Toronto",
      roles,
      training: venue.training === true,
    };
    const venues = Array.isArray(parsed.venues)
      ? parsed.venues
          .map((entry) => parseKdsVenue(entry))
          .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
      : [];
    return {
      token: parsed.token,
      expiresAt: parsed.expiresAt,
      venue: parsedVenue,
      venues: venues.length > 0 ? venues : [parsedVenue],
      user: { id: user.id, name: user.name },
    };
  } catch {
    return null;
  }
}

export function readStoredSession(
  storage: Pick<SessionStorage, "getItem"> | null | undefined,
  key: string,
): KdsSession | null {
  if (!storage) {
    return null;
  }
  try {
    const session = parseStoredSession(storage.getItem(key));
    if (!session) {
      return null;
    }
    const expiresMs = Date.parse(session.expiresAt);
    if (Number.isFinite(expiresMs) && expiresMs <= Date.now()) {
      return null;
    }
    return session;
  } catch {
    return null;
  }
}

export function writeStoredSession(
  storage: Pick<SessionStorage, "setItem"> | null | undefined,
  key: string,
  session: KdsSession,
): void {
  if (!storage) {
    return;
  }
  try {
    storage.setItem(key, JSON.stringify(session));
  } catch {
    // Storage can be unavailable; the in-memory session still works.
  }
}

export function clearStoredSession(
  storage: Pick<SessionStorage, "removeItem"> | null | undefined,
  key: string,
): void {
  if (!storage) {
    return;
  }
  try {
    storage.removeItem(key);
  } catch {
    // Ignore blocked storage on sign-out.
  }
}
