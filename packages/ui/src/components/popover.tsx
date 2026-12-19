import * as PopoverPrimitive from "@radix-ui/react-popover";
import type { ReactNode } from "react";
import { useId } from "react";
import { cn } from "../utils.js";

export interface PopoverProps {
  trigger: ReactNode;
  children: ReactNode;
  title?: ReactNode;
  description?: ReactNode;
  label?: string;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
  sideOffset?: number;
  modal?: boolean;
  showArrow?: boolean;
  className?: string;
  triggerClassName?: string;
}

/**
 * Floating panel for menus, filters, and sync detail (DESIGN.md 7.30).
 * 120 ms fade + 4 px rise, max 320 wide, elev-2. Radix handles collision,
 * focus movement, outside dismissal, and Esc.
 */
export function Popover({
  trigger,
  children,
  title,
  description,
  label,
  open,
  defaultOpen,
  onOpenChange,
  side = "bottom",
  align = "start",
  sideOffset = 6,
  modal = false,
  showArrow = false,
  className,
}: PopoverProps) {
  const titleId = useId();
  return (
    <PopoverPrimitive.Root
      {...(open !== undefined ? { open } : {})}
      {...(defaultOpen !== undefined ? { defaultOpen } : {})}
      {...(onOpenChange ? { onOpenChange } : {})}
      modal={modal}
    >
      <PopoverPrimitive.Trigger asChild>{trigger}</PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          side={side}
          align={align}
          sideOffset={sideOffset}
          collisionPadding={8}
          aria-labelledby={title ? titleId : undefined}
          aria-label={title ? undefined : label}
          className={cn(
            "vif-popover-content z-dropdown max-w-popover rounded-lg border border-line bg-surface-raised p-3 text-ink shadow-2",
            className,
          )}
        >
          {title ? (
            <div className="mb-2">
              <h3 id={titleId} className="text-sm font-medium text-ink">
                {title}
              </h3>
              {description ? (
                <p className="mt-0.5 text-xs font-normal text-ink-2">{description}</p>
              ) : null}
            </div>
          ) : null}
          {children}
          {showArrow ? (
            <PopoverPrimitive.Arrow
              className="fill-surface-raised stroke-line"
              width={12}
              height={6}
            />
          ) : null}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
