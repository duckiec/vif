import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { networkInterfaces } from "node:os";
import {
  CommandError,
  composeCommand,
  ensureCommandSuccess,
  formatCommand,
  normalizeProfileList,
  resolveProfiles,
  resolveSelfhostPaths,
} from "./compose.mjs";
import {
  ALLOWED_PROFILES,
  CLI_VERSION,
  DEFAULT_HUB_PORT,
  DEFAULT_KDS_PORT,
  DEFAULT_WEB_PORT,
  REPO_ROOT,
} from "./constants.mjs";
import { validateEnvConfig } from "./doctor.mjs";
import {
  EnvFileError,
  formatEnvValue,
  patchEnvFile,
  readEnvFile,
  writeEnvFileAtomic,
} from "./env-file.mjs";
import { generatePassword, generateSecret } from "./secrets.mjs";
import { formatHostPort, isValidHostname, parsePortValue, validatePublicUrl } from "./urls.mjs";

export class InitError extends Error {
  constructor(message) {
    super(message);
    this.name = "InitError";
  }
}

const SAFE_IMAGE_TAG = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;
const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]*$/;

function envTruthy(value) {
  return ["1", "true", "yes", "on"].includes(
    String(value ?? "")
      .trim()
      .toLowerCase(),
  );
}

function detectLanIp() {
  const interfaces = networkInterfaces();
  for (const addresses of Object.values(interfaces)) {
    for (const address of addresses ?? []) {
      if (address.internal) {
        continue;
      }
      const isIpv4 = address.family === "IPv4" || address.family === 4;
      if (!isIpv4) {
        continue;
      }
      if (address.address.startsWith("169.254.")) {
        continue;
      }
      return address.address;
    }
  }
  return null;
}

function parsePortFlag(raw, name, fallback) {
  const result = parsePortValue(raw, name, fallback);
  if (result.problem) {
    throw new InitError(result.problem);
  }
  return result.value;
}

function parseDomainInput(raw) {
  const value = String(raw).trim();
  if (!value) {
    throw new InitError("--domain requires a hostname such as vif.example.com");
  }
  if (/^https?:\/\//i.test(value)) {
    let url;
    try {
      url = new URL(value);
    } catch {
      throw new InitError("--domain must be a valid hostname or HTTPS URL");
    }
    if (url.protocol !== "https:") {
      throw new InitError("Domain mode requires HTTPS; use --lan for local/LAN HTTP mode");
    }
    if (url.username || url.password || url.search || url.hash || url.pathname !== "/") {
      throw new InitError("--domain must not include credentials, path, query, or hash");
    }
    if (!isValidHostname(url.hostname)) {
      throw new InitError("--domain must contain a valid hostname");
    }
    return url.hostname;
  }
  if (value.includes("/") || value.includes("?") || value.includes("#") || value.includes("@")) {
    throw new InitError("--domain must be a bare hostname such as vif.example.com");
  }
  const host = value.startsWith("[") ? value.slice(1, -1) : value;
  if (!isValidHostname(host)) {
    throw new InitError("--domain must contain a valid hostname");
  }
  return host;
}

function resolveCustomOrigin(raw, name, productionMode) {
  if (!raw) {
    return null;
  }
  const result = validatePublicUrl(raw, {
    requireHttps: productionMode,
    rejectPublicHttp: true,
  });
  if (result.problem) {
    throw new InitError(`${name} ${result.problem}`);
  }
  return result.origin;
}

