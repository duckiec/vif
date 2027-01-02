import type { Role, SupportedLocale } from "@vif/domain";
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigserial,
  boolean,
  index,
  integer,
  jsonb,
  check as pgCheck,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/**
 * Vif database schema (PLAN.md §4). Conventions:
 * - IDs are stable text keys (`ten_`, `ven_`, `usr_`, ...).
 * - Money is integer cents in `*_cents` columns; no floats.
 * - Timestamps are UTC `timestamptz`; venue-local rendering uses the venue timezone.
 * - Every tenant table has `tenant_id`; every venue-scoped table also has `venue_id`.
 *   RLS policies in the same migration scope all tenant tables by `app.tenant_id`.
 */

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
    slug: text("slug"),
    address: text("address"),
    timezone: text("timezone").notNull().default("America/Toronto"),
    currency: text("currency").notNull().default("CAD"),
    taxProfile: jsonb("tax_profile").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("venue_tenant_id_idx").on(table.tenantId),
    uniqueIndex("venue_slug_unique_idx").on(table.slug),
  ],
);

export type Venue = typeof venue.$inferSelect;
export type NewVenue = typeof venue.$inferInsert;

/** Billing/legal entity for a tenant. RLS policy: tenant_id = app.tenant_id. */
export const legalEntity = pgTable(
  "legal_entity",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    gstNumber: text("gst_number"),
    qstNumber: text("qst_number"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (table) => [index("legal_entity_tenant_id_idx").on(table.tenantId)],
);

export type LegalEntity = typeof legalEntity.$inferSelect;
export type NewLegalEntity = typeof legalEntity.$inferInsert;

/**
 * Global staff login identity (a person can belong to multiple tenants through
 * `membership`). Never stores plaintext passwords or exposes secrets to the
 * app role outside auth flows.
 */
export const appUser = pgTable(
  "app_user",
  {
    id: text("id").primaryKey(),
    /** Optional email; either email or username must identify the account. */
    email: text("email"),
    username: text("username"),
    name: text("name").notNull(),
    passwordHash: text("password_hash").notNull(),
    /** Hashed 6-digit manager approval PIN (never plaintext, never shared passwords). */
    approvalPinHash: text("approval_pin_hash"),
    mfaEnabled: boolean("mfa_enabled").notNull().default(false),
    mfaSecret: text("mfa_secret"),
    locale: text("locale").$type<SupportedLocale>().notNull().default("fr-CA"),
    failedLoginAttempts: integer("failed_login_attempts").notNull().default(0),
    lockedUntil: timestamp("locked_until", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("app_user_email_key").on(table.email),
    uniqueIndex("app_user_username_key").on(table.username),
  ],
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
    email: text("email"),
    username: text("username"),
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
    index("invite_tenant_username_idx").on(table.tenantId, table.username),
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

/**
 * Floor plan versions (PLAN §4.1). A venue has one published row per room and
 * may have newer draft versions (`status = 'draft'`, higher `version`) with
 * cloned sections/tables for editor tests. RLS policy: tenant_id.
 */
export const floor = pgTable(
  "floor",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    width: integer("width").notNull().default(1200),
    height: integer("height").notNull().default(800),
    version: integer("version").notNull().default(1),
    status: text("status").notNull().default("published"),
    objects: jsonb("objects").$type<ReadonlyArray<Record<string, unknown>>>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    publishedAt: timestamp("published_at", { withTimezone: true, mode: "date" }),
  },
  (table) => [
    uniqueIndex("floor_venue_name_version_idx").on(table.venueId, table.name, table.version),
    index("floor_venue_id_idx").on(table.venueId),
    index("floor_tenant_id_idx").on(table.tenantId),
    pgCheck("floor_dimensions_positive", sql`width > 0 AND height > 0`),
  ],
);

export type Floor = typeof floor.$inferSelect;
export type NewFloor = typeof floor.$inferInsert;

/** Service section within a floor (A Façade, B Arrière, C Bar/Terrasse, D Privé). */
export const section = pgTable(
  "section",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    floorId: text("floor_id")
      .notNull()
      .references(() => floor.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    color: text("color").notNull().default("stone"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("section_floor_code_idx").on(table.floorId, table.code),
    index("section_floor_id_idx").on(table.floorId),
    index("section_venue_id_idx").on(table.venueId),
  ],
);

export type Section = typeof section.$inferSelect;
export type NewSection = typeof section.$inferInsert;

/** Physical table or bar counter. RLS policy: tenant_id. */
export const table = pgTable(
  "table",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    floorId: text("floor_id")
      .notNull()
      .references(() => floor.id, { onDelete: "cascade" }),
    sectionId: text("section_id")
      .notNull()
      .references(() => section.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    seats: integer("seats").notNull(),
    shape: text("shape").notNull().default("square"),
    x: integer("x").notNull().default(0),
    y: integer("y").notNull().default(0),
    w: integer("w").notNull().default(96),
    h: integer("h").notNull().default(72),
    rotation: integer("rotation").notNull().default(0),
    joinable: boolean("joinable").notNull().default(false),
    accessible: boolean("accessible").notNull().default(false),
    status: text("status").notNull().default("available"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (tx) => [
    uniqueIndex("table_floor_label_idx").on(tx.floorId, tx.label),
    index("table_floor_id_idx").on(tx.floorId),
    index("table_section_id_idx").on(tx.sectionId),
    index("table_venue_id_idx").on(tx.venueId),
    index("table_tenant_id_idx").on(tx.tenantId),
    pgCheck("table_seats_positive", sql`seats > 0`),
    pgCheck("table_dimensions_positive", sql`w > 0 AND h > 0`),
  ],
);

export type Table = typeof table.$inferSelect;
export type NewTable = typeof table.$inferInsert;

/** Joinable table pairing (e.g. D02 ↔ D03, PAT01 ↔ PAT02). */
export const tableJoin = pgTable(
  "table_join",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    tableAId: text("table_a_id")
      .notNull()
      .references(() => table.id, { onDelete: "cascade" }),
    tableBId: text("table_b_id")
      .notNull()
      .references(() => table.id, { onDelete: "cascade" }),
    direction: text("direction").notNull().default("horizontal"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("table_join_pair_idx").on(t.tableAId, t.tableBId),
    index("table_join_venue_id_idx").on(t.venueId),
  ],
);

export type TableJoin = typeof tableJoin.$inferSelect;
export type NewTableJoin = typeof tableJoin.$inferInsert;

/** Guest profile (tenant-scoped CRM record). RLS policy: tenant_id. */
export const guest = pgTable(
  "guest",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    nameNormalized: text("name_normalized"),
    phone: text("phone"),
    phoneNormalized: text("phone_normalized"),
    email: text("email"),
    emailNormalized: text("email_normalized"),
    locale: text("locale").$type<SupportedLocale>().notNull().default("fr-CA"),
    vip: boolean("vip").notNull().default(false),
    noShowCount: integer("no_show_count").notNull().default(0),
    visits: integer("visits").notNull().default(0),
    notes: text("notes"),
    mergedIntoId: text("merged_into_id").references((): AnyPgColumn => guest.id, {
      onDelete: "set null",
    }),
    anonymizedAt: timestamp("anonymized_at", { withTimezone: true, mode: "date" }),
    deletionRequestedAt: timestamp("deletion_requested_at", {
      withTimezone: true,
      mode: "date",
    }),
    legalHold: boolean("legal_hold").notNull().default(false),
    legalHoldReason: text("legal_hold_reason"),
    legalHoldAt: timestamp("legal_hold_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true, mode: "date" }),
  },
  (t) => [
    index("guest_tenant_name_idx").on(t.tenantId, t.name),
    index("guest_tenant_name_normalized_idx").on(t.tenantId, t.nameNormalized),
    index("guest_tenant_phone_idx").on(t.tenantId, t.phone),
    index("guest_tenant_phone_normalized_idx").on(t.tenantId, t.phoneNormalized),
    index("guest_tenant_email_idx").on(t.tenantId, t.email),
    index("guest_tenant_email_normalized_idx").on(t.tenantId, t.emailNormalized),
    index("guest_tenant_vip_idx").on(t.tenantId, t.vip),
    index("guest_tenant_legal_hold_idx").on(t.tenantId, t.legalHold),
    uniqueIndex("guest_tenant_phone_normalized_unique_idx")
      .on(t.tenantId, t.phoneNormalized)
      .where(sql`phone_normalized IS NOT NULL AND deleted_at IS NULL`),
    uniqueIndex("guest_tenant_email_normalized_unique_idx")
      .on(t.tenantId, t.emailNormalized)
      .where(sql`email_normalized IS NOT NULL AND deleted_at IS NULL`),
  ],
);

export type Guest = typeof guest.$inferSelect;
export type NewGuest = typeof guest.$inferInsert;

/**
 * Time-limited structured guest data export (Law 25 / PLAN BR-G-07). Stores
 * JSON + CSV payloads behind a hashed capability token that expires in 15
 * minutes. RLS policy: tenant_id.
 */
export const guestExport = pgTable(
  "guest_export",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    guestId: text("guest_id")
      .notNull()
      .references(() => guest.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    jsonPayload: jsonb("json_payload").$type<Record<string, unknown>>().notNull(),
    csvPayload: text("csv_payload").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }).notNull(),
    createdBy: text("created_by").references(() => appUser.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("guest_export_token_hash_key").on(t.tokenHash),
    index("guest_export_guest_id_idx").on(t.guestId),
    index("guest_export_tenant_id_idx").on(t.tenantId),
    index("guest_export_expires_at_idx").on(t.expiresAt),
  ],
);

export type GuestExport = typeof guestExport.$inferSelect;
export type NewGuestExport = typeof guestExport.$inferInsert;

/** Per-channel, per-purpose consent record (CASL / Law 25). */
export const guestConsent = pgTable(
  "guest_consent",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    guestId: text("guest_id")
      .notNull()
      .references(() => guest.id, { onDelete: "cascade" }),
    channel: text("channel").notNull(),
    purpose: text("purpose").notNull().default("marketing"),
    granted: boolean("granted").notNull(),
    source: text("source").notNull().default("seed"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    index("guest_consent_guest_id_idx").on(t.guestId),
    index("guest_consent_tenant_channel_idx").on(t.tenantId, t.channel, t.purpose),
  ],
);

export type GuestConsent = typeof guestConsent.$inferSelect;
export type NewGuestConsent = typeof guestConsent.$inferInsert;

export const guestTag = pgTable(
  "guest_tag",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    guestId: text("guest_id")
      .notNull()
      .references(() => guest.id, { onDelete: "cascade" }),
    tag: text("tag").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("guest_tag_guest_tag_idx").on(t.guestId, t.tag),
    index("guest_tag_tenant_tag_idx").on(t.tenantId, t.tag),
  ],
);

export type GuestTag = typeof guestTag.$inferSelect;
export type NewGuestTag = typeof guestTag.$inferInsert;

export const guestAllergy = pgTable(
  "guest_allergy",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    guestId: text("guest_id")
      .notNull()
      .references(() => guest.id, { onDelete: "cascade" }),
    allergen: text("allergen").notNull(),
    severity: text("severity").notNull().default("moderate"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    index("guest_allergy_guest_id_idx").on(t.guestId),
    index("guest_allergy_tenant_allergen_idx").on(t.tenantId, t.allergen),
  ],
);

export type GuestAllergy = typeof guestAllergy.$inferSelect;
export type NewGuestAllergy = typeof guestAllergy.$inferInsert;

/** Kitchen station (bar, garde-manger, chaud, grill, pâtisserie, pass). */
export const station = pgTable(
  "station",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    printerId: text("printer_id"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("station_venue_name_idx").on(t.venueId, t.name),
    index("station_venue_id_idx").on(t.venueId),
  ],
);

export type Station = typeof station.$inferSelect;
export type NewStation = typeof station.$inferInsert;

/** Menu version (Dîner/Brunch/Boissons; v1 published, v2 draft support). */
export const menu = pgTable(
  "menu",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    locale: text("locale").$type<SupportedLocale>().notNull().default("fr-CA"),
    version: integer("version").notNull().default(1),
    status: text("status").notNull().default("draft"),
    publishedAt: timestamp("published_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("menu_venue_name_version_locale_idx").on(t.venueId, t.name, t.version, t.locale),
    index("menu_venue_id_idx").on(t.venueId),
  ],
);

export type Menu = typeof menu.$inferSelect;
export type NewMenu = typeof menu.$inferInsert;

export const category = pgTable(
  "category",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    menuId: text("menu_id")
      .notNull()
      .references(() => menu.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    nameEn: text("name_en"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("category_menu_name_idx").on(t.menuId, t.name),
    index("category_menu_id_idx").on(t.menuId),
  ],
);

export type Category = typeof category.$inferSelect;
export type NewCategory = typeof category.$inferInsert;

export const menuItem = pgTable(
  "menu_item",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    categoryId: text("category_id")
      .notNull()
      .references(() => category.id, { onDelete: "cascade" }),
    nameFr: text("name_fr").notNull(),
    nameEn: text("name_en").notNull(),
    descriptionFr: text("description_fr").notNull().default(""),
    descriptionEn: text("description_en").notNull().default(""),
    priceCents: integer("price_cents").notNull(),
    costCents: integer("cost_cents").notNull().default(0),
    taxClass: text("tax_class").notNull().default("prepared_food"),
    allergens: jsonb("allergens").$type<string[]>().notNull().default([]),
    dietary: jsonb("dietary").$type<string[]>().notNull().default([]),
    available: boolean("available").notNull().default(true),
    stationId: text("station_id").references(() => station.id, { onDelete: "set null" }),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true, mode: "date" }),
  },
  (t) => [
    index("menu_item_category_id_idx").on(t.categoryId),
    index("menu_item_venue_id_idx").on(t.venueId),
    index("menu_item_station_id_idx").on(t.stationId),
    index("menu_item_tenant_available_idx").on(t.tenantId, t.available),
    pgCheck("menu_item_price_cents_non_negative", sql`price_cents >= 0 AND cost_cents >= 0`),
  ],
);

export type MenuItem = typeof menuItem.$inferSelect;
export type NewMenuItem = typeof menuItem.$inferInsert;

export const modifierGroup = pgTable(
  "modifier_group",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    menuItemId: text("menu_item_id")
      .notNull()
      .references(() => menuItem.id, { onDelete: "cascade" }),
    nameFr: text("name_fr").notNull(),
    nameEn: text("name_en").notNull(),
    min: integer("min").notNull().default(0),
    max: integer("max"),
    required: boolean("required").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    index("modifier_group_menu_item_id_idx").on(t.menuItemId),
    index("modifier_group_tenant_id_idx").on(t.tenantId),
    pgCheck("modifier_group_min_non_negative", sql`"min" >= 0`),
  ],
);

