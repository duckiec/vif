"use client";

import { Button, Popover, StatusDot } from "@vif/ui";
import { CloudOff, RefreshCw, TriangleAlert } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useSync } from "@/features/sync/context";
import { formatSyncTimestamp } from "@/features/sync/model";

const toneForState = {
  online: "moss",
  syncing: "amber",
  offline: "stone",
  conflict: "red",
} as const;

export function SyncPill() {
  const t = useTranslations("sync");
  const locale = useLocale();
  const sync = useSync();
  const state = sync.state;

  const stateLabel =
    state === "offline"
      ? t("offline")
      : state === "conflict"
        ? t("conflict")
        : state === "syncing"
          ? t("syncing")
          : t("online");

  const ariaLabel =
    state === "conflict" && sync.conflictCount > 0
      ? `${stateLabel}, ${t("conflictCount", { count: sync.conflictCount })}`
      : stateLabel;

  const dotColor =
    state === "offline"
      ? "bg-stone"
      : state === "conflict"
        ? "bg-red"
        : state === "syncing"
          ? "bg-amber"
          : "bg-moss";
  const textColor =
    state === "offline"
      ? "text-stone"
      : state === "conflict"
        ? "text-red"
        : state === "syncing"
          ? "text-amber"
          : "text-moss";

  const pill = (
    <button
      type="button"
      data-testid="sync-pill"
      data-sync-state={state}
      aria-label={ariaLabel}
      aria-expanded={state === "conflict" ? sync.conflictPanelOpen : undefined}
      onClick={
        state === "conflict"
          ? () => {
              sync.openConflictPanel();
            }
          : undefined
      }
      className="vif-focus-ring inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-full border border-transparent px-2 text-xs font-semibold transition-colors duration-[var(--motion-fast)] hover:border-line hover:bg-surface-sunken"
    >
      {state === "offline" ? (
        <CloudOff className="size-icon-md text-stone" strokeWidth={1.75} aria-hidden="true" />
      ) : state === "conflict" ? (
        <TriangleAlert className="size-icon-md text-red" strokeWidth={1.75} aria-hidden="true" />
      ) : (
        <span
          aria-hidden="true"
          className={[
            "size-2 shrink-0 rounded-full",
            dotColor,
            state === "syncing" ? "vif-sync-pulse" : "",
          ].join(" ")}
        />
      )}
      <span
        data-testid="sync-pill-label"
        className={[textColor, state === "online" ? "sr-only lg:not-sr-only" : "not-sr-only"].join(
          " ",
        )}
      >
        {stateLabel}
      </span>
      {state === "conflict" && sync.conflictCount > 0 ? (
        <span
          data-testid="sync-conflict-count"
          className="vif-tabular inline-flex min-w-5 items-center justify-center rounded-full bg-red-soft px-1.5 py-0.5 text-2xs font-semibold text-red"
        >
          {sync.conflictCount}
        </span>
      ) : null}
    </button>
  );

  if (state === "conflict") {
    return pill;
  }

  const lastSyncText = sync.lastSyncAt
    ? formatSyncTimestamp(sync.lastSyncAt, locale)
    : t("neverSynced");

  return (
    <Popover
      align="end"
      sideOffset={8}
      className="w-80 max-w-popover"
      title={t("detailsTitle")}
      trigger={pill}
    >
      <div data-testid="sync-popover" className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <StatusDot
            label={stateLabel}
            tone={toneForState[state]}
            pulse={state === "syncing"}
            icon={
              state === "offline" ? (
                <CloudOff className="size-icon-sm" strokeWidth={1.75} aria-hidden="true" />
              ) : undefined
            }
          />
          <span className="vif-tabular rounded-full bg-surface-sunken px-2.5 py-1 text-xs font-semibold text-ink-2">
            {sync.pendingCount > 0
              ? t("pendingCount", { count: sync.pendingCount })
              : t("noPending")}
          </span>
        </div>

        <dl className="grid grid-cols-1 gap-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <dt className="text-ink-2">{t("lastSync")}</dt>
            <dd data-testid="sync-last-time" className="vif-tabular font-medium text-ink">
              {lastSyncText}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-ink-2">{t("serverTimeLabel")}</dt>
            <dd className="vif-tabular font-medium text-ink">
              {sync.serverTime ? formatSyncTimestamp(sync.serverTime, locale) : t("neverSynced")}
            </dd>
          </div>
        </dl>

        <p className="rounded-md border border-line bg-surface-sunken px-3 py-2 text-xs text-ink-2">
          {t("authoritativeNote")}
        </p>
        {!sync.online ? (
          <p
            data-testid="sync-offline-block-note"
            className="rounded-md border border-stone bg-stone-soft px-3 py-2 text-xs text-ink"
          >
            {t("offlineBlockedNote")}
          </p>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            size="md"
            loading={sync.retrying}
            data-testid="sync-retry"
            leadingIcon={
              <RefreshCw className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
            }
            onClick={() => {
              void sync.retry();
            }}
          >
            {t("retry")}
          </Button>
          {sync.conflictCount > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="md"
              onClick={() => {
                sync.openConflictPanel();
              }}
            >
              {t("openConflicts", { count: sync.conflictCount })}
            </Button>
          ) : null}
        </div>
      </div>
    </Popover>
  );
}
