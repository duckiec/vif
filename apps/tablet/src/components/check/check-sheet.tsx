import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import {
  activeCheckItems,
  buildSplitConfigFromDraft,
  computeDraftPlan,
  defaultSplitDraft,
  draftFromDetail,
  isManagerRoles,
  parseDraftAmounts,
  popUndo,
  pushUndo,
  remainingToAllocateCents,
} from "../../features/checks/model";
import type {
  AdjustmentKind,
  CheckDetail,
  CheckItem,
  SplitDraft,
  TabletSplitMode,
  TabletSplitPlan,
  TabletSplitProblem,
} from "../../features/checks/types";
import { useCheck } from "../../features/checks/use-check";
import { HostApiError, isNetworkError } from "../../features/host/api";
import { localizedName } from "../../features/ordering/model";
import { useI18n } from "../../providers/i18n-provider";
import { usePreferences } from "../../providers/preferences-provider";
import { radii, spacing, touch, typeStyle } from "../../theme/theme";
import { FieldLabel, HostButton, HostSheet, InlineNotice } from "../host/primitives";
import {
  AdjustmentSheet,
  type AdjustmentSubmission,
  adjustmentErrorText,
} from "./adjustment-sheet";
import { PaymentSheet } from "./payment-sheet";

type Translate = ReturnType<typeof useI18n>["t"];

const SPLIT_MODES: ReadonlyArray<{
  mode: TabletSplitMode;
  key: "splitModeSeat" | "splitModeItem" | "splitModeAmount" | "splitModeEqual";
}> = [
  { mode: "seat", key: "splitModeSeat" },
  { mode: "item", key: "splitModeItem" },
  { mode: "amount", key: "splitModeAmount" },
  { mode: "equal", key: "splitModeEqual" },
];

function planErrorText(errors: ReadonlyArray<TabletSplitProblem>, t: Translate): string {
  const first = errors[0];
  if (!first) {
    return t("checks.errorGeneric");
  }
  if (first.code === "no_items") {
    return t("checks.noItems");
  }
  if (first.code === "invalid_weights") {
    return t("checks.invalidWeights");
  }
  if (
    first.code === "amounts_mismatch" ||
    first.code === "invalid_amount" ||
    first.code === "invalid_groups"
  ) {
    return t("checks.amountsInvalid");
  }
  return t("checks.errorGeneric");
}

function splitLabel(
  split: TabletSplitPlan["splits"][number],
  index: number,
  detail: CheckDetail,
  locale: string,
  t: Translate,
): string {
  if (split.kind === "seat" && split.seat !== null) {
    return t("checks.seatLabel", { seat: split.seat });
  }
  if (split.kind === "item") {
    const names = split.itemIds
      .map((id) => detail.items.find((item) => item.id === id))
      .filter((item): item is CheckItem => Boolean(item))
      .map((item) => localizedName(item.nameFr, item.nameEn, locale));
    if (names.length > 0) {
      return names.join(", ");
    }
  }
  return t("checks.payerLabel", { index: index + 1 });
}

