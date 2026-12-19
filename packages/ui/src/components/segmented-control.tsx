import * as RadioGroupPrimitive from "@radix-ui/react-radio-group";
import type { ReactNode } from "react";
import { cn } from "../utils.js";

const segmentSize = {
  sm: "min-h-9",
  md: "min-h-11",
  lg: "min-h-11",
} as const;

export type SegmentedControlSize = keyof typeof segmentSize;

export interface SegmentedOption {
  value: string;
  label: ReactNode;
  icon?: ReactNode;
  disabled?: boolean;
}

export interface SegmentedControlProps {
  options: ReadonlyArray<SegmentedOption>;
  label: string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  size?: SegmentedControlSize;
  fullWidth?: boolean;
  className?: string;
}

/**
 * Equal-width segmented control (DESIGN.md 7.8). Built on a radio group so
 * arrow keys, labels, and checked semantics come for free; the selected thumb
 * carries elevation, not just color. Every segment keeps a 44 px target at the
 * default and large sizes; labels wrap rather than truncating.
 */
export function SegmentedControl({
  options,
  label,
  value,
  defaultValue,
  onValueChange,
  size = "md",
  fullWidth = true,
  className,
}: SegmentedControlProps) {
  return (
    <RadioGroupPrimitive.Root
      {...(value !== undefined ? { value } : {})}
      {...(defaultValue !== undefined ? { defaultValue } : {})}
      {...(onValueChange ? { onValueChange } : {})}
      aria-label={label}
      orientation="horizontal"
      className={cn(
        "inline-grid w-full gap-1 rounded-md bg-surface-sunken p-1",
        fullWidth ? "grid w-full" : "inline-grid w-auto",
        className,
      )}
      style={{ gridTemplateColumns: `repeat(${Math.max(options.length, 1)}, minmax(0, 1fr))` }}
    >
      {options.map((option) => (
        <RadioGroupPrimitive.Item
          key={option.value}
          value={option.value}
          disabled={option.disabled ?? false}
          className={cn(
            "vif-focus-ring flex min-w-0 select-none items-center justify-center gap-1.5 rounded-sm px-2 py-1.5 text-center text-sm leading-tight font-medium",
            "text-ink-2 transition-[background-color,box-shadow,color] duration-[var(--motion-fast)]",
            "data-[state=checked]:bg-surface-raised data-[state=checked]:text-ink data-[state=checked]:shadow-1",
            "disabled:pointer-events-none disabled:opacity-40",
            segmentSize[size],
          )}
        >
          {option.icon ? (
            <span className="flex shrink-0 items-center" aria-hidden="true">
              {option.icon}
            </span>
          ) : null}
          <span className="min-w-0">{option.label}</span>
        </RadioGroupPrimitive.Item>
      ))}
    </RadioGroupPrimitive.Root>
  );
}
