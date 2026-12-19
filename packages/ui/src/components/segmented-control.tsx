import * as RadioGroupPrimitive from "@radix-ui/react-radio-group";
import { cva, type VariantProps } from "class-variance-authority";
import type { ReactNode } from "react";
import { cn } from "../utils.js";

const trackVariants = cva("inline-grid w-full rounded-md bg-surface-sunken p-1", {
  variants: {
    size: {
      sm: "h-9",
      md: "h-10",
      lg: "h-11",
    },
  },
  defaultVariants: { size: "md" },
});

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
  size?: NonNullable<VariantProps<typeof trackVariants>["size"]>;
  fullWidth?: boolean;
  className?: string;
}

/**
 * Equal-width segmented control (DESIGN.md 7.8). Built on a radio group so
 * arrow keys, labels, and checked semantics come for free; the selected thumb
 * carries elevation, not just color.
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
        trackVariants({ size }),
        fullWidth ? "grid w-full" : "inline-grid w-auto",
        "gap-1",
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
            "vif-focus-ring flex h-full min-w-0 select-none items-center justify-center gap-1.5 rounded-sm px-2 text-sm font-medium",
            "text-ink-2 transition-[background-color,box-shadow,color] duration-[var(--motion-fast)]",
            "data-[state=checked]:bg-surface-raised data-[state=checked]:text-ink data-[state=checked]:shadow-1",
            "disabled:pointer-events-none disabled:opacity-40",
          )}
        >
          {option.icon ? (
            <span className="flex shrink-0 items-center" aria-hidden="true">
              {option.icon}
            </span>
          ) : null}
          <span className="truncate">{option.label}</span>
        </RadioGroupPrimitive.Item>
      ))}
    </RadioGroupPrimitive.Root>
  );
}