export type ModifierGroup = typeof modifierGroup.$inferSelect;
export type NewModifierGroup = typeof modifierGroup.$inferInsert;

export const modifierOption = pgTable(
  "modifier_option",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    groupId: text("group_id")
      .notNull()
      .references(() => modifierGroup.id, { onDelete: "cascade" }),
    nameFr: text("name_fr").notNull(),
    nameEn: text("name_en").notNull(),
    priceDeltaCents: integer("price_delta_cents").notNull().default(0),
    allergens: jsonb("allergens").$type<string[]>().notNull().default([]),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    index("modifier_option_group_id_idx").on(t.groupId),
    index("modifier_option_tenant_id_idx").on(t.tenantId),
  ],
);

export type ModifierOption = typeof modifierOption.$inferSelect;
export type NewModifierOption = typeof modifierOption.$inferInsert;

/**
 * One seating at a table. Partial unique index enforces invariant 1: at most
 * one open session per table (AT-FLOOR-08).
 */
export const tableSession = pgTable(
  "table_session",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    tableId: text("table_id")
      .notNull()
      .references(() => table.id, { onDelete: "cascade" }),
    guestId: text("guest_id").references(() => guest.id, { onDelete: "set null" }),
    covers: integer("covers").notNull().default(1),
    serverId: text("server_id").references(() => appUser.id, { onDelete: "set null" }),
    status: text("status").notNull().default("open"),
    openedAt: timestamp("opened_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    closedAt: timestamp("closed_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("table_session_one_open_per_table_idx").on(t.tableId).where(sql`status = 'open'`),
    index("table_session_table_status_idx").on(t.tableId, t.status),
    index("table_session_venue_opened_idx").on(t.venueId, t.openedAt),
    index("table_session_tenant_id_idx").on(t.tenantId),
    pgCheck("table_session_covers_positive", sql`covers > 0`),
  ],
);

export type TableSession = typeof tableSession.$inferSelect;
export type NewTableSession = typeof tableSession.$inferInsert;

