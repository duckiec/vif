import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  blockHostTable,
  callHostWaitlist,
  fetchHostBoard,
  HostApiError,
  hostBoardEventsUrl,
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
}

export function useHostBoard(options: UseHostBoardOptions): UseHostBoardResult {
  const { token, venueId, serviceDate, onUnauthorized } = options;
  const [snapshot, setSnapshot] = useState<HostBoardSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<HostBoardError | null>(null);
  const [syncState, setSyncState] = useState<SyncState>("syncing");
  const [clockNow, setClockNow] = useState<number>(() => Date.now());
  const [pendingCount, setPendingCount] = useState(0);

  const snapshotRef = useRef<HostBoardSnapshot | null>(null);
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

  useEffect(() => {
    setSnapshot(null);
    snapshotRef.current = null;
    appliedSeqRef.current = 0;
    setLoading(true);
    setLoadError(null);
    setSyncState("syncing");
    void refreshSnapshot(true);

    const pollTimer = setInterval(() => {
      if (pendingRef.current > 0) {
        return;
      }
      void refreshSnapshot(false);
    }, 1_000);
    const clockTimer = setInterval(() => {
      setClockNow(Date.now() + clockOffsetRef.current);
    }, 15_000);

    let streamController: AbortController | null = null;
    let streamStopped = false;
    const connectStream = async (): Promise<void> => {
      if (typeof fetch !== "function" || typeof TextDecoder === "undefined") {
        return;
      }
      streamController = new AbortController();
      try {
        const response = await fetch(hostBoardEventsUrl(venueId), {
          headers: {
            accept: "text/event-stream",
            authorization: `Bearer ${token}`,
          },
          cache: "no-store",
          signal: streamController.signal,
        });
        const body = response.body;
        if (!response.ok || !body || typeof body.getReader !== "function") {
          return;
        }
        const reader = body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (!streamStopped) {
          const chunk = await reader.read();
          if (chunk.done) {
            break;
          }
          buffer += decoder.decode(chunk.value, { stream: true });
          const events = buffer.split("\n\n");
          buffer = events.pop() ?? "";
          for (const event of events) {
            if (event.includes("event: host_board.updated")) {
              void refreshSnapshot(false);
            }
          }
        }
      } catch {
        // SSE unavailable or interrupted: the 1 s poll keeps devices in sync.
      }
    };
    void connectStream();

    return () => {
      streamStopped = true;
      streamController?.abort();
      clearInterval(pollTimer);
      clearInterval(clockTimer);
    };
  }, [refreshSnapshot, token, venueId]);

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
  };
}
