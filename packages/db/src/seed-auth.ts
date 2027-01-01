import { randomBytes } from "node:crypto";
import {
  generateTotpSecret,
  hashPassword,
  type Role,
  type SupportedLocale,
  totpUri,
} from "@vif/domain";
import { eq } from "drizzle-orm";
import type { Pool } from "pg";
import { createDb } from "./client.js";
import { appUser, membership, tenant, venue } from "./schema.js";
import type { SeedBatch } from "./seed.js";

export interface SeedCredential {
  email: string;
  name: string;
  role: Role;
  tenantId: string;
  venueIds: ReadonlyArray<string>;
  password: string;
  mfaSecret?: string;
  mfaUri?: string;
}

export interface AuthSeedResult {
  tenantsInserted: number;
  venuesInserted: number;
  usersInserted: number;
  membershipsInserted: number;
  credentials: SeedCredential[];
}

interface SeedUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  tenantId: string;
  venueIds: ReadonlyArray<string>;
  mfaEnabled: boolean;
}

const ORME_TAX_PROFILE = {
  gstRate: 5,
  qstRate: 9.975,
  tipsPreTax: true,
  serviceChargePartySize: 8,
  serviceChargeRate: 18,
} as const;

const seedTenants = [
  { id: "ten_orme", name: "Groupe Orme", plan: "pilot", dataRegion: "ca-central-1" },
  { id: "ten_demo", name: "Bistro Test", plan: "pilot", dataRegion: "ca-central-1" },
] as const;

const seedVenues = [
  {
    id: "ven_maison_orme",
    tenantId: "ten_orme",
    name: "Maison Orme",
    slug: "maison-orme",
    address: "4218, rue Saint-Denis, Montréal (Québec) H2J 2K8",
    timezone: "America/Toronto",
  },
  {
    id: "ven_maison_orme_training",
    tenantId: "ten_orme",
    name: "Maison Orme - Formation",
    slug: "maison-orme-formation",
    address: "4218, rue Saint-Denis, Montréal (Québec) H2J 2K8",
    timezone: "America/Toronto",
  },
  {
    id: "ven_bistro_demo",
    tenantId: "ten_demo",
    name: "Bistro Test",
    slug: "bistro-test",
    address: "100, rue de la Démo, Montréal (Québec) H2X 1Y1",
    timezone: "America/Toronto",
  },
] as const;

const ORME_VENUES = ["ven_maison_orme", "ven_maison_orme_training"] as const;

