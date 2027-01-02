#!/usr/bin/env node
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { findLatestBackup, runBackup, runRestore } from "./backup.mjs";
import {
  CommandError,
  composeCommand,
  createDockerRunner,
  ensureCommandSuccess,
  formatCommand,
  resolveProfiles,
  resolveSelfhostPaths,
} from "./compose.mjs";
import {
  CLI_VERSION,
  COMPOSE_PROJECT,
  DEFAULT_BACKUP_ROOT,
  DEFAULT_KDS_URL,
  DEFAULT_WEB_URL,
  REPO_ROOT,
} from "./constants.mjs";
import { formatDoctorReport, runDoctor } from "./doctor.mjs";
import { EnvFileError, readEnvFile } from "./env-file.mjs";
import { runHubToken } from "./hub-token.mjs";
import { runInit } from "./init.mjs";
import { runUpgrade } from "./upgrade.mjs";
import { formatVersion, getVersionInfo } from "./version.mjs";

export class CliError extends Error {
  constructor(message, exitCode = 2) {
    super(message);
    this.name = "CliError";
    this.exitCode = exitCode;
  }
}

const ROOT_USAGE = `Vif self-host CLI ${CLI_VERSION}

Usage: pnpm selfhost:<command> [options]   (node scripts/selfhost/cli.mjs <command> [options])

Commands:
  pnpm selfhost:init, selfhost:setup   Generate env secrets, URLs, and Caddy settings
  pnpm selfhost:up                     Start the self-host stack with Docker Compose
  pnpm selfhost:down                   Stop the stack (keeps named volumes)
  pnpm selfhost:logs                   Show container logs
  pnpm selfhost:ps                     List containers
  pnpm selfhost:doctor                 Validate config; optional --live checks
  pnpm selfhost:backup                 Back up Postgres + volumes with manifest
  pnpm selfhost:restore                Restore a backup into a fresh DB/volumes
  pnpm selfhost:upgrade                Pull, migrate, start, poll /readyz
  pnpm selfhost:hub-token              Issue or --rotate HUB_SYNC_TOKEN once
  pnpm selfhost:version                Print CLI/release/compose/API compatibility

Defaults:
  env file:      deploy/selfhost/.env
  compose file:  deploy/selfhost/compose.yml
  compose project: ${COMPOSE_PROJECT}
  web/API URL:   ${DEFAULT_WEB_URL}
  KDS URL:       ${DEFAULT_KDS_URL}

Run "node scripts/selfhost/cli.mjs <command> --help" for command options.`;