export const tableStateEvent = pgTable(
  "table_state_event",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    tableId: text("table_id")
      .notNull()
      .references(() => table.id, { onDelete: "cascade" }),
    sessionId: text("session_id").references(() => tableSession.id, { onDelete: "set null" }),
    fromState: text("from_state").notNull(),
    toState: text("to_state").notNull(),
    actorId: text("actor_id").references(() => appUser.id, { onDelete: "set null" }),
    reason: text("reason"),
    occurredAt: timestamp("occurred_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("table_state_event_table_time_idx").on(t.tableId, t.occurredAt),
    index("table_state_event_session_id_idx").on(t.sessionId),
    index("table_state_event_tenant_id_idx").on(t.tenantId),
  ],
);

export type TableStateEvent = typeof tableStateEvent.$inferSelect;
export type NewTableStateEvent = typeof tableStateEvent.$inferInsert;

export const reservation = pgTable(
  "reservation",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    guestId: text("guest_id").references(() => guest.id, { onDelete: "set null" }),
    partySize: integer("party_size").notNull(),
    startAt: timestamp("start_at", { withTimezone: true, mode: "date" }).notNull(),
    durationMin: integer("duration_min").notNull().default(105),
    status: text("status").notNull().default("confirmed"),
    source: text("source").notNull().default("phone"),
    tableId: text("table_id").references(() => table.id, { onDelete: "set null" }),
    tableIds: jsonb("table_ids").$type<string[]>().notNull().default([]),
    publicCode: text("public_code"),
    manageTokenHash: text("manage_token_hash"),
    approvedBy: text("approved_by").references(() => appUser.id, { onDelete: "set null" }),
    approvalReason: text("approval_reason"),
    overrideReason: text("override_reason"),
    depositRequired: boolean("deposit_required").notNull().default(false),
    serviceChargeBps: integer("service_charge_bps").notNull().default(0),
    notes: text("notes"),
    seatedAt: timestamp("seated_at", { withTimezone: true, mode: "date" }),
    noShowAt: timestamp("no_show_at", { withTimezone: true, mode: "date" }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true, mode: "date" }),
    cancelReason: text("cancel_reason"),
    confirmationSentAt: timestamp("confirmation_sent_at", { withTimezone: true, mode: "date" }),
    reminderSentAt: timestamp("reminder_sent_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    index("reservation_venue_start_idx").on(t.venueId, t.startAt),
    index("reservation_guest_id_idx").on(t.guestId),
    index("reservation_table_id_idx").on(t.tableId),
    index("reservation_tenant_status_idx").on(t.tenantId, t.status),
    uniqueIndex("reservation_venue_public_code_idx").on(t.venueId, t.publicCode),
    pgCheck("reservation_party_size_positive", sql`party_size > 0`),
    pgCheck("reservation_duration_positive", sql`duration_min > 0`),
    pgCheck(
      "reservation_service_charge_bps_range",
      sql`service_charge_bps >= 0 AND service_charge_bps <= 10000`,
    ),
  ],
);

export type Reservation = typeof reservation.$inferSelect;
export type NewReservation = typeof reservation.$inferInsert;

/** Manager-configured reservation pacing ceiling for a venue/service window. RLS policy: tenant_id. */
export const reservationPacingRule = pgTable(
  "reservation_pacing_rule",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    dayOfWeek: integer("day_of_week"),
    service: text("service").notNull().default("dinner"),
    startMinute: integer("start_minute").notNull().default(1020),
    endMinute: integer("end_minute").notNull().default(1320),
    slotMinutes: integer("slot_minutes").notNull().default(15),
    maxCovers: integer("max_covers").notNull().default(16),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    index("reservation_pacing_rule_venue_idx").on(t.venueId, t.dayOfWeek, t.service),
    pgCheck(
      "reservation_pacing_rule_day_range",
      sql`day_of_week IS NULL OR (day_of_week >= 0 AND day_of_week <= 6)`,
    ),
    pgCheck(
      "reservation_pacing_rule_minutes_range",
      sql`start_minute >= 0 AND end_minute <= 1440 AND start_minute < end_minute`,
    ),
    pgCheck("reservation_pacing_rule_slot_positive", sql`slot_minutes > 0`),
    pgCheck("reservation_pacing_rule_max_covers_positive", sql`max_covers > 0`),
  ],
);

export type ReservationPacingRule = typeof reservationPacingRule.$inferSelect;
export type NewReservationPacingRule = typeof reservationPacingRule.$inferInsert;

export const waitlistEntry = pgTable(
  "waitlist_entry",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    guestId: text("guest_id").references(() => guest.id, { onDelete: "set null" }),
    partySize: integer("party_size").notNull(),
    quotedMin: integer("quoted_min").notNull(),
    quotedMax: integer("quoted_max").notNull(),
    status: text("status").notNull().default("waiting"),
    notes: text("notes"),
    actualWaitMin: integer("actual_wait_min"),
    calledAt: timestamp("called_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    seatedAt: timestamp("seated_at", { withTimezone: true, mode: "date" }),
  },
  (t) => [
    index("waitlist_entry_venue_status_idx").on(t.venueId, t.status, t.createdAt),
    index("waitlist_entry_guest_id_idx").on(t.guestId),
    pgCheck("waitlist_entry_party_size_positive", sql`party_size > 0`),
    pgCheck("waitlist_entry_quote_range", sql`quoted_min > 0 AND quoted_max >= quoted_min`),
    pgCheck(
      "waitlist_entry_actual_wait_non_negative",
      sql`actual_wait_min IS NULL OR actual_wait_min >= 0`,
    ),
  ],
);

export type WaitlistEntry = typeof waitlistEntry.$inferSelect;
export type NewWaitlistEntry = typeof waitlistEntry.$inferInsert;

/** Order header; every order belongs to exactly one session and one check. */
export const order = pgTable(
  "order",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    tableSessionId: text("table_session_id")
      .notNull()
      .references(() => tableSession.id, { onDelete: "cascade" }),
    serverId: text("server_id").references(() => appUser.id, { onDelete: "set null" }),
    status: text("status").notNull().default("open"),
    channel: text("channel").notNull().default("dine_in"),
    openedAt: timestamp("opened_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    closedAt: timestamp("closed_at", { withTimezone: true, mode: "date" }),
  },
  (t) => [
    index("order_table_session_id_idx").on(t.tableSessionId),
    index("order_venue_opened_idx").on(t.venueId, t.openedAt),
    index("order_server_id_idx").on(t.serverId),
    index("order_tenant_status_idx").on(t.tenantId, t.status),
  ],
);

export type Order = typeof order.$inferSelect;
export type NewOrder = typeof order.$inferInsert;

/**
 * One accepted ordering send batch (a cart fired to the kitchen). The unique
 * `(venue_id, idempotency_key)` index plus the canonical request hash make
 * retries return the original order without duplicating items and reject a
 * different body reusing the same key (AT-ORD-04/05).
 */
export const orderSend = pgTable(
  "order_send",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    orderId: text("order_id")
      .notNull()
      .references(() => order.id, { onDelete: "cascade" }),
    tableSessionId: text("table_session_id")
      .notNull()
      .references(() => tableSession.id, { onDelete: "cascade" }),
    actorId: text("actor_id").references(() => appUser.id, { onDelete: "set null" }),
    idempotencyKey: text("idempotency_key").notNull(),
    requestHash: text("request_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("order_send_venue_idempotency_idx").on(t.venueId, t.idempotencyKey),
    index("order_send_order_id_idx").on(t.orderId),
    index("order_send_table_session_id_idx").on(t.tableSessionId),
  ],
);

export type OrderSend = typeof orderSend.$inferSelect;
export type NewOrderSend = typeof orderSend.$inferInsert;

export const orderItem = pgTable(
  "order_item",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    orderId: text("order_id")
      .notNull()
      .references(() => order.id, { onDelete: "cascade" }),
    orderSendId: text("order_send_id").references(() => orderSend.id, { onDelete: "set null" }),
    menuItemId: text("menu_item_id")
      .notNull()
      .references(() => menuItem.id, { onDelete: "restrict" }),
    seat: integer("seat"),
    course: text("course").notNull().default("main"),
    qty: integer("qty").notNull().default(1),
    status: text("status").notNull().default("sent"),
    notes: text("notes"),
    priceCents: integer("price_cents").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    index("order_item_order_id_idx").on(t.orderId),
    index("order_item_order_send_id_idx").on(t.orderSendId),
    index("order_item_menu_item_id_idx").on(t.menuItemId),
    index("order_item_venue_id_idx").on(t.venueId),
    pgCheck("order_item_qty_positive", sql`qty > 0`),
    pgCheck("order_item_price_cents_non_negative", sql`price_cents >= 0`),
  ],
);

