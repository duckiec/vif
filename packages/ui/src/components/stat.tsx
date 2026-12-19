import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../utils.js";
import { Card } from "./card.js";

export interface StatProps {
  label: string;
  value: ReactNode;
  /** Signed percentage. Positive renders an up arrow, negative a down arrow. */
  delta?: number;
  deltaLabel?: string;
  /** Direction override for metrics where lower is better. */
  deltaDirection?: "up" | "down" | "flat";
  /** Explicit tone override; defaults to moss for up, red for down. */
  deltaTone?: "moss" | "red" | "stone";
  comparison: string;
  onClick?: () => void;
  className?: string;
}

/**
 * KPI stat (DESIGN.md 7.14): label, tabular value, signed delta with icon,
 * unambiguous comparison, and drill-down when clickable. No decorative trend
 * line lives here: real trends belong to the chart primitives with axes,
 * labels, and a table view, never ornament standing in for data.
 */
export function Stat({
  label,
  value,
  delta,
  deltaLabel,
  deltaDirection,
  deltaTone,
  comparison,
  onClick,
  className,
}: StatProps) {
  const direction =
    deltaDirection ??
    (delta === undefined ? "flat" : delta > 0 ? "up" : delta < 0 ? "down" : "flat");
  const tone = deltaTone ?? (direction === "up" ? "moss" : direction === "down" ? "red" : "stone");
  const DeltaIcon =
    direction === "down" ? ArrowDownRight : direction === "up" ? ArrowUpRight : Minus;
  const formattedDelta =
    deltaLabel ??
    (delta === undefined ? null : `${delta > 0 ? "+" : delta < 0 ? "−" : ""}${Math.abs(delta)} %`);

  return (
    <Card
      padding="md"
      interactive={Boolean(onClick)}
      {...(onClick ? { onClick } : {})}
      className={cn("flex min-h-32 flex-col justify-between gap-3", className)}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-medium text-ink-2">{label}</p>
        {formattedDelta ? (
          <span
            className={cn(
              "vif-tabular inline-flex items-center gap-0.5 text-xs font-medium",
              tone === "moss" && "text-moss",
              tone === "red" && "text-red",
              tone === "stone" && "text-ink-2",
            )}
          >
            <DeltaIcon className="size-icon-sm" strokeWidth={1.75} aria-hidden="true" />
            {formattedDelta}
          </span>
        ) : null}
      </div>
      <div className="min-w-0">
        <p className="vif-tabular text-2xl font-semibold text-ink">{value}</p>
        <p className="mt-0.5 text-xs font-normal text-ink-2">{comparison}</p>
      </div>
    </Card>
  );
}
