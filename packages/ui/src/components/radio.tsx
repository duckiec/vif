import * as RadioGroupPrimitive from "@radix-ui/react-radio-group";
import type { ReactNode } from "react";
import { useId } from "react";
import { cn, joinIds } from "../utils.js";
import { FieldFrame, fieldDescribedBy } from "./field.js";

export interface RadioOption {
  value: string;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
}

export interface RadioProps {
  options: ReadonlyArray<RadioOption>;
  label?: ReactNode;
  hint?: ReactNode;
  error?: string | undefined;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  orientation?: "vertical" | "horizontal";
  disabled?: boolean;
  required?: boolean;
  name?: string;
  id?: string;
  size?: "md" | "lg";
  containerClassName?: string;
  className?: string;
}

/**
 * Mutually exclusive list for ≤ 5 options (DESIGN.md 7.7). Arrow keys move the
 * selection per the radio group pattern; each row keeps a 44 pt target.
 */
export function Radio({
  options,
  label,
  hint,
  error,
  value,
  defaultValue,
  onValueChange,
  orientation = "vertical",
  disabled = false,
  required = false,
  name,
  id,
  size = "md",
  containerClassName,
  className,
}: RadioProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const describedBy = fieldDescribedBy(fieldId, { hint, error });
  const dotSize = size === "lg" ? "size-6" : "size-5";

  return (
    <FieldFrame
      id={fieldId}
      {...(label !== undefined ? { label } : {})}
      {...(hint !== undefined ? { hint } : {})}
      {...(error !== undefined ? { error } : {})}
      className={containerClassName}
    >
      <RadioGroupPrimitive.Root
        id={fieldId}
        {...(value !== undefined ? { value } : {})}
        {...(defaultValue !== undefined ? { defaultValue } : {})}
        {...(onValueChange ? { onValueChange } : {})}
        orientation={orientation}
        disabled={disabled}
        required={required}
        name={name}
        aria-describedby={describedBy}
        aria-invalid={error ? true : undefined}
        className={cn(
          "flex gap-2",
          orientation === "vertical" ? "flex-col" : "flex-row flex-wrap gap-x-6",
          className,
        )}
      >
        {options.map((option) => {
          const optionId = `${fieldId}-${option.value}`;
          const descriptionId = option.description ? `${optionId}-description` : undefined;
          return (
            <div key={option.value} className="flex min-h-11 items-start gap-3">
              <RadioGroupPrimitive.Item
                id={optionId}
                value={option.value}
                disabled={option.disabled ?? disabled}
                aria-describedby={joinIds(descriptionId)}
                className={cn(
                  "mt-0.5 flex shrink-0 items-center justify-center rounded-full border bg-surface-sunken",
                  "vif-focus-ring transition-colors duration-[var(--motion-fast)]",
                  "data-[state=checked]:border-accent data-[state=unchecked]:border-line-strong data-[state=unchecked]:hover:border-ink-3",
                  "disabled:cursor-not-allowed disabled:opacity-40",
                  dotSize,
                )}
              >
                <RadioGroupPrimitive.Indicator className="flex items-center justify-center">
                  <span className="size-2.5 rounded-full bg-accent" aria-hidden="true" />
                </RadioGroupPrimitive.Indicator>
              </RadioGroupPrimitive.Item>
              <label htmlFor={optionId} className="min-h-11 cursor-pointer pt-0.5">
                <span className="block text-sm font-medium text-ink">{option.label}</span>
                {option.description ? (
                  <span id={descriptionId} className="mt-0.5 block text-xs font-normal text-ink-2">
                    {option.description}
                  </span>
                ) : null}
              </label>
            </div>
          );
        })}
      </RadioGroupPrimitive.Root>
    </FieldFrame>
  );
}
