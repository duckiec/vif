/**
 * Vif design tokens ("Service Clair") from DESIGN.md.
 *
 * CSS variables in `styles.css` are the runtime source of truth for themes;
 * this module mirrors them as typed constants for TypeScript consumers and
 * tests. Do not hard-code visual values outside this package.
 */

export type ThemeName = "light" | "dark" | "pass";

export const lightColors = {
  canvas: "#f4f1ea",
  canvasDeep: "#ebe6db",
  surface: "#fcfaf5",
  surfaceRaised: "#ffffff",
  surfaceSunken: "#ede8de",
  ink: "#191711",
  ink2: "#5c564a",
  ink3: "#8c8577",
  inkInverse: "#fbf8f1",
  line: "#e3ddd0",
  lineStrong: "#cfc7b6",
  accent: "#c9431b",
  accentHover: "#a83512",
  accentPress: "#8e2b0d",
  accentSoft: "#f7e3da",
  accentInk: "#ffffff",
  moss: "#2e6b4f",
  mossSoft: "#e2efe7",
  amber: "#9a5b00",
  amberSoft: "#f7ebd5",
  indigo: "#3346a8",
  indigoSoft: "#e6e9f8",
  violet: "#6b3fa0",
  violetSoft: "#efe7f7",
  red: "#b3261e",
  redSoft: "#f8e3e0",
  stone: "#6e6759",
  stoneSoft: "#ece8df",
  scrim: "rgba(25, 23, 17, 0.42)",
} as const;

export type ColorName = keyof typeof lightColors;

export const darkColors: Record<ColorName, string> = {
  canvas: "#0f0e0b",
  canvasDeep: "#090806",
  surface: "#171511",
  surfaceRaised: "#1f1c17",
  surfaceSunken: "#0b0a08",
  ink: "#f3eee2",
  ink2: "#bdb5a5",
  ink3: "#837c6e",
  inkInverse: "#141109",
  line: "#2a2620",
  lineStrong: "#3b362d",
  accent: "#ff6a3d",
  accentHover: "#ff815c",
  accentPress: "#e5542a",
  accentSoft: "#2a1812",
  accentInk: "#1a0b05",
  moss: "#7fb894",
  mossSoft: "#16241c",
  amber: "#e0a33e",
  amberSoft: "#2a2113",
  indigo: "#8e9bea",
  indigoSoft: "#181b2c",
  violet: "#b493e0",
  violetSoft: "#221a2c",
  red: "#ff6b5e",
  redSoft: "#2c1512",
  stone: "#a79f8f",
  stoneSoft: "#211e18",
  scrim: "rgba(0, 0, 0, 0.62)",
};

export const passColors = {
  bg: "#0a0a09",
  surface: "#131311",
  raised: "#1a1a17",
  line: "#2a2a25",
  ink: "#f5f2e9",
  ink2: "#a8a296",
  fresh: "#3e4a3f",
  warning: "#e0a33e",
  critical: "#ff5c4d",
  allergenBg: "#ffe08a",
  allergenInk: "#3a2a00",
  bump: "#2e6b4f",
} as const;

export type PassColorName = keyof typeof passColors;

export const themes = {
  light: lightColors,
  dark: darkColors,
  pass: passColors,
} as const;

export const color = {
  canvas: "var(--canvas)",
  canvasDeep: "var(--canvas-deep)",
  surface: "var(--surface)",
  surfaceRaised: "var(--surface-raised)",
  surfaceSunken: "var(--surface-sunken)",
  ink: "var(--ink)",
  ink2: "var(--ink-2)",
  ink3: "var(--ink-3)",
  inkInverse: "var(--ink-inverse)",
  line: "var(--line)",
  lineStrong: "var(--line-strong)",
  accent: "var(--accent)",
  accentHover: "var(--accent-hover)",
  accentPress: "var(--accent-press)",
  accentSoft: "var(--accent-soft)",
  accentInk: "var(--accent-ink)",
  moss: "var(--moss)",
  mossSoft: "var(--moss-soft)",
  amber: "var(--amber)",
  amberSoft: "var(--amber-soft)",
  indigo: "var(--indigo)",
  indigoSoft: "var(--indigo-soft)",
  violet: "var(--violet)",
  violetSoft: "var(--violet-soft)",
  red: "var(--red)",
  redSoft: "var(--red-soft)",
  stone: "var(--stone)",
  stoneSoft: "var(--stone-soft)",
  scrim: "var(--scrim)",
  passBg: "var(--pass-bg)",
  passSurface: "var(--pass-surface)",
  passRaised: "var(--pass-raised)",
  passLine: "var(--pass-line)",
  passInk: "var(--pass-ink)",
  passInk2: "var(--pass-ink-2)",
  passFresh: "var(--pass-fresh)",
  passWarning: "var(--pass-warning)",
  passCritical: "var(--pass-critical)",
  passAllergenBg: "var(--pass-allergen-bg)",
  passAllergenInk: "var(--pass-allergen-ink)",
  passBump: "var(--pass-bump)",
} as const;