function resolveBootstrapValues(flags, processEnv, existingEnv = {}) {
  const pick = (flagValue, envKey, fallback) =>
    (flagValue === undefined ? undefined : String(flagValue).trim()) ||
    existingEnv[envKey]?.trim() ||
    processEnv[envKey]?.trim() ||
    fallback;
  const tenantName = pick(flags.tenant, "VIF_BOOTSTRAP_TENANT_NAME", "Vif");
  const venueName = pick(flags.venue, "VIF_BOOTSTRAP_VENUE_NAME", "Main Venue");
  const ownerName = pick(flags.owner, "VIF_BOOTSTRAP_OWNER_NAME", "Owner");
  const username = pick(flags.username, "VIF_BOOTSTRAP_USERNAME", "owner").toLowerCase();
  const email = pick(flags.email, "VIF_BOOTSTRAP_EMAIL", "");
  const locale = pick(flags.locale, "VIF_BOOTSTRAP_LOCALE", "fr-CA");
  const timezone = pick(flags.timezone, "VIF_BOOTSTRAP_TIMEZONE", "America/Toronto");
  if (!USERNAME_PATTERN.test(username) || username.length < 3 || username.length > 32) {
    throw new InitError(
      "--username must be 3-32 lowercase letters, digits, or . _ - (starting with a letter/digit)",
    );
  }
  if (!["fr-CA", "en-CA"].includes(locale)) {
    throw new InitError("--locale must be fr-CA or en-CA");
  }
  return { tenantName, venueName, ownerName, username, email, locale, timezone };
}

function resolveReleaseVersion(flags, processEnv) {
  const version = String(flags.release ?? processEnv.VIF_VERSION ?? CLI_VERSION).trim();
  if (
    version === "latest" ||
    !SAFE_IMAGE_TAG.test(version) ||
    version === "." ||
    version === ".."
  ) {
    throw new InitError("--release must be a pinned image tag (not latest)");
  }
  return version;
}

