import * as DialogPrimitive from "@radix-ui/react-dialog";
import { VisuallyHidden } from "@radix-ui/react-visually-hidden";
import { X } from "lucide-react";
import { type PointerEvent, type ReactNode, useRef, useState } from "react";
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
  const [dragOffset, setDragOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const dragState = useRef<{
    pointerId: number;
    start: number;
    last: number;
    lastTime: number;
    velocity: number;
  } | null>(null);
  const allowDrag = dragToDismiss ?? side === "bottom";

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    if (!allowDrag) {
      return;
    }
    if (
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    const start = side === "bottom" ? event.clientY : event.clientX;
    dragState.current = {
      pointerId: event.pointerId,
      start,
      last: start,
      lastTime: performance.now(),
      velocity: 0,
    };
    setDragging(true);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    const state = dragState.current;
    if (!state || state.pointerId !== event.pointerId) {
      return;
    }
    const point = side === "bottom" ? event.clientY : event.clientX;
    const offset = Math.max(0, point - state.start);
    const now = performance.now();
    const elapsed = Math.max(1, now - state.lastTime);
    state.velocity = (point - state.last) / elapsed;
    state.last = point;
    state.lastTime = now;
    setDragOffset(offset);
  };

  const finishDrag = (event: PointerEvent<HTMLDivElement>): void => {
    const state = dragState.current;
    if (!state || state.pointerId !== event.pointerId) {
      return;
    }
    const shouldDismiss = dragOffset > 100 || state.velocity > 0.5;
    dragState.current = null;
    setDragging(false);
    setDragOffset(0);
    if (shouldDismiss) {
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
          <div
            data-side={side}
            className={cn(
              "vif-sheet-content fixed z-sheet flex flex-col border-line bg-surface-raised text-ink shadow-3",
              side === "bottom"
                ? "inset-x-0 bottom-0 mx-auto h-[90dvh] w-full max-w-sheet-max rounded-t-xl border-x border-t"
                : "inset-y-0 right-0 h-full w-full border-l sm:w-dialog-sm",
              className,
            )}
            style={
              dragOffset > 0 || dragging
                ? {
                    transform:
                      side === "bottom"
                        ? `translateY(${dragOffset}px)`
                        : `translateX(${dragOffset}px)`,
                    transition: dragging ? "none" : "transform 180ms var(--ease-standard)",
                  }
                : undefined
            }
          >
            {side === "bottom" ? (
              <div
                className="flex h-5 shrink-0 cursor-grab touch-none items-center justify-center active:cursor-grabbing"
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={finishDrag}
                onPointerCancel={finishDrag}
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
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
