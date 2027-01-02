import { createInterface } from "node:readline/promises";
import { bootstrapInputSchema } from "@vif/domain";
import { bootstrapFirstRun } from "./bootstrap.js";
import { createDb, createPool } from "./client.js";
import { loadRootEnv, resolveDatabaseConfig } from "./env.js";
import { runMigrations } from "./migrate.js";

const USAGE = `Usage: pnpm bootstrap [options]

Creates the first Vif tenant, venue, and owner account, then prints one-time
credentials. Username is required; email is optional. No SMTP/email is used.

Options:
  --tenant <name>      Tenant name (env VIF_BOOTSTRAP_TENANT_NAME)
  --venue <name>       Venue name (env VIF_BOOTSTRAP_VENUE_NAME)
  --owner <name>       Owner display name (env VIF_BOOTSTRAP_OWNER_NAME)
  --username <handle>  Owner username (env VIF_BOOTSTRAP_USERNAME)
  --email <address>    Optional email (env VIF_BOOTSTRAP_EMAIL)
  --password <value>   Optional password (min 10 chars); generated if omitted
  --locale <fr-CA|en-CA>
  --timezone <iana>    Default America/Toronto
  -h, --help           Show this help`;

interface ParsedArgs {
  flags: Map<string, string>;
  help: boolean;
}

function parseArgs(argv: string[]): ParsedArgs {
  const flags = new Map<string, string>();
  let help = false;
  const valued = new Set([
    "tenant",
    "venue",
    "owner",
    "username",
    "email",
    "password",
    "locale",
    "timezone",
  ]);
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === undefined) {
      continue;
    }
    if (arg === "-h" || arg === "--help") {
      help = true;
      continue;
    }
    if (!arg.startsWith("--")) {
      throw new Error(`Unexpected argument: ${arg}`);
    }
    const [name, inline] = arg.slice(2).split("=", 2);
    if (!name || !valued.has(name)) {
      throw new Error(`Unknown option: --${name ?? ""}`);
    }
    const value = inline ?? argv[index + 1];
    if (value === undefined || (inline === undefined && value.startsWith("--"))) {
      throw new Error(`Missing value for --${name}`);
    }
    if (inline === undefined) {
      index += 1;
    }
    flags.set(name, value);
  }
  return { flags, help };
}

async function main(): Promise<void> {
  const { flags, help } = parseArgs(process.argv.slice(2));
  if (help) {
    console.log(USAGE);
    return;
  }
  loadRootEnv();

  const env = process.env;
  const value = (flag: string, envName: string): string | undefined =>
    flags.get(flag)?.trim() || env[envName]?.trim() || undefined;

  let tenantName = value("tenant", "VIF_BOOTSTRAP_TENANT_NAME");
  let venueName = value("venue", "VIF_BOOTSTRAP_VENUE_NAME");
  let ownerName = value("owner", "VIF_BOOTSTRAP_OWNER_NAME");
  let username = value("username", "VIF_BOOTSTRAP_USERNAME");

  if (process.stdin.isTTY && (!tenantName || !venueName || !ownerName || !username)) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    try {
      tenantName ??= (await rl.question("Tenant name: ")).trim();
      venueName ??= (await rl.question("Venue name: ")).trim();
      ownerName ??= (await rl.question("Owner display name: ")).trim();
      username ??= (await rl.question("Owner username: ")).trim();
    } finally {
      rl.close();
    }
  }

  const missing = [
    ["tenant", tenantName],
    ["venue", venueName],
    ["owner", ownerName],
    ["username", username],
  ]
    .filter(([, current]) => !current)
    .map(([name]) => `--${name}`);

  if (missing.length > 0) {
    throw new Error(
      `Missing required option(s): ${missing.join(", ")}. Run with --help for usage.`,
    );
  }

  const input = {
    tenantName: tenantName as string,
    venueName: venueName as string,
    ownerName: ownerName as string,
    username: username as string,
    email: value("email", "VIF_BOOTSTRAP_EMAIL"),
    password: value("password", "VIF_BOOTSTRAP_PASSWORD"),
    locale: value("locale", "VIF_BOOTSTRAP_LOCALE") ?? "fr-CA",
    timezone: value("timezone", "VIF_BOOTSTRAP_TIMEZONE") ?? "America/Toronto",
  };
  const parsed = bootstrapInputSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(
      parsed.error.issues
        .map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`)
        .join("; "),
    );
  }

  const pool = createPool(resolveDatabaseConfig());
  try {
    await runMigrations(createDb(pool));
    const result = await bootstrapFirstRun(pool, parsed.data);
    console.log("[bootstrap] Vif first-run bootstrap complete");
    console.log(`[bootstrap] Tenant: ${result.tenantName} (${result.tenantId})`);
    console.log(`[bootstrap] Venue: ${result.venueName} (${result.venueId})`);
    console.log(
      `[bootstrap] Owner: ${result.ownerName} (@${result.username}) email=${result.email ?? "not set"}`,
    );
    if (result.password) {
      console.log("[bootstrap] One-time credentials (printed once; store them now):");
      console.log(`[bootstrap]   username: ${result.username}`);
      console.log(`[bootstrap]   password: ${result.password}`);
    } else {
      console.log("[bootstrap] Password set via input (not printed).");
    }
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[bootstrap] failed: ${message}`);
  console.error("[bootstrap] is the database reachable? try `pnpm dev:infra`.");
  process.exitCode = 1;
});
