import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import type { CheckDetail } from "../../features/checks/types";
import { HostApiError } from "../../features/host/api";
import {
  createPaymentIntent,
  fetchPaymentContext,
  fetchPaymentList,
  savePaymentReceipt,
} from "../../features/payments/api";
import {
  buildPaymentIntentPayload,
  buildReceiptPayload,
  calculateTipCents,
  tipPresets as computeTipPresets,
  createPaymentIdempotencyKey,
  customTipCents,
  customTipPercentBps,
  formatAmountInput,
  isTerminalOffline,
  isValidEmail,
  isValidPhone,
  parseAmountInput,
  paymentChargeCents,
  preTaxSubtotalCents,
  quickCashAmounts,
  validateCashTender,
  validatePaymentForm,
} from "../../features/payments/model";
import type {
  PaymentContext,
  PaymentIntent,
  PaymentIntentStatus,
  PaymentList,
  PaymentMethod,
  PaymentTerminal,
  ReceiptChannel,
} from "../../features/payments/types";
import { useI18n } from "../../providers/i18n-provider";
import { usePreferences } from "../../providers/preferences-provider";
import { radii, spacing, touch, typeStyle } from "../../theme/theme";
import { FieldLabel, HostButton, HostSheet, InlineNotice } from "../host/primitives";

type Translate = ReturnType<typeof useI18n>["t"];
type UiStatus =
  | "idle"
  | "sent"
  | "waiting"
  | "approved"
  | "declined"
  | "timeout"
  | "queued_offline"
  | "cancelled"
  | "failed";

type TipChoice = "none" | 1500 | 1800 | 2000 | "custom";

const RECEIPT_CHANNELS: ReadonlyArray<{
  channel: ReceiptChannel;
  labelKey:
    | "payments.receiptNone"
    | "payments.receiptEmail"
    | "payments.receiptSms"
    | "payments.receiptPrint";
  testID: string;
}> = [
  { channel: "none", labelKey: "payments.receiptNone", testID: "payment-receipt-none" },
  { channel: "email", labelKey: "payments.receiptEmail", testID: "payment-receipt-email" },
  { channel: "sms", labelKey: "payments.receiptSms", testID: "payment-receipt-sms" },
  { channel: "print", labelKey: "payments.receiptPrint", testID: "payment-receipt-print" },
];

function mapIntentStatus(status: PaymentIntentStatus): UiStatus {
  switch (status) {
    case "approved":
      return "approved";
    case "declined":
      return "declined";
    case "timeout":
      return "timeout";
    case "queued_offline":
      return "queued_offline";
    case "failed":
      return "failed";
    default:
      return "timeout";
  }
}

function terminalHealthLabel(health: string, t: Translate): string {
  if (health === "healthy") {
    return t("payments.terminalHealthy");
  }
  if (health === "degraded") {
    return t("payments.terminalDegraded");
  }
  if (health === "offline") {
    return t("payments.terminalOffline");
  }
  return t("payments.terminalUnknown");
}

function paymentProviderLabel(provider: string, t: Translate): string {
  if (provider === "cash") {
    return t("payments.paymentMethodCash");
  }
  if (provider === "moneris_manual") {
    return t("payments.paymentMethodStandalone");
  }
  return t("payments.paymentMethodTerminal");
}

function errorText(error: HostApiError, t: Translate): string {
  if (error.code === "network" || error.code === "aborted") {
    return t("payments.networkError");
  }
  if (error.code === "unauthorized") {
    return t("payments.conflictMessage");
  }
  if (error.fieldCode === "terminal_offline" || error.fieldCode === "manual_reference_required") {
    return t("payments.terminalOfflineError");
  }
  if (error.fieldCode === "not_connected" || error.fieldCode === "reauth_required") {
    return t("payments.notConnectedError");
  }
  if (error.fieldCode === "amount_exceeds_balance") {
    return t("payments.amountExceeds");
  }
  if (error.fieldCode === "cash_tendered_insufficient") {
    return t("payments.cashTenderedInvalid");
  }
  return t("payments.conflictMessage");
}

