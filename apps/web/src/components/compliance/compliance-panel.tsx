"use client";

import { Badge, Button, Card, Dialog, StatusDot } from "@vif/ui";
import { Clock, FileCheck2, Play, RefreshCw, Scale, ShieldCheck, UserCheck } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ComplianceApiError,
  fetchComplianceStatus,
  runRetention,
} from "@/features/compliance/client";
import {
  type ComplianceRetentionResult,
  type ComplianceStatus,
  complianceRunErrorKey,
  formatComplianceDate,
  lastRunNumber,
  retentionLabelKey,
  subprocessorModeKey,
} from "@/features/compliance/model";

type Notice =
  { tone: "success"; result: ComplianceRetentionResult } | { tone: "error"; key: string };

export function CompliancePanel({ tenantId }: { tenantId: string }) {
  const t = useTranslations("compliance");
  const locale = useLocale();
  const [status, setStatus] = useState<ComplianceStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [running, setRunning] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const mountedRef = useRef(true);
  const retentionButtonRef = useRef<HTMLButtonElement | null>(null);

  const refresh = useCallback(async (): Promise<void> => {
    if (!tenantId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(false);
    try {
      const next = await fetchComplianceStatus(tenantId);
      if (mountedRef.current) {
        setStatus(next);
      }
    } catch {
      if (mountedRef.current) {
        setLoadError(true);
      }
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, [tenantId]);

  useEffect(() => {
    mountedRef.current = true;
    void refresh();
    return () => {
      mountedRef.current = false;
    };
  }, [refresh]);

  async function executeRetention(): Promise<void> {
    if (running) {
      return;
    }
    setRunning(true);
    setNotice(null);
    try {
      const result = await runRetention(tenantId);
      if (mountedRef.current) {
        setConfirmOpen(false);
        setNotice({ tone: "success", result });
        setStatus((current) =>
          current
            ? {
                ...current,
                counts: {
                  ...current.counts,
                  anonymizedGuests: current.counts.anonymizedGuests + result.summary.anonymized,
                  eligibleForRetention: 0,
                  eligibleInactive: 0,
                  eligibleDeletionRequested: 0,
                  expiredExports: Math.max(
                    0,
                    current.counts.expiredExports - result.summary.expiredExportsDeleted,
                  ),
                },
              }
            : current,
        );
        void refresh();
      }
    } catch (error) {
      if (mountedRef.current) {
        setConfirmOpen(false);
        const key =
          error instanceof ComplianceApiError ? complianceRunErrorKey(error.status) : "runError";
        setNotice({ tone: "error", key });
      }
    } finally {
      if (mountedRef.current) {
        setRunning(false);
      }
    }
  }

  const counts = status?.counts;
  const lastRun = status?.lastRun ?? null;

  return (
    <Card padding="lg" data-testid="compliance-panel" className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <Scale className="mt-0.5 size-icon-md text-ink-2" strokeWidth={1.75} aria-hidden="true" />
          <div className="flex flex-col gap-1">
            <h2 className="text-lg font-semibold text-ink">{t("title")}</h2>
            <p className="max-w-[70ch] text-sm text-ink-2">{t("subtitle")}</p>
          </div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="md"
          onClick={() => void refresh()}
          disabled={loading || running}
          leadingIcon={<RefreshCw className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />}
          data-testid="compliance-refresh"
        >
          {t("refresh")}
        </Button>
      </div>

      {loading && !status ? <p className="text-sm text-ink-2">{t("loading")}</p> : null}
      {loadError && !status ? (
        <div role="alert" className="flex items-center gap-3 text-sm font-medium text-red">
          <span>{t("loadError")}</span>
          <Button type="button" variant="secondary" size="md" onClick={() => void refresh()}>
            {t("retry")}
          </Button>
        </div>
      ) : null}

      {status ? (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <section
              data-testid="compliance-pia"
              className="flex flex-col gap-2 rounded-lg border border-line bg-surface-sunken p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-ink">{t("piaTitle")}</h3>
                <StatusDot
                  label={t("piaSigned")}
                  tone="moss"
                  icon={
                    <FileCheck2 className="size-icon-sm" strokeWidth={1.75} aria-hidden="true" />
                  }
                />
              </div>
              <p className="text-sm text-ink">
                {t("piaVersion", { version: status.pia.version })} ·{" "}
                {t("piaSignedAt", { date: formatComplianceDate(status.pia.signedAt, locale) })}
              </p>
              <p className="text-sm text-ink-2">
                {t("piaSignedBy", { name: status.pia.signedBy })}
              </p>
              <div className="mt-2 flex flex-col gap-1 border-t border-line pt-3">
                <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <UserCheck
                    className="size-icon-sm text-ink-2"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  {t("privacyOfficerTitle")}
                </p>
                <p className="text-sm text-ink">{status.privacyOfficer.name}</p>
                <p className="text-sm text-ink-2">
                  {locale.startsWith("fr")
                    ? status.privacyOfficer.roleFr
                    : status.privacyOfficer.roleEn}
                </p>
                <p className="text-sm text-ink-2">{status.privacyOfficer.email}</p>
              </div>
              <p className="text-xs text-ink-2">
                {t("noticeVersion", { version: status.privacyNoticeVersion })}
              </p>
              <Link
                href={`/privacy?lang=${locale.startsWith("fr") ? "fr" : "en"}`}
                className="text-sm font-medium text-ink underline decoration-accent underline-offset-4"
                data-testid="compliance-privacy-link"
              >
                {t("privacyNoticeLink")}
              </Link>
            </section>

            <section
              data-testid="compliance-counts"
              className="flex flex-col gap-2 rounded-lg border border-line bg-surface-sunken p-4"
            >
              <h3 className="text-sm font-semibold text-ink">{t("countsTitle")}</h3>
              <div className="flex flex-wrap gap-2">
                <Badge variant="tag" size="sm">
                  {t("countTotalGuests", { count: counts?.totalGuests ?? 0 })}
                </Badge>
                <Badge variant="tag" size="sm">
                  {t("countAnonymizedGuests", { count: counts?.anonymizedGuests ?? 0 })}
                </Badge>
                <Badge variant="status" tone="amber" size="sm">
                  {t("countLegalHoldGuests", { count: counts?.legalHoldGuests ?? 0 })}
                </Badge>
                <Badge
                  variant="status"
                  tone={counts?.eligibleForRetention ? "amber" : "stone"}
                  size="sm"
                >
                  {t("countEligibleRetention", { count: counts?.eligibleForRetention ?? 0 })}
                </Badge>
                <Badge variant="tag" size="sm">
                  {t("countDeletionRequested", { count: counts?.deletionRequestedGuests ?? 0 })}
                </Badge>
                <Badge variant="tag" size="sm">
                  {t("countOpenActivity", { count: counts?.openActivityGuests ?? 0 })}
                </Badge>
                <Badge variant="tag" size="sm">
                  {t("countExpiredExports", { count: counts?.expiredExports ?? 0 })}
                </Badge>
              </div>
              <div className="mt-2 border-t border-line pt-3">
                <p className="text-sm font-semibold text-ink">{t("lastRunTitle")}</p>
                {lastRun ? (
                  <div data-testid="compliance-last-run" className="mt-1 flex flex-col gap-1">
                    <p className="text-sm text-ink">
                      {t("lastRunAt", { date: formatComplianceDate(lastRun.createdAt, locale) })}
                    </p>
                    <p className="text-xs text-ink-2">
                      {t("lastRunSummary", {
                        anonymized: lastRunNumber(lastRun.summary, "anonymized"),
                        skippedLegalHold: lastRunNumber(lastRun.summary, "skippedLegalHold"),
                        expiredExportsDeleted: lastRunNumber(
                          lastRun.summary,
                          "expiredExportsDeleted",
                        ),
                      })}
                    </p>
                  </div>
                ) : (
                  <p className="mt-1 text-sm text-ink-2">{t("lastRunNone")}</p>
                )}
              </div>
            </section>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <section
              data-testid="compliance-retention"
              className="flex flex-col gap-2 rounded-lg border border-line p-4"
            >
              <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
                <Clock className="size-icon-sm text-ink-2" strokeWidth={1.75} aria-hidden="true" />
                {t("retentionTitle")}
              </h3>
              <ul className="flex flex-col gap-1.5 text-sm text-ink-2">
                {status.retentionSchedule.map((entry) => (
                  <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span>{t(retentionLabelKey(entry.id), { value: entry.value })}</span>
                    {entry.immutable ? (
                      <Badge variant="status" tone="stone" size="sm">
                        {t("retentionImmutable")}
                      </Badge>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>

            <section
              data-testid="compliance-policies"
              className="flex flex-col gap-3 rounded-lg border border-line p-4"
            >
              <div>
                <h3 className="text-sm font-semibold text-ink">{t("consentTitle")}</h3>
                <p className="mt-1 text-sm text-ink-2">{t("consentBody")}</p>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-ink">{t("tipTitle")}</h3>
                <p className="mt-1 text-sm text-ink-2">{t("tipBody")}</p>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-ink">{t("allergenTitle")}</h3>
                <p className="mt-1 text-sm text-ink-2">{t("allergenBody")}</p>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-ink">{t("frenchAuditTitle")}</h3>
                <p className="mt-1 text-sm text-ink-2">{t("frenchAuditBody")}</p>
              </div>
            </section>
          </div>

          <section
            data-testid="compliance-subprocessors"
            className="flex flex-col gap-2 rounded-lg border border-line p-4"
          >
            <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
              <ShieldCheck
                className="size-icon-sm text-ink-2"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              {t("subprocessorsTitle")}
            </h3>
            <p className="text-sm text-ink-2">{t("subprocessorsBody")}</p>
            <ul className="grid gap-2 sm:grid-cols-2">
              {status.subprocessors.map((vendor) => (
                <li
                  key={vendor.id}
                  className="flex flex-col gap-1 rounded-md bg-surface-sunken px-3 py-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-ink">{vendor.name}</span>
                    <Badge
                      variant="status"
                      tone={vendor.mode === "active" ? "moss" : "stone"}
                      size="sm"
                    >
                      {t(subprocessorModeKey(vendor.mode))}
                    </Badge>
                  </div>
                  <span className="text-ink-2">{vendor.purpose}</span>
                  <span className="text-ink-2">{vendor.region}</span>
                </li>
              ))}
            </ul>
          </section>

          <section
            data-testid="compliance-retention-run"
            className="flex flex-col gap-3 rounded-lg border border-line p-4"
          >
            <div>
              <h3 className="text-sm font-semibold text-ink">{t("runTitle")}</h3>
              <p className="mt-1 max-w-[80ch] text-sm text-ink-2">{t("runBody")}</p>
            </div>
            <div>
              <Button
                ref={retentionButtonRef}
                type="button"
                variant="secondary"
                size="md"
                onClick={() => setConfirmOpen(true)}
                disabled={running || !status.canRunRetention}
                loading={running}
                leadingIcon={
                  <Play className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
                }
                data-testid="compliance-retention-button"
              >
                {running ? t("running") : t("runButton")}
              </Button>
              {!status.canRunRetention ? (
                <p className="mt-1 text-xs text-ink-2">{t("runForbidden")}</p>
              ) : null}
            </div>
          </section>

          {notice ? (
            <p
              role={notice.tone === "error" ? "alert" : "status"}
              data-testid="compliance-notice"
              data-tone={notice.tone}
              className={[
                "rounded-md border px-3 py-2 text-sm",
                notice.tone === "error"
                  ? "border-red bg-red-soft text-ink"
                  : "border-moss bg-moss-soft text-ink",
              ].join(" ")}
            >
              {notice.tone === "success"
                ? t("runSuccess", {
                    anonymized: notice.result.summary.anonymized,
                    expiredExportsDeleted: notice.result.summary.expiredExportsDeleted,
                  })
                : t(notice.key)}
            </p>
          ) : null}

          <Dialog
            open={confirmOpen}
            onOpenChange={(open) => {
              if (!running) {
                setConfirmOpen(open);
              }
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              retentionButtonRef.current?.focus();
            }}
            title={t("runConfirmTitle")}
            description={t("runConfirmBody")}
            closeLabel={t("runCancel")}
            destructive
            footer={
              <>
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  disabled={running}
                  onClick={() => setConfirmOpen(false)}
                  data-testid="compliance-retention-cancel"
                >
                  {t("runCancel")}
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  loading={running}
                  onClick={() => void executeRetention()}
                  data-testid="compliance-retention-confirm"
                >
                  {t("runConfirmAction")}
                </Button>
              </>
            }
          >
            <p className="text-sm text-ink-2">{status.tenant.name}</p>
          </Dialog>
        </>
      ) : null}
    </Card>
  );
}
