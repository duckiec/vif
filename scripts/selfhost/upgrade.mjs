import { CommandError, composeCommand, ensureCommandSuccess, resolveProfiles } from "./compose.mjs";
import {
  CLI_VERSION,
  COMPOSE_PROJECT,
  DEFAULT_COMPOSE_FILE,
  DEFAULT_ENV_FILE,
} from "./constants.mjs";
import { patchEnvFile } from "./env-file.mjs";
import { pollHealth, resolveHealthUrl } from "./health.mjs";

export class UpgradeError extends Error {
  constructor(message, code = "UPGRADE_ERROR") {
    super(message);
    this.name = "UpgradeError";
    this.code = code;
  }
}

const SAFE_IMAGE_TAG = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

export function validateImageTag(tag) {
  const value = String(tag ?? "").trim();
  if (!value) {
    throw new UpgradeError("A target image tag is required (use --to <tag>).");
  }
  if (value === "latest" || value === "." || value === ".." || !SAFE_IMAGE_TAG.test(value)) {
    throw new UpgradeError("Image tag must be a pinned tag such as 0.1.0 or v0.2.1 (not latest)");
  }
  return value;
}

export function formatRollbackInstructions({
  fromVersion,
  toVersion,
  envFile = DEFAULT_ENV_FILE,
  composeFile = DEFAULT_COMPOSE_FILE,
}) {
  return [
    `Rollback ${toVersion} -> ${fromVersion}:`,
    `  1. Restore the previous image tag: set VIF_VERSION=${fromVersion} in ${envFile} (or run: pnpm selfhost:upgrade --to ${fromVersion}).`,
    `  2. Recreate containers: pnpm selfhost:up (or docker compose -p ${COMPOSE_PROJECT} -f ${composeFile} --env-file ${envFile} up -d --wait).`,
    "  3. Migrations are forward-only: if the newer release changed the schema, restore a pre-upgrade backup with: pnpm selfhost:restore --from <backup-dir> --yes",
    "  4. Verify health with: pnpm selfhost:doctor --live (readiness endpoint /readyz).",
  ].join("\n");
}

export function buildUpgradePlan({
  env = {},
  composeFile,
  envFile,
  project = COMPOSE_PROJECT,
  to,
  profiles = [],
  healthUrl,
  waitTimeoutSeconds = 180,
}) {
  const fromVersion = env.VIF_VERSION?.trim() || CLI_VERSION;
  const toVersion = validateImageTag(to ?? fromVersion);
  const effectiveProfiles = resolveProfiles(env, profiles);
  const context = { composeFile, envFile, project, profiles: effectiveProfiles };
  const steps = [
    {
      id: "pull",
      description: `Pull pinned images (${toVersion})`,
      args: composeCommand(context, ["pull"]),
    },
    {
      id: "migrate",
      description: "Run one-shot database migrations",
      args: composeCommand(context, ["run", "--rm", "migrate"]),
    },
    {
      id: "up",
      description: "Recreate and start the stack",
      args: composeCommand(context, [
        "up",
        "-d",
        "--wait",
        "--wait-timeout",
        String(waitTimeoutSeconds),
      ]),
    },
  ];
  const resolvedHealthUrl = resolveHealthUrl({ env, healthUrl });
  const rollbackInstructions = formatRollbackInstructions({
    fromVersion,
    toVersion,
    envFile,
    composeFile,
  });
  return {
    fromVersion,
    toVersion,
    healthUrl: resolvedHealthUrl,
    profiles: effectiveProfiles,
    steps,
    rollbackInstructions,
  };
}

export async function runUpgrade({
  env = {},
  envFile,
  composeFile,
  project = COMPOSE_PROJECT,
  to,
  profiles = [],
  dryRun = false,
  runner,
  healthUrl,
  timeoutMs = 120_000,
  pollIntervalMs = 2000,
  fetchImpl = globalThis.fetch,
  sleep,
  now,
  log = () => {},
}) {
  const plan = buildUpgradePlan({
    env,
    composeFile,
    envFile,
    project,
    to,
    profiles,
    healthUrl,
  });
  if (dryRun) {
    return {
      dryRun: true,
      fromVersion: plan.fromVersion,
      toVersion: plan.toVersion,
      healthUrl: plan.healthUrl,
      profiles: plan.profiles,
      steps: plan.steps.map((step) => ({
        id: step.id,
        description: step.description,
        command: ["docker", ...step.args],
      })),
      rollbackInstructions: plan.rollbackInstructions,
    };
  }
  if (typeof runner !== "function") {
    throw new UpgradeError("Docker runner is required for upgrade.");
  }
  const envOverrides = { VIF_VERSION: plan.toVersion };
  const completedSteps = [];
  for (const step of plan.steps) {
    log(`[selfhost:upgrade] ${step.description}...`);
    let result;
    try {
      result = runner(step.args, { encoding: "utf8", env: envOverrides });
    } catch (error) {
      throw new UpgradeError(
        `Upgrade step "${step.id}" failed: ${error instanceof Error ? error.message : String(error)}\n${plan.rollbackInstructions}`,
      );
    }
    try {
      ensureCommandSuccess(result, `compose ${step.id}`);
    } catch (error) {
      const message = error instanceof CommandError ? error.message : String(error);
      throw new UpgradeError(
        `Upgrade step "${step.id}" failed: ${message}\n${plan.rollbackInstructions}`,
      );
    }
    completedSteps.push(step.id);
  }

  const health = await pollHealth({
    url: plan.healthUrl,
    timeoutMs,
    intervalMs: pollIntervalMs,
    fetchImpl,
    ...(sleep ? { sleep } : {}),
    ...(now ? { now } : {}),
  });
  if (!health.healthy) {
    throw new UpgradeError(
      `Upgrade health check failed at ${plan.healthUrl} after ${health.attempts} attempt(s) (${health.detail}).\n${plan.rollbackInstructions}`,
      "EHEALTH",
    );
  }

  if (envFile) {
    try {
      patchEnvFile(envFile, {
        VIF_VERSION: plan.toVersion,
        VIF_RELEASE: plan.toVersion,
      });
    } catch (error) {
      throw new UpgradeError(
        `Upgrade containers are healthy but the env file could not be updated: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  log(
    `[selfhost:upgrade] Upgraded ${plan.fromVersion} -> ${plan.toVersion}; readiness healthy at ${plan.healthUrl} (HTTP ${health.status}, ${health.attempts} attempt(s)).`,
  );
  log(plan.rollbackInstructions);
  return {
    dryRun: false,
    fromVersion: plan.fromVersion,
    toVersion: plan.toVersion,
    healthUrl: plan.healthUrl,
    health,
    steps: completedSteps,
    rollbackInstructions: plan.rollbackInstructions,
    envFile,
  };
}
