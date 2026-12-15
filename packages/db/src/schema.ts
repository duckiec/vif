import { integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

/**
 * Infrastructure table (not tenant-scoped): records applied seed batches so
 * seed runs stay idempotent. Domain tables from PLAN section 4, including RLS
 * policies, arrive with STEP-007.
 */
export const seedState = pgTable("seed_state", {
  seedKey: text("seed_key").primaryKey(),
  version: integer("version").notNull(),
  checksum: text("checksum").notNull(),
  details: jsonb("details").$type<Record<string, unknown>>().notNull().default({}),
  appliedAt: timestamp("applied_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export type SeedState = typeof seedState.$inferSelect;
export type NewSeedState = typeof seedState.$inferInsert;
