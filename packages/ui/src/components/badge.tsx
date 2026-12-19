import { cva, type VariantProps } from "class-variance-authority";
import { Circle, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { type Tone, toneSoftBg, toneText } from "../tones.js";
import { cn } from "../utils.js";

const badgeVariants = cva(
  "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap font-medium",
  {
    variants: {
      variant: {
        status: "rounded-full px-2",
        allergen: "rounded-xs px-1.5",
        tag: "rounded-xs px-1.5",
        count: "justify-center rounded-full px-0",
      },
      size: {
        sm: "h-6 text-2xs",
        md: "h-7 text-xs",
      },
    },
    defaultVariants: {
      variant: "status",
      size: "sm",
    },
  },
);

export type BadgeVariant = NonNullable<VariantProps<typeof badgeVariants>["variant"]>;
export type BadgeSize = NonNullable<VariantProps<typeof badgeVariants>["size"]>;

export interface BadgeProps extends VariantProps<typeof badgeVariants> {
  children: ReactNode;
  tone?: Tone;
  icon?: ReactNode;
  className?: string;
  title?: string;
}

/**
 * Status, allergen, tag, and count chips (DESIGN.md 7.10). Status always pairs
 * its tone with an icon and text; allergen always uses the alert glyph.
 */
export function Badge({
  children,
  variant = "status",
  size = "sm",
  tone = "stone",
  icon,
  className,
  title,
}: BadgeProps) {
  const isAllergen = variant === "allergen";
  const isCount = variant === "count";
  const resolvedTone: Tone = isAllergen ? "amber" : tone;

  const palette = isCount
    ? "bg-surface-sunken text-ink"
    : variant === "tag"
      ? "bg-surface-sunken text-ink-2"
      : `${toneSoftBg[resolvedTone]} ${toneText[resolvedTone]}`;

  const defaultIcon = isAllergen ? (
    <TriangleAlert className="size-icon-sm" strokeWidth={1.75} aria-hidden="true" />
  ) : !isCount ? (
    <Circle className="size-icon-sm fill-current" strokeWidth={0} aria-hidden="true" />
  ) : null;

  return (
    <span
      className={cn(
        badgeVariants({ variant, size }),
        palette,
        isCount && "size-5 text-2xs",
        className,
      )}
      title={title}
    >
      {icon ?? defaultIcon}
      <span className={cn(isCount && "vif-tabular")}>{children}</span>
    </span>
  );
}
