import type { frCA } from "./fr-CA.js";

/** Widens the `as const` French catalog into mutable string leaves. */
export type MessageTree<T> = {
  [K in keyof T]: T[K] extends string ? string : MessageTree<T[K]>;
};

export type AppMessages = MessageTree<typeof frCA>;

type LeafKeys<T, Prefix extends string = ""> = {
  [K in keyof T & string]: T[K] extends string ? `${Prefix}${K}` : LeafKeys<T[K], `${Prefix}${K}.`>;
}[keyof T & string];

/** Dotted path union for every catalog string, e.g. `nav.dashboard`. */
export type MessageKey = LeafKeys<AppMessages>;