export const fontFamilies = {
  sans: '"Geist", "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  mono: '"Geist Mono", "SFMono-Regular", Consolas, monospace',
} as const;

export interface TypeToken {
  readonly size: number;
  readonly line: number;
  readonly tracking: string;
  readonly weight: number;
}

export const typography = {
  "2xs": { size: 11, line: 16, tracking: "0.02em", weight: 500 },
  xs: { size: 12, line: 16, tracking: "0.01em", weight: 500 },
  sm: { size: 13, line: 20, tracking: "0", weight: 500 },
  base: { size: 15, line: 24, tracking: "0", weight: 400 },
  md: { size: 16, line: 24, tracking: "0", weight: 500 },
  lg: { size: 18, line: 26, tracking: "-0.01em", weight: 500 },
  xl: { size: 22, line: 30, tracking: "-0.01em", weight: 600 },
  "2xl": { size: 28, line: 34, tracking: "-0.02em", weight: 600 },
  "3xl": { size: 36, line: 40, tracking: "-0.02em", weight: 600 },
  "4xl": { size: 48, line: 52, tracking: "-0.03em", weight: 600 },
  "5xl": { size: 64, line: 64, tracking: "-0.03em", weight: 600 },
} as const satisfies Record<string, TypeToken>;

export type TypeScaleName = keyof typeof typography;

export const space = {
  0: 0,
  1: 2,
  2: 4,
  3: 6,
  4: 8,
  5: 12,
  6: 16,
  7: 20,
  8: 24,
  9: 32,
  10: 40,
  11: 48,
  12: 64,
  13: 80,
} as const;

export const controlHeight = { sm: 36, web: 40, md: 44, lg: 52, xl: 56 } as const;
export type ControlSize = keyof typeof controlHeight;

export const touchTarget = { minimum: 44, primary: 56 } as const;

export const radius = {
  xs: 4,
  sm: 8,
  md: 10,
  lg: 14,
  xl: 18,
  "2xl": 24,
  full: 999,
} as const;

export const elevation = {
  "0": "none",
  "1": "0 1px 2px rgba(25,23,17,.06)",
  "2": "0 8px 24px -12px rgba(25,23,17,.24), 0 1px 2px rgba(25,23,17,.06)",
  "3": "0 24px 64px -24px rgba(25,23,17,.32), 0 1px 2px rgba(25,23,17,.06)",
} as const;

export const focusRing = {
  default: "0 0 0 2px var(--surface), 0 0 0 4px var(--accent)",
  onAccent: "0 0 0 2px var(--surface), 0 0 0 4px var(--ink)",
} as const;

export const motion = {
  instant: 0,
  fast: 120,
  base: 180,
  slow: 240,
  enter: 320,
  /** Opacity-only crossfade used when prefers-reduced-motion is active. */
  reduced: 120,
} as const;

export type MotionToken = keyof typeof motion;

export const easing = {
  standard: "cubic-bezier(.2,.8,.2,1)",
  enter: "cubic-bezier(0,.7,.2,1)",
  exit: "cubic-bezier(.4,0,1,1)",
} as const;

export const springSheet = { damping: 26, stiffness: 320, mass: 0.9 } as const;

export const zIndex = {
  base: 0,
  sticky: 10,
  dropdown: 20,
  floating: 30,
  sheet: 40,
  dialog: 50,
  command: 60,
  toast: 70,
  tooltip: 80,
} as const;

export const breakpoints = {
  sm: 390,
  md: 744,
  lg: 1024,
  xl: 1194,
  "2xl": 1366,
  web: 1280,
} as const;

export const iconSizes = [14, 16, 20, 24, 28] as const;

export const tokens = {
  color,
  palette: themes,
  font: {
    sans: "var(--font-sans)",
    mono: "var(--font-mono)",
    families: fontFamilies,
  },
  typography,
  space,
  controlHeight,
  touchTarget,
  radius,
  elevation,
  focusRing,
  motion,
  easing,
  springSheet,
  zIndex,
  breakpoints,
  iconSizes,
} as const;

export type Tokens = typeof tokens;