const COMMAND_HELP = {
  init: `Usage: pnpm selfhost:init [options]

Generates strong secrets, valid public URLs, and Caddy site settings into
deploy/selfhost/.env atomically (refuses to overwrite without --force).

Options:
  --env-file <path>       Env file (default deploy/selfhost/.env)
  --compose-file <path>   Compose file (default deploy/selfhost/compose.yml)
  --domain <hostname>     HTTPS domain mode (Caddy automatic HTTPS + https URLs)
  --https                 Alias requiring --domain for HTTPS mode
  --lan                   LAN HTTP mode (uses --host/VIF_LAN_HOST or detected LAN IP)
  --host <host>           Hostname/IP for local/LAN URLs (default localhost)
  --web-port <port>       Web/API port (default 8080)
  --kds-port <port>       KDS port (default 8082)
  --hub-port <port>       Optional hub port (default 4000)
  --web-url <origin>      Override VIF_PUBLIC_WEB_URL
  --api-url <origin>      Override VIF_PUBLIC_API_URL
  --kds-url <origin>      Override VIF_PUBLIC_KDS_URL
  --site-address <addr>   Override VIF_SITE_ADDRESS for Caddy
  --kds-site-address <addr> Override VIF_KDS_SITE_ADDRESS for Caddy
  --acme-email <email>    Optional ACME email for HTTPS
  --cookie-domain <domain> Optional cookie domain
  --cors-origins <list>   Optional comma-separated CORS origins
  --profile <name>        Enable Compose profile(s): s3, mail, hub, observability (repeatable/comma)
  --release <tag>         Image release tag (default ${CLI_VERSION})
  --force                 Replace an existing env file (regenerates secrets)
  --up                    Start the stack after writing the env file
  --bootstrap             Start the stack (unless --no-up) and create the first owner once
  --no-bootstrap          Explicitly skip bootstrap (default when --bootstrap is absent)
  --no-up                 With --bootstrap, exec into an already-running stack
  --tenant/--venue/--owner/--username/--email/--locale/--timezone
                          First-run bootstrap metadata (stored in env, no password)

Existing env files are kept unchanged when --bootstrap or --up is passed
without --force, so you can create the first admin later:
  pnpm selfhost:init --bootstrap

Bootstrapping runs "pnpm bootstrap" inside the API container:
  docker compose exec -T api node node_modules/@vif/db/dist/bootstrap-cli.js ...`,
  up: `Usage: pnpm selfhost:up [options] [services...]

Options:
  --env-file <path>       Env file (default deploy/selfhost/.env)
  --compose-file <path>   Compose file
  --profile <name>        Extra Compose profile (repeatable/comma)
  --no-wait               Do not wait for healthchecks
  --wait-timeout <sec>    Compose wait timeout (default 180)`,
  down: `Usage: pnpm selfhost:down [options]

Options:
  --env-file <path>, --compose-file <path>, --profile <name>
  --volumes               Also remove named volumes (destructive)`,
  logs: `Usage: pnpm selfhost:logs [options] [services...]

Options:
  --env-file <path>, --compose-file <path>, --profile <name>
  --follow, -f            Follow log output
  --tail <lines>          Lines to show (default 100)`,
  ps: `Usage: pnpm selfhost:ps [options] [services...]

Options:
  --env-file <path>, --compose-file <path>, --profile <name>`,
  doctor: `Usage: pnpm selfhost:doctor [options]

Validates secrets, URLs, DB/Redis, SMTP, S3, hub token, and required profiles.
Never prints secret values. Exit code 0 = pass, 1 = errors.

Options:
  --env-file <path>, --compose-file <path>
  --profile <name>        Extra Compose profile(s) to validate
  --offline, --no-network Skip SMTP/S3 reachability probes
  --live                  Also check running containers and /readyz
  --health-url <url>      Readiness URL for --live (default derived from API URL)
  --json                  Print the report as JSON`,
  backup: `Usage: pnpm selfhost:backup [options]

Backs up Postgres via compose pg_dump plus persistent storage volumes into a
timestamped directory with manifest.json (checksums, row counts, migration state).

Options:
  --env-file <path>, --compose-file <path>, --profile <name>
  --out <dir>             Backup root directory (default ${DEFAULT_BACKUP_ROOT})
  --volumes <names>       Comma-separated Docker volume names to archive instead of discovery`,
  restore: `Usage: pnpm selfhost:restore --from <backup-dir> [options]

Destructively recreates a fresh database and volumes, restores the dump, runs
migrations, and verifies row counts and data hashes. Requires --yes (or an
interactive confirmation).

Options:
  --env-file <path>, --compose-file <path>, --profile <name>
  --from <dir>            Backup directory (defaults to latest under backups/selfhost)
  --yes                   Confirm restore without prompting
  --dry-run               Verify backup checksums only; do not change anything
  --no-start              Leave the stack stopped after restore`,
  upgrade: `Usage: pnpm selfhost:upgrade [options]

Pulls pinned images for VIF_VERSION, runs the one-shot migrate service before
the API, recreates the stack, polls /readyz, updates the env file, and prints
rollback instructions.

Options:
  --env-file <path>, --compose-file <path>, --profile <name>
  --to <tag>              Target release tag (default VIF_VERSION or ${CLI_VERSION})
  --dry-run               Show the commands and rollback plan only
  --health-url <url>      Readiness URL (default derived from VIF_PUBLIC_API_URL)
  --timeout <seconds>     Health poll timeout (default 120)`,
  "hub-token": `Usage: pnpm selfhost:hub-token [options]

Issues a strong HUB_SYNC_TOKEN in the env file and prints it once. Leave the
token blank for LAN-only mode without cloud sync.

Options:
  --env-file <path>       Env file (default deploy/selfhost/.env)
  --rotate                Replace an existing token (old token is never printed)`,
  version: `Usage: pnpm selfhost:version [--json]

Prints CLI/release/compatibility information without side effects.`,
};

