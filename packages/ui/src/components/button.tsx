import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { LoaderCircle } from "lucide-react";
import type { ComponentPropsWithoutRef, ReactNode, Ref } from "react";
import { cn } from "../utils.js";

export const buttonVariants = cva(
  [
    "relative inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-md font-medium",
    "vif-focus-ring transition-[transform,background-color,color,border-color] duration-[var(--motion-fast)] ease-[var(--ease-standard)] active:scale-[0.98]",
    "disabled:pointer-events-none disabled:opacity-40 aria-disabled:pointer-events-none aria-disabled:opacity-40",
    "data-[loading=true]:pointer-events-none data-[loading=true]:opacity-80",
  ],
  {
    variants: {
      variant: {
        primary: "bg-accent text-accent-ink hover:bg-accent-hover active:bg-accent-press",
        secondary:
          "border border-line-strong bg-surface text-ink hover:bg-surface-raised active:bg-surface-sunken",
        ghost: "bg-transparent text-ink hover:bg-surface-sunken active:bg-line",
        danger: "bg-red text-ink-inverse hover:bg-red/90 active:bg-red/80",
        link: "bg-transparent p-0 text-accent underline underline-offset-4 hover:text-accent-hover active:text-accent-press active:scale-100",
      },
      size: {
        sm: "h-control-sm px-3 text-sm",
        md: "h-control-md px-4 text-base",
        lg: "h-control-lg px-5 text-md",
        xl: "h-control-xl px-6 text-md",
      },
      fullWidth: {
        true: "w-full",
        false: "",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
      fullWidth: false,
    },
  },
);

export type ButtonVariant = NonNullable<VariantProps<typeof buttonVariants>["variant"]>;
export type ButtonSize = NonNullable<VariantProps<typeof buttonVariants>["size"]>;

export interface ButtonProps
  extends Omit<ComponentPropsWithoutRef<"button">, "color">,
    VariantProps<typeof buttonVariants> {
  /** Shows a spinner in place of the leading icon; label and width stay locked. */
  loading?: boolean;
  leadingIcon?: ReactNode;
  trailingIcon?: ReactNode;
  /** Render the child element (e.g. a link) with button styling. */
  asChild?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

export function Button({
  className,
  variant = "primary",
  size = "md",
  fullWidth = false,
  loading = false,
  leadingIcon,
  trailingIcon,
  asChild = false,
  disabled = false,
  type = "button",
  children,
  ref,
  ...props
}: ButtonProps) {
  const classes = cn(
    buttonVariants({ variant, size, fullWidth }),
    variant === "link" && "h-auto",
    loading && "min-w-24 cursor-progress",
    className,
  );

  if (asChild) {
    return (
      <Slot
        ref={ref}
        className={classes}
        aria-busy={loading || undefined}
        data-loading={loading ? "true" : undefined}
        data-variant={variant}
        data-size={size}
        {...props}
      >
        {children}
      </Slot>
    );
  }

  return (
    <button
      ref={ref}
      type={type}
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      data-loading={loading ? "true" : undefined}
      data-variant={variant}
      data-size={size}
      {...props}
    >
      {loading ? (
        <LoaderCircle
          data-slot="button-spinner"
          className="size-icon-md shrink-0 animate-spin motion-reduce:animate-none"
          strokeWidth={1.75}
          aria-hidden="true"
        />
      ) : leadingIcon ? (
        <span className="inline-flex shrink-0 items-center" aria-hidden="true">
          {leadingIcon}
        </span>
      ) : null}
      <span className="inline-flex items-center">{children}</span>
      {trailingIcon ? (
        <span className="inline-flex shrink-0 items-center" aria-hidden="true">
          {trailingIcon}
        </span>
      ) : null}
    </button>
  );
}
