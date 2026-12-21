"use client";

import { Avatar, Badge, Button, IconButton } from "@vif/ui";
import { Mail, Pencil, Phone, Star, TriangleAlert } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import type { GuestAllergy } from "@/features/guests/types";

export interface GuestCardData {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  locale: string;
  vip: boolean;
  visits: number;
  lastVisitAt?: string | null;
  notes: string | null;
  tags: ReadonlyArray<string>;
  allergies: ReadonlyArray<GuestAllergy>;
  anonymized?: boolean;
  deletionRequestedAt?: string | null;
}

export interface GuestCardProps {
  guest: GuestCardData;
  timezone: string;
  onEdit?: () => void;
  canEdit?: boolean;
}

const allergenKeys: Record<string, string> = {
  peanut: "allergenPeanut",
  peanuts: "allergenPeanut",
  tree_nuts: "allergenTreeNuts",
  treenuts: "allergenTreeNuts",
  milk: "allergenMilk",
  dairy: "allergenMilk",
  eggs: "allergenEggs",
  egg: "allergenEggs",
  fish: "allergenFish",
  crustaceans: "allergenCrustaceans",
  shellfish: "allergenCrustaceans",
  molluscs: "allergenMolluscs",
  mollusks: "allergenMolluscs",
  soy: "allergenSoy",
  wheat: "allergenWheat",
  gluten: "allergenWheat",
  sesame: "allergenSesame",
  mustard: "allergenMustard",
  sulphites: "allergenSulphites",
  sulfites: "allergenSulphites",
  celery: "allergenCelery",
  lupin: "allergenLupin",
};

const severityKeys: Record<string, string> = {
  mild: "severityMild",
  moderate: "severityModerate",
  severe: "severitySevere",
};

export function useGuestLabels() {
  const t = useTranslations("guests");
  const locale = useLocale();
  const allergenLabel = (allergen: string): string => {
    const key = allergenKeys[allergen.trim().toLowerCase()];
    return key ? t(key) : allergen;
  };
  const severityLabel = (severity: string): string => {
    const key = severityKeys[severity.trim().toLowerCase()] ?? "severityModerate";
    return t(key);
  };
  const formatDate = (iso: string | null | undefined, timezone: string): string => {
    if (!iso) {
      return "";
    }
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) {
      return "";
    }
    return new Intl.DateTimeFormat(locale, {
      timeZone: timezone,
      year: "numeric",
      month: "short",
      day: "numeric",
    }).format(date);
  };
  const formatDateTime = (iso: string | null | undefined, timezone: string): string => {
    if (!iso) {
      return "";
    }
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) {
      return "";
    }
    return new Intl.DateTimeFormat(locale, {
      timeZone: timezone,
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(date);
  };
  const formatMoney = (cents: number): string =>
    new Intl.NumberFormat(locale, {
      style: "currency",
      currency: "CAD",
      minimumFractionDigits: 2,
    }).format(cents / 100);
  const localeLabel = (value: string): string =>
    value === "en-CA" ? t("localeEn") : t("localeFr");
  return {
    t,
    locale,
    allergenLabel,
    severityLabel,
    formatDate,
    formatDateTime,
    formatMoney,
    localeLabel,
  };
}

