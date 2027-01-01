"use client";

import {
  createTranslator,
  htmlLang,
  isLocale,
  type Locale,
  localeShortLabels,
  locales,
  type MessageKey,
} from "@vif/i18n";
import { Button, Card, Input, SegmentedControl } from "@vif/ui";
import { ArrowLeft, CalendarPlus, MapPin } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";

export interface PublicVenue {
  name: string;
  slug: string | null;
  address: string | null;
  timezone: string;
  currency?: string;
}

export interface PublicBookingProps {
  slug: string;
  initialLocale: Locale;
  initialVenue: PublicVenue | null;
  today: string;
}

interface AvailabilitySlot {
  time: string;
  startAt: string;
  options: number;
  combination: boolean;
}

interface AvailabilityResponse {
  date: string;
  service: "dinner" | "brunch";
  closed: boolean;
  allTimes: string[];
  slots: AvailabilitySlot[];
  unavailableTimes: string[];
  waitlistAvailable: boolean;
}

interface ReservationResponse {
  id: string;
  publicCode: string | null;
  status: string;
  startAt: string;
  durationMin: number;
  partySize: number;
  tableLabel: string | null;
}

interface ConfirmationResponse {
  reservation: ReservationResponse;
  guest: { id: string; name: string; email: string | null; phone: string | null };
  manageUrl: string;
}

type Step = 1 | 2 | 3 | 4;

const allergenKeys = [
  "booking.allergenMilk",
  "booking.allergenEgg",
  "booking.allergenFish",
  "booking.allergenShellfish",
  "booking.allergenTreeNuts",
  "booking.allergenPeanuts",
  "booking.allergenWheat",
  "booking.allergenSoy",
  "booking.allergenSesame",
  "booking.allergenMustard",
  "booking.allergenSulphites",
  "booking.allergenLupin",
  "booking.allergenCelery",
  "booking.allergenMolluscs",
] as const satisfies ReadonlyArray<MessageKey>;

