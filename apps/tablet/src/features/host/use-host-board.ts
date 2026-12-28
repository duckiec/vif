import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { connectVenueRealtime, type RealtimePresenceViewer } from "../realtime/client";
import { fetchTabletSyncStatus, pushTabletSync, retryTabletSync } from "../sync/api";
import {
  createHostOfflineSeatOp,
  deriveTabletSyncState,
  enqueueHostOfflineSeat,
  type HostOfflineSeatOp,
  hostSeatOutboxKey,
  hostSnapshotCacheKey,
  parseCachedHostBoardSnapshot,
  parseStoredHostOutbox,
  removeHostOfflineSeat,
  seatSyncEntryFromOp,
  type TabletSyncState,
  updateHostOfflineSeat,
} from "../sync/model";
import {
  blockHostTable,
  callHostWaitlist,
  fetchHostBoard,
  HostApiError,
  isNetworkError,
  mergeHostTables,
  noShowHostReservation,
  patchHostReservation,
  seatHostParty,
  transferHostTable,
} from "./api";
import {
  applyOptimisticBlock,
  applyOptimisticMerge,
  applyOptimisticSeat,
  applyOptimisticTransfer,
  liveSnapshotTimers,
} from "./model";
import type { HostBoardSnapshot, HostBoardTable } from "./types";

export type SyncState = TabletSyncState;

