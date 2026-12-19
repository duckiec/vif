import * as SelectPrimitive from "@radix-ui/react-select";
import { cva, type VariantProps } from "class-variance-authority";
import { Check, ChevronDown } from "lucide-react";
import type { ReactNode, Ref } from "react";
import { useId } from "react";
import { cn } from "../utils.js";
import { FieldFrame, fieldDescribedBy } from "./field.js";

const selectTriggerVariants = cva(
  [
    "flex w-full items-center justify-between gap-2 rounded-md border bg-surface-sunken px-3 text-left text-ink",
    "vif-focus-ring transition-colors duration-[var(--motion-fast)] data-[placeholder]:text-ink-2",
    "disabled:cursor-not-allowed disabled:opacity-40",
    "aria-[invalid=true]:border-red aria-[invalid=true]:focus-visible:shadow-[0_0_0_2px_var(--surface),0_0_0_4px_var(--red)]",
  ],
  {
    variants: {
      selectSize: {
        sm: "h-control-sm text-sm",
        md: "h-control-web text-md",
        lg: "h-control-md text-md",
      },
      tone: {
        default: "border-line hover:border-line-strong",
        filled: "border-transparent hover:border-line",
      },
    },
    defaultVariants: {
      selectSize: "lg",
      tone: "default",
    },
  },
);

export type SelectSize = NonNullable<VariantProps<typeof selectTriggerVariants>["selectSize"]>;

export interface SelectOption {
  value: string;
  label: string;
  description?: string;
  icon?: ReactNode;
  disabled?: boolean;
  group?: string;
}

export interface SelectProps {
  options: ReadonlyArray<SelectOption>;
  label?: ReactNode;
  hint?: ReactNode;
  error?: string | undefined;
  placeholder?: string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  name?: string;
  required?: boolean;
  disabled?: boolean;
  selectSize?: SelectSize;
  tone?: "default" | "filled";
  id?: string;
  containerClassName?: string;
  labelClassName?: string;
  className?: string;
  ref?: Ref<HTMLButtonElement>;
}

/**
 * Select (DESIGN.md 7.5). Uses a Radix listbox on every surface, including
 * iPad, and keeps the trigger identical to Input. Keyboard, typeahead, and
 * focus return are provided by Radix.
 */
export function Select({
  options,
  label,
  hint,
  error,
  placeholder = "Choisir…",
  value,
  defaultValue,
  onValueChange,
  name,
  required,
  disabled,
  selectSize = "lg",
  tone = "default",
  id,
  containerClassName,
  labelClassName,
  className,
  ref,
}: SelectProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const describedBy = fieldDescribedBy(fieldId, { hint, error });

  const groups = new Map<string, SelectOption[]>();
  for (const option of options) {
    const key = option.group ?? "";
    const group = groups.get(key);
    if (group) {
      group.push(option);
    } else {
      groups.set(key, [option]);
    }
  }

  return (
    <FieldFrame
      id={fieldId}
      {...(label !== undefined ? { label } : {})}
      {...(labelClassName !== undefined ? { labelClassName } : {})}
      {...(hint !== undefined ? { hint } : {})}
      {...(error !== undefined ? { error } : {})}
      className={containerClassName}
    >
      <SelectPrimitive.Root
        {...(value !== undefined ? { value } : {})}
        {...(defaultValue !== undefined ? { defaultValue } : {})}
        {...(onValueChange ? { onValueChange } : {})}
        {...(name !== undefined ? { name } : {})}
        disabled={disabled}
        required={required}
      >
        <SelectPrimitive.Trigger
          ref={ref}
          id={fieldId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          aria-required={required || undefined}
          className={cn(selectTriggerVariants({ selectSize, tone }), className)}
        >
          <SelectPrimitive.Value placeholder={placeholder} />
          <SelectPrimitive.Icon asChild>
            <ChevronDown
              className="size-icon-lg shrink-0 text-ink-2"
              strokeWidth={1.5}
              aria-hidden
            />
          </SelectPrimitive.Icon>
        </SelectPrimitive.Trigger>
        <SelectPrimitive.Portal>
          <SelectPrimitive.Content
            position="popper"
            sideOffset={6}
            collisionPadding={8}
            className="vif-popover-content z-dropdown max-h-80 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-lg border border-line bg-surface-raised text-ink shadow-2"
          >
            <SelectPrimitive.ScrollUpButton className="flex h-6 items-center justify-center text-ink-2">
              <ChevronDown className="size-icon-md rotate-180" strokeWidth={1.75} aria-hidden />
            </SelectPrimitive.ScrollUpButton>
            <SelectPrimitive.Viewport className="p-2">
              {[...groups.entries()].map(([group, groupOptions]) => (
                <SelectPrimitive.Group key={group || "default"}>
                  {group ? (
                    <SelectPrimitive.Label className="px-2 py-1.5 text-2xs font-medium uppercase tracking-wide text-ink-2">
                      {group}
                    </SelectPrimitive.Label>
                  ) : null}
                  {groupOptions.map((option) => (
                    <SelectPrimitive.Item
                      key={option.value}
                      value={option.value}
                      disabled={option.disabled ?? false}
                      className={cn(
                        "relative flex h-10 cursor-default select-none items-center gap-2 rounded-sm px-2 pr-8 text-sm text-ink outline-none",
                        "data-[highlighted]:bg-surface-sunken data-[disabled]:pointer-events-none data-[disabled]:opacity-40",
                      )}
                    >
                      {option.icon ? (
                        <span className="flex shrink-0 items-center text-ink-2" aria-hidden="true">
                          {option.icon}
                        </span>
                      ) : null}
                      <div className="min-w-0 flex-1">
                        <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
                        {option.description ? (
                          <p className="truncate text-xs font-normal text-ink-2">
                            {option.description}
                          </p>
                        ) : null}
                      </div>
                      <SelectPrimitive.ItemIndicator className="absolute right-2 flex items-center">
                        <Check className="size-icon-md text-accent" strokeWidth={2} aria-hidden />
                      </SelectPrimitive.ItemIndicator>
                    </SelectPrimitive.Item>
                  ))}
                </SelectPrimitive.Group>
              ))}
            </SelectPrimitive.Viewport>
            <SelectPrimitive.ScrollDownButton className="flex h-6 items-center justify-center text-ink-2">
              <ChevronDown className="size-icon-md" strokeWidth={1.75} aria-hidden />
            </SelectPrimitive.ScrollDownButton>
          </SelectPrimitive.Content>
        </SelectPrimitive.Portal>
      </SelectPrimitive.Root>
    </FieldFrame>
  );
}
