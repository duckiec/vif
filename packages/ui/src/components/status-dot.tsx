import { cva, type VariantProps } from "class-variance-authority";
import type { ReactNode } from "react";
import { type Tone, toneDot, toneText } from "../tones.js";
import { cn } from "../utils.js";

const dotVariants = cva("inline-block shrink-0 rounded-full", {
  variants: {
    size: {
      sm: "size-1.5",
      md: "size-2",
      lg: "size-2.5",
    },
  },
  defaultVariants: {
    size: "md",
  },
});

export type StatusDotSize = NonNullable<VariantProps<typeof dotVariants>["size"]>;

export interface StatusDotProps {
  /** Visible or visually hidden state text. Never rely on color alone. */
  label: string;
  tone?: Tone;
  size?: StatusDotSize;
  /** 1.2 s opacity pulse for syncing; suppressed under reduced motion. */
  pulse?: boolean;
  showLabel?: boolean;
  icon?: ReactNode;
  className?: string;
  labelClassName?: string;
}

/**
 * Tone dot + text used by sync, table, and payment states (DESIGN.md 7.11).
 * The label stays in the accessibility tree even when visually hidden.
 */
export function StatusDot({
  label,
  tone = "stone",
  size = "md",
  pulse = false,
  showLabel = true,
  icon,
  className,
  labelClassName,
}: StatusDotProps) {
  return (
    <span
      className={cn("inline-flex items-center gap-1.5 text-xs font-medium text-ink-2", className)}
      role={pulse ? "status" : undefined}
    >
      {icon ? (
        <span className={cn("flex items-center", toneText[tone])} aria-hidden="true">
          {icon}
        </span>
      ) : (
        <span
          className={cn(dotVariants({ size }), toneDot[tone], pulse && "vif-sync-pulse")}
          aria-hidden="true"
        />
      )}
      <span className={cn(showLabel ? toneText[tone] : "sr-only", labelClassName)}>{label}</span>
    </span>
  );
}
