import { cva, type VariantProps } from "class-variance-authority";
import { LoaderCircle, type LucideIcon } from "lucide-react";
import type { ComponentPropsWithoutRef, Ref } from "react";
import { cn } from "../utils.js";
import { Tooltip } from "./tooltip.js";

const iconButtonVariants = cva(
  [
    "inline-flex shrink-0 select-none items-center justify-center rounded-md",
    "vif-focus-ring transition-[transform,background-color,color,border-color] duration-[var(--motion-fast)] ease-[var(--ease-standard)] active:scale-[0.96]",
    "disabled:pointer-events-none disabled:opacity-40 aria-disabled:pointer-events-none aria-disabled:opacity-40",
    "data-[loading=true]:pointer-events-none data-[loading=true]:opacity-80",
  ],
  {
    variants: {
      variant: {
        ghost: "bg-transparent text-ink hover:bg-surface-sunken active:bg-line",
        secondary:
          "border border-line-strong bg-surface text-ink hover:bg-surface-raised active:bg-surface-sunken",
        primary: "bg-accent text-accent-ink hover:bg-accent-hover active:bg-accent-press",
        danger: "bg-red text-ink-inverse hover:bg-red/90 active:bg-red/80",
      },
      size: {
        md: "size-control-md",
        lg: "size-control-xl",
      },
    },
    defaultVariants: {
      variant: "ghost",
      size: "md",
    },
  },
);

export type IconButtonVariant = NonNullable<VariantProps<typeof iconButtonVariants>["variant"]>;
export type IconButtonSize = NonNullable<VariantProps<typeof iconButtonVariants>["size"]>;

export interface IconButtonProps
  extends Omit<ComponentPropsWithoutRef<"button">, "children" | "aria-label">,
    VariantProps<typeof iconButtonVariants> {
  /** Required accessible name; also used as the web tooltip. */
  label: string;
  icon: LucideIcon;
  /** Active state uses accent-soft background + accent icon (DESIGN.md 7.2). */
  active?: boolean;
  loading?: boolean;
  /** Show the label in a tooltip after 400 ms. Defaults to true. */
  tooltip?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

export function IconButton({
  label,
  icon: Icon,
  variant = "ghost",
  size = "md",
  active = false,
  loading = false,
  tooltip = true,
  disabled = false,
  type = "button",
  className,
  ref,
  ...props
}: IconButtonProps) {
  const classes = cn(
    iconButtonVariants({ variant, size }),
    active && "bg-accent-soft text-accent hover:bg-accent-soft active:bg-accent-soft",
    className,
  );

  const button = (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      aria-pressed={active || undefined}
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      data-active={active ? "true" : undefined}
      data-loading={loading ? "true" : undefined}
      {...props}
    >
      {loading ? (
        <LoaderCircle
          className="size-icon-lg animate-spin motion-reduce:animate-none"
          strokeWidth={1.5}
          aria-hidden="true"
        />
      ) : (
        <Icon
          className="size-icon-lg"
          strokeWidth={size === "lg" ? 1.75 : 1.5}
          aria-hidden="true"
        />
      )}
    </button>
  );

  return (
    <Tooltip content={label} disabled={!tooltip} delayDuration={400}>
      {button}
    </Tooltip>
  );
}
