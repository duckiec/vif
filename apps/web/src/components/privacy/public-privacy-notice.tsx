"use client";

import {
  COMPLIANCE_PRIVACY_NOTICE_VERSION,
  COMPLIANCE_PRIVACY_OFFICER,
} from "@vif/domain/compliance";
import {
  createTranslator,
  htmlLang,
  isLocale,
  type Locale,
  localeShortLabels,
  locales,
} from "@vif/i18n";
import { Card, SegmentedControl } from "@vif/ui";
import { ShieldCheck } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

export function PublicPrivacyNotice({ initialLocale }: { initialLocale: Locale }) {
  const [locale, setLocale] = useState<Locale>(initialLocale);
  const tr = useMemo(() => createTranslator(locale), [locale]);
  const t = tr.t;

  useEffect(() => {
    document.documentElement.lang = htmlLang[locale];
  }, [locale]);

  const officerRole =
    locale === "fr-CA" ? COMPLIANCE_PRIVACY_OFFICER.roleFr : COMPLIANCE_PRIVACY_OFFICER.roleEn;

  return (
    <main className="min-h-dvh bg-canvas text-ink" data-testid="privacy-notice">
      <div className="mx-auto flex w-full max-w-[880px] flex-col gap-6 px-4 py-6 sm:px-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <p className="inline-flex items-center gap-2 text-sm font-semibold text-ink">
            <ShieldCheck
              className="size-icon-md text-accent"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            {t("common.venueName")} · {t("common.appName")}
          </p>
          <SegmentedControl
            label={t("privacy.languageLabel")}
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
              {t("privacy.eyebrow")}
            </p>
            <h1 className="mt-1 text-2xl font-semibold text-ink sm:text-3xl">
              {t("privacy.title")}
            </h1>
            <p className="mt-2 max-w-[68ch] text-md text-ink-2">{t("privacy.intro")}</p>
            <p className="mt-2 text-xs text-ink-2" data-testid="privacy-version">
              {t("privacy.versionLabel", { version: COMPLIANCE_PRIVACY_NOTICE_VERSION })}
            </p>
          </div>

          <section className="flex flex-col gap-2 rounded-lg border border-line bg-surface-sunken p-4">
            <h2 className="text-sm font-semibold text-ink">{t("privacy.officerTitle")}</h2>
            <p className="text-sm text-ink">
              {t("privacy.officerContact", {
                name: COMPLIANCE_PRIVACY_OFFICER.name,
                role: officerRole,
                email: COMPLIANCE_PRIVACY_OFFICER.email,
              })}
            </p>
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="text-base font-semibold text-ink">{t("privacy.dataTitle")}</h2>
            <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm text-ink-2">
              <li>{t("privacy.dataReservations")}</li>
              <li>{t("privacy.dataGuests")}</li>
              <li>{t("privacy.dataConsent")}</li>
              <li>{t("privacy.dataPayments")}</li>
              <li>{t("privacy.dataTechnical")}</li>
            </ul>
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="text-base font-semibold text-ink">{t("privacy.purposesTitle")}</h2>
            <p className="text-sm text-ink-2">{t("privacy.purposesBody")}</p>
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="text-base font-semibold text-ink">{t("privacy.consentTitle")}</h2>
            <p className="text-sm text-ink-2">{t("privacy.consentBody")}</p>
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="text-base font-semibold text-ink">{t("privacy.retentionTitle")}</h2>
            <p className="text-sm text-ink-2">{t("privacy.retentionBody")}</p>
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="text-base font-semibold text-ink">{t("privacy.rightsTitle")}</h2>
            <p className="text-sm text-ink-2">{t("privacy.rightsBody")}</p>
            <p className="text-sm font-medium text-ink">
              {t("privacy.rightsContact", { email: COMPLIANCE_PRIVACY_OFFICER.email })}
            </p>
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="text-base font-semibold text-ink">{t("privacy.cookiesTitle")}</h2>
            <p className="text-sm text-ink-2">{t("privacy.cookiesBody")}</p>
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="text-base font-semibold text-ink">{t("privacy.transfersTitle")}</h2>
            <p className="text-sm text-ink-2">{t("privacy.transfersBody")}</p>
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="text-base font-semibold text-ink">{t("privacy.subprocessorsTitle")}</h2>
            <p className="text-sm text-ink-2">{t("privacy.subprocessorsBody")}</p>
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="text-base font-semibold text-ink">{t("privacy.breachTitle")}</h2>
            <p className="text-sm text-ink-2">{t("privacy.breachBody")}</p>
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="text-base font-semibold text-ink">{t("privacy.complaintTitle")}</h2>
            <p className="text-sm text-ink-2">{t("privacy.complaintBody")}</p>
          </section>

          <section className="flex flex-col gap-2 rounded-lg border border-amber bg-amber-soft p-4">
            <h2 className="text-base font-semibold text-ink">{t("privacy.allergenTitle")}</h2>
            <p className="text-sm text-ink">{t("privacy.allergenBody")}</p>
          </section>
        </Card>
      </div>
    </main>
  );
}
