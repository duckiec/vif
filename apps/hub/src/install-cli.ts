import { spawnSync } from "node:child_process";
import {
  createInstallPlan,
  type InstallerOverrides,
  type InstallerPlatform,
  writeInstallPlan,
} from "./installer.js";

interface CliArgs {
  overrides: InstallerOverrides;
  print: boolean;
  write: boolean;
  apply: boolean;
  help: boolean;
}

const HELP = `Vif Venue Hub installer

Usage:
  node dist/install-cli.js --platform <launchd|systemd> [options]

Options:
  --platform <launchd|systemd>  Service manager (default: current OS)
  --print                       Print unit + env template without writing (default)
  --write                       Write the unit file and env template
  --apply                       Write files and run service-manager commands (root)
  --user <name>                 Run the service as this user (recommended)
  --node <path>                 Node 22 binary (default: current node)
  --entry <path>                Compiled hub entry (default: dist/main.js)
  --working-dir <path>          Service working directory
  --data-dir <path>             Hub SQLite data directory
  --log-dir <path>              Log directory
  --env-file <path>             Hub env file path
  --unit-path <path>            Service unit/plist path
  --port <n>                    Hub HTTP port (default: 4000)
  --host <addr>                 Hub bind address (default: 0.0.0.0)
  --venue-id <id>               Venue id (default: ven_maison_orme)
  --venue-name <name>           Venue display name
  --cloud-url <url>             Cloud API base URL
  --help                        Show this help

Examples:
  sudo node apps/hub/dist/install-cli.js --platform launchd --user vifhub --apply
  sudo node apps/hub/dist/install-cli.js --platform systemd --user vifhub --apply
`;

function parseCliArgs(argv: ReadonlyArray<string>): CliArgs {
  const overrides: InstallerOverrides = {};
  let print = false;
  let write = false;
  let apply = false;
  let help = false;

  const next = (index: number, flag: string): string => {
    const value = argv[index + 1];
    if (value === undefined || value.startsWith("--")) {
      throw new Error(`${flag} requires a value`);
    }
    return value;
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === undefined) {
      continue;
    }
    switch (arg) {
      case "--print":
        print = true;
        break;
      case "--write":
        write = true;
        break;
      case "--apply":
        apply = true;
        break;
      case "--help":
      case "-h":
        help = true;
        break;
      case "--platform": {
        const value = next(index, arg);
        if (value !== "launchd" && value !== "systemd") {
          throw new Error("--platform must be launchd or systemd");
        }
        overrides.platform = value as InstallerPlatform;
        index += 1;
        break;
      }
      case "--user":
        overrides.user = next(index, arg);
        index += 1;
        break;
      case "--node":
        overrides.nodePath = next(index, arg);
        index += 1;
        break;
      case "--entry":
        overrides.entryPath = next(index, arg);
        index += 1;
        break;
      case "--working-dir":
        overrides.workingDir = next(index, arg);
        index += 1;
        break;
      case "--data-dir":
        overrides.dataDir = next(index, arg);
        index += 1;
        break;
      case "--log-dir":
        overrides.logDir = next(index, arg);
        index += 1;
        break;
      case "--env-file":
        overrides.envPath = next(index, arg);
        index += 1;
        break;
      case "--unit-path":
        overrides.unitPath = next(index, arg);
        index += 1;
        break;
      case "--port": {
        const value = Number.parseInt(next(index, arg), 10);
        if (!Number.isInteger(value) || value <= 0 || value > 65_535) {
          throw new Error("--port must be an integer between 1 and 65535");
        }
        overrides.port = value;
        index += 1;
        break;
      }
      case "--host":
        overrides.host = next(index, arg);
        index += 1;
        break;
      case "--venue-id":
        overrides.venueId = next(index, arg);
        index += 1;
        break;
      case "--venue-name":
        overrides.venueName = next(index, arg);
        index += 1;
        break;
      case "--cloud-url":
        overrides.cloudApiUrl = next(index, arg);
        index += 1;
        break;
      default:
        throw new Error(`Unknown option: ${arg}`);
    }
  }

  if (!print && !write && !apply) {
    print = true;
  }
  return { overrides, print, write, apply, help };
}

function printPlan(plan: ReturnType<typeof createInstallPlan>): void {
  console.log(`# Vif Venue Hub install plan (${plan.platform})`);
  for (const file of plan.files) {
    console.log(`\n# ${file.path} (mode ${file.mode.toString(8)})`);
    console.log(file.content.trimEnd());
  }
  console.log("\n# Commands (run as root / with sudo):");
  for (const command of plan.commands) {
    console.log(command);
  }
  console.log("\n# Uninstall commands:");
  for (const command of plan.uninstallCommands) {
    console.log(command);
  }
  console.log("\n# Notes:");
  for (const note of plan.notes) {
    console.log(`- ${note}`);
  }
}

function main(): void {
  let args: CliArgs;
  try {
    args = parseCliArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`[vif-hub-install] ${error instanceof Error ? error.message : String(error)}`);
    console.error(HELP);
    process.exitCode = 1;
    return;
  }
  if (args.help) {
    console.log(HELP);
    return;
  }
  const plan = createInstallPlan(args.overrides);
  if (args.print) {
    printPlan(plan);
  }
  if (!args.write && !args.apply) {
    return;
  }
  const isRoot = typeof process.getuid === "function" ? process.getuid() === 0 : true;
  if (args.apply && process.platform === "win32") {
    console.error("[vif-hub-install] --apply is supported on macOS and Linux only.");
    process.exitCode = 1;
    return;
  }
  if (args.apply && !isRoot) {
    console.error("[vif-hub-install] --apply must run as root (use sudo).");
    process.exitCode = 1;
    return;
  }
  const result = writeInstallPlan(plan);
  for (const file of result.written) {
    console.log(`[vif-hub-install] wrote ${file}`);
  }
  for (const file of result.skipped) {
    console.log(`[vif-hub-install] kept existing ${file}`);
  }
  if (!args.apply) {
    console.log(
      "[vif-hub-install] files written; run the commands from --print with sudo to enable.",
    );
    return;
  }
  const user = args.overrides.user?.trim();
  if (user) {
    const ownershipSteps: Array<{ command: string; args: string[] }> = [
      { command: "chown", args: ["-R", user, plan.dataDir] },
      { command: "chown", args: ["-R", user, plan.logDir] },
      { command: "chown", args: [user, plan.envPath] },
      { command: "chmod", args: ["600", plan.envPath] },
    ];
    for (const step of ownershipSteps) {
      console.log(`[vif-hub-install] $ ${step.command} ${step.args.join(" ")}`);
      const outcome = spawnSync(step.command, step.args, { stdio: "inherit" });
      if (outcome.status !== 0) {
        console.error(
          `[vif-hub-install] ownership step failed (${outcome.status ?? "unknown"}): ${step.command}`,
        );
        process.exitCode = 1;
        return;
      }
    }
  }
  for (const command of plan.commands) {
    console.log(`[vif-hub-install] $ ${command}`);
    const outcome = spawnSync(command, { stdio: "inherit", shell: true });
    if (outcome.status !== 0) {
      console.error(
        `[vif-hub-install] command failed (${outcome.status ?? "unknown"}): ${command}`,
      );
      process.exitCode = 1;
      return;
    }
  }
  console.log(`[vif-hub-install] ${plan.label} installed.`);
}

main();
