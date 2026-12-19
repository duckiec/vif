/**
 * Server-safe subset of @vif/ui for React Server Components.
 *
 * These components are pure presentational markup with no hooks or Radix
 * providers, so Next.js server components can render them without pulling
 * client-only interaction code into the server graph. Client components keep
 * importing the full surface from `@vif/ui`.
 */
export { Badge, type BadgeProps, type BadgeSize, type BadgeVariant } from "./components/badge.js";
export {
  Button,
  type ButtonProps,
  type ButtonSize,
  type ButtonVariant,
  buttonVariants,
} from "./components/button.js";
export { Card, type CardPadding, type CardProps, type CardVariant } from "./components/card.js";
export { EmptyState, type EmptyStateProps } from "./components/empty-state.js";
export { Skeleton, type SkeletonProps, type SkeletonVariant } from "./components/skeleton.js";
export { Stat, type StatProps } from "./components/stat.js";
export {
  StatusDot,
  type StatusDotProps,
  type StatusDotSize,
} from "./components/status-dot.js";
export { type Tone, tones } from "./tones.js";
export { clamp, cn, joinIds } from "./utils.js";
