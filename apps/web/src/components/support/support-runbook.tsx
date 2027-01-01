"use client";

import { OBSERVABILITY_THRESHOLDS } from "@vif/domain/observability";
import {
  createTranslator,
  htmlLang,
  isLocale,
  type Locale,
  localeShortLabels,
  locales,
} from "@vif/i18n";
import { Card, SegmentedControl } from "@vif/ui";
import { Activity, AlertTriangle, FileJson, LifeBuoy, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useMemo, useState } from "react";

function Section({
  title,
  icon,
  children,
}: {
  title: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2 rounded-lg border border-line bg-surface-sunken p-4">
      <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
        <span className="text-ink-2" aria-hidden="true">
          {icon}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

export function SupportRunbook({ initialLocale }: { initialLocale: Locale }) {
  const [locale, setLocale] = useState<Locale>(initialLocale);
  const tr = useMemo(() => createTranslator(locale), [locale]);
  const t = tr.t;

  useEffect(() => {
    document.documentElement.lang = htmlLang[locale];
  }, [locale]);

  return (
    <main className="min-h-dvh bg-canvas text-ink" data-testid="support-runbook">
      <div className="mx-auto flex w-full max-w-[880px] flex-col gap-6 px-4 py-6 sm:px-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <p className="inline-flex items-center gap-2 text-sm font-semibold text-ink">
            <LifeBuoy className="size-icon-md text-accent" strokeWidth={1.75} aria-hidden="true" />
            {t("common.venueName")} — {t("common.appName")}
          </p>
          <SegmentedControl
            label={t("support.languageLabel")}
            value={locale}
            size="lg"
            fullWidth={false}
            className="w-28"
            options={locales.map((value) => ({ value, label: localeShortLabels[value] }))}
            onValueChange={(value) => {
              if (isLocale(value)) {
                setLocale(value);
              }
            }}
          />
        </header>

        <Card padding="lg" className="flex flex-col gap-5">
          <div className="border-t-2 border-accent pt-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-accent">
              {t("support.eyebrow")}
            </p>
            <h1 className="mt-1 text-2xl font-semibold text-ink sm:text-3xl">
              {t("support.title")}
            </h1>
            <p className="mt-2 max-w-[68ch] text-md text-ink-2">{t("support.intro")}</p>
          </div>

          <Section
            title={t("support.statusTitle")}
            icon={<Activity className="size-icon-md" strokeWidth={1.75} />}
          >
            <p className="text-sm text-ink-2">{t("support.statusBody")}</p>
            <Link
              href="/status"
              className="inline-flex min-h-11 w-fit items-center gap-2 text-sm font-medium text-ink underline decoration-accent underline-offset-4"
              data-testid="support-status-link"
            >
              {t("support.statusLink")}
            </Link>
          </Section>

          <Section
            title={t("support.triageTitle")}
            icon={<LifeBuoy className="size-icon-md" strokeWidth={1.75} />}
          >
            <p className="text-sm text-ink-2">{t("support.triageBody")}</p>
            <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm text-ink-2">
              <li>{t("support.triageStep1")}</li>
              <li>{t("support.triageStep2")}</li>
              <li>{t("support.triageStep3")}</li>
            </ul>
            <Link
              href="/observability"
              className="inline-flex min-h-11 w-fit items-center gap-2 text-sm font-medium text-ink underline decoration-accent underline-offset-4"
              data-testid="support-observability-link"
            >
              {t("support.observabilityLink")}
            </Link>
          </Section>

          <Section
            title={t("support.alertsTitle")}
            icon={<AlertTriangle className="size-icon-md" strokeWidth={1.75} />}
          >
            <p className="text-sm text-ink-2">{t("support.alertsBody")}</p>
            <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm text-ink-2">
              <li>
                {t("support.alertApi", {
                  rate: OBSERVABILITY_THRESHOLDS.apiErrorRatePct,
                })}
              </li>
              <li>
                {t("support.alertSyncLag", {
                  seconds: OBSERVABILITY_THRESHOLDS.syncLagSeconds,
                })}
              </li>
              <li>{t("support.alertSyncDlq", { count: OBSERVABILITY_THRESHOLDS.syncDlqCount })}</li>
              <li>
                {t("support.alertPayment", {
                  count: OBSERVABILITY_THRESHOLDS.paymentFailureSpikeCount,
                  minutes: OBSERVABILITY_THRESHOLDS.paymentFailureWindowMinutes,
                })}
              </li>
              <li>{t("support.alertKds")}</li>
              <li>
                {t("support.alertHub", {
                  seconds: OBSERVABILITY_THRESHOLDS.hubOfflineSeconds,
                })}
              </li>
            </ul>
          </Section>

          <Section
            title={t("support.bundleTitle")}
            icon={<FileJson className="size-icon-md" strokeWidth={1.75} />}
          >
            <p className="text-sm text-ink-2">{t("support.bundleBody")}</p>
          </Section>

          <Section
            title={t("support.diagnosticsTitle")}
            icon={<ShieldCheck className="size-icon-md" strokeWidth={1.75} />}
          >
            <p className="text-sm text-ink-2">{t("support.diagnosticsBody")}</p>
          </Section>

          <Section
            title={t("support.escalationTitle")}
            icon={<LifeBuoy className="size-icon-md" strokeWidth={1.75} />}
          >
            <p className="text-sm text-ink-2">{t("support.escalationBody")}</p>
            <p className="text-xs font-medium text-ink-2">{t("support.runbookLink")}</p>
          </Section>

          <div className="flex flex-wrap items-center gap-4 border-t border-line pt-4 text-sm">
            <Link
              href="/status"
              className="inline-flex min-h-11 items-center font-medium text-accent underline underline-offset-4"
            >
              {t("support.statusLink")}
            </Link>
            <Link
              href="/privacy"
              className="inline-flex min-h-11 items-center font-medium text-ink-2 underline underline-offset-4"
            >
              {t("support.privacyLink")}
            </Link>
          </div>
        </Card>
      </div>
    </main>
  );
}
