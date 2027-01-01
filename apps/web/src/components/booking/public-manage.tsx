"use client";

import {
  createTranslator,
  htmlLang,
  isLocale,
  type Locale,
  localeShortLabels,
  locales,
} from "@vif/i18n";
import { Button, Card, SegmentedControl } from "@vif/ui";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

export interface ManagedReservation {
  id: string;
  publicCode: string | null;
  status: string;
  startAt: string;
  partySize: number;
  guest: { name: string | null } | null;
}

export interface ManagedVenue {
  name: string;
  slug: string | null;
  address: string | null;
  timezone: string;
}

export interface PublicManageProps {
  slug: string;
  code: string;
  token: string;
  initialLocale: Locale;
  initialReservation: ManagedReservation;
  venue: ManagedVenue;
}

export function PublicManage({
  slug,
  code,
  token,
  initialLocale,
  initialReservation,
  venue,
}: PublicManageProps) {
  const [locale, setLocale] = useState<Locale>(initialLocale);
  const tr = useMemo(() => createTranslator(locale), [locale]);
  const t = tr.t;
  const [reservation, setReservation] = useState(initialReservation);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cancelledNotice, setCancelledNotice] = useState(false);

  useEffect(() => {
    document.documentElement.lang = htmlLang[locale];
  }, [locale]);

  const start = new Date(reservation.startAt);
  const dateLabel = new Intl.DateTimeFormat(locale, {
    timeZone: venue.timezone,
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(start);
  const timeLabel = new Intl.DateTimeFormat(locale, {
    timeZone: venue.timezone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(start);
  const canCancel = reservation.status === "pending" || reservation.status === "confirmed";

  const cancelReservation = async (): Promise<void> => {
    setCancelling(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/public/venues/${encodeURIComponent(slug)}/reservations/${encodeURIComponent(code)}/cancel`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ token }),
        },
      );
      if (!response.ok) {
        setError(t("booking.manageError"));
        return;
      }
      const body = (await response.json()) as { reservation: ManagedReservation };
      setReservation(body.reservation);
      setCancelledNotice(true);
    } catch {
      setError(t("booking.manageError"));
    } finally {
      setCancelling(false);
    }
  };

  return (
    <main className="min-h-dvh bg-canvas text-ink">
      <div className="mx-auto flex w-full max-w-[720px] flex-col gap-6 px-4 py-6 sm:px-6">
        <header className="flex items-center justify-between gap-4">
          <p className="text-sm font-semibold text-ink">{venue.name}</p>
          <SegmentedControl
            label={t("booking.languageLabel")}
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
              {t("booking.manageMetaTitle")}
            </p>
            <h1 className="mt-1 text-2xl font-semibold text-ink">{t("booking.manageTitle")}</h1>
          </div>
          <div className="rounded-lg border border-line bg-surface-sunken p-4">
            <p className="text-xs font-medium text-ink-2">{t("booking.codeLabel")}</p>
            <p className="vif-tabular text-lg font-semibold text-ink">{reservation.publicCode}</p>
          </div>
          <dl className="grid gap-3 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium text-ink-2">{t("booking.confirmDate")}</dt>
              <dd className="text-sm font-medium text-ink">
                {dateLabel} · <span className="vif-tabular">{timeLabel}</span>
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-ink-2">{t("booking.confirmParty")}</dt>
              <dd className="text-sm font-medium text-ink">
                {t("booking.summaryPartyValue", { count: reservation.partySize })}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs font-medium text-ink-2">{t("booking.confirmAddress")}</dt>
              <dd className="text-sm font-medium text-ink">{venue.address ?? venue.name}</dd>
            </div>
          </dl>
          {cancelledNotice ? (
            <p
              role="status"
              className="rounded-md border border-moss bg-moss-soft px-3 py-2 text-sm font-medium text-ink"
            >
              {t("booking.manageCancelSuccess")}
            </p>
          ) : null}
          {error ? (
            <p role="alert" className="text-sm font-medium text-red">
              {error}
            </p>
          ) : null}
          {canCancel ? (
            <Button
              type="button"
              variant="danger"
              size="lg"
              loading={cancelling}
              onClick={() => {
                void cancelReservation();
              }}
            >
              {t("booking.manageCancelButton")}
            </Button>
          ) : null}
          <div className="flex flex-wrap gap-4">
            <Link
              href={`/book/${encodeURIComponent(venue.slug ?? slug)}`}
              className="text-sm font-medium text-accent underline underline-offset-4"
            >
              {t("booking.manageBackLink")}
            </Link>
            <Link
              href={`/privacy?lang=${locale === "en-CA" ? "en" : "fr"}`}
              className="text-sm font-medium text-accent underline underline-offset-4"
              data-testid="manage-privacy-link"
            >
              {t("privacy.metaTitle")}
            </Link>
          </div>
        </Card>
      </div>
    </main>
  );
}
