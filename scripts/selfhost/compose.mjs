import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";
import {
  COMPOSE_PROJECT,
  DEFAULT_COMPOSE_FILE,
  DEFAULT_ENV_FILE,
  REPO_ROOT,
} from "./constants.mjs";

const SHELL_QUOTE = (value) => `'${String(value).replaceAll("'", "'\\''")}'`;
const WINDOWS_PATH_PATTERN = /^(?:[A-Za-z]:[\\/]|\\\\)/;

function normalizeSpawnResult(result, encoding, stdio) {
  if (stdio === "inherit") {
    return {
      status: result.status ?? 1,
      stdout: undefined,
      stderr: undefined,
      ...(result.error ? { error: result.error } : {}),
    };
  }
  const asText = (value) => {
    if (value === undefined || value === null) {
      return "";
    }
    return Buffer.isBuffer(value) ? value.toString("utf8") : String(value);
  };
  if (result.error) {
    return {
      status: result.status ?? 1,
      stdout: encoding === "buffer" ? Buffer.alloc(0) : "",
      stderr: result.error.message,
      error: result.error,
    };
  }
  if (encoding === "buffer") {
    const stdout = result.stdout;
    return {
      status: result.status ?? 1,
      stdout: Buffer.isBuffer(stdout)
        ? stdout
        : stdout === undefined || stdout === null
          ? Buffer.alloc(0)
          : Buffer.from(String(stdout)),
      stderr: asText(result.stderr),
    };
  }
  return {
    status: result.status ?? 1,
    stdout: asText(result.stdout),
    stderr: asText(result.stderr),
  };
}

/**
 * Creates a synchronous docker runner. On Windows it delegates to Docker inside
 * WSL (like `scripts/infra.mjs`), converting Windows paths to WSL paths inside
 * the generated bash script. All callers pass the runner explicitly so tests can
 * inject a fake implementation instead of touching Docker.
 */
export function createDockerRunner({
  platform = process.platform,
  env = process.env,
  cwd = REPO_ROOT,
  spawnSyncImpl = spawnSync,
  wslDistro = env.VIF_WSL_DISTRO,
  dockerBin = env.VIF_DOCKER_BIN || "docker",
} = {}) {
  return function runDocker(args, options = {}) {
    const { input, encoding = "utf8", env: envOverrides, cwd: runCwd, stdio } = options;
    const effectiveCwd = runCwd ?? cwd;
    if (platform === "win32") {
      const distroArgs = wslDistro ? ["-d", wslDistro] : [];
      const pathArg = (value) => {
        if (WINDOWS_PATH_PATTERN.test(value)) {
          return `"$(wslpath -a ${SHELL_QUOTE(value.replaceAll("\\", "/"))})"`;
        }
        return SHELL_QUOTE(value);
      };
      const overrideArgs = envOverrides
        ? Object.entries(envOverrides).map(
            ([key, value]) => `${SHELL_QUOTE(key)}=${SHELL_QUOTE(String(value))}`,
          )
        : [];
      const command =
        overrideArgs.length > 0
          ? `env ${overrideArgs.join(" ")} ${SHELL_QUOTE(dockerBin)}`
          : SHELL_QUOTE(dockerBin);
      const cd = `cd "$(wslpath -a ${SHELL_QUOTE(effectiveCwd.replaceAll("\\", "/"))})"`;
      const script = `${cd} && exec ${command} ${args.map(pathArg).join(" ")}`;
      const spawnOptions = {
        cwd: effectiveCwd,
        stdio: stdio ?? ["pipe", "pipe", "pipe"],
        ...(stdio === "inherit" ? {} : { encoding: encoding === "buffer" ? undefined : "utf8" }),
        maxBuffer: 512 * 1024 * 1024,
      };
      if (input !== undefined) {
        spawnOptions.input = input;
      }
      const result = spawnSyncImpl(
        "wsl.exe",
        [...distroArgs, "-e", "bash", "-lc", script],
        spawnOptions,
      );
      return normalizeSpawnResult(result, encoding, stdio);
    }
    const spawnOptions = {
      cwd: effectiveCwd,
      env: envOverrides ? { ...env, ...envOverrides } : env,
      stdio: stdio ?? ["pipe", "pipe", "pipe"],
      ...(stdio === "inherit" ? {} : { encoding: encoding === "buffer" ? undefined : "utf8" }),
      maxBuffer: 512 * 1024 * 1024,
    };
    if (input !== undefined) {
      spawnOptions.input = input;
    }
    const result = spawnSyncImpl(dockerBin, args, spawnOptions);
    return normalizeSpawnResult(result, encoding, stdio);
  };
}

