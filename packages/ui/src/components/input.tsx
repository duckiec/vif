import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentPropsWithoutRef, ReactNode, Ref } from "react";
import { useId } from "react";
import { cn } from "../utils.js";
import { FieldFrame, fieldDescribedBy } from "./field.js";

const inputVariants = cva(
  [
    "w-full rounded-md border bg-surface-sunken text-ink placeholder:text-ink-3",
    "transition-colors duration-[var(--motion-fast)] ease-[var(--ease-standard)]",
    "vif-focus-ring disabled:cursor-not-allowed disabled:opacity-40 read-only:text-ink-2",
    "aria-[invalid=true]:border-red aria-[invalid=true]:focus-visible:shadow-[0_0_0_2px_var(--surface),0_0_0_4px_var(--red)]",
  ],
  {
    variants: {
      inputSize: {
        sm: "h-control-sm px-2.5 text-sm",
        md: "h-control-web px-3 text-md",
        lg: "h-control-md px-3 text-md",
        xl: "h-control-lg px-4 text-md",
      },
      tone: {
        default: "border-line hover:border-line-strong",
        filled: "border-transparent bg-surface-sunken hover:border-line",
      },
      hasLeading: {
        true: "pl-10",
        false: "",
      },
      hasTrailing: {
        true: "pr-11",
        false: "",
      },
    },
    defaultVariants: {
      inputSize: "lg",
      tone: "default",
      hasLeading: false,
      hasTrailing: false,
    },
  },
);

export type InputSize = NonNullable<VariantProps<typeof inputVariants>["inputSize"]>;

export interface InputProps
  extends Omit<ComponentPropsWithoutRef<"input">, "size" | "className">,
    Omit<VariantProps<typeof inputVariants>, "hasLeading" | "hasTrailing"> {
  label?: ReactNode;
  hint?: ReactNode;
  error?: string | undefined;
  counter?: ReactNode;
  leadingIcon?: ReactNode;
  trailing?: ReactNode;
  inputSize?: InputSize;
  containerClassName?: string;
  className?: string;
  ref?: Ref<HTMLInputElement>;
}

/**
 * Text input with the shared field anatomy (DESIGN.md 7.3): visible label,
 * optional hint, error tied through aria-describedby, and a counter. Focus is
 * a 2 px accent ring; error is never communicated by color alone.
 */
export function Input({
  id,
  label,
  hint,
  error,
  counter,
  leadingIcon,
  trailing,
  inputSize = "lg",
  tone = "default",
  containerClassName,
  className,
  disabled,
  readOnly,
  required,
  ref,
  ...props
}: InputProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const describedBy = fieldDescribedBy(fieldId, { hint, error, counter });

  return (
    <FieldFrame
      id={fieldId}
      {...(label !== undefined ? { label } : {})}
      {...(hint !== undefined ? { hint } : {})}
      {...(error !== undefined ? { error } : {})}
      {...(counter !== undefined ? { counter } : {})}
      className={containerClassName}
    >
      <div className="relative">
        {leadingIcon ? (
          <span
            className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-ink-3"
            aria-hidden="true"
          >
            {leadingIcon}
          </span>
        ) : null}
        <input
          ref={ref}
          id={fieldId}
          required={required}
          disabled={disabled}
          readOnly={readOnly}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          aria-required={required || undefined}
          className={cn(
            inputVariants({
              inputSize,
              tone,
              hasLeading: Boolean(leadingIcon),
              hasTrailing: Boolean(trailing),
            }),
            className,
          )}
          {...props}
        />
        {trailing ? (
          <span className="absolute inset-y-0 right-1.5 flex items-center">{trailing}</span>
        ) : null}
      </div>
    </FieldFrame>
  );
}
