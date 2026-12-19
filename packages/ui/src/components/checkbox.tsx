import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import { Check, CircleAlert, Minus } from "lucide-react";
import type { ReactNode, Ref } from "react";
import { useId } from "react";
import { cn, joinIds } from "../utils.js";

export interface CheckboxProps {
  label: ReactNode;
  description?: ReactNode;
  error?: string | undefined;
  checked?: boolean | "indeterminate";
  defaultChecked?: boolean | "indeterminate";
  onCheckedChange?: (checked: boolean | "indeterminate") => void;
  disabled?: boolean;
  required?: boolean;
  name?: string;
  value?: string;
  id?: string;
  size?: "md" | "lg";
  className?: string;
  ref?: Ref<HTMLButtonElement>;
}

/**
 * Checkbox with a 44 pt hit area (DESIGN.md 7.7). The checked state uses a
 * check glyph, not color alone; indeterminate uses a minus.
 */
export function Checkbox({
  label,
  description,
  error,
  checked,
  defaultChecked,
  onCheckedChange,
  disabled = false,
  required = false,
  name,
  value,
  id,
  size = "md",
  className,
  ref,
}: CheckboxProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const descriptionId = description ? `${fieldId}-description` : undefined;
  const errorId = error ? `${fieldId}-error` : undefined;
  const describedBy = joinIds(descriptionId, errorId);
  const boxSize =
    size === "lg" ? "size-6 rounded-[var(--radius-xs)]" : "size-5 rounded-[var(--radius-xs)]";

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex min-h-11 items-start gap-3">
        <CheckboxPrimitive.Root
          ref={ref}
          id={fieldId}
          checked={checked}
          defaultChecked={defaultChecked}
          onCheckedChange={onCheckedChange}
          disabled={disabled}
          required={required}
          name={name}
          value={value}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            "mt-0.5 flex shrink-0 items-center justify-center border bg-surface-sunken text-accent-ink",
            "vif-focus-ring transition-colors duration-[var(--motion-fast)]",
            "data-[state=checked]:border-accent data-[state=checked]:bg-accent",
            "data-[state=indeterminate]:border-accent data-[state=indeterminate]:bg-accent",
            "data-[state=unchecked]:border-line-strong data-[state=unchecked]:hover:border-ink-3",
            "disabled:cursor-not-allowed disabled:opacity-40",
            error && "border-red",
            boxSize,
          )}
        >
          <CheckboxPrimitive.Indicator className="flex items-center justify-center">
            {checked === "indeterminate" ? (
              <Minus className="size-icon-md" strokeWidth={2.5} aria-hidden="true" />
            ) : (
              <Check className="size-icon-md" strokeWidth={2.5} aria-hidden="true" />
            )}
          </CheckboxPrimitive.Indicator>
        </CheckboxPrimitive.Root>
        <label htmlFor={fieldId} className="min-h-11 cursor-pointer pt-0.5">
          <span className="block text-sm font-medium text-ink">{label}</span>
          {description ? (
            <span id={descriptionId} className="mt-0.5 block text-xs font-normal text-ink-2">
              {description}
            </span>
          ) : null}
        </label>
      </div>
      {error ? (
        <p id={errorId} role="alert" className="flex items-start gap-1.5 pl-8 text-sm text-red">
          <CircleAlert
            className="mt-0.5 size-icon-sm shrink-0"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}