export function buildInitEnvironment({
  flags = {},
  processEnv = process.env,
  detectLan = detectLanIp,
} = {}) {
  const requestedProfiles =
    flags.profile ??
    flags.profiles ??
    (processEnv.COMPOSE_PROFILES ? [processEnv.COMPOSE_PROFILES] : []);
  const profilesRequested = normalizeProfileList(requestedProfiles);
  for (const profile of profilesRequested) {
    if (!ALLOWED_PROFILES.includes(profile)) {
      throw new InitError(
        `Unknown profile "${profile}". Allowed profiles: ${ALLOWED_PROFILES.join(", ")}`,
      );
    }
  }
  const profiles = ALLOWED_PROFILES.filter((profile) => profilesRequested.includes(profile));
  const profileSet = new Set(profiles);
  const domainInput = flags.domain ?? (processEnv.VIF_DOMAIN?.trim() || undefined);
  const httpsInput = Boolean(flags.https) || envTruthy(processEnv.VIF_HTTPS);
  const lanInput = Boolean(flags.lan) || envTruthy(processEnv.VIF_LAN);
  if (domainInput && lanInput) {
    throw new InitError("--domain and --lan cannot be used together");
  }
  if (httpsInput && !domainInput) {
    throw new InitError("HTTPS mode requires --domain <hostname>");
  }
  const releaseVersion = resolveReleaseVersion(flags, processEnv);
  const hubPort = parsePortFlag(
    flags.hubPort ?? flags.hub_port ?? processEnv.VIF_HUB_PORT,
    "HUB_PORT",
    DEFAULT_HUB_PORT,
  );
  const hostOverride =
    flags.host?.trim() || processEnv.VIF_HOST?.trim() || processEnv.VIF_LAN_HOST?.trim() || "";

  let webUrl;
  let apiUrl;
  let kdsUrl;
  let siteAddress;
  let kdsSiteAddress;
  let productionMode;
  let webPort;
  let kdsPort;
  let mode;
  let host;

  if (domainInput) {
    productionMode = true;
    const domain = parseDomainInput(domainInput);
    host = domain;
    webUrl =
      resolveCustomOrigin(
        flags.webUrl ?? processEnv.VIF_PUBLIC_WEB_URL,
        "VIF_PUBLIC_WEB_URL",
        true,
      ) ?? `https://${domain}`;
    apiUrl =
      resolveCustomOrigin(
        flags.apiUrl ?? processEnv.VIF_PUBLIC_API_URL,
        "VIF_PUBLIC_API_URL",
        true,
      ) ?? webUrl;
    kdsUrl =
      resolveCustomOrigin(
        flags.kdsUrl ?? processEnv.VIF_PUBLIC_KDS_URL,
        "VIF_PUBLIC_KDS_URL",
        true,
      ) ?? `https://kds.${domain}`;
    siteAddress = String(flags.siteAddress ?? processEnv.VIF_SITE_ADDRESS ?? domain).trim();
    kdsSiteAddress = String(
      flags.kdsSiteAddress ?? processEnv.VIF_KDS_SITE_ADDRESS ?? new URL(kdsUrl).hostname,
    ).trim();
    webPort = parsePortFlag(
      flags.webPort ?? processEnv.VIF_HTTP_PORT ?? processEnv.VIF_WEB_PORT,
      "VIF_HTTP_PORT",
      443,
    );
    kdsPort = parsePortFlag(flags.kdsPort ?? processEnv.VIF_KDS_PORT, "VIF_KDS_PORT", 443);
    mode = `HTTPS domain (${domain})`;
  } else {
    productionMode = false;
    if (lanInput) {
      const detected = hostOverride || detectLan();
      if (!detected) {
        throw new InitError(
          "Could not detect a LAN address; pass --host <ip-or-hostname> with --lan",
        );
      }
      host = String(detected).trim();
      mode = `LAN HTTP (${host})`;
    } else {
      host = String(hostOverride || "localhost").trim();
      mode = `local HTTP (${host})`;
    }
    if (!isValidHostname(host)) {
      throw new InitError("--host must be a valid hostname or IP address");
    }
    if (host === "0.0.0.0" || host === "::") {
      throw new InitError("--host must be a browser-reachable address, not 0.0.0.0 or ::");
    }
    webPort = parsePortFlag(
      flags.webPort ?? processEnv.VIF_HTTP_PORT ?? processEnv.VIF_WEB_PORT,
      "VIF_HTTP_PORT",
      DEFAULT_WEB_PORT,
    );
    kdsPort = parsePortFlag(
      flags.kdsPort ?? processEnv.VIF_KDS_PORT,
      "VIF_KDS_PORT",
      DEFAULT_KDS_PORT,
    );
    const defaultWeb = formatHostPort(host, webPort, "http");
    const defaultKds = formatHostPort(host, kdsPort, "http");
    webUrl =
      resolveCustomOrigin(
        flags.webUrl ?? processEnv.VIF_PUBLIC_WEB_URL,
        "VIF_PUBLIC_WEB_URL",
        false,
      ) ?? defaultWeb;
    apiUrl =
      resolveCustomOrigin(
        flags.apiUrl ?? processEnv.VIF_PUBLIC_API_URL,
        "VIF_PUBLIC_API_URL",
        false,
      ) ?? defaultWeb;
    kdsUrl =
      resolveCustomOrigin(
        flags.kdsUrl ?? processEnv.VIF_PUBLIC_KDS_URL,
        "VIF_PUBLIC_KDS_URL",
        false,
      ) ?? defaultKds;
    siteAddress = String(flags.siteAddress ?? processEnv.VIF_SITE_ADDRESS ?? `:${webPort}`).trim();
    kdsSiteAddress = String(
      flags.kdsSiteAddress ?? processEnv.VIF_KDS_SITE_ADDRESS ?? `:${kdsPort}`,
    ).trim();
  }

  const corsRaw = String(flags.corsOrigins ?? processEnv.VIF_CORS_ORIGINS ?? "").trim();
  if (corsRaw) {
    for (const entry of corsRaw.split(",")) {
      const value = entry.trim();
      if (!value) {
        continue;
      }
      const result = validatePublicUrl(value, {
        requireHttps: productionMode,
        rejectPublicHttp: true,
      });
      if (result.problem) {
        throw new InitError(`VIF_CORS_ORIGINS contains an invalid origin (${result.problem})`);
      }
    }
  }
  const cookieDomain = String(flags.cookieDomain ?? processEnv.VIF_COOKIE_DOMAIN ?? "").trim();
  const bootstrap = resolveBootstrapValues(flags, processEnv);

  const postgresPassword = generatePassword();
  const s3AccessKey = `vifminio${randomBytes(8).toString("hex")}`;
  const s3SecretKey = generateSecret(32);
  const postgresUser = "vif";
  const postgresDb = "vif";

  const env = {
    VIF_VERSION: releaseVersion,
    VIF_RELEASE: releaseVersion,
    VIF_ENV: productionMode ? "production" : "local",
    VIF_HTTPS: productionMode ? "true" : "false",
    NODE_ENV: "production",
    TZ: "America/Toronto",
    API_HOST: "0.0.0.0",
    API_PORT: "3001",
    VIF_SITE_ADDRESS: siteAddress,
    VIF_KDS_SITE_ADDRESS: kdsSiteAddress,
    VIF_ACME_EMAIL: String(flags.acmeEmail ?? processEnv.VIF_ACME_EMAIL ?? "").trim(),
    COMPOSE_PROFILES: profiles.join(","),
    VIF_HTTP_PORT: String(webPort),
    VIF_KDS_PORT: String(kdsPort),
    VIF_HUB_PORT: String(hubPort),
    VIF_PUBLIC_WEB_URL: webUrl,
    VIF_PUBLIC_API_URL: apiUrl,
    VIF_PUBLIC_KDS_URL: kdsUrl,
    VIF_CORS_ORIGINS: corsRaw,
    VIF_ALLOW_INSECURE_HTTP: productionMode ? "false" : "true",
    VIF_TRUST_PROXY: "true",
    VIF_COOKIE_NAME: "vif_session",
    VIF_COOKIE_DOMAIN: cookieDomain,
    VIF_COOKIE_SECURE: productionMode ? "true" : "false",
    VIF_API_URL: "http://api:3001",
    AUTH_JWT_SECRET: generateSecret(),
    AUTH_SESSION_TTL_SECONDS: "43200",
    AUTH_MFA_CHALLENGE_TTL_SECONDS: "300",
    AUTH_INVITE_TTL_HOURS: "168",
    INTEGRATION_ENCRYPTION_KEY: generateSecret(),
    LIGHTSPEED_MODE: "sandbox",
    LIGHTSPEED_WEBHOOK_SECRET: generateSecret(),
    MONERIS_MODE: "sandbox",
    MONERIS_WEBHOOK_SECRET: generateSecret(),
    TWILIO_MODE: "sandbox",
    TWILIO_WEBHOOK_SECRET: generateSecret(),
    POSTMARK_MODE: "sandbox",
    POSTMARK_WEBHOOK_SECRET: generateSecret(),
    POSTGRES_USER: postgresUser,
    POSTGRES_PASSWORD: postgresPassword,
    POSTGRES_DB: postgresDb,
    DATABASE_URL: `postgresql://${postgresUser}:${encodeURIComponent(postgresPassword)}@postgres:5432/${postgresDb}`,
    DATABASE_POOL_MAX: "10",
    REDIS_URL: "redis://redis:6379",
    STORAGE_DRIVER: profileSet.has("s3") ? "s3" : "local",
    S3_PORT: "9000",
    S3_CONSOLE_PORT: "9001",
    S3_REGION: "us-east-1",
    S3_BUCKET: "vif-selfhost",
    S3_ENDPOINT: "http://minio:9000",
    S3_CONSOLE_URL: "http://localhost:9001",
    S3_ACCESS_KEY: s3AccessKey,
    S3_SECRET_KEY: s3SecretKey,
    MAIL_DRIVER: profileSet.has("mail") ? "smtp" : "log",
    SMTP_HOST: profileSet.has("mail") ? "mailpit" : "",
    SMTP_PORT: "1025",
    SMTP_SECURE: "false",
    SMTP_USER: "",
    SMTP_PASS: "",
    SMTP_FROM: "no-reply@vif.local",
    SMTP_FROM_EMAIL: "no-reply@vif.local",
    HUB_HOST: "0.0.0.0",
    HUB_PORT: String(hubPort),
    HUB_DATA_DIR: "/data/hub",
    HUB_VENUE_ID: "ven_default",
    HUB_VENUE_NAME: "Main Venue",
    HUB_INSTANCE_NAME: "Vif Hub",
    HUB_CLOUD_API_URL: "http://api:3001",
    HUB_SYNC_TOKEN: "",
    HUB_PRINTER_MODE: "sandbox",
    VIF_BOOTSTRAP_TENANT_NAME: bootstrap.tenantName,
    VIF_BOOTSTRAP_VENUE_NAME: bootstrap.venueName,
    VIF_BOOTSTRAP_OWNER_NAME: bootstrap.ownerName,
    VIF_BOOTSTRAP_USERNAME: bootstrap.username,
    VIF_BOOTSTRAP_EMAIL: bootstrap.email,
    VIF_BOOTSTRAP_LOCALE: bootstrap.locale,
    VIF_BOOTSTRAP_TIMEZONE: bootstrap.timezone,
  };

  const validation = validateEnvConfig(env);
  if (validation.errors.length > 0) {
    throw new InitError(
      `Generated configuration is invalid: ${validation.errors.map((entry) => entry.message).join("; ")}`,
    );
  }

  const summary = {
    mode,
    productionMode,
    webUrl,
    apiUrl,
    kdsUrl,
    siteAddress,
    profiles,
    releaseVersion,
    hubPort,
    webPort,
    kdsPort,
  };
  return { env, summary, bootstrap, host };
}

