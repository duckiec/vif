import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { HostApiError, isNetworkError } from "../host/api";
import { connectVenueRealtime, type RealtimePresenceViewer } from "../realtime/client";
import { fetchTabletSyncStatus } from "../sync/api";
import { orderingSnapshotCacheKey, parseCachedOrderingSnapshot } from "../sync/model";
import { fetchOrdering, sendOrderRequest, undoOrderSendRequest } from "./api";
import {
  addCartLine,
  buildCartLine,
  buildSendPayload,
  canSendCart,
  cartLineIssues,
  cartSummary,
  createIdempotencyKey,
  createQueuedSend,
  enqueueQueuedSend,
  parseStoredCart,
  parseStoredIdList,
  parseStoredQueue,
  patchCartLine,
  queuedEntriesForSession,
  queuedPendingSummary,
  recordRecents,
  removeCartLine,
  removeQueuedSend,
  replaceCartLine,
  toggleFavorite,
  updateQueuedSend,
} from "./model";
import type {
  AllergenAcknowledgement,
  OrderCourse,
  OrderingCartLine,
  OrderingLineIssueCode,
  OrderingMenuItem,
  OrderingQueuedSend,
  OrderingSendResult,
  OrderingSnapshot,
  OrderingSyncState,
  OrderingTable,
} from "./types";

const ORDERING_STORAGE_PREFIX = "vif.tablet.ordering";

export const orderingStorageKeys = {
  carts: (venueId: string) => `${ORDERING_STORAGE_PREFIX}.carts.${venueId}`,
  queue: (venueId: string) => `${ORDERING_STORAGE_PREFIX}.queue.${venueId}`,
  prefs: (venueId: string) => `${ORDERING_STORAGE_PREFIX}.prefs.${venueId}`,
  session: (venueId: string) => `${ORDERING_STORAGE_PREFIX}.session.${venueId}`,
  snapshot: (venueId: string) => orderingSnapshotCacheKey(venueId),
};

const ORDERING_REALTIME_EVENTS = [
  "order.sent",
  "order.item.voided",
  "check.opened",
  "table.session.opened",
  "table.session.closed",
  "table.state.changed",
  "host_board.updated",
  "menu.published",
  "item.86ed",
  "item.restored",
  "guest.updated",
  "guest.created",
  "guest.merged",
  "reservation.seated",
  "waitlist.seated",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseStoredCarts(raw: string | null): Record<string, OrderingCartLine[]> {
  if (!raw) {
    return {};
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) {
      return {};
    }
    const result: Record<string, OrderingCartLine[]> = {};
    for (const [sessionId, value] of Object.entries(parsed)) {
      const lines = parseStoredCart(JSON.stringify(value));
      if (lines.length > 0) {
        result[sessionId] = lines;
      }
    }
    return result;
  } catch {
    return {};
  }
}

interface StoredPrefs {
  favorites: string[];
  recents: string[];
}

function parseStoredPrefs(raw: string | null): StoredPrefs {
  if (!raw) {
    return { favorites: [], recents: [] };
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) {
      return { favorites: [], recents: [] };
    }
    return {
      favorites: parseStoredIdList(JSON.stringify(parsed.favorites ?? [])),
      recents: parseStoredIdList(JSON.stringify(parsed.recents ?? []), 8),
    };
  } catch {
    return { favorites: [], recents: [] };
  }
}

export interface OrderingPresenceUpdate {
  tableId?: string | null;
  editing?: boolean;
}

export type SendCartOutcome =
  | {
      status: "sent";
      result: OrderingSendResult;
      lines: OrderingCartLine[];
      sessionId: string;
    }
  | {
      status: "queued";
      entry: OrderingQueuedSend;
      lines: OrderingCartLine[];
      sessionId: string;
    }
  | {
      status: "error";
      error: HostApiError;
      lines: OrderingCartLine[];
      sessionId: string;
    }
  | { status: "invalid"; issueCode: OrderingLineIssueCode | null };