const FLAG_SPECS = {
  init: {
    value: new Set([
      "env-file",
      "compose-file",
      "domain",
      "host",
      "web-port",
      "kds-port",
      "hub-port",
      "web-url",
      "api-url",
      "kds-url",
      "site-address",
      "kds-site-address",
      "acme-email",
      "cookie-domain",
      "cors-origins",
      "release",
      "tenant",
      "venue",
      "owner",
      "username",
      "email",
      "locale",
      "timezone",
    ]),
    boolean: new Set(["https", "lan", "force", "bootstrap", "no-bootstrap", "up", "no-up"]),
    multi: new Set(["profile"]),
  },
  up: {
    value: new Set(["env-file", "compose-file", "wait-timeout"]),
    boolean: new Set(["no-wait"]),
    multi: new Set(["profile"]),
  },
  down: {
    value: new Set(["env-file", "compose-file"]),
    boolean: new Set(["volumes"]),
    multi: new Set(["profile"]),
  },
  logs: {
    value: new Set(["env-file", "compose-file", "tail"]),
    boolean: new Set(["follow", "f"]),
    multi: new Set(["profile"]),
  },
  ps: {
    value: new Set(["env-file", "compose-file"]),
    boolean: new Set([]),
    multi: new Set(["profile"]),
  },
  doctor: {
    value: new Set(["env-file", "compose-file", "health-url", "timeout"]),
    boolean: new Set(["offline", "no-network", "live", "json"]),
    multi: new Set(["profile"]),
  },
  backup: {
    value: new Set(["env-file", "compose-file", "out", "volumes"]),
    boolean: new Set([]),
    multi: new Set(["profile"]),
  },
  restore: {
    value: new Set(["env-file", "compose-file", "from"]),
    boolean: new Set(["yes", "dry-run", "no-start"]),
    multi: new Set(["profile"]),
  },
  upgrade: {
    value: new Set(["env-file", "compose-file", "to", "health-url", "timeout"]),
    boolean: new Set(["dry-run"]),
    multi: new Set(["profile"]),
  },
  "hub-token": {
    value: new Set(["env-file"]),
    boolean: new Set(["rotate"]),
    multi: new Set([]),
  },
  version: {
    value: new Set([]),
    boolean: new Set(["json"]),
    multi: new Set([]),
  },
};

function kebabToCamel(name) {
  return name.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
}

export function parseArgv(argv, command) {
  const spec = FLAG_SPECS[command];
  if (!spec) {
    throw new CliError(`Unknown command: ${command}`);
  }
  const options = {};
  const positionals = [];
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
    if (arg === "-f" && command === "logs") {
      options.follow = true;
      continue;
    }
    if (arg.startsWith("--")) {
      const raw = arg.slice(2);
      const equalsIndex = raw.indexOf("=");
      const name = equalsIndex >= 0 ? raw.slice(0, equalsIndex) : raw;
      const inline = equalsIndex >= 0 ? raw.slice(equalsIndex + 1) : undefined;
      const key = kebabToCamel(name);
      if (spec.boolean.has(name)) {
        if (inline !== undefined) {
          const normalized = inline.trim().toLowerCase();
          if (["1", "true", "yes", "on"].includes(normalized)) {
            options[key] = true;
          } else if (["0", "false", "no", "off"].includes(normalized)) {
            options[key] = false;
          } else {
            throw new CliError(`Option --${name} expects a boolean value`);
          }
        } else {
          options[key] = true;
        }
        continue;
      }
      if (spec.value.has(name) || spec.multi.has(name)) {
        const value = inline ?? argv[index + 1];
        if (value === undefined || (inline === undefined && value.startsWith("--"))) {
          throw new CliError(`Missing value for --${name}`);
        }
        if (inline === undefined) {
          index += 1;
        }
        if (spec.multi.has(name)) {
          options[key] = Array.isArray(options[key]) ? [...options[key], value] : [value];
        } else {
          options[key] = value;
        }
        continue;
      }
      throw new CliError(`Unknown option --${name}. Run with --help for usage.`);
    }
    if (arg.startsWith("-") && arg !== "-") {
      throw new CliError(`Unknown option ${arg}. Run with --help for usage.`);
    }
    positionals.push(arg);
  }
  return { options, positionals, help };
}

function parseTimeoutMs(raw) {
  if (raw === undefined) {
    return undefined;
  }
  const text = String(raw).trim();
  if (!/^\d+$/.test(text) || Number(text) <= 0) {
    throw new CliError("--timeout must be a positive number of seconds");
  }
  return Number(text) * 1000;
}

function parseMillisFlag(raw) {
  if (raw === undefined) {
    return undefined;
  }
  const text = String(raw).trim();
  if (!/^\d+$/.test(text) || Number(text) <= 0) {
    throw new CliError("--timeout must be a positive number of milliseconds");
  }
  return Number(text);
}

