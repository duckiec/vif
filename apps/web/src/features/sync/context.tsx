"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useVenueRealtime } from "@/features/realtime/use-venue-realtime";
import {
  fetchSyncConflicts,
  fetchSyncStatus,
  isSyncNetworkError,
  resolveSyncConflict,
  retrySyncOutbox,
} from "./client";
import {
  countLocalPendingOps,
  deriveSyncUiState,
  SYNC_LOCAL_CHANGE_EVENT,
  SYNC_REFRESH_EVENT,
  SYNC_RETRY_EVENT,
  type SyncConflict,
  type SyncConflictResolution,
  type SyncStatus,
  type SyncUiState,
  totalConflictCount,
  totalPendingCount,
} from "./model";

export interface SyncContextValue {
  venueId: string;
  state: SyncUiState;
  online: boolean;
  status: SyncStatus | null;
  conflicts: SyncConflict[];
  conflictCount: number;
  pendingCount: number;
  localPendingCount: number;
  lastSyncAt: string | null;
  serverTime: string | null;
  loading: boolean;
  retrying: boolean;
  resolvingId: string | null;
  canResolve: boolean;
  conflictPanelOpen: boolean;
  openConflictPanel: () => void;
  closeConflictPanel: () => void;
  refresh: () => Promise<void>;
  retry: () => Promise<boolean>;
  resolveConflict: (
    conflictId: string,
    resolution: SyncConflictResolution,
    note?: string,
  ) => Promise<boolean>;
}

const SyncContext = createContext<SyncContextValue | null>(null);

const SYNC_POLL_INTERVAL_MS = 10_000;

function readBrowserOnline(): boolean {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}