export function GuestCard({ guest, timezone, onEdit, canEdit = false }: GuestCardProps) {
  const { t, formatDate } = useGuestLabels();
  const [expanded, setExpanded] = useState(false);
  const severeAllergy = guest.allergies.some(
    (entry) => entry.severity.trim().toLowerCase() === "severe",
  );
  const notes = guest.notes?.trim() ?? "";
  const longNotes = notes.length > 110 || notes.includes("\n");

  return (
    <section
      data-testid="guest-card"
      data-vip={guest.vip ? "true" : "false"}
      aria-label={guest.name}
      className="flex flex-col gap-4"
    >
      <div className="flex items-start gap-3">
        <Avatar name={guest.name} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 data-testid="guest-card-name" className="text-lg font-semibold text-ink">
              {guest.name}
            </h2>
            {guest.vip ? (
              <span data-testid="guest-vip-badge">
                <Badge
                  variant="tag"
                  size="sm"
                  icon={
                    <Star
                      className="size-icon-sm fill-current"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  }
                >
                  {t("vipLabel")}
                </Badge>
              </span>
            ) : null}
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-2">
            <span className="vif-tabular">{t("visitsCount", { count: guest.visits })}</span>
            <span className="vif-tabular">
              {t("lastVisitLabel")} :{" "}
              {guest.lastVisitAt ? formatDate(guest.lastVisitAt, timezone) : t("neverVisited")}
            </span>
          </p>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-2">
            {guest.phone ? (
              <span className="inline-flex items-center gap-1.5">
                <Phone className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span className="vif-tabular">{guest.phone}</span>
              </span>
            ) : null}
            {guest.email ? (
              <span className="inline-flex items-center gap-1.5 break-all">
                <Mail className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                {guest.email}
              </span>
            ) : null}
          </div>
        </div>
        {onEdit && canEdit && !guest.anonymized ? (
          <IconButton
            label={t("editAria")}
            icon={Pencil}
            variant="ghost"
            size="md"
            data-testid="guest-card-edit"
            onClick={onEdit}
          />
        ) : null}
      </div>

      {guest.allergies.length > 0 ? (
        <ul
          data-testid="guest-allergies"
          data-severe={severeAllergy ? "true" : "false"}
          className="flex flex-col gap-2"
          aria-label={t("allergiesLabel")}
        >
          {guest.allergies.map((allergy, index) => {
            const isSevere = allergy.severity.trim().toLowerCase() === "severe";
            return (
              <li
                key={allergy.id ?? `${allergy.allergen}-${index}`}
                data-testid={`guest-allergy-${allergy.allergen}`}
                data-severity={allergy.severity}
                className={`flex items-start gap-2 rounded-md border bg-amber-soft px-3 py-2 text-amber ${
                  isSevere ? "border-amber" : "border-transparent"
                }`}
              >
                <TriangleAlert
                  className="mt-0.5 size-icon-sm shrink-0"
                  strokeWidth={2}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 text-sm font-semibold">
                  <GuestAllergyText allergy={allergy} />
                  {allergy.notes?.trim() ? (
                    <span className="mt-0.5 block text-xs font-normal">{allergy.notes}</span>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}

      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-2">
          {t("notesLabel")}
        </p>
        {notes ? (
          <>
            <p
              data-testid="guest-card-notes"
              className={`mt-1 whitespace-pre-line text-sm text-ink ${
                !expanded ? "line-clamp-2" : ""
              }`}
            >
              {notes}
            </p>
            {longNotes ? (
              <Button
                type="button"
                variant="link"
                size="sm"
                className="mt-1"
                onClick={() => setExpanded((value) => !value)}
              >
                {expanded ? t("viewSeeLess") : t("viewSeeAll")}
              </Button>
            ) : null}
          </>
        ) : (
          <p className="mt-1 text-sm text-ink-2">{t("notesEmpty")}</p>
        )}
      </div>

      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-2">{t("tagsLabel")}</p>
        {guest.tags.length > 0 ? (
          <ul className="mt-1.5 flex flex-wrap gap-1.5" aria-label={t("tagsLabel")}>
            {guest.tags.map((tag) => (
              <li key={tag}>
                <Badge variant="tag" size="sm">
                  {tag}
                </Badge>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-ink-2">{t("tagsEmpty")}</p>
        )}
      </div>
    </section>
  );
}

function GuestAllergyText({ allergy }: { allergy: GuestAllergy }) {
  const { t, allergenLabel, severityLabel } = useGuestLabels();
  return (
    <>
      {t("allergyLine", {
        allergen: allergenLabel(allergy.allergen),
        severity: severityLabel(allergy.severity),
      })}
    </>
  );
}
