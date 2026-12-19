import type { ReactNode } from "react";
import { type Tone, toneSoftBg, toneText } from "../tones.js";
import { cn } from "../utils.js";

export interface EmptyStateProps {
  icon: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  primaryAction?: ReactNode;
  secondaryAction?: ReactNode;
  tone?: Tone;
  compact?: boolean;
  className?: string;
}

/**
 * Empty state (DESIGN.md 7.26): 64 px tonal circle, 28 px Lucide icon, title,
 * two-line body, one primary and one optional secondary action.
 */
export function EmptyState({
  icon,
  title,
  description,
  primaryAction,
  secondaryAction,
  tone = "stone",
  compact = false,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center",
        compact ? "gap-3 px-4 py-8" : "gap-4 px-6 py-12",
        className,
      )}
    >
      <div
        className={cn(
          "flex shrink-0 items-center justify-center rounded-full",
          compact ? "size-12" : "size-16",
          toneSoftBg[tone],
          toneText[tone],
        )}
        aria-hidden="true"
      >
        <span className={compact ? "flex [&>svg]:size-icon-xl" : "flex [&>svg]:size-icon-2xl"}>
          {icon}
        </span>
      </div>
      <div className="max-w-md">
        <h2 className="text-lg font-semibold text-ink">{title}</h2>
        {description ? (
          <p className="mt-1 line-clamp-2 text-base font-normal text-ink-2">{description}</p>
        ) : null}
      </div>
      {primaryAction || secondaryAction ? (
        <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
          {primaryAction}
          {secondaryAction}
        </div>
      ) : null}
    </div>
  );
}