const TEMPLATE_SECTIONS = [
  [
    "# Generated by `pnpm selfhost:init` (Vif self-host kit). Never commit this file.",
    "# Keep permissions restricted (0600). Regenerate with `pnpm selfhost:init --force`.",
  ],
  [
    "# Release and image pinning",
    [
      "VIF_VERSION",
      "VIF_RELEASE",
      "VIF_ENV",
      "VIF_HTTPS",
      "NODE_ENV",
      "TZ",
      "API_HOST",
      "API_PORT",
    ],
  ],
  [
    "# Caddy / public URLs (origins only; no paths, queries, or credentials)",
    [
      "VIF_SITE_ADDRESS",
      "VIF_KDS_SITE_ADDRESS",
      "VIF_ACME_EMAIL",
      "COMPOSE_PROFILES",
      "VIF_HTTP_PORT",
      "VIF_KDS_PORT",
      "VIF_HUB_PORT",
      "VIF_PUBLIC_WEB_URL",
      "VIF_PUBLIC_API_URL",
      "VIF_PUBLIC_KDS_URL",
      "VIF_CORS_ORIGINS",
      "VIF_ALLOW_INSECURE_HTTP",
      "VIF_TRUST_PROXY",
      "VIF_COOKIE_NAME",
      "VIF_COOKIE_DOMAIN",
      "VIF_COOKIE_SECURE",
      "VIF_API_URL",
    ],
  ],
  [
    "# Application secrets (generated; never printed by the CLI)",
    [
      "AUTH_JWT_SECRET",
      "AUTH_SESSION_TTL_SECONDS",
      "AUTH_MFA_CHALLENGE_TTL_SECONDS",
      "AUTH_INVITE_TTL_HOURS",
      "INTEGRATION_ENCRYPTION_KEY",
      "LIGHTSPEED_MODE",
      "LIGHTSPEED_WEBHOOK_SECRET",
      "MONERIS_MODE",
      "MONERIS_WEBHOOK_SECRET",
      "TWILIO_MODE",
      "TWILIO_WEBHOOK_SECRET",
      "POSTMARK_MODE",
      "POSTMARK_WEBHOOK_SECRET",
    ],
  ],
  [
    "# Postgres and Redis (service names are the Compose service DNS names)",
    [
      "POSTGRES_USER",
      "POSTGRES_PASSWORD",
      "POSTGRES_DB",
      "DATABASE_URL",
      "DATABASE_POOL_MAX",
      "REDIS_URL",
    ],
  ],
  [
    "# Storage (local by default; enable the s3 profile for MinIO)",
    [
      "STORAGE_DRIVER",
      "S3_PORT",
      "S3_CONSOLE_PORT",
      "S3_REGION",
      "S3_BUCKET",
      "S3_ENDPOINT",
      "S3_CONSOLE_URL",
      "S3_ACCESS_KEY",
      "S3_SECRET_KEY",
    ],
  ],
  [
    "# Mail (log by default; enable the mail profile for Mailpit)",
    [
      "MAIL_DRIVER",
      "SMTP_HOST",
      "SMTP_PORT",
      "SMTP_SECURE",
      "SMTP_USER",
      "SMTP_PASS",
      "SMTP_FROM",
      "SMTP_FROM_EMAIL",
    ],
  ],
  [
    "# Optional Venue Hub (profile: hub). Blank HUB_SYNC_TOKEN means LAN-only.",
    [
      "HUB_HOST",
      "HUB_PORT",
      "HUB_DATA_DIR",
      "HUB_VENUE_ID",
      "HUB_VENUE_NAME",
      "HUB_INSTANCE_NAME",
      "HUB_CLOUD_API_URL",
      "HUB_SYNC_TOKEN",
      "HUB_PRINTER_MODE",
    ],
  ],
  [
    "# First-run bootstrap metadata (username/email only; password is generated once)",
    [
      "VIF_BOOTSTRAP_TENANT_NAME",
      "VIF_BOOTSTRAP_VENUE_NAME",
      "VIF_BOOTSTRAP_OWNER_NAME",
      "VIF_BOOTSTRAP_USERNAME",
      "VIF_BOOTSTRAP_EMAIL",
      "VIF_BOOTSTRAP_LOCALE",
      "VIF_BOOTSTRAP_TIMEZONE",
    ],
  ],
];