async function promptRestoreConfirmation(message) {
  if (!process.stdin.isTTY) {
    return false;
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await rl.question(`${message}\nType "restore" to continue: `);
    return answer.trim().toLowerCase() === "restore" || answer.trim().toLowerCase() === "yes";
  } finally {
    rl.close();
  }
}

function makeRunner(deps) {
  if (deps.runner) {
    return deps.runner;
  }
  return createDockerRunner({
    platform: deps.platform,
    spawnSyncImpl: deps.spawnSyncImpl,
    env: deps.processEnv,
    cwd: deps.cwd,
  });
}

function resolveCommandPaths(options, deps) {
  return resolveSelfhostPaths({
    repoRoot: deps.repoRoot ?? REPO_ROOT,
    cwd: deps.cwd ?? process.cwd(),
    envFile: options.envFile,
    composeFile: options.composeFile,
  });
}

function loadCommandEnv(options, deps) {
  const paths = resolveCommandPaths(options, deps);
  if (!existsSync(paths.envFile)) {
    throw new EnvFileError(
      `Env file not found at ${paths.envFile}. Run \`pnpm selfhost:init\` first.`,
      "ENOENT",
    );
  }
  return { paths, env: readEnvFile(paths.envFile) };
}

async function runInitCommand(options, positionals, io, deps) {
  if (positionals.length > 0) {
    throw new CliError(`Unexpected argument: ${positionals[0]}`);
  }
  const result = await runInit({
    flags: options,
    processEnv: deps.processEnv ?? process.env,
    repoRoot: deps.repoRoot ?? REPO_ROOT,
    cwd: deps.cwd ?? process.cwd(),
    envFile: options.envFile,
    composeFile: options.composeFile,
    stdout: io.out,
    stderr: io.err,
    runner: options.up || options.bootstrap ? makeRunner(deps) : undefined,
    detectLan: deps.detectLan,
  });
  return { exitCode: result.wrote ? 0 : 0 };
}

async function runUpCommand(options, positionals, _io, deps) {
  const { paths, env } = loadCommandEnv(options, deps);
  const profiles = resolveProfiles(env, options.profile ?? []);
  const args = composeCommand(
    { composeFile: paths.composeFile, envFile: paths.envFile, profiles },
    ["up", "-d"],
  );
  if (!options.noWait) {
    const waitTimeout = options.waitTimeout ?? "180";
    if (!/^\d+$/.test(String(waitTimeout))) {
      throw new CliError("--wait-timeout must be a positive integer number of seconds");
    }
    args.push("--wait", "--wait-timeout", String(waitTimeout));
  }
  args.push(...positionals);
  ensureCommandSuccess(
    makeRunner(deps)(args, { encoding: "utf8", stdio: "inherit" }),
    "docker compose up",
  );
  return { exitCode: 0 };
}

async function runDownCommand(options, positionals, _io, deps) {
  if (positionals.length > 0) {
    throw new CliError(`Unexpected argument: ${positionals[0]}`);
  }
  const { paths, env } = loadCommandEnv(options, deps);
  const profiles = resolveProfiles(env, options.profile ?? []);
  const subcommand = ["down", "--remove-orphans"];
  if (options.volumes) {
    subcommand.push("--volumes");
  }
  const args = composeCommand(
    { composeFile: paths.composeFile, envFile: paths.envFile, profiles },
    subcommand,
  );
  ensureCommandSuccess(
    makeRunner(deps)(args, { encoding: "utf8", stdio: "inherit" }),
    "docker compose down",
  );
  return { exitCode: 0 };
}

async function runLogsCommand(options, positionals, _io, deps) {
  const { paths, env } = loadCommandEnv(options, deps);
  const profiles = resolveProfiles(env, options.profile ?? []);
  const subcommand = ["logs"];
  if (options.follow) {
    subcommand.push("--follow");
  }
  subcommand.push("--tail", options.tail ?? "100", ...positionals);
  const args = composeCommand(
    { composeFile: paths.composeFile, envFile: paths.envFile, profiles },
    subcommand,
  );
  ensureCommandSuccess(
    makeRunner(deps)(args, { encoding: "utf8", stdio: "inherit" }),
    "docker compose logs",
  );
  return { exitCode: 0 };
}

async function runPsCommand(options, positionals, io, deps) {
  const { paths, env } = loadCommandEnv(options, deps);
  const profiles = resolveProfiles(env, options.profile ?? []);
  const args = composeCommand(
    { composeFile: paths.composeFile, envFile: paths.envFile, profiles },
    ["ps", ...positionals],
  );
  const result = makeRunner(deps)(args, { encoding: "utf8" });
  ensureCommandSuccess(result, "docker compose ps");
  if (result.stdout) {
    io.out(String(result.stdout).trimEnd());
  }
  return { exitCode: 0 };
}

