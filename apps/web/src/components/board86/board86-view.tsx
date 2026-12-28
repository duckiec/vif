"use client";

import { Button, EmptyState, Input, SegmentedControl } from "@vif/ui";
import { Lock, RefreshCw, Search, UtensilsCrossed, WifiOff } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Board86ApiError,
  fetchBoard86,
  isBoard86NetworkError,
  markBoard86,
  restoreBoard86,
  retryBoard86,
} from "@/features/board86/client";
import {
  applyHubOverlayOps,
  applyOfflineOps,
  BOARD86_HUB_CHANNEL,
  BOARD86_HUB_EVENT,
  board86OutboxKey,
  board86SnapshotCacheKey,
  canManageItem,
  createOffline86OpId,
  createOffline86RequestId,
  filterBoardItems,
  groupBoardItems,
  hubMessageFromEntry,
  localizedCategoryName,
  localizedIngredientName,
  markPayloadFromOp,
  parseHub86Message,
  parseStoredBoardOps,
  parseStoredBoardSnapshot,
} from "@/features/board86/model";
import type {
  Board86AccessMode,
  Board86ActiveEntry,
  Board86Filter,
  Board86HubMessage,
  Board86Item,
  Board86OfflineOp,
  Board86Snapshot,
  Mark86Payload,
} from "@/features/board86/types";
import { useVenueRealtime } from "@/features/realtime/use-venue-realtime";
import { SYNC_LOCAL_CHANGE_EVENT, SYNC_RETRY_EVENT } from "@/features/sync/model";
import { Board86ItemCard } from "./item-card";
import { Mark86Sheet } from "./mark-86-sheet";
import { PropagationPanel } from "./propagation-panel";
import { Restore86Dialog } from "./restore-86-dialog";

export interface Board86ViewProps {
  venueId: string;
  accessMode: Board86AccessMode;
  initialSnapshot: Board86Snapshot | null;
}

type Notice = { tone: "success" | "error" | "info"; message: string };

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

