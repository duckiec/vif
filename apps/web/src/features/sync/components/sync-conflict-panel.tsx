"use client";

import { Button, EmptyState, IconButton, Input } from "@vif/ui";
import { Check, TriangleAlert, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useSync } from "@/features/sync/context";
import {
  conflictTitleKey,
  type SyncConflict,
  type SyncConflictResolution,
  summarizeConflictValue,
} from "@/features/sync/model";

function ConflictCard({
  conflict,
  canResolve,
  resolving,
  onResolve,
}: {
  conflict: SyncConflict;
  canResolve: boolean;
  resolving: boolean;
  onResolve: (resolution: SyncConflictResolution, note: string) => Promise<boolean>;
}) {
  const t = useTranslations("sync");
  const [note, setNote] = useState("");
  const [error, setError] = useState(false);
  const localLines = summarizeConflictValue(conflict.localValue);
  const remoteLines = summarizeConflictValue(conflict.remoteValue);

  const submit = async (resolution: SyncConflictResolution): Promise<void> => {
    setError(false);
    const ok = await onResolve(resolution, note);
    if (!ok) {
      setError(true);
    }
  };

  return (
    <article
      data-testid={`sync-conflict-${conflict.id}`}
      data-conflict-id={conflict.id}
      className="flex flex-col gap-3 rounded-lg border border-red bg-surface p-3"
    >
      <div className="flex items-start gap-2">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-red-soft text-red">
          <TriangleAlert className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-ink">{t(conflictTitleKey(conflict.entity))}</h3>
          {conflict.entityId ? (
            <p className="mt-0.5 text-xs text-ink-2">
              {t("conflictEntity", { entity: conflict.entityId })}
            </p>
          ) : null}
          {conflict.entity === "table_seat" ? (
            <p className="mt-1 text-xs text-ink-2">{t("conflictWinnerHint")}</p>
          ) : null}
        </div>
      </div>

      <dl className="grid grid-cols-1 gap-2 text-xs">
        <div>
          <dt className="font-medium text-ink-2">{t("conflictLocal")}</dt>
          <dd className="mt-1 rounded-md bg-surface-sunken p-2 font-mono text-2xs text-ink">
            {localLines.length > 0 ? (
              localLines.map((line) => (
                <span key={line} className="block break-words">
                  {line}
                </span>
              ))
            ) : (
              <span>{t("valueEmpty")}</span>
            )}
          </dd>
        </div>
        <div>
          <dt className="font-medium text-ink-2">{t("conflictRemote")}</dt>
          <dd className="mt-1 rounded-md bg-surface-sunken p-2 font-mono text-2xs text-ink">
            {remoteLines.length > 0 ? (
              remoteLines.map((line) => (
                <span key={line} className="block break-words">
                  {line}
                </span>
              ))
            ) : (
              <span>{t("valueEmpty")}</span>
            )}
          </dd>
        </div>
      </dl>

      {!canResolve ? (
        <p className="rounded-md border border-line bg-surface-sunken px-3 py-2 text-xs text-ink-2">
          {t("resolvePermission")}
        </p>
      ) : (
        <>
          <Input
            label={t("conflictNoteLabel")}
            placeholder={t("conflictNotePlaceholder")}
            value={note}
            inputSize="md"
            maxLength={280}
            onChange={(event) => setNote(event.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="primary"
              size="md"
              loading={resolving}
              data-testid="sync-resolve-keep_remote"
              data-conflict-id={conflict.id}
              onClick={() => {
                void submit("keep_remote");
              }}
            >
              {t("resolveKeepRemote")}
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="md"
              disabled={resolving}
              data-testid="sync-resolve-dismissed"
              data-conflict-id={conflict.id}
              onClick={() => {
                void submit("dismissed");
              }}
            >
              {t("resolveDismiss")}
            </Button>
          </div>
          {error ? (
            <p role="alert" className="text-xs font-medium text-red">
              {t("resolveError")}
            </p>
          ) : null}
        </>
      )}
    </article>
  );
}

export function SyncConflictPanel() {
  const t = useTranslations("sync");
  const sync = useSync();

  if (!sync.conflictPanelOpen) {
    return null;
  }

  return (
    <aside
      aria-label={t("conflictsTitle")}
      data-testid="sync-conflict-panel"
      className="fixed top-14 right-0 bottom-0 z-sheet flex w-full max-w-[380px] flex-col border-l border-line bg-surface-raised text-ink shadow-2 print:hidden"
    >
      <header className="flex min-h-14 shrink-0 items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-ink">{t("conflictsTitle")}</h2>
          <p className="text-xs text-ink-2">{t("conflictsSubtitle")}</p>
        </div>
        <IconButton
          icon={X}
          label={t("closeConflicts")}
          variant="ghost"
          size="md"
          onClick={sync.closeConflictPanel}
        />
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {sync.conflicts.length === 0 ? (
          <EmptyState
            icon={<Check className="size-icon-xl" strokeWidth={1.75} aria-hidden="true" />}
            tone="moss"
            title={t("conflictsEmptyTitle")}
            description={t("conflictsEmptyBody")}
          />
        ) : (
          <div className="flex flex-col gap-3">
            <p
              data-testid="sync-conflict-open-count"
              className="vif-tabular text-xs font-medium text-ink-2"
            >
              {t("conflictCount", { count: sync.conflicts.length })}
            </p>
            {sync.conflicts.map((conflict) => (
              <ConflictCard
                key={conflict.id}
                conflict={conflict}
                canResolve={sync.canResolve}
                resolving={sync.resolvingId === conflict.id}
                onResolve={(resolution, note) =>
                  sync.resolveConflict(conflict.id, resolution, note)
                }
              />
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