export function PaymentSheet({
  token,
  venueId,
  checkId,
  detail,
  closeCheck,
  refreshCheck,
  onClose,
  onClosed,
  onUnauthorized,
}: {
  token: string;
  venueId: string;
  checkId: string;
  detail: CheckDetail;
  closeCheck: () => Promise<CheckDetail>;
  refreshCheck: () => Promise<void>;
  onClose: () => void;
  onClosed: (next: CheckDetail) => void;
  onUnauthorized: () => void;
}) {
  const { t, locale, formatCurrency, formatPercent } = useI18n();
  const { colors } = usePreferences();
  const [reloadKey, setReloadKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [context, setContext] = useState<PaymentContext | null>(null);
  const [list, setList] = useState<PaymentList | null>(null);
  const [method, setMethod] = useState<PaymentMethod>("terminal");
  const [selectedTerminalId, setSelectedTerminalId] = useState<string | null>(null);
  const [tipChoice, setTipChoice] = useState<TipChoice>("none");
  const [customTipText, setCustomTipText] = useState("");
  const [amountText, setAmountText] = useState(() =>
    formatAmountInput(detail.totals.balanceCents, locale),
  );
  const [cashTenderedText, setCashTenderedText] = useState("");
  const [cashTouched, setCashTouched] = useState(false);
  const [standaloneReference, setStandaloneReference] = useState("");
  const [status, setStatus] = useState<UiStatus>("idle");
  const [result, setResult] = useState<PaymentIntent | null>(null);
  const [lastApproved, setLastApproved] = useState<PaymentIntent | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [confirmation, setConfirmation] = useState(false);
  const [closeConfirm, setCloseConfirm] = useState(false);
  const [closing, setClosing] = useState(false);
  const [closeError, setCloseError] = useState<string | null>(null);
  const [receiptChannel, setReceiptChannel] = useState<ReceiptChannel>("none");
  const [receiptDestination, setReceiptDestination] = useState("");
  const [receiptNotice, setReceiptNotice] = useState<string | null>(null);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const [savingReceipt, setSavingReceipt] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const attemptRef = useRef<{ fingerprint: string; key: string } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(0);
  const startedAtRef = useRef<number>(0);
  const mountedRef = useRef(true);
  const lastUnauthorizedRef = useRef(false);

  const balanceCents = detail.totals.balanceCents;
  const open = detail.status === "open";

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const handleUnauthorizedError = useCallback(
    (error: HostApiError): void => {
      if (error.status === 401) {
        if (!lastUnauthorizedRef.current) {
          lastUnauthorizedRef.current = true;
          onUnauthorized();
        }
        return;
      }
      lastUnauthorizedRef.current = false;
    },
    [onUnauthorized],
  );

  // Initial readback and terminal context. Reloading resolves in-progress
  // payments from server truth (AT-PAY-06/07/17) without creating a new intent.
  useEffect(() => {
    void reloadKey;
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setLoadError(false);
    void Promise.all([
      fetchPaymentContext(token, venueId, controller.signal),
      fetchPaymentList(token, venueId, checkId, controller.signal),
    ])
      .then(([nextContext, nextList]) => {
        if (!active || !mountedRef.current) {
          return;
        }
        setContext(nextContext);
        setList(nextList);
        const firstHealthy =
          nextContext.terminals.find((terminal) => terminal.health === "healthy") ??
          nextContext.terminals[0] ??
          null;
        setSelectedTerminalId((current) => {
          if (current && nextContext.terminals.some((entry) => entry.terminalId === current)) {
            return current;
          }
          return firstHealthy?.terminalId ?? null;
        });
        const latest = nextList.intents[0] ?? null;
        if (latest) {
          const ageMs = Date.now() - Date.parse(latest.updatedAt);
          if (
            latest.status === "timeout" ||
            latest.status === "queued_offline" ||
            latest.status === "sent" ||
            latest.status === "waiting" ||
            latest.status === "pending"
          ) {
            setResult(latest);
            setStatus(mapIntentStatus(latest.status));
            setMethod(latest.method);
            if (latest.terminalId) {
              setSelectedTerminalId(latest.terminalId);
            }
          } else if (
            latest.status === "approved" &&
            detail.status === "open" &&
            Number.isFinite(ageMs) &&
            ageMs < 15 * 60 * 1000
          ) {
            setResult(latest);
            setLastApproved(latest);
            setStatus("approved");
            setMethod(latest.method);
            setReceiptChannel(latest.receiptChannel);
            if (latest.terminalId) {
              setSelectedTerminalId(latest.terminalId);
            }
          }
        }
        setLoading(false);
        if ((latest && latest.status === "approved") || nextList.payments.length > 0) {
          void refreshCheck();
        }
      })
      .catch((caught: unknown) => {
        if (!active || !mountedRef.current) {
          return;
        }
        if (caught instanceof HostApiError) {
          handleUnauthorizedError(caught);
        }
        setLoadError(true);
        setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [token, venueId, checkId, reloadKey, detail.status, refreshCheck, handleUnauthorizedError]);

  // Keep the default tender amount aligned to server truth as payments land.
  useEffect(() => {
    setAmountText(formatAmountInput(balanceCents, locale));
  }, [balanceCents, locale]);

  const preTaxCents = preTaxSubtotalCents(detail.totals);
  const presets = useMemo(() => computeTipPresets(preTaxCents), [preTaxCents]);
  const customTipParsed = customTipCents(preTaxCents, customTipText);
  const customTipInvalid =
    tipChoice === "custom" && customTipText.trim().length > 0 && customTipParsed === null;
  const tipCents =
    tipChoice === "custom"
      ? (customTipParsed ?? 0)
      : tipChoice === "none"
        ? 0
        : calculateTipCents(preTaxCents, tipChoice);
  const customPercentBps =
    tipChoice === "custom" && tipCents > 0 ? customTipPercentBps(preTaxCents, tipCents) : 0;
  const amountCents = parseAmountInput(amountText);
  const safeAmountCents = amountCents ?? 0;
  const chargeCents = paymentChargeCents(safeAmountCents, tipCents);
  const tenderedCents = parseAmountInput(cashTenderedText);
  const cashChange = validateCashTender(chargeCents, tenderedCents ?? 0);
  const selectedTerminal: PaymentTerminal | null =
    context?.terminals.find((terminal) => terminal.terminalId === selectedTerminalId) ?? null;
  const terminalAvailable = Boolean(
    context?.connected &&
      selectedTerminal &&
      selectedTerminal.status === "paired" &&
      !isTerminalOffline(selectedTerminal.health),
  );
  const terminalIssue = !context
    ? null
    : !context.connected
      ? t("payments.terminalUnavailable")
      : context.terminals.length === 0
        ? t("payments.noTerminal")
        : selectedTerminal && isTerminalOffline(selectedTerminal.health)
          ? t("payments.terminalOfflineNotice")
          : null;
  const busy = status === "sent" || status === "waiting" || submitting;
  const pendingReadback =
    status === "timeout" || status === "cancelled" || status === "queued_offline";
  const elapsedSeconds =
    startedAtRef.current > 0 ? Math.max(0, Math.floor((nowMs - startedAtRef.current) / 1000)) : 0;
  const canClose = open && balanceCents === 0 && status === "idle" && !busy && !closing;
  const quickAmounts = quickCashAmounts(chargeCents);
  const showReceiptOptions =
    (status === "approved" && result) || (confirmation && lastApproved !== null);

  useEffect(() => {
    if (status !== "sent" && status !== "waiting") {
      return;
    }
    const interval = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(interval);
  }, [status]);

  useEffect(() => {
    if (method !== "cash" || cashTouched) {
      return;
    }
    setCashTenderedText(formatAmountInput(chargeCents, locale));
  }, [method, cashTouched, chargeCents, locale]);

  useEffect(() => {
    if (!notice) {
      return;
    }
    const timer = setTimeout(() => setNotice(null), 5_000);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!receiptNotice) {
      return;
    }
    const timer = setTimeout(() => setReceiptNotice(null), 5_000);
    return () => clearTimeout(timer);
  }, [receiptNotice]);

  const resetAfterTender = useCallback((): void => {
    attemptRef.current = null;
    setResult(null);
    setStatus("idle");
    setFormError(null);
    setNotice(null);
    setTipChoice("none");
    setCustomTipText("");
    setCashTouched(false);
    setCashTenderedText("");
    setStandaloneReference("");
    setReceiptChannel("none");
    setReceiptDestination("");
    setReceiptNotice(null);
    setReceiptError(null);
    setNowMs(Date.now());
  }, []);

  const submitPayment = useCallback(
    async (overrideMethod?: PaymentMethod, freshKey = false): Promise<void> => {
      if (busy) {
        return;
      }
      const activeMethod = overrideMethod ?? method;
      if (customTipInvalid) {
        setFormError(t("payments.tipCustomInvalid"));
        return;
      }
      const validation = validatePaymentForm({
        method: activeMethod,
        balanceCents,
        amountText,
        tipCents,
        standaloneReference,
        cashTenderedText,
        terminalAvailable: activeMethod === "terminal" ? terminalAvailable : true,
      });
      if (!validation.ok) {
        if (validation.issue === "amount_invalid") {
          setFormError(t("payments.amountInvalid"));
        } else if (validation.issue === "standalone_reference") {
          setFormError(t("payments.standaloneReferenceInvalid"));
        } else if (validation.issue === "cash_tendered") {
          setFormError(t("payments.cashTenderedInvalid"));
        } else {
          setFormError(
            terminalIssue ??
              (context?.connected === false
                ? t("payments.notConnectedError")
                : t("payments.terminalOfflineError")),
          );
        }
        return;
      }
      const payload = buildPaymentIntentPayload({
        checkId,
        method: activeMethod,
        amountCents: validation.amountCents,
        tipCents,
        terminalId: activeMethod === "terminal" ? (selectedTerminal?.terminalId ?? null) : null,
        standaloneReference,
        cashTenderedCents: validation.cashTenderedCents,
      });
      const fingerprint = JSON.stringify(payload);
      const idempotencyKey =
        !freshKey && attemptRef.current?.fingerprint === fingerprint
          ? attemptRef.current.key
          : createPaymentIdempotencyKey(checkId);
      attemptRef.current = { fingerprint, key: idempotencyKey };

      const seq = requestSeqRef.current + 1;
      requestSeqRef.current = seq;
      const controller = new AbortController();
      abortRef.current?.abort();
      abortRef.current = controller;
      setSubmitting(true);
      setFormError(null);
      setNotice(null);
      setCloseError(null);
      setConfirmation(false);
      setResult(null);
      setStatus("sent");
      startedAtRef.current = Date.now();
      setNowMs(Date.now());
      const waitingTimer = setTimeout(() => {
        if (mountedRef.current && requestSeqRef.current === seq) {
          setStatus((current) => (current === "sent" ? "waiting" : current));
        }
      }, 250);
      try {
        const intent = await createPaymentIntent(
          token,
          venueId,
          payload,
          idempotencyKey,
          controller.signal,
        );
        if (!mountedRef.current || requestSeqRef.current !== seq) {
          return;
        }
        setResult(intent);
        const nextStatus = mapIntentStatus(intent.status);
        setStatus(nextStatus);
        if (nextStatus === "approved") {
          setLastApproved(intent);
          setReceiptChannel(intent.receiptChannel);
          setReceiptDestination("");
          attemptRef.current = null;
          const [nextList] = await Promise.all([
            fetchPaymentList(token, venueId, checkId).catch(() => null),
            refreshCheck().catch(() => undefined),
          ]);
          if (nextList && mountedRef.current) {
            setList(nextList);
          }
        }
        if (intent.failureCode) {
          setFormError(null);
        }
      } catch (caught: unknown) {
        if (!mountedRef.current || requestSeqRef.current !== seq) {
          return;
        }
        if (caught instanceof HostApiError) {
          handleUnauthorizedError(caught);
          if (caught.code === "network" || caught.code === "aborted") {
            abortRef.current = null;
            setResult(null);
            setStatus("timeout");
          } else {
            setStatus("idle");
            setFormError(errorText(caught, t));
          }
        } else {
          setStatus("idle");
          setFormError(t("payments.conflictMessage"));
        }
      } finally {
        clearTimeout(waitingTimer);
        if (mountedRef.current && requestSeqRef.current === seq) {
          setSubmitting(false);
          abortRef.current = null;
        }
      }
    },
    [
      amountText,
      balanceCents,
      busy,
      cashTenderedText,
      checkId,
      context?.connected,
      customTipInvalid,
      handleUnauthorizedError,
      method,
      refreshCheck,
      selectedTerminal?.terminalId,
      standaloneReference,
      t,
      terminalAvailable,
      terminalIssue,
      tipCents,
      token,
      venueId,
    ],
  );

  const handleCancelWait = useCallback((): void => {
    if (!busy && !submitting) {
      return;
    }
    requestSeqRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    setSubmitting(false);
    setResult(null);
    setStatus("cancelled");
    setFormError(null);
  }, [busy, submitting]);

  const handleVerifyStatus = useCallback(async (): Promise<void> => {
    if (verifying) {
      return;
    }
    setVerifying(true);
    setFormError(null);
    setNotice(null);
    try {
      const nextList = await fetchPaymentList(token, venueId, checkId);
      if (!mountedRef.current) {
        return;
      }
      setList(nextList);
      const targetId = result?.id ?? null;
      const found = targetId
        ? nextList.intents.find((intent) => intent.id === targetId)
        : (nextList.intents[0] ?? null);
      if (!found) {
        setNotice(t("payments.verifyNotFound"));
        return;
      }
      setResult(found);
      const nextStatus = mapIntentStatus(found.status);
      setStatus(nextStatus);
      if (nextStatus === "approved") {
        setLastApproved(found);
        setReceiptChannel(found.receiptChannel);
        await refreshCheck();
        setNotice(t("payments.verifyApproved"));
      } else if (nextStatus === "declined") {
        setNotice(null);
      } else {
        setNotice(t("payments.verifyPending"));
      }
    } catch (caught: unknown) {
      if (caught instanceof HostApiError) {
        handleUnauthorizedError(caught);
        setFormError(errorText(caught, t));
      } else {
        setFormError(t("payments.conflictMessage"));
      }
    } finally {
      if (mountedRef.current) {
        setVerifying(false);
      }
    }
  }, [checkId, handleUnauthorizedError, refreshCheck, result?.id, t, token, venueId, verifying]);

  const handleContinue = useCallback((): void => {
    if (status !== "approved") {
      return;
    }
    resetAfterTender();
    setConfirmation(balanceCents === 0);
  }, [balanceCents, resetAfterTender, status]);

  const handleOtherMethod = useCallback((): void => {
    if (busy) {
      return;
    }
    attemptRef.current = null;
    setResult(null);
    setStatus("idle");
    setFormError(null);
    setNotice(null);
    setMethod((current) => (current === "terminal" ? "cash" : "terminal"));
    setCashTouched(false);
    setCashTenderedText("");
    setReceiptError(null);
  }, [busy]);

  const handleRetry = useCallback((): void => {
    if (busy) {
      return;
    }
    attemptRef.current = null;
    setResult(null);
    setStatus("idle");
    setFormError(null);
    void submitPayment(method, true);
  }, [busy, method, submitPayment]);

  const handleMethodPress = useCallback(
    (next: PaymentMethod): void => {
      if (busy || status === "approved") {
        return;
      }
      setMethod(next);
      setStatus("idle");
      setResult(null);
      setFormError(null);
      setNotice(null);
      setReceiptError(null);
      setCashTouched(false);
      setCashTenderedText("");
      attemptRef.current = null;
    },
    [busy, status],
  );

  const handleSelectTerminal = useCallback(
    (terminalId: string): void => {
      if (busy) {
        return;
      }
      setSelectedTerminalId(terminalId);
      setFormError(null);
      setNotice(null);
      attemptRef.current = null;
    },
    [busy],
  );

  const handleSaveReceipt = useCallback(async (): Promise<void> => {
    const approvedIntent = status === "approved" ? result : lastApproved;
    if (!approvedIntent || savingReceipt) {
      return;
    }
    setReceiptError(null);
    setReceiptNotice(null);
    if (receiptChannel === "email" && !isValidEmail(receiptDestination)) {
      setReceiptError(t("payments.receiptDestinationInvalid"));
      return;
    }
    if (receiptChannel === "sms" && !isValidPhone(receiptDestination)) {
      setReceiptError(t("payments.receiptDestinationInvalid"));
      return;
    }
    setSavingReceipt(true);
    try {
      const updated = await savePaymentReceipt(
        token,
        venueId,
        approvedIntent.id,
        buildReceiptPayload(receiptChannel, receiptDestination),
      );
      if (!mountedRef.current) {
        return;
      }
      setLastApproved(updated);
      setResult((current) => (current?.id === updated.id ? updated : current));
      setReceiptChannel(updated.receiptChannel);
      setReceiptNotice(t("payments.receiptSaved"));
    } catch (caught: unknown) {
      if (caught instanceof HostApiError) {
        handleUnauthorizedError(caught);
      }
      setReceiptError(t("payments.receiptSaveError"));
    } finally {
      if (mountedRef.current) {
        setSavingReceipt(false);
      }
    }
  }, [
    handleUnauthorizedError,
    lastApproved,
    receiptChannel,
    receiptDestination,
    result,
    savingReceipt,
    status,
    t,
    token,
    venueId,
  ]);

  const handleConfirmClose = useCallback(async (): Promise<void> => {
    if (closing || balanceCents !== 0) {
      return;
    }
    setClosing(true);
    setCloseError(null);
    try {
      const next = await closeCheck();
      if (!mountedRef.current) {
        return;
      }
      onClosed(next);
    } catch (caught: unknown) {
      if (caught instanceof HostApiError) {
        handleUnauthorizedError(caught);
        if (caught.fieldCode === "balance_outstanding") {
          setCloseError(t("payments.closeBlocked", { amount: formatCurrency(balanceCents / 100) }));
        } else if (caught.fieldCode === "check_already_closed") {
          setCloseError(t("payments.checkClosed"));
        } else {
          setCloseError(t("payments.closeError"));
        }
      } else {
        setCloseError(t("payments.closeError"));
      }
    } finally {
      if (mountedRef.current) {
        setClosing(false);
      }
    }
  }, [balanceCents, closeCheck, closing, formatCurrency, handleUnauthorizedError, onClosed, t]);

  if (loading && !context) {
    return (
      <HostSheet
        title={t("payments.title")}
        width={560}
        footer={
          <HostButton label={t("payments.closeSheet")} variant="secondary" onPress={onClose} />
        }
      >
        <Text style={[typeStyle("md"), { color: colors.ink2 }]}>{t("common.loading")}</Text>
      </HostSheet>
    );
  }

  if (loadError && !context) {
    return (
      <HostSheet
        title={t("payments.title")}
        width={560}
        footer={
          <HostButton label={t("payments.closeSheet")} variant="secondary" onPress={onClose} />
        }
      >
        <InlineNotice message={t("payments.loadError")} tone="error" />
        <HostButton
          label={t("payments.retryLoad")}
          icon="refresh-outline"
          variant="primary"
          onPress={() => setReloadKey((key) => key + 1)}
        />
      </HostSheet>
    );
  }

  const showForm = open && balanceCents > 0 && status !== "approved" && !confirmation;

  return (
    <HostSheet
      title={t("payments.title")}
      width={560}
      footer={
        <View style={styles.footer}>
          <HostButton label={t("payments.closeSheet")} variant="secondary" onPress={onClose} />
          {open ? (
            <HostButton
              testID="payment-close"
              label={closeConfirm ? t("payments.closeConfirmNo") : t("payments.closeCheck")}
              icon={closeConfirm ? "close-outline" : "lock-closed-outline"}
              variant={canClose ? "primary" : "secondary"}
              size="lg"
              disabled={!canClose || closing}
              onPress={() => {
                if (closeConfirm) {
                  setCloseConfirm(false);
                  return;
                }
                setCloseError(null);
                setNotice(null);
                setCloseConfirm(true);
              }}
            />
          ) : null}
        </View>
      }
    >
      <View testID="payment-sheet" style={styles.content}>
        <View style={styles.headerRow}>
          <View style={styles.flex}>
            <Text style={[typeStyle("lg", { weight: "600" }), { color: colors.ink }]}>
              {t("payments.subtitle", { reference: detail.reference, table: detail.tableLabel })}
            </Text>
            <Text style={[typeStyle("sm"), { color: colors.ink2 }]}>
              {open ? t("payments.statusLabel") : t("checks.statusClosed")}
            </Text>
          </View>
          <View style={styles.amountDueBlock}>
            <Text style={[typeStyle("xs", { weight: "600" }), { color: colors.ink2 }]}>
              {balanceCents > 0 ? t("payments.amountDue") : t("payments.remainingBalance")}
            </Text>
            <Text
              testID="payment-amount-due"
              style={[typeStyle("3xl", { weight: "600", tabular: true }), { color: colors.ink }]}
            >
              {formatCurrency(Math.max(0, balanceCents) / 100)}
            </Text>
          </View>
        </View>

        {formError ? <InlineNotice message={formError} tone="error" /> : null}
        {notice ? <InlineNotice message={notice} tone="info" /> : null}

        <View
          style={[
            styles.summaryCard,
            { backgroundColor: colors.surfaceSunken, borderColor: colors.line },
          ]}
        >
          <View style={styles.totalRow}>
            <Text style={[typeStyle("sm"), { color: colors.ink2 }]}>
              {t("payments.summarySubtotal")}
            </Text>
            <Text
              style={[typeStyle("sm", { weight: "600", tabular: true }), { color: colors.ink }]}
            >
              {formatCurrency(detail.totals.subtotalCents / 100)}
            </Text>
          </View>
          {detail.totals.discountCents > 0 ? (
            <View style={styles.totalRow}>
              <Text style={[typeStyle("sm"), { color: colors.ink2 }]}>
                {t("payments.summaryDiscounts")}
              </Text>
              <Text
                style={[typeStyle("sm", { weight: "600", tabular: true }), { color: colors.moss }]}
              >
                {`- ${formatCurrency(detail.totals.discountCents / 100)}`}
              </Text>
            </View>
          ) : null}
          <View style={styles.totalRow}>
            <Text style={[typeStyle("sm"), { color: colors.ink2 }]}>
              {t("payments.summaryGst")}
            </Text>
            <Text
              style={[typeStyle("sm", { weight: "600", tabular: true }), { color: colors.ink }]}
            >
              {formatCurrency(detail.totals.gstCents / 100)}
            </Text>
          </View>
          <View style={styles.totalRow}>
            <Text style={[typeStyle("sm"), { color: colors.ink2 }]}>
              {t("payments.summaryQst")}
            </Text>
            <Text
              style={[typeStyle("sm", { weight: "600", tabular: true }), { color: colors.ink }]}
            >
              {formatCurrency(detail.totals.qstCents / 100)}
            </Text>
          </View>
          {detail.totals.serviceChargeCents > 0 ? (
            <View style={styles.totalRow}>
              <Text style={[typeStyle("sm"), { color: colors.ink2 }]}>
                {t("payments.summaryService")}
              </Text>
              <Text
                style={[typeStyle("sm", { weight: "600", tabular: true }), { color: colors.ink }]}
              >
                {formatCurrency(detail.totals.serviceChargeCents / 100)}
              </Text>
            </View>
          ) : null}
          <View style={[styles.totalRow, styles.totalRule, { borderTopColor: colors.lineStrong }]}>
            <Text style={[typeStyle("md", { weight: "600" }), { color: colors.ink }]}>
              {t("payments.summaryTotal")}
            </Text>
            <Text
              style={[typeStyle("md", { weight: "600", tabular: true }), { color: colors.ink }]}
            >
              {formatCurrency(detail.totals.totalCents / 100)}
            </Text>
          </View>
          <View style={styles.totalRow}>
            <Text style={[typeStyle("sm"), { color: colors.ink2 }]}>
              {t("payments.summaryPaid")}
            </Text>
            <Text
              testID="payment-paid"
              style={[typeStyle("sm", { weight: "600", tabular: true }), { color: colors.ink }]}
            >
              {formatCurrency(detail.totals.paidCents / 100)}
            </Text>
          </View>
          <View style={styles.totalRow}>
            <Text style={[typeStyle("sm", { weight: "600" }), { color: colors.ink }]}>
              {t("payments.summaryTip")}
            </Text>
            <Text
              style={[typeStyle("sm", { weight: "600", tabular: true }), { color: colors.ink }]}
            >
              {formatCurrency(detail.totals.tipCents / 100)}
            </Text>
          </View>
          <View style={styles.totalRow}>
            <Text style={[typeStyle("sm", { weight: "600" }), { color: colors.ink }]}>
              {t("payments.remainingBalance")}
            </Text>
            <Text
              testID="payment-remaining"
              style={[typeStyle("md", { weight: "600", tabular: true }), { color: colors.ink }]}
            >
              {formatCurrency(Math.max(0, balanceCents) / 100)}
            </Text>
          </View>
          <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>{t("checks.tipsExcluded")}</Text>
        </View>

        {status === "approved" && result ? (
          <View
            testID="payment-approved"
            style={[
              styles.statusCard,
              { backgroundColor: colors.mossSoft, borderColor: colors.moss },
            ]}
          >
            <View style={styles.statusHeader}>
              <Ionicons name="checkmark-circle-outline" size={24} color={colors.moss} />
              <Text
                style={[typeStyle("lg", { weight: "600" }), styles.flex, { color: colors.moss }]}
              >
                {t("payments.statusApproved")}
              </Text>
            </View>
            <Text
              style={[typeStyle("md", { weight: "600", tabular: true }), { color: colors.ink }]}
            >
              {t("payments.approvedDetail", {
                amount: formatCurrency(result.amountCents / 100),
                tip: formatCurrency(result.tipCents / 100),
                charge: formatCurrency(result.chargeCents / 100),
              })}
            </Text>
            {result.last4 ? (
              <Text style={[typeStyle("sm"), { color: colors.ink }]}>
                {t("payments.cardLast4", { last4: result.last4 })}
              </Text>
            ) : null}
            {result.authCode ? (
              <Text style={[typeStyle("sm"), { color: colors.ink }]}>
                {t("payments.authCode", { code: result.authCode })}
              </Text>
            ) : null}
            {result.providerRef ? (
              <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>
                {t("payments.reference", { ref: result.providerRef })}
              </Text>
            ) : null}
            {result.cashTenderedCents !== null && result.changeCents !== null ? (
              <Text style={[typeStyle("sm"), { color: colors.ink }]}>
                {t("payments.cashChange", {
                  amount: formatCurrency(result.changeCents / 100),
                })}
              </Text>
            ) : null}
            <HostButton
              label={t("payments.continue")}
              icon="arrow-forward-outline"
              variant="primary"
              size="lg"
              testID="payment-continue"
              onPress={handleContinue}
            />
          </View>
        ) : null}

        {confirmation ? (
          <View
            testID="payment-confirmed"
            style={[
              styles.statusCard,
              { backgroundColor: colors.mossSoft, borderColor: colors.moss },
            ]}
          >
            <View style={styles.statusHeader}>
              <Ionicons name="checkmark-circle-outline" size={24} color={colors.moss} />
              <Text
                style={[typeStyle("lg", { weight: "600" }), styles.flex, { color: colors.moss }]}
              >
                {t("payments.confirmationTitle")}
              </Text>
            </View>
            <Text style={[typeStyle("md", { weight: "600" }), { color: colors.ink }]}>
              {t("payments.confirmationBody")}
            </Text>
            <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>
              {t("payments.confirmationNonFiscal")}
            </Text>
          </View>
        ) : null}

        {showForm ? (
          <>
            <View style={styles.fieldBlock}>
              <FieldLabel>{t("payments.amountLabel")}</FieldLabel>
              <TextInput
                testID="payment-amount-input"
                accessibilityLabel={t("payments.amountLabel")}
                value={amountText}
                onChangeText={(text) => {
                  setAmountText(text);
                  setFormError(null);
                  attemptRef.current = null;
                }}
                keyboardType="decimal-pad"
                placeholder={t("payments.amountPlaceholder")}
                placeholderTextColor={colors.ink2}
                style={[
                  styles.input,
                  typeStyle("md", { weight: "600", tabular: true }),
                  {
                    color: colors.ink,
                    backgroundColor: colors.surfaceSunken,
                    borderColor: colors.lineStrong,
                  },
                ]}
              />
              <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>
                {t("payments.splitHint")}
              </Text>
            </View>

            <View style={styles.fieldBlock}>
              <Text
                accessibilityRole="header"
                style={[typeStyle("lg", { weight: "600" }), { color: colors.ink }]}
              >
                {t("payments.tipTitle")}
              </Text>
              <View style={styles.tipRow}>
                <Pressable
                  testID="tip-preset-none"
                  accessibilityRole="button"
                  accessibilityLabel={t("payments.tipNone")}
                  accessibilityState={{ selected: tipChoice === "none" }}
                  aria-selected={tipChoice === "none"}
                  onPress={() => {
                    setTipChoice("none");
                    setCustomTipText("");
                    setFormError(null);
                    attemptRef.current = null;
                  }}
                  style={[
                    styles.tipPreset,
                    {
                      backgroundColor:
                        tipChoice === "none" ? colors.accentSoft : colors.surfaceRaised,
                      borderColor: tipChoice === "none" ? colors.accent : colors.line,
                    },
                  ]}
                >
                  <Text
                    style={[
                      typeStyle("sm", { weight: "600" }),
                      { color: tipChoice === "none" ? colors.accent : colors.ink },
                    ]}
                  >
                    {t("payments.tipNone")}
                  </Text>
                </Pressable>
                {presets.map((preset) => {
                  const selected = tipChoice === preset.percentBps;
                  const label = t("payments.tipPresetLabel", {
                    percent: String(preset.percentBps / 100),
                  });
                  return (
                    <Pressable
                      key={preset.percentBps}
                      testID={`tip-preset-${preset.percentBps}`}
                      accessibilityRole="button"
                      accessibilityLabel={label}
                      accessibilityState={{ selected }}
                      aria-selected={selected}
                      onPress={() => {
                        setTipChoice(preset.percentBps as 1500 | 1800 | 2000);
                        setCustomTipText("");
                        setFormError(null);
                        attemptRef.current = null;
                      }}
                      style={[
                        styles.tipPreset,
                        {
                          backgroundColor: selected ? colors.accentSoft : colors.surfaceRaised,
                          borderColor: selected ? colors.accent : colors.line,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          typeStyle("sm", { weight: "600", tabular: true }),
                          { color: selected ? colors.accent : colors.ink },
                        ]}
                      >
                        {label}
                      </Text>
                      <Text style={[typeStyle("xs", { tabular: true }), { color: colors.ink2 }]}>
                        {formatCurrency(preset.tipCents / 100)}
                      </Text>
                    </Pressable>
                  );
                })}
                <Pressable
                  testID="tip-preset-custom"
                  accessibilityRole="button"
                  accessibilityLabel={t("payments.tipCustom")}
                  accessibilityState={{ selected: tipChoice === "custom" }}
                  aria-selected={tipChoice === "custom"}
                  onPress={() => {
                    setTipChoice("custom");
                    setFormError(null);
                    attemptRef.current = null;
                  }}
                  style={[
                    styles.tipPreset,
                    {
                      backgroundColor:
                        tipChoice === "custom" ? colors.accentSoft : colors.surfaceRaised,
                      borderColor: tipChoice === "custom" ? colors.accent : colors.line,
                    },
                  ]}
                >
                  <Text
                    style={[
                      typeStyle("sm", { weight: "600" }),
                      { color: tipChoice === "custom" ? colors.accent : colors.ink },
                    ]}
                  >
                    {t("payments.tipCustom")}
                  </Text>
                </Pressable>
              </View>
              <Text testID="payment-tip-basis" style={[typeStyle("sm"), { color: colors.ink2 }]}>
                {t("payments.tipBasis", {
                  tip: formatCurrency(tipCents / 100),
                  base: formatCurrency(preTaxCents / 100),
                })}
              </Text>
              {tipChoice === "none" ? (
                <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>
                  {t("payments.tipNeutral")}
                </Text>
              ) : null}
              {tipChoice === "custom" ? (
                <View style={styles.fieldBlock}>
                  <FieldLabel>{t("payments.tipCustomLabel")}</FieldLabel>
                  <TextInput
                    testID="payment-custom-tip"
                    accessibilityLabel={t("payments.tipCustomLabel")}
                    value={customTipText}
                    onChangeText={(text) => {
                      setCustomTipText(text);
                      setFormError(null);
                      attemptRef.current = null;
                    }}
                    keyboardType="decimal-pad"
                    placeholder={t("payments.tipCustomPlaceholder")}
                    placeholderTextColor={colors.ink2}
                    style={[
                      styles.input,
                      typeStyle("md", { weight: "600", tabular: true }),
                      {
                        color: colors.ink,
                        backgroundColor: colors.surfaceSunken,
                        borderColor: customTipInvalid ? colors.red : colors.lineStrong,
                      },
                    ]}
                  />
                  {customTipInvalid ? (
                    <Text
                      accessibilityRole="alert"
                      style={[typeStyle("xs"), { color: colors.red }]}
                    >
                      {t("payments.tipCustomInvalid")}
                    </Text>
                  ) : (
                    <Text
                      testID="payment-custom-percent"
                      style={[
                        typeStyle("sm", { weight: "600", tabular: true }),
                        { color: colors.ink },
                      ]}
                    >
                      {t("payments.tipCustomPercent", {
                        percent: formatPercent(customPercentBps / 10_000, {
                          minimumFractionDigits: 1,
                          maximumFractionDigits: 1,
                        }),
                      })}
                    </Text>
                  )}
                </View>
              ) : null}
            </View>

            <View style={styles.fieldBlock}>
              <Text
                accessibilityRole="header"
                style={[typeStyle("lg", { weight: "600" }), { color: colors.ink }]}
              >
                {t("payments.methodTitle")}
              </Text>
              <View style={styles.methodRow}>
                {(["terminal", "cash", "standalone"] as const).map((entry) => {
                  const selected = method === entry;
                  const label =
                    entry === "terminal"
                      ? t("payments.methodTerminal")
                      : entry === "cash"
                        ? t("payments.methodCash")
                        : t("payments.methodOther");
                  return (
                    <Pressable
                      key={entry}
                      testID={`payment-method-${entry}`}
                      accessibilityRole="button"
                      accessibilityLabel={label}
                      accessibilityState={{ selected }}
                      aria-selected={selected}
                      onPress={() => handleMethodPress(entry)}
                      style={[
                        styles.methodTab,
                        {
                          backgroundColor: selected ? colors.accent : colors.surfaceRaised,
                          borderColor: selected ? colors.accent : colors.line,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          typeStyle("sm", { weight: "600" }),
                          { color: selected ? colors.accentInk : colors.ink },
                        ]}
                      >
                        {label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {method === "terminal" ? (
              <View style={styles.fieldBlock}>
                <FieldLabel>{t("payments.terminalTitle")}</FieldLabel>
                {context && context.terminals.length > 0 ? (
                  <View style={styles.terminalList}>
                    {context.terminals.map((terminal) => {
                      const selected = selectedTerminalId === terminal.terminalId;
                      const label = `${terminal.label} · ${terminalHealthLabel(terminal.health, t)}`;
                      return (
                        <Pressable
                          key={terminal.terminalId}
                          testID={`payment-terminal-${terminal.terminalId}`}
                          accessibilityRole="button"
                          accessibilityLabel={label}
                          accessibilityState={{ selected }}
                          aria-selected={selected}
                          onPress={() => handleSelectTerminal(terminal.terminalId)}
                          style={[
                            styles.terminalOption,
                            {
                              backgroundColor: selected ? colors.accentSoft : colors.surfaceRaised,
                              borderColor: selected ? colors.accent : colors.line,
                            },
                          ]}
                        >
                          <Ionicons
                            name={
                              terminal.health === "healthy"
                                ? "checkmark-circle-outline"
                                : terminal.health === "offline"
                                  ? "cloud-offline-outline"
                                  : "help-circle-outline"
                            }
                            size={18}
                            color={
                              terminal.health === "healthy"
                                ? colors.moss
                                : terminal.health === "offline"
                                  ? colors.red
                                  : colors.amber
                            }
                          />
                          <Text
                            style={[
                              typeStyle("sm", { weight: "600" }),
                              styles.flex,
                              { color: colors.ink },
                            ]}
                          >
                            {label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}
                {terminalIssue ? (
                  <>
                    <InlineNotice message={terminalIssue} tone="warning" />
                    <View style={styles.fallbackBlock}>
                      <FieldLabel>{t("payments.fallbackTitle")}</FieldLabel>
                      <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>
                        {t("payments.standaloneHelp")}
                      </Text>
                      <TextInput
                        testID="payment-manual-reference"
                        accessibilityLabel={t("payments.standaloneReferenceLabel")}
                        value={standaloneReference}
                        onChangeText={(text) => {
                          setStandaloneReference(text);
                          setFormError(null);
                          attemptRef.current = null;
                        }}
                        placeholder={t("payments.standaloneReferencePlaceholder")}
                        placeholderTextColor={colors.ink2}
                        style={[
                          styles.input,
                          typeStyle("md"),
                          {
                            color: colors.ink,
                            backgroundColor: colors.surfaceSunken,
                            borderColor: colors.lineStrong,
                          },
                        ]}
                      />
                      {standaloneReference.length > 0 && standaloneReference.trim().length < 3 ? (
                        <Text
                          accessibilityRole="alert"
                          style={[typeStyle("xs"), { color: colors.red }]}
                        >
                          {t("payments.standaloneReferenceInvalid")}
                        </Text>
                      ) : null}
                      <HostButton
                        label={t("payments.useStandalone")}
                        icon="create-outline"
                        variant="secondary"
                        testID="payment-use-standalone"
                        disabled={busy || standaloneReference.trim().length < 3}
                        onPress={() => {
                          void submitPayment("standalone");
                        }}
                      />
                    </View>
                  </>
                ) : null}
              </View>
            ) : null}

            {method === "standalone" ? (
              <View style={styles.fieldBlock}>
                <Text
                  accessibilityRole="header"
                  style={[typeStyle("lg", { weight: "600" }), { color: colors.ink }]}
                >
                  {t("payments.standaloneTitle")}
                </Text>
                <Text style={[typeStyle("sm"), { color: colors.ink2 }]}>
                  {t("payments.standaloneHelp")}
                </Text>
                <FieldLabel>{t("payments.standaloneReferenceLabel")}</FieldLabel>
                <TextInput
                  testID="payment-standalone-reference"
                  accessibilityLabel={t("payments.standaloneReferenceLabel")}
                  value={standaloneReference}
                  onChangeText={(text) => {
                    setStandaloneReference(text);
                    setFormError(null);
                    attemptRef.current = null;
                  }}
                  placeholder={t("payments.standaloneReferencePlaceholder")}
                  placeholderTextColor={colors.ink2}
                  style={[
                    styles.input,
                    typeStyle("md"),
                    {
                      color: colors.ink,
                      backgroundColor: colors.surfaceSunken,
                      borderColor: colors.lineStrong,
                    },
                  ]}
                />
                {standaloneReference.length > 0 && standaloneReference.trim().length < 3 ? (
                  <Text accessibilityRole="alert" style={[typeStyle("xs"), { color: colors.red }]}>
                    {t("payments.standaloneReferenceInvalid")}
                  </Text>
                ) : null}
              </View>
            ) : null}

            {method === "cash" ? (
              <View style={styles.fieldBlock}>
                <Text
                  accessibilityRole="header"
                  style={[typeStyle("lg", { weight: "600" }), { color: colors.ink }]}
                >
                  {t("payments.cashTitle")}
                </Text>
                <FieldLabel>{t("payments.cashTenderedLabel")}</FieldLabel>
                <TextInput
                  testID="payment-cash-tendered"
                  accessibilityLabel={t("payments.cashTenderedLabel")}
                  value={cashTenderedText}
                  onChangeText={(text) => {
                    setCashTenderedText(text);
                    setCashTouched(true);
                    setFormError(null);
                    attemptRef.current = null;
                  }}
                  keyboardType="decimal-pad"
                  placeholder={t("payments.amountPlaceholder")}
                  placeholderTextColor={colors.ink2}
                  style={[
                    styles.input,
                    typeStyle("md", { weight: "600", tabular: true }),
                    {
                      color: colors.ink,
                      backgroundColor: colors.surfaceSunken,
                      borderColor:
                        tenderedCents !== null && !cashChange.ok ? colors.red : colors.lineStrong,
                    },
                  ]}
                />
                <View style={styles.quickRow}>
                  {quickAmounts.map((quick, index) => (
                    <Pressable
                      key={quick}
                      testID={`payment-cash-quick-${quick}`}
                      accessibilityRole="button"
                      accessibilityLabel={
                        index === 0 ? t("payments.cashQuickExact") : formatCurrency(quick / 100)
                      }
                      onPress={() => {
                        setCashTenderedText(formatAmountInput(quick, locale));
                        setCashTouched(true);
                        setFormError(null);
                        attemptRef.current = null;
                      }}
                      style={[
                        styles.quickChip,
                        { backgroundColor: colors.surfaceRaised, borderColor: colors.line },
                      ]}
                    >
                      <Text
                        style={[
                          typeStyle("sm", { weight: "600", tabular: true }),
                          { color: colors.ink },
                        ]}
                      >
                        {index === 0 ? t("payments.cashQuickExact") : formatCurrency(quick / 100)}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                {tenderedCents !== null && !cashChange.ok ? (
                  <Text accessibilityRole="alert" style={[typeStyle("xs"), { color: colors.red }]}>
                    {t("payments.cashTenderedInvalid")}
                  </Text>
                ) : (
                  <Text
                    testID="payment-change"
                    style={[
                      typeStyle("sm", { weight: "600", tabular: true }),
                      { color: colors.ink },
                    ]}
                  >
                    {t("payments.cashChange", {
                      amount: formatCurrency((cashChange.ok ? cashChange.changeCents : 0) / 100),
                    })}
                  </Text>
                )}
              </View>
            ) : null}

            <View
              style={[
                styles.chargeCard,
                { backgroundColor: colors.surfaceSunken, borderColor: colors.line },
              ]}
            >
              <Text
                testID="payment-charge-summary"
                style={[typeStyle("sm"), { color: colors.ink2 }]}
              >
                {t("payments.chargeSummary", {
                  amount: formatCurrency(safeAmountCents / 100),
                  tip: formatCurrency(tipCents / 100),
                  charge: formatCurrency(chargeCents / 100),
                })}
              </Text>
              {busy || pendingReadback || status === "declined" || status === "failed" ? null : (
                <HostButton
                  testID="payment-submit"
                  label={
                    method === "terminal"
                      ? t("payments.sendTerminal")
                      : method === "cash"
                        ? t("payments.recordCash")
                        : t("payments.recordStandalone")
                  }
                  icon={
                    method === "terminal"
                      ? "card-outline"
                      : method === "cash"
                        ? "cash-outline"
                        : "create-outline"
                  }
                  variant="primary"
                  size="lg"
                  fullWidth
                  disabled={busy}
                  onPress={() => {
                    void submitPayment();
                  }}
                />
              )}
            </View>
          </>
        ) : null}

        {status === "sent" || status === "waiting" ? (
          <View
            testID="payment-pending"
            style={[
              styles.statusCard,
              { backgroundColor: colors.indigoSoft, borderColor: colors.indigo },
            ]}
          >
            <View style={styles.statusHeader}>
              <Ionicons name="hourglass-outline" size={22} color={colors.indigo} />
              <Text
                style={[typeStyle("lg", { weight: "600" }), styles.flex, { color: colors.indigo }]}
              >
                {status === "sent" ? t("payments.statusSent") : t("payments.statusWaiting")}
              </Text>
            </View>
            {selectedTerminal ? (
              <Text style={[typeStyle("sm"), { color: colors.ink }]}>
                {t("payments.terminalDisplay", { label: selectedTerminal.label })}
              </Text>
            ) : null}
            <Text style={[typeStyle("sm", { tabular: true }), { color: colors.ink2 }]}>
              {t("payments.elapsed", { seconds: elapsedSeconds })}
            </Text>
            <HostButton
              testID="payment-cancel-wait"
              label={t("payments.cancel")}
              icon="close-outline"
              variant="secondary"
              onPress={handleCancelWait}
            />
          </View>
        ) : null}

        {status === "declined" && result ? (
          <View
            testID="payment-declined"
            style={[
              styles.statusCard,
              { backgroundColor: colors.redSoft, borderColor: colors.red },
            ]}
          >
            <View style={styles.statusHeader}>
              <Ionicons name="close-circle-outline" size={22} color={colors.red} />
              <Text
                style={[typeStyle("lg", { weight: "600" }), styles.flex, { color: colors.red }]}
              >
                {t("payments.statusDeclined")}
              </Text>
            </View>
            <Text style={[typeStyle("md"), { color: colors.ink }]}>
              {t("payments.declinedDefault")}
            </Text>
            <View style={styles.actionRow}>
              <HostButton
                testID="payment-retry"
                label={t("payments.retry")}
                icon="refresh-outline"
                variant="primary"
                disabled={busy}
                onPress={handleRetry}
              />
              <HostButton
                testID="payment-other-method"
                label={t("payments.otherMethod")}
                variant="secondary"
                disabled={busy}
                onPress={handleOtherMethod}
              />
            </View>
          </View>
        ) : null}

        {pendingReadback || status === "failed" ? (
          <View
            testID="payment-timeout"
            style={[
              styles.statusCard,
              {
                backgroundColor: colors.amberSoft,
                borderColor: status === "failed" ? colors.red : colors.amber,
              },
            ]}
          >
            <View style={styles.statusHeader}>
              <Ionicons
                name={status === "failed" ? "alert-circle-outline" : "warning-outline"}
                size={22}
                color={status === "failed" ? colors.red : colors.amber}
              />
              <Text
                style={[
                  typeStyle("lg", { weight: "600" }),
                  styles.flex,
                  { color: status === "failed" ? colors.red : colors.amber },
                ]}
              >
                {status === "queued_offline"
                  ? t("payments.statusQueuedOffline")
                  : status === "cancelled"
                    ? t("payments.statusCancelled")
                    : status === "failed"
                      ? t("payments.statusFailed")
                      : t("payments.statusTimeout")}
              </Text>
            </View>
            <Text style={[typeStyle("md"), { color: colors.ink }]}>
              {status === "queued_offline"
                ? t("payments.statusQueuedOffline")
                : status === "cancelled"
                  ? t("payments.networkError")
                  : t("payments.timeoutHelp")}
            </Text>
            {notice ? <InlineNotice message={notice} tone="info" /> : null}
            <View style={styles.actionRow}>
              <HostButton
                testID="payment-verify-status"
                label={verifying ? t("payments.verifying") : t("payments.verifyStatus")}
                icon="refresh-outline"
                variant="primary"
                disabled={verifying}
                onPress={() => {
                  void handleVerifyStatus();
                }}
              />
              <HostButton
                testID="payment-other-method"
                label={t("payments.otherMethod")}
                variant="secondary"
                onPress={handleOtherMethod}
              />
            </View>
          </View>
        ) : null}

        {showReceiptOptions ? (
          <View
            testID="payment-receipt-options"
            style={[
              styles.receiptCard,
              { backgroundColor: colors.surfaceSunken, borderColor: colors.line },
            ]}
          >
            <Text
              accessibilityRole="header"
              style={[typeStyle("md", { weight: "600" }), { color: colors.ink }]}
            >
              {t("payments.receiptTitle")}
            </Text>
            <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>
              {t("payments.receiptHelp")}
            </Text>
            <View style={styles.quickRow}>
              {RECEIPT_CHANNELS.map((option) => {
                const selected = receiptChannel === option.channel;
                return (
                  <Pressable
                    key={option.channel}
                    testID={option.testID}
                    accessibilityRole="button"
                    accessibilityLabel={t(option.labelKey)}
                    accessibilityState={{ selected }}
                    aria-selected={selected}
                    disabled={savingReceipt}
                    onPress={() => {
                      setReceiptChannel(option.channel);
                      setReceiptError(null);
                      setReceiptNotice(null);
                      if (option.channel !== "email" && option.channel !== "sms") {
                        setReceiptDestination("");
                      }
                    }}
                    style={[
                      styles.quickChip,
                      {
                        backgroundColor: selected ? colors.accentSoft : colors.surfaceRaised,
                        borderColor: selected ? colors.accent : colors.line,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        typeStyle("sm", { weight: "600" }),
                        { color: selected ? colors.accent : colors.ink },
                      ]}
                    >
                      {t(option.labelKey)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {receiptChannel === "email" || receiptChannel === "sms" ? (
              <View style={styles.fieldBlock}>
                <FieldLabel>
                  {receiptChannel === "email"
                    ? t("payments.receiptEmailLabel")
                    : t("payments.receiptSmsLabel")}
                </FieldLabel>
                <TextInput
                  testID="payment-receipt-destination"
                  accessibilityLabel={
                    receiptChannel === "email"
                      ? t("payments.receiptEmailLabel")
                      : t("payments.receiptSmsLabel")
                  }
                  value={receiptDestination}
                  onChangeText={(text) => {
                    setReceiptDestination(text);
                    setReceiptError(null);
                    setReceiptNotice(null);
                  }}
                  keyboardType={receiptChannel === "email" ? "email-address" : "phone-pad"}
                  autoCapitalize="none"
                  style={[
                    styles.input,
                    typeStyle("md"),
                    {
                      color: colors.ink,
                      backgroundColor: colors.surfaceRaised,
                      borderColor: colors.lineStrong,
                    },
                  ]}
                />
              </View>
            ) : null}
            {receiptError ? <InlineNotice message={receiptError} tone="error" /> : null}
            {receiptNotice ? <InlineNotice message={receiptNotice} tone="info" /> : null}
            <HostButton
              testID="payment-receipt-save"
              label={savingReceipt ? t("payments.processing") : t("payments.receiptSave")}
              icon="bookmark-outline"
              variant="secondary"
              disabled={savingReceipt}
              onPress={() => {
                void handleSaveReceipt();
              }}
            />
          </View>
        ) : null}

        {list && list.payments.length > 0 ? (
          <View style={styles.fieldBlock}>
            <Text
              accessibilityRole="header"
              style={[typeStyle("md", { weight: "600" }), { color: colors.ink }]}
            >
              {t("payments.previousPayments")}
            </Text>
            {list.payments.map((payment) => (
              <View
                key={payment.id}
                testID={`payment-entry-${payment.id}`}
                style={[
                  styles.paymentRow,
                  { backgroundColor: colors.surfaceSunken, borderColor: colors.line },
                ]}
              >
                <Text style={[typeStyle("sm"), styles.flex, { color: colors.ink }]}>
                  {t("payments.paymentRow", {
                    method: paymentProviderLabel(payment.provider, t),
                    amount: formatCurrency(payment.amountCents / 100),
                    tip: formatCurrency(payment.tipCents / 100),
                  })}
                </Text>
                <Text
                  style={[
                    typeStyle("xs", { weight: "600" }),
                    { color: payment.status === "approved" ? colors.moss : colors.ink2 },
                  ]}
                >
                  {payment.status === "approved"
                    ? t("payments.statusApprovedShort")
                    : payment.status === "declined" || payment.status === "failed"
                      ? t("payments.statusDeclinedShort")
                      : t("payments.statusPendingShort")}
                </Text>
              </View>
            ))}
          </View>
        ) : null}

        {closeConfirm ? (
          <View
            testID="payment-close-confirm"
            style={[
              styles.closeConfirmCard,
              { backgroundColor: colors.surfaceRaised, borderColor: colors.lineStrong },
            ]}
          >
            <Text
              accessibilityRole="header"
              style={[typeStyle("md", { weight: "600" }), { color: colors.ink }]}
            >
              {t("payments.closeConfirmTitle")}
            </Text>
            <Text style={[typeStyle("sm"), { color: colors.ink2 }]}>
              {t("payments.closeConfirmBody")}
            </Text>
            {closeError ? <InlineNotice message={closeError} tone="error" /> : null}
            <View style={styles.actionRow}>
              <HostButton
                testID="payment-close-cancel"
                label={t("payments.closeConfirmNo")}
                variant="secondary"
                onPress={() => setCloseConfirm(false)}
              />
              <HostButton
                testID="payment-close-confirm-yes"
                label={closing ? t("payments.processing") : t("payments.closeConfirmYes")}
                icon="checkmark-outline"
                variant="primary"
                size="lg"
                disabled={closing || balanceCents !== 0}
                onPress={() => {
                  void handleConfirmClose();
                }}
              />
            </View>
          </View>
        ) : null}

        {open && balanceCents !== 0 && !confirmation ? (
          <Text testID="payment-close-blocked" style={[typeStyle("sm"), { color: colors.amber }]}>
            {t("payments.closeBlocked", {
              amount: formatCurrency(balanceCents / 100),
            })}
          </Text>
        ) : null}
        {!open ? <InlineNotice message={t("checks.statusClosed")} tone="info" /> : null}
      </View>
    </HostSheet>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing[5],
  },
  flex: {
    flex: 1,
  },
  footer: {
    flex: 1,
    flexDirection: "row",
    justifyContent: "flex-end",
    flexWrap: "wrap",
    gap: spacing[4],
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing[4],
  },
  amountDueBlock: {
    alignItems: "flex-end",
    gap: spacing[1],
  },
  summaryCard: {
    borderWidth: 1,
    borderRadius: radii.lg,
    padding: spacing[5],
    gap: spacing[3],
  },
  totalRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing[4],
  },
  totalRule: {
    borderTopWidth: 1,
    paddingTop: spacing[3],
  },
  fieldBlock: {
    gap: spacing[3],
  },
  input: {
    minHeight: touch.minimum,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
  },
  tipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing[3],
  },
  tipPreset: {
    minHeight: touch.minimum,
    minWidth: 76,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing[1],
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[2],
    borderRadius: radii.md,
    borderWidth: 1,
  },
  methodRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing[3],
  },
  methodTab: {
    minHeight: touch.minimum,
    flexGrow: 1,
    minWidth: 112,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing[4],
    borderRadius: radii.md,
    borderWidth: 1,
  },
  terminalList: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing[3],
  },
  terminalOption: {
    minHeight: touch.minimum,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    paddingHorizontal: spacing[4],
    borderRadius: radii.md,
    borderWidth: 1,
  },
  fallbackBlock: {
    gap: spacing[3],
    padding: spacing[4],
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: "transparent",
  },
  quickRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing[3],
  },
  quickChip: {
    minHeight: touch.minimum,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing[4],
    borderRadius: radii.md,
    borderWidth: 1,
  },
  chargeCard: {
    borderWidth: 1,
    borderRadius: radii.lg,
    padding: spacing[5],
    gap: spacing[4],
  },
  statusCard: {
    borderWidth: 1,
    borderRadius: radii.lg,
    padding: spacing[5],
    gap: spacing[3],
  },
  statusHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
  },
  actionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing[3],
  },
  receiptCard: {
    borderWidth: 1,
    borderRadius: radii.lg,
    padding: spacing[5],
    gap: spacing[3],
  },
  paymentRow: {
    minHeight: touch.minimum,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing[3],
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
    borderRadius: radii.md,
    borderWidth: 1,
  },
  closeConfirmCard: {
    borderWidth: 1,
    borderRadius: radii.lg,
    padding: spacing[5],
    gap: spacing[3],
  },
});
