"use client";

import { Button, StatusDot } from "@vif/ui";
import { RefreshCw } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  channelLabelKey,
  channelStatusKey,
  channelTone,
  localizedActiveIngredientName,
  localizedItemName,
  reasonLabelKey,
} from "@/features/board86/model";
import type { Board86ActiveEntry } from "@/features/board86/types";

export interface PropagationPanelProps {
  entries: ReadonlyArray<Board86ActiveEntry>;
  retryingBatchId: string | null;
  canRetryEntry: (entry: Board86ActiveEntry) => boolean;
  onRetry: (entry: Board86ActiveEntry) => void;
}

function formatClock(locale: string, value: string): string {
  try {
    return new Intl.DateTimeFormat(locale, {
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(value));
  } catch {
    return "";
  }
}

export function PropagationPanel({
  entries,
  retryingBatchId,
  canRetryEntry,
  onRetry,
}: PropagationPanelProps) {
  const t = useTranslations("board");
  const locale = useLocale();

  return (
    <section
      data-testid="board-active-panel"
      aria-label={t("activeAria")}
      className="rounded-xl border border-line bg-surface p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <h2 className="text-base font-semibold text-ink">{t("activeTitle")}</h2>
          <span className="vif-tabular text-xs font-medium text-ink-2">
            {t("activeCount", { count: entries.length })}
          </span>
        </div>
        <p className="text-xs font-medium text-ink-2">{t("propagationTitle")}</p>
      </div>

      {entries.length === 0 ? (
        <p className="mt-3 text-sm text-ink-2">{t("activeEmpty")}</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-3">
          {entries.map((entry) => {
            const firstItem = entry.items[0];
            const itemName = firstItem ? localizedItemName(firstItem, locale) : entry.batchId;
            const title =
              entry.scope === "ingredient"
                ? t("ingredientPrefix", {
                    name: localizedActiveIngredientName(entry, locale),
                  })
                : itemName;
            const actorLabel = entry.actor?.name || t("unknownActor");
            const hasFailed = entry.channels.some((channel) => channel.status === "failed");
            const retrying = retryingBatchId === entry.batchId;
            return (
              <li
                key={entry.batchId}
                data-testid={`board-propagation-${entry.batchId}`}
                className="flex flex-col gap-3 rounded-lg border border-line bg-surface-sunken p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink">{title}</p>
                    <p className="mt-0.5 text-xs text-ink-2">
                      {t(reasonLabelKey(entry.reason))}
                      {entry.note ? ` · ${entry.note}` : ""}
                    </p>
                    <p className="mt-0.5 text-xs text-ink-2">
                      {t("actorAt", {
                        actor: actorLabel,
                        time: formatClock(locale, entry.startedAt),
                      })}
                    </p>
                  </div>
                  {entry.scope === "ingredient" ? (
                    <span className="shrink-0 text-xs font-medium text-ink-2">
                      {t("itemCount", { count: entry.menuItemIds.length })}
                    </span>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {entry.channels.map((channel) => {
                    const label = t(channelLabelKey(channel.channel));
                    const statusLabel = t(channelStatusKey(channel.status));
                    return (
                      <span
                        key={channel.channel}
                        data-testid={`board-channel-${channel.channel}`}
                        data-status={channel.status}
                        className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-xs"
                      >
                        <StatusDot
                          label={t("channelAria", { channel: label, status: statusLabel })}
                          tone={channelTone(channel.status)}
                          showLabel={false}
                          pulse={channel.status === "pending"}
                        />
                        <span className="font-medium text-ink">{label}</span>
                        <span className="text-ink-2">{statusLabel}</span>
                      </span>
                    );
                  })}
                </div>

                {entry.channels.some(
                  (channel) => channel.channel === "pos" && channel.status === "failed",
                ) ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-medium text-red">{t("posFailedHint")}</p>
                    {canRetryEntry(entry) ? (
                      <Button
                        type="button"
                        variant="secondary"
                        size="md"
                        loading={retrying}
                        leadingIcon={
                          <RefreshCw
                            className="size-icon-md"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        }
                        aria-label={t("retryAria")}
                        data-testid={`board-retry-${entry.batchId}`}
                        onClick={() => onRetry(entry)}
                      >
                        {t("retry")}
                      </Button>
                    ) : null}
                  </div>
                ) : null}

                {hasFailed &&
                entry.channels.some(
                  (channel) => channel.status === "failed" && channel.channel !== "pos",
                ) ? (
                  <p className="text-xs font-medium text-red">{t("posFailedHint")}</p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
