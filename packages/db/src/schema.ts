import type { Role, SupportedLocale } from "@vif/domain";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/**
 * Infrastructure table (not tenant-scoped): records applied seed batches so
 * seed runs stay idempotent.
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

/** SaaS customer group. RLS policy: id = app.tenant_id. */
export const tenant = pgTable("tenant", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  plan: text("plan").notNull().default("pilot"),
  dataRegion: text("data_region").notNull().default("ca-central-1"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export type Tenant = typeof tenant.$inferSelect;
export type NewTenant = typeof tenant.$inferInsert;

/** Restaurant location. RLS policy: tenant_id = app.tenant_id. */
export const venue = pgTable(
  "venue",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    timezone: text("timezone").notNull().default("America/Toronto"),
    currency: text("currency").notNull().default("CAD"),
    taxProfile: jsonb("tax_profile").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (table) => [index("venue_tenant_id_idx").on(table.tenantId)],
);

export type Venue = typeof venue.$inferSelect;
export type NewVenue = typeof venue.$inferInsert;

/**
 * Global staff login identity (a person can belong to multiple tenants through
 * `membership`). Never stores plaintext passwords or exposes secrets to the
 * app role outside auth flows.
 */
export const appUser = pgTable(
  "app_user",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    name: text("name").notNull(),
    passwordHash: text("password_hash").notNull(),
    mfaEnabled: boolean("mfa_enabled").notNull().default(false),
    mfaSecret: text("mfa_secret"),
    locale: text("locale").$type<SupportedLocale>().notNull().default("fr-CA"),
    failedLoginAttempts: integer("failed_login_attempts").notNull().default(0),
    lockedUntil: timestamp("locked_until", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("app_user_email_key").on(table.email)],
);

export type AppUser = typeof appUser.$inferSelect;
export type NewAppUser = typeof appUser.$inferInsert;

/**
 * User ↔ tenant/venue role grant. `venue_id IS NULL` grants the role across
 * every venue in the tenant (used for owners/accountants). RLS policy scopes
 * rows by tenant, plus lets a user discover their own memberships by user_id.
 */
export const membership = pgTable(
  "membership",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => appUser.id, { onDelete: "cascade" }),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id").references(() => venue.id, { onDelete: "cascade" }),
    role: text("role").$type<Role>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("membership_user_id_idx").on(table.userId),
    index("membership_tenant_id_idx").on(table.tenantId),
    index("membership_venue_id_idx").on(table.venueId),
  ],
);

export type Membership = typeof membership.$inferSelect;
export type NewMembership = typeof membership.$inferInsert;

/** One-time staff invitation; only the SHA-256 token hash is stored. */
export const invite = pgTable(
  "invite",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id").references(() => venue.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    name: text("name").notNull(),
    role: text("role").$type<Role>().notNull(),
    tokenHash: text("token_hash").notNull(),
    invitedBy: text("invited_by").references(() => appUser.id, { onDelete: "set null" }),
    expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true, mode: "date" }),
    acceptedBy: text("accepted_by").references(() => appUser.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("invite_token_hash_key").on(table.tokenHash),
    index("invite_tenant_id_idx").on(table.tenantId),
  ],
);

export type Invite = typeof invite.$inferSelect;
export type NewInvite = typeof invite.$inferInsert;

/** Server-side session record backing a signed access JWT; logout revokes it. */
export const authSession = pgTable(
  "auth_session",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => appUser.id, { onDelete: "cascade" }),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true, mode: "date" }),
    ip: text("ip"),
    device: text("device"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("auth_session_user_id_idx").on(table.userId),
    index("auth_session_tenant_id_idx").on(table.tenantId),
  ],
);

export type AuthSession = typeof authSession.$inferSelect;
export type NewAuthSession = typeof authSession.$inferInsert;

/**
 * Append-only audit base. RLS scopes reads/inserts by tenant; the application
 * role receives SELECT + INSERT privileges only (no UPDATE/DELETE grant).
 */
export const auditEvent = pgTable(
  "audit_event",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id").references(() => venue.id, { onDelete: "set null" }),
    actorId: text("actor_id").references(() => appUser.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    entity: text("entity").notNull(),
    entityId: text("entity_id"),
    before: jsonb("before").$type<Record<string, unknown> | null>(),
    after: jsonb("after").$type<Record<string, unknown> | null>(),
    ip: text("ip"),
    device: text("device"),
    traceId: text("trace_id"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("audit_event_tenant_created_idx").on(table.tenantId, table.createdAt),
    index("audit_event_entity_idx").on(table.entity, table.entityId),
  ],
);

export type AuditEvent = typeof auditEvent.$inferSelect;
export type NewAuditEvent = typeof auditEvent.$inferInsert;

/**
 * Tenant/venue-scoped feature flags (PLAN §4.1). `rules` may carry venue
 * overrides: `{ "venues": { "ven_x": true } }` overrides `enabled` for that
 * venue. RLS policy: tenant_id = app.tenant_id.
 */
export const featureFlag = pgTable(
  "feature_flag",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    enabled: boolean("enabled").notNull().default(false),
    rules: jsonb("rules").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("feature_flag_tenant_key_idx").on(table.tenantId, table.key),
    index("feature_flag_tenant_id_idx").on(table.tenantId),
  ],
);

export type FeatureFlag = typeof featureFlag.$inferSelect;
export type NewFeatureFlag = typeof featureFlag.$inferInsert;
