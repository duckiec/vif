"use client";

import { Badge, Button, IconButton } from "@vif/ui";
import { Ban, Check, ChevronDown, ChevronUp, Star, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import type { GuestDetail } from "@/features/guests/types";
import { useGuestLabels } from "./guest-card";

export interface GuestHudProps {
  guest: GuestDetail;
  timezone: string;
  expanded: boolean;
  onToggle: () => void;
  canEditNotes: boolean;
  canEditAllergiesVipMerge: boolean;
  canExportAnonymize: boolean;
  exportBusy: boolean;
  onEdit: () => void;
  onMerge: () => void;
  onExport: () => void;
}

export function GuestHud({
  guest,
  timezone,
  expanded,
  onToggle,
  canEditNotes,
  canEditAllergiesVipMerge,
  canExportAnonymize,
  exportBusy,
  onEdit,
  onMerge,
  onExport,
}: GuestHudProps) {
  const t = useTranslations("guests");
  const { allergenLabel, severityLabel, formatDate } = useGuestLabels();
  const readOnly = Boolean(guest.anonymized || guest.mergedIntoId);
  const firstAllergy = guest.allergies[0];

  return (
    <aside
      data-testid="guest-hud"
      data-expanded={expanded ? "true" : "false"}
      data-vip={guest.vip ? "true" : "false"}
      aria-label={t("hudLabel")}
      className="fixed inset-x-3 bottom-3 z-floating flex max-h-[min(70dvh,560px)] flex-col gap-3 overflow-y-auto rounded-xl border border-line bg-surface-raised p-3 shadow-3 sm:inset-x-auto sm:bottom-4 sm:right-4 sm:w-[380px]"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-2xs font-semibold uppercase tracking-wide text-ink-2">
            {t("hudTitle")}
          </p>
          <div className="mt-0.5 flex flex-wrap items-center gap-2">
            <p data-testid="guest-hud-name" className="truncate text-sm font-semibold text-ink">
              {guest.name}
            </p>
            {guest.vip ? (
              <span data-testid="guest-hud-vip">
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
        </div>
        <IconButton
          label={expanded ? t("hudCollapse") : t("hudExpand")}
          icon={expanded ? ChevronDown : ChevronUp}
          variant="ghost"
          size="md"
          onClick={onToggle}
          data-testid="guest-hud-toggle"
        />
      </div>

      {!expanded ? (
        <div className="flex flex-col gap-2">
          {firstAllergy ? (
            <span
              data-testid="guest-hud-allergy-summary"
              data-severity={firstAllergy.severity}
              className={`flex min-w-0 items-start gap-1.5 rounded-md border bg-amber-soft px-2.5 py-1.5 text-xs font-semibold text-amber ${
                firstAllergy.severity.trim().toLowerCase() === "severe"
                  ? "border-amber"
                  : "border-transparent"
              }`}
            >
              <TriangleAlert
                className="mt-0.5 size-icon-sm shrink-0"
                strokeWidth={2}
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1">
                {t("allergyLine", {
                  allergen: allergenLabel(firstAllergy.allergen),
                  severity: severityLabel(firstAllergy.severity),
                })}
                {guest.allergies.length > 1 ? ` (+${guest.allergies.length - 1})` : ""}
              </span>
            </span>
          ) : (
            <span className="flex items-center gap-1.5 rounded-md border border-line bg-surface-sunken px-2.5 py-1.5 text-xs text-ink-2">
              <Check
                className="size-icon-sm shrink-0 text-moss"
                strokeWidth={2}
                aria-hidden="true"
              />
              {t("allergiesEmpty")}
            </span>
          )}
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-ink-2">{t("allergiesLabel")}</p>
              <span className="vif-tabular text-2xs text-ink-2">
                {t("hudAllergyCount", { count: guest.allergies.length })}
              </span>
            </div>
            {guest.allergies.length > 0 ? (
              <ul data-testid="guest-hud-allergies" className="flex flex-col gap-1.5">
                {guest.allergies.map((allergy) => {
                  const isSevere = allergy.severity.trim().toLowerCase() === "severe";
                  return (
                    <li
                      key={allergy.id ?? `${allergy.allergen}-${allergy.severity}`}
                      data-testid={`guest-hud-allergy-${allergy.allergen}`}
                      data-severity={allergy.severity}
                      className={`flex items-start gap-2 rounded-md border bg-amber-soft px-2.5 py-1.5 text-xs font-semibold text-amber ${
                        isSevere ? "border-amber" : "border-transparent"
                      }`}
                    >
                      <TriangleAlert
                        className="mt-0.5 size-icon-sm shrink-0"
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">
                        {t("allergyLine", {
                          allergen: allergenLabel(allergy.allergen),
                          severity: severityLabel(allergy.severity),
                        })}
                        {allergy.notes?.trim() ? (
                          <span className="mt-0.5 block text-2xs font-normal">{allergy.notes}</span>
                        ) : null}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="flex items-center gap-1.5 rounded-md border border-line bg-surface-sunken px-2.5 py-1.5 text-xs text-ink-2">
                <Check
                  className="size-icon-sm shrink-0 text-moss"
                  strokeWidth={2}
                  aria-hidden="true"
                />
                {t("allergiesEmpty")}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <p className="text-xs font-semibold text-ink-2">{t("consentTitle")}</p>
            <ul data-testid="guest-hud-consent" className="flex flex-wrap gap-1.5">
              {(["email", "sms"] as const).map((channel) => {
                const allowed = guest.marketingEligibility[channel];
                return (
                  <li key={channel}>
                    <Badge
                      variant="status"
                      size="sm"
                      tone={allowed ? "moss" : "stone"}
                      icon={
                        allowed ? (
                          <Check className="size-icon-sm" strokeWidth={2} aria-hidden="true" />
                        ) : (
                          <Ban className="size-icon-sm" strokeWidth={2} aria-hidden="true" />
                        )
                      }
                    >
                      {channel === "email" ? t("consentEmail") : t("consentSms")}
                      {" · "}
                      {allowed ? t("consentMarketingAllowed") : t("consentMarketingBlocked")}
                    </Badge>
                  </li>
                );
              })}
            </ul>
          </div>

          {guest.deletionRequestedAt ? (
            <p
              role="status"
              className="flex items-start gap-2 rounded-md border border-amber bg-amber-soft px-2.5 py-1.5 text-xs text-ink"
            >
              <TriangleAlert
                className="mt-0.5 size-icon-sm shrink-0 text-amber"
                strokeWidth={2}
                aria-hidden="true"
              />
              <span>
                {t("deletionFlagged", {
                  date: formatDate(guest.deletionRequestedAt, timezone),
                })}
              </span>
            </p>
          ) : null}

          {readOnly ? (
            <p className="rounded-md border border-line bg-surface-sunken px-2.5 py-1.5 text-xs text-ink-2">
              {t("readOnlyAnonymized")}
            </p>
          ) : (
            <div className="flex flex-wrap gap-2 border-t border-line pt-3">
              {canEditNotes ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  onClick={onEdit}
                  data-testid="guest-hud-edit"
                >
                  {t("editAction")}
                </Button>
              ) : null}
              {canEditAllergiesVipMerge ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  onClick={onMerge}
                  data-testid="guest-hud-merge"
                >
                  {t("mergeAction")}
                </Button>
              ) : null}
              {canExportAnonymize ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  loading={exportBusy}
                  disabled={exportBusy}
                  onClick={onExport}
                  data-testid="guest-hud-export"
                >
                  {t("exportAction")}
                </Button>
              ) : null}
            </div>
          )}
        </>
      )}
    </aside>
  );
}
