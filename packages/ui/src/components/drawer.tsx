import * as DialogPrimitive from "@radix-ui/react-dialog";
import { VisuallyHidden } from "@radix-ui/react-visually-hidden";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { defaultLabels } from "../defaults.js";
import { cn } from "../utils.js";

export interface DrawerProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  side?: "left" | "right";
  width?: "sm" | "md" | "lg";
  showClose?: boolean;
  closeLabel?: string;
  className?: string;
  overlayClassName?: string;
}

/**
 * Navigation drawer (DESIGN.md 7.30): side panel with a 56 px header, focus
 * trap, Esc close, and return focus. The overlay and panel share the sheet
 * layer (z 40).
 */
export function Drawer({
  open,
  defaultOpen,
  onOpenChange,
  trigger,
  title,
  description,
  children,
  footer,
  side = "right",
  width = "md",
  showClose = true,
  closeLabel = defaultLabels.close,
  className,
  overlayClassName,
}: DrawerProps) {
  const widthClass = width === "sm" ? "w-80" : width === "lg" ? "w-[25rem]" : "w-drawer";

  return (
    <DialogPrimitive.Root
      {...(open !== undefined ? { open } : {})}
      {...(defaultOpen !== undefined ? { defaultOpen } : {})}
      {...(onOpenChange ? { onOpenChange } : {})}
    >
      {trigger ? <DialogPrimitive.Trigger asChild>{trigger}</DialogPrimitive.Trigger> : null}
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          className={cn("vif-overlay fixed inset-0 z-sheet bg-scrim", overlayClassName)}
        />
        <div
          className={cn(
            "pointer-events-none fixed inset-0 z-sheet flex",
            side === "right" ? "justify-end" : "justify-start",
          )}
        >
          <DialogPrimitive.Content
            data-side={side}
            className={cn(
              "vif-drawer-content pointer-events-auto flex h-full max-w-[90vw] flex-col border-line bg-surface-raised text-ink shadow-3",
              side === "right" ? "border-l" : "border-r",
              widthClass,
              className,
            )}
          >
            <div className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-line px-5">
              <div className="min-w-0">
                <DialogPrimitive.Title className="text-lg font-semibold text-ink">
                  {title}
                </DialogPrimitive.Title>
                {description ? (
                  <DialogPrimitive.Description className="text-xs font-normal text-ink-2">
                    {description}
                  </DialogPrimitive.Description>
                ) : (
                  <VisuallyHidden asChild>
                    <DialogPrimitive.Description>
                      {defaultLabels.dialogDescriptionFallback}
                    </DialogPrimitive.Description>
                  </VisuallyHidden>
                )}
              </div>
              {showClose ? (
                <DialogPrimitive.Close
                  aria-label={closeLabel}
                  className="vif-focus-ring -mr-2 flex size-11 shrink-0 items-center justify-center rounded-md text-ink-2 transition-colors hover:bg-surface-sunken hover:text-ink"
                >
                  <X className="size-icon-xl" strokeWidth={1.75} aria-hidden="true" />
                </DialogPrimitive.Close>
              ) : null}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
            {footer ? (
              <div className="shrink-0 border-t border-line px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                {footer}
              </div>
            ) : null}
          </DialogPrimitive.Content>
        </div>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
