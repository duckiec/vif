import * as DialogPrimitive from "@radix-ui/react-dialog";
import { VisuallyHidden } from "@radix-ui/react-visually-hidden";
import { Lock, Search } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { defaultLabels } from "../defaults.js";
import { cn } from "../utils.js";

export interface CommandItem {
  id: string;
  label: string;
  group: string;
  description?: string;
  keywords?: ReadonlyArray<string>;
  icon?: ReactNode;
  shortcut?: string;
  disabled?: boolean;
  locked?: boolean;
  onSelect: () => void;
}

export interface CommandPaletteProps {
  items: ReadonlyArray<CommandItem>;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: ReactNode;
  title?: string;
  description?: string;
  placeholder?: string;
  emptyMessage?: string;
  unavailableLabel?: string;
  recentIds?: ReadonlyArray<string>;
  enableShortcut?: boolean;
  maxPerGroup?: number;
  className?: string;
}

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("fr-CA");
}

function fuzzyScore(haystack: string, needle: string): number {
  if (!needle) {
    return 0;
  }
  const normalizedHaystack = normalize(haystack);
  const normalizedNeedle = normalize(needle);
  const directIndex = normalizedHaystack.indexOf(normalizedNeedle);
  if (directIndex >= 0) {
    return 100 - directIndex;
  }
  let score = 0;
  let cursor = 0;
  for (const character of normalizedNeedle) {
    const found = normalizedHaystack.indexOf(character, cursor);
    if (found < 0) {
      return -1;
    }
    score += found === cursor ? 3 : 1;
    cursor = found + 1;
  }
  return score;
}

function itemMatches(item: CommandItem, query: string): number {
  if (!query.trim()) {
    return 0;
  }
  const fields = [item.label, item.description ?? "", ...(item.keywords ?? [])];
  let best = -1;
  for (const field of fields) {
    const score = fuzzyScore(field, query);
    if (score > best) {
      best = score;
    }
  }
  return best;
}

/**
 * Web command palette (DESIGN.md 7.31): 560 wide, top 15vh, grouped results,
 * 8 per group, fuzzy match, recent-first, arrow/Enter/Esc keyboard, and locked
 * actions that stay visible but cannot run.
 */