export function renderEnvTemplate(env) {
  const lines = [];
  for (const section of TEMPLATE_SECTIONS) {
    const [comment, keys] = section;
    if (Array.isArray(keys)) {
      lines.push(comment);
      for (const key of keys) {
        lines.push(`${key}=${formatEnvValue(env[key] ?? "")}`);
      }
    } else {
      for (const line of section) {
        lines.push(line);
      }
    }
    lines.push("");
  }
  return `${lines.join("\n").trimEnd()}\n`;
}

function resolveSummaryFromEnv(env) {
  const webUrl = env.VIF_PUBLIC_WEB_URL ?? "";
  return {
    mode:
      env.VIF_HTTPS === "true"
        ? "HTTPS domain"
        : env.VIF_ENV === "local"
          ? "local/LAN HTTP"
          : "HTTP",
    productionMode: env.VIF_ENV === "production",
    webUrl,
    apiUrl: env.VIF_PUBLIC_API_URL ?? "",
    kdsUrl: env.VIF_PUBLIC_KDS_URL ?? "",
    siteAddress: env.VIF_SITE_ADDRESS ?? "",
    profiles: resolveProfiles(env),
    releaseVersion: env.VIF_VERSION ?? CLI_VERSION,
  };
}

export async function runInit({
  flags = {},
  processEnv = process.env,
  repoRoot = REPO_ROOT,
  cwd = process.cwd(),
  envFile,
  composeFile,
  stdout = () => {},
  stderr = () => {},
  runner,
  detectLan = detectLanIp,
} = {}) {
  if (flags.bootstrap && flags.noBootstrap) {
    throw new InitError("--bootstrap and --no-bootstrap cannot be used together");
  }
  const paths = resolveSelfhostPaths({ repoRoot, cwd, envFile, composeFile });
  const exists = existsSync(paths.envFile);
  const keepExisting = exists && !flags.force;
  const wantsStackAction = Boolean(flags.up || flags.bootstrap);

  if (keepExisting && !wantsStackAction) {
    throw new EnvFileError(
      `Env file already exists at ${paths.envFile}. Re-run with --force to replace it.`,
      "EEXIST",
    );
  }

  let env;
  let summary;
  let wrote = false;
  if (keepExisting) {
    env = readEnvFile(paths.envFile);
    summary = resolveSummaryFromEnv(env);
    stdout(
      `[selfhost:init] Keeping existing env file at ${paths.envFile} (use --force to regenerate).`,
    );
  } else {
    const built = buildInitEnvironment({ flags, processEnv, detectLan });
    env = built.env;
    summary = built.summary;
    const content = renderEnvTemplate(env);
    writeEnvFileAtomic(paths.envFile, content, {
      overwrite: Boolean(flags.force),
      mode: 0o600,
    });
    wrote = true;
    stdout(
      `[selfhost:init] Wrote ${paths.envFile} (mode 0600). Strong secrets were generated and are not displayed.`,
    );
    stdout(`[selfhost:init] Mode: ${summary.mode}`);
    stdout(`[selfhost:init] Web/API URL: ${summary.webUrl}`);
    stdout(`[selfhost:init] KDS URL: ${summary.kdsUrl}`);
    stdout(`[selfhost:init] Caddy site address: ${summary.siteAddress}`);
    if (summary.profiles.length > 0) {
      stdout(`[selfhost:init] Compose profiles: ${summary.profiles.join(", ")}`);
    }
  }

  const profiles = resolveProfiles(env);
  const bootstrapValues = resolveBootstrapValues(flags, processEnv, env);
  let bootstrapped = false;
  let started = false;

  const needsRunner = Boolean(flags.up || flags.bootstrap);
  if (needsRunner && typeof runner !== "function") {
    throw new InitError("Docker runner is required for --up/--bootstrap");
  }

  if (flags.up || (flags.bootstrap && !flags.noUp)) {
    const args = composeCommand(
      { composeFile: paths.composeFile, envFile: paths.envFile, profiles },
      ["up", "-d", "--wait", "--wait-timeout", "180"],
    );
    stdout(`[selfhost:init] Starting stack: ${formatCommand(["docker", ...args])}`);
    ensureCommandSuccess(
      runner(args, { encoding: "utf8", cwd: paths.repoRoot }),
      "docker compose up",
    );
    started = true;
    stdout("[selfhost:init] Stack started.");
  }

  if (flags.bootstrap) {
    const bootstrapArgs = [
      "exec",
      "-T",
      "api",
      "node",
      "node_modules/@vif/db/dist/bootstrap-cli.js",
      "--tenant",
      bootstrapValues.tenantName,
      "--venue",
      bootstrapValues.venueName,
      "--owner",
      bootstrapValues.ownerName,
      "--username",
      bootstrapValues.username,
      "--locale",
      bootstrapValues.locale,
      "--timezone",
      bootstrapValues.timezone,
    ];
    if (bootstrapValues.email) {
      bootstrapArgs.push("--email", bootstrapValues.email);
    }
    const args = composeCommand(
      { composeFile: paths.composeFile, envFile: paths.envFile, profiles },
      bootstrapArgs,
    );
    const result = runner(args, { encoding: "utf8", cwd: paths.repoRoot });
    const combined = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
    if (result.status !== 0) {
      if (/already initialized/i.test(combined)) {
        stdout("[selfhost:init] Database is already initialized; skipped first-run bootstrap.");
      } else {
        const detail = String(result.stderr ?? "").trim();
        throw new CommandError(
          detail
            ? `First-run bootstrap failed (exit ${result.status}): ${detail}`
            : `First-run bootstrap failed (exit ${result.status})`,
          result,
        );
      }
    } else {
      const output = String(result.stdout ?? "");
      for (const line of output.split(/\r?\n/)) {
        if (line.trim().length > 0) {
          stdout(line);
        }
      }
      if (String(result.stderr ?? "").trim()) {
        stderr(String(result.stderr).trim());
      }
      stdout(
        "[selfhost:init] First-run admin bootstrap complete; credentials above are shown once and were not stored.",
      );
      bootstrapped = true;
      const venueMatch = /\[bootstrap\] Venue: .* \((ven_[^)]+)\)/.exec(output);
      if (venueMatch?.[1]) {
        patchEnvFile(paths.envFile, { HUB_VENUE_ID: venueMatch[1] });
      }
    }
  }

  if (!flags.bootstrap) {
    stdout("[selfhost:init] Next steps:");
    stdout("[selfhost:init]   1. pnpm selfhost:doctor");
    stdout("[selfhost:init]   2. pnpm selfhost:up");
    stdout("[selfhost:init]   3. pnpm selfhost:init --bootstrap   (creates the first owner once)");
  } else if (!started && flags.noUp) {
    stdout("[selfhost:init] Bootstrap attempted against the already-running stack.");
  }

  return {
    envFile: paths.envFile,
    wrote,
    keptExisting: keepExisting,
    mode: summary.mode,
    productionMode: summary.productionMode,
    webUrl: summary.webUrl,
    kdsUrl: summary.kdsUrl,
    profiles,
    releaseVersion: summary.releaseVersion,
    started,
    bootstrapped,
  };
}
