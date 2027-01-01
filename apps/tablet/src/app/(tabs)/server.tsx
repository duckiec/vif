import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { BootSkeleton } from "../../components/boot-skeleton";
import { CheckSheet } from "../../components/check/check-sheet";
import { HostSignIn } from "../../components/host/host-sign-in";
import { HostButton, InlineNotice } from "../../components/host/primitives";
import {
  CartBar,
  MenuEmptyState,
  MenuItemRow,
  MenuToolbar,
  OrderingHeader,
  OrderingToast,
  type OrderingToastState,
  SeatStrip,
  TablesPanel,
} from "../../components/ordering/ordering-parts";
import {
  type AllergenPendingState,
  AllergenWarningSheet,
  CartSheet,
  ModifierSheet,
  type PendingLineConfig,
  SubstitutesSheet,
} from "../../components/ordering/ordering-sheets";
import { Topbar } from "../../components/topbar";
import { TrainingTourCard } from "../../components/training-tour-card";
import { HostApiError, isNetworkError } from "../../features/host/api";
import { verifyManagerApproval } from "../../features/ordering/api";
import {
  allergenConflictsForAllergens,
  allergensForSelection,
  buildAllergenAcknowledgement,
  canSendCart,
  cartLineIssues,
  effectiveGroupMin,
  filteredMenuItems,
  isMenuItemSoldOut,
  lineAllergenStatus,
  localizedName,
  menuItemById,
  randomLocalId,
} from "../../features/ordering/model";
import type {
  AllergenAcknowledgement,
  MenuFilter,
  OrderingAllergenConflict,
  OrderingCartLine,
  OrderingLineIssue,
  OrderingMenuItem,
  OrderingTable,
} from "../../features/ordering/types";
import { useOrdering } from "../../features/ordering/use-ordering";
import { type HostAuthSession, useAuth } from "../../providers/auth-provider";
import { useI18n } from "../../providers/i18n-provider";
import { usePreferences } from "../../providers/preferences-provider";
import { spacing, touch, typeStyle } from "../../theme/theme";

type OrderingSheetState =
  | { kind: "item"; item: OrderingMenuItem; config: PendingLineConfig }
  | { kind: "cart" }
  | { kind: "substitutes"; item: OrderingMenuItem };

type Translate = ReturnType<typeof useI18n>["t"];

function configFromLine(line: OrderingCartLine, item: OrderingMenuItem): PendingLineConfig {
  return {
    item,
    selectedOptionIds: [...line.modifierOptionIds],
    seat: line.seat,
    course: line.course,
    qty: line.qty,
    notes: line.notes,
    held: line.held,
    lineId: line.id,
    allergenAcknowledgement: line.allergenAcknowledgement,
  };
}

function defaultConfig(item: OrderingMenuItem, selectedSeat: number | null): PendingLineConfig {
  return {
    item,
    selectedOptionIds: [],
    seat: selectedSeat,
    course: item.defaultCourse,
    qty: 1,
    notes: "",
    held: false,
    allergenAcknowledgement: null,
  };
}

function approvalErrorMessage(error: unknown, t: Translate): string {
  if (error instanceof HostApiError) {
    if (error.status === 401) {
      return t("ordering.loadError");
    }
    if (isNetworkError(error)) {
      return t("ordering.allergenNetwork");
    }
    if (error.fieldCode === "invalid_pin") {
      return t("ordering.pinInvalid");
    }
    if (error.fieldCode === "pin_locked" || error.code === "rate_limited") {
      return t("ordering.pinLocked");
    }
  }
  return t("ordering.allergenSaveFailed");
}

function sendErrorMessage(error: HostApiError, t: Translate): string {
  if (
    error.fieldCode === "item_86" ||
    error.fieldCode === "item_unavailable" ||
    error.fieldCode === "item_missing"
  ) {
    return t("ordering.soldOutSendBlocked");
  }
  if (error.fieldCode === "allergen_confirmation_required") {
    return t("ordering.allergenSendBlocked");
  }
  if (error.fieldCode === "manager_approval_required" || error.fieldCode === "approval_invalid") {
    return t("ordering.approvalSendBlocked");
  }
  if (isNetworkError(error)) {
    return t("ordering.sendError");
  }
  return t("ordering.sendError");
}