export function CommandPalette({
  items,
  open,
  defaultOpen,
  onOpenChange,
  trigger,
  title = defaultLabels.commandTitle,
  description = defaultLabels.commandDescription,
  placeholder = defaultLabels.commandPlaceholder,
  emptyMessage = defaultLabels.commandEmpty,
  unavailableLabel = defaultLabels.commandUnavailable,
  recentIds,
  enableShortcut = true,
  maxPerGroup = 8,
  className,
}: CommandPaletteProps) {
  const listId = useId();
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen ?? false);
  const isOpen = open ?? uncontrolledOpen;
  const [query, setQuery] = useState("");
  const [recent, setRecent] = useState<ReadonlyArray<string>>(recentIds ?? []);
  const [activeId, setActiveId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (recentIds) {
      setRecent(recentIds);
    }
  }, [recentIds]);

  useEffect(() => {
    if (!enableShortcut) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLocaleLowerCase("en-CA") === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        const next = !isOpen;
        if (open === undefined) {
          setUncontrolledOpen(next);
        }
        onOpenChange?.(next);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enableShortcut, isOpen, onOpenChange, open]);

  useEffect(() => {
    if (!isOpen) {
      setQuery("");
      setActiveId(null);
    }
  }, [isOpen]);

  const { groups, flat } = useMemo(() => {
    const scored = items
      .map((item, index) => ({ item, index, score: itemMatches(item, query) }))
      .filter((entry) => entry.score >= 0);

    if (query.trim()) {
      scored.sort((a, b) => b.score - a.score || a.index - b.index);
    }

    const recentSet = new Set(recent);
    const grouped = new Map<string, CommandItem[]>();
    const showRecent = !query.trim() && recent.length > 0;

    if (showRecent) {
      const byId = new Map(items.map((item) => [item.id, item]));
      const recentItems = recent
        .map((id) => byId.get(id))
        .filter((item): item is CommandItem => item !== undefined);
      if (recentItems.length > 0) {
        grouped.set(defaultLabels.commandRecent, recentItems.slice(0, maxPerGroup));
      }
    }

    for (const { item } of scored) {
      if (showRecent && recentSet.has(item.id)) {
        continue;
      }
      const group = grouped.get(item.group);
      if (group) {
        if (group.length < maxPerGroup) {
          group.push(item);
        }
      } else {
        grouped.set(item.group, [item]);
      }
    }

    const orderedFlat = [...grouped.values()].flat();
    return { groups: [...grouped.entries()], flat: orderedFlat };
  }, [items, maxPerGroup, query, recent]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const firstAvailable = flat.find((item) => !(item.disabled || item.locked));
    setActiveId(firstAvailable?.id ?? null);
  }, [flat, isOpen]);

  useEffect(() => {
    if (!activeId) {
      return;
    }
    const nodes = listRef.current?.querySelectorAll<HTMLElement>("[data-command-id]");
    for (const node of nodes ?? []) {
      if (node.dataset.commandId === activeId) {
        node.scrollIntoView?.({ block: "nearest" });
        break;
      }
    }
  }, [activeId]);

  const setOpen = (next: boolean) => {
    if (open === undefined) {
      setUncontrolledOpen(next);
    }
    onOpenChange?.(next);
  };

  const run = (item: CommandItem) => {
    if (item.disabled || item.locked) {
      return;
    }
    setRecent((current) => [item.id, ...current.filter((id) => id !== item.id)].slice(0, 5));
    setOpen(false);
    item.onSelect();
  };

  const move = (direction: 1 | -1) => {
    if (flat.length === 0) {
      return;
    }
    const enabled = flat.filter((item) => !(item.disabled || item.locked));
    if (enabled.length === 0) {
      return;
    }
    const currentIndex = enabled.findIndex((item) => item.id === activeId);
    const nextIndex =
      currentIndex < 0
        ? direction === 1
          ? 0
          : enabled.length - 1
        : (currentIndex + direction + enabled.length) % enabled.length;
    setActiveId(enabled[nextIndex]?.id ?? null);
  };

  return (
    <DialogPrimitive.Root open={isOpen} onOpenChange={setOpen}>
      {trigger ? <DialogPrimitive.Trigger asChild>{trigger}</DialogPrimitive.Trigger> : null}
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="vif-overlay fixed inset-0 z-command bg-scrim" />
        <div className="pointer-events-none fixed inset-0 z-command flex items-start justify-center px-4 pt-[15vh]">
          <DialogPrimitive.Content
            className={cn(
              "vif-dialog-content pointer-events-auto flex max-h-[70vh] w-full max-w-command flex-col overflow-hidden rounded-2xl border border-line bg-surface-raised text-ink shadow-3",
              className,
            )}
            onOpenAutoFocus={(event) => {
              event.preventDefault();
              inputRef.current?.focus();
            }}
          >
            <VisuallyHidden asChild>
              <DialogPrimitive.Title>{title}</DialogPrimitive.Title>
            </VisuallyHidden>
            <VisuallyHidden asChild>
              <DialogPrimitive.Description>{description}</DialogPrimitive.Description>
            </VisuallyHidden>
            <div className="flex h-control-lg shrink-0 items-center gap-3 border-b border-line px-4">
              <Search
                className="size-icon-lg shrink-0 text-ink-2"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <input
                ref={inputRef}
                type="text"
                role="combobox"
                aria-expanded
                aria-controls={listId}
                aria-activedescendant={activeId ? `${listId}-${activeId}` : undefined}
                aria-autocomplete="list"
                value={query}
                placeholder={placeholder}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  switch (event.key) {
                    case "ArrowDown":
                      event.preventDefault();
                      move(1);
                      break;
                    case "ArrowUp":
                      event.preventDefault();
                      move(-1);
                      break;
                    case "Home":
                      event.preventDefault();
                      setActiveId(flat.find((item) => !(item.disabled || item.locked))?.id ?? null);
                      break;
                    case "End": {
                      event.preventDefault();
                      const enabled = flat.filter((item) => !(item.disabled || item.locked));
                      setActiveId(enabled[enabled.length - 1]?.id ?? null);
                      break;
                    }
                    case "Enter": {
                      event.preventDefault();
                      const active = flat.find((item) => item.id === activeId);
                      if (active) {
                        run(active);
                      }
                      break;
                    }
                    case "Escape":
                      event.preventDefault();
                      setOpen(false);
                      break;
                    default:
                      break;
                  }
                }}
                className="h-full min-w-0 flex-1 border-0 bg-transparent text-md text-ink outline-none placeholder:text-ink-2"
              />
              <kbd className="rounded-xs border border-line bg-surface-sunken px-1.5 py-0.5 text-2xs text-ink-2">
                {defaultLabels.commandClose}
              </kbd>
            </div>
            <div
              ref={listRef}
              id={listId}
              role="listbox"
              aria-label={title}
              className="min-h-0 flex-1 overflow-y-auto p-2"
            >
              {groups.length === 0 ? (
                <p className="px-3 py-6 text-center text-sm text-ink-2">{emptyMessage}</p>
              ) : (
                groups.map(([group, groupItems]) => (
                  // biome-ignore lint/a11y/useSemanticElements: group labels a listbox section; fieldset is not valid here.
                  <div key={group} role="group" aria-label={group} className="mb-1 last:mb-0">
                    <div className="px-2 py-1.5 text-2xs font-medium uppercase tracking-wide text-ink-2">
                      {group}
                    </div>
                    {groupItems.map((item) => {
                      const unavailable = item.disabled || item.locked;
                      const isActive = item.id === activeId;
                      return (
                        // biome-ignore lint/a11y/useFocusableInteractive: focus stays on the search input per the ARIA combobox pattern.
                        // biome-ignore lint/a11y/useKeyWithClickEvents: keyboard handling lives on the search input.
                        <div
                          key={item.id}
                          id={`${listId}-${item.id}`}
                          role="option"
                          aria-selected={isActive}
                          aria-disabled={unavailable || undefined}
                          data-command-id={item.id}
                          onMouseMove={() => {
                            if (!unavailable) {
                              setActiveId(item.id);
                            }
                          }}
                          onClick={() => run(item)}
                          className={cn(
                            "flex min-h-11 cursor-default select-none items-center gap-3 rounded-sm px-2 text-sm",
                            isActive && !unavailable && "bg-surface-sunken",
                            unavailable && "cursor-not-allowed",
                          )}
                        >
                          {item.icon ? (
                            <span
                              className="flex size-5 shrink-0 items-center justify-center text-ink-2"
                              aria-hidden="true"
                            >
                              {item.icon}
                            </span>
                          ) : null}
                          <div className="min-w-0 flex-1">
                            <p className={cn("text-sm", unavailable ? "text-ink-2" : "text-ink")}>
                              {item.label}
                            </p>
                            {item.description ? (
                              <p className="text-xs font-normal text-ink-2">{item.description}</p>
                            ) : null}
                          </div>
                          {unavailable ? (
                            <span className="flex items-center gap-1 text-xs text-ink-2">
                              <Lock
                                className="size-icon-sm"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                              {unavailableLabel}
                            </span>
                          ) : item.shortcut ? (
                            <kbd className="rounded-xs border border-line bg-surface-sunken px-1.5 py-0.5 text-2xs text-ink-2">
                              {item.shortcut}
                            </kbd>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                ))
              )}
            </div>
            <div className="flex shrink-0 items-center justify-between border-t border-line px-4 py-2 text-xs text-ink-2">
              <span>{defaultLabels.commandHint}</span>
              <span className="vif-tabular">{defaultLabels.commandResults(flat.length)}</span>
            </div>
          </DialogPrimitive.Content>
        </div>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
