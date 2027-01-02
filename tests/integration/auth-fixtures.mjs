import { generateTotp, hashPassword } from "../../packages/domain/dist/index.js";

export const TENANT_A = "tst_ten_a";
export const TENANT_B = "tst_ten_b";
export const VENUE_A1 = "tst_ven_a1";
export const VENUE_A2 = "tst_ven_a2";
export const VENUE_A3 = "tst_ven_a3";
export const VENUE_B1 = "tst_ven_b1";

export const PASSWORDS = {
  ownerA: "Test-Owner-A-2026!",
  managerA: "Test-Manager-A-2026!",
  hostA: "Test-Host-A-2026!",
  serverA: "Test-Server-A-2026!",
  multiA: "Test-Multi-A-2026!",
  accountantA: "Test-Accountant-A-2026!",
  kitchenA: "Test-Kitchen-A-2026!",
  kitchenManagerA: "Test-Kitchen-Mgr-A-2026!",
  mfaA: "Test-Mfa-A-2026!",
  ownerB: "Test-Owner-B-2026!",
  multiTenant: "Test-MultiTenant-2026!",
};

/** Test-only manager approval PINs seeded as argon2 hashes for owner/manager fixtures. */
export const APPROVAL_PINS = {
  ownerA: "246810",
  managerA: "135790",
};

export const EMAILS = {
  ownerA: "owner-a@test.vif.example",
  managerA: "manager-a@test.vif.example",
  hostA: "host-a@test.vif.example",
  serverA: "server-a@test.vif.example",
  multiA: "multi-a@test.vif.example",
  accountantA: "accountant-a@test.vif.example",
  kitchenA: "kitchen-a@test.vif.example",
  kitchenManagerA: "kitchen-manager-a@test.vif.example",
  mfaA: "mfa-a@test.vif.example",
  ownerB: "owner-b@test.vif.example",
  multiTenant: "multi-tenant@test.vif.example",
};

export const USER_IDS = {
  ownerA: "usr_t_owner_a",
  managerA: "usr_t_manager_a",
  hostA: "usr_t_host_a",
  serverA: "usr_t_server_a",
  multiA: "usr_t_multi_a",
  accountantA: "usr_t_accountant_a",
  kitchenA: "usr_t_kitchen_a",
  kitchenManagerA: "usr_t_kitchen_manager_a",
  mfaA: "usr_t_mfa_a",
  ownerB: "usr_t_owner_b",
  multiTenant: "usr_t_multi_tenant",
};

export const MFA_SECRET = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";

export function currentTotp(secret = MFA_SECRET) {
  return generateTotp(secret);
}

let cachedHashes;

async function passwordHashes() {
  if (!cachedHashes) {
    const entries = await Promise.all([
      ...Object.entries(PASSWORDS).map(async ([key, password]) => [
        key,
        await hashPassword(password),
      ]),
      ...Object.entries(APPROVAL_PINS).map(async ([key, pin]) => [
        `pin_${key}`,
        await hashPassword(pin),
      ]),
    ]);
    cachedHashes = Object.fromEntries(entries);
  }
  return cachedHashes;
}

export async function cleanupFixtures(pool) {
  await pool.query("delete from tenant where id = any($1::text[])", [[TENANT_A, TENANT_B]]);
  await pool.query(
    "delete from app_user where email like '%@test.vif.example' or username like 'test.%'",
  );
}

