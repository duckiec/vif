import { cva, type VariantProps } from "class-variance-authority";
import type { HTMLAttributes, ReactNode, Ref } from "react";
import { cn } from "../utils.js";

const cardVariants = cva("rounded-lg border border-line", {
  variants: {
    variant: {
      default: "bg-surface",
      raised: "bg-surface-raised",
      sunken: "bg-surface-sunken",
    },
    padding: {
      none: "p-0",
      sm: "p-3",
      md: "p-5",
      lg: "p-6",
    },
    interactive: {
      true: "vif-focus-ring cursor-pointer transition-[background-color,border-color,transform] duration-[var(--motion-fast)] hover:border-line-strong hover:bg-surface-raised active:scale-[0.995]",
      false: "",
    },
  },
  defaultVariants: {
    variant: "default",
    padding: "md",
    interactive: false,
  },
});

export type CardVariant = NonNullable<VariantProps<typeof cardVariants>["variant"]>;
export type CardPadding = NonNullable<VariantProps<typeof cardVariants>["padding"]>;

export interface CardProps
  extends Omit<HTMLAttributes<HTMLDivElement>, "title">,
    Omit<VariantProps<typeof cardVariants>, "interactive"> {
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  footer?: ReactNode;
  /** Hover tonal lift plus keyboard activation when onClick is present. */
  interactive?: boolean;
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
}

/**
 * Grouped content surface (DESIGN.md 7.13): hairline, tonal contrast, no
 * shadow at rest. Nesting deeper than one card is a product-level error.
 */
export function Card({
  title,
  description,
  action,
  footer,
  children,
  variant = "default",
  padding = "md",
  interactive = false,
  onClick,
  className,
  ref,
  ...props
}: CardProps) {
  const isInteractive = interactive || Boolean(onClick);

  return (
    <div
      ref={ref}
      className={cn(cardVariants({ variant, padding, interactive: isInteractive }), className)}
      {...(isInteractive
        ? {
            role: "button",
            tabIndex: 0,
            onClick,
            onKeyDown: (event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onClick?.(event as unknown as React.MouseEvent<HTMLDivElement>);
              }
            },
          }
        : { onClick })}
      {...props}
    >
      {title || description || action ? (
        <div className={cn("flex items-start justify-between gap-4", children && "mb-4")}>
          <div className="min-w-0">
            {title ? <h2 className="text-lg font-semibold text-ink">{title}</h2> : null}
            {description ? (
              <p className="mt-1 text-sm font-normal text-ink-2">{description}</p>
            ) : null}
          </div>
          {action ? <div className="shrink-0">{action}</div> : null}
        </div>
      ) : null}
      {children}
      {footer ? <div className="mt-4 border-t border-line pt-4">{footer}</div> : null}
    </div>
  );
}
