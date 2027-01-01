import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  controlHeight,
  darkColors,
  easing,
  lightColors,
  motion,
  passColors,
  radius,
  typography,
  zIndex,
} from "./index.js";

const srcDir = dirname(fileURLToPath(import.meta.url));
const styles = readFileSync(join(srcDir, "styles.css"), "utf8");
const fonts = readFileSync(join(srcDir, "fonts.css"), "utf8");

function normalize(value: string): string {
  return value
    .replace(/\s+/g, "")
    .replace(/0\.(\d)/g, ".$1")
    .toLocaleLowerCase("en-CA");
}

function themeBlock(selector: string): string {
  const start = styles.indexOf(selector);
  expect(start, `missing theme selector ${selector}`).toBeGreaterThanOrEqual(0);
  const open = styles.indexOf("{", start);
  const close = styles.indexOf("\n}", open);
  return styles.slice(open + 1, close);
}

function cssVar(block: string, name: string): string {
  const match = block.match(new RegExp(`--${name}:\\s*([^;]+);`));
  if (!match) {
    throw new Error(`missing --${name}`);
  }
  return match[1]?.trim() ?? "";
}

const lightBlock = themeBlock(':root,\n[data-theme="light"]');
const darkBlock = themeBlock('[data-theme="dark"]');
const passBlock = themeBlock('[data-theme="pass"]');

const colorVars = {
  canvas: "canvas",
  canvasDeep: "canvas-deep",
  surface: "surface",
  surfaceRaised: "surface-raised",
  surfaceSunken: "surface-sunken",
  ink: "ink",
  ink2: "ink-2",
  ink3: "ink-3",
  inkInverse: "ink-inverse",
  line: "line",
  lineStrong: "line-strong",
  accent: "accent",
  accentHover: "accent-hover",
  accentPress: "accent-press",
  accentSoft: "accent-soft",
  accentInk: "accent-ink",
  moss: "moss",
  mossSoft: "moss-soft",
  amber: "amber",
  amberSoft: "amber-soft",
  indigo: "indigo",
  indigoSoft: "indigo-soft",
  violet: "violet",
  violetSoft: "violet-soft",
  red: "red",
  redSoft: "red-soft",
  stone: "stone",
  stoneSoft: "stone-soft",
  scrim: "scrim",
} as const;

const passVars = {
  bg: "pass-bg",
  surface: "pass-surface",
  raised: "pass-raised",
  line: "pass-line",
  ink: "pass-ink",
  ink2: "pass-ink-2",
  fresh: "pass-fresh",
  warning: "pass-warning",
  critical: "pass-critical",
  allergenBg: "pass-allergen-bg",
  allergenInk: "pass-allergen-ink",
  bump: "pass-bump",
} as const;