/** Staff from docs/maison-orme.md §4 plus Bistro Test's owner. */
const seedUsers: ReadonlyArray<SeedUser> = [
  {
    id: "usr_elise_bouchard",
    email: "elise@maison-orme.example",
    name: "Élise Bouchard",
    role: "owner",
    tenantId: "ten_orme",
    venueIds: [],
    mfaEnabled: true,
  },
  {
    id: "usr_marc_antoine_roy",
    email: "marc-antoine.roy@maison-orme.example",
    name: "Marc-Antoine Roy",
    role: "kitchen_manager",
    tenantId: "ten_orme",
    venueIds: ORME_VENUES,
    mfaEnabled: false,
  },
  {
    id: "usr_nadia_cherif",
    email: "nadia.cherif@maison-orme.example",
    name: "Nadia Cherif",
    role: "kitchen",
    tenantId: "ten_orme",
    venueIds: ORME_VENUES,
    mfaEnabled: false,
  },
  {
    id: "usr_lucas_beaulieu",
    email: "lucas.beaulieu@maison-orme.example",
    name: "Lucas Beaulieu",
    role: "kitchen",
    tenantId: "ten_orme",
    venueIds: ORME_VENUES,
    mfaEnabled: false,
  },
  {
    id: "usr_theo_gagnon",
    email: "theo.gagnon@maison-orme.example",
    name: "Théo Gagnon",
    role: "kitchen",
    tenantId: "ten_orme",
    venueIds: ORME_VENUES,
    mfaEnabled: false,
  },
  {
    id: "usr_awa_diallo",
    email: "awa@maison-orme.example",
    name: "Awa Diallo",
    role: "kitchen",
    tenantId: "ten_orme",
    venueIds: ORME_VENUES,
    mfaEnabled: false,
  },
  {
    id: "usr_samuel_osei",
    email: "samuel.osei@maison-orme.example",
    name: "Samuel Osei",
    role: "kitchen",
    tenantId: "ten_orme",
    venueIds: ORME_VENUES,
    mfaEnabled: false,
  },
  {
    id: "usr_diego_ramirez",
    email: "diego.ramirez@maison-orme.example",
    name: "Diego Ramírez",
    role: "kitchen",
    tenantId: "ten_orme",
    venueIds: ORME_VENUES,
    mfaEnabled: false,
  },
  {
    id: "usr_kevin_nguyen",
    email: "kevin.nguyen@maison-orme.example",
    name: "Kevin Nguyen",
    role: "kitchen",
    tenantId: "ten_orme",
    venueIds: ORME_VENUES,
    mfaEnabled: false,
  },
  {
    id: "usr_camille_tremblay",
    email: "camille@maison-orme.example",
    name: "Camille Tremblay",
    role: "host",
    tenantId: "ten_orme",
    venueIds: ORME_VENUES,
    mfaEnabled: false,
  },
  {
    id: "usr_julien_fortin",
    email: "julien@maison-orme.example",
    name: "Julien Fortin",
    role: "server",
    tenantId: "ten_orme",
    venueIds: ORME_VENUES,
    mfaEnabled: false,
  },
  {
    id: "usr_sophie_lavoie",
    email: "sophie.lavoie@maison-orme.example",
    name: "Sophie Lavoie",
    role: "server",
    tenantId: "ten_orme",
    venueIds: ORME_VENUES,
    mfaEnabled: false,
  },
  {
    id: "usr_marcus_bell",
    email: "marcus.bell@maison-orme.example",
    name: "Marcus Bell",
    role: "server",
    tenantId: "ten_orme",
    venueIds: ORME_VENUES,
    mfaEnabled: false,
  },
  {
    id: "usr_lea_morin",
    email: "lea.morin@maison-orme.example",
    name: "Léa Morin",
    role: "server",
    tenantId: "ten_orme",
    venueIds: ORME_VENUES,
    mfaEnabled: false,
  },
  {
    id: "usr_emile_cote",
    email: "emile.cote@maison-orme.example",
    name: "Émile Côté",
    role: "server",
    tenantId: "ten_orme",
    venueIds: ORME_VENUES,
    mfaEnabled: false,
  },
  {
    id: "usr_anais_tremblay",
    email: "anais.tremblay@maison-orme.example",
    name: "Anaïs Tremblay",
    role: "server",
    tenantId: "ten_orme",
    venueIds: ORME_VENUES,
    mfaEnabled: false,
  },
  {
    id: "usr_william_pare",
    email: "william.pare@maison-orme.example",
    name: "William Paré",
    role: "bartender",
    tenantId: "ten_orme",
    venueIds: ORME_VENUES,
    mfaEnabled: false,
  },
  {
    id: "usr_jade_liu",
    email: "jade.liu@maison-orme.example",
    name: "Jade Liu",
    role: "bartender",
    tenantId: "ten_orme",
    venueIds: ORME_VENUES,
    mfaEnabled: false,
  },
  {
    id: "usr_olivier_masse",
    email: "olivier.masse@maison-orme.example",
    name: "Olivier Massé",
    role: "bartender",
    tenantId: "ten_orme",
    venueIds: ORME_VENUES,
    mfaEnabled: false,
  },
  {
    id: "usr_diane_pelletier",
    email: "diane@maison-orme.example",
    name: "Diane Pelletier",
    role: "accountant",
    tenantId: "ten_orme",
    venueIds: [],
    mfaEnabled: false,
  },
  {
    id: "usr_bistro_owner",
    email: "owner@bistro-demo.example",
    name: "Propriétaire Bistro Test",
    role: "owner",
    tenantId: "ten_demo",
    venueIds: [],
    mfaEnabled: false,
  },
];

function generatedPassword(): string {
  return randomBytes(15).toString("base64url");
}

/**
 * Seeds local-only auth fixtures from docs/maison-orme.md §9.1. Idempotent by
 * natural key; passwords and TOTP secrets are generated once on first insert
 * and returned so the CLI can print them a single time. Nothing is committed.
 */
