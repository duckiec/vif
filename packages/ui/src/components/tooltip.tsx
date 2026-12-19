import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import type { ReactElement, ReactNode } from "react";
import { cn } from "../utils.js";

export interface TooltipProps {
  /** Tooltip copy. Keep it short and action-oriented. */
  content: ReactNode;
  /** Single trigger element; must forward a ref (all Vif controls do). */
  children: ReactElement;
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
  /** Web tooltip delay from DESIGN.md 7.2: 400 ms. */
  delayDuration?: number;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  disabled?: boolean;
  className?: string;
}

/**
 * Tooltip primitive (z 80). Self-contained provider so a tooltip works
 * anywhere without a global wrapper.
 */
export function Tooltip({
  content,
  children,
  side = "top",
  align = "center",
  delayDuration = 400,
  open,
  onOpenChange,
  disabled = false,
  className,
}: TooltipProps) {
  if (disabled) {
    return children;
  }

  return (
    <TooltipPrimitive.Provider delayDuration={delayDuration} skipDelayDuration={0}>
      <TooltipPrimitive.Root
        {...(open !== undefined ? { open } : {})}
        {...(onOpenChange ? { onOpenChange } : {})}
      >
        <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content
            side={side}
            align={align}
            sideOffset={6}
            collisionPadding={8}
            className={cn(
              "vif-popover-content z-tooltip max-w-64 rounded-sm border border-line bg-surface-raised px-2 py-1.5 text-xs font-medium text-ink shadow-2",
              className,
            )}
          >
            {content}
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  );
}
