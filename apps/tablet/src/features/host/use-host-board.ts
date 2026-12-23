import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { connectVenueRealtime, type RealtimePresenceViewer } from "../realtime/client";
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
import type { HostBoardSnapshot } from "./types";

export type SyncState = "online" | "syncing" | "offline";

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
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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
  const [pendingCount, setPendingCount] = useState(0);
  const [presence, setPresence] = useState<RealtimePresenceViewer[]>([]);

  const snapshotRef = useRef<HostBoardSnapshot | null>(null);
  const socketRef = useRef<ReturnType<typeof connectVenueRealtime> | null>(null);
  const clockOffsetRef = useRef(0);
  const requestSeqRef = useRef(0);
  const appliedSeqRef = useRef(0);
  const pendingRef = useRef(0);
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

  const applySnapshot = useCallback((next: HostBoardSnapshot): void => {
    snapshotRef.current = next;
    setSnapshot(next);
    const serverMs = Date.parse(next.serverTime);
    if (Number.isFinite(serverMs)) {
      clockOffsetRef.current = serverMs - Date.now();
      setClockNow(Date.now() + clockOffsetRef.current);
    }
    setLoadError(null);
    setLoading(false);
    lastUnauthorizedRef.current = false;
  }, []);

  const refreshSnapshot = useCallback(
    async (force = false): Promise<HostBoardSnapshot | null> => {
      if (!force && pendingRef.current > 0) {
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
        if (pendingRef.current === 0) {
          setSyncState("online");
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
    [applySnapshot, token, venueId],
  );

  const applyPresence = useCallback((snapshot: unknown): void => {
    if (!isRecord(snapshot) || !Array.isArray(snapshot.viewers)) {
      return;
    }
    setPresence(snapshot.viewers as RealtimePresenceViewer[]);
  }, []);

  const updatePresence = useCallback((patch: HostPresenceUpdate): void => {
    const socket = socketRef.current;
    if (!socket?.connected) {
      return;
    }
    socket.emit("presence.update", patch);
  }, []);

  useEffect(() => {
    setSnapshot(null);
    snapshotRef.current = null;
    appliedSeqRef.current = 0;
    setLoading(true);
    setLoadError(null);
    setSyncState("syncing");
    setPresence([]);
    void refreshSnapshot(true);

    const clockTimer = setInterval(() => {
      setClockNow(Date.now() + clockOffsetRef.current);
    }, 15_000);
    // Safety net only while the socket is down; live updates arrive via Socket.IO.
    const fallbackTimer = setInterval(() => {
      if (socketRef.current?.connected) {
        return;
      }
      if (pendingRef.current > 0) {
        return;
      }
      void refreshSnapshot(false);
    }, 10_000);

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

    return () => {
      clearInterval(clockTimer);
      clearInterval(fallbackTimer);
      socket.removeAllListeners();
      socket.disconnect();
      if (socketRef.current === socket) {
        socketRef.current = null;
      }
    };
  }, [applyPresence, refreshSnapshot, token, venueId]);

  const runMutation = useCallback(
    async (
      optimistic: (current: HostBoardSnapshot) => HostBoardSnapshot,
      request: () => Promise<unknown>,
    ): Promise<MutationOutcome> => {
      const previous = snapshotRef.current;
      if (previous) {
        const optimisticBoard = optimistic(previous);
        snapshotRef.current = optimisticBoard;
        setSnapshot(optimisticBoard);
      }
      pendingRef.current += 1;
      setPendingCount(pendingRef.current);
      setSyncState("syncing");
      try {
        await request();
        await refreshSnapshot(true);
        return { ok: true, error: null };
      } catch (error) {
        const boardError = toBoardError(error);
        const reconciled = await refreshSnapshot(true);
        if (!reconciled && previous) {
          snapshotRef.current = previous;
          setSnapshot(previous);
        }
        if (isNetworkError(error)) {
          setSyncState("offline");
        }
        return { ok: false, error: boardError };
      } finally {
        pendingRef.current = Math.max(0, pendingRef.current - 1);
        setPendingCount(pendingRef.current);
        if (pendingRef.current === 0) {
          setSyncState((current) => (current === "offline" ? current : "online"));
        }
      }
    },
    [refreshSnapshot],
  );

  const performSeat = useCallback(
    (input: {
      tableId: string;
      covers: number;
      serverId?: string | null;
      reservationId?: string | null;
      waitlistEntryId?: string | null;
    }): Promise<MutationOutcome> =>
      runMutation(
        (current) =>
          applyOptimisticSeat(current, {
            tableId: input.tableId,
            covers: input.covers,
            serverId: input.serverId ?? null,
            reservationId: input.reservationId ?? null,
            waitlistEntryId: input.waitlistEntryId ?? null,
          }),
        () => {
          const body: {
            tableId: string;
            covers: number;
            reservationId?: string;
            waitlistEntryId?: string;
            serverId?: string;
          } = { tableId: input.tableId, covers: input.covers };
          if (input.reservationId) {
            body.reservationId = input.reservationId;
          }
          if (input.waitlistEntryId) {
            body.waitlistEntryId = input.waitlistEntryId;
          }
          if (input.serverId) {
            body.serverId = input.serverId;
          }
          return seatHostParty(token, venueId, body);
        },
      ),
    [runMutation, token, venueId],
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
      ),
    [runMutation, token, venueId],
  );

  const performNoShowReservation = useCallback(
    (reservationId: string): Promise<MutationOutcome> =>
      runMutation(
        (current) => current,
        () => noShowHostReservation(token, venueId, reservationId),
      ),
    [runMutation, token, venueId],
  );

  const performCallWaitlist = useCallback(
    (waitlistId: string): Promise<MutationOutcome> =>
      runMutation(
        (current) => current,
        () => callHostWaitlist(token, venueId, waitlistId),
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
    pending: pendingCount > 0,
    refresh: async () => {
      await refreshSnapshot(true);
    },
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