function ServerOrderingView({
  session,
  onUnauthorized,
}: {
  session: HostAuthSession;
  onUnauthorized: () => void;
}) {
  const { t, locale } = useI18n();
  const { colors } = usePreferences();
  const ordering = useOrdering({
    token: session.token,
    venueId: session.venue.id,
    onUnauthorized,
  });
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [selectedSeat, setSelectedSeat] = useState<number | null>(1);
  const [extraSeats, setExtraSeats] = useState(0);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<MenuFilter>({ kind: "all" });
  const [sheet, setSheet] = useState<OrderingSheetState | null>(null);
  const [checkId, setCheckId] = useState<string | null>(null);
  const [allergenPending, setAllergenPending] = useState<AllergenPendingState | null>(null);
  const [verifyingApproval, setVerifyingApproval] = useState(false);
  const [approvalError, setApprovalError] = useState<string | null>(null);
  const [sentFlash, setSentFlash] = useState(false);
  const [toast, setToast] = useState<OrderingToastState | null>(null);
  const [offlineDismissed, setOfflineDismissed] = useState(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(
    () => () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
      if (flashTimerRef.current) {
        clearTimeout(flashTimerRef.current);
      }
    },
    [],
  );

  useEffect(() => {
    if (ordering.syncState !== "offline") {
      setOfflineDismissed(false);
    }
  }, [ordering.syncState]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset per-table UI state when the active session changes
  useEffect(() => {
    setSelectedSeat(1);
    setExtraSeats(0);
    setQuery("");
    setFilter({ kind: "all" });
    setSheet(null);
    setAllergenPending(null);
    setApprovalError(null);
  }, [ordering.selectedSessionId]);

  const showToast = useCallback(
    (next: Omit<OrderingToastState, "id">, autoDismissMs?: number): void => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      const id = randomLocalId("toast");
      setToast({ ...next, id });
      if (autoDismissMs && autoDismissMs > 0) {
        toastTimerRef.current = setTimeout(() => {
          toastTimerRef.current = null;
          setToast((current) => (current?.id === id ? null : current));
        }, autoDismissMs);
      }
    },
    [],
  );

  const closeToast = useCallback((): void => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  const snapshot = ordering.snapshot;
  const selectedTable = ordering.selectedTable;

  useEffect(() => {
    ordering.updatePresence({
      tableId: selectedTable?.tableId ?? null,
      editing: sheet !== null || allergenPending !== null,
    });
  }, [allergenPending, ordering.updatePresence, selectedTable?.tableId, sheet]);

  const items86Set = useMemo(() => new Set(snapshot?.items86 ?? []), [snapshot]);
  const favoritesSet = useMemo(() => new Set(ordering.favorites), [ordering.favorites]);
  const recentsSet = useMemo(() => new Set(ordering.recents), [ordering.recents]);
  const filteredItems = useMemo(
    () =>
      snapshot
        ? filteredMenuItems(snapshot, filter, query, ordering.favorites, ordering.recents)
        : [],
    [filter, ordering.favorites, ordering.recents, query, snapshot],
  );
  const cartIssues = useMemo(
    () =>
      snapshot && selectedTable
        ? cartLineIssues(ordering.cart, snapshot, selectedTable)
        : new Map<string, OrderingLineIssue>(),
    [ordering.cart, selectedTable, snapshot],
  );
  const canSend = useMemo(
    () => (selectedTable ? canSendCart(ordering.cart, cartIssues) : false),
    [cartIssues, ordering.cart, selectedTable],
  );
  const cartBarCount = ordering.summary.itemCount + ordering.pendingSummary.itemCount;
  const cartBarTotal = ordering.summary.subtotalCents + ordering.pendingSummary.subtotalCents;
  const activeSheetItem =
    sheet?.kind === "item" && snapshot
      ? (menuItemById(snapshot, sheet.item.id) ?? sheet.item)
      : null;

  const handleSelectTable = useCallback(
    (table: OrderingTable): void => {
      ordering.selectSession(table.sessionId);
    },
    [ordering],
  );

  const handleBack = useCallback((): void => {
    setSheet(null);
    setAllergenPending(null);
    setApprovalError(null);
    ordering.backToTables();
  }, [ordering]);

  const commitLine = useCallback(
    (config: PendingLineConfig, acknowledgement: AllergenAcknowledgement | null): void => {
      const liveItem = snapshot
        ? (menuItemById(snapshot, config.item.id) ?? config.item)
        : config.item;
      const input = {
        selectedOptionIds: config.selectedOptionIds,
        seat: config.seat,
        course: config.course,
        qty: config.qty,
        notes: config.notes,
        held: config.held,
        allergenAcknowledgement: acknowledgement,
      };
      if (config.lineId) {
        ordering.editLine(liveItem, config.lineId, input);
      } else {
        ordering.addLine(liveItem, input);
      }
      setSheet(null);
      setAllergenPending(null);
      setApprovalError(null);
    },
    [ordering, snapshot],
  );

  const requestAddFromConfig = useCallback(
    (config: PendingLineConfig): void => {
      if (!snapshot || !selectedTable) {
        return;
      }
      const liveItem = menuItemById(snapshot, config.item.id) ?? config.item;
      if (isMenuItemSoldOut(liveItem, items86Set)) {
        setSheet({ kind: "substitutes", item: liveItem });
        return;
      }
      const conflicts = allergenConflictsForAllergens(
        allergensForSelection(liveItem, config.selectedOptionIds),
        selectedTable,
      );
      if (conflicts.length > 0) {
        const returnTo = sheet?.kind === "item" || config.lineId ? "item" : "none";
        setAllergenPending({
          config: { ...config, item: liveItem, allergenAcknowledgement: null },
          conflicts,
          returnTo,
        });
        setApprovalError(null);
        setSheet(null);
        return;
      }
      commitLine({ ...config, item: liveItem }, null);
    },
    [commitLine, items86Set, selectedTable, sheet?.kind, snapshot],
  );

  const handleConfirmAllergen = useCallback(
    async (pin: string | null): Promise<void> => {
      const pending = allergenPending;
      if (!pending) {
        return;
      }
      const requiresManagerApproval = pending.conflicts.some(
        (conflict) => conflict.severity === "severe",
      );
      if (!requiresManagerApproval) {
        const acknowledgement = buildAllergenAcknowledgement({
          conflicts: pending.conflicts,
        });
        commitLine(pending.config, acknowledgement);
        return;
      }
      if (pin?.length !== 6) {
        return;
      }
      setVerifyingApproval(true);
      setApprovalError(null);
      try {
        const approval = await verifyManagerApproval(session.token, session.venue.id, {
          purpose: "allergen_override",
          pin,
          metadata: {
            menuItemId: pending.config.item.id,
            ...(selectedTable?.guestId ? { guestId: selectedTable.guestId } : {}),
            allergens: pending.conflicts.map((conflict) => conflict.allergen),
          },
        });
        const acknowledgement = buildAllergenAcknowledgement({
          conflicts: pending.conflicts,
          approvalId: approval.approvalId,
          approverName: approval.approverName,
        });
        setVerifyingApproval(false);
        commitLine(pending.config, acknowledgement);
      } catch (error) {
        setVerifyingApproval(false);
        setApprovalError(approvalErrorMessage(error, t));
      }
    },
    [allergenPending, commitLine, selectedTable?.guestId, session.token, session.venue.id, t],
  );

  const handleChooseElse = useCallback((): void => {
    const pending = allergenPending;
    setAllergenPending(null);
    setApprovalError(null);
    if (!pending) {
      return;
    }
    if (pending.returnTo === "item") {
      setSheet({ kind: "item", item: pending.config.item, config: pending.config });
    } else if (pending.returnTo === "cart") {
      setSheet({ kind: "cart" });
    } else {
      setSheet(null);
    }
  }, [allergenPending]);

  const handleOpenItem = useCallback(
    (item: OrderingMenuItem): void => {
      if (isMenuItemSoldOut(item, items86Set)) {
        setSheet({ kind: "substitutes", item });
        return;
      }
      setSheet({ kind: "item", item, config: defaultConfig(item, selectedSeat) });
    },
    [items86Set, selectedSeat],
  );

  const handleQuickAdd = useCallback(
    (item: OrderingMenuItem): void => {
      if (isMenuItemSoldOut(item, items86Set)) {
        setSheet({ kind: "substitutes", item });
        return;
      }
      const needsSheet = item.modifierGroups.some((group) => effectiveGroupMin(group) > 0);
      if (needsSheet) {
        setSheet({ kind: "item", item, config: defaultConfig(item, selectedSeat) });
        return;
      }
      requestAddFromConfig(defaultConfig(item, selectedSeat));
    },
    [items86Set, requestAddFromConfig, selectedSeat],
  );

  const handleOpenLine = useCallback(
    (line: OrderingCartLine): void => {
      if (!snapshot) {
        return;
      }
      const item = menuItemById(snapshot, line.menuItemId);
      if (!item) {
        return;
      }
      if (isMenuItemSoldOut(item, items86Set)) {
        setSheet({ kind: "substitutes", item });
        return;
      }
      setSheet({ kind: "item", item, config: configFromLine(line, item) });
    },
    [items86Set, snapshot],
  );

  const handleResolveAllergen = useCallback(
    (line: OrderingCartLine, issue: OrderingLineIssue): void => {
      if (!snapshot || !selectedTable || issue.conflicts.length === 0) {
        return;
      }
      const item = menuItemById(snapshot, line.menuItemId);
      if (!item) {
        return;
      }
      const conflicts: OrderingAllergenConflict[] =
        lineAllergenStatus(line, selectedTable).conflicts.length > 0
          ? lineAllergenStatus(line, selectedTable).conflicts
          : issue.conflicts;
      setSheet(null);
      setAllergenPending({
        config: { ...configFromLine(line, item), allergenAcknowledgement: null },
        conflicts,
        returnTo: "cart",
      });
      setApprovalError(null);
    },
    [selectedTable, snapshot],
  );

  const handleSelectSubstitute = useCallback(
    (substitute: OrderingMenuItem): void => {
      setSheet({
        kind: "item",
        item: substitute,
        config: defaultConfig(substitute, selectedSeat),
      });
    },
    [selectedSeat],
  );

  const handleToggleHeld = useCallback(
    (line: OrderingCartLine): void => {
      ordering.patchLine(line.id, { held: !line.held });
    },
    [ordering],
  );

  const handleRemoveLine = useCallback(
    (line: OrderingCartLine): void => {
      ordering.removeLine(line.id);
    },
    [ordering],
  );

  const handleUndoSend = useCallback(
    async (
      sendId: string,
      lines: ReadonlyArray<OrderingCartLine>,
      sessionId: string,
    ): Promise<void> => {
      const outcome = await ordering.undoLastSend({ sendId, lines, sessionId });
      if (outcome.ok) {
        showToast({ tone: "success", message: t("ordering.undoneToast") }, 5000);
      } else {
        showToast({ tone: "error", message: t("ordering.undoFailed") });
      }
    },
    [ordering, showToast, t],
  );

  const handleSend = useCallback(async (): Promise<void> => {
    const outcome = await ordering.sendCart();
    if (outcome.status === "sent") {
      setSentFlash(true);
      if (flashTimerRef.current) {
        clearTimeout(flashTimerRef.current);
      }
      flashTimerRef.current = setTimeout(() => {
        flashTimerRef.current = null;
        setSentFlash(false);
        setSheet((current) => (current?.kind === "cart" ? null : current));
      }, 1200);
      showToast(
        {
          tone: "success",
          message: t("ordering.sentToast"),
          actionLabel: t("ordering.undo"),
          onAction: () => {
            void handleUndoSend(outcome.result.sendId, outcome.lines, outcome.sessionId);
          },
        },
        5000,
      );
      return;
    }
    if (outcome.status === "queued") {
      const key = outcome.entry.idempotencyKey;
      showToast(
        {
          tone: "warning",
          message: t("ordering.pendingQueuedToast"),
          actionLabel: t("ordering.undo"),
          onAction: () => {
            ordering.cancelQueued(key);
            showToast({ tone: "info", message: t("ordering.queuedCancelled") }, 5000);
          },
        },
        5000,
      );
      return;
    }
    if (outcome.status === "error") {
      setSheet({ kind: "cart" });
      showToast({ tone: "error", message: sendErrorMessage(outcome.error, t) });
      return;
    }
    const message =
      outcome.issueCode === "item_86" ||
      outcome.issueCode === "item_unavailable" ||
      outcome.issueCode === "item_missing"
        ? t("ordering.soldOutSendBlocked")
        : outcome.issueCode === "allergen_confirmation_required"
          ? t("ordering.allergenSendBlocked")
          : outcome.issueCode === "manager_approval_required"
            ? t("ordering.approvalSendBlocked")
            : t("ordering.sendBlockedEmpty");
    showToast({ tone: "warning", message });
  }, [handleUndoSend, ordering, showToast, t]);

  const handleCancelQueued = useCallback(
    (entry: { idempotencyKey: string }): void => {
      ordering.cancelQueued(entry.idempotencyKey);
      showToast({ tone: "info", message: t("ordering.queuedCancelled") }, 5000);
    },
    [ordering, showToast, t],
  );

  const handleRetryQueued = useCallback((): void => {
    void ordering.retryQueued();
  }, [ordering]);

  if (ordering.loading && !snapshot) {
    return (
      <View style={[styles.screen, { backgroundColor: colors.canvas }]}>
        <Topbar
          title={t("tablet.serverTitle")}
          venueName={session.venue.name}
          syncState="syncing"
          pendingCount={ordering.queue.length}
          conflictCount={ordering.conflictCount}
          lastSyncAt={ordering.lastSyncAt}
          onRetry={() => {
            void ordering.retryQueued();
          }}
          presence={ordering.presence}
          currentUserId={session.user.id}
        />
        <View style={styles.centerState}>
          <Text style={[typeStyle("md"), { color: colors.ink2 }]}>{t("common.loading")}</Text>
        </View>
      </View>
    );
  }

  if (!snapshot) {
    return (
      <View style={[styles.screen, { backgroundColor: colors.canvas }]}>
        <Topbar
          title={t("tablet.serverTitle")}
          venueName={session.venue.name}
          syncState={ordering.syncState}
          pendingCount={ordering.queue.length}
          conflictCount={ordering.conflictCount}
          lastSyncAt={ordering.lastSyncAt}
          onRetry={() => {
            void ordering.retryQueued();
          }}
          presence={ordering.presence}
          currentUserId={session.user.id}
        />
        <View style={styles.centerState}>
          <InlineNotice message={t("ordering.loadError")} tone="error" />
          <HostButton
            label={t("ordering.retry")}
            icon="refresh-outline"
            variant="primary"
            size="lg"
            onPress={() => {
              void ordering.refresh();
            }}
          />
        </View>
      </View>
    );
  }

  const venueName = snapshot.venue.name;

  return (
    <View style={[styles.screen, { backgroundColor: colors.canvas }]}>
      <Topbar
        title={t("tablet.serverTitle")}
        venueName={venueName}
        syncState={ordering.syncState}
        pendingCount={ordering.queue.length}
        conflictCount={ordering.conflictCount}
        lastSyncAt={ordering.lastSyncAt}
        onRetry={() => {
          void ordering.retryQueued();
        }}
        presence={ordering.presence}
        currentUserId={session.user.id}
      />
      {session.venue.training ? <TrainingTourCard session={session} surface="server" /> : null}
      {ordering.syncState === "offline" && !offlineDismissed ? (
        <View
          accessibilityRole="alert"
          style={[
            styles.offlineBanner,
            { backgroundColor: colors.stoneSoft, borderBottomColor: colors.stone },
          ]}
        >
          <Ionicons name="cloud-offline-outline" size={16} color={colors.ink2} />
          <Text style={[typeStyle("sm", { weight: "500" }), styles.flex, { color: colors.ink }]}>
            {t("ordering.offlineBanner")}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("ordering.close")}
            onPress={() => setOfflineDismissed(true)}
            style={styles.bannerClose}
          >
            <Ionicons name="close-outline" size={18} color={colors.ink2} />
          </Pressable>
        </View>
      ) : null}

      {!selectedTable ? (
        <TablesPanel
          tables={snapshot.tables}
          nowMs={nowMs}
          emptyTitle={t("tablet.serverEmptyTitle")}
          emptyBody={t("tablet.serverEmptyBody")}
          onSelectTable={handleSelectTable}
        />
      ) : (
        <View style={styles.flex}>
          <OrderingHeader
            table={selectedTable}
            nowMs={nowMs}
            checkId={selectedTable.checkId}
            onBack={handleBack}
            onOpenCheck={() => {
              if (selectedTable.checkId) {
                setCheckId(selectedTable.checkId);
              }
            }}
          />
          <SeatStrip
            covers={selectedTable.covers}
            extraSeats={extraSeats}
            selectedSeat={selectedSeat}
            label={t("tablet.seatStrip")}
            onSelectSeat={setSelectedSeat}
            onAddSeat={() => setExtraSeats((current) => Math.min(8, current + 1))}
          />
          <MenuToolbar
            query={query}
            filter={filter}
            categories={snapshot.menu.categories}
            onQueryChange={setQuery}
            onFilterChange={setFilter}
          />
          <ScrollView
            style={styles.flex}
            contentContainerStyle={styles.menuScroll}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {filteredItems.length === 0 ? (
              <MenuEmptyState
                onClearFilters={() => {
                  setQuery("");
                  setFilter({ kind: "all" });
                }}
              />
            ) : (
              filteredItems.map((item) => (
                <MenuItemRow
                  key={item.id}
                  item={item}
                  favorite={favoritesSet.has(item.id)}
                  recent={recentsSet.has(item.id)}
                  items86={items86Set}
                  onPress={() => handleOpenItem(item)}
                  onQuickAdd={() => handleQuickAdd(item)}
                  onToggleFavorite={() => ordering.toggleFavoriteItem(item.id)}
                />
              ))
            )}
          </ScrollView>
          <CartBar
            itemCount={cartBarCount}
            totalCents={cartBarTotal}
            canSend={canSend}
            sending={ordering.sending}
            sentFlash={sentFlash}
            onOpenCart={() => setSheet({ kind: "cart" })}
            onSend={() => {
              void handleSend();
            }}
          />
        </View>
      )}

      {toast ? <OrderingToast toast={toast} onClose={closeToast} /> : null}

      {allergenPending ? (
        <AllergenWarningSheet
          key={`${allergenPending.config.item.id}:${allergenPending.config.lineId ?? "new"}:${allergenPending.conflicts.map((conflict) => conflict.allergen).join("|")}`}
          itemName={localizedName(
            allergenPending.config.item.nameFr,
            allergenPending.config.item.nameEn,
            locale,
          )}
          conflicts={allergenPending.conflicts}
          verifying={verifyingApproval}
          errorMessage={approvalError}
          onChooseElse={handleChooseElse}
          onConfirm={(pin) => {
            void handleConfirmAllergen(pin);
          }}
        />
      ) : null}

      {!allergenPending && sheet?.kind === "item" && activeSheetItem ? (
        <ModifierSheet
          key={`${sheet.item.id}:${sheet.config.lineId ?? "new"}`}
          item={activeSheetItem}
          config={sheet.config}
          soldOut={isMenuItemSoldOut(activeSheetItem, items86Set)}
          onClose={() => setSheet(null)}
          onRequestAdd={requestAddFromConfig}
        />
      ) : null}

      {!allergenPending && sheet?.kind === "cart" && selectedTable ? (
        <CartSheet
          snapshot={snapshot}
          table={selectedTable}
          lines={ordering.cart}
          issues={cartIssues}
          queued={ordering.sessionQueue}
          canSend={canSend}
          sending={ordering.sending}
          sentFlash={sentFlash}
          onClose={() => setSheet(null)}
          onEditLine={handleOpenLine}
          onToggleHeld={handleToggleHeld}
          onRemoveLine={handleRemoveLine}
          onResolveAllergen={handleResolveAllergen}
          onOpenSubstitute={(item) => setSheet({ kind: "substitutes", item })}
          onSend={() => {
            void handleSend();
          }}
          onCancelQueued={handleCancelQueued}
          onRetryQueued={handleRetryQueued}
        />
      ) : null}

      {!allergenPending && sheet?.kind === "substitutes" && selectedTable ? (
        <SubstitutesSheet
          item={sheet.item}
          snapshot={snapshot}
          table={selectedTable}
          onClose={() => setSheet(null)}
          onSelectSubstitute={handleSelectSubstitute}
        />
      ) : null}

      {checkId && !allergenPending ? (
        <CheckSheet
          key={checkId}
          token={session.token}
          venueId={session.venue.id}
          checkId={checkId}
          roles={session.venue.roles}
          onClose={() => setCheckId(null)}
          onUnauthorized={onUnauthorized}
        />
      ) : null}
    </View>
  );
}

/** Server ordering screen: auth gate + table/seat ordering (DESIGN.md 6.3 / 9.7). */
export default function ServerScreen() {
  const auth = useAuth();
  const { t } = useI18n();
  const { colors } = usePreferences();

  const handleUnauthorized = useCallback(() => {
    void auth.signOut();
  }, [auth]);

  if (auth.status === "loading") {
    return (
      <BootSkeleton
        colors={colors}
        appName={t("common.appName")}
        loadingLabel={t("common.loading")}
      />
    );
  }

  if (auth.status === "unauthenticated" || !auth.session) {
    return <HostSignIn />;
  }

  return <ServerOrderingView session={auth.session} onUnauthorized={handleUnauthorized} />;
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  centerState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing[5],
    padding: spacing[8],
  },
  offlineBanner: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    paddingHorizontal: spacing[6],
    paddingVertical: spacing[2],
    borderBottomWidth: 1,
  },
  bannerClose: {
    width: touch.minimum,
    height: touch.minimum,
    alignItems: "center",
    justifyContent: "center",
  },
  menuScroll: {
    paddingBottom: spacing[8],
  },
});
