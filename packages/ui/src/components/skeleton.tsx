import { cva, type VariantProps } from "class-variance-authority";
import type { CSSProperties } from "react";
import { cn } from "../utils.js";

const skeletonVariants = cva("bg-surface-sunken", {
  variants: {
    variant: {
      text: "h-4 rounded-sm",
      title: "h-6 rounded-sm",
      rect: "rounded-lg",
      circle: "rounded-full",
    },
  },
  defaultVariants: { variant: "rect" },
});

export type SkeletonVariant = NonNullable<VariantProps<typeof skeletonVariants>["variant"]>;

export interface SkeletonProps {
  variant?: SkeletonVariant;
  width?: string | number;
  height?: string | number;
  /** Render multiple text lines; the last line is shortened. */
  lines?: number;
  animated?: boolean;
  className?: string;
  style?: CSSProperties;
}

/**
 * Layout-preserving placeholder (DESIGN.md 7.27): surface-sunken, matching
 * radius, 1.4 s transform-only shimmer and a static bar under reduced motion.
 */
export function Skeleton({
  variant = "rect",
  width,
  height,
  lines = 1,
  animated = true,
  className,
  style,
}: SkeletonProps) {
  if (variant === "text" && lines > 1) {
    return (
      <div className={cn("flex w-full flex-col gap-2", className)} aria-hidden="true">
        {Array.from({ length: lines }, (_, index) => {
          const isLast = index === lines - 1;
          return (
            <div
              key={
                // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder lines have no stable identity.
                index
              }
              className={cn(skeletonVariants({ variant }), animated && "vif-skeleton")}
              style={{
                width: isLast ? "72%" : (width ?? "100%"),
                ...(height !== undefined ? { height } : {}),
                ...style,
              }}
            />
          );
        })}
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className={cn(skeletonVariants({ variant }), animated && "vif-skeleton", className)}
      style={{
        ...(width !== undefined ? { width } : {}),
        ...(height !== undefined ? { height } : {}),
        ...style,
      }}
    />
  );
}