export type OrderItem = typeof orderItem.$inferSelect;
export type NewOrderItem = typeof orderItem.$inferInsert;

export const orderItemModifier = pgTable(
  "order_item_modifier",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    orderItemId: text("order_item_id")
      .notNull()
      .references(() => orderItem.id, { onDelete: "cascade" }),
    modifierOptionId: text("modifier_option_id")
      .notNull()
      .references(() => modifierOption.id, { onDelete: "restrict" }),
    priceDeltaCents: integer("price_delta_cents").notNull().default(0),
  },
  (t) => [index("order_item_modifier_item_id_idx").on(t.orderItemId)],
);

export type OrderItemModifier = typeof orderItemModifier.$inferSelect;
export type NewOrderItemModifier = typeof orderItemModifier.$inferInsert;

/**
 * Check totals follow PLAN invariants 3:
 * total_cents = subtotal_cents - discount_cents + tax_cents + service_charge_cents,
 * tax_cents = gst_cents + qst_cents, and tips stay separate. Enforced by CHECK
 * constraints; payment balance is enforced by repository `closeCheck`.
 */
export const check = pgTable(
  "check",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    orderId: text("order_id")
      .notNull()
      .references(() => order.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("open"),
    subtotalCents: integer("subtotal_cents").notNull().default(0),
    discountCents: integer("discount_cents").notNull().default(0),
    gstCents: integer("gst_cents").notNull().default(0),
    qstCents: integer("qst_cents").notNull().default(0),
    taxCents: integer("tax_cents").notNull().default(0),
    serviceChargeCents: integer("service_charge_cents").notNull().default(0),
    tipCents: integer("tip_cents").notNull().default(0),
    totalCents: integer("total_cents").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    closedAt: timestamp("closed_at", { withTimezone: true, mode: "date" }),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("check_order_id_key").on(t.orderId),
    index("check_venue_created_idx").on(t.venueId, t.createdAt),
    index("check_tenant_status_idx").on(t.tenantId, t.status),
    pgCheck(
      "check_total_formula",
      sql`total_cents = subtotal_cents - discount_cents + tax_cents + service_charge_cents`,
    ),
    pgCheck("check_tax_split", sql`tax_cents = gst_cents + qst_cents`),
    pgCheck(
      "check_amounts_non_negative",
      sql`subtotal_cents >= 0 AND discount_cents >= 0 AND gst_cents >= 0 AND qst_cents >= 0 AND tax_cents >= 0 AND service_charge_cents >= 0 AND tip_cents >= 0 AND total_cents >= 0`,
    ),
  ],
);

export type Check = typeof check.$inferSelect;
export type NewCheck = typeof check.$inferInsert;

export const checkSplit = pgTable(
  "check_split",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    checkId: text("check_id")
      .notNull()
      .references(() => check.id, { onDelete: "cascade" }),
    seat: integer("seat"),
    amountCents: integer("amount_cents").notNull(),
    status: text("status").notNull().default("open"),
    kind: text("kind").notNull().default("amount"),
    label: text("label"),
    subtotalCents: integer("subtotal_cents").notNull().default(0),
    discountCents: integer("discount_cents").notNull().default(0),
    gstCents: integer("gst_cents").notNull().default(0),
    qstCents: integer("qst_cents").notNull().default(0),
    taxCents: integer("tax_cents").notNull().default(0),
    serviceChargeCents: integer("service_charge_cents").notNull().default(0),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    index("check_split_check_id_idx").on(t.checkId),
    index("check_split_check_status_idx").on(t.checkId, t.status),
    pgCheck("check_split_amount_non_negative", sql`amount_cents >= 0`),
    pgCheck(
      "check_split_breakdown_non_negative",
      sql`subtotal_cents >= 0 AND discount_cents >= 0 AND gst_cents >= 0 AND qst_cents >= 0 AND tax_cents >= 0 AND service_charge_cents >= 0`,
    ),
  ],
);

export type CheckSplit = typeof checkSplit.$inferSelect;
export type NewCheckSplit = typeof checkSplit.$inferInsert;

export const payment = pgTable(
  "payment",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    checkId: text("check_id")
      .notNull()
      .references(() => check.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    providerRef: text("provider_ref"),
    amountCents: integer("amount_cents").notNull(),
    tipCents: integer("tip_cents").notNull().default(0),
    status: text("status").notNull().default("approved"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    index("payment_check_id_idx").on(t.checkId),
    index("payment_venue_created_idx").on(t.venueId, t.createdAt),
    pgCheck("payment_amounts_non_negative", sql`amount_cents >= 0 AND tip_cents >= 0`),
  ],
);

export type Payment = typeof payment.$inferSelect;
export type NewPayment = typeof payment.$inferInsert;

/**
 * Paired Moneris terminals (STEP-023). Only terminal identity, labels, health,
 * and sandbox simulator behavior are stored — never card data or secrets.
 */
export const paymentTerminal = pgTable(
  "payment_terminal",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    provider: text("provider").notNull().default("moneris"),
    terminalId: text("terminal_id").notNull(),
    label: text("label").notNull(),
    status: text("status").notNull().default("paired"),
    health: text("health").notNull().default("unknown"),
    sandboxOutcome: text("sandbox_outcome").notNull().default("approved"),
    lastHealthCheckAt: timestamp("last_health_check_at", { withTimezone: true, mode: "date" }),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true, mode: "date" }),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("payment_terminal_venue_terminal_idx").on(t.venueId, t.provider, t.terminalId),
    index("payment_terminal_tenant_id_idx").on(t.tenantId),
    index("payment_terminal_venue_status_idx").on(t.venueId, t.status, t.health),
    pgCheck("payment_terminal_status_valid", sql`status in ('paired', 'unpaired')`),
    pgCheck(
      "payment_terminal_health_valid",
      sql`health in ('healthy', 'degraded', 'offline', 'unknown')`,
    ),
    pgCheck(
      "payment_terminal_sandbox_outcome_valid",
      sql`sandbox_outcome in ('approved', 'declined', 'timeout', 'offline')`,
    ),
  ],
);

export type PaymentTerminal = typeof paymentTerminal.$inferSelect;
export type NewPaymentTerminal = typeof paymentTerminal.$inferInsert;

/**
 * Idempotent card-present payment requests to Moneris (BR-P-02/BR-P-11).
 * Only provider references, authorization codes, and non-card metadata are
 * stored; no PAN, expiry, CVV, or track data columns exist.
 */
export const paymentIntent = pgTable(
  "payment_intent",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    checkId: text("check_id")
      .notNull()
      .references(() => check.id, { onDelete: "cascade" }),
    provider: text("provider").notNull().default("moneris"),
    terminalId: text("terminal_id"),
    idempotencyKey: text("idempotency_key").notNull(),
    requestHash: text("request_hash").notNull(),
    amountCents: integer("amount_cents").notNull(),
    tipCents: integer("tip_cents").notNull().default(0),
    status: text("status").notNull().default("sent"),
    providerRef: text("provider_ref"),
    authCode: text("auth_code"),
    failureCode: text("failure_code"),
    failureMessage: text("failure_message"),
    manualReference: text("manual_reference"),
    paymentId: text("payment_id").references(() => payment.id, { onDelete: "set null" }),
    statusHistory: jsonb("status_history")
      .$type<Array<Record<string, unknown>>>()
      .notNull()
      .default([]),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    completedAt: timestamp("completed_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("payment_intent_venue_idempotency_idx").on(t.venueId, t.provider, t.idempotencyKey),
    index("payment_intent_check_id_idx").on(t.checkId),
    index("payment_intent_venue_status_idx").on(t.venueId, t.provider, t.status),
    index("payment_intent_provider_ref_idx").on(t.venueId, t.provider, t.providerRef),
    index("payment_intent_tenant_id_idx").on(t.tenantId),
    pgCheck("payment_intent_amounts_valid", sql`amount_cents > 0 AND tip_cents >= 0`),
    pgCheck(
      "payment_intent_status_valid",
      sql`status in ('pending', 'sent', 'waiting', 'approved', 'declined', 'timeout', 'queued_offline', 'failed')`,
    ),
  ],
);

