import * as ProgressPrimitive from "@radix-ui/react-progress";
import { cva, type VariantProps } from "class-variance-authority";
import type { ReactNode } from "react";
import { useId } from "react";
import { cn } from "../utils.js";

const progressTrackVariants = cva(
  "relative w-full overflow-hidden rounded-full bg-surface-sunken",
  {
    variants: {
      size: {
        sm: "h-1.5",
        md: "h-2",
        lg: "h-3",
      },
    },
    defaultVariants: { size: "md" },
  },
);

const progressTone = {
  accent: "bg-accent",
  moss: "bg-moss",
  amber: "bg-amber",
  red: "bg-red",
  stone: "bg-stone",
} as const;

export type ProgressTone = keyof typeof progressTone;

export interface ProgressProps {
  value?: number;
  max?: number;
  size?: NonNullable<VariantProps<typeof progressTrackVariants>["size"]>;
  tone?: ProgressTone;
  label?: ReactNode;
  showValue?: boolean;
  valueText?: string;
  indeterminate?: boolean;
  className?: string;
}

/**
 * Linear progress with an optional label and tabular value. Indeterminate
 * uses a transform-only shimmer and falls back to a static bar when reduced
 * motion is requested.
 */
export function Progress({
  value = 0,
  max = 100,
  size = "md",
  tone = "accent",
  label,
  showValue = false,
  valueText,
  indeterminate = false,
  className,
}: ProgressProps) {
  const labelId = useId();
  const clamped = Math.min(Math.max(value, 0), max);
  const percentage = max > 0 ? (clamped / max) * 100 : 0;

  return (
    <div className={cn("flex w-full flex-col gap-1.5", className)}>
      {label || showValue ? (
        <div className="flex items-baseline justify-between gap-3">
          {label ? (
            <span id={labelId} className="text-xs font-medium text-ink-2">
              {label}
            </span>
          ) : (
            <span />
          )}
          {showValue ? (
            <span className="vif-tabular text-xs font-medium text-ink-2">
              {Math.round(percentage)} %
            </span>
          ) : null}
        </div>
      ) : null}
      <ProgressPrimitive.Root
        value={indeterminate ? null : clamped}
        max={max}
        aria-labelledby={label ? labelId : undefined}
        aria-valuetext={
          valueText ?? (indeterminate ? "En cours" : `${Math.round(percentage)} pour cent`)
        }
        className={cn(progressTrackVariants({ size }))}
      >
        <ProgressPrimitive.Indicator
          className={cn(
            "h-full w-full rounded-full transition-transform duration-[var(--motion-base)] ease-[var(--ease-standard)]",
            progressTone[tone],
            indeterminate && "vif-progress-indeterminate",
          )}
          style={indeterminate ? undefined : { transform: `translateX(-${100 - percentage}%)` }}
        />
      </ProgressPrimitive.Root>
    </div>
  );
}