function luminance(hex: string): number {
  const value = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4]
    .map((offset) => Number.parseInt(value.slice(offset, offset + 2), 16) / 255)
    .map((channel) => (channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

function contrast(foreground: string, background: string): number {
  const first = luminance(foreground);
  const second = luminance(background);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

describe("token source of truth", () => {
  it("keeps the typed light palette in sync with the CSS theme", () => {
    for (const [name, cssName] of Object.entries(colorVars)) {
      const typed = lightColors[name as keyof typeof lightColors];
      expect(normalize(cssVar(lightBlock, cssName)), name).toBe(normalize(typed));
    }
  });

  it("keeps the typed dark palette in sync with the CSS theme", () => {
    for (const [name, cssName] of Object.entries(colorVars)) {
      const typed = darkColors[name as keyof typeof darkColors];
      expect(normalize(cssVar(darkBlock, cssName)), name).toBe(normalize(typed));
    }
  });

  it("keeps the typed Pass palette in sync with the CSS theme", () => {
    for (const [name, cssName] of Object.entries(passVars)) {
      const typed = passColors[name as keyof typeof passColors];
      expect(normalize(cssVar(passBlock, cssName)), name).toBe(normalize(typed));
    }
  });

  it("keeps the type scale in sync with CSS variables", () => {
    for (const [name, token] of Object.entries(typography)) {
      expect(Number.parseFloat(cssVar(styles, `vif-type-${name}-size`)), `${name} size`).toBe(
        token.size,
      );
      expect(Number.parseFloat(cssVar(styles, `vif-type-${name}-line`)), `${name} line`).toBe(
        token.line,
      );
      expect(cssVar(styles, `vif-type-${name}-tracking`), `${name} tracking`).toBe(token.tracking);
      expect(Number(cssVar(styles, `vif-type-${name}-weight`)), `${name} weight`).toBe(
        token.weight,
      );
    }
  });

  it("keeps controls, radii, motion, easing, and layers in sync", () => {
    for (const [name, value] of Object.entries(controlHeight)) {
      expect(Number.parseFloat(cssVar(styles, `control-${name}`)), name).toBe(value);
    }
    for (const [name, value] of Object.entries(radius)) {
      expect(Number.parseFloat(cssVar(styles, `vif-radius-${name}`)), name).toBe(value);
    }
    for (const [name, value] of Object.entries(motion)) {
      expect(Number.parseFloat(cssVar(styles, `motion-${name}`)), name).toBe(value);
    }
    for (const [name, value] of Object.entries(easing)) {
      expect(normalize(cssVar(styles, `ease-${name}`)), name).toBe(normalize(value));
    }
    for (const [name, value] of Object.entries(zIndex)) {
      expect(Number(cssVar(styles, `z-${name}`)), name).toBe(value);
    }
  });

  it("ships self-hosted Geist fonts with a French accent range and OFL license", () => {
    const faces = fonts.match(/@font-face/g) ?? [];
    expect(faces.length).toBeGreaterThanOrEqual(5);
    for (const file of [
      "geist-latin-wght-normal.woff2",
      "geist-latin-ext-wght-normal.woff2",
      "geist-mono-latin-wght-normal.woff2",
      "geist-mono-latin-ext-wght-normal.woff2",
      "OFL.txt",
    ]) {
      expect(existsSync(join(srcDir, "fonts", file)), file).toBe(true);
    }
    expect(fonts).toContain("font-display: swap");
    expect(fonts).toMatch(/unicode-range:[\s\S]*U\+0100/);
  });
});

describe("theme contrast (WCAG AA)", () => {
  it.each([
    ["light", lightColors],
    ["dark", darkColors],
  ] as const)("%s theme meets 4.5:1 for text pairs", (_name, palette) => {
    const pairs: Array<[string, string, string]> = [
      ["ink on canvas", palette.ink, palette.canvas],
      ["ink on surface", palette.ink, palette.surface],
      ["ink on raised", palette.ink, palette.surfaceRaised],
      ["ink-2 on surface", palette.ink2, palette.surface],
      ["ink-2 on sunken", palette.ink2, palette.surfaceSunken],
      ["ink-2 on canvas", palette.ink2, palette.canvas],
      ["accent on surface", palette.accent, palette.surface],
      ["accent-hover on accent-soft", palette.accentHover, palette.accentSoft],
      ["accent ink on accent", palette.accentInk, palette.accent],
      ["inverse ink on red", palette.inkInverse, palette.red],
      ["moss on moss-soft", palette.moss, palette.mossSoft],
      ["amber on amber-soft", palette.amber, palette.amberSoft],
      ["indigo on indigo-soft", palette.indigo, palette.indigoSoft],
      ["violet on violet-soft", palette.violet, palette.violetSoft],
      ["red on red-soft", palette.red, palette.redSoft],
      ["stone on stone-soft", palette.stone, palette.stoneSoft],
    ];
    for (const [label, foreground, background] of pairs) {
      expect(contrast(foreground, background), label).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each([
    ["light", lightColors],
    ["dark", darkColors],
  ] as const)("%s theme meets 3:1 for large text, UI state, and focus rings", (_name, palette) => {
    const pairs: Array<[string, string, string]> = [
      ["ink on canvas", palette.ink, palette.canvas],
      ["accent focus on surface", palette.accent, palette.surface],
      ["accent focus on canvas", palette.accent, palette.canvas],
      ["accent ink on accent", palette.accentInk, palette.accent],
      ["moss state on surface", palette.moss, palette.surface],
      ["amber state on surface", palette.amber, palette.surface],
      ["indigo state on surface", palette.indigo, palette.surface],
      ["violet state on surface", palette.violet, palette.surface],
      ["red state on surface", palette.red, palette.surface],
      ["stone state on surface", palette.stone, palette.surface],
    ];
    for (const [label, foreground, background] of pairs) {
      expect(contrast(foreground, background), label).toBeGreaterThanOrEqual(3);
    }
  });

  it("Pass (KDS) theme meets 4.5:1 for text and 3:1 for state colors on dark surfaces", () => {
    const textPairs: Array<[string, string, string]> = [
      ["ink on bg", passColors.ink, passColors.bg],
      ["ink on surface", passColors.ink, passColors.surface],
      ["ink on raised", passColors.ink, passColors.raised],
      ["ink-2 on bg", passColors.ink2, passColors.bg],
      ["ink-2 on surface", passColors.ink2, passColors.surface],
      ["ink-2 on raised", passColors.ink2, passColors.raised],
      ["warning on surface", passColors.warning, passColors.surface],
      ["critical on surface", passColors.critical, passColors.surface],
      ["allergen ink on allergen bg", passColors.allergenInk, passColors.allergenBg],
      ["ink on bump", passColors.ink, passColors.bump],
      ["ink on fresh", passColors.ink, passColors.fresh],
    ];
    for (const [label, foreground, background] of textPairs) {
      expect(contrast(foreground, background), label).toBeGreaterThanOrEqual(4.5);
    }
    const uiPairs: Array<[string, string, string]> = [
      ["warning focus on bg", passColors.warning, passColors.bg],
      ["warning focus on surface", passColors.warning, passColors.surface],
      ["critical on raised", passColors.critical, passColors.raised],
    ];
    for (const [label, foreground, background] of uiPairs) {
      expect(contrast(foreground, background), label).toBeGreaterThanOrEqual(3);
    }
  });
});
