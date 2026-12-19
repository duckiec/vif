import { ArrowDownRight, ArrowUpRight } from "lucide-react";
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
  sparkline?: ReadonlyArray<number>;
  sparklineLabel?: string;
  onClick?: () => void;
  className?: string;
}

function sparklinePoints(values: ReadonlyArray<number>, width = 96, height = 32): string {
  if (values.length === 0) {
    return "";
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  return values
    .map((value, index) => {
      const x = values.length === 1 ? width / 2 : (index / (values.length - 1)) * width;
      const y = height - ((value - min) / span) * (height - 4) - 2;
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(" ");
}

/**
 * KPI stat (DESIGN.md 7.14): label, tabular value, signed delta with icon,
 * unambiguous comparison, and an optional 32 px sparkline.
 */
export function Stat({
  label,
  value,
  delta,
  deltaLabel,
  deltaDirection,
  deltaTone,
  comparison,
  sparkline,
  sparklineLabel,
  onClick,
  className,
}: StatProps) {
  const direction =
    deltaDirection ??
    (delta === undefined ? "flat" : delta > 0 ? "up" : delta < 0 ? "down" : "flat");
  const tone = deltaTone ?? (direction === "up" ? "moss" : direction === "down" ? "red" : "stone");
  const DeltaIcon = direction === "down" ? ArrowDownRight : ArrowUpRight;
  const formattedDelta =
    deltaLabel ??
    (delta === undefined ? null : `${delta > 0 ? "+" : delta < 0 ? "−" : ""}${Math.abs(delta)} %`);
  const points = sparkline ? sparklinePoints(sparkline) : "";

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
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="vif-tabular text-2xl font-semibold text-ink">{value}</p>
          <p className="mt-0.5 text-xs font-normal text-ink-2">{comparison}</p>
        </div>
        {sparkline && sparkline.length > 1 ? (
          <svg
            width="96"
            height="32"
            viewBox="0 0 96 32"
            fill="none"
            className="shrink-0 text-accent"
            role="img"
            aria-label={sparklineLabel ?? `Tendance : ${label}`}
          >
            <polyline
              points={points}
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        ) : null}
      </div>
    </Card>
  );
}