export function SyncProvider({
  venueId,
  canResolve,
  children,
}: {
  venueId: string;
  canResolve: boolean;
  children: ReactNode;
}) {
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [conflicts, setConflicts] = useState<SyncConflict[]>([]);
  const [navigatorOnline, setNavigatorOnline] = useState(true);
  const [apiReachable, setApiReachable] = useState(true);
  const [loading, setLoading] = useState(true);
  const [retrying, setRetrying] = useState(false);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [localPendingCount, setLocalPendingCount] = useState(0);
  const [conflictPanelOpen, setConflictPanelOpen] = useState(false);
  const mountedRef = useRef(true);
  const refreshInFlightRef = useRef(false);

  const updateLocalPendingCount = useCallback((): void => {
    try {
      const storage = typeof window !== "undefined" ? window.localStorage : null;
      const count = countLocalPendingOps(venueId, storage);
      if (mountedRef.current) {
        setLocalPendingCount(count);
      }
    } catch {
      if (mountedRef.current) {
        setLocalPendingCount(0);
      }
    }
  }, [venueId]);

  const refresh = useCallback(async (): Promise<void> => {
    if (!venueId) {
      setLoading(false);
      return;
    }
    if (refreshInFlightRef.current) {
      return;
    }
    refreshInFlightRef.current = true;
    try {
      const [nextStatus, nextConflicts] = await Promise.all([
        fetchSyncStatus(venueId),
        fetchSyncConflicts(venueId, "open"),
      ]);
      if (!mountedRef.current) {
        return;
      }
      setStatus(nextStatus);
      setConflicts(nextConflicts.conflicts);
      setApiReachable(true);
      setLoading(false);
      updateLocalPendingCount();
    } catch (error) {
      if (!mountedRef.current) {
        return;
      }
      if (isSyncNetworkError(error)) {
        setApiReachable(false);
      }
      setLoading(false);
    } finally {
      refreshInFlightRef.current = false;
    }
  }, [updateLocalPendingCount, venueId]);

  const retry = useCallback(async (): Promise<boolean> => {
    if (!venueId || retrying) {
      return false;
    }
    setRetrying(true);
    try {
      await retrySyncOutbox(venueId);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent(SYNC_RETRY_EVENT));
      }
      await refresh();
      return true;
    } catch (error) {
      if (isSyncNetworkError(error)) {
        setApiReachable(false);
      }
      return false;
    } finally {
      if (mountedRef.current) {
        setRetrying(false);
      }
    }
  }, [refresh, retrying, venueId]);

  const resolveConflict = useCallback(
    async (
      conflictId: string,
      resolution: SyncConflictResolution,
      note?: string,
    ): Promise<boolean> => {
      if (!venueId || resolvingId) {
        return false;
      }
      setResolvingId(conflictId);
      try {
        await resolveSyncConflict(venueId, conflictId, {
          resolution,
          ...(note?.trim() ? { note: note.trim() } : {}),
        });
        await refresh();
        return true;
      } catch (error) {
        if (isSyncNetworkError(error)) {
          setApiReachable(false);
        }
        return false;
      } finally {
        if (mountedRef.current) {
          setResolvingId(null);
        }
      }
    },
    [refresh, resolvingId, venueId],
  );

  useVenueRealtime({
    venueId,
    surface: "other",
    enabled: Boolean(venueId),
    onEvent: (event) => {
      if (event.type === "sync.conflict") {
        void refresh();
      }
    },
  });

  useEffect(() => {
    mountedRef.current = true;
    setNavigatorOnline(readBrowserOnline());
    if (!venueId) {
      setLoading(false);
      return () => {
        mountedRef.current = false;
      };
    }
    updateLocalPendingCount();
    void refresh();

    const handleOnline = (): void => {
      setNavigatorOnline(true);
      void refresh();
    };
    const handleOffline = (): void => {
      setNavigatorOnline(false);
    };
    const handleRefresh = (): void => {
      updateLocalPendingCount();
      void refresh();
    };
    const handleLocalChange = (): void => {
      updateLocalPendingCount();
    };
    const handleStorage = (event: StorageEvent): void => {
      if (event.key === null || event.key.includes(venueId) || event.key.startsWith("vif.")) {
        updateLocalPendingCount();
      }
    };
    const handleVisibility = (): void => {
      if (document.visibilityState === "visible") {
        void refresh();
      }
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener(SYNC_REFRESH_EVENT, handleRefresh);
    window.addEventListener(SYNC_LOCAL_CHANGE_EVENT, handleLocalChange);
    window.addEventListener("storage", handleStorage);
    document.addEventListener("visibilitychange", handleVisibility);
    const pollTimer = window.setInterval(() => {
      if (document.visibilityState === "visible" && navigator.onLine !== false) {
        void refresh();
      }
    }, SYNC_POLL_INTERVAL_MS);

    return () => {
      mountedRef.current = false;
      window.clearInterval(pollTimer);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener(SYNC_REFRESH_EVENT, handleRefresh);
      window.removeEventListener(SYNC_LOCAL_CHANGE_EVENT, handleLocalChange);
      window.removeEventListener("storage", handleStorage);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [refresh, updateLocalPendingCount, venueId]);

  const conflictCount = totalConflictCount(status, conflicts);
  const pendingCount = totalPendingCount(status, localPendingCount);
  const online = navigatorOnline && apiReachable;
  const state = deriveSyncUiState({
    online,
    syncing: loading || retrying || resolvingId !== null,
    pendingCount,
    conflictCount,
  });
  const lastSyncAt = status?.lastSyncAt ?? null;
  const serverTime = status?.serverTime ?? null;

  const value = useMemo<SyncContextValue>(
    () => ({
      venueId,
      state,
      online,
      status,
      conflicts,
      conflictCount,
      pendingCount,
      localPendingCount,
      lastSyncAt,
      serverTime,
      loading,
      retrying,
      resolvingId,
      canResolve,
      conflictPanelOpen,
      openConflictPanel: () => setConflictPanelOpen(true),
      closeConflictPanel: () => setConflictPanelOpen(false),
      refresh,
      retry,
      resolveConflict,
    }),
    [
      canResolve,
      conflictCount,
      conflictPanelOpen,
      conflicts,
      lastSyncAt,
      loading,
      localPendingCount,
      online,
      pendingCount,
      refresh,
      resolveConflict,
      resolvingId,
      retry,
      retrying,
      serverTime,
      state,
      status,
      venueId,
    ],
  );

  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

export function useSync(): SyncContextValue {
  const context = useContext(SyncContext);
  if (!context) {
    throw new Error("useSync must be used inside SyncProvider.");
  }
  return context;
}