/** Domain events that invalidate the host board snapshot. */
const HOST_BOARD_REALTIME_EVENTS = [
  "host_board.updated",
  "floor.published",
  "table.session.opened",
  "table.session.closed",
  "table.state.changed",
  "reservation.created",
  "reservation.seated",
  "reservation.moved",
  "reservation.cancelled",
  "reservation.no_show",
  "waitlist.created",
  "waitlist.called",
  "waitlist.seated",
  "guest.updated",
  "guest.merged",
  "sync.conflict",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function browserOnline(): boolean {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}

function findBoardTable(board: HostBoardSnapshot, tableId: string): HostBoardTable | null {
  for (const floor of board.floors) {
    const table = floor.tables.find((candidate) => candidate.id === tableId);
    if (table) {
      return table;
    }
  }
  return null;
}

export interface HostPresenceUpdate {
  surface?: string;
  tableId?: string | null;
  editing?: boolean;
}

export interface HostBoardError {
  code: string;
  fieldCode: string | null;
  status: number;
  detail: string;
}

export interface MutationOutcome {
  ok: boolean;
  error: HostBoardError | null;
}

function toBoardError(error: unknown): HostBoardError {
  if (error instanceof HostApiError) {
    return {
      code: error.code,
      fieldCode: error.fieldCode,
      status: error.status,
      detail: error.detail,
    };
  }
  return { code: "internal", fieldCode: null, status: 0, detail: "Unexpected host board error." };
}

function offlineBlockedOutcome(): MutationOutcome {
  return {
    ok: false,
    error: {
      code: "offline_blocked",
      fieldCode: null,
      status: 0,
      detail: "This server-authoritative action requires a connection.",
    },
  };
}

interface UseHostBoardOptions {
  token: string;
  venueId: string;
  serviceDate?: string;
  onUnauthorized: () => void;
}

export interface UseHostBoardResult {
  board: HostBoardSnapshot | null;
  loading: boolean;
  loadError: HostBoardError | null;
  syncState: SyncState;
  nowMs: number;
  pending: boolean;
  pendingCount: number;
  conflictCount: number;
  lastSyncAt: string | null;
  refresh: () => Promise<void>;
  performSeat: (input: {
    tableId: string;
    covers: number;
    serverId?: string | null;
    reservationId?: string | null;
    waitlistEntryId?: string | null;
  }) => Promise<MutationOutcome>;
  performTransfer: (fromTableId: string, toTableId: string) => Promise<MutationOutcome>;
  performMerge: (sourceTableId: string, targetTableId: string) => Promise<MutationOutcome>;
  performBlock: (tableId: string, blocked: boolean, reason?: string) => Promise<MutationOutcome>;
  performMoveReservation: (reservationId: string, startAt: string) => Promise<MutationOutcome>;
  performCancelReservation: (reservationId: string, reason?: string) => Promise<MutationOutcome>;
  performNoShowReservation: (reservationId: string) => Promise<MutationOutcome>;
  performCallWaitlist: (waitlistId: string) => Promise<MutationOutcome>;
  presence: RealtimePresenceViewer[];
  updatePresence: (patch: HostPresenceUpdate) => void;
}

export function useHostBoard(options: UseHostBoardOptions): UseHostBoardResult {
  const { token, venueId, serviceDate, onUnauthorized } = options;
  const [snapshot, setSnapshot] = useState<HostBoardSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<HostBoardError | null>(null);
  const [syncState, setSyncState] = useState<SyncState>("syncing");
  const [clockNow, setClockNow] = useState<number>(() => Date.now());
  const [inFlightCount, setInFlightCount] = useState(0);
  const [queuedCount, setQueuedCount] = useState(0);
  const [conflictCount, setConflictCount] = useState(0);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [presence, setPresence] = useState<RealtimePresenceViewer[]>([]);

  const snapshotRef = useRef<HostBoardSnapshot | null>(null);
  const socketRef = useRef<ReturnType<typeof connectVenueRealtime> | null>(null);
  const clockOffsetRef = useRef(0);
  const requestSeqRef = useRef(0);
  const appliedSeqRef = useRef(0);
  const pendingRef = useRef(0);
  const outboxRef = useRef<HostOfflineSeatOp[]>([]);
  const flushingRef = useRef(false);
  const conflictCountRef = useRef(0);
  const unauthorizedRef = useRef(onUnauthorized);
  const serviceDateRef = useRef(serviceDate);
  const mountedRef = useRef(true);
  const lastUnauthorizedRef = useRef(false);

  unauthorizedRef.current = onUnauthorized;
  serviceDateRef.current = serviceDate;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const persistSnapshot = useCallback(
    (next: HostBoardSnapshot | null): void => {
      if (!next) {
        return;
      }
      void AsyncStorage.setItem(hostSnapshotCacheKey(venueId), JSON.stringify(next)).catch(
        () => {},
      );
    },
    [venueId],
  );

  const persistOutbox = useCallback(
    (next: HostOfflineSeatOp[]): void => {
      outboxRef.current = next;
      if (mountedRef.current) {
        setQueuedCount(next.length);
      }
      void AsyncStorage.setItem(hostSeatOutboxKey(venueId), JSON.stringify(next)).catch(() => {});
    },
    [venueId],
  );

  const applySnapshot = useCallback(
    (next: HostBoardSnapshot): void => {
      snapshotRef.current = next;
      setSnapshot(next);
      persistSnapshot(next);
      const serverMs = Date.parse(next.serverTime);
      if (Number.isFinite(serverMs)) {
        clockOffsetRef.current = serverMs - Date.now();
        setClockNow(Date.now() + clockOffsetRef.current);
      }
      setLastSyncAt(next.serverTime);
      setLoadError(null);
      setLoading(false);
      lastUnauthorizedRef.current = false;
    },
    [persistSnapshot],
  );

  const computeOnlineState = useCallback((): SyncState => {
    return deriveTabletSyncState({
      online: true,
      syncing: pendingRef.current > 0 || flushingRef.current,
      pendingCount: outboxRef.current.length,
      conflictCount: conflictCountRef.current,
    });
  }, []);

  const updateConflictCount = useCallback((count: number): void => {
    const safe = Math.max(0, Math.floor(count));
    conflictCountRef.current = safe;
    if (mountedRef.current) {
      setConflictCount(safe);
    }
  }, []);

  const refreshSnapshot = useCallback(
    async (force = false): Promise<HostBoardSnapshot | null> => {
      if (!force && (pendingRef.current > 0 || outboxRef.current.length > 0)) {
        return null;
      }
      const seq = requestSeqRef.current + 1;
      requestSeqRef.current = seq;
      try {
        const next = await fetchHostBoard(token, venueId, serviceDateRef.current);
        if (!mountedRef.current || seq < appliedSeqRef.current) {
          return null;
        }
        appliedSeqRef.current = seq;
        applySnapshot(next);
        if (browserOnline() && !flushingRef.current) {
          setSyncState(computeOnlineState());
        }
        return next;
      } catch (error) {
        if (!mountedRef.current) {
          return null;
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
          setLoadError(toBoardError(error));
        } else {
          setLoadError(toBoardError(error));
        }
        setLoading(false);
        return null;
      }
    },
    [applySnapshot, computeOnlineState, token, venueId],
  );

  const refreshSyncStatus = useCallback(async (): Promise<void> => {
    try {
      const status = await fetchTabletSyncStatus(token, venueId);
      if (!mountedRef.current) {
        return;
      }
      updateConflictCount(status.openConflicts);
      if (status.lastSyncAt) {
        setLastSyncAt(status.lastSyncAt);
      }
      if (browserOnline() && !flushingRef.current) {
        setSyncState(computeOnlineState());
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
          return;
        }
        if (isNetworkError(error)) {
          setSyncState("offline");
        }
      }
    }
  }, [computeOnlineState, token, updateConflictCount, venueId]);

  const flushOutbox = useCallback(async (): Promise<void> => {
    if (flushingRef.current || outboxRef.current.length === 0) {
      return;
    }
    if (!browserOnline()) {
      setSyncState("offline");
      return;
    }
    flushingRef.current = true;
    if (mountedRef.current) {
      setSyncState("syncing");
    }
    let networkFailed = false;
    let conflictsAdded = 0;
    let changed = false;
    try {
      const entries = outboxRef.current.map(seatSyncEntryFromOp);
      const response = await pushTabletSync(token, venueId, entries, "tablet-host");
      let remaining = [...outboxRef.current];
      for (const result of response.results) {
        const existing = remaining.find(
          (candidate) => candidate.idempotencyKey === result.idempotencyKey,
        );
        if (!existing) {
          continue;
        }
        changed = true;
        if (result.status === "applied" || result.status === "duplicate") {
          remaining = removeHostOfflineSeat(remaining, result.idempotencyKey);
        } else if (result.status === "conflict") {
          remaining = removeHostOfflineSeat(remaining, result.idempotencyKey);
          conflictsAdded += 1;
        } else if (result.status === "rejected" || result.status === "blocked") {
          remaining = removeHostOfflineSeat(remaining, result.idempotencyKey);
        } else {
          remaining = updateHostOfflineSeat(remaining, result.idempotencyKey, {
            attempts: result.attempts ?? existing.attempts + 1,
            lastError: result.code ?? "sync_failed",
          });
        }
      }
      persistOutbox(remaining);
      if (conflictsAdded > 0 || response.openConflicts > 0) {
        updateConflictCount(
          Math.max(conflictCountRef.current + conflictsAdded, response.openConflicts),
        );
      }
      if (changed) {
        await refreshSnapshot(true);
      }
    } catch (error) {
      if (error instanceof HostApiError) {
        if (error.status === 401) {
          if (!lastUnauthorizedRef.current) {
            lastUnauthorizedRef.current = true;
            unauthorizedRef.current();
          }
          return;
        }
        if (isNetworkError(error)) {
          networkFailed = true;
        }
      }
    } finally {
      flushingRef.current = false;
      if (mountedRef.current) {
        if (networkFailed) {
          setSyncState("offline");
        } else {
          setSyncState(computeOnlineState());
        }
      }
    }
  }, [computeOnlineState, persistOutbox, refreshSnapshot, token, updateConflictCount, venueId]);

  const syncNow = useCallback(async (): Promise<void> => {
    if (!browserOnline()) {
      setSyncState("offline");
      return;
    }
    try {
      await retryTabletSync(token, venueId);
    } catch {
      // Manual retry still flushes the local outbox and refreshes status.
    }
    await flushOutbox();
    await refreshSnapshot(true);
    await refreshSyncStatus();
  }, [flushOutbox, refreshSnapshot, refreshSyncStatus, token, venueId]);

  const applyPresence = useCallback((snapshotPayload: unknown): void => {
    if (!isRecord(snapshotPayload) || !Array.isArray(snapshotPayload.viewers)) {
      return;
    }
    setPresence(snapshotPayload.viewers as RealtimePresenceViewer[]);
  }, []);

  const updatePresence = useCallback((patch: HostPresenceUpdate): void => {
    const socket = socketRef.current;
    if (!socket?.connected) {
      return;
    }
    socket.emit("presence.update", patch);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setSnapshot(null);
    snapshotRef.current = null;
    appliedSeqRef.current = 0;
    pendingRef.current = 0;
    outboxRef.current = [];
    setInFlightCount(0);
    setQueuedCount(0);
    updateConflictCount(0);
    setLoading(true);
    setLoadError(null);
    setSyncState("syncing");
    setPresence([]);

    void (async () => {
      try {
        const [snapshotRaw, outboxRaw] = await Promise.all([
          AsyncStorage.getItem(hostSnapshotCacheKey(venueId)).catch(() => null),
          AsyncStorage.getItem(hostSeatOutboxKey(venueId)).catch(() => null),
        ]);
        if (cancelled) {
          return;
        }
        const cached = parseCachedHostBoardSnapshot(snapshotRaw);
        if (cached && !snapshotRef.current) {
          snapshotRef.current = cached;
          setSnapshot(liveSnapshotTimers(cached, Date.now()));
          setLoading(false);
        }
        const storedOps = parseStoredHostOutbox(outboxRaw);
        outboxRef.current = storedOps;
        setQueuedCount(storedOps.length);
        if (!browserOnline()) {
          setSyncState("offline");
        } else {
          if (storedOps.length > 0) {
            void flushOutbox();
          }
          void refreshSyncStatus();
          void refreshSnapshot(true);
        }
      } catch {
        if (!cancelled && browserOnline()) {
          void refreshSnapshot(true);
        }
      }
    })();

    const clockTimer = setInterval(() => {
      setClockNow(Date.now() + clockOffsetRef.current);
    }, 15_000);
    // Safety net only while the socket is down; live updates arrive via Socket.IO.
    const fallbackTimer = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        return;
      }
      if (socketRef.current?.connected) {
        return;
      }
      if (pendingRef.current > 0) {
        return;
      }
      if (outboxRef.current.length > 0 && browserOnline()) {
        void flushOutbox();
        return;
      }
      if (!browserOnline()) {
        return;
      }
      void refreshSnapshot(false);
      void refreshSyncStatus();
    }, 10_000);
    const queueTimer = setInterval(() => {
      if (outboxRef.current.length > 0 && browserOnline() && !flushingRef.current) {
        void flushOutbox();
      }
    }, 6_000);

    const socket = connectVenueRealtime({ token, venueId, surface: "host_board" });
    socketRef.current = socket;
    const rememberCursor = (eventId: unknown): void => {
      if (typeof eventId !== "string" || eventId.length === 0) {
        return;
      }
      socket.auth = { token, venueId, surface: "host_board", lastEventId: eventId };
    };
    const refreshOnEvent = (): void => {
      if (pendingRef.current > 0) {
        return;
      }
      void refreshSnapshot(false);
      void refreshSyncStatus();
    };
    const handleDomainEvent = (payload: unknown): void => {
      if (isRecord(payload)) {
        rememberCursor(payload.id);
      }
      refreshOnEvent();
    };

    socket.on("connect", () => {
      if (mountedRef.current) {
        setSyncState((current) => (current === "offline" ? "syncing" : current));
      }
      void flushOutbox();
      void refreshSyncStatus();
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
        applyPresence(payload.presence);
      }
      refreshOnEvent();
      void flushOutbox();
    });
    socket.on("presence.updated", (payload: unknown) => {
      applyPresence(payload);
    });
    for (const eventName of HOST_BOARD_REALTIME_EVENTS) {
      socket.on(eventName, handleDomainEvent);
    }
    socket.on("disconnect", () => {
      if (mountedRef.current) {
        setSyncState("offline");
      }
    });
    socket.on("connect_error", () => {
      if (mountedRef.current && pendingRef.current === 0) {
        setSyncState("offline");
      }
    });

    const handleOnline = (): void => {
      if (cancelled) {
        return;
      }
      setSyncState("syncing");
      void flushOutbox();
      void refreshSnapshot(true);
      void refreshSyncStatus();
    };
    const handleOffline = (): void => {
      if (!cancelled) {
        setSyncState("offline");
      }
    };
    if (typeof window !== "undefined") {
      window.addEventListener("online", handleOnline);
      window.addEventListener("offline", handleOffline);
    }

    return () => {
      cancelled = true;
      clearInterval(clockTimer);
      clearInterval(fallbackTimer);
      clearInterval(queueTimer);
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
  }, [
    applyPresence,
    flushOutbox,
    refreshSnapshot,
    refreshSyncStatus,
    token,
    updateConflictCount,
    venueId,
  ]);

  const runMutation = useCallback(
    async (
      optimistic: (current: HostBoardSnapshot) => HostBoardSnapshot,
      request: () => Promise<unknown>,
      options: { offlineBlocked?: boolean } = {},
    ): Promise<MutationOutcome> => {
      if (!browserOnline() && options.offlineBlocked) {
        return offlineBlockedOutcome();
      }
      const previous = snapshotRef.current;
      if (previous) {
        const optimisticBoard = optimistic(previous);
        snapshotRef.current = optimisticBoard;
        setSnapshot(optimisticBoard);
        persistSnapshot(optimisticBoard);
      }
      pendingRef.current += 1;
      setInFlightCount(pendingRef.current);
      setSyncState(conflictCountRef.current > 0 ? "conflict" : "syncing");
      let networkFailed = false;
      try {
        await request();
        await refreshSnapshot(true);
        return { ok: true, error: null };
      } catch (error) {
        const boardError = toBoardError(error);
        networkFailed = isNetworkError(error);
        const reconciled = await refreshSnapshot(true);
        if (!reconciled && previous) {
          snapshotRef.current = previous;
          setSnapshot(previous);
          persistSnapshot(previous);
        }
        if (networkFailed) {
          setSyncState("offline");
          if (options.offlineBlocked) {
            return offlineBlockedOutcome();
          }
        }
        return { ok: false, error: boardError };
      } finally {
        pendingRef.current = Math.max(0, pendingRef.current - 1);
        setInFlightCount(pendingRef.current);
        if (mountedRef.current) {
          if (networkFailed) {
            setSyncState("offline");
          } else {
            setSyncState(computeOnlineState());
          }
        }
      }
    },
    [computeOnlineState, persistSnapshot, refreshSnapshot],
  );

  const performSeat = useCallback(
    async (input: {
      tableId: string;
      covers: number;
      serverId?: string | null;
      reservationId?: string | null;
      waitlistEntryId?: string | null;
    }): Promise<MutationOutcome> => {
      const previous = snapshotRef.current;
      if (!previous) {
        return {
          ok: false,
          error: {
            code: "internal",
            fieldCode: null,
            status: 0,
            detail: "Host board is not ready.",
          },
        };
      }
      const table = findBoardTable(previous, input.tableId);
      const op = createHostOfflineSeatOp({
        tableId: input.tableId,
        tableLabel: table?.label ?? input.tableId,
        covers: input.covers,
        serverId: input.serverId ?? null,
        reservationId: input.reservationId ?? null,
        waitlistEntryId: input.waitlistEntryId ?? null,
      });
      const optimisticBoard = applyOptimisticSeat(previous, {
        tableId: input.tableId,
        covers: input.covers,
        serverId: input.serverId ?? null,
        reservationId: input.reservationId ?? null,
        waitlistEntryId: input.waitlistEntryId ?? null,
      });
      snapshotRef.current = optimisticBoard;
      setSnapshot(optimisticBoard);
      persistSnapshot(optimisticBoard);
      const queued = enqueueHostOfflineSeat(outboxRef.current, op);
      persistOutbox(queued);

      if (!browserOnline()) {
        setSyncState("offline");
        return { ok: true, error: null };
      }

      pendingRef.current += 1;
      setInFlightCount(pendingRef.current);
      setSyncState(conflictCountRef.current > 0 ? "conflict" : "syncing");
      let queuedOffline = false;
      try {
        const body: {
          tableId: string;
          covers: number;
          reservationId?: string;
          waitlistEntryId?: string;
          serverId?: string;
          clientRequestId: string;
        } = {
          tableId: input.tableId,
          covers: input.covers,
          clientRequestId: op.idempotencyKey,
        };
        if (input.reservationId) {
          body.reservationId = input.reservationId;
        }
        if (input.waitlistEntryId) {
          body.waitlistEntryId = input.waitlistEntryId;
        }
        if (input.serverId) {
          body.serverId = input.serverId;
        }
        await seatHostParty(token, venueId, body);
        persistOutbox(removeHostOfflineSeat(outboxRef.current, op.idempotencyKey));
        await refreshSnapshot(true);
        await refreshSyncStatus();
        return { ok: true, error: null };
      } catch (error) {
        if (error instanceof HostApiError && isNetworkError(error)) {
          queuedOffline = true;
          return { ok: true, error: null };
        }
        persistOutbox(removeHostOfflineSeat(outboxRef.current, op.idempotencyKey));
        const boardError = toBoardError(error);
        const reconciled = await refreshSnapshot(true);
        if (!reconciled) {
          snapshotRef.current = previous;
          setSnapshot(previous);
          persistSnapshot(previous);
        }
        return { ok: false, error: boardError };
      } finally {
        pendingRef.current = Math.max(0, pendingRef.current - 1);
        setInFlightCount(pendingRef.current);
        if (mountedRef.current) {
          if (queuedOffline) {
            setSyncState("offline");
          } else {
            setSyncState(computeOnlineState());
          }
        }
      }
    },
    [
      computeOnlineState,
      persistOutbox,
      persistSnapshot,
      refreshSnapshot,
      refreshSyncStatus,
      token,
      venueId,
    ],
  );

  const performTransfer = useCallback(
    (fromTableId: string, toTableId: string): Promise<MutationOutcome> =>
      runMutation(
        (current) => applyOptimisticTransfer(current, fromTableId, toTableId),
        () => transferHostTable(token, venueId, { fromTableId, toTableId }),
      ),
    [runMutation, token, venueId],
  );

  const performMerge = useCallback(
    (sourceTableId: string, targetTableId: string): Promise<MutationOutcome> =>
      runMutation(
        (current) => applyOptimisticMerge(current, sourceTableId, targetTableId),
        () => mergeHostTables(token, venueId, { sourceTableId, targetTableId }),
      ),
    [runMutation, token, venueId],
  );

  const performBlock = useCallback(
    (tableId: string, blocked: boolean, reason?: string): Promise<MutationOutcome> =>
      runMutation(
        (current) => applyOptimisticBlock(current, tableId, blocked, reason ?? null),
        () =>
          blockHostTable(
            token,
            venueId,
            blocked
              ? { tableId, blocked: true, reason: reason ?? "" }
              : { tableId, blocked: false },
          ),
      ),
    [runMutation, token, venueId],
  );

  const performMoveReservation = useCallback(
    (reservationId: string, startAt: string): Promise<MutationOutcome> =>
      runMutation(
        (current) => current,
        () => patchHostReservation(token, venueId, reservationId, { startAt }),
        { offlineBlocked: true },
      ),
    [runMutation, token, venueId],
  );

  const performCancelReservation = useCallback(
    (reservationId: string, reason?: string): Promise<MutationOutcome> =>
      runMutation(
        (current) => current,
        () =>
          patchHostReservation(token, venueId, reservationId, {
            status: "cancelled",
            ...(reason && reason.trim().length > 0 ? { cancelReason: reason.trim() } : {}),
          }),
        { offlineBlocked: true },
      ),
    [runMutation, token, venueId],
  );

  const performNoShowReservation = useCallback(
    (reservationId: string): Promise<MutationOutcome> =>
      runMutation(
        (current) => current,
        () => noShowHostReservation(token, venueId, reservationId),
        { offlineBlocked: true },
      ),
    [runMutation, token, venueId],
  );

  const performCallWaitlist = useCallback(
    (waitlistId: string): Promise<MutationOutcome> =>
      runMutation(
        (current) => current,
        () => callHostWaitlist(token, venueId, waitlistId),
        { offlineBlocked: true },
      ),
    [runMutation, token, venueId],
  );

  const board = useMemo(
    () => (snapshot ? liveSnapshotTimers(snapshot, clockNow) : null),
    [snapshot, clockNow],
  );

  return {
    board,
    loading,
    loadError,
    syncState,
    nowMs: clockNow,
    pending: inFlightCount > 0 || queuedCount > 0,
    pendingCount: queuedCount,
    conflictCount,
    lastSyncAt,
    refresh: syncNow,
    performSeat,
    performTransfer,
    performMerge,
    performBlock,
    performMoveReservation,
    performCancelReservation,
    performNoShowReservation,
    performCallWaitlist,
    presence,
    updatePresence,
  };
}
