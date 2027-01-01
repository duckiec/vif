"use client";

import { Button, buttonVariants, cn, Dialog, Input } from "@vif/ui";
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  CloudOff,
  Download,
  History,
  Link2,
  Lock,
  RefreshCw,
  TriangleAlert,
  Unplug,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import {
  approvalsPath,
  cardSourceLabelKey,
  closeApiPath,
  closeExportPath,
  closePageHref,
  closeReopenPath,
  closeStatusKey,
  closeStatusTone,
  displaySummaryForState,
  formatCentsInput,
  formatCloseDate,
  formatCloseMoney,
  formatCloseTimestamp,
  formatCount,
  formatVariance,
  parseDollarsToCents,
  previewVariance,
  providerLabelKey,
  quickBooksConnectPath,
  quickBooksDisconnectPath,
  quickBooksErrorLabelKey,
  quickBooksJobStatusKey,
  quickBooksJobStatusTone,
  quickBooksStateKey,
  quickBooksStateTone,
  varianceIsExplained,
} from "@/features/close/model";
import type {
  CloseDailySummary,
  CloseRecord,
  CloseState,
  QuickBooksExport,
  QuickBooksStatus,
} from "@/features/close/types";

export interface CloseWorkspaceProps {
  venueId: string;
  initialState: CloseState | null;
  initialError: "unreachable" | "forbidden" | null;
}

type Notice = { tone: "success" | "error"; key: string } | null;
type ActionName =
  "close" | "reopen" | "quickbooks-connect" | "quickbooks-disconnect" | "quickbooks-export" | null;

function MessagePanel({
  icon,
  title,
  description,
  testId,
  children,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  testId: string;
  children?: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-line bg-surface" data-testid={testId}>
      <div className="flex flex-col items-center justify-center gap-4 px-5 py-12 text-center sm:px-6">
        <div
          className="flex size-16 shrink-0 items-center justify-center rounded-full bg-stone-soft text-stone"
          aria-hidden="true"
        >
          <span className="flex [&>svg]:size-icon-2xl">{icon}</span>
        </div>
        <div className="max-w-md">
          <h2 className="text-lg font-semibold text-ink">{title}</h2>
          <p className="mt-1 text-balance text-base font-normal text-ink-2">{description}</p>
        </div>
        {children}
      </div>
    </div>
  );
}

export function CloseReserved() {
  const t = useTranslations("close");
  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
      <MessagePanel
        icon={<Lock strokeWidth={1.75} />}
        title={t("lockedTitle")}
        description={t("lockedBody")}
        testId="close-permission"
      >
        <a href="/dashboard" className={buttonVariants({ variant: "secondary", size: "md" })}>
          {t("permissionAction")}
        </a>
      </MessagePanel>
    </div>
  );
}

function ErrorPanel({
  error,
  onRetry,
}: {
  error: "unreachable" | "forbidden";
  onRetry: () => void;
}) {
  const t = useTranslations("close");
  const forbidden = error === "forbidden";
  return (
    <div
      className="rounded-xl border border-line bg-surface"
      data-testid="close-error"
      role="alert"
    >
      <div className="flex flex-col items-center gap-4 px-6 py-12 text-center">
        <div
          className={cn(
            "flex size-16 shrink-0 items-center justify-center rounded-full",
            forbidden ? "bg-stone-soft text-stone" : "bg-red-soft text-red",
          )}
          aria-hidden="true"
        >
          {forbidden ? (
            <Lock className="size-icon-2xl" strokeWidth={1.75} />
          ) : (
            <CloudOff className="size-icon-2xl" strokeWidth={1.75} />
          )}
        </div>
        <div className="max-w-md">
          <h2 className="text-lg font-semibold text-ink">
            {forbidden ? t("permissionTitle") : t("loadErrorTitle")}
          </h2>
          <p className="mt-1 text-base font-normal text-ink-2">
            {forbidden ? t("permissionBody") : t("loadErrorBody")}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          {forbidden ? null : (
            <Button
              type="button"
              size="md"
              leadingIcon={
                <RefreshCw className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
              }
              onClick={onRetry}
              data-testid="close-retry"
            >
              {t("retry")}
            </Button>
          )}
          <a href="/reservations" className={buttonVariants({ variant: "secondary", size: "md" })}>
            {forbidden ? t("permissionAction") : t("openReservations")}
          </a>
        </div>
      </div>
    </div>
  );
}

function StatusPill({ state }: { state: "open" | "closed" | "reopened" }) {
  const t = useTranslations("close");
  const tone = closeStatusTone(state);
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2 text-2xs font-medium",
        tone === "moss" && "bg-moss-soft text-moss",
        tone === "amber" && "bg-amber-soft text-amber",
        tone === "stone" && "bg-stone-soft text-stone",
      )}
      data-testid="close-state"
      data-state={state}
    >
      {state === "closed" ? (
        <CheckCircle2 className="size-icon-sm" strokeWidth={1.75} aria-hidden="true" />
      ) : (
        <CalendarDays className="size-icon-sm" strokeWidth={1.75} aria-hidden="true" />
      )}
      {t(closeStatusKey(state))}
    </span>
  );
}

function KpiCard({
  label,
  value,
  subline,
  testId,
}: {
  label: string;
  value: string;
  subline?: string;
  testId: string;
}) {
  return (
    <div className="flex flex-col gap-1 bg-surface px-4 py-4 sm:px-5" data-testid={testId}>
      <p className="text-xs font-medium text-ink-2">{label}</p>
      <p className="vif-tabular text-2xl font-semibold text-ink">{value}</p>
      {subline ? <p className="text-xs text-ink-2">{subline}</p> : null}
    </div>
  );
}

