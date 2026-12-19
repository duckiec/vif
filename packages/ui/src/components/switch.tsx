import * as SwitchPrimitive from "@radix-ui/react-switch";
import type { ReactNode, Ref } from "react";
import { useId } from "react";
import { cn, joinIds } from "../utils.js";

export interface SwitchProps {
  label?: ReactNode;
  description?: ReactNode;
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean;
  required?: boolean;
  name?: string;
  value?: string;
  id?: string;
  size?: "sm" | "md";
  labelPosition?: "left" | "right";
  className?: string;
  ref?: Ref<HTMLButtonElement>;
}

/**
 * 52×32 switch with a 28 px thumb (DESIGN.md 7.7). The thumb position carries
 * the state; the accent fill is a secondary cue.
 */
export function Switch({
  label,
  description,
  checked,
  defaultChecked,
  onCheckedChange,
  disabled = false,
  required = false,
  name,
  value,
  id,
  size = "md",
  labelPosition = "left",
  className,
  ref,
}: SwitchProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const descriptionId = description ? `${fieldId}-description` : undefined;
  const isMd = size === "md";

  const control = (
    <SwitchPrimitive.Root
      ref={ref}
      id={fieldId}
      checked={checked}
      defaultChecked={defaultChecked}
      onCheckedChange={onCheckedChange}
      disabled={disabled}
      required={required}
      name={name}
      value={value}
      aria-describedby={joinIds(descriptionId)}
      className={cn(
        "vif-focus-ring relative inline-flex shrink-0 cursor-pointer items-center rounded-full border border-transparent",
        "bg-line-strong transition-colors duration-[var(--motion-base)]",
        "data-[state=checked]:bg-accent",
        "disabled:cursor-not-allowed disabled:opacity-40",
        isMd ? "h-switch-h w-switch-w" : "h-7 w-11",
      )}
    >
      <SwitchPrimitive.Thumb
        className={cn(
          "pointer-events-none block rounded-full bg-surface-raised shadow-1 transition-transform duration-[var(--motion-base)]",
          "data-[state=unchecked]:translate-x-0.5",
          isMd
            ? "size-switch-thumb data-[state=checked]:translate-x-switch-travel"
            : "size-6 data-[state=checked]:translate-x-4",
        )}
      />
    </SwitchPrimitive.Root>
  );

  if (!label) {
    return <span className={className}>{control}</span>;
  }

  return (
    <div className={cn("flex min-h-11 items-center justify-between gap-4", className)}>
      {labelPosition === "left" ? (
        <label htmlFor={fieldId} className="min-w-0 flex-1 cursor-pointer">
          <span className="block text-sm font-medium text-ink">{label}</span>
          {description ? (
            <span id={descriptionId} className="mt-0.5 block text-xs font-normal text-ink-2">
              {description}
            </span>
          ) : null}
        </label>
      ) : null}
      {control}
      {labelPosition === "right" ? (
        <label htmlFor={fieldId} className="min-w-0 flex-1 cursor-pointer">
          <span className="block text-sm font-medium text-ink">{label}</span>
          {description ? (
            <span id={descriptionId} className="mt-0.5 block text-xs font-normal text-ink-2">
              {description}
            </span>
          ) : null}
        </label>
      ) : null}
    </div>
  );
}
