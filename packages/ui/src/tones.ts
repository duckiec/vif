/**
 * Literal tone class maps. Keep values as complete class names so Tailwind's
 * source scanner can see every utility.
 */
export const toneSoftBg = {
  accent: "bg-accent-soft",
  moss: "bg-moss-soft",
  amber: "bg-amber-soft",
  indigo: "bg-indigo-soft",
  violet: "bg-violet-soft",
  red: "bg-red-soft",
  stone: "bg-stone-soft",
} as const;

export const toneText = {
  accent: "text-accent",
  moss: "text-moss",
  amber: "text-amber",
  indigo: "text-indigo",
  violet: "text-violet",
  red: "text-red",
  stone: "text-stone",
} as const;

export const toneDot = {
  accent: "bg-accent",
  moss: "bg-moss",
  amber: "bg-amber",
  indigo: "bg-indigo",
  violet: "bg-violet",
  red: "bg-red",
  stone: "bg-stone",
} as const;

export const toneBorder = {
  accent: "border-accent",
  moss: "border-moss",
  amber: "border-amber",
  indigo: "border-indigo",
  violet: "border-violet",
  red: "border-red",
  stone: "border-stone",
} as const;

export const toneRing = {
  accent: "ring-accent",
  moss: "ring-moss",
  amber: "ring-amber",
  indigo: "ring-indigo",
  violet: "ring-violet",
  red: "ring-red",
  stone: "ring-stone",
} as const;

export type Tone = keyof typeof toneSoftBg;

export const tones = ["accent", "moss", "amber", "indigo", "violet", "red", "stone"] as const;
