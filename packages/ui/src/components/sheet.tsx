import * as DialogPrimitive from "@radix-ui/react-dialog";
import { VisuallyHidden } from "@radix-ui/react-visually-hidden";
import { X } from "lucide-react";
import type { PanInfo } from "motion/react";
import { motion, useDragControls, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";
import { defaultLabels } from "../defaults.js";
import { cn } from "../utils.js";

export interface SheetProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  side?: "bottom" | "right";
  /** Bottom sheets drag to dismiss from the grabber by default. */
  dragToDismiss?: boolean;
  showClose?: boolean;
  closeLabel?: string;
  className?: string;
  overlayClassName?: string;
}

/**
 * Sheet (DESIGN.md 7.30): 90% height on mobile, sticky header/footer, grabber,
 * safe-area padding, and spring-like drag dismissal from the grabber. Radix
 * supplies focus trapping and Esc/return-focus behavior.
 */
export function Sheet({
  open,
  defaultOpen,
  onOpenChange,
  trigger,
  title,
  description,
  children,
  footer,
  side = "bottom",
  dragToDismiss,
  showClose = true,
  closeLabel = defaultLabels.close,
  className,
  overlayClassName,
}: SheetProps) {
  const controls = useDragControls();
  const reducedMotion = useReducedMotion();
  const allowDrag = (dragToDismiss ?? side === "bottom") && !reducedMotion;
  const dragAxis = side === "bottom" ? "y" : "x";

  const handleDragEnd = (_event: PointerEvent | MouseEvent | TouchEvent, info: PanInfo) => {
    const offset = side === "bottom" ? info.offset.y : info.offset.x;
    const velocity = side === "bottom" ? info.velocity.y : info.velocity.x;
    if (offset > 100 || velocity > 500) {
      onOpenChange?.(false);
    }
  };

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
        <DialogPrimitive.Content asChild>
          <motion.div
            data-side={side}
            drag={allowDrag ? dragAxis : false}
            dragControls={controls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0, left: 0, right: 0 }}
            dragElastic={0.18}
            dragMomentum={false}
            dragSnapToOrigin
            onDragEnd={handleDragEnd}
            className={cn(
              "vif-sheet-content fixed z-sheet flex flex-col border-line bg-surface-raised text-ink shadow-3",
              side === "bottom"
                ? "inset-x-0 bottom-0 mx-auto h-[90dvh] w-full max-w-sheet-max rounded-t-xl border-x border-t"
                : "inset-y-0 right-0 h-full w-full border-l sm:w-dialog-sm",
              className,
            )}
          >
            {side === "bottom" ? (
              <div
                className="flex h-5 shrink-0 cursor-grab touch-none items-center justify-center active:cursor-grabbing"
                onPointerDown={(event) => {
                  if (allowDrag) {
                    controls.start(event);
                  }
                }}
                aria-hidden="true"
              >
                <span className="h-1 w-9 rounded-full bg-line-strong" />
              </div>
            ) : null}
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
          </motion.div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
