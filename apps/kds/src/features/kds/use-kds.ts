import {
  type KdsAgingOptions,
  type KdsAgingTone,
  type KdsChimeEvent,
  kdsChimeEvents,
} from "@vif/domain/kds";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import { createKdsChime } from "../../lib/chime";
import {
  bumpKdsTicket,
  fetchHubPrintStatus,
  fetchKdsSnapshot,
  fetchKdsSyncStatus,
  fireKdsCourse,
  isKdsNetworkError,
  KdsApiError,
  recallKdsTicket,
} from "./api";
import { withBumpedCourse, withBumpedTicket, withRecalledTicket } from "./model";
import {
  applyPendingOps,
  kdsOutboxKey,
  kdsSnapshotCacheKey,
  mergeHubSnapshot,
  parseStoredOps,
  parseStoredSnapshot,
} from "./offline";
import { connectKdsRealtime } from "./realtime";
import type { KdsPendingOp, KdsPrinterSummary, KdsSnapshot, KdsTicket } from "./types";

export const KDS_HUB_CHANNEL = "vif.kds.hub";
export const KDS_HUB_EVENT = "vif-kds-hub-ticket";

const KDS_REALTIME_EVENTS = [
  "order.sent",
  "order.item.fired",
  "order.item.bumped",
  "order.item.voided",
  "guest.updated",
  "host_board.updated",
  "menu.published",
  "item.86ed",
  "item.restored",
  "sync.conflict",
] as const;

export type KdsSyncState = "online" | "syncing" | "offline" | "conflict";

export type KdsActionOutcome = { ok: true; queued: boolean } | { ok: false; error: KdsApiError };

export interface UseKdsOptions {
  token: string;
  venueId: string;
  soundEnabled: boolean;
  onUnauthorized: () => void;
  onChime?: (event: KdsChimeEvent) => void;
}

export interface UseKdsResult {
  snapshot: KdsSnapshot | null;
  loading: boolean;
  loadError: boolean;
  syncState: KdsSyncState;
  pendingCount: number;
  conflictCount: number;
  printerState: KdsPrinterSummary | null;
  nowMs: number;
  refresh: () => Promise<void>;
  bumpTicket: (ticket: KdsTicket) => Promise<KdsActionOutcome>;
  recallTicket: (ticket: KdsTicket) => Promise<KdsActionOutcome>;
  fireCourse: (orderId: string, course: string) => Promise<KdsActionOutcome>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toApiError(error: unknown): KdsApiError {
  return error instanceof KdsApiError
    ? error
    : new KdsApiError({ status: 0, code: "internal", detail: "Unexpected KDS error." });
}

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage can be unavailable; in-memory state still works for this session.
  }
}

function localOpId(prefix: string): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return `${prefix}_${crypto.randomUUID()}`;
    }
  } catch {
    // Fall through to the time-based id.
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function isHubTicket(value: unknown): value is KdsTicket {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.id === "string" &&
    typeof value.orderId === "string" &&
    typeof value.tableLabel === "string" &&
    typeof value.station === "string" &&
    typeof value.course === "string" &&
    typeof value.firedAt === "string" &&
    (value.status === "fired" || value.status === "bumped") &&
    Array.isArray(value.items) &&
    Array.isArray(value.guestAllergens)
  );
}

function parseHubPayload(value: unknown, venueId: string): KdsTicket | null {
  if (isRecord(value)) {
    const targetVenue = value.venueId;
    if (typeof targetVenue === "string" && targetVenue !== venueId) {
      return null;
    }
    const ticket = value.ticket;
    return isHubTicket(ticket) ? ticket : null;
  }
  return null;
}