export function CheckSheet({
  token,
  venueId,
  checkId,
  roles,
  onClose,
  onUnauthorized,
}: {
  token: string;
  venueId: string;
  checkId: string;
  roles: ReadonlyArray<string>;
  onClose: () => void;
  onUnauthorized: () => void;
}) {
  const { t, locale, formatCurrency } = useI18n();
  const { colors } = usePreferences();
  const check = useCheck({ token, venueId, checkId, onUnauthorized });
  const detail = check.detail;
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [draft, setDraft] = useState<SplitDraft | null>(null);
  const [history, setHistory] = useState<SplitDraft[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [adjustment, setAdjustment] = useState<{
    kind: AdjustmentKind;
    item: CheckItem | null;
  } | null>(null);
  const [reopenOpen, setReopenOpen] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const initializedCheckRef = useRef<string | null>(null);
  const amountFocusGuardRef = useRef<number | null>(null);

  const isManager = isManagerRoles(roles);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (detail && initializedCheckRef.current !== detail.id) {
      initializedCheckRef.current = detail.id;
      setDraft(draftFromDetail(detail));
      setHistory([]);
    }
  }, [detail]);

  useEffect(() => {
    if (!notice) {
      return;
    }
    const timer = setTimeout(() => setNotice(null), 4_000);
    return () => clearTimeout(timer);
  }, [notice]);

  const applyDraft = useCallback(
    (updater: (current: SplitDraft) => SplitDraft, recordHistory = true): void => {
      setDraft((current) => {
        if (!current) {
          return current;
        }
        if (recordHistory) {
          setHistory((previous) => pushUndo(previous, current));
        }
        return updater(current);
      });
    },
    [],
  );

  const plan = useMemo(
    () => (detail && draft ? computeDraftPlan(detail, draft) : null),
    [detail, draft],
  );

  const handleUndo = useCallback((): void => {
    const undone = popUndo(history);
    if (undone.draft) {
      setDraft(undone.draft);
      setHistory(undone.history);
      setNotice(null);
      setActionError(null);
    }
  }, [history]);

  const handleResetSplits = useCallback(async (): Promise<void> => {
    if (!detail || !draft || detail.status !== "open") {
      return;
    }
    setNotice(null);
    setActionError(null);
    const hasSavedOpen = detail.splits.some((split) => split.status === "open");
    if (hasSavedOpen) {
      try {
        const next = await check.clearSplits();
        setDraft(defaultSplitDraft(next));
        setHistory([]);
        setNotice(t("checks.splitsCleared"));
      } catch (caught) {
        setActionError(adjustmentErrorText(caught, t));
      }
      return;
    }
    setHistory((previous) => pushUndo(previous, draft));
    setDraft(defaultSplitDraft(detail));
    setNotice(t("checks.splitsCleared"));
  }, [check, detail, draft, t]);

  const handleSaveSplits = useCallback(async (): Promise<void> => {
    if (!detail || !draft || detail.status !== "open" || !plan?.ok) {
      return;
    }
    const built = buildSplitConfigFromDraft(detail, draft);
    if (!built.ok) {
      setActionError(planErrorText(built.errors, t));
      return;
    }
    setNotice(null);
    setActionError(null);
    try {
      await check.saveSplits(built.config);
      setNotice(t("checks.splitsSaved"));
    } catch (caught) {
      setActionError(adjustmentErrorText(caught, t));
    }
  }, [check, detail, draft, plan, t]);

  const handleAdjustmentSubmit = useCallback(
    async (submission: AdjustmentSubmission): Promise<void> => {
      setNotice(null);
      setActionError(null);
      if (submission.kind === "void") {
        const next = await check.voidItem(submission.itemId, {
          reason: submission.reason,
          ...(submission.approvalId ? { approvalId: submission.approvalId } : {}),
        });
        setAdjustment(null);
        setDraft(defaultSplitDraft(next));
        setHistory([]);
        setNotice(t("checks.adjustmentSaved"));
        return;
      }
      if (submission.kind === "discount") {
        const next = await check.applyDiscount(
          submission.mode === "percent"
            ? {
                mode: "percent",
                percentBps: submission.percentBps,
                reason: submission.reason,
                ...(submission.approvalId ? { approvalId: submission.approvalId } : {}),
              }
            : {
                mode: "amount",
                amountCents: submission.amountCents,
                reason: submission.reason,
                ...(submission.approvalId ? { approvalId: submission.approvalId } : {}),
              },
        );
        setAdjustment(null);
        setDraft(defaultSplitDraft(next));
        setHistory([]);
        setNotice(t("checks.adjustmentSaved"));
        return;
      }
      const next = await check.applyComp({
        ...(submission.orderItemId ? { orderItemId: submission.orderItemId } : {}),
        reason: submission.reason,
        ...(submission.approvalId ? { approvalId: submission.approvalId } : {}),
      });
      setAdjustment(null);
      setDraft(defaultSplitDraft(next));
      setHistory([]);
      setNotice(t("checks.adjustmentSaved"));
    },
    [check, t],
  );

  const handleCloseCheck = useCallback(async (): Promise<void> => {
    if (!detail) {
      return;
    }
    if (detail.status !== "open" || detail.totals.balanceCents !== 0) {
      return;
    }
    setNotice(null);
    setActionError(null);
    try {
      const next = await check.closeCheck();
      setDraft(defaultSplitDraft(next));
      setHistory([]);
      setNotice(t("checks.closeSaved"));
    } catch (caught) {
      setActionError(adjustmentErrorText(caught, t));
    }
  }, [check, detail, t]);

  const handleReopen = useCallback(
    async (reason: string): Promise<void> => {
      setNotice(null);
      setActionError(null);
      const next = await check.reopenCheck(reason);
      setReopenOpen(false);
      setDraft(draftFromDetail(next));
      setHistory([]);
      setNotice(t("checks.reopenSaved"));
    },
    [check, t],
  );

  if (detail && adjustment) {
    return (
      <AdjustmentSheet
        kind={adjustment.kind}
        item={adjustment.item}
        checkId={checkId}
        venueId={venueId}
        token={token}
        roles={roles}
        pending={check.pending}
        onCancel={() => setAdjustment(null)}
        onSubmit={handleAdjustmentSubmit}
      />
    );
  }

  if (detail && reopenOpen) {
    return (
      <ReopenCheckSheet
        pending={check.pending}
        onCancel={() => setReopenOpen(false)}
        onSubmit={handleReopen}
      />
    );
  }

  if (detail && paymentOpen) {
    return (
      <PaymentSheet
        token={token}
        venueId={venueId}
        checkId={checkId}
        detail={detail}
        closeCheck={check.closeCheck}
        refreshCheck={check.refresh}
        onClose={() => setPaymentOpen(false)}
        onClosed={(next) => {
          setPaymentOpen(false);
          setDraft(defaultSplitDraft(next));
          setHistory([]);
          setNotice(t("checks.closeSaved"));
        }}
        onUnauthorized={onUnauthorized}
      />
    );
  }

  if (check.loading && !detail) {
    return (
      <HostSheet
        title={t("checks.open")}
        width={420}
        footer={<HostButton label={t("checks.closeSheet")} variant="secondary" onPress={onClose} />}
      >
        <Text style={[typeStyle("md"), { color: colors.ink2 }]}>{t("common.loading")}</Text>
      </HostSheet>
    );
  }

  if (!detail) {
    return (
      <HostSheet
        title={t("checks.open")}
        width={420}
        footer={<HostButton label={t("checks.closeSheet")} variant="secondary" onPress={onClose} />}
      >
        <InlineNotice message={t("checks.loadError")} tone="error" />
        <HostButton
          label={t("checks.retry")}
          icon="refresh-outline"
          variant="primary"
          onPress={() => {
            void check.refresh();
          }}
        />
      </HostSheet>
    );
  }

  const activeItems = activeCheckItems(detail);
  const open = detail.status === "open";
  const elapsedSeconds = Math.max(
    0,
    Math.floor(
      ((detail.closedAt ? Date.parse(detail.closedAt) : nowMs) - Date.parse(detail.openedAt)) /
        1000,
    ),
  );
  const elapsedMinutes = Math.floor(elapsedSeconds / 60);
  const isClosed = !open;
  const remainingCents = draft ? remainingToAllocateCents(detail, draft) : 0;
  const draftAmounts = draft ? parseDraftAmounts(draft) : { amountsCents: [], allValid: true };
  const hasInvalidAmountDraft =
    draft?.mode === "amount" &&
    draft.amountDrafts.some((text) => text.trim().length > 0) &&
    !draftAmounts.allValid;
  const sharedItemsExist = activeItems.some((item) => item.seat === null);
  const maxSeat = draft ? Math.max(1, ...draft.seats) : 1;

  return (
    <HostSheet
      title={t("checks.title", { reference: detail.reference })}
      width={820}
      footer={
        <View style={styles.footer}>
          <HostButton label={t("checks.closeSheet")} variant="secondary" onPress={onClose} />
          {open ? (
            <>
              {detail.totals.balanceCents > 0 ? (
                <HostButton
                  label={t("checks.pay")}
                  icon="card-outline"
                  variant="primary"
                  size="lg"
                  disabled={check.pending}
                  onPress={() => setPaymentOpen(true)}
                />
              ) : null}
              <HostButton
                label={t("checks.closeCheck")}
                icon="lock-closed-outline"
                variant={detail.totals.balanceCents === 0 ? "primary" : "secondary"}
                size="lg"
                disabled={detail.totals.balanceCents !== 0 || check.pending}
                onPress={() => {
                  void handleCloseCheck();
                }}
              />
            </>
          ) : isManager ? (
            <HostButton
              label={t("checks.reopenCheck")}
              icon="refresh-outline"
              variant="primary"
              size="lg"
              disabled={check.pending}
              onPress={() => setReopenOpen(true)}
            />
          ) : null}
        </View>
      }
    >
      <View style={styles.headerBlock}>
        <View style={styles.headerText}>
          <Text style={[typeStyle("xl", { weight: "600" }), { color: colors.ink }]}>
            {t("checks.tableSummary", { label: detail.tableLabel, covers: detail.covers })}
          </Text>
          <Text style={[typeStyle("sm"), { color: colors.ink2 }]}>
            {`${detail.status === "closed" ? t("checks.statusClosed") : t("checks.statusOpen")} · ${t("checks.total")} ${formatCurrency(detail.totals.totalCents / 100)}`}
            {` · ${elapsedMinutes} min`}
          </Text>
        </View>
        <View
          style={[
            styles.statusBadge,
            {
              backgroundColor: open ? colors.mossSoft : colors.stoneSoft,
              borderColor: open ? colors.moss : colors.stone,
            },
          ]}
        >
          <Text
            style={[
              typeStyle("xs", { weight: "600" }),
              { color: open ? colors.moss : colors.stone },
            ]}
          >
            {open ? t("checks.statusOpen") : t("checks.statusClosed")}
          </Text>
        </View>
      </View>

      {actionError ? <InlineNotice message={actionError} tone="error" /> : null}
      {notice ? <InlineNotice message={notice} tone="info" /> : null}
      {isClosed && !isManager ? (
        <View style={[styles.lockedRow, { backgroundColor: colors.surfaceSunken }]}>
          <Ionicons name="lock-closed-outline" size={16} color={colors.ink2} />
          <Text style={[typeStyle("sm"), { color: colors.ink2 }]}>
            {t("checks.reopenManagerOnly")}
          </Text>
        </View>
      ) : null}

      <View
        style={[
          styles.totalsCard,
          { backgroundColor: colors.surfaceSunken, borderColor: colors.line },
        ]}
      >
        <View style={styles.totalRow}>
          <Text style={[typeStyle("sm"), { color: colors.ink2 }]}>{t("checks.subtotal")}</Text>
          <Text style={[typeStyle("sm", { weight: "600", tabular: true }), { color: colors.ink }]}>
            {formatCurrency(detail.totals.subtotalCents / 100)}
          </Text>
        </View>
        {detail.totals.discountCents > 0 ? (
          <View style={styles.totalRow}>
            <Text style={[typeStyle("sm"), { color: colors.ink2 }]}>{t("checks.discounts")}</Text>
            <Text
              style={[typeStyle("sm", { weight: "600", tabular: true }), { color: colors.moss }]}
            >
              {`− ${formatCurrency(detail.totals.discountCents / 100)}`}
            </Text>
          </View>
        ) : null}
        <View style={styles.totalRow}>
          <Text style={[typeStyle("sm"), { color: colors.ink2 }]}>{t("checks.gst")}</Text>
          <Text style={[typeStyle("sm", { weight: "600", tabular: true }), { color: colors.ink }]}>
            {formatCurrency(detail.totals.gstCents / 100)}
          </Text>
        </View>
        <View style={styles.totalRow}>
          <Text style={[typeStyle("sm"), { color: colors.ink2 }]}>{t("checks.qst")}</Text>
          <Text style={[typeStyle("sm", { weight: "600", tabular: true }), { color: colors.ink }]}>
            {formatCurrency(detail.totals.qstCents / 100)}
          </Text>
        </View>
        {detail.totals.serviceChargeCents > 0 ? (
          <View style={styles.totalRow}>
            <Text style={[typeStyle("sm"), { color: colors.ink2 }]}>
              {t("checks.serviceCharge")}
            </Text>
            <Text
              style={[typeStyle("sm", { weight: "600", tabular: true }), { color: colors.ink }]}
            >
              {formatCurrency(detail.totals.serviceChargeCents / 100)}
            </Text>
          </View>
        ) : null}
        <View style={[styles.grandTotalRow, { borderTopColor: colors.lineStrong }]}>
          <Text style={[typeStyle("lg", { weight: "600" }), { color: colors.ink }]}>
            {t("checks.total")}
          </Text>
          <Text style={[typeStyle("xl", { weight: "600", tabular: true }), { color: colors.ink }]}>
            {formatCurrency(detail.totals.totalCents / 100)}
          </Text>
        </View>
        {detail.totals.paidCents > 0 ? (
          <View style={styles.totalRow}>
            <Text style={[typeStyle("sm"), { color: colors.ink2 }]}>{t("checks.paid")}</Text>
            <Text
              style={[typeStyle("sm", { weight: "600", tabular: true }), { color: colors.ink }]}
            >
              {formatCurrency(detail.totals.paidCents / 100)}
            </Text>
          </View>
        ) : null}
        {detail.totals.balanceCents !== 0 ? (
          <View style={styles.totalRow}>
            <Text style={[typeStyle("sm", { weight: "600" }), { color: colors.ink }]}>
              {t("checks.balance")}
            </Text>
            <Text
              style={[typeStyle("sm", { weight: "600", tabular: true }), { color: colors.ink }]}
            >
              {formatCurrency(detail.totals.balanceCents / 100)}
            </Text>
          </View>
        ) : null}
        <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>{t("checks.tipsExcluded")}</Text>
      </View>

      {open && detail.totals.balanceCents !== 0 ? (
        <Text style={[typeStyle("sm", { weight: "600" }), { color: colors.amber }]}>
          {t("checks.closeBlocked", {
            amount: formatCurrency(detail.totals.balanceCents / 100),
          })}
        </Text>
      ) : null}

      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text
            accessibilityRole="header"
            style={[typeStyle("lg", { weight: "600" }), { color: colors.ink }]}
          >
            {t("checks.itemsTitle")}
          </Text>
          {open ? (
            <View style={styles.headerActions}>
              <HostButton
                label={t("checks.discountAction")}
                icon="pricetag-outline"
                size="sm"
                variant="secondary"
                disabled={check.pending}
                onPress={() => setAdjustment({ kind: "discount", item: null })}
              />
              <HostButton
                label={t("checks.compAction")}
                icon="gift-outline"
                size="sm"
                variant="secondary"
                disabled={check.pending}
                onPress={() => setAdjustment({ kind: "comp", item: null })}
              />
            </View>
          ) : null}
        </View>

        {detail.items.length === 0 ? (
          <Text style={[typeStyle("sm"), { color: colors.ink2 }]}>{t("checks.noItems")}</Text>
        ) : (
          <View style={[styles.itemsCard, { borderColor: colors.line }]}>
            {detail.items.map((item) => {
              const voided = item.status === "voided";
              const itemName = localizedName(item.nameFr, item.nameEn, locale);
              const selectedForGroup =
                draft?.mode === "item" && draft.selectedItemIds.includes(item.id);
              const hasOverride = draft !== null && Object.hasOwn(draft.seatOverrides, item.id);
              const effectiveSeat =
                item.seat === null
                  ? null
                  : hasOverride
                    ? (draft?.seatOverrides[item.id] ?? item.seat)
                    : item.seat;
              return (
                <View
                  key={item.id}
                  style={[
                    styles.itemRow,
                    { borderBottomColor: colors.line, opacity: voided ? 0.55 : 1 },
                  ]}
                >
                  <View style={styles.itemHeader}>
                    {open && draft?.mode === "item" && !voided ? (
                      <Pressable
                        accessibilityRole="checkbox"
                        accessibilityLabel={t("checks.selectItemAria", { name: itemName })}
                        accessibilityState={{ checked: selectedForGroup }}
                        onPress={() =>
                          applyDraft(
                            (current) => ({
                              ...current,
                              selectedItemIds: current.selectedItemIds.includes(item.id)
                                ? current.selectedItemIds.filter((id) => id !== item.id)
                                : [...current.selectedItemIds, item.id],
                            }),
                            false,
                          )
                        }
                        style={styles.checkHit}
                      >
                        <Ionicons
                          name={selectedForGroup ? "checkbox" : "square-outline"}
                          size={22}
                          color={selectedForGroup ? colors.accent : colors.ink2}
                        />
                      </Pressable>
                    ) : null}
                    <View style={[styles.seatChip, { backgroundColor: colors.surfaceSunken }]}>
                      <Text style={[typeStyle("xs", { weight: "600" }), { color: colors.ink2 }]}>
                        {effectiveSeat === null
                          ? t("checks.shared")
                          : t("checks.seatLabel", { seat: effectiveSeat })}
                      </Text>
                    </View>
                    <Text
                      numberOfLines={2}
                      style={[
                        typeStyle("md", { weight: "600" }),
                        styles.flex,
                        { color: colors.ink },
                      ]}
                    >
                      {`${t("ordering.qtyTimes", { qty: item.qty })} ${itemName}`}
                    </Text>
                    {voided ? (
                      <View style={[styles.badge, { backgroundColor: colors.stoneSoft }]}>
                        <Text style={[typeStyle("xs", { weight: "600" }), { color: colors.stone }]}>
                          {t("checks.itemVoided")}
                        </Text>
                      </View>
                    ) : null}
                    <Text
                      style={[
                        typeStyle("md", { weight: "600", tabular: true }),
                        { color: colors.ink },
                      ]}
                    >
                      {formatCurrency(item.lineTotalCents / 100)}
                    </Text>
                  </View>
                  {item.modifiers.length > 0 ? (
                    <Text style={[typeStyle("sm"), { color: colors.ink2 }]}>
                      {item.modifiers
                        .map((modifier) => localizedName(modifier.nameFr, modifier.nameEn, locale))
                        .join(", ")}
                    </Text>
                  ) : null}
                  {item.notes ? (
                    <Text style={[typeStyle("sm"), { color: colors.ink2 }]}>
                      {t("ordering.noteLine", { note: item.notes })}
                    </Text>
                  ) : null}
                  {open && !voided ? (
                    <View style={styles.itemActions}>
                      {draft?.mode === "seat" && effectiveSeat !== null ? (
                        <>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={t("checks.moveSeatPrev", {
                              name: itemName,
                              seat: Math.max(1, effectiveSeat - 1),
                            })}
                            accessibilityState={{ disabled: effectiveSeat <= 1 }}
                            disabled={effectiveSeat <= 1}
                            onPress={() =>
                              applyDraft((current) => ({
                                ...current,
                                seatOverrides: {
                                  ...current.seatOverrides,
                                  [item.id]: effectiveSeat - 1,
                                },
                              }))
                            }
                            style={[
                              styles.iconButton,
                              {
                                backgroundColor: colors.surfaceRaised,
                                borderColor: colors.line,
                                opacity: effectiveSeat <= 1 ? 0.4 : 1,
                              },
                            ]}
                          >
                            <Ionicons name="chevron-back-outline" size={18} color={colors.ink} />
                          </Pressable>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={t("checks.moveSeatNext", {
                              name: itemName,
                              seat: Math.min(maxSeat, effectiveSeat + 1),
                            })}
                            accessibilityState={{ disabled: effectiveSeat >= maxSeat }}
                            disabled={effectiveSeat >= maxSeat}
                            onPress={() =>
                              applyDraft((current) => ({
                                ...current,
                                seatOverrides: {
                                  ...current.seatOverrides,
                                  [item.id]: Math.min(maxSeat, effectiveSeat + 1),
                                },
                              }))
                            }
                            style={[
                              styles.iconButton,
                              {
                                backgroundColor: colors.surfaceRaised,
                                borderColor: colors.line,
                                opacity: effectiveSeat >= maxSeat ? 0.4 : 1,
                              },
                            ]}
                          >
                            <Ionicons name="chevron-forward-outline" size={18} color={colors.ink} />
                          </Pressable>
                        </>
                      ) : null}
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t("checks.voidItemAria", { name: itemName })}
                        disabled={check.pending}
                        onPress={() => setAdjustment({ kind: "void", item })}
                        style={[
                          styles.iconButton,
                          { backgroundColor: colors.surfaceRaised, borderColor: colors.line },
                        ]}
                      >
                        <Ionicons name="trash-outline" size={18} color={colors.red} />
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t("checks.compItemAria", { name: itemName })}
                        disabled={check.pending}
                        onPress={() => setAdjustment({ kind: "comp", item })}
                        style={[
                          styles.iconButton,
                          { backgroundColor: colors.surfaceRaised, borderColor: colors.line },
                        ]}
                      >
                        <Ionicons name="gift-outline" size={18} color={colors.ink} />
                      </Pressable>
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        )}
      </View>

      {open && draft && plan ? (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text
              accessibilityRole="header"
              style={[typeStyle("lg", { weight: "600" }), { color: colors.ink }]}
            >
              {t("checks.splitTitle")}
            </Text>
            <View style={styles.headerActions}>
              <HostButton
                label={t("checks.undoAction")}
                icon="arrow-undo-outline"
                size="sm"
                variant="ghost"
                disabled={history.length === 0 || check.pending}
                onPress={handleUndo}
              />
              <HostButton
                label={t("checks.resetSplits")}
                icon="refresh-outline"
                size="sm"
                variant="secondary"
                disabled={check.pending}
                onPress={() => {
                  void handleResetSplits();
                }}
              />
            </View>
          </View>

          <View style={styles.modeRow} accessibilityLabel={t("checks.splitModeAria")}>
            {SPLIT_MODES.map((entry) => {
              const selected = draft.mode === entry.mode;
              return (
                <Pressable
                  key={entry.mode}
                  accessibilityRole="button"
                  accessibilityLabel={t(`checks.${entry.key}`)}
                  accessibilityState={{ selected }}
                  onPress={() => {
                    if (!selected) {
                      applyDraft((current) => ({
                        ...current,
                        mode: entry.mode,
                        selectedItemIds: [],
                      }));
                    }
                  }}
                  style={[
                    styles.modeChip,
                    {
                      backgroundColor: selected ? colors.accent : colors.surfaceRaised,
                      borderColor: selected ? colors.accent : colors.line,
                    },
                  ]}
                >
                  <Text
                    style={[
                      typeStyle("sm", { weight: "600" }),
                      { color: selected ? colors.accentInk : colors.ink2 },
                    ]}
                  >
                    {t(`checks.${entry.key}`)}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {draft.mode === "seat" && sharedItemsExist ? (
            <View style={styles.sharedWeights}>
              <FieldLabel>{t("checks.sharedWeightsTitle")}</FieldLabel>
              <View style={styles.weightRow}>
                {draft.seats.map((seat) => {
                  const weight = draft.sharedWeights[String(seat)] ?? 1;
                  return (
                    <View
                      key={seat}
                      style={[
                        styles.weightBox,
                        { backgroundColor: colors.surfaceSunken, borderColor: colors.line },
                      ]}
                    >
                      <Text style={[typeStyle("xs", { weight: "600" }), { color: colors.ink }]}>
                        {t("checks.sharedWeightSeat", { seat })}
                      </Text>
                      <View style={styles.stepper}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={t("checks.weightDecrease", { seat })}
                          disabled={weight <= 0}
                          onPress={() =>
                            applyDraft((current) => ({
                              ...current,
                              sharedWeights: {
                                ...current.sharedWeights,
                                [String(seat)]: Math.max(0, weight - 1),
                              },
                            }))
                          }
                          style={styles.stepperButton}
                        >
                          <Ionicons name="remove-outline" size={18} color={colors.ink} />
                        </Pressable>
                        <Text
                          style={[
                            typeStyle("md", { weight: "600", tabular: true }),
                            { color: colors.ink },
                          ]}
                        >
                          {weight}
                        </Text>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={t("checks.weightIncrease", { seat })}
                          disabled={weight >= 99}
                          onPress={() =>
                            applyDraft((current) => ({
                              ...current,
                              sharedWeights: {
                                ...current.sharedWeights,
                                [String(seat)]: Math.min(99, weight + 1),
                              },
                            }))
                          }
                          style={styles.stepperButton}
                        >
                          <Ionicons name="add-outline" size={18} color={colors.ink} />
                        </Pressable>
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>
          ) : null}

          {draft.mode === "item" ? (
            <View style={styles.itemModeRow}>
              <HostButton
                label={t("checks.createAddition")}
                icon="add-circle-outline"
                size="sm"
                variant="secondary"
                disabled={draft.selectedItemIds.length === 0 || check.pending}
                onPress={() =>
                  applyDraft((current) => {
                    const selected = new Set(current.selectedItemIds);
                    if (selected.size === 0) {
                      return current;
                    }
                    const remainingGroups = current.itemGroups
                      .map((group) => group.filter((id) => !selected.has(id)))
                      .filter((group) => group.length > 0);
                    const chosen = activeItems
                      .filter((item) => selected.has(item.id))
                      .map((item) => item.id);
                    if (chosen.length === 0) {
                      return current;
                    }
                    return {
                      ...current,
                      itemGroups: [...remainingGroups, chosen],
                      selectedItemIds: [],
                    };
                  })
                }
              />
              <HostButton
                label={t("checks.resetGroups")}
                icon="git-branch-outline"
                size="sm"
                variant="ghost"
                disabled={check.pending}
                onPress={() =>
                  applyDraft((current) => ({
                    ...current,
                    itemGroups: activeItems.map((item) => [item.id]),
                    selectedItemIds: [],
                  }))
                }
              />
            </View>
          ) : null}

          {draft.mode === "amount" ? (
            <View style={styles.amountSection}>
              {draft.amountDrafts.map((value, index) => (
                // Payer rows are positional; the index is the payer identity.
                // biome-ignore lint/suspicious/noArrayIndexKey: payer rows are positional
                <View key={index} style={styles.amountRow}>
                  <TextInput
                    accessibilityLabel={t("checks.amountPayer", { index: index + 1 })}
                    value={value}
                    onFocus={() => {
                      if (amountFocusGuardRef.current !== index && draft) {
                        amountFocusGuardRef.current = index;
                        setHistory((previous) => pushUndo(previous, draft));
                      }
                    }}
                    onBlur={() => {
                      amountFocusGuardRef.current = null;
                    }}
                    onChangeText={(text) =>
                      applyDraft((current) => {
                        const next = [...current.amountDrafts];
                        next[index] = text;
                        return { ...current, amountDrafts: next };
                      }, false)
                    }
                    keyboardType="decimal-pad"
                    placeholder={t("checks.amountPlaceholder")}
                    placeholderTextColor={colors.ink2}
                    style={[
                      styles.amountInput,
                      typeStyle("md", { weight: "600", tabular: true }),
                      {
                        color: colors.ink,
                        backgroundColor: colors.surfaceSunken,
                        borderColor: colors.lineStrong,
                      },
                    ]}
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t("checks.removePayer", { index: index + 1 })}
                    disabled={draft.amountDrafts.length <= 1}
                    onPress={() =>
                      applyDraft((current) => ({
                        ...current,
                        amountDrafts: current.amountDrafts.filter(
                          (_, draftIndex) => draftIndex !== index,
                        ),
                      }))
                    }
                    style={[
                      styles.iconButton,
                      {
                        backgroundColor: colors.surfaceRaised,
                        borderColor: colors.line,
                        opacity: draft.amountDrafts.length <= 1 ? 0.4 : 1,
                      },
                    ]}
                  >
                    <Ionicons name="close-outline" size={18} color={colors.ink} />
                  </Pressable>
                </View>
              ))}
              <View style={styles.amountFooter}>
                <HostButton
                  label={t("checks.addPayer")}
                  icon="add-outline"
                  size="sm"
                  variant="secondary"
                  disabled={draft.amountDrafts.length >= 20}
                  onPress={() =>
                    applyDraft((current) => ({
                      ...current,
                      amountDrafts: [...current.amountDrafts, ""],
                    }))
                  }
                />
                <Text
                  style={[
                    typeStyle("sm", { weight: "600", tabular: true }),
                    {
                      color:
                        remainingCents === 0 && draftAmounts.allValid ? colors.moss : colors.amber,
                    },
                  ]}
                >
                  {t("checks.remaining", {
                    amount: formatCurrency(remainingCents / 100),
                  })}
                </Text>
              </View>
              {hasInvalidAmountDraft ? (
                <Text accessibilityRole="alert" style={[typeStyle("xs"), { color: colors.red }]}>
                  {t("checks.amountsInvalid")}
                </Text>
              ) : null}
            </View>
          ) : null}

          {draft.mode === "equal" ? (
            <View style={styles.waysRow}>
              <FieldLabel>{t("checks.equalWays")}</FieldLabel>
              <View
                style={[
                  styles.wayControls,
                  { backgroundColor: colors.surfaceSunken, borderColor: colors.line },
                ]}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("checks.waysDecrease")}
                  disabled={draft.ways <= 2}
                  onPress={() =>
                    applyDraft((current) => ({
                      ...current,
                      ways: Math.max(2, current.ways - 1),
                    }))
                  }
                  style={styles.stepperButton}
                >
                  <Ionicons name="remove-outline" size={20} color={colors.ink} />
                </Pressable>
                <Text
                  style={[typeStyle("lg", { weight: "600", tabular: true }), { color: colors.ink }]}
                >
                  {t("checks.waysCount", { count: draft.ways })}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("checks.waysIncrease")}
                  disabled={draft.ways >= 20}
                  onPress={() =>
                    applyDraft((current) => ({
                      ...current,
                      ways: Math.min(20, current.ways + 1),
                    }))
                  }
                  style={styles.stepperButton}
                >
                  <Ionicons name="add-outline" size={20} color={colors.ink} />
                </Pressable>
              </View>
            </View>
          ) : null}

          {plan.ok ? (
            <View style={styles.splitsList}>
              {plan.plan.splits.map((split, index) => (
                <View
                  key={split.key}
                  style={[
                    styles.splitCard,
                    { backgroundColor: colors.surfaceSunken, borderColor: colors.line },
                  ]}
                >
                  <View style={styles.splitCardHeader}>
                    <Text
                      numberOfLines={2}
                      style={[
                        typeStyle("md", { weight: "600" }),
                        styles.flex,
                        { color: colors.ink },
                      ]}
                    >
                      {splitLabel(split, index, detail, locale, t)}
                    </Text>
                    {split.sharedItemIds.length > 0 ? (
                      <View style={[styles.badge, { backgroundColor: colors.surfaceRaised }]}>
                        <Text style={[typeStyle("xs", { weight: "600" }), { color: colors.ink2 }]}>
                          {t("checks.shared")}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text
                    style={[
                      typeStyle("lg", { weight: "600", tabular: true }),
                      { color: colors.ink },
                    ]}
                  >
                    {t("checks.splitLineTotal", {
                      amount: formatCurrency(split.totalCents / 100),
                    })}
                  </Text>
                  <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>
                    {t("checks.splitLineSubtotal", {
                      amount: formatCurrency(split.subtotalCents / 100),
                    })}
                  </Text>
                  {split.discountCents > 0 ? (
                    <Text style={[typeStyle("xs"), { color: colors.moss }]}>
                      {t("checks.splitLineDiscount", {
                        amount: formatCurrency(split.discountCents / 100),
                      })}
                    </Text>
                  ) : null}
                  <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>
                    {`${t("checks.splitLineGst", {
                      amount: formatCurrency(split.gstCents / 100),
                    })} · ${t("checks.splitLineQst", {
                      amount: formatCurrency(split.qstCents / 100),
                    })}`}
                  </Text>
                  {split.serviceChargeCents > 0 ? (
                    <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>
                      {t("checks.splitLineService", {
                        amount: formatCurrency(split.serviceChargeCents / 100),
                      })}
                    </Text>
                  ) : null}
                </View>
              ))}
            </View>
          ) : (
            <InlineNotice message={planErrorText(plan.errors, t)} tone="warning" />
          )}

          <View style={styles.splitFooter}>
            <View style={styles.splitTotals}>
              <Text style={[typeStyle("sm", { weight: "600" }), { color: colors.ink }]}>
                {`${t("checks.total")} ${formatCurrency(detail.totals.totalCents / 100)}`}
              </Text>
              <View style={styles.balanceRow}>
                {plan.ok && plan.plan.balanced ? (
                  <>
                    <Ionicons name="checkmark-circle-outline" size={18} color={colors.moss} />
                    <Text style={[typeStyle("sm", { weight: "600" }), { color: colors.moss }]}>
                      {t("checks.balanced")}
                    </Text>
                  </>
                ) : (
                  <Text style={[typeStyle("sm", { weight: "600" }), { color: colors.red }]}>
                    {t("checks.splitDifference", {
                      amount: formatCurrency(
                        (plan.ok ? plan.plan.differenceCents : remainingCents) / 100,
                      ),
                    })}
                  </Text>
                )}
              </View>
            </View>
            <HostButton
              label={t("checks.saveSplits")}
              icon="receipt-outline"
              variant="primary"
              size="lg"
              disabled={
                !plan.ok || check.pending || (draft.mode === "amount" && remainingCents !== 0)
              }
              onPress={() => {
                void handleSaveSplits();
              }}
            />
          </View>
        </View>
      ) : null}

      {!open && detail.splits.length > 0 ? (
        <View style={styles.section}>
          <Text
            accessibilityRole="header"
            style={[typeStyle("lg", { weight: "600" }), { color: colors.ink }]}
          >
            {t("checks.splitTitle")}
          </Text>
          {detail.splits.map((split, index) => (
            <View
              key={split.id}
              style={[
                styles.splitCard,
                { backgroundColor: colors.surfaceSunken, borderColor: colors.line },
              ]}
            >
              <Text style={[typeStyle("sm", { weight: "600" }), { color: colors.ink }]}>
                {split.kind === "seat" && split.seat !== null
                  ? t("checks.seatLabel", { seat: split.seat })
                  : t("checks.payerLabel", { index: index + 1 })}
              </Text>
              <Text
                style={[typeStyle("md", { weight: "600", tabular: true }), { color: colors.ink }]}
              >
                {t("checks.splitLineTotal", {
                  amount: formatCurrency(split.amountCents / 100),
                })}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>{t("checks.nonFiscalNotice")}</Text>
    </HostSheet>
  );
}

function ReopenCheckSheet({
  pending,
  onCancel,
  onSubmit,
}: {
  pending: boolean;
  onCancel: () => void;
  onSubmit: (reason: string) => Promise<void>;
}) {
  const { t } = useI18n();
  const { colors } = usePreferences();
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const trimmed = reason.trim();
  const valid = trimmed.length >= 3 && !submitting && !pending;

  const submit = async (): Promise<void> => {
    if (!valid) {
      return;
    }
    setSubmitting(true);
    setErrorMessage(null);
    try {
      await onSubmit(trimmed);
    } catch (caught) {
      if (caught instanceof HostApiError && isNetworkError(caught)) {
        setErrorMessage(t("checks.errorGeneric"));
      } else {
        setErrorMessage(adjustmentErrorText(caught, t));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <HostSheet
      title={t("checks.reopenTitle")}
      width={480}
      footer={
        <View style={styles.footer}>
          <HostButton label={t("checks.cancel")} variant="secondary" onPress={onCancel} />
          <HostButton
            label={submitting || pending ? t("checks.processing") : t("checks.confirm")}
            variant="primary"
            size="lg"
            disabled={!valid}
            onPress={() => {
              void submit();
            }}
          />
        </View>
      }
    >
      <Text style={[typeStyle("base"), { color: colors.ink2 }]}>{t("checks.reopenBody")}</Text>
      <FieldLabel>{t("checks.reopenReasonLabel")}</FieldLabel>
      <TextInput
        accessibilityLabel={t("checks.reopenReasonLabel")}
        value={reason}
        onChangeText={setReason}
        placeholder={t("checks.reopenReasonPlaceholder")}
        placeholderTextColor={colors.ink2}
        multiline
        numberOfLines={2}
        maxLength={240}
        style={[
          styles.reopenInput,
          typeStyle("md"),
          {
            color: colors.ink,
            backgroundColor: colors.surfaceSunken,
            borderColor: colors.lineStrong,
          },
        ]}
      />
      <View style={styles.presetRow}>
        {[t("checks.reasonPresetError"), t("checks.reasonPresetGoodwill")].map((preset) => (
          <Pressable
            key={preset}
            accessibilityRole="button"
            accessibilityLabel={preset}
            onPress={() => setReason(preset)}
            style={[
              styles.presetChip,
              { backgroundColor: colors.surfaceRaised, borderColor: colors.line },
            ]}
          >
            <Text style={[typeStyle("xs", { weight: "600" }), { color: colors.ink }]}>
              {preset}
            </Text>
          </Pressable>
        ))}
      </View>
      {reason.length > 0 && trimmed.length < 3 ? (
        <Text accessibilityRole="alert" style={[typeStyle("xs"), { color: colors.red }]}>
          {t("checks.reasonInvalid")}
        </Text>
      ) : null}
      {errorMessage ? <InlineNotice message={errorMessage} tone="error" /> : null}
    </HostSheet>
  );
}

const styles = StyleSheet.create({
  footer: {
    flex: 1,
    flexDirection: "row",
    justifyContent: "flex-end",
    flexWrap: "wrap",
    gap: spacing[4],
  },
  flex: {
    flex: 1,
  },
  headerBlock: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing[4],
  },
  headerText: {
    flex: 1,
    gap: spacing[2],
  },
  statusBadge: {
    minHeight: 32,
    paddingHorizontal: spacing[4],
    borderRadius: radii.full,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  lockedRow: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    paddingHorizontal: spacing[4],
    borderRadius: radii.md,
  },
  totalsCard: {
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing[5],
    gap: spacing[3],
  },
  totalRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing[4],
  },
  grandTotalRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing[4],
    borderTopWidth: 1,
    paddingTop: spacing[3],
  },
  section: {
    gap: spacing[4],
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: spacing[3],
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    flexWrap: "wrap",
  },
  itemsCard: {
    borderRadius: radii.lg,
    borderWidth: 1,
    paddingHorizontal: spacing[5],
  },
  itemRow: {
    paddingVertical: spacing[4],
    gap: spacing[2],
    borderBottomWidth: 1,
  },
  itemHeader: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: spacing[3],
  },
  checkHit: {
    width: touch.minimum,
    height: touch.minimum,
    alignItems: "center",
    justifyContent: "center",
  },
  seatChip: {
    paddingHorizontal: spacing[3],
    paddingVertical: 3,
    borderRadius: radii.full,
  },
  badge: {
    paddingHorizontal: spacing[3],
    paddingVertical: 2,
    borderRadius: radii.full,
  },
  itemActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    flexWrap: "wrap",
  },
  iconButton: {
    width: touch.minimum,
    height: touch.minimum,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  modeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing[3],
  },
  modeChip: {
    minHeight: touch.minimum,
    minWidth: touch.minimum,
    paddingHorizontal: spacing[4],
    borderRadius: radii.full,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  sharedWeights: {
    gap: spacing[3],
  },
  weightRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing[3],
  },
  weightBox: {
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
    gap: spacing[2],
  },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing[3],
  },
  stepperButton: {
    width: touch.minimum,
    height: touch.minimum,
    alignItems: "center",
    justifyContent: "center",
  },
  itemModeRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: spacing[3],
  },
  amountSection: {
    gap: spacing[3],
  },
  amountRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
  },
  amountInput: {
    minHeight: touch.minimum,
    flex: 1,
    maxWidth: 260,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing[5],
    paddingVertical: spacing[3],
  },
  amountFooter: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: spacing[4],
  },
  waysRow: {
    gap: spacing[3],
  },
  wayControls: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[4],
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing[3],
  },
  splitsList: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing[4],
  },
  splitCard: {
    minWidth: 220,
    flexGrow: 1,
    flexBasis: 220,
    maxWidth: 360,
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing[4],
    gap: spacing[2],
  },
  splitCardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
  },
  splitFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: spacing[4],
  },
  splitTotals: {
    gap: spacing[2],
  },
  balanceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[2],
  },
  reopenInput: {
    minHeight: 64,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
    textAlignVertical: "top",
  },
  presetRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing[3],
  },
  presetChip: {
    minHeight: 44,
    paddingHorizontal: spacing[4],
    borderRadius: radii.full,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
