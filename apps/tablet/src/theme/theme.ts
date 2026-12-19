import {
  type ColorName,
  radius,
  space,
  type TypeScaleName,
  touchTarget,
  typography,
} from "@vif/tokens";
import type { TextStyle } from "react-native";

/** Semantic color keys shared by light and dark palettes. */
export type TabletColors = Record<ColorName, string>;

export const spacing = space;
export const radii = radius;
export const touch = touchTarget;

export interface TypeOptions {
  weight?: TextStyle["fontWeight"];
  tabular?: boolean;
}

/**
 * Builds a React Native text style from the shared type scale. Tracking is
 * stored in em in the tokens, so it converts to points for RN.
 */
export function typeStyle(name: TypeScaleName, options: TypeOptions = {}): TextStyle {
  const token = typography[name];
  const tracking = Number.parseFloat(token.tracking);

  return {
    fontSize: token.size,
    lineHeight: token.line,
    fontWeight: options.weight ?? (String(token.weight) as TextStyle["fontWeight"]),
    letterSpacing: tracking === 0 ? 0 : tracking * token.size,
    ...(options.tabular ? { fontVariant: ["tabular-nums"] as const } : {}),
  };
}