async function runDoctorCommand(options, positionals, io, deps) {
  if (positionals.length > 0) {
    throw new CliError(`Unexpected argument: ${positionals[0]}`);
  }
  const paths = resolveCommandPaths(options, deps);
  const timeoutMs = parseMillisFlag(options.timeout) ?? deps.doctorTimeoutMs;
  const report = await runDoctor({
    envFile: paths.envFile,
    composeFile: paths.composeFile,
    extraProfiles: options.profile ?? [],
    offline: Boolean(options.offline || options.noNetwork),
    live: Boolean(options.live),
    runner: makeRunner(deps),
    probes: deps.probes,
    fetchImpl: deps.fetchImpl,
    healthUrl: options.healthUrl,
    timeoutMs,
  });
  if (options.json) {
    io.out(JSON.stringify(report, null, 2));
  } else {
    for (const line of formatDoctorReport(report)) {
      io.out(line);
    }
  }
  return { exitCode: report.ok ? 0 : 1 };
}

async function runBackupCommand(options, positionals, io, deps) {
  if (positionals.length > 0) {
    throw new CliError(`Unexpected argument: ${positionals[0]}`);
  }
  const { paths, env } = loadCommandEnv(options, deps);
  const backupRoot = options.out
    ? resolve(deps.cwd ?? process.cwd(), options.out)
    : deps.backupRoot;
  const volumes = options.volumes
    ? String(options.volumes)
        .split(",")
        .map((entry) => entry.trim())
        .filter(Boolean)
    : undefined;
  const result = await runBackup({
    env,
    envFile: paths.envFile,
    composeFile: paths.composeFile,
    profiles: options.profile ?? [],
    runner: makeRunner(deps),
    backupRoot,
    now: deps.now,
    volumes,
    repoRoot: deps.repoRoot ?? REPO_ROOT,
    log: io.out,
  });
  return { exitCode: 0, result };
}

async function runRestoreCommand(options, positionals, io, deps) {
  const { paths, env } = loadCommandEnv(options, deps);
  const from = options.from ?? positionals[0];
  const backupRoot = deps.backupRoot ?? resolve(deps.repoRoot ?? REPO_ROOT, DEFAULT_BACKUP_ROOT);
  const backupDir = from ? resolve(deps.cwd ?? process.cwd(), from) : findLatestBackup(backupRoot);
  if (!backupDir) {
    throw new CliError(
      `No backup directory specified and none found under ${backupRoot}. Use --from <backup-dir>.`,
    );
  }
  const confirm =
    options.yes || options.dryRun
      ? undefined
      : (deps.confirm ??
        (process.stdin.isTTY
          ? ({ manifest }) =>
              promptRestoreConfirmation(
                `Restore backup from ${manifest.createdAt}? This replaces the database and volumes.`,
              )
          : undefined));
  const result = await runRestore({
    env,
    envFile: paths.envFile,
    composeFile: paths.composeFile,
    profiles: options.profile ?? [],
    runner: makeRunner(deps),
    backupDir,
    yes: Boolean(options.yes),
    confirm,
    dryRun: Boolean(options.dryRun),
    noStart: Boolean(options.noStart),
    log: io.out,
  });
  if (result.dryRun) {
    io.out(
      `[selfhost:restore] Backup verified (${result.manifest.database.totalRows} rows, ${result.manifest.volumes.length} volume(s)); dry run made no changes.`,
    );
  }
  return { exitCode: 0, result };
}

async function runUpgradeCommand(options, positionals, io, deps) {
  if (positionals.length > 0) {
    throw new CliError(`Unexpected argument: ${positionals[0]}`);
  }
  const { paths, env } = loadCommandEnv(options, deps);
  const timeoutMs = parseTimeoutMs(options.timeout) ?? 120_000;
  const result = await runUpgrade({
    env,
    envFile: paths.envFile,
    composeFile: paths.composeFile,
    profiles: options.profile ?? [],
    to: options.to,
    dryRun: Boolean(options.dryRun),
    runner: makeRunner(deps),
    healthUrl: options.healthUrl,
    timeoutMs,
    fetchImpl: deps.fetchImpl,
    sleep: deps.sleep,
    now: deps.now,
    log: io.out,
  });
  if (result.dryRun) {
    io.out(
      `[selfhost:upgrade] Dry run: ${result.fromVersion} -> ${result.toVersion} (health ${result.healthUrl})`,
    );
    for (const step of result.steps) {
      io.out(`[selfhost:upgrade]   ${step.description}: ${formatCommand(step.command)}`);
    }
    io.out(result.rollbackInstructions);
  }
  return { exitCode: 0, result };
}

