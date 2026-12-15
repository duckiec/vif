#!/usr/bin/env node
/**
 * Local infrastructure launcher for Postgres, Redis, MinIO, and Mailpit.
 *
 * On Windows the stack runs in Docker inside WSL (default distro; override with
 * VIF_WSL_DISTRO) so images, containers, and volumes never touch the Windows
 * installation. On Linux/macOS it calls docker compose directly.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const composeFile = "docker-compose.yml";

const commands = {
  up: ["compose", "-f", composeFile, "up", "-d", "--wait", "--wait-timeout", "180"],
  down: ["compose", "-f", composeFile, "down", "--remove-orphans"],
  ps: ["compose", "-f", composeFile, "ps"],
  logs: ["compose", "-f", composeFile, "logs", "--tail", "100"],
};

const action = process.argv[2] ?? "up";
const compose = commands[action];
if (!compose) {
  console.error(
    `Unknown infra action: ${action}. Use one of: ${Object.keys(commands).join(", ")}.`,
  );
  process.exit(2);
}

if (!existsSync(resolve(repoRoot, composeFile))) {
  console.error(`[infra] ${composeFile} not found in ${repoRoot}`);
  process.exit(1);
}

function run(command, args) {
  const result = spawnSync(command, args, { stdio: "inherit", cwd: repoRoot });
  if (result.error) {
    console.error(`[infra] Failed to start ${command}: ${result.error.message}`);
    return 1;
  }
  return result.status ?? 1;
}

if (process.platform === "win32") {
  const distroArgs = process.env.VIF_WSL_DISTRO ? ["-d", process.env.VIF_WSL_DISTRO] : [];
  const repoForWsl = repoRoot.replaceAll("\\", "/");
  const shellQuote = (value) => `'${value.replaceAll("'", "'\\''")}'`;
  const composeArgs = compose.map(shellQuote).join(" ");
  const script = `cd "$(wslpath -a ${shellQuote(repoForWsl)})" && exec docker ${composeArgs}`;
  const status = run("wsl.exe", [...distroArgs, "-e", "bash", "-lc", script]);
  if (status !== 0) {
    console.error("[infra] Docker inside WSL failed.");
    console.error("[infra] Ensure WSL is running and the Docker daemon is active inside it:");
    console.error("[infra]   wsl -- sudo systemctl start docker");
    console.error("[infra] Override the distro with VIF_WSL_DISTRO=<name>.");
  }
  process.exit(status);
}

process.exit(run("docker", compose));