export type PaymentIntent = typeof paymentIntent.$inferSelect;
export type NewPaymentIntent = typeof paymentIntent.$inferInsert;

/** Moneris approved refunds with manager reason/approval trail. */
export const paymentRefund = pgTable(
  "payment_refund",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    paymentId: text("payment_id")
      .notNull()
      .references(() => payment.id, { onDelete: "cascade" }),
    checkId: text("check_id")
      .notNull()
      .references(() => check.id, { onDelete: "cascade" }),
    provider: text("provider").notNull().default("moneris"),
    providerRef: text("provider_ref").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    requestHash: text("request_hash").notNull(),
    amountCents: integer("amount_cents").notNull(),
    tipCents: integer("tip_cents").notNull().default(0),
    reason: text("reason").notNull(),
    status: text("status").notNull().default("approved"),
    authCode: text("auth_code"),
    requestedBy: text("requested_by").references(() => appUser.id, { onDelete: "set null" }),
    approvedBy: text("approved_by").references(() => appUser.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("payment_refund_venue_idempotency_idx").on(t.venueId, t.provider, t.idempotencyKey),
    uniqueIndex("payment_refund_provider_ref_idx").on(t.venueId, t.provider, t.providerRef),
    index("payment_refund_payment_id_idx").on(t.paymentId),
    index("payment_refund_venue_created_idx").on(t.venueId, t.createdAt),
    index("payment_refund_tenant_id_idx").on(t.tenantId),
    pgCheck(
      "payment_refund_amounts_valid",
      sql`amount_cents > 0 AND tip_cents >= 0 AND tip_cents <= amount_cents`,
    ),
    pgCheck("payment_refund_status_valid", sql`status in ('approved', 'declined', 'failed')`),
  ],
);

export type PaymentRefund = typeof paymentRefund.$inferSelect;
export type NewPaymentRefund = typeof paymentRefund.$inferInsert;

/**
 * Daily Moneris settlement batch readback reconciled against Vif card payments
 * and, when available, the POS sales readback (AT-PAY-15/BR-P-07).
 */
export const paymentSettlement = pgTable(
  "payment_settlement",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    provider: text("provider").notNull().default("moneris"),
    businessDate: text("business_date").notNull(),
    batchRef: text("batch_ref").notNull(),
    status: text("status").notNull(),
    remoteGrossCents: integer("remote_gross_cents").notNull(),
    remoteRefundCents: integer("remote_refund_cents").notNull(),
    remoteNetCents: integer("remote_net_cents").notNull(),
    remoteTipsCents: integer("remote_tips_cents").notNull().default(0),
    localGrossCents: integer("local_gross_cents").notNull(),
    localRefundCents: integer("local_refund_cents").notNull(),
    localNetCents: integer("local_net_cents").notNull(),
    localTipsCents: integer("local_tips_cents").notNull().default(0),
    posSalesCents: integer("pos_sales_cents"),
    varianceCents: integer("variance_cents").notNull(),
    toleranceCents: integer("tolerance_cents").notNull().default(1),
    discrepancies: jsonb("discrepancies")
      .$type<Array<Record<string, unknown>>>()
      .notNull()
      .default([]),
    readbackAt: timestamp("readback_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("payment_settlement_venue_date_idx").on(t.venueId, t.provider, t.businessDate),
    index("payment_settlement_tenant_id_idx").on(t.tenantId),
    pgCheck("payment_settlement_status_valid", sql`status in ('matched', 'discrepancy')`),
    pgCheck(
      "payment_settlement_amounts_valid",
      sql`remote_gross_cents >= 0 AND remote_refund_cents >= 0 AND remote_net_cents >= 0 AND remote_tips_cents >= 0 AND local_gross_cents >= 0 AND local_refund_cents >= 0 AND local_net_cents >= 0 AND local_tips_cents >= 0 AND (pos_sales_cents IS NULL OR pos_sales_cents >= 0) AND tolerance_cents >= 0`,
    ),
  ],
);

export type PaymentSettlement = typeof paymentSettlement.$inferSelect;
export type NewPaymentSettlement = typeof paymentSettlement.$inferInsert;

export const discount = pgTable(
  "discount",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    checkId: text("check_id")
      .notNull()
      .references(() => check.id, { onDelete: "cascade" }),
    type: text("type").notNull().default("discount"),
    amountCents: integer("amount_cents").notNull(),
    reason: text("reason").notNull(),
    approvedBy: text("approved_by").references(() => appUser.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    index("discount_check_id_idx").on(t.checkId),
    index("discount_tenant_type_idx").on(t.tenantId, t.type),
    pgCheck("discount_amount_non_negative", sql`amount_cents >= 0`),
  ],
);

export type Discount = typeof discount.$inferSelect;
export type NewDiscount = typeof discount.$inferInsert;

export const voidLog = pgTable(
  "void_log",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    orderItemId: text("order_item_id")
      .notNull()
      .references(() => orderItem.id, { onDelete: "cascade" }),
    reason: text("reason").notNull(),
    actorId: text("actor_id").references(() => appUser.id, { onDelete: "set null" }),
    approvedBy: text("approved_by").references(() => appUser.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    index("void_log_order_item_id_idx").on(t.orderItemId),
    index("void_log_venue_created_idx").on(t.venueId, t.createdAt),
  ],
);

export type VoidLog = typeof voidLog.$inferSelect;
export type NewVoidLog = typeof voidLog.$inferInsert;

export const kdsTicket = pgTable(
  "kds_ticket",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    orderId: text("order_id")
      .notNull()
      .references(() => order.id, { onDelete: "cascade" }),
    station: text("station").notNull(),
    course: text("course").notNull(),
    status: text("status").notNull().default("fired"),
    firedAt: timestamp("fired_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    bumpedAt: timestamp("bumped_at", { withTimezone: true, mode: "date" }),
  },
  (t) => [
    index("kds_ticket_venue_status_idx").on(t.venueId, t.status, t.firedAt),
    index("kds_ticket_order_id_idx").on(t.orderId),
  ],
);

export type KdsTicket = typeof kdsTicket.$inferSelect;
export type NewKdsTicket = typeof kdsTicket.$inferInsert;

export const kdsTicketItem = pgTable(
  "kds_ticket_item",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    ticketId: text("ticket_id")
      .notNull()
      .references(() => kdsTicket.id, { onDelete: "cascade" }),
    orderItemId: text("order_item_id")
      .notNull()
      .references(() => orderItem.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("fired"),
    notes: text("notes"),
  },
  (t) => [
    index("kds_ticket_item_ticket_id_idx").on(t.ticketId),
    index("kds_ticket_item_order_item_id_idx").on(t.orderItemId),
  ],
);

export type KdsTicketItem = typeof kdsTicketItem.$inferSelect;
export type NewKdsTicketItem = typeof kdsTicketItem.$inferInsert;

/**
 * 86 events (PLAN.md §6.7). Each mark action owns a `batch_id`: an item-level
 * 86 has one row, while an ingredient-level 86 expands to one row per
 * dependent menu item sharing the batch. `ended_at` is the restore timestamp;
 * QR, ordering, and KDS read active rows (`ended_at is null`) directly.
 */
export const item86 = pgTable(
  "item_86",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    menuItemId: text("menu_item_id")
      .notNull()
      .references(() => menuItem.id, { onDelete: "cascade" }),
    reason: text("reason").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    endedAt: timestamp("ended_at", { withTimezone: true, mode: "date" }),
    actorId: text("actor_id").references(() => appUser.id, { onDelete: "set null" }),
    /** Groups all rows created by one mark action (client request id for offline runs). */
    batchId: text("batch_id"),
    scope: text("scope").$type<"item" | "ingredient">().notNull().default("item"),
    ingredientKey: text("ingredient_key"),
    note: text("note"),
    source: text("source").notNull().default("cloud"),
    restoreNote: text("restore_note"),
    restoredBy: text("restored_by").references(() => appUser.id, { onDelete: "set null" }),
  },
  (t) => [
    index("item_86_venue_time_idx").on(t.venueId, t.startedAt),
    index("item_86_menu_item_id_idx").on(t.menuItemId),
    index("item_86_batch_id_idx").on(t.batchId),
    index("item_86_venue_active_idx").on(t.venueId, t.endedAt),
    pgCheck("item_86_scope_valid", sql`scope in ('item', 'ingredient')`),
  ],
);