function SummaryCard({ state, display }: { state: CloseState; display: CloseDailySummary }) {
  const t = useTranslations("close");
  const locale = useLocale();
  const sales = display.sales;
  return (
    <section
      aria-labelledby="close-summary-title"
      className="overflow-hidden rounded-xl border border-line bg-surface"
      data-testid="close-summary"
    >
      <header className="flex flex-wrap items-start justify-between gap-3 px-5 py-5 sm:px-6">
        <div className="min-w-0">
          <h2 id="close-summary-title" className="text-lg font-semibold text-ink">
            {t("summaryTitle")}
          </h2>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-ink-2">
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="size-icon-sm" strokeWidth={1.75} aria-hidden="true" />
              {formatCloseDate(locale, state.businessDate, "long")}
            </span>
            <span aria-hidden="true">·</span>
            <span>{t("periodNote", { timezone: state.venue.timezone })}</span>
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {state.currentClose ? (
            <span className="text-2xs text-ink-2">
              {t("revision", { revision: state.currentClose.revision })}
            </span>
          ) : null}
          <StatusPill state={state.state} />
        </div>
      </header>
      <div className="grid grid-cols-1 gap-px border-t border-line bg-line sm:grid-cols-2 xl:grid-cols-3">
        <KpiCard
          label={t("kpiNetSales")}
          value={formatCloseMoney(locale, sales.netSalesCents)}
          subline={t("kpiChecksCovers", {
            checks: formatCount(locale, sales.checks),
            covers: formatCount(locale, sales.covers),
          })}
          testId="close-kpi-netSales"
        />
        <KpiCard
          label={t("kpiGst")}
          value={formatCloseMoney(locale, sales.gstCents)}
          testId="close-kpi-gst"
        />
        <KpiCard
          label={t("kpiQst")}
          value={formatCloseMoney(locale, sales.qstCents)}
          testId="close-kpi-qst"
        />
        <KpiCard
          label={t("kpiTips")}
          value={formatCloseMoney(locale, sales.tipsCents)}
          testId="close-kpi-tips"
        />
        <KpiCard
          label={t("kpiDiscounts")}
          value={formatCloseMoney(locale, sales.discountCents)}
          testId="close-kpi-discounts"
        />
        <KpiCard
          label={t("kpiTotal")}
          value={formatCloseMoney(locale, sales.totalCents)}
          testId="close-kpi-total"
        />
      </div>
      <div className="border-t border-line px-5 py-5 sm:px-6">
        <h3 className="text-sm font-semibold text-ink">{t("paymentsTitle")}</h3>
        {display.payments.lines.length === 0 ? (
          <p className="mt-2 text-sm text-ink-2">{t("paymentsEmpty")}</p>
        ) : (
          <div className="mt-3 overflow-x-auto rounded-md border border-line">
            <table className="w-full border-collapse text-sm" data-testid="close-payments">
              <caption className="sr-only">{t("paymentsTitle")}</caption>
              <thead>
                <tr className="h-10 border-b border-line bg-surface-sunken text-xs font-medium text-ink-2">
                  <th scope="col" className="px-3 text-left">
                    {t("tableMethod")}
                  </th>
                  <th scope="col" className="px-3 text-right">
                    {t("tablePayments")}
                  </th>
                  <th scope="col" className="px-3 text-right">
                    {t("tableAmount")}
                  </th>
                  <th scope="col" className="px-3 text-right">
                    {t("tableTips")}
                  </th>
                  <th scope="col" className="px-3 text-right">
                    {t("tableTotal")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {display.payments.lines.map((line) => (
                  <tr key={line.provider} className="h-11 border-b border-line last:border-b-0">
                    <td className="px-3 text-ink">{t(providerLabelKey(line.provider))}</td>
                    <td className="vif-tabular px-3 text-right text-ink">
                      {formatCount(locale, line.payments)}
                    </td>
                    <td className="vif-tabular px-3 text-right text-ink">
                      {formatCloseMoney(locale, line.amountCents)}
                    </td>
                    <td className="vif-tabular px-3 text-right text-ink">
                      {formatCloseMoney(locale, line.tipsCents)}
                    </td>
                    <td className="vif-tabular px-3 text-right font-medium text-ink">
                      {formatCloseMoney(locale, line.totalCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="h-11 border-t border-line-strong bg-surface-sunken">
                  <td className="px-3 font-medium text-ink">{t("tableTotal")}</td>
                  <td className="vif-tabular px-3 text-right font-medium text-ink">
                    {formatCount(locale, display.payments.total.payments)}
                  </td>
                  <td className="vif-tabular px-3 text-right font-medium text-ink">
                    {formatCloseMoney(locale, display.payments.total.amountCents)}
                  </td>
                  <td className="vif-tabular px-3 text-right font-medium text-ink">
                    {formatCloseMoney(locale, display.payments.total.tipsCents)}
                  </td>
                  <td className="vif-tabular px-3 text-right font-medium text-ink">
                    {formatCloseMoney(locale, display.payments.total.totalCents)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        <div
          className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-surface-sunken px-3.5 py-2.5 text-sm"
          data-testid="close-refunds"
        >
          <span className="font-medium text-ink">{t("refundsTitle")}</span>
          <span className="vif-tabular text-ink-2">
            {display.refunds.count > 0
              ? t("refundsLine", {
                  count: formatCount(locale, display.refunds.count),
                  amount: formatCloseMoney(locale, display.refunds.totalCents),
                })
              : t("refundsNone")}
          </span>
        </div>
      </div>
    </section>
  );
}

function ClosedPanel({
  state,
  close,
  offline,
  onReopen,
}: {
  state: CloseState;
  close: CloseRecord;
  offline: boolean;
  onReopen: () => void;
}) {
  const t = useTranslations("close");
  const locale = useLocale();
  const snapshot = close.snapshot;
  return (
    <section
      aria-labelledby="close-closed-title"
      className="rounded-xl border border-line bg-surface p-5 sm:p-6"
      data-testid="close-closed"
    >
      <div className="flex items-start gap-3">
        <div
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-moss-soft text-moss"
          aria-hidden="true"
        >
          <CheckCircle2 className="size-icon-lg" strokeWidth={1.75} />
        </div>
        <div className="min-w-0">
          <h2 id="close-closed-title" className="text-lg font-semibold text-ink">
            {t("closedTitle")}
          </h2>
          <p className="mt-0.5 max-w-prose text-sm text-ink-2">{t("closedSubtitle")}</p>
          <p className="vif-tabular mt-2 text-xs text-ink-2" data-testid="close-closed-meta">
            {close.closedByName
              ? t("closedAtBy", {
                  date: formatCloseTimestamp(locale, state.venue.timezone, close.closedAt),
                  name: close.closedByName,
                })
              : t("closedAt", {
                  date: formatCloseTimestamp(locale, state.venue.timezone, close.closedAt),
                })}
          </p>
          <p className="vif-tabular mt-1 text-2xs text-ink-3">
            {t("snapshotHash", { hash: close.snapshotHash.slice(0, 12) })}
          </p>
        </div>
      </div>
      <dl className="mt-5 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
        <div className="rounded-md border border-line bg-surface-sunken px-3.5 py-3">
          <dt className="text-2xs font-medium uppercase tracking-[0.02em] text-ink-2">
            {t("cashCounted")}
          </dt>
          <dd className="mt-1 text-ink" data-testid="close-closed-cash">
            {t("closedCash", {
              counted: formatCloseMoney(locale, snapshot.cashCountedCents),
              expected: formatCloseMoney(locale, snapshot.expectedCashCents),
            })}
          </dd>
          <dd className="vif-tabular mt-1 text-xs text-ink-2">
            {t("varianceCash")} : {formatVariance(locale, snapshot.cashVarianceCents)}
          </dd>
        </div>
        <div className="rounded-md border border-line bg-surface-sunken px-3.5 py-3">
          <dt className="text-2xs font-medium uppercase tracking-[0.02em] text-ink-2">
            {t("cardBatch")}
          </dt>
          <dd className="mt-1 text-ink" data-testid="close-closed-card">
            {t("closedCard", {
              batch: formatCloseMoney(locale, snapshot.cardBatchCents),
              expected: formatCloseMoney(locale, snapshot.expectedCardCents),
            })}
          </dd>
          <dd className="vif-tabular mt-1 text-xs text-ink-2">
            {t("varianceCard")} : {formatVariance(locale, snapshot.cardVarianceCents)}
          </dd>
        </div>
      </dl>
      <div
        className={cn(
          "mt-4 rounded-md border px-3.5 py-3 text-sm",
          snapshot.variance.totalVarianceCents === 0
            ? "border-line bg-surface-sunken text-ink-2"
            : "border-amber bg-amber-soft text-ink",
        )}
        data-testid="close-closed-variance"
      >
        {snapshot.variance.totalVarianceCents === 0 ? (
          <p>{t("closedVarianceNone")}</p>
        ) : (
          <div className="flex flex-col gap-1">
            <p className="font-medium">
              {t("varianceTotal")} : {formatVariance(locale, snapshot.variance.totalVarianceCents)}
            </p>
            {snapshot.variance.reason ? (
              <p>{t("closedVarianceReason", { reason: snapshot.variance.reason })}</p>
            ) : null}
          </div>
        )}
        {snapshot.notes ? (
          <p className="mt-1">{t("closedNotes", { notes: snapshot.notes })}</p>
        ) : null}
      </div>
      {state.permissions.canReopen ? (
        <div className="mt-5">
          <Button
            type="button"
            variant="secondary"
            size="md"
            disabled={offline}
            leadingIcon={
              <RefreshCw className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
            }
            onClick={onReopen}
            data-testid="close-reopen"
          >
            {t("reopen")}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

function ReconciliationForm({
  state,
  display,
  offline,
  action,
  cashInput,
  cardInput,
  varianceReason,
  notes,
  submitError,
  onCashChange,
  onCardChange,
  onVarianceReasonChange,
  onNotesChange,
  onFillExpected,
  onSubmit,
}: {
  state: CloseState;
  display: CloseDailySummary;
  offline: boolean;
  action: ActionName;
  cashInput: string;
  cardInput: string;
  varianceReason: string;
  notes: string;
  submitError: string | null;
  onCashChange: (value: string) => void;
  onCardChange: (value: string) => void;
  onVarianceReasonChange: (value: string) => void;
  onNotesChange: (value: string) => void;
  onFillExpected: () => void;
  onSubmit: () => void;
}) {
  const t = useTranslations("close");
  const locale = useLocale();
  const cashCents = parseDollarsToCents(cashInput);
  const cardCents = parseDollarsToCents(cardInput);
  const variance =
    cashCents !== null && cardCents !== null
      ? previewVariance({
          expectedCashCents: display.expectedCashCents,
          countedCashCents: cashCents,
          expectedCardCents: display.expectedCardCents,
          batchCardCents: cardCents,
        })
      : null;
  const requiresReason =
    variance?.requiresExplanation === true && !varianceIsExplained(variance, varianceReason);
  const canSubmit =
    !offline &&
    action === null &&
    variance !== null &&
    cashCents !== null &&
    cardCents !== null &&
    !requiresReason &&
    state.permissions.canClose;
  const nextRevision = (state.currentClose?.revision ?? 0) + 1;
  return (
    <section
      aria-labelledby="close-reconciliation-title"
      className="rounded-xl border border-line bg-surface p-5 sm:p-6"
      data-testid="close-form"
    >
      <div className="flex flex-col gap-1">
        <h2 id="close-reconciliation-title" className="text-lg font-semibold text-ink">
          {t("reconciliationTitle")}
        </h2>
        <p className="max-w-prose text-sm text-ink-2">{t("reconciliationSubtitle")}</p>
      </div>
      {state.state === "reopened" && state.currentClose ? (
        <div
          role="status"
          className="mt-4 flex items-start gap-2.5 rounded-md border border-amber bg-amber-soft px-3.5 py-3 text-sm text-ink"
          data-testid="close-reopened-banner"
        >
          <AlertTriangle
            className="mt-0.5 size-icon-md shrink-0 text-amber"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <div>
            <p className="font-medium">{t("reopenedBannerTitle")}</p>
            <p className="mt-0.5 text-ink-2">
              {t("reopenedBannerBody", {
                reason: state.currentClose.reopenReason ?? "",
                revision: nextRevision,
              })}
            </p>
          </div>
        </div>
      ) : null}
      {!state.permissions.canClose ? (
        <p
          className="mt-4 rounded-md border border-line bg-surface-sunken px-3.5 py-2.5 text-sm text-ink-2"
          data-testid="close-readonly"
        >
          {t("permissionReadOnly")}
        </p>
      ) : null}
      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-md border border-line bg-surface-sunken px-3.5 py-3">
          <p className="text-2xs font-medium uppercase tracking-[0.02em] text-ink-2">
            {t("cashExpected")}
          </p>
          <p
            className="vif-tabular mt-1 text-lg font-semibold text-ink"
            data-testid="close-cash-expected"
          >
            {formatCloseMoney(locale, display.expectedCashCents)}
          </p>
        </div>
        <div className="rounded-md border border-line bg-surface-sunken px-3.5 py-3">
          <p className="text-2xs font-medium uppercase tracking-[0.02em] text-ink-2">
            {t("cardExpected")}
          </p>
          <p
            className="vif-tabular mt-1 text-lg font-semibold text-ink"
            data-testid="close-card-expected"
          >
            {formatCloseMoney(locale, display.expectedCardCents)}
          </p>
          <p className="mt-1 text-xs text-ink-2">
            {display.settlement
              ? t("settlementReadback", { batch: display.settlement.batchRef })
              : t("settlementNone")}
          </p>
        </div>
        <div>
          <Input
            label={t("cashCounted")}
            value={cashInput}
            inputMode="decimal"
            inputSize="md"
            disabled={offline || !state.permissions.canClose}
            onChange={(event) => onCashChange(event.target.value)}
            data-testid="close-cash-counted"
          />
        </div>
        <div className="flex flex-col gap-2">
          <Input
            label={t("cardBatch")}
            value={cardInput}
            inputMode="decimal"
            inputSize="md"
            disabled={offline || !state.permissions.canClose}
            onChange={(event) => onCardChange(event.target.value)}
            data-testid="close-card-batch"
          />
          <Button
            type="button"
            variant="ghost"
            size="md"
            disabled={offline || !state.permissions.canClose}
            onClick={onFillExpected}
            data-testid="close-fill-expected"
          >
            {t("cardFillExpected")}
          </Button>
        </div>
      </div>
      <div
        className={cn(
          "mt-4 rounded-md border px-3.5 py-3 text-sm",
          variance === null
            ? "border-line bg-surface-sunken text-ink-2"
            : variance.requiresExplanation
              ? "border-amber bg-amber-soft text-ink"
              : "border-line bg-surface-sunken text-ink-2",
        )}
        data-testid="close-variance"
      >
        {variance === null ? (
          <p>{t("varianceTitle")} : –</p>
        ) : (
          <div className="flex flex-col gap-1">
            <div className="vif-tabular flex flex-wrap gap-x-6 gap-y-1">
              <span>
                {t("varianceCash")} : {formatVariance(locale, variance.cashVarianceCents)}
              </span>
              <span>
                {t("varianceCard")} : {formatVariance(locale, variance.cardVarianceCents)}
              </span>
              <span className="font-medium">
                {t("varianceTotal")} : {formatVariance(locale, variance.totalVarianceCents)}
              </span>
            </div>
            {variance.requiresExplanation ? (
              <p className="text-xs text-ink-2">{t("varianceRequired")}</p>
            ) : (
              <p className="text-xs text-ink-2">{t("varianceNone")}</p>
            )}
          </div>
        )}
      </div>
      {variance?.requiresExplanation ? (
        <div className="mt-4">
          <Input
            label={t("varianceReasonLabel")}
            value={varianceReason}
            placeholder={t("varianceReasonPlaceholder")}
            inputSize="md"
            disabled={offline || !state.permissions.canClose}
            onChange={(event) => onVarianceReasonChange(event.target.value)}
            data-testid="close-variance-reason"
          />
        </div>
      ) : null}
      <div className="mt-4">
        <Input
          label={t("notesLabel")}
          value={notes}
          placeholder={t("notesPlaceholder")}
          inputSize="md"
          disabled={offline || !state.permissions.canClose}
          onChange={(event) => onNotesChange(event.target.value)}
          data-testid="close-notes"
        />
      </div>
      {submitError ? (
        <p
          role="alert"
          className="mt-3 rounded-md border border-red bg-red-soft px-3.5 py-2 text-sm text-red"
          data-testid="close-submit-error"
        >
          {submitError}
        </p>
      ) : null}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        {state.permissions.canClose ? (
          <Button
            type="button"
            variant="primary"
            size="md"
            disabled={!canSubmit}
            leadingIcon={
              <CheckCircle2 className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
            }
            onClick={onSubmit}
            data-testid="close-submit"
          >
            {action === "close" ? t("closing") : t("closeSubmit")}
          </Button>
        ) : null}
        <p className="text-xs text-ink-2">
          {t("cardSourceLabel")} : {t(cardSourceLabelKey(display.cardBatchSource))}
        </p>
      </div>
    </section>
  );
}

function QuickBooksPanel({
  state,
  offline,
  action,
  onAction,
}: {
  state: CloseState;
  offline: boolean;
  action: ActionName;
  onAction: (kind: Exclude<ActionName, "close" | "reopen" | null>, closeId?: string) => void;
}) {
  const t = useTranslations("close");
  const locale = useLocale();
  const qb = state.quickbooks;
  const close = state.currentClose;
  const exportDto = close?.quickbooks ?? qb.recentExports[0] ?? null;
  const busy = action !== null;
  const canExport =
    state.permissions.canExportQuickBooks &&
    close?.status === "closed" &&
    qb.state === "connected" &&
    !offline &&
    !busy;
  const exportTone = exportDto ? quickBooksJobStatusTone(exportDto.status) : "stone";
  return (
    <section
      aria-labelledby="close-qb-title"
      className="rounded-xl border border-line bg-surface p-5 sm:p-6"
      data-testid="quickbooks-panel"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 id="close-qb-title" className="text-lg font-semibold text-ink">
            {t("quickbooksTitle")}
          </h2>
          <p className="mt-0.5 text-sm text-ink-2">{t("quickbooksSubtitle")}</p>
        </div>
        <span className="inline-flex h-6 shrink-0 items-center rounded-full bg-stone-soft px-2 text-2xs font-medium text-stone">
          {t("quickbooksSandbox")}
        </span>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <span
          className={cn(
            "inline-flex items-center gap-1.5 text-sm font-medium",
            quickBooksStateTone(qb.state) === "moss" && "text-moss",
            quickBooksStateTone(qb.state) === "red" && "text-red",
            quickBooksStateTone(qb.state) === "stone" && "text-ink-2",
          )}
          data-testid="quickbooks-state"
          data-state={qb.state}
        >
          <span
            aria-hidden="true"
            className={cn(
              "size-2 rounded-full",
              quickBooksStateTone(qb.state) === "moss" && "bg-moss",
              quickBooksStateTone(qb.state) === "red" && "bg-red",
              quickBooksStateTone(qb.state) === "stone" && "bg-stone",
            )}
          />
          {t(quickBooksStateKey(qb.state))}
        </span>
        {qb.connection?.realmId ? (
          <span className="vif-tabular text-xs text-ink-2">
            {t("quickbooksRealm", { realm: qb.connection.realmId })}
          </span>
        ) : null}
      </div>
      <dl className="mt-3 flex flex-col gap-1 text-xs text-ink-2">
        <div className="flex flex-wrap gap-x-2">
          <dt>{t("quickbooksLastSyncLabel")}:</dt>
          <dd className="vif-tabular">
            {qb.connection?.lastSyncAt
              ? formatCloseTimestamp(locale, state.venue.timezone, qb.connection.lastSyncAt)
              : t("quickbooksNeverSynced")}
          </dd>
        </div>
      </dl>
      <p className="mt-3 text-xs text-ink-2">{t("quickbooksConnectHint")}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {qb.state !== "connected" && state.permissions.canManageQuickBooks ? (
          <Button
            type="button"
            variant="secondary"
            size="md"
            disabled={offline || busy}
            leadingIcon={<Link2 className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />}
            onClick={() => onAction("quickbooks-connect")}
            data-testid="quickbooks-connect"
          >
            {action === "quickbooks-connect" ? t("quickbooksConnecting") : t("quickbooksConnect")}
          </Button>
        ) : null}
        {qb.state === "connected" && state.permissions.canManageQuickBooks ? (
          <Button
            type="button"
            variant="ghost"
            size="md"
            disabled={offline || busy}
            leadingIcon={<Unplug className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />}
            onClick={() => onAction("quickbooks-disconnect")}
            data-testid="quickbooks-disconnect"
          >
            {action === "quickbooks-disconnect"
              ? t("quickbooksDisconnecting")
              : t("quickbooksDisconnect")}
          </Button>
        ) : null}
      </div>
      {close?.status === "closed" ? (
        <div className="mt-4 border-t border-line pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-ink">{t("quickbooksExportStatus")}</h3>
            {state.permissions.canExportQuickBooks ? (
              <Button
                type="button"
                variant="primary"
                size="md"
                disabled={!canExport}
                leadingIcon={
                  <Download className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
                }
                onClick={() => onAction("quickbooks-export", close.id)}
                data-testid="quickbooks-export"
              >
                {action === "quickbooks-export"
                  ? t("quickbooksExporting")
                  : exportDto && exportDto.status !== "succeeded"
                    ? t("quickbooksRetryExport")
                    : t("quickbooksExport")}
              </Button>
            ) : null}
          </div>
          {exportDto ? (
            <div className="mt-3 flex flex-col gap-3" data-testid="quickbooks-export-panel">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-2xs font-medium",
                    exportTone === "moss" && "bg-moss-soft text-moss",
                    exportTone === "amber" && "bg-amber-soft text-amber",
                    exportTone === "red" && "bg-red-soft text-red",
                    exportTone === "stone" && "bg-stone-soft text-stone",
                  )}
                  data-testid="quickbooks-export-status"
                  data-status={exportDto.status}
                >
                  {exportDto.status === "succeeded" ? (
                    <CheckCircle2 className="size-icon-sm" strokeWidth={1.75} aria-hidden="true" />
                  ) : exportDto.status === "failed" || exportDto.status === "dlq" ? (
                    <TriangleAlert className="size-icon-sm" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <RefreshCw className="size-icon-sm" strokeWidth={1.75} aria-hidden="true" />
                  )}
                  {t(quickBooksJobStatusKey(exportDto.status))}
                </span>
                <span className="text-xs text-ink-2">
                  {t("quickbooksAttempts", {
                    attempts: exportDto.attempts,
                    max: exportDto.maxAttempts,
                  })}
                </span>
              </div>
              {exportDto.externalRef ? (
                <p className="vif-tabular text-xs text-ink-2" data-testid="quickbooks-export-ref">
                  {t("quickbooksExportRef", { ref: exportDto.externalRef })}
                  {exportDto.journalId
                    ? ` · ${t("quickbooksExportJournal", { journal: exportDto.journalId })}`
                    : ""}
                </p>
              ) : null}
              {exportDto.exportedAt ? (
                <p className="vif-tabular text-xs text-ink-2">
                  {t("quickbooksExportAt", {
                    date: formatCloseTimestamp(locale, state.venue.timezone, exportDto.exportedAt),
                  })}
                </p>
              ) : null}
              {exportDto.lastError ? (
                <p className="text-xs text-red" role="alert">
                  {t("quickbooksLastError", {
                    code: t(quickBooksErrorLabelKey(exportDto.lastError)),
                  })}
                </p>
              ) : null}
              {exportDto.status !== "succeeded" && qb.state !== "connected" ? (
                <p className="text-xs text-ink-2">{t("quickbooksConnectRequired")}</p>
              ) : null}
              {exportDto.totals ? (
                <div
                  className="rounded-md border border-line bg-surface-sunken p-3"
                  data-testid="quickbooks-export-totals"
                >
                  <p className="text-2xs font-medium uppercase tracking-[0.02em] text-ink-2">
                    {t("quickbooksTotals")}
                  </p>
                  <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                    {[
                      [t("kpiNetSales"), exportDto.totals.netSalesCents],
                      [t("kpiGst"), exportDto.totals.gstCents],
                      [t("kpiQst"), exportDto.totals.qstCents],
                      [t("kpiTips"), exportDto.totals.tipsCents],
                      [t("kpiPayments"), exportDto.totals.paymentsCents],
                      [t("kpiRefunds"), exportDto.totals.refundsCents],
                    ].map(([label, value]) => (
                      <div key={String(label)} className="flex justify-between gap-2">
                        <dt className="text-ink-2">{label}</dt>
                        <dd className="vif-tabular text-ink">
                          {formatCloseMoney(locale, Number(value))}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ) : null}
              {exportDto.lines.length > 0 ? (
                <div className="overflow-x-auto rounded-md border border-line">
                  <table
                    className="w-full border-collapse text-xs"
                    data-testid="quickbooks-export-lines"
                  >
                    <caption className="sr-only">{t("quickbooksLines")}</caption>
                    <thead>
                      <tr className="h-9 border-b border-line bg-surface-sunken text-ink-2">
                        <th scope="col" className="px-2 text-left">
                          {t("quickbooksAccount")}
                        </th>
                        <th scope="col" className="px-2 text-left">
                          {t("tableMethod")}
                        </th>
                        <th scope="col" className="px-2 text-right">
                          {t("quickbooksAmount")}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {exportDto.lines.map((line) => (
                        <tr
                          key={`${line.account}-${line.side}`}
                          className="h-9 border-b border-line last:border-b-0"
                        >
                          <td className="px-2 text-ink">{line.account}</td>
                          <td className="px-2 text-ink-2">
                            {line.side === "debit" ? t("quickbooksDebit") : t("quickbooksCredit")}
                          </td>
                          <td className="vif-tabular px-2 text-right text-ink">
                            {formatCloseMoney(locale, line.amountCents)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </div>
          ) : (
            <p className="mt-2 text-xs text-ink-2">{t("quickbooksNoExport")}</p>
          )}
        </div>
      ) : (
        <p className="mt-4 border-t border-line pt-4 text-xs text-ink-2">
          {t("quickbooksNotClosed")}
        </p>
      )}
    </section>
  );
}

function HistoryPanel({
  state,
  onPickDate,
}: {
  state: CloseState;
  onPickDate: (date: string) => void;
}) {
  const t = useTranslations("close");
  const locale = useLocale();
  return (
    <section
      aria-labelledby="close-history-title"
      className="rounded-xl border border-line bg-surface p-5 sm:p-6"
      data-testid="close-history"
    >
      <div className="flex flex-col gap-0.5">
        <h2
          id="close-history-title"
          className="flex items-center gap-2 text-lg font-semibold text-ink"
        >
          <History className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
          {t("historyTitle")}
        </h2>
        <p className="text-sm text-ink-2">{t("historySubtitle")}</p>
      </div>
      {state.recentCloses.length === 0 ? (
        <p className="mt-4 text-sm text-ink-2">{t("historyEmpty")}</p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-md border border-line">
          <table className="w-full border-collapse text-sm">
            <caption className="sr-only">{t("historyTitle")}</caption>
            <thead>
              <tr className="h-10 border-b border-line bg-surface-sunken text-xs font-medium text-ink-2">
                <th scope="col" className="px-3 text-left">
                  {t("historyDate")}
                </th>
                <th scope="col" className="px-3 text-right">
                  {t("historyRevision")}
                </th>
                <th scope="col" className="px-3 text-left">
                  {t("historyStatus")}
                </th>
                <th scope="col" className="px-3 text-right">
                  {t("historyVariance")}
                </th>
                <th scope="col" className="px-3 text-left">
                  {t("historyQuickbooks")}
                </th>
              </tr>
            </thead>
            <tbody>
              {state.recentCloses.map((row) => (
                <tr
                  key={row.id}
                  className="h-11 border-b border-line last:border-b-0"
                  data-testid={`close-history-row-${row.id}`}
                >
                  <td className="px-3">
                    <button
                      type="button"
                      className="vif-focus-ring min-h-11 rounded-sm text-left text-ink underline decoration-line-strong underline-offset-4 hover:text-accent-hover"
                      onClick={() => onPickDate(row.businessDate)}
                      data-testid={`close-history-open-${row.businessDate}`}
                    >
                      {formatCloseDate(locale, row.businessDate)}
                    </button>
                  </td>
                  <td className="vif-tabular px-3 text-right text-ink">{row.revision}</td>
                  <td className="px-3 text-ink">{t(closeStatusKey(row.status))}</td>
                  <td className="vif-tabular px-3 text-right text-ink">
                    {formatVariance(locale, row.totalVarianceCents)}
                  </td>
                  <td className="px-3 text-ink-2">
                    {row.quickbooksStatus ? t(quickBooksJobStatusKey(row.quickbooksStatus)) : "–"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function CloseWorkspace({ venueId, initialState, initialError }: CloseWorkspaceProps) {
  const t = useTranslations("close");
  const locale = useLocale();
  const [state, setState] = useState<CloseState | null>(initialState);
  const [error, setError] = useState<"unreachable" | "forbidden" | null>(initialError);
  const [dateValue, setDateValue] = useState<string>(initialState?.businessDate ?? "");
  const [loading, setLoading] = useState(false);
  const [offline, setOffline] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [action, setAction] = useState<ActionName>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [cashInput, setCashInput] = useState(() =>
    initialState ? formatCentsInput(initialState.dailySummary.expectedCashCents) : "",
  );
  const [cardInput, setCardInput] = useState(() =>
    initialState
      ? formatCentsInput(
          initialState.dailySummary.cardBatchCents ?? initialState.dailySummary.expectedCardCents,
        )
      : "",
  );
  const [varianceReason, setVarianceReason] = useState("");
  const [notes, setNotes] = useState("");
  const [reopenOpen, setReopenOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState("");
  const [reopenPin, setReopenPin] = useState("");
  const [reopenErrorKey, setReopenErrorKey] = useState<string | null>(null);
  const requestSeq = useRef(0);
  const currentDateRef = useRef<string>(initialState?.businessDate ?? "");
  const wasOfflineRef = useRef(false);

  useEffect(() => {
    setHydrated(true);
  }, []);

  useEffect(() => {
    currentDateRef.current = dateValue || state?.businessDate || "";
  }, [dateValue, state?.businessDate]);

  const resetForm = useCallback((next: CloseState) => {
    setCashInput(formatCentsInput(next.dailySummary.expectedCashCents));
    setCardInput(
      formatCentsInput(next.dailySummary.cardBatchCents ?? next.dailySummary.expectedCardCents),
    );
    setVarianceReason("");
    setNotes("");
    setSubmitError(null);
  }, []);

  const loadState = useCallback(
    async (date: string | null, options: { resetInputs: boolean } = { resetInputs: true }) => {
      const requestId = requestSeq.current + 1;
      requestSeq.current = requestId;
      setLoading(true);
      setError(null);
      try {
        const response = await fetch(closeApiPath(venueId, date), {
          headers: { accept: "application/json" },
          cache: "no-store",
        });
        if (requestId !== requestSeq.current) {
          return;
        }
        if (response.status === 403) {
          setError("forbidden");
          return;
        }
        if (!response.ok) {
          setError("unreachable");
          return;
        }
        const data = (await response.json()) as CloseState;
        if (requestId !== requestSeq.current) {
          return;
        }
        setState(data);
        setDateValue(data.businessDate);
        setError(null);
        setNotice(null);
        if (options.resetInputs) {
          resetForm(data);
        }
        window.history.replaceState(null, "", closePageHref(data.businessDate));
      } catch {
        if (requestId === requestSeq.current) {
          setError("unreachable");
        }
      } finally {
        if (requestId === requestSeq.current) {
          setLoading(false);
        }
      }
    },
    [resetForm, venueId],
  );

  useEffect(() => {
    const handleOnline = () => {
      setOffline(false);
      if (wasOfflineRef.current) {
        wasOfflineRef.current = false;
        void loadState(currentDateRef.current || null, { resetInputs: false });
      }
    };
    const handleOffline = () => {
      wasOfflineRef.current = true;
      setOffline(true);
    };
    setOffline(typeof navigator !== "undefined" && navigator.onLine === false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [loadState]);

  const onDateChange = (value: string) => {
    setDateValue(value);
    if (value) {
      void loadState(value, { resetInputs: true });
    }
  };

  const fillExpected = () => {
    if (!state) {
      return;
    }
    setCashInput(formatCentsInput(state.dailySummary.expectedCashCents));
    setCardInput(formatCentsInput(state.dailySummary.expectedCardCents));
  };

  const submitClose = async () => {
    if (!state || action) {
      return;
    }
    const cashCents = parseDollarsToCents(cashInput);
    const cardCents = parseDollarsToCents(cardInput);
    if (cashCents === null || cardCents === null) {
      setSubmitError(t("errorGeneric"));
      return;
    }
    setAction("close");
    setSubmitError(null);
    setNotice(null);
    try {
      const payload: Record<string, unknown> = {
        date: state.businessDate,
        cashCountedCents: cashCents,
      };
      if (cardCents !== state.dailySummary.cardBatchCents) {
        payload.cardBatchCents = cardCents;
      }
      if (varianceReason.trim().length > 0) {
        payload.varianceReason = varianceReason.trim();
      }
      if (notes.trim().length > 0) {
        payload.notes = notes.trim();
      }
      const response = await fetch(closeApiPath(venueId), {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        const code =
          typeof body === "object" && body !== null
            ? (body as { errors?: Array<{ code?: string }> }).errors?.[0]?.code
            : undefined;
        setSubmitError(
          code === "variance_explained_required"
            ? t("errorVariance")
            : code === "already_closed"
              ? t("errorAlreadyClosed")
              : t("errorGeneric"),
        );
        return;
      }
      const data = (await response.json()) as CloseState;
      setState(data);
      resetForm(data);
      setNotice({ tone: "success", key: "closeSuccess" });
      window.history.replaceState(null, "", closePageHref(data.businessDate));
    } catch {
      setSubmitError(t("errorGeneric"));
    } finally {
      setAction(null);
    }
  };

  const openReopenDialog = () => {
    setReopenReason("");
    setReopenPin("");
    setReopenErrorKey(null);
    setReopenOpen(true);
  };

  const submitReopen = async () => {
    if (!state || action) {
      return;
    }
    if (reopenReason.trim().length < 3) {
      setReopenErrorKey("reopenError");
      return;
    }
    if (!/^\d{6}$/.test(reopenPin.trim())) {
      setReopenErrorKey("reopenPinInvalid");
      return;
    }
    setAction("reopen");
    setReopenErrorKey(null);
    setNotice(null);
    try {
      const approvalResponse = await fetch(approvalsPath(venueId), {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({
          purpose: "reopen_service_day",
          pin: reopenPin.trim(),
          reason: reopenReason.trim(),
        }),
      });
      if (!approvalResponse.ok) {
        const body = await approvalResponse.json().catch(() => ({}));
        const code =
          typeof body === "object" && body !== null
            ? ((body as { code?: string; errors?: Array<{ code?: string }> }).errors?.[0]?.code ??
              (body as { code?: string }).code)
            : undefined;
        setReopenErrorKey(
          code === "invalid_pin" || code === "forbidden"
            ? "reopenPinInvalid"
            : code === "pin_locked" || code === "rate_limited"
              ? "reopenPinLocked"
              : "reopenError",
        );
        return;
      }
      const approval = (await approvalResponse.json()) as { approvalId: string };
      const reopenResponse = await fetch(closeReopenPath(venueId), {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({
          date: state.businessDate,
          reason: reopenReason.trim(),
          approvalId: approval.approvalId,
        }),
      });
      if (!reopenResponse.ok) {
        setReopenErrorKey("reopenError");
        return;
      }
      const data = (await reopenResponse.json()) as CloseState;
      setState(data);
      resetForm(data);
      setReopenOpen(false);
      setNotice({ tone: "success", key: "reopenSuccess" });
    } catch {
      setReopenErrorKey("reopenError");
    } finally {
      setAction(null);
    }
  };

  const runQuickBooksAction = async (
    kind: "quickbooks-connect" | "quickbooks-disconnect" | "quickbooks-export",
    closeId?: string,
  ) => {
    if (!state || action) {
      return;
    }
    setAction(kind);
    setNotice(null);
    try {
      if (kind === "quickbooks-connect") {
        const response = await fetch(quickBooksConnectPath(venueId), {
          method: "POST",
          headers: { "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify({ authorizationCode: "sandbox-ui-connect" }),
        });
        if (!response.ok) {
          setNotice({ tone: "error", key: "quickbooksActionFailed" });
          return;
        }
        const status = (await response.json()) as QuickBooksStatus;
        setState((prev) => (prev ? { ...prev, quickbooks: status } : prev));
        setNotice({ tone: "success", key: "quickbooksActionSuccess" });
        return;
      }
      if (kind === "quickbooks-disconnect") {
        const response = await fetch(quickBooksDisconnectPath(venueId), {
          method: "POST",
          headers: { accept: "application/json" },
        });
        if (!response.ok) {
          setNotice({ tone: "error", key: "quickbooksActionFailed" });
          return;
        }
        const status = (await response.json()) as QuickBooksStatus;
        setState((prev) => (prev ? { ...prev, quickbooks: status } : prev));
        setNotice({ tone: "success", key: "quickbooksDisconnectSuccess" });
        return;
      }
      if (!closeId) {
        return;
      }
      const response = await fetch(closeExportPath(venueId, closeId), {
        method: "POST",
        headers: { accept: "application/json" },
      });
      if (!response.ok) {
        setNotice({ tone: "error", key: "quickbooksActionFailed" });
        return;
      }
      const exported = (await response.json()) as QuickBooksExport;
      setState((prev) =>
        prev
          ? {
              ...prev,
              currentClose:
                prev.currentClose && prev.currentClose.id === closeId
                  ? { ...prev.currentClose, quickbooks: exported }
                  : prev.currentClose,
              quickbooks: {
                ...prev.quickbooks,
                recentExports: [
                  exported,
                  ...prev.quickbooks.recentExports.filter(
                    (entry) => entry.jobId !== exported.jobId,
                  ),
                ].slice(0, 5),
              },
            }
          : prev,
      );
      setNotice({
        tone: exported.status === "succeeded" ? "success" : "error",
        key:
          exported.status === "succeeded"
            ? "quickbooksExportSuccessNotice"
            : "quickbooksActionFailed",
      });
    } catch {
      setNotice({ tone: "error", key: "quickbooksActionFailed" });
    } finally {
      setAction(null);
    }
  };

  const canView = state !== null;
  let content: ReactNode;
  if (error) {
    content = <ErrorPanel error={error} onRetry={() => void loadState(dateValue || null)} />;
  } else if (!state || !canView) {
    content = <ErrorPanel error="unreachable" onRetry={() => void loadState(null)} />;
  } else {
    const display = displaySummaryForState(state);
    const currentClose = state.currentClose;
    const closed = currentClose?.status === "closed";
    content = (
      <div className="flex flex-col gap-4">
        <SummaryCard state={state} display={display} />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
          <div className="flex min-w-0 flex-col gap-4">
            {closed && currentClose ? (
              <ClosedPanel
                state={state}
                close={currentClose}
                offline={offline}
                onReopen={openReopenDialog}
              />
            ) : (
              <ReconciliationForm
                state={state}
                display={display}
                offline={offline}
                action={action}
                cashInput={cashInput}
                cardInput={cardInput}
                varianceReason={varianceReason}
                notes={notes}
                submitError={submitError}
                onCashChange={setCashInput}
                onCardChange={setCardInput}
                onVarianceReasonChange={setVarianceReason}
                onNotesChange={setNotes}
                onFillExpected={fillExpected}
                onSubmit={() => void submitClose()}
              />
            )}
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            <QuickBooksPanel
              state={state}
              offline={offline}
              action={action}
              onAction={(kind, closeId) => {
                if (kind === "quickbooks-export") {
                  void runQuickBooksAction(kind, closeId);
                } else {
                  void runQuickBooksAction(kind);
                }
              }}
            />
            <HistoryPanel
              state={state}
              onPickDate={(date) => {
                if (!offline) {
                  onDateChange(date);
                }
              }}
            />
          </div>
        </div>
        <p className="vif-tabular text-2xs text-ink-2" data-testid="close-generated-at">
          {t("generatedAt", {
            date: formatCloseTimestamp(locale, state.venue.timezone, state.generatedAt),
          })}
        </p>
      </div>
    );
  }

  return (
    <div data-testid="close" data-hydrated={hydrated ? "true" : "false"}>
      <header className="sticky top-14 z-sticky border-b border-line bg-canvas">
        <div className="mx-auto flex min-h-16 w-full max-w-[1440px] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-6 lg:px-8">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold text-ink">{t("title")}</h1>
            <p className="text-sm font-normal text-ink-2">{t("subtitle")}</p>
          </div>
          {state ? (
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {state.state === "reopened" ? (
                <span className="inline-flex h-6 items-center rounded-full bg-amber-soft px-2 text-2xs font-medium text-amber">
                  {t("statusReopened")}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-4 px-4 py-5 sm:px-6 lg:px-8 lg:py-6">
        {offline ? (
          <div
            role="status"
            className="flex min-h-10 items-center gap-2.5 rounded-md border border-line-strong bg-stone-soft px-3.5 py-2 text-sm text-ink"
            data-testid="close-offline"
          >
            <CloudOff
              className="size-icon-md shrink-0 text-ink-2"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <p>{t("offlineBanner")}</p>
          </div>
        ) : null}

        <section
          aria-label={t("dateLabel")}
          className="flex flex-wrap items-end gap-3"
          data-testid="close-toolbar"
        >
          <div className="w-full sm:w-48">
            <Input
              label={t("dateLabel")}
              type="date"
              value={dateValue}
              inputSize="md"
              disabled={offline || loading}
              onChange={(event) => onDateChange(event.target.value)}
              data-testid="close-date"
            />
          </div>
          <Button
            type="button"
            variant="secondary"
            size="md"
            disabled={offline || loading}
            leadingIcon={
              <RefreshCw className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
            }
            onClick={() => void loadState(dateValue || null, { resetInputs: false })}
            data-testid="close-refresh"
          >
            {loading ? t("refreshing") : t("refresh")}
          </Button>
        </section>

        {notice ? (
          <p
            role={notice.tone === "error" ? "alert" : "status"}
            className={cn(
              "rounded-md border px-3.5 py-2 text-sm",
              notice.tone === "success"
                ? "border-moss bg-moss-soft text-ink"
                : "border-red bg-red-soft text-red",
            )}
            data-testid="close-notice"
          >
            {t(notice.key)}
          </p>
        ) : null}

        <p className="sr-only" role="status" aria-live="polite">
          {loading ? t("updating") : ""}
        </p>

        <div aria-busy={loading || undefined}>{content}</div>
      </div>

      <Dialog
        open={reopenOpen}
        onOpenChange={(open) => {
          if (!open && action !== "reopen") {
            setReopenOpen(false);
          }
        }}
        title={t("reopenTitle")}
        description={t("reopenBody")}
        closeLabel={t("reopenCancel")}
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              size="md"
              disabled={action === "reopen"}
              onClick={() => setReopenOpen(false)}
              data-testid="close-reopen-cancel"
            >
              {t("reopenCancel")}
            </Button>
            <Button
              type="button"
              variant="primary"
              size="md"
              disabled={action === "reopen"}
              onClick={() => void submitReopen()}
              data-testid="close-reopen-submit"
            >
              {action === "reopen" ? t("reopening") : t("reopenSubmit")}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4" data-testid="close-reopen-dialog">
          <Input
            label={t("reopenReasonLabel")}
            value={reopenReason}
            placeholder={t("reopenReasonPlaceholder")}
            inputSize="md"
            onChange={(event) => setReopenReason(event.target.value)}
            data-testid="close-reopen-reason"
          />
          <Input
            label={t("reopenPinLabel")}
            value={reopenPin}
            placeholder={t("reopenPinPlaceholder")}
            hint={t("reopenPinHint")}
            type="password"
            inputMode="numeric"
            maxLength={6}
            autoComplete="off"
            inputSize="md"
            onChange={(event) => setReopenPin(event.target.value.replace(/\D/g, "").slice(0, 6))}
            data-testid="close-reopen-pin"
          />
          {reopenErrorKey ? (
            <p
              role="alert"
              className="rounded-md border border-red bg-red-soft px-3.5 py-2 text-sm text-red"
              data-testid="close-reopen-error"
            >
              {t(reopenErrorKey)}
            </p>
          ) : null}
        </div>
      </Dialog>
    </div>
  );
}