export function Board86View({ venueId, accessMode, initialSnapshot }: Board86ViewProps) {
  const t = useTranslations("board");
  const locale = useLocale();
  const [serverSnapshot, setServerSnapshot] = useState<Board86Snapshot | null>(initialSnapshot);
  const serverSnapshotRef = useRef<Board86Snapshot | null>(initialSnapshot);
  serverSnapshotRef.current = serverSnapshot;
  const [pendingOps, setPendingOpsState] = useState<Board86OfflineOp[]>([]);
  const pendingOpsRef = useRef<Board86OfflineOp[]>([]);
  const [hubMessages, setHubMessages] = useState<Board86HubMessage[]>([]);
  const [offline, setOffline] = useState(false);
  const [loading, setLoading] = useState(initialSnapshot === null);
  const [loadError, setLoadError] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Board86Filter>("all");
  const [markTarget, setMarkTarget] = useState<Board86Item | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<Board86ActiveEntry | null>(null);
  const [markBusy, setMarkBusy] = useState(false);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [retryingBatchId, setRetryingBatchId] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const mountedRef = useRef(true);
  const flushingRef = useRef(false);
  const hubChannelRef = useRef<BroadcastChannel | null>(null);

  const showNotice = useCallback((tone: Notice["tone"], message: string): void => {
    setNotice({ tone, message });
  }, []);

  useEffect(() => {
    if (!notice) {
      return;
    }
    const timer = window.setTimeout(() => setNotice(null), 6000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const persistSnapshot = useCallback(
    (next: Board86Snapshot | null): void => {
      if (next) {
        writeStorage(board86SnapshotCacheKey(venueId), JSON.stringify(next));
      }
    },
    [venueId],
  );

  const commitSnapshot = useCallback(
    (next: Board86Snapshot | null): void => {
      serverSnapshotRef.current = next;
      if (mountedRef.current) {
        setServerSnapshot(next);
      }
      persistSnapshot(next);
    },
    [persistSnapshot],
  );

  const persistOps = useCallback(
    (next: Board86OfflineOp[]): void => {
      pendingOpsRef.current = next;
      if (mountedRef.current) {
        setPendingOpsState(next);
      }
      writeStorage(board86OutboxKey(venueId), JSON.stringify(next));
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent(SYNC_LOCAL_CHANGE_EVENT));
      }
    },
    [venueId],
  );

  const refreshFromServer = useCallback(async (): Promise<void> => {
    try {
      const next = await fetchBoard86(venueId);
      if (!mountedRef.current) {
        return;
      }
      commitSnapshot(next);
      setHubMessages([]);
      setOffline(false);
      setLoadError(false);
      setLoading(false);
    } catch (error) {
      if (!mountedRef.current) {
        return;
      }
      if (isBoard86NetworkError(error)) {
        setOffline(true);
        if (!serverSnapshotRef.current) {
          setLoadError(true);
        }
      } else if (!serverSnapshotRef.current) {
        setLoadError(true);
      }
      setLoading(false);
    }
  }, [commitSnapshot, venueId]);

  const flushPendingOps = useCallback(async (): Promise<void> => {
    if (flushingRef.current) {
      return;
    }
    if (pendingOpsRef.current.length === 0) {
      await refreshFromServer();
      return;
    }
    flushingRef.current = true;
    let latest: Board86Snapshot | null = null;
    try {
      while (pendingOpsRef.current.length > 0) {
        const op = pendingOpsRef.current[0];
        if (!op) {
          break;
        }
        try {
          if (op.kind === "mark") {
            latest = await markBoard86(venueId, markPayloadFromOp(op));
          } else {
            latest = await restoreBoard86(venueId, op.batchId, op.note ?? undefined);
          }
          persistOps(pendingOpsRef.current.slice(1));
        } catch (error) {
          if (isBoard86NetworkError(error)) {
            if (mountedRef.current) {
              setOffline(true);
            }
            return;
          }
          // Authoritative rejection (conflict, permission, missing): drop so the queue cannot wedge.
          persistOps(pendingOpsRef.current.slice(1));
        }
      }
      if (latest) {
        commitSnapshot(latest);
        if (mountedRef.current) {
          setHubMessages([]);
        }
      }
      await refreshFromServer();
      if (mountedRef.current) {
        setOffline(false);
      }
    } finally {
      flushingRef.current = false;
    }
  }, [commitSnapshot, persistOps, refreshFromServer, venueId]);

  const refreshOrFlush = useCallback((): void => {
    if (pendingOpsRef.current.length > 0) {
      void flushPendingOps();
    } else {
      void refreshFromServer();
    }
  }, [flushPendingOps, refreshFromServer]);

  const broadcastHub = useCallback((message: Board86HubMessage): void => {
    try {
      hubChannelRef.current?.postMessage(message);
    } catch {
      // The channel may be closed; the window event below still notifies local listeners.
    }
    try {
      window.dispatchEvent(new CustomEvent(BOARD86_HUB_EVENT, { detail: message }));
    } catch {
      // CustomEvent is unavailable in very old runtimes; BroadcastChannel remains.
    }
  }, []);

  const receiveHubMessage = useCallback(
    (raw: unknown): void => {
      const message = parseHub86Message(raw);
      if (!message || message.venueId !== venueId) {
        return;
      }
      if (message.type === "mark") {
        const alreadyQueued = pendingOpsRef.current.some(
          (op) => op.kind === "mark" && op.clientRequestId === message.batchId,
        );
        if (alreadyQueued) {
          return;
        }
        if (serverSnapshotRef.current?.active.some((entry) => entry.batchId === message.batchId)) {
          return;
        }
      }
      setHubMessages((current) => {
        if (
          current.some((entry) => entry.batchId === message.batchId && entry.type === message.type)
        ) {
          return current;
        }
        return [...current, message];
      });
    },
    [venueId],
  );

  // Hydrate cache + durable outbox for this venue.
  useEffect(() => {
    mountedRef.current = true;
    if (!initialSnapshot) {
      const cached = parseStoredBoardSnapshot(readStorage(board86SnapshotCacheKey(venueId)));
      if (cached) {
        serverSnapshotRef.current = cached;
        setServerSnapshot(cached);
        setLoading(false);
      }
    } else {
      serverSnapshotRef.current = initialSnapshot;
      setServerSnapshot(initialSnapshot);
      persistSnapshot(initialSnapshot);
      setLoading(false);
    }
    const storedOps = parseStoredBoardOps(readStorage(board86OutboxKey(venueId)));
    pendingOpsRef.current = storedOps;
    setPendingOpsState(storedOps);
    setOffline(typeof navigator !== "undefined" && navigator.onLine === false);
    return () => {
      mountedRef.current = false;
    };
  }, [initialSnapshot, persistSnapshot, venueId]);

  // Connectivity listeners, initial sync, hub bridge, and fallback poll.
  useEffect(() => {
    const handleOnline = (): void => {
      if (!mountedRef.current) {
        return;
      }
      setOffline(false);
      refreshOrFlush();
    };
    const handleOffline = (): void => {
      if (mountedRef.current) {
        setOffline(true);
      }
    };
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener(SYNC_RETRY_EVENT, refreshOrFlush);

    let channel: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== "undefined") {
        channel = new BroadcastChannel(BOARD86_HUB_CHANNEL);
        channel.onmessage = (event) => receiveHubMessage(event.data);
        hubChannelRef.current = channel;
      }
    } catch {
      channel = null;
    }
    const handleHubEvent = (event: Event): void => {
      receiveHubMessage((event as CustomEvent<unknown>).detail);
    };
    window.addEventListener(BOARD86_HUB_EVENT, handleHubEvent);

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setOffline(true);
      setLoading(false);
    } else if (pendingOpsRef.current.length > 0) {
      void flushPendingOps();
    } else {
      void refreshFromServer();
    }

    const fallbackTimer = window.setInterval(() => {
      if (document.visibilityState !== "visible") {
        return;
      }
      if (flushingRef.current || (typeof navigator !== "undefined" && navigator.onLine === false)) {
        return;
      }
      refreshOrFlush();
    }, 10000);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener(SYNC_RETRY_EVENT, refreshOrFlush);
      window.removeEventListener(BOARD86_HUB_EVENT, handleHubEvent);
      window.clearInterval(fallbackTimer);
      channel?.close();
      if (hubChannelRef.current === channel) {
        hubChannelRef.current = null;
      }
    };
  }, [flushPendingOps, receiveHubMessage, refreshFromServer, refreshOrFlush]);

  const onRealtimeEvent = useCallback(
    (event: { type: string }): void => {
      if (
        event.type === "item.86ed" ||
        event.type === "item.restored" ||
        event.type === "menu.published"
      ) {
        refreshOrFlush();
      }
    },
    [refreshOrFlush],
  );
  useVenueRealtime({
    venueId,
    surface: "menu",
    onEvent: onRealtimeEvent,
  });

  const displayed = useMemo<Board86Snapshot | null>(() => {
    if (!serverSnapshot) {
      return null;
    }
    const withHub = applyHubOverlayOps(serverSnapshot, hubMessages);
    return applyOfflineOps(withHub, pendingOps);
  }, [hubMessages, pendingOps, serverSnapshot]);

  const filteredItems = useMemo(
    () => (displayed ? filterBoardItems(displayed, filter, query) : []),
    [displayed, filter, query],
  );
  const groups = useMemo(() => groupBoardItems(filteredItems), [filteredItems]);

  const canManageEntry = useCallback(
    (entry: Board86ActiveEntry): boolean => {
      if (accessMode === "full") {
        return true;
      }
      if (accessMode === "bar") {
        return entry.items.length > 0 && entry.items.every((item) => item.isBar);
      }
      return false;
    },
    [accessMode],
  );

  const submitMark = useCallback(
    async (payload: Mark86Payload): Promise<void> => {
      if (!markTarget) {
        return;
      }
      setMarkBusy(true);
      const clientRequestId = createOffline86RequestId();
      const createdAt = new Date().toISOString();
      const note = payload.note ?? null;
      const op: Board86OfflineOp =
        payload.scope === "item"
          ? {
              id: createOffline86OpId(),
              kind: "mark",
              clientRequestId,
              scope: "item",
              menuItemId: payload.menuItemId,
              reason: payload.reason,
              note,
              createdAt,
            }
          : {
              id: createOffline86OpId(),
              kind: "mark",
              clientRequestId,
              scope: "ingredient",
              ingredientKey: payload.ingredientKey,
              reason: payload.reason,
              note,
              createdAt,
            };

      const successMessage = (): string => {
        if (payload.scope === "item") {
          return t("markSuccess", {
            name: locale === "en-CA" ? markTarget.nameEn : markTarget.nameFr,
          });
        }
        const ingredient = displayed?.ingredients.find(
          (entry) => entry.key === payload.ingredientKey,
        );
        const ingredientName = ingredient
          ? localizedIngredientName(ingredient, locale)
          : payload.ingredientKey;
        return t("markIngredientSuccess", {
          name: ingredientName,
          count: ingredient?.itemIds.length ?? 0,
        });
      };

      const queueOffline = (): void => {
        persistOps([...pendingOpsRef.current, op]);
        const base = serverSnapshotRef.current;
        if (base) {
          const local = applyOfflineOps(base, [...pendingOpsRef.current]);
          const entry = local.active.find((candidate) => candidate.batchId === clientRequestId);
          if (entry) {
            broadcastHub(hubMessageFromEntry(entry, "mark", venueId));
          }
        }
        if (!mountedRef.current) {
          return;
        }
        setMarkBusy(false);
        setMarkTarget(null);
        setOffline(true);
        showNotice("info", t("markOfflineQueued"));
      };

      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        queueOffline();
        return;
      }

      try {
        const next = await markBoard86(venueId, {
          ...payload,
          clientRequestId,
          source: "cloud",
        });
        if (!mountedRef.current) {
          return;
        }
        commitSnapshot(next);
        setHubMessages([]);
        const entry = next.active.find((candidate) => candidate.batchId === clientRequestId);
        if (entry) {
          broadcastHub(hubMessageFromEntry(entry, "mark", venueId));
        }
        setMarkBusy(false);
        setMarkTarget(null);
        showNotice("success", successMessage());
      } catch (error) {
        if (isBoard86NetworkError(error)) {
          if (mountedRef.current) {
            setOffline(true);
          }
          queueOffline();
          return;
        }
        if (!mountedRef.current) {
          return;
        }
        setMarkBusy(false);
        const already86 =
          error instanceof Board86ApiError &&
          (error.code === "conflict" ||
            error.errors.some((entry) => entry.code === "already_86ed"));
        showNotice("error", already86 ? t("already86") : t("markError"));
        if (error instanceof Board86ApiError && error.status === 409) {
          void refreshFromServer();
        }
      }
    },
    [
      broadcastHub,
      commitSnapshot,
      displayed,
      locale,
      markTarget,
      persistOps,
      refreshFromServer,
      showNotice,
      t,
      venueId,
    ],
  );

  const submitRestore = useCallback(
    async (note: string | undefined): Promise<void> => {
      const entry = restoreTarget;
      if (!entry) {
        return;
      }
      setRestoreBusy(true);
      const label =
        entry.scope === "ingredient"
          ? (entry.ingredientNameFr ?? entry.ingredientKey ?? "")
          : locale === "en-CA"
            ? (entry.items[0]?.nameEn ?? "")
            : (entry.items[0]?.nameFr ?? "");
      const localPendingMark = pendingOpsRef.current.some(
        (op) => op.kind === "mark" && op.clientRequestId === entry.batchId,
      );
      const successMessage = t("restoreSuccess", { name: label });

      const finishLocalCancel = (): void => {
        persistOps(
          pendingOpsRef.current.filter(
            (op) => !(op.kind === "mark" && op.clientRequestId === entry.batchId),
          ),
        );
        broadcastHub(hubMessageFromEntry(entry, "restore", venueId));
        if (!mountedRef.current) {
          return;
        }
        setRestoreBusy(false);
        setRestoreTarget(null);
        showNotice("success", successMessage);
      };

      const queueOfflineRestore = (): void => {
        if (localPendingMark) {
          finishLocalCancel();
          return;
        }
        const op: Board86OfflineOp = {
          id: createOffline86OpId(),
          kind: "restore",
          batchId: entry.batchId,
          note: note ?? null,
          createdAt: new Date().toISOString(),
        };
        persistOps([...pendingOpsRef.current, op]);
        broadcastHub(hubMessageFromEntry(entry, "restore", venueId));
        if (!mountedRef.current) {
          return;
        }
        setRestoreBusy(false);
        setRestoreTarget(null);
        setOffline(true);
        showNotice("info", successMessage);
      };

      if (localPendingMark) {
        finishLocalCancel();
        return;
      }
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        queueOfflineRestore();
        return;
      }
      try {
        const next = await restoreBoard86(venueId, entry.batchId, note);
        if (!mountedRef.current) {
          return;
        }
        commitSnapshot(next);
        setHubMessages([]);
        broadcastHub(hubMessageFromEntry(entry, "restore", venueId));
        setRestoreBusy(false);
        setRestoreTarget(null);
        showNotice("success", successMessage);
      } catch (error) {
        if (isBoard86NetworkError(error)) {
          if (mountedRef.current) {
            setOffline(true);
          }
          queueOfflineRestore();
          return;
        }
        if (!mountedRef.current) {
          return;
        }
        setRestoreBusy(false);
        showNotice("error", t("restoreError"));
      }
    },
    [broadcastHub, commitSnapshot, locale, persistOps, restoreTarget, showNotice, t, venueId],
  );

  const retryEntry = useCallback(
    async (entry: Board86ActiveEntry): Promise<void> => {
      setRetryingBatchId(entry.batchId);
      try {
        const next = await retryBoard86(venueId, entry.batchId);
        if (!mountedRef.current) {
          return;
        }
        commitSnapshot(next);
        const updated = next.active.find((candidate) => candidate.batchId === entry.batchId);
        const stillFailed = updated?.channels.some((channel) => channel.status === "failed");
        showNotice("success", stillFailed ? t("retryError") : t("retrySuccess"));
        if (stillFailed) {
          setNotice({ tone: "error", message: t("retryError") });
        }
      } catch (error) {
        if (mountedRef.current) {
          if (isBoard86NetworkError(error)) {
            setOffline(true);
          }
          showNotice("error", t("retryError"));
        }
      } finally {
        if (mountedRef.current) {
          setRetryingBatchId(null);
        }
      }
    },
    [commitSnapshot, showNotice, t, venueId],
  );

  const openRestore = useCallback(
    (item: Board86Item): void => {
      const batchId = item.active86?.batchId;
      const entry = displayed?.active.find((candidate) => candidate.batchId === batchId);
      if (entry) {
        setRestoreTarget(entry);
      }
    },
    [displayed],
  );

  const currency = displayed?.venue.currency ?? "CAD";
  const totalCount = displayed ? displayed.items.length : 0;

  return (
    <div
      data-testid="board86"
      className="mx-auto flex w-full max-w-[1440px] flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8 lg:py-8"
    >
      {offline ? (
        <div
          role="status"
          data-testid="board-offline-banner"
          className="flex items-start gap-2 rounded-lg border border-amber bg-amber-soft px-3 py-2.5 text-sm text-ink"
        >
          <WifiOff
            className="mt-0.5 size-icon-md shrink-0 text-amber"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span>{t("offlineBanner")}</span>
        </div>
      ) : null}

      {accessMode === "none" ? (
        <div
          role="note"
          data-testid="board-ask-kitchen"
          className="flex items-start gap-3 rounded-lg border border-line bg-surface px-4 py-3"
        >
          <Lock
            className="mt-0.5 size-icon-md shrink-0 text-ink-2"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <div>
            <p className="text-sm font-semibold text-ink">{t("askingKitchenTitle")}</p>
            <p className="mt-0.5 text-sm text-ink-2">{t("askingKitchen")}</p>
          </div>
        </div>
      ) : null}

      {notice ? (
        <div
          role="status"
          data-testid="board-notice"
          data-tone={notice.tone}
          className={[
            "rounded-lg border px-3 py-2 text-sm font-medium",
            notice.tone === "error"
              ? "border-red bg-red-soft text-ink"
              : notice.tone === "success"
                ? "border-moss bg-moss-soft text-ink"
                : "border-amber bg-amber-soft text-ink",
          ].join(" ")}
        >
          {notice.message}
        </div>
      ) : null}

      {loading && !displayed ? (
        <p role="status" className="py-10 text-center text-sm text-ink-2">
          {t("loading")}
        </p>
      ) : null}

      {loadError && !displayed ? (
        <div className="flex flex-col items-center justify-center gap-4 rounded-xl border border-line bg-surface px-6 py-12 text-center">
          <p className="text-base font-semibold text-ink">{t("loadErrorTitle")}</p>
          <Button
            type="button"
            variant="primary"
            size="md"
            leadingIcon={
              <RefreshCw className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
            }
            onClick={() => {
              setLoading(true);
              setLoadError(false);
              void refreshOrFlush();
            }}
          >
            {t("retryLoad")}
          </Button>
        </div>
      ) : null}

      {displayed ? (
        <>
          <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="w-full max-w-xl">
              <Input
                type="search"
                label={t("searchLabel")}
                placeholder={t("searchPlaceholder")}
                value={query}
                inputSize="md"
                leadingIcon={
                  <Search className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
                }
                data-testid="board-search"
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
              <div className="w-full sm:w-80">
                <SegmentedControl
                  label={t("filterLabel")}
                  value={filter}
                  size="md"
                  onValueChange={(value) => {
                    if (value === "all" || value === "available" || value === "sold_out") {
                      setFilter(value);
                    }
                  }}
                  options={[
                    { value: "all", label: t("filterAll") },
                    { value: "available", label: t("filterAvailable") },
                    { value: "sold_out", label: t("filterSoldOut") },
                  ]}
                />
              </div>
              <div className="flex shrink-0 items-center gap-3 text-xs font-medium text-ink-2">
                <span className="vif-tabular" data-testid="board-result-count">
                  {t("resultCount", {
                    count: query || filter !== "all" ? filteredItems.length : totalCount,
                  })}
                </span>
                {pendingOps.length > 0 ? (
                  <span
                    data-testid="board-pending-sync"
                    className="vif-tabular rounded-full border border-amber bg-amber-soft px-2.5 py-1 font-semibold text-amber"
                  >
                    {t("pendingSync", { count: pendingOps.length })}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          <PropagationPanel
            entries={displayed.active}
            retryingBatchId={retryingBatchId}
            canRetryEntry={canManageEntry}
            onRetry={(entry) => {
              void retryEntry(entry);
            }}
          />

          {groups.length === 0 ? (
            <div className="rounded-xl border border-line bg-surface">
              <EmptyState
                icon={<UtensilsCrossed strokeWidth={1.75} />}
                tone="stone"
                title={t("emptyTitle")}
                description={t("emptyBody")}
                primaryAction={
                  query || filter !== "all" ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="md"
                      onClick={() => {
                        setQuery("");
                        setFilter("all");
                      }}
                    >
                      {t("clearFilters")}
                    </Button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <div className="flex flex-col gap-6">
              {groups.map((group) => (
                <section
                  key={group.key}
                  data-testid={`board-category-${group.categoryId}`}
                  className="flex flex-col gap-3"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="text-base font-semibold text-ink">
                      {t("categoryLabel", {
                        menu: group.menuName,
                        category: localizedCategoryName(group, locale),
                      })}
                    </h2>
                    <span className="vif-tabular text-xs font-medium text-ink-2">
                      {group.items.length}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {group.items.map((item) => (
                      <Board86ItemCard
                        key={item.id}
                        item={item}
                        locale={locale}
                        currency={currency}
                        accessMode={accessMode}
                        canManage={canManageItem(accessMode, item)}
                        onMark={setMarkTarget}
                        onRestore={openRestore}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </>
      ) : null}

      <Mark86Sheet
        open={markTarget !== null}
        item={markTarget}
        snapshot={displayed}
        busy={markBusy}
        onOpenChange={(open) => {
          if (!open && !markBusy) {
            setMarkTarget(null);
          }
        }}
        onConfirm={(payload) => {
          void submitMark(payload);
        }}
      />

      <Restore86Dialog
        open={restoreTarget !== null}
        entry={restoreTarget}
        busy={restoreBusy}
        onOpenChange={(open) => {
          if (!open && !restoreBusy) {
            setRestoreTarget(null);
          }
        }}
        onConfirm={(note) => {
          void submitRestore(note);
        }}
      />
    </div>
  );
}