function addDaysIso(dateIso: string, days: number): string {
  const [year, month, day] = dateIso.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function formatDateLabel(
  dateIso: string,
  locale: Locale,
  options: Intl.DateTimeFormatOptions,
): string {
  return new Intl.DateTimeFormat(locale, { timeZone: "UTC", ...options }).format(
    new Date(`${dateIso}T12:00:00.000Z`),
  );
}

function formatReservationMoment(
  startAt: string,
  locale: Locale,
  timeZone: string,
): { date: string; time: string } {
  const date = new Date(startAt);
  return {
    date: new Intl.DateTimeFormat(locale, {
      timeZone,
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    }).format(date),
    time: new Intl.DateTimeFormat(locale, {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(date),
  };
}

class BookingRequestError extends Error {
  readonly fieldCode: string | null;
  readonly field: string | null;
  constructor(message: string, field: string | null, fieldCode: string | null) {
    super(message);
    this.name = "BookingRequestError";
    this.field = field;
    this.fieldCode = fieldCode;
  }
}

export function PublicBooking({ slug, initialLocale, initialVenue, today }: PublicBookingProps) {
  const [locale, setLocale] = useState<Locale>(initialLocale);
  const tr = useMemo(() => createTranslator(locale), [locale]);
  const t = tr.t;

  const [step, setStep] = useState<Step>(1);
  const [partySize, setPartySize] = useState(2);
  const [date, setDate] = useState(today);
  const [service, setService] = useState<"dinner" | "brunch">("dinner");
  const [availability, setAvailability] = useState<AvailabilityResponse | null>(null);
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [availabilityError, setAvailabilityError] = useState<string | null>(null);
  const [selectedTime, setSelectedTime] = useState<string | null>(null);
  const [waitlistNotice, setWaitlistNotice] = useState(false);

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [notes, setNotes] = useState("");
  const [allergen, setAllergen] = useState("");
  const [reminderConsent, setReminderConsent] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [policyAccepted, setPolicyAccepted] = useState(false);
  const [website, setWebsite] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState<ConfirmationResponse | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const errorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setHydrated(true);
  }, []);

  useEffect(() => {
    document.documentElement.lang = htmlLang[locale];
  }, [locale]);

  useEffect(() => {
    if (generalError) {
      errorRef.current?.focus();
    }
  }, [generalError]);

  const stripDates = useMemo(
    () => Array.from({ length: 7 }, (_, index) => addDaysIso(today, index)),
    [today],
  );

  useEffect(() => {
    if (step !== 2 || partySize > 8) {
      return;
    }
    let cancelled = false;
    setAvailabilityLoading(true);
    setAvailabilityError(null);
    setWaitlistNotice(false);
    const params = new URLSearchParams({
      date,
      partySize: String(partySize),
      service,
    });
    fetch(`/api/public/venues/${encodeURIComponent(slug)}/availability?${params.toString()}`)
      .then(async (response) => {
        if (!response.ok) {
          throw new Error("availability");
        }
        return (await response.json()) as AvailabilityResponse;
      })
      .then((payload) => {
        if (!cancelled) {
          setAvailability(payload);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAvailabilityError(t("booking.errorGeneric"));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setAvailabilityLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [step, date, partySize, service, slug, t]);

  if (!initialVenue) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-canvas px-4 text-ink">
        <Card padding="lg" className="w-full max-w-[640px]">
          <p role="alert" className="text-md font-medium text-ink">
            {t("booking.venueNotFound")}
          </p>
        </Card>
      </main>
    );
  }

  const venue = initialVenue;
  const venueName = venue.name;

  const validateDetails = (): boolean => {
    const next: Record<string, string> = {};
    if (!firstName.trim()) {
      next.firstName = t("booking.errorRequired");
    }
    if (!lastName.trim()) {
      next.lastName = t("booking.errorRequired");
    }
    if (!/^[+()\d\s.-]{7,}$/.test(phone.trim())) {
      next.phone = t("booking.errorPhone");
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      next.email = t("booking.errorEmail");
    }
    if (!policyAccepted) {
      next.policyAccepted = t("booking.errorPolicy");
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const submitReservation = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setGeneralError(null);
    if (!selectedTime) {
      setGeneralError(t("booking.errorSlotUnavailable"));
      setStep(2);
      return;
    }
    if (!validateDetails()) {
      setGeneralError(t("booking.errorValidation"));
      return;
    }
    setSubmitting(true);
    try {
      const response = await fetch(`/api/public/venues/${encodeURIComponent(slug)}/reservations`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          date,
          time: selectedTime,
          partySize,
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          phone: phone.trim(),
          email: email.trim(),
          locale,
          notes: notes.trim() ? notes.trim() : undefined,
          allergen: allergen ? t(allergen as MessageKey) : undefined,
          reminderConsent,
          marketingConsent,
          policyAccepted,
          website,
        }),
      });
      if (!response.ok) {
        let field: string | null = null;
        let fieldCode: string | null = null;
        try {
          const body = (await response.json()) as {
            code?: string;
            errors?: Array<{ field?: string; code?: string; message?: string }>;
          };
          if (Array.isArray(body.errors) && body.errors[0]) {
            field = body.errors[0].field ?? null;
            fieldCode = body.errors[0].code ?? null;
          }
          if (body.code) {
            fieldCode = fieldCode ?? body.code;
          }
        } catch {
          // Generic error copy below.
        }
        throw new BookingRequestError(t("booking.errorGeneric"), field, fieldCode);
      }
      const body = (await response.json()) as ConfirmationResponse;
      setConfirmation(body);
      setStep(4);
    } catch (error) {
      if (error instanceof BookingRequestError) {
        if (error.fieldCode === "slot_unavailable" || error.fieldCode === "pacing_limit") {
          setGeneralError(t("booking.errorSlotUnavailable"));
          setStep(2);
          setSelectedTime(null);
        } else {
          setGeneralError(t("booking.errorGeneric"));
        }
      } else {
        setGeneralError(t("booking.errorGeneric"));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const summaryDateLabel = formatDateLabel(date, locale, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  const renderSummaryRail = () => (
    <aside aria-label={t("booking.summaryRailLabel")} className="lg:sticky lg:top-6 lg:self-start">
      <Card padding="md" className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold text-ink">{t("booking.summaryTitle")}</h2>
        <dl className="flex flex-col gap-2 text-sm">
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-ink-2">{t("booking.summaryVenue")}</dt>
            <dd className="text-right font-medium text-ink">{venueName}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-ink-2">{t("booking.summaryDate")}</dt>
            <dd className="text-right font-medium text-ink">{summaryDateLabel}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-ink-2">{t("booking.summaryTime")}</dt>
            <dd className="vif-tabular text-right font-medium text-ink">{selectedTime ?? "-"}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-ink-2">{t("booking.summaryParty")}</dt>
            <dd className="text-right font-medium text-ink">
              {t("booking.summaryPartyValue", { count: partySize })}
            </dd>
          </div>
        </dl>
        <div className="border-t border-line pt-3">
          <p className="text-xs font-semibold text-ink">{t("booking.policyTitle")}</p>
          <p className="mt-1 text-xs text-ink-2">{t("booking.policyBody")}</p>
        </div>
      </Card>
    </aside>
  );

  const renderConfirmation = () => {
    if (!confirmation) {
      return null;
    }
    const reservation = confirmation.reservation;
    const moment = formatReservationMoment(reservation.startAt, locale, venue.timezone);
    const isPending = reservation.status === "pending";
    const calendarStart = new Date(reservation.startAt);
    const calendarEnd = new Date(calendarStart.getTime() + reservation.durationMin * 60_000);
    const compactDates = `${calendarStart.toISOString().replace(/[-:]/g, "").split(".")[0]}Z/${
      calendarEnd.toISOString().replace(/[-:]/g, "").split(".")[0]
    }Z`;
    const calendarUrl = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(
      `${venueName} - ${t("booking.metaTitle")}`,
    )}&dates=${compactDates}&location=${encodeURIComponent(venue.address ?? venueName)}`;
    const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      venue.address ?? venueName,
    )}`;
    return (
      <Card padding="lg" className="flex flex-col gap-5">
        <div className="flex flex-col gap-1 border-t-2 border-accent pt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-accent">
            {isPending ? t("booking.pendingEyebrow") : t("booking.confirmEyebrow")}
          </p>
          <h2 className="text-2xl font-semibold text-ink">
            {isPending
              ? t("booking.pendingTitle", { guest: firstName.trim() })
              : t("booking.confirmTitle", { guest: firstName.trim() })}
          </h2>
          <p className="text-md text-ink-2">
            {isPending ? t("booking.pendingBody") : t("booking.confirmBody", { venue: venueName })}
          </p>
        </div>
        <div className="rounded-lg border border-line bg-surface-sunken p-4">
          <p className="text-xs font-medium text-ink-2">{t("booking.codeLabel")}</p>
          <p className="vif-tabular text-lg font-semibold text-ink">{reservation.publicCode}</p>
        </div>
        <dl className="grid gap-3 sm:grid-cols-2">
          <div>
            <dt className="text-xs font-medium text-ink-2">{t("booking.confirmDate")}</dt>
            <dd className="text-sm font-medium text-ink">
              {moment.date} · <span className="vif-tabular">{moment.time}</span>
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
            <dd className="text-sm font-medium text-ink">{venue.address ?? venueName}</dd>
          </div>
        </dl>
        <div className="flex flex-wrap gap-2">
          <a
            href={mapUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center gap-2 rounded-md border border-line-strong bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-raised"
          >
            <MapPin className="size-4" aria-hidden="true" />
            {t("booking.mapLink")}
          </a>
          <a
            href={calendarUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center gap-2 rounded-md border border-line-strong bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-raised"
          >
            <CalendarPlus className="size-4" aria-hidden="true" />
            {t("booking.calendarLink")}
          </a>
          <a
            href={confirmation.manageUrl}
            className="inline-flex min-h-11 items-center rounded-md px-4 text-sm font-medium text-accent underline underline-offset-4"
          >
            {t("booking.manageLink")}
          </a>
        </div>
        <div className="border-t border-line pt-4">
          <p className="text-sm font-semibold text-ink">{t("booking.confirmationPolicyTitle")}</p>
          <p className="mt-1 text-sm text-ink-2">{t("booking.policyBody")}</p>
        </div>
      </Card>
    );
  };

  return (
    <main data-hydrated={hydrated ? "true" : "false"} className="min-h-dvh bg-canvas text-ink">
      <div className="mx-auto flex w-full max-w-[1040px] flex-col gap-6 px-4 py-4 sm:px-6 lg:py-8">
        <header className="flex flex-col gap-5">
          <div className="flex items-center justify-between gap-4">
            <p className="text-sm font-semibold text-ink">{venueName}</p>
            <SegmentedControl
              label={t("booking.languageLabel")}
              value={locale}
              size="lg"
              fullWidth={false}
              className="w-28"
              options={locales.map((value) => ({
                value,
                label: localeShortLabels[value],
              }))}
              onValueChange={(value) => {
                if (isLocale(value)) {
                  setLocale(value);
                }
              }}
            />
          </div>
          <div className="border-t-2 border-accent pt-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-accent-hover">
              {t("booking.eyebrow")}
            </p>
            <h1 className="mt-2 max-w-[640px] text-3xl font-semibold leading-tight text-ink sm:text-4xl">
              {t("booking.heroTitle", { venue: venueName })}
            </h1>
            <p className="mt-2 max-w-[560px] text-md text-ink-2">{t("booking.heroSubtitle")}</p>
          </div>
        </header>

        {step !== 4 ? (
          <ol aria-label={t("booking.stepNavLabel")} className="grid grid-cols-3 gap-2 text-sm">
            {([1, 2, 3] as const).map((index) => {
              const label =
                index === 1
                  ? t("booking.stepDateParty")
                  : index === 2
                    ? t("booking.stepTime")
                    : t("booking.stepDetails");
              const active = step === index;
              const complete = step > index;
              return (
                <li
                  key={index}
                  aria-current={active ? "step" : undefined}
                  className={`rounded-md border px-3 py-2 ${
                    active
                      ? "border-accent bg-surface-raised font-semibold text-ink"
                      : complete
                        ? "border-line-strong bg-surface font-medium text-ink"
                        : "border-line bg-surface text-ink-2"
                  }`}
                >
                  <span className="vif-tabular mr-1 text-xs">{index}</span>
                  <span className="text-sm">{label}</span>
                </li>
              );
            })}
          </ol>
        ) : null}

        {generalError ? (
          <div
            ref={errorRef}
            role="alert"
            tabIndex={-1}
            className="rounded-lg border border-red bg-red-soft px-4 py-3 text-sm font-medium text-ink"
          >
            {generalError}
          </div>
        ) : null}

        {step === 4 ? (
          <div className="mx-auto w-full max-w-[720px]">{renderConfirmation()}</div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,640px)_320px] lg:items-start">
            <div className="min-w-0">
              {step === 1 ? (
                <Card padding="lg" className="flex flex-col gap-5">
                  <h2 className="text-lg font-semibold text-ink">{t("booking.stepDateParty")}</h2>
                  <div className="flex flex-col gap-2">
                    <p className="text-sm font-medium text-ink">{t("booking.partyLabel")}</p>
                    <div className="grid grid-cols-4 gap-2">
                      {[1, 2, 3, 4, 5, 6, 7, 8].map((count) => (
                        <button
                          key={count}
                          type="button"
                          aria-pressed={partySize === count}
                          aria-label={t("booking.partyOption", { count })}
                          onClick={() => {
                            setPartySize(count);
                            setSelectedTime(null);
                          }}
                          className={`vif-focus-ring vif-tabular min-h-11 rounded-md border px-2 text-sm font-medium ${
                            partySize === count
                              ? "border-accent bg-accent text-accent-ink"
                              : "border-line bg-surface text-ink hover:bg-surface-raised"
                          }`}
                        >
                          {count}
                        </button>
                      ))}
                      <button
                        type="button"
                        aria-pressed={partySize === 9}
                        aria-label={t("booking.partyNinePlus")}
                        onClick={() => {
                          setPartySize(9);
                          setSelectedTime(null);
                        }}
                        className={`vif-focus-ring col-span-4 min-h-11 rounded-md border px-3 text-sm font-medium ${
                          partySize === 9
                            ? "border-accent bg-accent text-accent-ink"
                            : "border-line bg-surface text-ink hover:bg-surface-raised"
                        }`}
                      >
                        {t("booking.partyNinePlus")}
                      </button>
                    </div>
                    {partySize === 9 ? (
                      <p className="rounded-md border border-amber bg-amber-soft px-3 py-2 text-sm text-ink">
                        {t("booking.partyNinePlusNote")}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-col gap-3">
                    <Input
                      label={t("booking.dateLabel")}
                      type="date"
                      value={date}
                      onChange={(event) => {
                        setDate(event.target.value);
                        setSelectedTime(null);
                      }}
                      inputSize="lg"
                    />
                    <div className="flex flex-col gap-2">
                      <p className="text-sm font-medium text-ink">{t("booking.dateStripLabel")}</p>
                      <div className="grid grid-cols-4 gap-2 min-[440px]:grid-cols-7">
                        {stripDates.map((stripDate) => {
                          const selected = stripDate === date;
                          const weekday = formatDateLabel(stripDate, locale, {
                            weekday: "short",
                          });
                          const dayMonth = formatDateLabel(stripDate, locale, {
                            day: "numeric",
                            month: "short",
                          });
                          return (
                            <button
                              key={stripDate}
                              type="button"
                              aria-pressed={selected}
                              aria-label={`${weekday} ${dayMonth} — ${formatDateLabel(
                                stripDate,
                                locale,
                                {
                                  weekday: "long",
                                  month: "long",
                                  day: "numeric",
                                },
                              )}`}
                              onClick={() => {
                                setDate(stripDate);
                                setSelectedTime(null);
                              }}
                              className={`vif-focus-ring flex min-h-14 flex-col items-center justify-center rounded-md border px-1 text-xs ${
                                selected
                                  ? "border-accent bg-accent text-accent-ink"
                                  : "border-line bg-surface text-ink hover:bg-surface-raised"
                              }`}
                            >
                              <span className="font-medium">{weekday}</span>
                              <span className="vif-tabular">{dayMonth}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <SegmentedControl
                    label={t("booking.serviceLabel")}
                    value={service}
                    size="lg"
                    options={[
                      { value: "dinner", label: t("booking.serviceDinner") },
                      { value: "brunch", label: t("booking.serviceBrunch") },
                    ]}
                    onValueChange={(value) => {
                      if (value === "dinner" || value === "brunch") {
                        setService(value);
                        setSelectedTime(null);
                      }
                    }}
                  />

                  <Button
                    type="button"
                    size="xl"
                    fullWidth
                    disabled={partySize > 8 || !date}
                    onClick={() => setStep(2)}
                  >
                    {t("booking.nextButton")}
                  </Button>
                </Card>
              ) : null}

              {step === 2 ? (
                <Card padding="lg" className="flex flex-col gap-5">
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="text-lg font-semibold text-ink">{t("booking.timeTitle")}</h2>
                    <Button
                      type="button"
                      variant="ghost"
                      size="md"
                      leadingIcon={<ArrowLeft className="size-4" aria-hidden="true" />}
                      onClick={() => setStep(1)}
                    >
                      {t("booking.backButton")}
                    </Button>
                  </div>

                  {availabilityLoading ? (
                    <p role="status" className="text-sm text-ink-2">
                      {t("booking.timeLoading")}
                    </p>
                  ) : null}
                  {availabilityError ? (
                    <p role="alert" className="text-sm font-medium text-red">
                      {availabilityError}
                    </p>
                  ) : null}

                  {!availabilityLoading && !availabilityError && availability ? (
                    <>
                      {availability.closed ? (
                        <div className="rounded-lg border border-line bg-surface-sunken p-4">
                          <p className="text-sm font-semibold text-ink">
                            {t("booking.timeClosed")}
                          </p>
                          <p className="mt-1 text-sm text-ink-2">{t("booking.timeEmptyBody")}</p>
                        </div>
                      ) : availability.allTimes.length === 0 || availability.slots.length === 0 ? (
                        <div className="rounded-lg border border-line bg-surface-sunken p-4">
                          <p className="text-sm font-semibold text-ink">
                            {t("booking.timeEmptyTitle")}
                          </p>
                          <p className="mt-1 text-sm text-ink-2">{t("booking.timeEmptyBody")}</p>
                        </div>
                      ) : (
                        <fieldset className="m-0 grid min-w-0 grid-cols-3 gap-2 border-0 p-0">
                          <legend className="sr-only">{t("booking.timeGridLabel")}</legend>
                          {availability.allTimes.map((time) => {
                            const slot = availability.slots.find((entry) => entry.time === time);
                            if (!slot) {
                              return (
                                <button
                                  key={time}
                                  type="button"
                                  disabled
                                  aria-label={`${time} - ${t("booking.timeUnavailable")}`}
                                  className="vif-tabular flex min-h-12 flex-col items-center justify-center rounded-md border border-line bg-surface-sunken text-sm text-ink-2 line-through decoration-1"
                                >
                                  <span>{time}</span>
                                  <span className="text-2xs no-underline">
                                    {t("booking.timeUnavailable")}
                                  </span>
                                </button>
                              );
                            }
                            const selected = selectedTime === time;
                            return (
                              <button
                                key={time}
                                type="button"
                                aria-pressed={selected}
                                onClick={() => {
                                  setSelectedTime(time);
                                  setStep(3);
                                }}
                                className={`vif-focus-ring vif-tabular flex min-h-12 items-center justify-center rounded-md border text-sm font-semibold ${
                                  selected
                                    ? "border-accent bg-accent text-accent-ink"
                                    : "border-line-strong bg-surface text-ink hover:bg-surface-raised"
                                }`}
                              >
                                {time}
                              </button>
                            );
                          })}
                        </fieldset>
                      )}

                      {availability.waitlistAvailable || availability.slots.length === 0 ? (
                        <div className="flex flex-col gap-2 border-t border-line pt-4">
                          <Button
                            type="button"
                            variant="secondary"
                            size="lg"
                            fullWidth
                            onClick={() => setWaitlistNotice(true)}
                          >
                            {t("booking.waitlistJoin")}
                          </Button>
                          {waitlistNotice ? (
                            <p className="rounded-md border border-amber bg-amber-soft px-3 py-2 text-sm text-ink">
                              {t("booking.waitlistNote")}
                            </p>
                          ) : null}
                        </div>
                      ) : null}
                    </>
                  ) : null}
                </Card>
              ) : null}

              {step === 3 ? (
                <Card padding="lg">
                  <form className="flex flex-col gap-5" onSubmit={submitReservation} noValidate>
                    <div className="flex items-center justify-between gap-3">
                      <h2 className="text-lg font-semibold text-ink">
                        {t("booking.detailsTitle")}
                      </h2>
                      <Button
                        type="button"
                        variant="ghost"
                        size="md"
                        leadingIcon={<ArrowLeft className="size-4" aria-hidden="true" />}
                        onClick={() => setStep(2)}
                      >
                        {t("booking.backButton")}
                      </Button>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <Input
                        label={t("booking.firstNameLabel")}
                        value={firstName}
                        onChange={(event) => setFirstName(event.target.value)}
                        error={errors.firstName}
                        autoComplete="given-name"
                        required
                        inputSize="lg"
                      />
                      <Input
                        label={t("booking.lastNameLabel")}
                        value={lastName}
                        onChange={(event) => setLastName(event.target.value)}
                        error={errors.lastName}
                        autoComplete="family-name"
                        required
                        inputSize="lg"
                      />
                      <Input
                        label={t("booking.phoneLabel")}
                        type="tel"
                        value={phone}
                        onChange={(event) => setPhone(event.target.value)}
                        error={errors.phone}
                        autoComplete="tel"
                        required
                        inputSize="lg"
                      />
                      <Input
                        label={t("booking.emailLabel")}
                        type="email"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        error={errors.email}
                        autoComplete="email"
                        required
                        inputSize="lg"
                      />
                    </div>

                    <Input
                      label={t("booking.notesLabel")}
                      value={notes}
                      onChange={(event) => setNotes(event.target.value)}
                      autoComplete="off"
                      inputSize="lg"
                    />

                    <div className="flex w-full flex-col gap-1.5">
                      <label
                        htmlFor="public-booking-allergen"
                        className="text-sm font-medium text-ink"
                      >
                        {t("booking.allergenLabel")}
                      </label>
                      <select
                        id="public-booking-allergen"
                        value={allergen}
                        onChange={(event) => setAllergen(event.target.value)}
                        className="vif-focus-ring min-h-11 w-full rounded-md border border-line bg-surface-sunken px-3 text-md text-ink"
                      >
                        <option value="">{t("booking.allergenNone")}</option>
                        {allergenKeys.map((key) => (
                          <option key={key} value={key}>
                            {t(key)}
                          </option>
                        ))}
                      </select>
                      <p className="text-xs text-ink-2" data-testid="booking-allergen-disclaimer">
                        {t("booking.allergenDisclaimer")}
                      </p>
                    </div>

                    <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-md border border-line bg-surface-sunken p-3 text-sm text-ink">
                      <input
                        type="checkbox"
                        checked={reminderConsent}
                        onChange={(event) => setReminderConsent(event.target.checked)}
                        className="mt-0.5 size-5 shrink-0 accent-[var(--accent)]"
                      />
                      <span>{t("booking.reminderConsentLabel")}</span>
                    </label>

                    <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-md border border-line bg-surface-sunken p-3 text-sm text-ink">
                      <input
                        type="checkbox"
                        checked={marketingConsent}
                        onChange={(event) => setMarketingConsent(event.target.checked)}
                        className="mt-0.5 size-5 shrink-0 accent-[var(--accent)]"
                      />
                      <span>{t("booking.marketingConsentLabel")}</span>
                    </label>

                    <p className="text-xs text-ink-2">
                      <Link
                        href={`/privacy?lang=${locale === "en-CA" ? "en" : "fr"}`}
                        className="font-medium text-accent underline underline-offset-4"
                        data-testid="booking-privacy-link"
                      >
                        {t("booking.privacyNoticeLink")}
                      </Link>
                    </p>

                    <section className="flex flex-col gap-2 rounded-lg border border-line bg-surface-sunken p-4">
                      <h3 className="text-sm font-semibold text-ink">{t("booking.policyTitle")}</h3>
                      <p className="text-sm text-ink-2">{t("booking.policyBody")}</p>
                      <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm text-ink">
                        <input
                          type="checkbox"
                          checked={policyAccepted}
                          onChange={(event) => setPolicyAccepted(event.target.checked)}
                          aria-invalid={Boolean(errors.policyAccepted)}
                          className="mt-0.5 size-5 shrink-0 accent-[var(--accent)]"
                        />
                        <span>{t("booking.policyAckLabel")}</span>
                      </label>
                      {errors.policyAccepted ? (
                        <p role="alert" className="text-sm font-medium text-red">
                          {errors.policyAccepted}
                        </p>
                      ) : null}
                    </section>

                    <input
                      type="text"
                      tabIndex={-1}
                      autoComplete="off"
                      aria-hidden="true"
                      value={website}
                      onChange={(event) => setWebsite(event.target.value)}
                      className="hidden"
                    />

                    <Button type="submit" size="xl" fullWidth loading={submitting}>
                      {t("booking.submitButton")}
                    </Button>
                  </form>
                </Card>
              ) : null}
            </div>
            {renderSummaryRail()}
          </div>
        )}
      </div>
    </main>
  );
}
