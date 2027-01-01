import * as DialogPrimitive from "@radix-ui/react-dialog";
import { VisuallyHidden } from "@radix-ui/react-visually-hidden";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { defaultLabels } from "../defaults.js";
import { cn } from "../utils.js";

export interface DialogProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "full";
  destructive?: boolean;
  showClose?: boolean;
  closeLabel?: string;
  className?: string;
  contentClassName?: string;
  overlayClassName?: string;
  onCloseAutoFocus?: (event: Event) => void;
}

/**
 * Centered dialog (DESIGN.md 7.30): 480/560 wide, 240 ms scale + fade, focus
 * trap, Esc to close, focus returns to the trigger. Destructive dialogs put
 * cancel before the destructive action in the footer.
 */
export function Dialog({
  open,
  defaultOpen,
  onOpenChange,
  trigger,
  title,
  description,
  children,
  footer,
  size = "md",
  destructive = false,
  showClose = true,
  closeLabel = defaultLabels.close,
  className,
  contentClassName,
  overlayClassName,
  onCloseAutoFocus,
}: DialogProps) {
  const width =
    size === "sm"
      ? "sm:max-w-dialog-sm"
      : size === "md"
        ? "sm:max-w-dialog-md"
        : "max-w-none h-[calc(100dvh-2rem)]";

  return (
    <DialogPrimitive.Root
      {...(open !== undefined ? { open } : {})}
      {...(defaultOpen !== undefined ? { defaultOpen } : {})}
      {...(onOpenChange ? { onOpenChange } : {})}
    >
      {trigger ? <DialogPrimitive.Trigger asChild>{trigger}</DialogPrimitive.Trigger> : null}
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          className={cn("vif-overlay fixed inset-0 z-dialog bg-scrim", overlayClassName)}
        />
        <div className="pointer-events-none fixed inset-0 z-dialog flex items-center justify-center p-4">
          <DialogPrimitive.Content
            className={cn(
              "vif-dialog-content pointer-events-auto flex max-h-[calc(100dvh-2rem)] w-full flex-col",
              "rounded-2xl border border-line bg-surface-raised text-ink shadow-3",
              width,
              className,
            )}
            {...(destructive ? { "data-destructive": "true" } : {})}
            {...(onCloseAutoFocus ? { onCloseAutoFocus } : {})}
          >
            <div className="flex items-start justify-between gap-4 p-6 pb-0">
              <div className="min-w-0">
                <DialogPrimitive.Title className="text-lg font-semibold text-ink">
                  {title}
                </DialogPrimitive.Title>
                {description ? (
                  <DialogPrimitive.Description className="mt-1 text-sm font-normal text-ink-2">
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
                  className="vif-focus-ring -mr-1 -mt-1 flex size-11 shrink-0 items-center justify-center rounded-md text-ink-2 transition-colors hover:bg-surface-sunken hover:text-ink"
                >
                  <X className="size-icon-xl" strokeWidth={1.75} aria-hidden="true" />
                </DialogPrimitive.Close>
              ) : null}
            </div>
            {children ? (
              <div className={cn("min-h-0 flex-1 overflow-y-auto px-6 py-4", contentClassName)}>
                {children}
              </div>
            ) : null}
            {footer ? (
              <div className="flex flex-col-reverse gap-2 border-t border-line p-4 sm:flex-row sm:justify-end">
                {footer}
              </div>
            ) : null}
          </DialogPrimitive.Content>
        </div>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