export async function installFixtures(pool) {
  await cleanupFixtures(pool);
  const hashes = await passwordHashes();

  await pool.query(
    `insert into tenant (id, name, plan, data_region) values
       ($1, 'Test Tenant A', 'pilot', 'ca-central-1'),
       ($2, 'Test Tenant B', 'pilot', 'ca-central-1')`,
    [TENANT_A, TENANT_B],
  );
  await pool.query(
    `insert into venue (id, tenant_id, name, slug, address, timezone, tax_profile) values
       ($1, $5, 'Test Venue A1', 'test-venue-a1', '100 Rue Test, Montréal (Québec) H2X 1A1', 'America/Toronto', '{"gstRate":5,"qstRate":9.975}'),
       ($2, $5, 'Test Venue A2', 'test-venue-a2', '200 Rue Test, Montréal (Québec) H2X 2A2', 'America/Toronto', '{}'),
       ($3, $5, 'Test Venue A3', 'test-venue-a3', '300 Rue Test, Montréal (Québec) H2X 3A3', 'America/Toronto', '{}'),
       ($4, $6, 'Test Venue B1', 'test-venue-b1', '400 Rue Test, Montréal (Québec) H2X 4B1', 'America/Toronto', '{}')`,
    [VENUE_A1, VENUE_A2, VENUE_A3, VENUE_B1, TENANT_A, TENANT_B],
  );

  const users = [
    [USER_IDS.ownerA, EMAILS.ownerA, "Owner A", hashes.ownerA, false, null, "fr-CA"],
    [USER_IDS.managerA, EMAILS.managerA, "Manager A", hashes.managerA, false, null, "fr-CA"],
    [USER_IDS.hostA, EMAILS.hostA, "Host A", hashes.hostA, false, null, "fr-CA"],
    [USER_IDS.serverA, EMAILS.serverA, "Server A", hashes.serverA, false, null, "fr-CA"],
    [USER_IDS.multiA, EMAILS.multiA, "Multi Venue A", hashes.multiA, false, null, "fr-CA"],
    [
      USER_IDS.accountantA,
      EMAILS.accountantA,
      "Accountant A",
      hashes.accountantA,
      false,
      null,
      "fr-CA",
    ],
    [USER_IDS.kitchenA, EMAILS.kitchenA, "Kitchen A", hashes.kitchenA, false, null, "fr-CA"],
    [
      USER_IDS.kitchenManagerA,
      EMAILS.kitchenManagerA,
      "Kitchen Manager A",
      hashes.kitchenManagerA,
      false,
      null,
      "fr-CA",
    ],
    [USER_IDS.mfaA, EMAILS.mfaA, "MFA Host A", hashes.mfaA, true, MFA_SECRET, "fr-CA"],
    [USER_IDS.ownerB, EMAILS.ownerB, "Owner B", hashes.ownerB, false, null, "en-CA"],
    [
      USER_IDS.multiTenant,
      EMAILS.multiTenant,
      "Cross Tenant",
      hashes.multiTenant,
      false,
      null,
      "fr-CA",
    ],
  ];

  const approvalPins = new Map([
    [USER_IDS.ownerA, hashes.pin_ownerA],
    [USER_IDS.managerA, hashes.pin_managerA],
  ]);
  for (const user of users) {
    await pool.query(
      `insert into app_user
         (id, email, name, password_hash, mfa_enabled, mfa_secret, locale, approval_pin_hash)
       values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [...user, approvalPins.get(user[0]) ?? null],
    );
  }

  const memberships = [
    ["mem_t_owner_a", USER_IDS.ownerA, TENANT_A, null, "owner"],
    ["mem_t_manager_a", USER_IDS.managerA, TENANT_A, null, "manager"],
    ["mem_t_host_a", USER_IDS.hostA, TENANT_A, VENUE_A1, "host"],
    ["mem_t_server_a", USER_IDS.serverA, TENANT_A, VENUE_A1, "server"],
    ["mem_t_multi_a1", USER_IDS.multiA, TENANT_A, VENUE_A1, "server"],
    ["mem_t_multi_a2", USER_IDS.multiA, TENANT_A, VENUE_A2, "bartender"],
    ["mem_t_accountant_a", USER_IDS.accountantA, TENANT_A, null, "accountant"],
    ["mem_t_kitchen_a", USER_IDS.kitchenA, TENANT_A, VENUE_A1, "kitchen"],
    ["mem_t_kitchen_manager_a", USER_IDS.kitchenManagerA, TENANT_A, VENUE_A1, "kitchen_manager"],
    ["mem_t_mfa_a", USER_IDS.mfaA, TENANT_A, VENUE_A1, "host"],
    ["mem_t_owner_b", USER_IDS.ownerB, TENANT_B, null, "owner"],
    ["mem_t_cross_a", USER_IDS.multiTenant, TENANT_A, VENUE_A1, "host"],
    ["mem_t_cross_b", USER_IDS.multiTenant, TENANT_B, VENUE_B1, "server"],
  ];
  for (const membership of memberships) {
    await pool.query(
      `insert into membership (id, user_id, tenant_id, venue_id, role)
       values ($1, $2, $3, $4, $5)`,
      membership,
    );
  }
}
