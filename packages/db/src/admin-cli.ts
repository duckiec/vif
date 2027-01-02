import { resetPassword } from "./admin.js";
import { createPool } from "./client.js";
import { loadRootEnv, resolveDatabaseConfig } from "./env.js";

const USAGE = `Usage: pnpm admin reset-password --identifier <username-or-email> [options]

Recovers an account without email/SMTP: resets the password, clears lockout,
revokes all active sessions, optionally disables MFA, and writes an audit event.

Options:
  --identifier <value>  Username or email (env VIF_ADMIN_IDENTIFIER)
  --password <value>    Optional new password (min 10 chars); generated if omitted
  --reset-mfa           Disable MFA and clear the TOTP secret
  -h, --help            Show this help`;

function parseArgs(argv: string[]): {
  command: string | undefined;
  flags: Map<string, string>;
  booleanFlags: Set<string>;
  help: boolean;
} {
  const flags = new Map<string, string>();
  const booleanFlags = new Set<string>();
  let command: string | undefined;
  let help = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === undefined) {
      continue;
    }
    if (arg === "-h" || arg === "--help") {
      help = true;
      continue;
    }
    if (arg.startsWith("--")) {
      const [name, inline] = arg.slice(2).split("=", 2);
      if (name === "reset-mfa") {
        booleanFlags.add("reset-mfa");
        continue;
      }
      if (name !== "identifier" && name !== "password") {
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
      continue;
    }
    if (command === undefined) {
      command = arg;
      continue;
    }
    throw new Error(`Unexpected argument: ${arg}`);
  }
  return { command, flags, booleanFlags, help };
}

async function main(): Promise<void> {
  const { command, flags, booleanFlags, help } = parseArgs(process.argv.slice(2));
  if (help) {
    console.log(USAGE);
    return;
  }
  if (command !== "reset-password") {
    throw new Error(`Unknown admin command: ${command ?? "(none)"}. Run with --help for usage.`);
  }
  loadRootEnv();
  const identifier = flags.get("identifier")?.trim() || process.env.VIF_ADMIN_IDENTIFIER?.trim();
  if (!identifier) {
    throw new Error("Missing --identifier <username-or-email>. Run with --help for usage.");
  }
  const password = flags.get("password") ?? process.env.VIF_ADMIN_PASSWORD;
  const pool = createPool(resolveDatabaseConfig());
  try {
    const result = await resetPassword(pool, {
      identifier,
      ...(password !== undefined ? { password } : {}),
      resetMfa: booleanFlags.has("reset-mfa"),
    });
    const account = result.username
      ? `@${result.username}${result.email ? ` (${result.email})` : ""}`
      : (result.email ?? result.userId);
    console.log(`[admin] Password reset for ${result.name} — ${account}`);
    console.log(`[admin] Sessions revoked: ${result.sessionsRevoked}`);
    console.log(`[admin] MFA reset: ${result.mfaReset ? "yes" : "no"}`);
    if (result.password) {
      console.log("[admin] One-time password (printed once; store it now):");
      console.log(`[admin]   ${result.password}`);
    } else {
      console.log("[admin] Password set via input (not printed).");
    }
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[admin] failed: ${message}`);
  console.error("[admin] is the database reachable? try `pnpm dev:infra`.");
  process.exitCode = 1;
});
