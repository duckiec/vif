import type { KdsAgingTone } from "@vif/domain/kds";
import { kdsTicketAge } from "@vif/domain/kds";
import { Button, cn } from "@vif/ui";
import { Check, Timer, TriangleAlert } from "lucide-react";
import {
  allergenLabelKey,
  courseLabelKey,
  severityLabelKey,
  stationLabelKey,
} from "../../features/kds/labels";
import type { KdsTicket } from "../../features/kds/types";
import { useKdsI18n } from "../../i18n/provider";

interface TicketCardProps {
  ticket: KdsTicket;
  nowMs: number;
  warningMinutes: number;
  criticalMinutes: number;
  onBump: (ticket: KdsTicket) => void;
}

const TICKET_BORDER: Record<KdsAgingTone, string> = {
  fresh: "border-pass-line",
  warning: "border-pass-warning",
  critical: "border-pass-critical",
};

const AGE_TEXT: Record<KdsAgingTone, string> = {
  fresh: "text-pass-ink-2",
  warning: "text-pass-warning",
  critical: "text-pass-critical",
};

export function TicketCard({
  ticket,
  nowMs,
  warningMinutes,
  criticalMinutes,
  onBump,
}: TicketCardProps) {
  const { t, locale } = useKdsI18n();
  const age = kdsTicketAge(ticket.firedAt, nowMs, { warningMinutes, criticalMinutes });
  const stationText = stationLabelKey(ticket.station)
    ? t(stationLabelKey(ticket.station) ?? "kds.stationLabel")
    : ticket.station;
  const courseText = courseLabelKey(ticket.course)
    ? t(courseLabelKey(ticket.course) ?? "kds.courseLabel")
    : ticket.course;
  const ageStatus = t(
    age.critical ? "kds.criticalLabel" : age.warning ? "kds.warningLabel" : "kds.freshLabel",
  );
  const allergenText = ticket.guestAllergens
    .map((entry) => {
      const key = allergenLabelKey(entry.allergen);
      const allergen = key ? t(key) : entry.allergen;
      return t("kds.allergenSeverity", {
        allergen,
        severity: t(severityLabelKey(entry.severity)),
      });
    })
    .join(", ");
  return (
    <article
      onClick={() => onBump(ticket)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onBump(ticket);
        }
      }}
      data-testid={`kds-ticket-${ticket.id}`}
      data-kds-ticket="true"
      data-tone={age.tone}
      data-station={ticket.station}
      data-course={ticket.course}
      data-table={ticket.tableLabel}
      aria-label={t("kds.ticketAria", {
        table: ticket.tableLabel,
        course: courseText,
        station: stationText,
        timer: age.elapsedLabel,
        status: ageStatus,
      })}
      className={cn(
        "kds-ticket-enter flex cursor-pointer flex-col rounded-lg border bg-surface p-4 text-ink transition-colors duration-[var(--motion-fast)] hover:bg-surface-raised",
        TICKET_BORDER[age.tone],
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-baseline gap-2">
          <span
            data-testid={`kds-ticket-table-${ticket.id}`}
            className="vif-tabular text-3xl leading-none font-semibold tracking-tight text-ink"
          >
            {ticket.tableLabel}
          </span>
          <span className="text-xs font-medium text-ink-2">
            {t("kds.covers", { count: ticket.covers })}
          </span>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-0.5">
          <div className="flex items-center gap-1.5">
            <Timer
              className={cn("size-icon-md", AGE_TEXT[age.tone])}
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span
              className={cn(
                "vif-tabular font-mono text-2xl leading-none font-semibold",
                AGE_TEXT[age.tone],
              )}
            >
              {age.elapsedLabel}
            </span>
          </div>
          <span
            className={cn("text-2xs font-semibold tracking-wide uppercase", AGE_TEXT[age.tone])}
          >
            {ageStatus}
          </span>
        </div>
      </div>

      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-ink-2">
        <span className="min-w-0 truncate font-medium text-ink-2">
          {ticket.guestName ?? ticket.serverName ?? ""}
        </span>
        <span className="font-semibold tracking-[0.04em] uppercase">
          {`${courseText} · ${stationText}`}
        </span>
      </div>

      <div className="mt-3 flex flex-1 flex-col gap-3 border-t border-line pt-3">
        {ticket.items.map((item) => {
          const itemName = locale === "en-CA" ? item.nameEn : item.nameFr;
          const modifierNames = item.modifiers
            .map((modifier) => (locale === "en-CA" ? modifier.nameEn : modifier.nameFr))
            .join(", ");
          return (
            <div key={item.id} className="min-w-0">
              <div className="flex items-start justify-between gap-3">
                <p
                  data-testid={`kds-item-name-${item.id}`}
                  className="min-w-0 text-xl leading-[1.25] font-medium text-ink"
                >
                  <span className="vif-tabular font-semibold">
                    {t("kds.qtyTimes", { qty: item.qty })}
                  </span>
                  {` ${itemName}`}
                </p>
                {item.seat !== null ? (
                  <span className="shrink-0 rounded-xs border border-line px-1.5 py-0.5 text-2xs font-medium text-ink-2">
                    {t("kds.seat", { seat: item.seat })}
                  </span>
                ) : null}
              </div>
              {modifierNames.length > 0 ? (
                <p className="mt-0.5 text-lg leading-snug text-ink-2">{modifierNames}</p>
              ) : null}
              {item.notes ? (
                <p className="mt-0.5 text-lg leading-snug text-pass-warning">
                  {t("kds.notes", { note: item.notes })}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>

      {ticket.guestAllergens.length > 0 ? (
        <div
          data-testid={`kds-allergen-banner-${ticket.id}`}
          className="mt-3 flex items-start gap-2 rounded-md bg-pass-allergen-bg px-3 py-2 text-pass-allergen-ink"
        >
          <TriangleAlert
            className="mt-0.5 size-icon-md shrink-0"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <p className="text-lg leading-snug font-semibold">
            {t("kds.allergenBanner", { allergens: allergenText })}
          </p>
        </div>
      ) : null}

      <Button
        type="button"
        variant="primary"
        size="xl"
        fullWidth
        aria-label={t("kds.bumpAria", {
          table: ticket.tableLabel,
          course: courseText,
          station: stationText,
        })}
        leadingIcon={<Check className="size-icon-lg" strokeWidth={1.75} aria-hidden="true" />}
        className="mt-3 bg-pass-bump text-pass-ink hover:bg-pass-bump active:bg-pass-bump"
        onClick={(event) => {
          event.stopPropagation();
          onBump(ticket);
        }}
      >
        {t("kds.bump")}
      </Button>
    </article>
  );
}