async function runHubTokenCommand(options, positionals, io, deps) {
  if (positionals.length > 0) {
    throw new CliError(`Unexpected argument: ${positionals[0]}`);
  }
  const paths = resolveCommandPaths(options, deps);
  const result = await runHubToken({
    envFile: paths.envFile,
    rotate: Boolean(options.rotate),
    stdout: io.out,
  });
  return { exitCode: 0, result };
}

function printRootUsage(io) {
  for (const line of ROOT_USAGE.split("\n")) {
    io.out(line);
  }
}

function printCommandHelp(command, io) {
  const text = COMMAND_HELP[command];
  if (!text) {
    return false;
  }
  for (const line of text.split("\n")) {
    io.out(line);
  }
  return true;
}

export async function runCli(argv, deps = {}) {
  const io = deps.io ?? {
    out: (line) => console.log(line),
    err: (line) => console.error(line),
  };
  try {
    if (argv.length === 0) {
      printRootUsage(io);
      return 0;
    }
    const first = argv[0];
    if (first === "-h" || first === "--help" || first === "help") {
      if (first === "help" && argv[1]) {
        const command = argv[1] === "setup" ? "init" : argv[1];
        if (!printCommandHelp(command, io)) {
          throw new CliError(`Unknown command: ${argv[1]}`);
        }
        return 0;
      }
      printRootUsage(io);
      return 0;
    }
    if (first === "--version" || first === "-V") {
      io.out(`Vif self-host CLI ${CLI_VERSION}`);
      return 0;
    }
    const command = first === "setup" ? "init" : first;
    if (!FLAG_SPECS[command]) {
      throw new CliError(`Unknown command: ${first}. Run with --help for usage.`);
    }
    const parsed = parseArgv(argv.slice(1), command);
    if (parsed.help) {
      printCommandHelp(command, io);
      return 0;
    }
    switch (command) {
      case "init":
        return (await runInitCommand(parsed.options, parsed.positionals, io, deps)).exitCode;
      case "up":
        return (await runUpCommand(parsed.options, parsed.positionals, io, deps)).exitCode;
      case "down":
        return (await runDownCommand(parsed.options, parsed.positionals, io, deps)).exitCode;
      case "logs":
        return (await runLogsCommand(parsed.options, parsed.positionals, io, deps)).exitCode;
      case "ps":
        return (await runPsCommand(parsed.options, parsed.positionals, io, deps)).exitCode;
      case "doctor":
        return (await runDoctorCommand(parsed.options, parsed.positionals, io, deps)).exitCode;
      case "backup":
        return (await runBackupCommand(parsed.options, parsed.positionals, io, deps)).exitCode;
      case "restore":
        return (await runRestoreCommand(parsed.options, parsed.positionals, io, deps)).exitCode;
      case "upgrade":
        return (await runUpgradeCommand(parsed.options, parsed.positionals, io, deps)).exitCode;
      case "hub-token":
        return (await runHubTokenCommand(parsed.options, parsed.positionals, io, deps)).exitCode;
      case "version": {
        if (parsed.positionals.length > 0) {
          throw new CliError(`Unexpected argument: ${parsed.positionals[0]}`);
        }
        if (parsed.options.json) {
          io.out(JSON.stringify(getVersionInfo(), null, 2));
        } else {
          for (const line of formatVersion().split("\n")) {
            io.out(line);
          }
        }
        return 0;
      }
      default:
        throw new CliError(`Unknown command: ${command}`);
    }
  } catch (error) {
    if (error instanceof CliError) {
      io.err(`[selfhost] ${error.message}`);
      return error.exitCode ?? 2;
    }
    if (error instanceof EnvFileError) {
      io.err(`[selfhost] ${error.message}`);
      return 1;
    }
    if (error instanceof CommandError) {
      io.err(`[selfhost] ${error.message}`);
      return error.status || 1;
    }
    io.err(`[selfhost] ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

const isEntrypoint = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  const exitCode = await runCli(process.argv.slice(2));
  process.exitCode = exitCode;
}