export function useKds(options: UseKdsOptions): UseKdsResult {
  const { token, venueId, soundEnabled, onUnauthorized } = options;
  const [snapshot, setSnapshot] = useState<KdsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [syncState, setSyncState] = useState<KdsSyncState>("syncing");
  const [pendingCount, setPendingCount] = useState(0);
  const [conflictCount, setConflictCount] = useState(0);
  const [printerState, setPrinterState] = useState<KdsPrinterSummary | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const mountedRef = useRef(true);
  const snapshotRef = useRef<KdsSnapshot | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const clockOffsetRef = useRef(0);
  const requestSeqRef = useRef(0);
  const appliedSeqRef = useRef(0);
  const mutationsRef = useRef(0);
  const outboxRef = useRef<KdsPendingOp[]>([]);
  const conflictCountRef = useRef(0);
  const hubOverlayRef = useRef(new Map<string, KdsTicket>());
  const flushingRef = useRef(false);
  const unauthorizedRef = useRef(onUnauthorized);
  const onChimeRef = useRef(options.onChime);
  const soundEnabledRef = useRef(soundEnabled);
  const chimeRef = useRef(createKdsChime());
  const chimeTonesRef = useRef<Record<string, KdsAgingTone>>({});
  const chimeInitializedRef = useRef(false);
  const lastUnauthorizedRef = useRef(false);

  unauthorizedRef.current = onUnauthorized;
  onChimeRef.current = options.onChime;
  soundEnabledRef.current = soundEnabled;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const persistSnapshot = useCallback(
    (next: KdsSnapshot | null): void => {
      if (!next) {
        return;
      }
      writeStorage(kdsSnapshotCacheKey(venueId), JSON.stringify(next));
    },
    [venueId],
  );

  const persistOutbox = useCallback(
    (next: KdsPendingOp[]): void => {
      outboxRef.current = next;
      if (mountedRef.current) {
        setPendingCount(next.length);
      }
      writeStorage(kdsOutboxKey(venueId), JSON.stringify(next));
    },
    [venueId],
  );

  const applyLocalSnapshot = useCallback(
    (next: KdsSnapshot): void => {
      snapshotRef.current = next;
      if (mountedRef.current) {
        setSnapshot(next);
      }
      persistSnapshot(next);
    },
    [persistSnapshot],
  );

  const applyServerSnapshot = useCallback(
    (next: KdsSnapshot): void => {
      let merged = next;
      if (hubOverlayRef.current.size > 0) {
        const serverIds = new Set([...next.tickets, ...next.bumped].map((ticket) => ticket.id));
        for (const [ticketId, ticket] of hubOverlayRef.current) {
          if (serverIds.has(ticketId)) {
            hubOverlayRef.current.delete(ticketId);
          } else {
            merged = mergeHubSnapshot(merged, ticket);
          }
        }
      }
      const serverMs = Date.parse(merged.serverTime);
      if (Number.isFinite(serverMs)) {
        clockOffsetRef.current = serverMs - Date.now();
        if (mountedRef.current) {
          setNowMs(Date.now() + clockOffsetRef.current);
        }
      }
      snapshotRef.current = merged;
      if (mountedRef.current) {
        setSnapshot(merged);
        setLoadError(false);
        setLoading(false);
      }
      persistSnapshot(merged);
      lastUnauthorizedRef.current = false;
    },
    [persistSnapshot],
  );

  const refreshSnapshot = useCallback(
    async (force = false): Promise<KdsSnapshot | null> => {
      if (!force && mutationsRef.current > 0) {
        return null;
      }
      const seq = requestSeqRef.current + 1;
      requestSeqRef.current = seq;
      try {
        const next = await fetchKdsSnapshot(token, venueId);
        if (!mountedRef.current || seq < appliedSeqRef.current) {
          return null;
        }
        appliedSeqRef.current = seq;
        applyServerSnapshot(next);
        if (mutationsRef.current === 0 && outboxRef.current.length === 0) {
          setSyncState(conflictCountRef.current > 0 ? "conflict" : "online");
        }
        return next;
      } catch (error) {
        if (!mountedRef.current) {
          return null;
        }
        const apiError = toApiError(error);
        if (apiError.status === 401) {
          if (!lastUnauthorizedRef.current) {
            lastUnauthorizedRef.current = true;
            unauthorizedRef.current();
          }
          return null;
        }
        if (isKdsNetworkError(apiError)) {
          setSyncState("offline");
        }
        if (!snapshotRef.current) {
          setLoadError(true);
        }
        setLoading(false);
        return null;
      }
    },
    [applyServerSnapshot, token, venueId],
  );

  const refreshSyncStatus = useCallback(async (): Promise<void> => {
    try {
      const status = await fetchKdsSyncStatus(token, venueId);
      if (!mountedRef.current) {
        return;
      }
      conflictCountRef.current = status.openConflicts;
      setConflictCount(status.openConflicts);
      setSyncState((current) => {
        if (
          current === "offline" &&
          typeof navigator !== "undefined" &&
          navigator.onLine === false
        ) {
          return "offline";
        }
        if (conflictCountRef.current > 0) {
          return "conflict";
        }
        if (current === "conflict" || current === "offline") {
          return "online";
        }
        return current;
      });
    } catch (error) {
      if (error instanceof KdsApiError && isKdsNetworkError(error) && mountedRef.current) {
        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          setSyncState("offline");
        }
      }
    }
  }, [token, venueId]);

  const refreshPrinterStatus = useCallback(async (): Promise<void> => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return;
    }
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller !== null ? window.setTimeout(() => controller.abort(), 2_000) : null;
    try {
      const summary = await fetchHubPrintStatus(
        venueId,
        controller ? { signal: controller.signal } : {},
      );
      if (mountedRef.current) {
        setPrinterState(summary);
      }
    } finally {
      if (timer !== null) {
        window.clearTimeout(timer);
      }
    }
  }, [venueId]);

  const flushOutbox = useCallback(async (): Promise<void> => {
    if (flushingRef.current || outboxRef.current.length === 0) {
      return;
    }
    flushingRef.current = true;
    let encounteredNetworkError = false;
    try {
      while (outboxRef.current.length > 0) {
        const op = outboxRef.current[0];
        if (!op) {
          break;
        }
        try {
          if (op.kind === "bump" && op.ticketId) {
            await bumpKdsTicket(token, venueId, op.ticketId);
          } else if (op.kind === "recall" && op.ticketId) {
            await recallKdsTicket(token, venueId, op.ticketId);
          } else if (op.kind === "course_ready" && op.orderId && op.course) {
            await fireKdsCourse(token, venueId, op.orderId, op.course);
          }
        } catch (error) {
          const apiError = toApiError(error);
          if (apiError.status === 401) {
            unauthorizedRef.current();
            return;
          }
          if (isKdsNetworkError(apiError)) {
            encounteredNetworkError = true;
            setSyncState("offline");
            return;
          }
          // Non-network errors (e.g. forbidden/not found) cannot succeed on retry.
        }
        persistOutbox(outboxRef.current.slice(1));
      }
      if (!encounteredNetworkError && mountedRef.current) {
        setSyncState(conflictCountRef.current > 0 ? "conflict" : "syncing");
        await refreshSyncStatus();
      }
    } finally {
      flushingRef.current = false;
    }
  }, [persistOutbox, refreshSyncStatus, token, venueId]);

  const queueOperation = useCallback(
    (op: KdsPendingOp): void => {
      persistOutbox([...outboxRef.current, op]);
    },
    [persistOutbox],
  );

  const runAction = useCallback(
    async (
      optimistic: KdsSnapshot,
      request: () => Promise<KdsSnapshot>,
      fallbackOp: KdsPendingOp,
    ): Promise<KdsActionOutcome> => {
      applyLocalSnapshot(optimistic);
      mutationsRef.current += 1;
      setSyncState("syncing");
      try {
        const next = await request();
        if (mountedRef.current) {
          applyServerSnapshot(next);
        }
        return { ok: true, queued: false };
      } catch (error) {
        const apiError = toApiError(error);
        if (apiError.status === 401) {
          unauthorizedRef.current();
        } else if (isKdsNetworkError(apiError)) {
          queueOperation(fallbackOp);
          setSyncState("offline");
          return { ok: true, queued: true };
        } else {
          // Server rejected the mutation: reconcile with the authoritative pass.
          await refreshSnapshot(true);
        }
        return { ok: false, error: apiError };
      } finally {
        mutationsRef.current = Math.max(0, mutationsRef.current - 1);
        if (mountedRef.current) {
          setSyncState((current) => {
            if (mutationsRef.current > 0 || outboxRef.current.length > 0) {
              return current;
            }
            if (current === "syncing" || current === "conflict") {
              return conflictCountRef.current > 0 ? "conflict" : "online";
            }
            return current;
          });
        }
      }
    },
    [applyLocalSnapshot, applyServerSnapshot, queueOperation, refreshSnapshot],
  );

  const bumpTicket = useCallback(
    async (ticket: KdsTicket): Promise<KdsActionOutcome> => {
      const current = snapshotRef.current;
      if (!current) {
        return {
          ok: false,
          error: new KdsApiError({ status: 0, code: "internal", detail: "No snapshot." }),
        };
      }
      const at = new Date(Date.now() + clockOffsetRef.current).toISOString();
      const optimistic = withBumpedTicket(current, ticket.id, at);
      return runAction(optimistic, () => bumpKdsTicket(token, venueId, ticket.id), {
        id: localOpId("op"),
        kind: "bump",
        ticketId: ticket.id,
        createdAt: at,
      });
    },
    [runAction, token, venueId],
  );

  const recallTicket = useCallback(
    async (ticket: KdsTicket): Promise<KdsActionOutcome> => {
      const current = snapshotRef.current;
      if (!current) {
        return {
          ok: false,
          error: new KdsApiError({ status: 0, code: "internal", detail: "No snapshot." }),
        };
      }
      const at = new Date(Date.now() + clockOffsetRef.current).toISOString();
      const optimistic = withRecalledTicket(current, ticket.id);
      return runAction(optimistic, () => recallKdsTicket(token, venueId, ticket.id), {
        id: localOpId("op"),
        kind: "recall",
        ticketId: ticket.id,
        createdAt: at,
      });
    },
    [runAction, token, venueId],
  );

  const fireCourse = useCallback(
    async (orderId: string, course: string): Promise<KdsActionOutcome> => {
      const current = snapshotRef.current;
      if (!current) {
        return {
          ok: false,
          error: new KdsApiError({ status: 0, code: "internal", detail: "No snapshot." }),
        };
      }
      const at = new Date(Date.now() + clockOffsetRef.current).toISOString();
      const optimistic = withBumpedCourse(current, orderId, course, at);
      return runAction(optimistic, () => fireKdsCourse(token, venueId, orderId, course), {
        id: localOpId("op"),
        kind: "course_ready",
        orderId,
        course,
        createdAt: at,
      });
    },
    [runAction, token, venueId],
  );

  const refresh = useCallback(async (): Promise<void> => {
    if (outboxRef.current.length > 0) {
      await flushOutbox();
    }
    await refreshSnapshot(true);
    await refreshSyncStatus();
    await refreshPrinterStatus();
  }, [flushOutbox, refreshPrinterStatus, refreshSnapshot, refreshSyncStatus]);

  // Initial cache rehydration, outbox replay, socket, timers, and hub channel.
  useEffect(() => {
    let cancelled = false;
    snapshotRef.current = null;
    hubOverlayRef.current.clear();
    requestSeqRef.current = 0;
    appliedSeqRef.current = 0;
    mutationsRef.current = 0;
    flushingRef.current = false;
    chimeTonesRef.current = {};
    chimeInitializedRef.current = false;
    setSnapshot(null);
    setLoadError(false);
    setLoading(true);
    setSyncState("syncing");

    const cached = parseStoredSnapshot(readStorage(kdsSnapshotCacheKey(venueId)));
    const storedOps = parseStoredOps(readStorage(kdsOutboxKey(venueId)));
    outboxRef.current = storedOps;
    setPendingCount(storedOps.length);
    if (cached) {
      const replayed = applyPendingOps(cached, storedOps);
      snapshotRef.current = replayed;
      setSnapshot(replayed);
      setLoading(false);
    }
    void refreshSyncStatus();
    void refreshPrinterStatus();

    const clockTimer = window.setInterval(() => {
      setNowMs(Date.now() + clockOffsetRef.current);
    }, 1000);

    const handleOnline = (): void => {
      if (cancelled) {
        return;
      }
      setSyncState("syncing");
      void (async () => {
        if (outboxRef.current.length > 0) {
          await flushOutbox();
        }
        await refreshSnapshot(true);
        await refreshSyncStatus();
        await refreshPrinterStatus();
      })();
    };
    const handleOffline = (): void => {
      if (!cancelled) {
        setSyncState("offline");
      }
    };
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    const handleHubMessage = (raw: unknown): void => {
      if (cancelled) {
        return;
      }
      const ticket = parseHubPayload(raw, venueId);
      if (!ticket) {
        return;
      }
      const current = snapshotRef.current;
      if (current) {
        hubOverlayRef.current.set(ticket.id, ticket);
        applyLocalSnapshot(mergeHubSnapshot(current, ticket));
      }
    };
    let channel: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== "undefined") {
        channel = new BroadcastChannel(KDS_HUB_CHANNEL);
        channel.onmessage = (event) => handleHubMessage(event.data);
      }
    } catch {
      channel = null;
    }
    const handleHubEvent = (event: Event): void => {
      const detail = (event as CustomEvent<unknown>).detail;
      handleHubMessage(detail);
    };
    window.addEventListener(KDS_HUB_EVENT, handleHubEvent);

    const socket = connectKdsRealtime({ token, venueId });
    socketRef.current = socket;
    const rememberCursor = (eventId: unknown): void => {
      if (typeof eventId !== "string" || eventId.length === 0) {
        return;
      }
      socket.auth = { token, venueId, surface: "kds", lastEventId: eventId };
    };
    const refreshOnEvent = (): void => {
      if (outboxRef.current.length > 0) {
        void flushOutbox().then(() => refreshSnapshot(false));
        return;
      }
      void refreshSnapshot(false);
    };
    const handleDomainEvent = (payload: unknown): void => {
      if (isRecord(payload)) {
        rememberCursor(payload.id);
      }
      refreshOnEvent();
    };

    socket.on("connect", () => {
      if (cancelled) {
        return;
      }
      setSyncState((current) => (current === "offline" ? "syncing" : current));
      void (async () => {
        if (outboxRef.current.length > 0) {
          await flushOutbox();
        }
        await refreshSnapshot(true);
        await refreshSyncStatus();
      })();
    });
    socket.on("realtime.replay", (payload: unknown) => {
      if (isRecord(payload)) {
        rememberCursor(payload.lastEventId);
      }
      refreshOnEvent();
    });
    socket.on("realtime.ready", (payload: unknown) => {
      if (isRecord(payload)) {
        rememberCursor(payload.headEventId);
      }
      refreshOnEvent();
      void refreshSyncStatus();
    });
    for (const eventName of KDS_REALTIME_EVENTS) {
      socket.on(eventName, handleDomainEvent);
    }
    socket.on("disconnect", () => {
      if (!cancelled) {
        setSyncState("offline");
      }
    });
    socket.on("connect_error", () => {
      if (!cancelled) {
        setSyncState("offline");
      }
    });

    const fallbackTimer = window.setInterval(() => {
      if (cancelled || document.visibilityState === "hidden") {
        return;
      }
      if (socketRef.current?.connected) {
        if (outboxRef.current.length > 0) {
          void flushOutbox().then(() => refreshSnapshot(false));
        }
        return;
      }
      if (mutationsRef.current > 0) {
        return;
      }
      if (outboxRef.current.length > 0) {
        void flushOutbox().then(() => refreshSnapshot(false));
      } else if (navigator.onLine !== false) {
        void refreshSnapshot(false);
        void refreshSyncStatus();
      }
    }, 5000);
    const statusTimer = window.setInterval(() => {
      if (cancelled || document.visibilityState === "hidden") {
        return;
      }
      if (navigator.onLine !== false) {
        void refreshSyncStatus();
      }
    }, 15_000);
    const printerTimer = window.setInterval(() => {
      if (cancelled || document.visibilityState === "hidden") {
        return;
      }
      void refreshPrinterStatus();
    }, 10_000);

    if (navigator.onLine === false) {
      setSyncState("offline");
      setLoading(false);
    } else {
      void (async () => {
        if (outboxRef.current.length > 0) {
          await flushOutbox();
        }
        await refreshSnapshot(true);
        await refreshSyncStatus();
        await refreshPrinterStatus();
      })();
    }

    return () => {
      cancelled = true;
      window.clearInterval(clockTimer);
      window.clearInterval(fallbackTimer);
      window.clearInterval(statusTimer);
      window.clearInterval(printerTimer);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener(KDS_HUB_EVENT, handleHubEvent);
      channel?.close();
      socket.removeAllListeners();
      socket.disconnect();
      if (socketRef.current === socket) {
        socketRef.current = null;
      }
    };
    // token/venue changes remount via parent key; callbacks are stable per venue.
  }, [
    applyLocalSnapshot,
    flushOutbox,
    refreshPrinterStatus,
    refreshSnapshot,
    refreshSyncStatus,
    token,
    venueId,
  ]);

  // Chime on new tickets and once when a ticket crosses into critical age.
  useEffect(() => {
    if (!snapshot) {
      return;
    }
    const aging: KdsAgingOptions = {
      warningMinutes: snapshot.warningMinutes,
      criticalMinutes: snapshot.criticalMinutes,
    };
    const { events, tones } = kdsChimeEvents(chimeTonesRef.current, snapshot.tickets, nowMs, aging);
    chimeTonesRef.current = tones;
    if (!chimeInitializedRef.current) {
      chimeInitializedRef.current = true;
      return;
    }
    if (events.length === 0) {
      return;
    }
    if (soundEnabledRef.current) {
      for (const event of events) {
        chimeRef.current.play(event.kind);
      }
    }
    for (const event of events) {
      onChimeRef.current?.(event);
    }
  }, [nowMs, snapshot]);

  return useMemo<UseKdsResult>(
    () => ({
      snapshot,
      loading,
      loadError,
      syncState,
      pendingCount,
      conflictCount,
      printerState,
      nowMs,
      refresh,
      bumpTicket,
      recallTicket,
      fireCourse,
    }),
    [
      bumpTicket,
      conflictCount,
      fireCourse,
      loadError,
      loading,
      nowMs,
      printerState,
      pendingCount,
      recallTicket,
      refresh,
      snapshot,
      syncState,
    ],
  );
}