export type Item86 = typeof item86.$inferSelect;
export type NewItem86 = typeof item86.$inferInsert;

/**
 * Per-channel propagation status for an 86 batch (DESIGN.md 9.11): Cuisine,
 * Commandes, Menu QR, POS, Livraison (V1). Failed POS acknowledgements remain
 * queryable as the retry queue until a retry succeeds.
 */
export const item86Propagation = pgTable(
  "item_86_propagation",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    batchId: text("batch_id").notNull(),
    channel: text("channel").notNull(),
    action: text("action").notNull().default("mark"),
    status: text("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    externalRef: text("external_ref"),
    acknowledgedAt: timestamp("acknowledged_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("item_86_propagation_batch_action_channel_idx").on(t.batchId, t.action, t.channel),
    index("item_86_propagation_venue_status_idx").on(t.venueId, t.status),
    index("item_86_propagation_tenant_id_idx").on(t.tenantId),
    pgCheck(
      "item_86_propagation_channel_valid",
      sql`channel in ('kitchen', 'ordering', 'qr', 'pos', 'delivery')`,
    ),
    pgCheck("item_86_propagation_action_valid", sql`action in ('mark', 'restore')`),
    pgCheck("item_86_propagation_status_valid", sql`status in ('pending', 'done', 'failed')`),
    pgCheck("item_86_propagation_attempts_non_negative", sql`attempts >= 0`),
  ],
);

export type Item86Propagation = typeof item86Propagation.$inferSelect;
export type NewItem86Propagation = typeof item86Propagation.$inferInsert;

/** Ingredient catalog used for ingredient-level 86 (BR-86-05). */
export const ingredient = pgTable(
  "ingredient",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    nameFr: text("name_fr").notNull(),
    nameEn: text("name_en").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("ingredient_venue_key_idx").on(t.venueId, t.key),
    index("ingredient_tenant_id_idx").on(t.tenantId),
  ],
);

export type Ingredient = typeof ingredient.$inferSelect;
export type NewIngredient = typeof ingredient.$inferInsert;

/** Recipe dependency: which ingredients a menu item depends on. */
export const menuItemIngredient = pgTable(
  "menu_item_ingredient",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    menuItemId: text("menu_item_id")
      .notNull()
      .references(() => menuItem.id, { onDelete: "cascade" }),
    ingredientId: text("ingredient_id")
      .notNull()
      .references(() => ingredient.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("menu_item_ingredient_unique_idx").on(t.menuItemId, t.ingredientId),
    index("menu_item_ingredient_ingredient_id_idx").on(t.ingredientId),
    index("menu_item_ingredient_tenant_id_idx").on(t.tenantId),
  ],
);

export type MenuItemIngredient = typeof menuItemIngredient.$inferSelect;
export type NewMenuItemIngredient = typeof menuItemIngredient.$inferInsert;

export const shift = pgTable(
  "shift",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true, mode: "date" }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true, mode: "date" }).notNull(),
  },
  (t) => [index("shift_venue_start_idx").on(t.venueId, t.startsAt)],
);

export type Shift = typeof shift.$inferSelect;
export type NewShift = typeof shift.$inferInsert;

export const sectionAssignment = pgTable(
  "section_assignment",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    shiftId: text("shift_id")
      .notNull()
      .references(() => shift.id, { onDelete: "cascade" }),
    sectionId: text("section_id")
      .notNull()
      .references(() => section.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => appUser.id, { onDelete: "cascade" }),
  },
  (t) => [
    uniqueIndex("section_assignment_unique_idx").on(t.shiftId, t.sectionId, t.userId),
    index("section_assignment_shift_id_idx").on(t.shiftId),
  ],
);

export type SectionAssignment = typeof sectionAssignment.$inferSelect;
export type NewSectionAssignment = typeof sectionAssignment.$inferInsert;

export const integrationConnection = pgTable(
  "integration_connection",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    status: text("status").notNull().default("disconnected"),
    credentialsRef: text("credentials_ref"),
    lastSyncAt: timestamp("last_sync_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("integration_connection_venue_provider_idx").on(t.venueId, t.provider),
    index("integration_connection_tenant_id_idx").on(t.tenantId),
  ],
);

export type IntegrationConnection = typeof integrationConnection.$inferSelect;
export type NewIntegrationConnection = typeof integrationConnection.$inferInsert;

export const externalOrder = pgTable(
  "external_order",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    externalId: text("external_id").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    status: text("status").notNull().default("received"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("external_order_provider_external_idx").on(t.venueId, t.provider, t.externalId),
    index("external_order_tenant_id_idx").on(t.tenantId),
  ],
);

export type ExternalOrder = typeof externalOrder.$inferSelect;
export type NewExternalOrder = typeof externalOrder.$inferInsert;

/**
 * Encrypted OAuth token material for an integration connection (STEP-022).
 * `token_ciphertext` is AES-256-GCM ciphertext; no plaintext tokens are stored
 * and the connection's `credentials_ref` only points at this row.
 */
export const integrationOauthToken = pgTable(
  "integration_oauth_token",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    connectionId: text("connection_id")
      .notNull()
      .references(() => integrationConnection.id, { onDelete: "cascade" }),
    tokenCiphertext: text("token_ciphertext").notNull(),
    keyVersion: text("key_version").notNull().default("v1"),
    scopes: text("scopes").notNull().default(""),
    accessExpiresAt: timestamp("access_expires_at", { withTimezone: true, mode: "date" }),
    refreshExpiresAt: timestamp("refresh_expires_at", { withTimezone: true, mode: "date" }),
    refreshedAt: timestamp("refreshed_at", { withTimezone: true, mode: "date" }),
    revokedAt: timestamp("revoked_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("integration_oauth_token_connection_idx").on(t.connectionId),
    uniqueIndex("integration_oauth_token_venue_provider_idx").on(t.venueId, t.provider),
    index("integration_oauth_token_tenant_id_idx").on(t.tenantId),
  ],
);

export type IntegrationOauthToken = typeof integrationOauthToken.$inferSelect;
export type NewIntegrationOauthToken = typeof integrationOauthToken.$inferInsert;

/**
 * Local-to-external entity id map (menu categories, items, modifiers, tables,
 * orders, checks). Both sides are unique per venue/provider/entity type so
 * external ids stay deduplicated per provider (BR-I-04).
 */
export const integrationEntityMap = pgTable(
  "integration_entity_map",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    entityType: text("entity_type").notNull(),
    localId: text("local_id").notNull(),
    externalId: text("external_id").notNull(),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("integration_entity_map_local_idx").on(
      t.venueId,
      t.provider,
      t.entityType,
      t.localId,
    ),
    uniqueIndex("integration_entity_map_external_idx").on(
      t.venueId,
      t.provider,
      t.entityType,
      t.externalId,
    ),
    index("integration_entity_map_tenant_id_idx").on(t.tenantId),
    pgCheck(
      "integration_entity_map_type_valid",
      sql`entity_type in ('category', 'menu_item', 'modifier_group', 'modifier_option', 'table', 'order', 'check')`,
    ),
  ],
);

export type IntegrationEntityMap = typeof integrationEntityMap.$inferSelect;
export type NewIntegrationEntityMap = typeof integrationEntityMap.$inferInsert;

/**
 * Durable integration job queue with exponential retry and DLQ bookkeeping
 * (BR-I-03). Jobs are scoped per venue/provider with a unique idempotency key.
 */