export function resolveSelfhostPaths({
  repoRoot = REPO_ROOT,
  cwd = process.cwd(),
  envFile,
  composeFile,
} = {}) {
  const resolveOption = (value, fallback) => {
    if (!value) {
      return resolve(repoRoot, fallback);
    }
    return isAbsolute(value) ? value : resolve(cwd, value);
  };
  return {
    repoRoot,
    envFile: resolveOption(envFile, DEFAULT_ENV_FILE),
    composeFile: resolveOption(composeFile, DEFAULT_COMPOSE_FILE),
  };
}

export function normalizeProfileList(raw) {
  const input = Array.isArray(raw) ? raw : [raw];
  const profiles = [];
  for (const entry of input) {
    if (typeof entry !== "string") {
      continue;
    }
    for (const part of entry.split(",")) {
      const value = part.trim();
      if (value && !profiles.includes(value)) {
        profiles.push(value);
      }
    }
  }
  return profiles;
}

export function resolveProfiles(env = {}, extra = []) {
  const fromEnv = normalizeProfileList([env.COMPOSE_PROFILES ?? "", env.VIF_PROFILES ?? ""]);
  return normalizeProfileList([...fromEnv, ...(Array.isArray(extra) ? extra : [extra])]);
}

function envFileEnablesHttps(envFile) {
  if (!envFile) {
    return false;
  }
  try {
    return /^VIF_HTTPS=(?:true|1|yes|on)$/im.test(readFileSync(envFile, "utf8"));
  } catch {
    return false;
  }
}

export function composeBaseArgs({
  composeFile,
  envFile,
  project = COMPOSE_PROJECT,
  profiles = [],
  https,
}) {
  const args = ["compose", "-p", project, "-f", composeFile];
  const useHttps = https === true || (https === undefined && envFileEnablesHttps(envFile));
  if (useHttps) {
    const httpsOverride = resolve(dirname(composeFile), "compose.https.yml");
    if (existsSync(httpsOverride)) {
      args.push("-f", httpsOverride);
    }
  }
  if (envFile) {
    args.push("--env-file", envFile);
  }
  for (const profile of profiles) {
    args.push("--profile", profile);
  }
  return args;
}

export function composeCommand(options, subcommandArgs) {
  return [...composeBaseArgs(options), ...subcommandArgs];
}

export function formatCommand(args) {
  return args
    .map((arg) => (/^[A-Za-z0-9_./:@%+=,-]+$/.test(arg) ? arg : SHELL_QUOTE(arg)))
    .join(" ");
}

export class CommandError extends Error {
  constructor(message, result = {}) {
    super(message);
    this.name = "CommandError";
    this.status = result.status ?? 1;
    this.stdout = result.stdout;
    this.stderr = result.stderr;
  }
}

export function ensureCommandSuccess(result, label) {
  if (result.status === 0) {
    return result;
  }
  const detail = typeof result.stderr === "string" ? result.stderr.trim() : "";
  throw new CommandError(
    detail
      ? `${label} failed (exit ${result.status}): ${detail}`
      : `${label} failed (exit ${result.status})`,
    result,
  );
}