export interface UndoLastSendOutcome {
  ok: boolean;
  error: HostApiError | null;
}

export interface UseOrderingOptions {
  token: string;
  venueId: string;
  onUnauthorized: () => void;
}

export interface UseOrderingResult {
  snapshot: OrderingSnapshot | null;
  loading: boolean;
  loadError: HostApiError | null;
  syncState: OrderingSyncState;
  conflictCount: number;
  lastSyncAt: string | null;
  presence: RealtimePresenceViewer[];
  updatePresence: (patch: OrderingPresenceUpdate) => void;
  refresh: () => Promise<void>;
  selectedSessionId: string | null;
  selectedTable: OrderingTable | null;
  selectSession: (sessionId: string) => void;
  backToTables: () => void;
  cart: OrderingCartLine[];
  queue: OrderingQueuedSend[];
  sessionQueue: OrderingQueuedSend[];
  pendingSummary: { sendCount: number; itemCount: number; subtotalCents: number };
  summary: ReturnType<typeof cartSummary>;
  favorites: string[];
  recents: string[];
  toggleFavoriteItem: (itemId: string) => void;
  addLine: (
    item: OrderingMenuItem,
    input: {
      selectedOptionIds: ReadonlyArray<string>;
      seat: number | null;
      course: OrderCourse;
      qty: number;
      notes?: string;
      held?: boolean;
      allergenAcknowledgement?: AllergenAcknowledgement | null;
    },
  ) => OrderingCartLine | null;
  editLine: (
    item: OrderingMenuItem,
    lineId: string,
    input: {
      selectedOptionIds: ReadonlyArray<string>;
      seat: number | null;
      course: OrderCourse;
      qty: number;
      notes?: string;
      held?: boolean;
      allergenAcknowledgement?: AllergenAcknowledgement | null;
    },
  ) => OrderingCartLine | null;
  patchLine: (
    lineId: string,
    patch: Partial<Pick<OrderingCartLine, "qty" | "notes" | "held" | "seat" | "course">>,
  ) => void;
  removeLine: (lineId: string) => void;
  sending: boolean;
  sendCart: () => Promise<SendCartOutcome>;
  retryQueued: () => Promise<void>;
  cancelQueued: (idempotencyKey: string) => void;
  undoLastSend: (input: {
    sendId: string;
    lines: ReadonlyArray<OrderingCartLine>;
    sessionId: string;
  }) => Promise<UndoLastSendOutcome>;
}