export const integrationJob = pgTable(
  "integration_job",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    jobType: text("job_type").notNull(),
    aggregateType: text("aggregate_type").notNull(),
    aggregateId: text("aggregate_id").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    status: text("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(6),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    lastError: text("last_error"),
    result: jsonb("result").$type<Record<string, unknown> | null>(),
    externalRef: text("external_ref"),
    completedAt: timestamp("completed_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("integration_job_idempotency_idx").on(t.venueId, t.provider, t.idempotencyKey),
    index("integration_job_venue_status_idx").on(t.venueId, t.provider, t.status),
    index("integration_job_due_idx").on(t.status, t.nextAttemptAt),
    index("integration_job_tenant_id_idx").on(t.tenantId),
    pgCheck(
      "integration_job_status_valid",
      sql`status in ('pending', 'processing', 'succeeded', 'failed', 'dlq')`,
    ),
    pgCheck("integration_job_attempts_non_negative", sql`attempts >= 0`),
    pgCheck("integration_job_max_attempts_positive", sql`max_attempts > 0`),
  ],
);

export type IntegrationJob = typeof integrationJob.$inferSelect;
export type NewIntegrationJob = typeof integrationJob.$inferInsert;

/**
 * Persisted daily sales readback reconciliation (AT-INT-05). Variance is
 * stored in basis points as an integer (no floating-point money/rates) and
 * within 1% means <= 100 bps.
 */
export const integrationSalesReconciliation = pgTable(
  "integration_sales_reconciliation",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    businessDate: text("business_date").notNull(),
    status: text("status").notNull(),
    localNetCents: integer("local_net_cents").notNull(),
    remoteNetCents: integer("remote_net_cents").notNull(),
    localTaxCents: integer("local_tax_cents").notNull(),
    remoteTaxCents: integer("remote_tax_cents").notNull(),
    localTipsCents: integer("local_tips_cents").notNull(),
    remoteTipsCents: integer("remote_tips_cents").notNull(),
    localTotalCents: integer("local_total_cents").notNull(),
    remoteTotalCents: integer("remote_total_cents").notNull(),
    varianceBps: integer("variance_bps").notNull(),
    toleranceBps: integer("tolerance_bps").notNull().default(100),
    discrepancies: jsonb("discrepancies")
      .$type<Array<Record<string, unknown>>>()
      .notNull()
      .default([]),
    readbackAt: timestamp("readback_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("integration_sales_reconciliation_date_idx").on(
      t.venueId,
      t.provider,
      t.businessDate,
    ),
    index("integration_sales_reconciliation_tenant_id_idx").on(t.tenantId),
    pgCheck(
      "integration_sales_reconciliation_status_valid",
      sql`status in ('matched', 'discrepancy')`,
    ),
    pgCheck(
      "integration_sales_reconciliation_amounts_non_negative",
      sql`local_net_cents >= 0 AND remote_net_cents >= 0 AND local_tax_cents >= 0 AND remote_tax_cents >= 0 AND local_tips_cents >= 0 AND remote_tips_cents >= 0 AND local_total_cents >= 0 AND remote_total_cents >= 0 AND variance_bps >= 0 AND tolerance_bps >= 0`,
    ),
  ],
);

export type IntegrationSalesReconciliation = typeof integrationSalesReconciliation.$inferSelect;
export type NewIntegrationSalesReconciliation = typeof integrationSalesReconciliation.$inferInsert;

export const syncOutbox = pgTable(
  "sync_outbox",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    aggregateType: text("aggregate_type").notNull(),
    aggregateId: text("aggregate_id").notNull(),
    eventType: text("event_type").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    payloadHash: text("payload_hash").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    status: text("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    /** `server` event rows, `client` offline device replay rows, or `worker` jobs. */
    origin: text("origin").notNull().default("server"),
    deviceId: text("device_id"),
    response: jsonb("response").$type<Record<string, unknown> | null>(),
    maxAttempts: integer("max_attempts").notNull().default(6),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    syncedAt: timestamp("synced_at", { withTimezone: true, mode: "date" }),
    deadLetteredAt: timestamp("dead_lettered_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("sync_outbox_venue_idempotency_idx").on(t.venueId, t.idempotencyKey),
    index("sync_outbox_venue_status_idx").on(t.venueId, t.status),
    index("sync_outbox_status_next_attempt_idx").on(t.status, t.nextAttemptAt),
    pgCheck("sync_outbox_max_attempts_positive", sql`max_attempts > 0`),
  ],
);

export type SyncOutbox = typeof syncOutbox.$inferSelect;
export type NewSyncOutbox = typeof syncOutbox.$inferInsert;

export const syncConflict = pgTable(
  "sync_conflict",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    entity: text("entity").notNull(),
    entityId: text("entity_id"),
    aggregateType: text("aggregate_type"),
    idempotencyKey: text("idempotency_key"),
    localValue: jsonb("local_value").$type<Record<string, unknown>>().notNull().default({}),
    remoteValue: jsonb("remote_value").$type<Record<string, unknown>>().notNull().default({}),
    details: jsonb("details").$type<Record<string, unknown>>().notNull().default({}),
    resolution: text("resolution"),
    resolutionNote: text("resolution_note"),
    resolvedBy: text("resolved_by").references(() => appUser.id, { onDelete: "set null" }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    index("sync_conflict_venue_time_idx").on(t.venueId, t.createdAt),
    index("sync_conflict_venue_resolution_idx").on(t.venueId, t.resolution),
    index("sync_conflict_tenant_id_idx").on(t.tenantId),
  ],
);

export type SyncConflict = typeof syncConflict.$inferSelect;
export type NewSyncConflict = typeof syncConflict.$inferInsert;

/**
 * Fiscal document reference (immutable placeholders during the pilot; the
 * certified POS issues the legal bill). `vif_app` receives SELECT + INSERT
 * only; corrections are new `credit_note` rows.
 */
export const fiscalDocument = pgTable(
  "fiscal_document",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    documentType: text("document_type").notNull().default("invoice"),
    externalId: text("external_id").notNull(),
    originalDocumentId: text("original_document_id").references(
      (): AnyPgColumn => fiscalDocument.id,
      {
        onDelete: "set null",
      },
    ),
    payloadHash: text("payload_hash").notNull(),
    amountCents: integer("amount_cents").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("fiscal_document_provider_external_idx").on(t.provider, t.externalId),
    index("fiscal_document_venue_created_idx").on(t.venueId, t.createdAt),
    index("fiscal_document_tenant_id_idx").on(t.tenantId),
    pgCheck("fiscal_document_amount_non_negative", sql`amount_cents >= 0`),
  ],
);

export type FiscalDocument = typeof fiscalDocument.$inferSelect;
export type NewFiscalDocument = typeof fiscalDocument.$inferInsert;

export const notification = pgTable(
  "notification",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id").references(() => venue.id, { onDelete: "set null" }),
    guestId: text("guest_id").references(() => guest.id, { onDelete: "set null" }),
    channel: text("channel").notNull(),
    template: text("template").notNull(),
    status: text("status").notNull().default("queued"),
    providerRef: text("provider_ref"),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    sentAt: timestamp("sent_at", { withTimezone: true, mode: "date" }),
    recipient: text("recipient"),
    purpose: text("purpose").notNull().default("transactional"),
    locale: text("locale").notNull().default("fr-CA"),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(6),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    lastError: text("last_error"),
    deliveredAt: timestamp("delivered_at", { withTimezone: true, mode: "date" }),
    failedAt: timestamp("failed_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    index("notification_guest_id_idx").on(t.guestId),
    index("notification_venue_id_idx").on(t.venueId),
    index("notification_tenant_status_idx").on(t.tenantId, t.status),
    index("notification_venue_created_idx").on(t.venueId, t.createdAt),
    index("notification_status_next_idx").on(t.status, t.nextAttemptAt),
    index("notification_recipient_idx").on(t.tenantId, t.channel, t.recipient),
    index("notification_provider_ref_idx").on(t.providerRef),
    pgCheck("notification_purpose_valid", sql`purpose in ('transactional', 'marketing')`),
    pgCheck("notification_attempts_non_negative", sql`attempts >= 0`),
    pgCheck("notification_max_attempts_positive", sql`max_attempts > 0`),
  ],
);

export type Notification = typeof notification.$inferSelect;
export type NewNotification = typeof notification.$inferInsert;

export const notificationDeliveryEvent = pgTable(
  "notification_delivery_event",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    notificationId: text("notification_id").references(() => notification.id, {
      onDelete: "set null",
    }),
    provider: text("provider").notNull(),
    providerEventId: text("provider_event_id"),
    eventType: text("event_type").notNull(),
    status: text("status").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    occurredAt: timestamp("occurred_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("notification_delivery_provider_event_idx").on(t.provider, t.providerEventId),
    index("notification_delivery_notification_idx").on(t.notificationId),
    index("notification_delivery_tenant_id_idx").on(t.tenantId),
    pgCheck("notification_delivery_provider_valid", sql`provider in ('twilio', 'postmark')`),
  ],
);

export type NotificationDeliveryEvent = typeof notificationDeliveryEvent.$inferSelect;
export type NewNotificationDeliveryEvent = typeof notificationDeliveryEvent.$inferInsert;

