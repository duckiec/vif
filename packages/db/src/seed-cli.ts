import { createDb, createPool } from "./client.js";
import { loadRootEnv, resolveDatabaseConfig } from "./env.js";
import { runSeed } from "./seed.js";
import { type AuthSeedResult, runAuthSeed } from "./seed-auth.js";

function printCredentials(result: AuthSeedResult): void {
  if (result.credentials.length === 0) {
    return;
  }
  console.log("[db:seed] local-only credentials (printed once, never committed):");
  for (const credential of result.credentials) {
    const mfa = credential.mfaSecret ? ` mfa=${credential.mfaSecret} (${credential.mfaUri})` : "";
    console.log(
      `  ${credential.email} / ${credential.password} role=${credential.role} tenant=${credential.tenantId}${mfa}`,
    );
  }
}

async function main(): Promise<void> {
  loadRootEnv();
  const pool = createPool(resolveDatabaseConfig());
  try {
    const result = await runSeed(createDb(pool));
    console.log(
      `[db:seed] ${result.inserted} inserted, ${result.skipped} skipped (${result.total} total)`,
    );
    const auth = await runAuthSeed(pool);
    console.log(
      `[db:seed] auth fixtures: ${auth.tenantsInserted} tenant(s), ${auth.venuesInserted} venue(s), ${auth.usersInserted} user(s), ${auth.membershipsInserted} membership(s) inserted`,
    );
    printCredentials(auth);
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[db:seed] failed: ${message}`);
  console.error("[db:seed] is the local stack running? try `pnpm dev:infra`.");
  process.exitCode = 1;
});