export async function runAuthSeed(pool: Pool): Promise<AuthSeedResult> {
  const db = createDb(pool);

  const existingTenants = await db.select({ id: tenant.id }).from(tenant);
  const tenantIds = new Set(existingTenants.map((row) => row.id));
  const insertedTenants = seedTenants.filter((row) => !tenantIds.has(row.id));
  if (insertedTenants.length > 0) {
    await db
      .insert(tenant)
      .values(insertedTenants.map((row) => ({ ...row })))
      .onConflictDoNothing();
  }

  const existingVenues = await db
    .select({ id: venue.id, slug: venue.slug, address: venue.address })
    .from(venue);
  const venueIds = new Set(existingVenues.map((row) => row.id));
  const insertedVenues = seedVenues.filter((row) => !venueIds.has(row.id));
  if (insertedVenues.length > 0) {
    await db
      .insert(venue)
      .values(insertedVenues.map((row) => ({ ...row, taxProfile: ORME_TAX_PROFILE })))
      .onConflictDoNothing();
  }
  for (const seeded of seedVenues) {
    const existing = existingVenues.find((row) => row.id === seeded.id);
    if (!existing) {
      continue;
    }
    const patch: { slug?: string; address?: string } = {};
    if (!existing.slug) {
      patch.slug = seeded.slug;
    }
    if (!existing.address) {
      patch.address = seeded.address;
    }
    if (Object.keys(patch).length > 0) {
      await db.update(venue).set(patch).where(eq(venue.id, seeded.id));
    }
  }

  const credentials: SeedCredential[] = [];
  let usersInserted = 0;
  let membershipsInserted = 0;

  for (const seedUser of seedUsers) {
    const existing = await db
      .select({ id: appUser.id })
      .from(appUser)
      .where(eq(appUser.id, seedUser.id))
      .limit(1);

    if (existing.length === 0) {
      const password = generatedPassword();
      const passwordHash = await hashPassword(password);
      const mfaSecret = seedUser.mfaEnabled ? generateTotpSecret() : undefined;

      await db
        .insert(appUser)
        .values({
          id: seedUser.id,
          email: seedUser.email,
          name: seedUser.name,
          passwordHash,
          mfaEnabled: seedUser.mfaEnabled,
          ...(mfaSecret ? { mfaSecret } : {}),
          locale: "fr-CA" satisfies SupportedLocale,
        })
        .onConflictDoNothing();
      usersInserted += 1;

      credentials.push({
        email: seedUser.email,
        name: seedUser.name,
        role: seedUser.role,
        tenantId: seedUser.tenantId,
        venueIds: seedUser.venueIds,
        password,
        ...(mfaSecret
          ? {
              mfaSecret,
              mfaUri: totpUri({ secret: mfaSecret, accountName: seedUser.email }),
            }
          : {}),
      });
    }

    const targets: ReadonlyArray<{ suffix: string; venueId: string | null }> =
      seedUser.venueIds.length > 0
        ? seedUser.venueIds.map((venueId) => ({ suffix: venueId, venueId }))
        : [{ suffix: "tenant", venueId: null }];

    for (const target of targets) {
      const membershipId = `mem_${seedUser.id.slice(4)}_${target.suffix}`;
      const existingMembership = await db
        .select({ id: membership.id })
        .from(membership)
        .where(eq(membership.id, membershipId))
        .limit(1);
      if (existingMembership.length === 0) {
        await db
          .insert(membership)
          .values({
            id: membershipId,
            userId: seedUser.id,
            tenantId: seedUser.tenantId,
            venueId: target.venueId,
            role: seedUser.role,
          })
          .onConflictDoNothing();
        membershipsInserted += 1;
      }
    }
  }

  return {
    tenantsInserted: insertedTenants.length,
    venuesInserted: insertedVenues.length,
    usersInserted,
    membershipsInserted,
    credentials,
  };
}

/** Prints local-only credentials once; never persist them in seed_state. */
export function printAuthSeedCredentials(
  prefix: string,
  result: AuthSeedResult,
  log: (line: string) => void = console.log,
): void {
  if (result.credentials.length === 0) {
    return;
  }
  log(`${prefix} local-only credentials (printed once, never committed):`);
  for (const credential of result.credentials) {
    const mfa = credential.mfaSecret ? ` mfa=${credential.mfaSecret} (${credential.mfaUri})` : "";
    log(
      `  ${credential.email} / ${credential.password} role=${credential.role} tenant=${credential.tenantId}${mfa}`,
    );
  }
}

export const AUTH_SEED_KEY = "auth.fixtures";

/** STEP-005 staff fixtures batch; credentials are returned only when applied. */
export const authFixturesBatch: SeedBatch = {
  key: AUTH_SEED_KEY,
  version: 3,
  checksum: "step-028-auth-fixtures-v3",
  description:
    "Groupe Orme, Maison Orme, training venue staff access, Bistro Test tenants, public slugs, and 21 staff fixtures",
  async run({ pool }) {
    const result = await runAuthSeed(pool);
    return {
      details: {
        source: "packages/db/src/seed-auth.ts",
        step: "STEP-005",
        tenantsInserted: result.tenantsInserted,
        venuesInserted: result.venuesInserted,
        usersInserted: result.usersInserted,
        membershipsInserted: result.membershipsInserted,
      },
      output: result,
    };
  },
};