export const notificationSuppression = pgTable(
  "notification_suppression",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id").references(() => venue.id, { onDelete: "set null" }),
    guestId: text("guest_id").references(() => guest.id, { onDelete: "set null" }),
    channel: text("channel").notNull(),
    recipientNormalized: text("recipient_normalized").notNull(),
    scope: text("scope").notNull().default("all"),
    reason: text("reason").notNull(),
    source: text("source").notNull().default("staff"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("notification_suppression_recipient_idx").on(
      t.tenantId,
      t.channel,
      t.recipientNormalized,
      t.scope,
    ),
    index("notification_suppression_tenant_id_idx").on(t.tenantId),
    pgCheck("notification_suppression_channel_valid", sql`channel in ('email', 'sms')`),
    pgCheck("notification_suppression_scope_valid", sql`scope in ('all', 'marketing')`),
    pgCheck(
      "notification_suppression_reason_valid",
      sql`reason in ('stop', 'complaint', 'hard_bounce', 'manual')`,
    ),
  ],
);

export type NotificationSuppression = typeof notificationSuppression.$inferSelect;
export type NewNotificationSuppression = typeof notificationSuppression.$inferInsert;

/**
 * Manager field approval issued after verifying a 6-digit manager PIN
 * (DESIGN.md 8.3). Allergen overrides for severe allergies consume one
 * approval on send; approvals expire and are single-use.
 */
export const approval = pgTable(
  "approval",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    purpose: text("purpose").notNull(),
    requestedBy: text("requested_by").references(() => appUser.id, { onDelete: "set null" }),
    approvedBy: text("approved_by").references(() => appUser.id, { onDelete: "set null" }),
    reason: text("reason"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    index("approval_venue_purpose_created_idx").on(t.venueId, t.purpose, t.createdAt),
    index("approval_approved_by_idx").on(t.approvedBy),
    index("approval_tenant_id_idx").on(t.tenantId),
  ],
);

export type Approval = typeof approval.$inferSelect;
export type NewApproval = typeof approval.$inferInsert;

/**
 * Durable real-time event log for venue-scoped Socket.IO fan-out and
 * `last_event_id` replay (STEP-014). The monotonic `seq` becomes the external
 * `evt_<seq>` id; rows are pruned by retention. RLS policy: tenant_id.
 */
export const realtimeEvent = pgTable(
  "realtime_event",
  {
    seq: bigserial("seq", { mode: "bigint" }).primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    eventType: text("event_type").notNull(),
    version: integer("version").notNull().default(1),
    aggregateId: text("aggregate_id"),
    actorId: text("actor_id").references(() => appUser.id, { onDelete: "set null" }),
    traceId: text("trace_id"),
    idempotencyKey: text("idempotency_key"),
    occurredAt: timestamp("occurred_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    index("realtime_event_venue_seq_idx").on(t.venueId, t.seq),
    index("realtime_event_tenant_created_idx").on(t.tenantId, t.createdAt),
    uniqueIndex("realtime_event_venue_idempotency_idx").on(t.venueId, t.idempotencyKey),
  ],
);

export type RealtimeEvent = typeof realtimeEvent.$inferSelect;
export type NewRealtimeEvent = typeof realtimeEvent.$inferInsert;

/**
 * Immutable end-of-day close snapshot (STEP-026, PLAN 3.9). One active
 * `closed` row per venue/service date; reopening is the only permitted update
 * (enforced by trigger) and a later close creates the next revision.
 */
export const dailyClose = pgTable(
  "daily_close",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    businessDate: text("business_date").notNull(),
    revision: integer("revision").notNull().default(1),
    status: text("status").$type<"closed" | "reopened">().notNull().default("closed"),
    snapshot: jsonb("snapshot").$type<Record<string, unknown>>().notNull(),
    snapshotHash: text("snapshot_hash").notNull(),
    expectedCashCents: integer("expected_cash_cents").notNull(),
    countedCashCents: integer("counted_cash_cents").notNull(),
    cashVarianceCents: integer("cash_variance_cents").notNull(),
    expectedCardCents: integer("expected_card_cents").notNull(),
    cardBatchCents: integer("card_batch_cents").notNull(),
    cardVarianceCents: integer("card_variance_cents").notNull(),
    totalVarianceCents: integer("total_variance_cents").notNull(),
    varianceReason: text("variance_reason"),
    notes: text("notes"),
    closedBy: text("closed_by").references(() => appUser.id, { onDelete: "set null" }),
    closedAt: timestamp("closed_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    reopenedBy: text("reopened_by").references(() => appUser.id, { onDelete: "set null" }),
    reopenedAt: timestamp("reopened_at", { withTimezone: true, mode: "date" }),
    reopenReason: text("reopen_reason"),
    reopenApprovalId: text("reopen_approval_id").references(() => approval.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("daily_close_venue_date_revision_idx").on(t.venueId, t.businessDate, t.revision),
    index("daily_close_venue_date_idx").on(t.venueId, t.businessDate),
    index("daily_close_tenant_id_idx").on(t.tenantId),
    pgCheck("daily_close_status_valid", sql`status in ('closed', 'reopened')`),
    pgCheck("daily_close_revision_positive", sql`revision > 0`),
    pgCheck(
      "daily_close_amounts_valid",
      sql`expected_cash_cents >= 0 AND counted_cash_cents >= 0 AND expected_card_cents >= 0 AND card_batch_cents >= 0`,
    ),
  ],
);

export type DailyClose = typeof dailyClose.$inferSelect;
export type NewDailyClose = typeof dailyClose.$inferInsert;

/**
 * Latest heartbeat reported by a venue hub (STEP-033). One row per hub
 * instance; stale rows become `offline` at read time. RLS policy: tenant_id.
 */
export const opsHubHeartbeat = pgTable(
  "ops_hub_heartbeat",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    instanceId: text("instance_id").notNull(),
    instanceName: text("instance_name"),
    version: text("version"),
    status: text("status")
      .$type<"ok" | "degraded" | "offline" | "unknown">()
      .notNull()
      .default("unknown"),
    syncLagMs: integer("sync_lag_ms").notNull().default(0),
    checks: jsonb("checks").$type<Record<string, unknown>>().notNull().default({}),
    reportedAt: timestamp("reported_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("ops_hub_heartbeat_venue_instance_idx").on(t.venueId, t.instanceId),
    index("ops_hub_heartbeat_venue_seen_idx").on(t.venueId, t.lastSeenAt),
    index("ops_hub_heartbeat_tenant_id_idx").on(t.tenantId),
    pgCheck(
      "ops_hub_heartbeat_status_valid",
      sql`status in ('ok', 'degraded', 'offline', 'unknown')`,
    ),
    pgCheck("ops_hub_heartbeat_sync_lag_non_negative", sql`sync_lag_ms >= 0`),
  ],
);

export type OpsHubHeartbeat = typeof opsHubHeartbeat.$inferSelect;
export type NewOpsHubHeartbeat = typeof opsHubHeartbeat.$inferInsert;

/**
 * Active/resolved operational alerts per venue and rule (STEP-033). `value`
 * and `threshold` are rounded integers so the schema keeps no float columns.
 * RLS policy: tenant_id.
 */
export const opsAlert = pgTable(
  "ops_alert",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenant.id, { onDelete: "cascade" }),
    venueId: text("venue_id")
      .notNull()
      .references(() => venue.id, { onDelete: "cascade" }),
    ruleId: text("rule_id").notNull(),
    severity: text("severity").$type<"warning" | "critical">().notNull().default("warning"),
    status: text("status").$type<"fired" | "resolved">().notNull().default("fired"),
    value: integer("value").notNull().default(0),
    threshold: integer("threshold").notNull().default(0),
    metrics: jsonb("metrics").$type<Record<string, unknown>>().notNull().default({}),
    occurrences: integer("occurrences").notNull().default(1),
    firstFiredAt: timestamp("first_fired_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    lastFiredAt: timestamp("last_fired_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("ops_alert_venue_rule_idx").on(t.venueId, t.ruleId),
    index("ops_alert_venue_status_idx").on(t.venueId, t.status, t.severity),
    index("ops_alert_tenant_id_idx").on(t.tenantId),
    pgCheck("ops_alert_severity_valid", sql`severity in ('warning', 'critical')`),
    pgCheck("ops_alert_status_valid", sql`status in ('fired', 'resolved')`),
    pgCheck("ops_alert_occurrences_positive", sql`occurrences > 0`),
  ],
);

export type OpsAlert = typeof opsAlert.$inferSelect;
export type NewOpsAlert = typeof opsAlert.$inferInsert;
