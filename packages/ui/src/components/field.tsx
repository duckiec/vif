import { CircleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { cn, joinIds } from "../utils.js";

export interface FieldFrameProps {
  id: string;
  label?: ReactNode;
  hint?: ReactNode;
  error?: string | undefined;
  counter?: ReactNode;
  children: ReactNode;
  className?: string | undefined;
  labelClassName?: string | undefined;
}

/**
 * Shared field anatomy from DESIGN.md 7.3: label · hint · control · error ·
 * counter. Keeps label and error wiring consistent across form controls.
 */
export function FieldFrame({
  id,
  label,
  hint,
  error,
  counter,
  children,
  className,
  labelClassName,
}: FieldFrameProps) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const counterId = counter ? `${id}-counter` : undefined;

  return (
    <div data-slot="field" className={cn("flex w-full flex-col gap-1.5", className)}>
      {label ? (
        <label htmlFor={id} className={cn("text-sm font-medium text-ink", labelClassName)}>
          {label}
        </label>
      ) : null}
      {hint ? (
        <p id={hintId} className="text-sm text-ink-2">
          {hint}
        </p>
      ) : null}
      {children}
      {error ? (
        <p
          id={errorId}
          role="alert"
          className="flex items-start gap-1.5 text-sm font-medium text-red"
        >
          <CircleAlert
            className="mt-0.5 size-icon-sm shrink-0"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span>{error}</span>
        </p>
      ) : null}
      {counter ? (
        <p id={counterId} className="vif-tabular self-end text-xs text-ink-2">
          {counter}
        </p>
      ) : null}
    </div>
  );
}

export function fieldDescribedBy(
  id: string,
  parts: { hint?: ReactNode; error?: string | undefined; counter?: ReactNode },
): string | undefined {
  return joinIds(
    parts.hint ? `${id}-hint` : undefined,
    parts.error ? `${id}-error` : undefined,
    parts.counter ? `${id}-counter` : undefined,
  );
}
