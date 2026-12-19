import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentPropsWithoutRef, ReactNode, Ref } from "react";
import { useId, useState } from "react";
import { cn } from "../utils.js";
import { FieldFrame, fieldDescribedBy } from "./field.js";

const textareaVariants = cva(
  [
    "w-full resize-y rounded-md border bg-surface-sunken px-3 py-2 text-base text-ink",
    "placeholder:text-ink-3 transition-colors duration-[var(--motion-fast)]",
    "vif-focus-ring disabled:cursor-not-allowed disabled:opacity-40 read-only:text-ink-2",
    "aria-[invalid=true]:border-red aria-[invalid=true]:focus-visible:shadow-[0_0_0_2px_var(--surface),0_0_0_4px_var(--red)]",
  ],
  {
    variants: {
      textareaSize: {
        sm: "min-h-20 text-sm",
        md: "min-h-28 text-base",
        lg: "min-h-36 text-base",
      },
      tone: {
        default: "border-line hover:border-line-strong",
        filled: "border-transparent hover:border-line",
      },
    },
    defaultVariants: {
      textareaSize: "md",
      tone: "default",
    },
  },
);

export type TextareaSize = NonNullable<VariantProps<typeof textareaVariants>["textareaSize"]>;

export interface TextareaProps
  extends Omit<ComponentPropsWithoutRef<"textarea">, "className">,
    Omit<VariantProps<typeof textareaVariants>, "textareaSize"> {
  label?: ReactNode;
  hint?: ReactNode;
  error?: string | undefined;
  counter?: ReactNode;
  /** When set with maxLength, renders a live `n / max` counter. */
  showCount?: boolean;
  textareaSize?: TextareaSize;
  containerClassName?: string;
  className?: string;
  ref?: Ref<HTMLTextAreaElement>;
}

/**
 * Multi-line field (DESIGN.md 7.3). The live counter is tabular and linked to
 * the field so screen readers announce the remaining budget.
 */
export function Textarea({
  id,
  label,
  hint,
  error,
  counter,
  showCount = false,
  textareaSize = "md",
  tone = "default",
  containerClassName,
  className,
  maxLength,
  value,
  defaultValue,
  onChange,
  disabled,
  readOnly,
  required,
  ref,
  ...props
}: TextareaProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const initialLength = typeof defaultValue === "string" ? defaultValue.length : 0;
  const [uncontrolledLength, setUncontrolledLength] = useState(initialLength);
  const countId = showCount && maxLength ? `${fieldId}-counter` : undefined;
  const describedBy =
    fieldDescribedBy(fieldId, {
      hint,
      error,
      counter: countId ? true : undefined,
    }) ?? undefined;
  const currentLength = typeof value === "string" ? value.length : uncontrolledLength;

  return (
    <FieldFrame
      id={fieldId}
      {...(label !== undefined ? { label } : {})}
      {...(hint !== undefined ? { hint } : {})}
      {...(error !== undefined ? { error } : {})}
      {...(counter !== undefined ? { counter } : {})}
      className={containerClassName}
    >
      <textarea
        ref={ref}
        id={fieldId}
        maxLength={maxLength}
        value={value}
        defaultValue={defaultValue}
        required={required}
        disabled={disabled}
        readOnly={readOnly}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        aria-required={required || undefined}
        className={cn(textareaVariants({ textareaSize, tone }), className)}
        onChange={(event) => {
          if (value === undefined) {
            setUncontrolledLength(event.target.value.length);
          }
          onChange?.(event);
        }}
        {...props}
      />
      {showCount && maxLength ? (
        <p id={countId} className="vif-tabular self-end text-xs text-ink-2" aria-live="polite">
          {currentLength} / {maxLength}
        </p>
      ) : null}
    </FieldFrame>
  );
}
