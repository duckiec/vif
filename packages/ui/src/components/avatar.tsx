import * as AvatarPrimitive from "@radix-ui/react-avatar";
import { cva, type VariantProps } from "class-variance-authority";
import { type Tone, toneRing } from "../tones.js";
import { cn } from "../utils.js";

const avatarVariants = cva(
  "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-medium",
  {
    variants: {
      size: {
        sm: "size-7 text-xs",
        md: "size-8 text-xs",
        lg: "size-10 text-sm",
        xl: "size-12 text-md",
      },
    },
    defaultVariants: { size: "md" },
  },
);

export type AvatarSize = NonNullable<VariantProps<typeof avatarVariants>["size"]>;

export interface AvatarProps {
  name: string;
  /** Override the generated initials. */
  initials?: string;
  size?: AvatarSize;
  /** Staff role ring color on the host board. */
  roleRing?: Tone;
  className?: string;
}

const neutralPalette = [
  "bg-stone-soft text-stone",
  "bg-amber-soft text-amber",
  "bg-moss-soft text-moss",
  "bg-indigo-soft text-indigo",
  "bg-violet-soft text-violet",
  "bg-surface-sunken text-ink-2",
] as const;

function deriveInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter((part) => part.length > 0);
  if (parts.length === 0) {
    return "?";
  }
  const first = Array.from(parts[0] ?? "")[0] ?? "";
  const last = parts.length > 1 ? (Array.from(parts[parts.length - 1] ?? "")[0] ?? "") : "";
  return `${first}${last}`.toLocaleUpperCase("fr-CA");
}

function paletteFor(name: string): (typeof neutralPalette)[number] {
  let hash = 0;
  for (const character of name) {
    hash = (hash * 31 + (character.codePointAt(0) ?? 0)) % neutralPalette.length;
  }
  return neutralPalette[hash] ?? neutralPalette[0];
}

/**
 * Initials avatar (DESIGN.md 7.12). No photos in the MVP; the neutral
 * background is chosen deterministically from six fixed tokens. Staff role
 * rings use a semantic tone, never a random color.
 */
export function Avatar({ name, initials, size = "md", roleRing, className }: AvatarProps) {
  return (
    <AvatarPrimitive.Root
      role="img"
      aria-label={name}
      className={cn(
        avatarVariants({ size }),
        paletteFor(name),
        roleRing && `ring-2 ring-offset-2 ring-offset-surface ${toneRing[roleRing]}`,
        className,
      )}
    >
      <AvatarPrimitive.Fallback aria-hidden="true">
        {initials ?? deriveInitials(name)}
      </AvatarPrimitive.Fallback>
    </AvatarPrimitive.Root>
  );
}