export function useOrdering(options: UseOrderingOptions): UseOrderingResult {
  const { token, venueId, onUnauthorized } = options;
  const [snapshot, setSnapshot] = useState<OrderingSnapshot | null>(null);
  const [snapshotLoading, setSnapshotLoading] = useState(true);
  const [loadError, setLoadError] = useState<HostApiError | null>(null);
  const [syncState, setSyncState] = useState<OrderingSyncState>("syncing");
  const [conflictCount, setConflictCount] = useState(0);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [presence, setPresence] = useState<RealtimePresenceViewer[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [carts, setCarts] = useState<Record<string, OrderingCartLine[]>>({});
  const [queue, setQueue] = useState<OrderingQueuedSend[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [recents, setRecents] = useState<string[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const snapshotRef = useRef<OrderingSnapshot | null>(null);
  const cartsRef = useRef<Record<string, OrderingCartLine[]>>({});
  const queueRef = useRef<OrderingQueuedSend[]>([]);
  const selectedSessionRef = useRef<string | null>(null);
  const sendingRef = useRef(false);
  const flushingRef = useRef(false);
  const mountedRef = useRef(true);
  const requestSeqRef = useRef(0);
  const appliedSeqRef = useRef(0);
  const unauthorizedRef = useRef(onUnauthorized);
  const lastUnauthorizedRef = useRef(false);
  const socketRef = useRef<ReturnType<typeof connectVenueRealtime> | null>(null);
  const conflictCountRef = useRef(0);
  const presencePatchRef = useRef<OrderingPresenceUpdate>({});
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  unauthorizedRef.current = onUnauthorized;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const applySnapshot = useCallback(
    (next: OrderingSnapshot): void => {
      snapshotRef.current = next;
      setSnapshot(next);
      setLoadError(null);
      setSnapshotLoading(false);
      setLastSyncAt(next.serverTime);
      lastUnauthorizedRef.current = false;
      void AsyncStorage.setItem(orderingStorageKeys.snapshot(venueId), JSON.stringify(next)).catch(
        () => {},
      );
    },
    [venueId],
  );

  const refreshSnapshot = useCallback(async (): Promise<void> => {
    const seq = requestSeqRef.current + 1;
    requestSeqRef.current = seq;
    try {
      const next = await fetchOrdering(token, venueId);
      if (!mountedRef.current || seq < appliedSeqRef.current) {
        return;
      }
      appliedSeqRef.current = seq;
      applySnapshot(next);
      if (!sendingRef.current && !flushingRef.current) {
        setSyncState(conflictCountRef.current > 0 ? "conflict" : "online");
      }
    } catch (error) {
      if (!mountedRef.current) {
        return;
      }
      if (error instanceof HostApiError) {
        if (error.status === 401) {
          if (!lastUnauthorizedRef.current) {
            lastUnauthorizedRef.current = true;
            unauthorizedRef.current();
          }
        } else if (isNetworkError(error)) {
          setSyncState("offline");
        }
        setLoadError(error);
      } else {
        setLoadError(
          new HostApiError({ status: 0, code: "internal", detail: "Unexpected ordering error." }),
        );
      }
      setSnapshotLoading(false);
    }
  }, [applySnapshot, token, venueId]);

  const refreshSyncStatus = useCallback(async (): Promise<void> => {
    try {
      const status = await fetchTabletSyncStatus(token, venueId);
      if (!mountedRef.current) {
        return;
      }
      conflictCountRef.current = status.openConflicts;
      setConflictCount(status.openConflicts);
      if (status.lastSyncAt) {
        setLastSyncAt(status.lastSyncAt);
      }
      const online = typeof navigator === "undefined" || navigator.onLine !== false;
      setSyncState((current) => {
        if (current === "offline" && !online) {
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
      if (!mountedRef.current) {
        return;
      }
      if (error instanceof HostApiError) {
        if (error.status === 401) {
          if (!lastUnauthorizedRef.current) {
            lastUnauthorizedRef.current = true;
            unauthorizedRef.current();
          }
        } else if (isNetworkError(error)) {
          setSyncState("offline");
        }
      }
    }
  }, [token, venueId]);

  const scheduleRefresh = useCallback((): void => {
    if (refreshTimerRef.current) {
      return;
    }
    refreshTimerRef.current = setTimeout(() => {
      refreshTimerRef.current = null;
      void refreshSnapshot();
    }, 150);
  }, [refreshSnapshot]);

  const setQueueState = useCallback(
    (updater: (current: OrderingQueuedSend[]) => OrderingQueuedSend[]): OrderingQueuedSend[] => {
      const next = updater(queueRef.current);
      queueRef.current = next;
      setQueue(next);
      return next;
    },
    [],
  );

  const setCartsState = useCallback(
    (
      updater: (current: Record<string, OrderingCartLine[]>) => Record<string, OrderingCartLine[]>,
    ): Record<string, OrderingCartLine[]> => {
      const next = updater(cartsRef.current);
      cartsRef.current = next;
      setCarts(next);
      return next;
    },
    [],
  );

  const setSession = useCallback(
    (sessionId: string | null): void => {
      selectedSessionRef.current = sessionId;
      setSelectedSessionId(sessionId);
      if (sessionId) {
        void AsyncStorage.setItem(orderingStorageKeys.session(venueId), sessionId).catch(() => {});
      } else {
        void AsyncStorage.removeItem(orderingStorageKeys.session(venueId)).catch(() => {});
      }
    },
    [venueId],
  );

  const addRecents = useCallback((itemIds: ReadonlyArray<string>): void => {
    if (itemIds.length === 0) {
      return;
    }
    setRecents((current) => recordRecents(current, itemIds));
  }, []);

  const flushQueue = useCallback(async (): Promise<void> => {
    if (flushingRef.current || queueRef.current.length === 0) {
      return;
    }
    flushingRef.current = true;
    if (!sendingRef.current) {
      setSyncState("syncing");
    }
    let networkFailed = false;
    try {
      const entries = [...queueRef.current];
      for (const entry of entries) {
        if (
          !queueRef.current.some((candidate) => candidate.idempotencyKey === entry.idempotencyKey)
        ) {
          continue;
        }
        if (entry.lastError && entry.lastError !== "network") {
          continue;
        }
        const currentSnapshot = snapshotRef.current;
        const table = currentSnapshot?.tables.find(
          (candidate) => candidate.sessionId === entry.sessionId,
        );
        const payloadTable: Pick<OrderingTable, "guestId" | "guestName" | "allergies"> = table ?? {
          guestId: null,
          guestName: null,
          allergies: [],
        };
        const payload = buildSendPayload(entry.sessionId, entry.lines, payloadTable);
        try {
          const result = await sendOrderRequest(token, venueId, payload, entry.idempotencyKey);
          if (!mountedRef.current) {
            return;
          }
          setQueueState((current) => removeQueuedSend(current, entry.idempotencyKey));
          addRecents(result.items.map((item) => item.menuItemId));
        } catch (error) {
          if (!mountedRef.current) {
            return;
          }
          if (error instanceof HostApiError) {
            if (error.status === 401) {
              unauthorizedRef.current();
              return;
            }
            if (isNetworkError(error)) {
              networkFailed = true;
              setQueueState((current) =>
                updateQueuedSend(current, entry.idempotencyKey, {
                  attempts: entry.attempts + 1,
                  lastError: "network",
                }),
              );
              break;
            }
            setQueueState((current) =>
              updateQueuedSend(current, entry.idempotencyKey, {
                attempts: entry.attempts + 1,
                lastError: error.fieldCode ?? error.code,
              }),
            );
          } else {
            setQueueState((current) =>
              updateQueuedSend(current, entry.idempotencyKey, {
                attempts: entry.attempts + 1,
                lastError: "internal",
              }),
            );
          }
        }
      }
      if (!networkFailed && mountedRef.current) {
        await refreshSyncStatus();
      }
    } finally {
      flushingRef.current = false;
      if (mountedRef.current) {
        if (networkFailed) {
          setSyncState("offline");
        } else if (conflictCountRef.current > 0) {
          setSyncState("conflict");
        } else if (!sendingRef.current) {
          setSyncState("online");
        }
      }
    }
  }, [addRecents, refreshSyncStatus, setQueueState, token, venueId]);

  // Storage hydration for the venue: carts per session, offline queue, favorites/recents, last table.
  useEffect(() => {
    let active = true;
    setHydrated(false);
    void (async () => {
      try {
        const [cartsRaw, queueRaw, prefsRaw, sessionRaw] = await Promise.all([
          AsyncStorage.getItem(orderingStorageKeys.carts(venueId)).catch(() => null),
          AsyncStorage.getItem(orderingStorageKeys.queue(venueId)).catch(() => null),
          AsyncStorage.getItem(orderingStorageKeys.prefs(venueId)).catch(() => null),
          AsyncStorage.getItem(orderingStorageKeys.session(venueId)).catch(() => null),
        ]);
        if (!active) {
          return;
        }
        const loadedCarts = parseStoredCarts(cartsRaw);
        const loadedQueue = parseStoredQueue(queueRaw);
        const loadedPrefs = parseStoredPrefs(prefsRaw);
        cartsRef.current = loadedCarts;
        setCarts(loadedCarts);
        queueRef.current = loadedQueue;
        setQueue(loadedQueue);
        setFavorites(loadedPrefs.favorites);
        setRecents(loadedPrefs.recents);
        if (sessionRaw && sessionRaw.trim().length > 0) {
          selectedSessionRef.current = sessionRaw;
          setSelectedSessionId(sessionRaw);
        }
      } finally {
        if (active) {
          setHydrated(true);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [venueId]);

  useEffect(() => {
    if (!hydrated) {
      return;
    }
    void AsyncStorage.setItem(orderingStorageKeys.carts(venueId), JSON.stringify(carts)).catch(
      () => {},
    );
  }, [carts, hydrated, venueId]);

  useEffect(() => {
    if (!hydrated) {
      return;
    }
    void AsyncStorage.setItem(orderingStorageKeys.queue(venueId), JSON.stringify(queue)).catch(
      () => {},
    );
  }, [hydrated, queue, venueId]);

  useEffect(() => {
    if (!hydrated) {
      return;
    }
    void AsyncStorage.setItem(
      orderingStorageKeys.prefs(venueId),
      JSON.stringify({ favorites, recents }),
    ).catch(() => {});
  }, [favorites, hydrated, recents, venueId]);

  // Initial snapshot + periodic refresh while the socket is down.
  useEffect(() => {
    let active = true;
    snapshotRef.current = null;
    setSnapshot(null);
    setSnapshotLoading(true);
    setLoadError(null);
    setSyncState("syncing");
    setPresence([]);
    void (async () => {
      const raw = await AsyncStorage.getItem(orderingStorageKeys.snapshot(venueId)).catch(
        () => null,
      );
      if (!active) {
        return;
      }
      const cached = parseCachedOrderingSnapshot(raw);
      if (cached) {
        snapshotRef.current = cached;
        setSnapshot(cached);
        setSnapshotLoading(false);
        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          setSyncState("offline");
        }
      }
      if (typeof navigator === "undefined" || navigator.onLine !== false) {
        await refreshSnapshot();
      } else if (!cached) {
        setSnapshotLoading(false);
      }
      if (active) {
        void refreshSyncStatus();
      }
    })();
    return () => {
      active = false;
    };
  }, [refreshSnapshot, refreshSyncStatus, venueId]);

  // Realtime socket: refresh on ordering/menu/guest/86 events and flush queued sends on reconnect.
  useEffect(() => {
    const socket = connectVenueRealtime({ token, venueId, surface: "server" });
    socketRef.current = socket;
    const rememberCursor = (eventId: unknown): void => {
      if (typeof eventId === "string" && eventId.length > 0) {
        socket.auth = { token, venueId, surface: "server", lastEventId: eventId };
      }
    };
    const handleDomainEvent = (payload: unknown): void => {
      if (isRecord(payload)) {
        rememberCursor(payload.id);
      }
      scheduleRefresh();
      if (queueRef.current.length > 0) {
        void flushQueue();
      }
    };
    socket.on("connect", () => {
      if (mountedRef.current) {
        setSyncState(
          sendingRef.current || flushingRef.current
            ? "syncing"
            : conflictCountRef.current > 0
              ? "conflict"
              : "online",
        );
        if (Object.keys(presencePatchRef.current).length > 0) {
          socket.emit("presence.update", presencePatchRef.current);
        }
      }
      scheduleRefresh();
      void flushQueue();
      void refreshSyncStatus();
    });
    socket.on("disconnect", () => {
      if (mountedRef.current) {
        setSyncState("offline");
      }
    });
    socket.on("connect_error", () => {
      if (mountedRef.current) {
        setSyncState("offline");
      }
    });
    socket.on("realtime.replay", (payload: unknown) => {
      if (isRecord(payload)) {
        rememberCursor(payload.lastEventId);
      }
      scheduleRefresh();
    });
    socket.on("realtime.ready", (payload: unknown) => {
      if (isRecord(payload)) {
        rememberCursor(payload.headEventId);
        if (isRecord(payload.presence) && Array.isArray(payload.presence.viewers)) {
          setPresence(payload.presence.viewers as RealtimePresenceViewer[]);
        }
      }
      scheduleRefresh();
      void flushQueue();
      void refreshSyncStatus();
    });
    socket.on("presence.updated", (payload: unknown) => {
      if (isRecord(payload) && Array.isArray(payload.viewers)) {
        setPresence(payload.viewers as RealtimePresenceViewer[]);
      }
    });
    for (const eventName of ORDERING_REALTIME_EVENTS) {
      socket.on(eventName, handleDomainEvent);
    }

    const handleOnline = (): void => {
      scheduleRefresh();
      void flushQueue();
      void refreshSyncStatus();
    };
    const handleOffline = (): void => {
      if (mountedRef.current) {
        setSyncState("offline");
      }
    };
    if (typeof window !== "undefined") {
      window.addEventListener("online", handleOnline);
      window.addEventListener("offline", handleOffline);
    }
    const fallbackTimer = setInterval(() => {
      if (!socket.connected) {
        void refreshSnapshot();
        void refreshSyncStatus();
      }
    }, 10_000);
    const queueTimer = setInterval(() => {
      if (queueRef.current.length > 0 && !flushingRef.current) {
        void flushQueue();
      }
    }, 6_000);
    const syncStatusTimer = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        return;
      }
      void refreshSyncStatus();
    }, 15_000);

    return () => {
      clearInterval(fallbackTimer);
      clearInterval(queueTimer);
      clearInterval(syncStatusTimer);
      if (refreshTimerRef.current) {
        clearTimeout(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }
      if (typeof window !== "undefined") {
        window.removeEventListener("online", handleOnline);
        window.removeEventListener("offline", handleOffline);
      }
      socket.removeAllListeners();
      socket.disconnect();
      if (socketRef.current === socket) {
        socketRef.current = null;
      }
    };
  }, [flushQueue, refreshSnapshot, refreshSyncStatus, scheduleRefresh, token, venueId]);

  // Drop a restored session if the table closed since the last visit.
  useEffect(() => {
    if (!snapshot) {
      return;
    }
    const current = selectedSessionRef.current;
    if (current && !snapshot.tables.some((table) => table.sessionId === current)) {
      setSession(null);
    }
  }, [setSession, snapshot]);

  const updatePresence = useCallback((patch: OrderingPresenceUpdate): void => {
    presencePatchRef.current = { ...presencePatchRef.current, ...patch };
    const socket = socketRef.current;
    if (socket?.connected) {
      socket.emit("presence.update", presencePatchRef.current);
    }
  }, []);

  const selectSession = useCallback(
    (sessionId: string): void => {
      setSession(sessionId);
    },
    [setSession],
  );

  const backToTables = useCallback((): void => {
    setSession(null);
  }, [setSession]);

  const selectedTable = useMemo(
    () =>
      selectedSessionId && snapshot
        ? (snapshot.tables.find((table) => table.sessionId === selectedSessionId) ?? null)
        : null,
    [selectedSessionId, snapshot],
  );

  const cart = selectedSessionId ? (carts[selectedSessionId] ?? []) : [];
  const sessionQueue = useMemo(
    () => queuedEntriesForSession(queue, selectedSessionId),
    [queue, selectedSessionId],
  );
  const summary = useMemo(() => cartSummary(cart), [cart]);
  const pendingSummary = useMemo(() => queuedPendingSummary(sessionQueue), [sessionQueue]);

  const toggleFavoriteItem = useCallback((itemId: string): void => {
    setFavorites((current) => toggleFavorite(current, itemId));
  }, []);

  const addLine = useCallback<UseOrderingResult["addLine"]>(
    (item, input) => {
      const sessionId = selectedSessionRef.current;
      if (!sessionId) {
        return null;
      }
      const line = buildCartLine({
        item,
        selectedOptionIds: input.selectedOptionIds,
        seat: input.seat,
        course: input.course,
        qty: input.qty,
        notes: input.notes ?? "",
        held: input.held === true,
        allergenAcknowledgement: input.allergenAcknowledgement ?? null,
      });
      setCartsState((current) => ({
        ...current,
        [sessionId]: addCartLine(current[sessionId] ?? [], line),
      }));
      return line;
    },
    [setCartsState],
  );

  const editLine = useCallback<UseOrderingResult["editLine"]>(
    (item, lineId, input) => {
      const sessionId = selectedSessionRef.current;
      if (!sessionId) {
        return null;
      }
      const nextLine = buildCartLine({
        id: lineId,
        item,
        selectedOptionIds: input.selectedOptionIds,
        seat: input.seat,
        course: input.course,
        qty: input.qty,
        notes: input.notes ?? "",
        held: input.held === true,
        allergenAcknowledgement: input.allergenAcknowledgement ?? null,
      });
      setCartsState((current) => ({
        ...current,
        [sessionId]: replaceCartLine(current[sessionId] ?? [], lineId, nextLine),
      }));
      return nextLine;
    },
    [setCartsState],
  );

  const patchLine = useCallback<UseOrderingResult["patchLine"]>(
    (lineId, patch) => {
      const sessionId = selectedSessionRef.current;
      if (!sessionId) {
        return;
      }
      setCartsState((current) => ({
        ...current,
        [sessionId]: patchCartLine(current[sessionId] ?? [], lineId, patch),
      }));
    },
    [setCartsState],
  );

  const removeLine = useCallback(
    (lineId: string): void => {
      const sessionId = selectedSessionRef.current;
      if (!sessionId) {
        return;
      }
      setCartsState((current) => ({
        ...current,
        [sessionId]: removeCartLine(current[sessionId] ?? [], lineId),
      }));
    },
    [setCartsState],
  );

  const cancelQueued = useCallback(
    (idempotencyKey: string): void => {
      const entry = queueRef.current.find(
        (candidate) => candidate.idempotencyKey === idempotencyKey,
      );
      if (!entry) {
        return;
      }
      setQueueState((current) => removeQueuedSend(current, idempotencyKey));
      setCartsState((current) => ({
        ...current,
        [entry.sessionId]: [...(current[entry.sessionId] ?? []), ...entry.lines],
      }));
    },
    [setCartsState, setQueueState],
  );

  const sendCart = useCallback(async (): Promise<SendCartOutcome> => {
    const sessionId = selectedSessionRef.current;
    const currentSnapshot = snapshotRef.current;
    if (!sessionId || !currentSnapshot) {
      return { status: "invalid", issueCode: null };
    }
    if (sendingRef.current) {
      return { status: "invalid", issueCode: null };
    }
    const table = currentSnapshot.tables.find((candidate) => candidate.sessionId === sessionId);
    if (!table) {
      return { status: "invalid", issueCode: null };
    }
    const lines = cartsRef.current[sessionId] ?? [];
    const issues = cartLineIssues(lines, currentSnapshot, table);
    if (!canSendCart(lines, issues)) {
      const firstIssue = issues.values().next().value;
      return { status: "invalid", issueCode: firstIssue?.code ?? null };
    }
    const sendable = lines.filter((line) => !line.held);
    const kept = lines.filter((line) => line.held);
    if (sendable.length === 0) {
      return { status: "invalid", issueCode: null };
    }
    const idempotencyKey = createIdempotencyKey();
    const payload = buildSendPayload(sessionId, lines, table);

    // Optimistic removal from the cart; the held lines stay for later courses.
    setCartsState((current) => {
      const remaining = kept;
      const next = { ...current };
      if (remaining.length > 0) {
        next[sessionId] = remaining;
      } else {
        delete next[sessionId];
      }
      return next;
    });

    sendingRef.current = true;
    setSending(true);
    setSyncState("syncing");
    try {
      const result = await sendOrderRequest(token, venueId, payload, idempotencyKey);
      if (!mountedRef.current) {
        return { status: "sent", result, lines: sendable, sessionId };
      }
      addRecents(result.items.map((item) => item.menuItemId));
      setSyncState(conflictCountRef.current > 0 ? "conflict" : "online");
      return { status: "sent", result, lines: sendable, sessionId };
    } catch (error) {
      if (!mountedRef.current) {
        return {
          status: "error",
          error:
            error instanceof HostApiError
              ? error
              : new HostApiError({ status: 0, code: "internal", detail: "Send failed." }),
          lines: sendable,
          sessionId,
        };
      }
      if (error instanceof HostApiError && isNetworkError(error)) {
        const entry = createQueuedSend({
          idempotencyKey,
          sessionId,
          tableLabel: table.tableLabel,
          lines: sendable,
          lastError: "network",
        });
        setQueueState((current) => enqueueQueuedSend(current, entry));
        setSyncState("offline");
        return { status: "queued", entry, lines: sendable, sessionId };
      }
      // Restore the original cart when the API rejects a validation/conflict/401 error.
      setCartsState((current) => ({ ...current, [sessionId]: lines }));
      const apiError =
        error instanceof HostApiError
          ? error
          : new HostApiError({ status: 0, code: "internal", detail: "Send failed." });
      if (apiError.status === 401) {
        unauthorizedRef.current();
      } else if (
        apiError.fieldCode === "item_86" ||
        apiError.fieldCode === "item_unavailable" ||
        apiError.fieldCode === "allergen_confirmation_required" ||
        apiError.fieldCode === "manager_approval_required"
      ) {
        void refreshSnapshot();
      }
      setSyncState(conflictCountRef.current > 0 ? "conflict" : "online");
      return { status: "error", error: apiError, lines: sendable, sessionId };
    } finally {
      sendingRef.current = false;
      if (mountedRef.current) {
        setSending(false);
      }
    }
  }, [addRecents, refreshSnapshot, setCartsState, setQueueState, token, venueId]);

  const retryQueued = useCallback(async (): Promise<void> => {
    setQueueState((current) => current.map((entry) => ({ ...entry, lastError: null })));
    await flushQueue();
    await refreshSyncStatus();
  }, [flushQueue, refreshSyncStatus, setQueueState]);

  const undoLastSend = useCallback<UseOrderingResult["undoLastSend"]>(
    async (input) => {
      try {
        await undoOrderSendRequest(token, venueId, input.sendId, "Annulé depuis le toast");
        if (mountedRef.current) {
          setCartsState((current) => ({
            ...current,
            [input.sessionId]: [...(current[input.sessionId] ?? []), ...input.lines],
          }));
        }
        return { ok: true, error: null };
      } catch (error) {
        const apiError =
          error instanceof HostApiError
            ? error
            : new HostApiError({ status: 0, code: "internal", detail: "Undo failed." });
        if (apiError.status === 401) {
          unauthorizedRef.current();
        }
        return { ok: false, error: apiError };
      }
    },
    [setCartsState, token, venueId],
  );

  return {
    snapshot,
    loading: snapshotLoading || !hydrated,
    loadError,
    syncState,
    conflictCount,
    lastSyncAt,
    presence,
    updatePresence,
    refresh: async () => {
      await flushQueue();
      await refreshSnapshot();
      await refreshSyncStatus();
    },
    selectedSessionId,
    selectedTable,
    selectSession,
    backToTables,
    cart,
    queue,
    sessionQueue,
    pendingSummary,
    summary,
    favorites,
    recents,
    toggleFavoriteItem,
    addLine,
    editLine,
    patchLine,
    removeLine,
    sending,
    sendCart,
    retryQueued,
    cancelQueued,
    undoLastSend,
  };
}
