#!/usr/bin/env node
/**
 * Vif deploy entry point (STEP-006).
 *
 * Cloud: `node scripts/deploy.mjs <preview|staging|production> [--pr N]`
 *   deploys the API (release_command runs migrations) and web app to Fly.io
 *   with flyctl, then polls the API /health check and web /login page.
 *
 * Local staging rehearsal: `node scripts/deploy.mjs staging --local`
 *   builds production artifacts, applies migrations, starts the production API
 *   and web server on loopback ports 3101/3100 with a staging environment, and
 *   verifies `/health` and `/login` before shutting both down. Used locally to
 *   prove the deploy path without cloud credentials.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { environments, previewApps } from "../deploy/environments.mjs";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const isWindows = process.platform === "win32";

function fail(message, code = 1) {
  console.error(`[deploy] ${message}`);
  process.exit(code);
}

function parseArgs(argv) {
  const [environmentName, ...rest] = argv;
  const options = { environmentName, local: false, dryRun: false, skipBuild: false, pr: undefined };
  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index];
    if (arg === "--local") {
      options.local = true;
    } else if (arg === "--dry-run") {
      options.dryRun = true;
    } else if (arg === "--skip-build") {
      options.skipBuild = true;
    } else if (arg === "--pr") {
      options.pr = rest[index + 1];
      index += 1;
    } else if (arg.startsWith("--pr=")) {
      options.pr = arg.slice(5);
    } else {
      fail(
        `Unknown option "${arg}". Usage: node scripts/deploy.mjs <preview|staging|production> [--pr N] [--local] [--dry-run] [--skip-build]`,
        2,
      );
    }
  }
  return options;
}

function resolveTarget(options) {
  const base = environments[options.environmentName];
  if (!base) {
    fail(
      `Unknown environment "${options.environmentName}". Use preview, staging, or production.`,
      2,
    );
  }
  if (options.environmentName === "preview") {
    if (!options.pr || !/^\d+$/.test(options.pr)) {
      fail("Preview deploys require a numeric PR number: --pr <number>.", 2);
    }
    const apps = previewApps(options.pr);
    return {
      environment: base,
      apiApp: apps.apiApp,
      webApp: apps.webApp,
      apiUrl: apps.apiUrl,
      webUrl: apps.webUrl,
      buildEnv: "preview",
      release: process.env.VIF_RELEASE ?? process.env.GITHUB_SHA ?? `pr-${options.pr}`,
    };
  }
  return {
    environment: base,
    apiApp: base.apiApp,
    webApp: base.webApp,
    apiUrl: base.apiUrl,
    webUrl: base.webUrl,
    buildEnv: base.name,
    release: process.env.VIF_RELEASE ?? process.env.GITHUB_SHA ?? "dev",
  };
}

function run(command, args, options = {}) {
  const spawnOptions = {
    cwd: repoRoot,
    stdio: "inherit",
    ...options,
  };
  const result =
    isWindows && command.endsWith(".cmd")
      ? // Windows .cmd shims need a shell; args here are fixed repo scripts only.
        spawnSync([command, ...args].join(" "), { ...spawnOptions, shell: true })
      : spawnSync(command, args, spawnOptions);
  if (result.error) {
    throw new Error(`Failed to run ${command}: ${result.error.message}`);
  }
  if ((result.status ?? 1) !== 0) {
    throw new Error(`${command} ${args.join(" ")} exited with code ${result.status}`);
  }
}

async function waitForHttp(url, check, { timeoutMs = 120_000, intervalMs = 1_500 } = {}) {
  const startedAt = Date.now();
  let lastError = "no response";
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(8_000) });
      const body = await response.text();
      const result = check(response.status, body);
      if (result === true) {
        return body;
      }
      lastError = typeof result === "string" ? result : `HTTP ${response.status}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, intervalMs));
  }
  throw new Error(`Timed out waiting for ${url}: ${lastError}`);
}

function apiHealthCheck(status, body) {
  if (status !== 200) {
    return `HTTP ${status}`;
  }
  try {
    const parsed = JSON.parse(body);
    return parsed.status === "ok" ? true : `status=${parsed.status}`;
  } catch {
    return "invalid JSON";
  }
}

function webLoginCheck(status, body) {
  if (status !== 200) {
    return `HTTP ${status}`;
  }
  return body.includes("Vif") || body.includes("Connexion") ? true : "login page missing";
}

async function deployCloud(target, options) {
  const { environment, apiApp, webApp, apiUrl, webUrl, release } = target;
  const apiConfig = resolve(repoRoot, environment.apiConfig);
  const webConfig = resolve(repoRoot, environment.webConfig);
  for (const path of [apiConfig, webConfig]) {
    if (!existsSync(path)) {
      fail(`Missing deploy config: ${path}`);
    }
  }

  const flyctl = process.env.FLYCTL_BIN ?? "flyctl";
  const apiArgs = [
    "deploy",
    "--remote-only",
    "--config",
    environment.apiConfig,
    "--app",
    apiApp,
    "--build-arg",
    `VIF_RELEASE=${release}`,
  ];
  const webArgs = [
    "deploy",
    "--remote-only",
    "--config",
    environment.webConfig,
    "--app",
    webApp,
    "--build-arg",
    `NEXT_PUBLIC_VIF_ENV=${target.buildEnv}`,
    "--build-arg",
    `NEXT_PUBLIC_VIF_RELEASE=${release}`,
  ];
  if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
    webArgs.push("--build-arg", `NEXT_PUBLIC_SENTRY_DSN=${process.env.NEXT_PUBLIC_SENTRY_DSN}`);
  }

  if (options.dryRun) {
    console.log(`[deploy] dry-run ${environment.name} preview=${options.pr ?? "-"}`);
    console.log(`[deploy] ${flyctl} ${apiArgs.join(" ")}`);
    if (environment.name === "preview") {
      console.log(`[deploy] ${flyctl} secrets set VIF_API_URL=${apiUrl} --stage --app ${webApp}`);
    }
    console.log(`[deploy] ${flyctl} ${webArgs.join(" ")}`);
    console.log(`[deploy] health checks: ${apiUrl}/health and ${webUrl}/login`);
    return;
  }

  if (!process.env.FLY_API_TOKEN) {
    fail("FLY_API_TOKEN is required for Fly.io deploys.");
  }
  const version = spawnSync(flyctl, ["version"], { encoding: "utf8" });
  if (version.error || version.status !== 0) {
    fail(`flyctl is required for cloud deploys: ${version.error?.message ?? "not found"}`);
  }

  if (environment.name === "preview") {
    run(flyctl, ["secrets", "set", `VIF_API_URL=${apiUrl}`, "--stage", "--app", webApp]);
  }
  run(flyctl, apiArgs);
  await waitForHttp(`${apiUrl}/health`, apiHealthCheck, { timeoutMs: 180_000 });
  run(flyctl, webArgs);
  await waitForHttp(`${webUrl}/login`, webLoginCheck, { timeoutMs: 120_000 });
  console.log(`[deploy] ${environment.name} healthy: ${apiUrl}/health, ${webUrl}/login`);
}

function stopChild(child) {
  if (!child || child.exitCode !== null) {
    return Promise.resolve();
  }
  return new Promise((resolveStop) => {
    const timer = setTimeout(() => {
      if (isWindows && child.pid) {
        spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
      } else {
        child.kill("SIGKILL");
      }
      resolveStop();
    }, 3_000);
    child.once("exit", () => {
      clearTimeout(timer);
      resolveStop();
    });
    if (isWindows && child.pid) {
      spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      child.kill("SIGTERM");
    }
  });
}

async function deployLocal(target, options) {
  const { environment } = target;
  if (environment.name === "production") {
    fail("Local rehearsal is only supported for staging/preview targets.", 2);
  }
  if (!environment.local) {
    fail(`Environment ${environment.name} has no local port configuration.`);
  }
  const apiPort = Number(process.env.STAGING_API_PORT ?? environment.local.apiPort);
  const webPort = Number(process.env.STAGING_WEB_PORT ?? environment.local.webPort);
  const baseApiUrl = `http://127.0.0.1:${apiPort}`;
  const baseWebUrl = `http://127.0.0.1:${webPort}`;
  const healthUrl = `${baseApiUrl}/health`;
  const loginUrl = `${baseWebUrl}/login`;

  const stagingEnv = {
    ...process.env,
    NODE_ENV: "production",
    VIF_ENV: environment.name === "preview" ? "preview" : "staging",
    DATABASE_URL: process.env.DATABASE_URL ?? "postgresql://vif:vif@localhost:5432/vif",
    REDIS_URL: process.env.REDIS_URL ?? "redis://localhost:6379",
    // Rehearsal-only strong secrets; real environments supply these via Fly secrets.
    AUTH_JWT_SECRET: process.env.AUTH_JWT_SECRET ?? "Rehearsal-Staging-Auth-Key-9fK2mQ7x-Vif-2026",
    INTEGRATION_ENCRYPTION_KEY:
      process.env.INTEGRATION_ENCRYPTION_KEY ?? "Rehearsal-Staging-Encrypt-Key-4tN8pW2z-Vif2026",
    LIGHTSPEED_WEBHOOK_SECRET:
      process.env.LIGHTSPEED_WEBHOOK_SECRET ?? "Rehearsal-Staging-Lightspeed-Webhook-Key-7rP3xV9m",
    MONERIS_WEBHOOK_SECRET:
      process.env.MONERIS_WEBHOOK_SECRET ?? "Rehearsal-Staging-Moneris-Webhook-Key-2kN6qW8z",
    TWILIO_WEBHOOK_SECRET:
      process.env.TWILIO_WEBHOOK_SECRET ?? "Rehearsal-Staging-Twilio-Webhook-Key-5mT9yB3v",
    POSTMARK_WEBHOOK_SECRET:
      process.env.POSTMARK_WEBHOOK_SECRET ?? "Rehearsal-Staging-Postmark-Webhook-Key-8cH4jL6p",
    API_HOST: "127.0.0.1",
    API_PORT: String(apiPort),
    VIF_API_URL: `http://127.0.0.1:${apiPort}`,
    PORT: String(webPort),
    LOG_LEVEL: process.env.LOG_LEVEL ?? "info",
    OBSERVABILITY_TEST_ROUTE: process.env.OBSERVABILITY_TEST_ROUTE ?? "1",
    NEXT_TELEMETRY_DISABLED: "1",
  };

  if (!options.skipBuild) {
    console.log("[deploy] building production artifacts (pnpm build)");
    run(isWindows ? "pnpm.cmd" : "pnpm", ["build"], { env: stagingEnv });
  }
  console.log("[deploy] applying migrations (pnpm db:migrate)");
  run(isWindows ? "pnpm.cmd" : "pnpm", ["db:migrate"], { env: stagingEnv });

  const apiOutput = [];
  const webOutput = [];
  let apiProcess;
  let webProcess;
  const capture = (bucket, chunk) => {
    const text = chunk.toString();
    bucket.push(text);
    if (bucket.length > 200) {
      bucket.shift();
    }
  };

  try {
    console.log(`[deploy] starting production API on ${baseApiUrl}`);
    apiProcess = spawn(process.execPath, [resolve(repoRoot, "apps/api/dist/main.js")], {
      cwd: repoRoot,
      env: stagingEnv,
      stdio: ["ignore", "pipe", "pipe"],
    });
    apiProcess.stdout.on("data", (chunk) => capture(apiOutput, chunk));
    apiProcess.stderr.on("data", (chunk) => capture(apiOutput, chunk));

    await waitForHttp(healthUrl, apiHealthCheck, { timeoutMs: 30_000, intervalMs: 500 });

    console.log(`[deploy] starting production web on ${baseWebUrl}`);
    const nextBin = resolve(repoRoot, "apps/web/node_modules/next/dist/bin/next");
    if (!existsSync(nextBin)) {
      throw new Error(`Next.js binary not found at ${nextBin}; run pnpm install and pnpm build.`);
    }
    webProcess = spawn(process.execPath, [nextBin, "start", "-p", String(webPort)], {
      cwd: resolve(repoRoot, "apps/web"),
      env: stagingEnv,
      stdio: ["ignore", "pipe", "pipe"],
    });
    webProcess.stdout.on("data", (chunk) => capture(webOutput, chunk));
    webProcess.stderr.on("data", (chunk) => capture(webOutput, chunk));

    await waitForHttp(loginUrl, webLoginCheck, { timeoutMs: 30_000, intervalMs: 500 });
    console.log(`[deploy] staging (local rehearsal) healthy: ${healthUrl}, ${loginUrl}`);
  } catch (error) {
    console.error(
      `[deploy] local staging failed: ${error instanceof Error ? error.message : error}`,
    );
    if (apiOutput.length > 0) {
      console.error(`[deploy] api output:\n${apiOutput.join("").slice(-4000)}`);
    }
    if (webOutput.length > 0) {
      console.error(`[deploy] web output:\n${webOutput.join("").slice(-4000)}`);
    }
    throw error;
  } finally {
    await Promise.all([stopChild(webProcess), stopChild(apiProcess)]);
  }
}

const options = parseArgs(process.argv.slice(2));
const target = resolveTarget(options);
try {
  if (options.local) {
    await deployLocal(target, options);
  } else {
    await deployCloud(target, options);
  }
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
}
