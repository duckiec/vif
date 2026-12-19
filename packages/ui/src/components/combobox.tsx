import * as PopoverPrimitive from "@radix-ui/react-popover";
import { cva, type VariantProps } from "class-variance-authority";
import { Check, ChevronDown, LoaderCircle, Search } from "lucide-react";
import type { KeyboardEvent, ReactNode, Ref } from "react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { defaultLabels } from "../defaults.js";
import { cn } from "../utils.js";
import { FieldFrame, fieldDescribedBy } from "./field.js";

const comboboxVariants = cva(
  [
    "w-full rounded-md border bg-surface-sunken pl-10 pr-10 text-ink placeholder:text-ink-3",
    "vif-focus-ring transition-colors duration-[var(--motion-fast)] disabled:cursor-not-allowed disabled:opacity-40",
    "aria-[invalid=true]:border-red",
  ],
  {
    variants: {
      comboboxSize: {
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
      comboboxSize: "lg",
      tone: "default",
    },
  },
);

export type ComboboxSize = NonNullable<VariantProps<typeof comboboxVariants>["comboboxSize"]>;

export interface ComboboxOption {
  value: string;
  label: string;
  description?: string;
  icon?: ReactNode;
  disabled?: boolean;
  group?: string;
}

export interface ComboboxProps {
  options: ReadonlyArray<ComboboxOption>;
  label?: ReactNode;
  hint?: ReactNode;
  error?: string | undefined;
  placeholder?: string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /** Fires after each keystroke; use with filterLocally={false} for async search. */
  onSearchChange?: (query: string) => void;
  /** Filter against `options` locally. Disable when the server filters. */
  filterLocally?: boolean;
  loading?: boolean;
  disabled?: boolean;
  required?: boolean;
  name?: string;
  emptyMessage?: string;
  noResultsMessage?: string;
  comboboxSize?: ComboboxSize;
  tone?: "default" | "filled";
  id?: string;
  containerClassName?: string;
  className?: string;
  ref?: Ref<HTMLInputElement>;
}

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("fr-CA")
    .trim();
}

function matches(option: ComboboxOption, query: string): boolean {
  if (!query) {
    return true;
  }
  const haystack = normalize(`${option.label} ${option.description ?? ""}`);
  return query
    .split(/\s+/)
    .filter(Boolean)
    .every((part) => haystack.includes(part));
}

/**
 * Filterable combobox (DESIGN.md 7.5). The input owns focus and exposes the
 * active option through aria-activedescendant, so arrow keys, Home/End, Enter,
 * and Escape work without moving focus into the listbox.
 */
