import * as ToastPrimitive from "@radix-ui/react-toast";
import { CircleAlert, CircleCheck, CloudOff, Info, X } from "lucide-react";
import type { ReactNode } from "react";
import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import { defaultLabels } from "../defaults.js";
import { cn } from "../utils.js";

export type ToastTone = "default" | "success" | "error" | "offline";

export interface ToastAction {
  label: string;
  onClick: () => void;
  altText?: string;
}

export interface ToastOptions {
  title: string;
  description?: string;
  tone?: ToastTone;
  duration?: number;
  action?: ToastAction;
}

interface ToastItem extends ToastOptions {
  id: string;
}

interface ToastContextValue {
  toast: (options: ToastOptions) => string;
  dismiss: (id: string) => void;
  dismissAll: () => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export interface ToastProviderProps {
  children: ReactNode;
  /** More than three visible toasts collapse into a +n affordance. */
  maxVisible?: number;
  position?: "bottom" | "top";
  label?: string;
  className?: string;
}

/**
 * Toast host (DESIGN.md 7.29). Success/error/offline variants pair their tone
 * with an icon, errors never auto-dismiss, and at most three stack visibly.
 */
export function ToastProvider({
  children,
  maxVisible = 3,
  position = "bottom",
  label = defaultLabels.notifications,
  className,
}: ToastProviderProps) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const counter = useRef(0);

  const dismiss = useCallback((id: string) => {
    setToasts((current) => current.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback((options: ToastOptions) => {
    counter.current += 1;
    const id = `toast-${counter.current}-${Date.now()}`;
    setToasts((current) => [{ ...options, id }, ...current]);
    return id;
  }, []);

  const dismissAll = useCallback(() => {
    setToasts([]);
  }, []);

  const value = useMemo(() => ({ toast, dismiss, dismissAll }), [dismiss, dismissAll, toast]);

  const hiddenCount = Math.max(toasts.length - maxVisible, 0);

  return (
    <ToastContext.Provider value={value}>
      <ToastPrimitive.Provider swipeDirection="down">
        {children}
        <ToastPrimitive.Viewport
          aria-label={label}
          className={cn(
            "fixed left-1/2 z-toast flex w-[calc(100%-2rem)] max-w-toast -translate-x-1/2 flex-col-reverse gap-2 outline-none",
            position === "bottom"
              ? "bottom-[max(1rem,env(safe-area-inset-bottom))]"
              : "top-[max(1rem,env(safe-area-inset-top))]",
            className,
          )}
        >
          {toasts.map((item, index) => {
            const tone = item.tone ?? "default";
            const Icon =
              tone === "success"
                ? CircleCheck
                : tone === "error"
                  ? CircleAlert
                  : tone === "offline"
                    ? CloudOff
                    : Info;
            const iconTone =
              tone === "success"
                ? "text-moss"
                : tone === "error"
                  ? "text-red"
                  : tone === "offline"
                    ? "text-stone"
                    : "text-ink-2";
            return (
              <ToastPrimitive.Root
                key={item.id}
                open
                onOpenChange={(open) => {
                  if (!open) {
                    dismiss(item.id);
                  }
                }}
                duration={item.duration ?? (tone === "error" ? Number.POSITIVE_INFINITY : 5000)}
                className={cn(
                  "vif-toast grid grid-cols-[auto_1fr_auto] items-start gap-3 rounded-lg border border-line bg-surface-raised p-4 text-ink shadow-2",
                  index >= maxVisible && "hidden",
                )}
                hidden={index >= maxVisible}
              >
                <Icon
                  className={cn("mt-0.5 size-icon-lg shrink-0", iconTone)}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <ToastPrimitive.Title className="text-sm font-medium text-ink">
                    {item.title}
                  </ToastPrimitive.Title>
                  {item.description ? (
                    <ToastPrimitive.Description className="mt-0.5 text-sm font-normal text-ink-2">
                      {item.description}
                    </ToastPrimitive.Description>
                  ) : null}
                  {item.action ? (
                    <ToastPrimitive.Action
                      altText={item.action.altText ?? item.action.label}
                      onClick={item.action.onClick}
                      className="vif-focus-ring mt-2 rounded-sm text-sm font-medium text-accent underline underline-offset-2 hover:text-accent-hover"
                    >
                      {item.action.label}
                    </ToastPrimitive.Action>
                  ) : null}
                </div>
                <ToastPrimitive.Close
                  aria-label={defaultLabels.notificationClose}
                  className="vif-focus-ring -mr-2 -mt-2 flex size-11 shrink-0 items-center justify-center rounded-md text-ink-2 transition-colors hover:bg-surface-sunken hover:text-ink"
                >
                  <X className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
                </ToastPrimitive.Close>
              </ToastPrimitive.Root>
            );
          })}
          {hiddenCount > 0 ? (
            <li
              className="pointer-events-none list-none self-center rounded-full border border-line bg-surface-raised px-2.5 py-1 text-xs font-medium text-ink-2 shadow-1"
              aria-label={defaultLabels.moreNotifications(hiddenCount)}
            >
              +{hiddenCount}
            </li>
          ) : null}
        </ToastPrimitive.Viewport>
      </ToastPrimitive.Provider>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error("useToast must be used inside <ToastProvider>.");
  }
  return context;
}