export function Combobox({
  options,
  label,
  hint,
  error,
  placeholder = defaultLabels.searchPlaceholder,
  value,
  defaultValue,
  onValueChange,
  onSearchChange,
  filterLocally = true,
  loading = false,
  disabled = false,
  required = false,
  name,
  emptyMessage = defaultLabels.noResults,
  noResultsMessage = defaultLabels.noResults,
  comboboxSize = "lg",
  tone = "default",
  id,
  containerClassName,
  className,
  ref,
}: ComboboxProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const listboxId = `${fieldId}-listbox`;
  const describedBy = fieldDescribedBy(fieldId, { hint, error });
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [internalValue, setInternalValue] = useState(defaultValue ?? "");
  const selectedValue = value !== undefined ? value : internalValue;
  const selectedOption = options.find((option) => option.value === selectedValue);
  const [query, setQuery] = useState(selectedOption?.label ?? "");
  const [highlighted, setHighlighted] = useState(-1);

  useEffect(() => {
    if (!open) {
      setQuery(selectedOption?.label ?? "");
    }
  }, [selectedOption?.label, open]);

  const visibleOptions = useMemo(() => {
    if (!filterLocally) {
      return options;
    }
    const normalizedQuery = normalize(query);
    const selectedLabel = selectedOption?.label ?? "";
    if (selectedLabel && query === selectedLabel) {
      return options;
    }
    return options.filter((option) => matches(option, normalizedQuery));
  }, [filterLocally, options, query, selectedOption?.label]);

  const enabledIndexes = visibleOptions
    .map((option, index) => (option.disabled ? -1 : index))
    .filter((index) => index >= 0);

  const commit = (option: ComboboxOption) => {
    if (option.disabled) {
      return;
    }
    if (value === undefined) {
      setInternalValue(option.value);
    }
    onValueChange?.(option.value);
    setQuery(option.label);
    setOpen(false);
    setHighlighted(-1);
    inputRef.current?.focus();
  };

  const openList = () => {
    if (disabled) {
      return;
    }
    setOpen(true);
    if (highlighted < 0 && enabledIndexes.length > 0) {
      setHighlighted(enabledIndexes[0] ?? -1);
    }
  };

  const move = (direction: 1 | -1) => {
    if (enabledIndexes.length === 0) {
      return;
    }
    const currentPosition = enabledIndexes.indexOf(highlighted);
    const nextPosition =
      currentPosition < 0
        ? direction === 1
          ? 0
          : enabledIndexes.length - 1
        : (currentPosition + direction + enabledIndexes.length) % enabledIndexes.length;
    setHighlighted(enabledIndexes[nextPosition] ?? -1);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        if (!open) {
          openList();
        } else {
          move(1);
        }
        break;
      case "ArrowUp":
        event.preventDefault();
        if (!open) {
          openList();
        } else {
          move(-1);
        }
        break;
      case "Home":
        if (open && enabledIndexes.length > 0) {
          event.preventDefault();
          setHighlighted(enabledIndexes[0] ?? -1);
        }
        break;
      case "End":
        if (open && enabledIndexes.length > 0) {
          event.preventDefault();
          setHighlighted(enabledIndexes[enabledIndexes.length - 1] ?? -1);
        }
        break;
      case "Enter": {
        if (!open) {
          return;
        }
        event.preventDefault();
        const option = highlighted >= 0 ? visibleOptions[highlighted] : visibleOptions[0];
        if (option) {
          commit(option);
        }
        break;
      }
      case "Escape":
        if (open) {
          event.preventDefault();
          setOpen(false);
          setHighlighted(-1);
        }
        break;
      case "Tab":
        setOpen(false);
        setHighlighted(-1);
        break;
      default:
        break;
    }
  };

  const groups = new Map<string, Array<{ option: ComboboxOption; index: number }>>();
  visibleOptions.forEach((option, index) => {
    const key = option.group ?? "";
    const group = groups.get(key);
    if (group) {
      group.push({ option, index });
    } else {
      groups.set(key, [{ option, index }]);
    }
  });

  const activeOption = highlighted >= 0 ? visibleOptions[highlighted] : undefined;

  return (
    <FieldFrame
      id={fieldId}
      {...(label !== undefined ? { label } : {})}
      {...(hint !== undefined ? { hint } : {})}
      {...(error !== undefined ? { error } : {})}
      className={containerClassName}
    >
      <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
        <PopoverPrimitive.Anchor asChild>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-icon-md -translate-y-1/2 text-ink-3"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <input
              ref={(node) => {
                inputRef.current = node;
                if (typeof ref === "function") {
                  ref(node);
                } else if (ref) {
                  ref.current = node;
                }
              }}
              id={fieldId}
              role="combobox"
              aria-expanded={open}
              aria-controls={listboxId}
              aria-autocomplete="list"
              aria-activedescendant={
                activeOption ? `${listboxId}-option-${highlighted}` : undefined
              }
              aria-invalid={error ? true : undefined}
              aria-describedby={describedBy}
              aria-required={required || undefined}
              autoComplete="off"
              disabled={disabled}
              required={required}
              value={query}
              placeholder={placeholder}
              className={cn(comboboxVariants({ comboboxSize, tone }), className)}
              onChange={(event) => {
                const nextQuery = event.target.value;
                setQuery(nextQuery);
                setOpen(true);
                setHighlighted(-1);
                onSearchChange?.(nextQuery);
              }}
              onClick={openList}
              onFocus={() => {
                if (query.length > 0) {
                  setOpen(true);
                }
              }}
              onKeyDown={handleKeyDown}
            />
            <span className="pointer-events-none absolute right-3 top-1/2 flex -translate-y-1/2 items-center text-ink-3">
              {loading ? (
                <LoaderCircle
                  className="size-icon-md animate-spin motion-reduce:animate-none"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              ) : (
                <ChevronDown
                  className={cn(
                    "size-icon-md transition-transform duration-[var(--motion-fast)]",
                    open && "rotate-180",
                  )}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              )}
            </span>
            {name ? <input type="hidden" name={name} value={selectedValue} /> : null}
          </div>
        </PopoverPrimitive.Anchor>
        <PopoverPrimitive.Portal>
          <PopoverPrimitive.Content
            side="bottom"
            align="start"
            sideOffset={6}
            collisionPadding={8}
            onOpenAutoFocus={(event) => event.preventDefault()}
            className="vif-popover-content z-dropdown max-h-80 w-[var(--radix-popover-trigger-width)] min-w-56 overflow-y-auto rounded-lg border border-line bg-surface-raised p-2 text-ink shadow-2"
          >
            {loading ? (
              <p className="px-2 py-3 text-sm text-ink-2">{defaultLabels.loadingOptions}</p>
            ) : visibleOptions.length === 0 ? (
              <p className="px-2 py-3 text-sm text-ink-2">{noResultsMessage || emptyMessage}</p>
            ) : (
              <div
                id={listboxId}
                role="listbox"
                aria-label={typeof label === "string" ? label : undefined}
              >
                {[...groups.entries()].map(([group, entries]) => (
                  // biome-ignore lint/a11y/useSemanticElements: group labels a listbox section; fieldset is not valid here.
                  <div key={group || "default"} role="group" aria-label={group || undefined}>
                    {group ? (
                      <div className="px-2 py-1.5 text-2xs font-medium uppercase tracking-wide text-ink-3">
                        {group}
                      </div>
                    ) : null}
                    {entries.map(({ option, index }) => {
                      const isSelected = option.value === selectedValue;
                      const isActive = index === highlighted;
                      return (
                        // biome-ignore lint/a11y/useFocusableInteractive: focus stays on the combobox input per the ARIA combobox pattern.
                        // biome-ignore lint/a11y/useKeyWithClickEvents: keyboard handling lives on the combobox input.
                        <div
                          key={option.value}
                          id={`${listboxId}-option-${index}`}
                          role="option"
                          aria-selected={isSelected}
                          aria-disabled={option.disabled || undefined}
                          data-highlighted={isActive ? "true" : undefined}
                          onMouseDown={(event) => event.preventDefault()}
                          onMouseMove={() => {
                            if (!option.disabled) {
                              setHighlighted(index);
                            }
                          }}
                          onClick={() => commit(option)}
                          className={cn(
                            "flex min-h-10 cursor-default select-none items-center gap-2 rounded-sm px-2 py-1.5 text-sm",
                            isActive && "bg-surface-sunken",
                            option.disabled && "pointer-events-none opacity-40",
                          )}
                        >
                          {option.icon ? (
                            <span
                              className="flex shrink-0 items-center text-ink-2"
                              aria-hidden="true"
                            >
                              {option.icon}
                            </span>
                          ) : null}
                          <div className="min-w-0 flex-1">
                            <p className="text-sm text-ink">{option.label}</p>
                            {option.description ? (
                              <p className="text-xs font-normal text-ink-2">{option.description}</p>
                            ) : null}
                          </div>
                          {isSelected ? (
                            <Check
                              className="size-icon-md shrink-0 text-accent"
                              strokeWidth={2}
                              aria-hidden="true"
                            />
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </PopoverPrimitive.Content>
        </PopoverPrimitive.Portal>
      </PopoverPrimitive.Root>
    </FieldFrame>
  );
}
