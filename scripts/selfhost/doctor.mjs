import { existsSync } from "node:fs";
import net from "node:net";
import { composeCommand, resolveProfiles } from "./compose.mjs";
import { COMPOSE_PROJECT } from "./constants.mjs";
import { readEnvFile } from "./env-file.mjs";
import { checkHealthOnce, resolveHealthUrl } from "./health.mjs";
import { validateHubToken, validateProductionSecret } from "./secrets.mjs";
import {
  isLocalOrPrivateHostname,
  isValidHostname,
  parseBooleanValue,
  parsePortValue,
  validatePublicUrl,
} from "./urls.mjs";

const REQUIRED_SECRET_KEYS = [
  "AUTH_JWT_SECRET",
  "INTEGRATION_ENCRYPTION_KEY",
  "LIGHTSPEED_WEBHOOK_SECRET",
  "MONERIS_WEBHOOK_SECRET",
  "TWILIO_WEBHOOK_SECRET",
  "POSTMARK_WEBHOOK_SECRET",
];

const COOKIE_NAME_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const COOKIE_DOMAIN_PATTERN =
  /^\.?[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*$/;
const SAFE_IMAGE_TAG = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;
const ALLOWED_PROFILES = new Set(["s3", "mail", "hub", "observability"]);
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+$/;
const BUCKET_PATTERN = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;

function issue(severity, code, message, key) {
  return { severity, code, message, ...(key ? { key } : {}) };
}

function isProductionMode(env) {
  const vifEnv = env.VIF_ENV?.trim();
  if (vifEnv === "production") {
    return true;
  }
  const httpsFlag = parseBooleanValue(env.VIF_HTTPS, false, "VIF_HTTPS");
  if (httpsFlag.value === true) {
    return true;
  }
  if (!vifEnv && env.NODE_ENV === "production") {
    return true;
  }
  const site = env.VIF_SITE_ADDRESS?.trim();
  if (site && !/^https?:\/\//i.test(site) && !site.startsWith(":")) {
    const host = site.split("/")[0]?.split(":")[0] ?? "";
    if (host && !isLocalOrPrivateHostname(host)) {
      return true;
    }
  }
  return false;
}

function validateSiteAddress(env, productionMode, push) {
  const site = env.VIF_SITE_ADDRESS?.trim();
  if (!site) {
    push("error", "missing-site-address", "VIF_SITE_ADDRESS is required", "VIF_SITE_ADDRESS");
    return null;
  }
  if (/^https?:\/\//i.test(site)) {
    const parsed = validatePublicUrl(site, { requireHttps: productionMode });
    if (parsed.problem) {
      push(
        "error",
        "invalid-site-address",
        `VIF_SITE_ADDRESS ${parsed.problem}`,
        "VIF_SITE_ADDRESS",
      );
      return null;
    }
    return { origin: parsed.origin, url: parsed.url };
  }
  if (site.startsWith(":")) {
    if (!/^:\d{1,5}$/.test(site) || Number(site.slice(1)) < 1 || Number(site.slice(1)) > 65535) {
      push(
        "error",
        "invalid-site-address",
        "VIF_SITE_ADDRESS must use a valid port",
        "VIF_SITE_ADDRESS",
      );
      return null;
    }
    if (productionMode) {
      push(
        "error",
        "insecure-site-address",
        "VIF_SITE_ADDRESS must be an HTTPS domain in production/HTTPS mode",
        "VIF_SITE_ADDRESS",
      );
      return null;
    }
    return { origin: null, port: site.slice(1) };
  }
  const hostPart = site.split("/")[0] ?? "";
  const host = hostPart.startsWith("[")
    ? hostPart.slice(1, hostPart.indexOf("]"))
    : hostPart.split(":")[0];
  if (!host || !isValidHostname(host)) {
    push(
      "error",
      "invalid-site-address",
      "VIF_SITE_ADDRESS must be a valid hostname or URL",
      "VIF_SITE_ADDRESS",
    );
    return null;
  }
  if (productionMode && isLocalOrPrivateHostname(host)) {
    push(
      "warning",
      "local-domain",
      "VIF_SITE_ADDRESS uses a local hostname in production/HTTPS mode",
      "VIF_SITE_ADDRESS",
    );
  }
  const scheme = productionMode ? "https" : "http";
  const portMatch = hostPart.startsWith("[") ? null : /:(\d+)$/.exec(hostPart);
  return { host, port: portMatch?.[1] ?? null, origin: `${scheme}://${hostPart}` };
}

function validateDatabase(env, push) {
  for (const key of ["POSTGRES_USER", "POSTGRES_DB", "POSTGRES_PASSWORD"]) {
    if (!env[key]?.trim()) {
      push("error", "missing-database-config", `${key} is required`, key);
    }
  }
  const passwordProblem = validateProductionSecret(env.POSTGRES_PASSWORD);
  if (env.POSTGRES_PASSWORD?.trim() && passwordProblem) {
    push("error", "weak-secret", `POSTGRES_PASSWORD ${passwordProblem}`, "POSTGRES_PASSWORD");
  }
  const raw = env.DATABASE_URL?.trim();
  if (!raw) {
    push("error", "missing-database-url", "DATABASE_URL is required", "DATABASE_URL");
  } else {
    try {
      const url = new URL(raw);
      if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
        throw new Error("protocol");
      }
      if (!url.hostname || url.pathname.length <= 1) {
        throw new Error("host/database");
      }
      if (!url.username || !url.password) {
        push(
          "error",
          "invalid-database-url",
          "DATABASE_URL must include a username and password",
          "DATABASE_URL",
        );
      }
      if (env.POSTGRES_USER?.trim() && url.username !== env.POSTGRES_USER.trim()) {
        push(
          "warning",
          "database-user-mismatch",
          "DATABASE_URL username differs from POSTGRES_USER",
          "DATABASE_URL",
        );
      }
      const urlDb = decodeURIComponent(url.pathname.slice(1));
      if (env.POSTGRES_DB?.trim() && urlDb !== env.POSTGRES_DB.trim()) {
        push(
          "warning",
          "database-name-mismatch",
          "DATABASE_URL database differs from POSTGRES_DB",
          "DATABASE_URL",
        );
      }
      if (env.POSTGRES_PASSWORD?.trim()) {
        let urlPassword = "";
        try {
          urlPassword = decodeURIComponent(url.password);
        } catch {
          urlPassword = url.password;
        }
        if (urlPassword !== env.POSTGRES_PASSWORD) {
          push(
            "error",
            "database-password-mismatch",
            "DATABASE_URL password must match POSTGRES_PASSWORD",
            "DATABASE_URL",
          );
        }
      }
      const urlPasswordProblem = validateProductionSecret(decodeURIComponentSafe(url.password));
      if (urlPasswordProblem) {
        push("error", "weak-secret", `DATABASE_URL password ${urlPasswordProblem}`, "DATABASE_URL");
      }
    } catch {
      push(
        "error",
        "invalid-database-url",
        "DATABASE_URL must be a valid postgresql:// URL with host and database",
        "DATABASE_URL",
      );
    }
  }
  const redisRaw = env.REDIS_URL?.trim();
  if (!redisRaw) {
    push("error", "missing-redis-url", "REDIS_URL is required", "REDIS_URL");
  } else {
    try {
      const url = new URL(redisRaw);
      if (url.protocol !== "redis:" && url.protocol !== "rediss:") {
        throw new Error("protocol");
      }
      if (!url.hostname) {
        throw new Error("host");
      }
      if (url.pathname !== "" && url.pathname !== "/" && !/^\/\d+$/.test(url.pathname)) {
        throw new Error("path");
      }
    } catch {
      push(
        "error",
        "invalid-redis-url",
        "REDIS_URL must be a valid redis:// or rediss:// URL",
        "REDIS_URL",
      );
    }
  }
}

function decodeURIComponentSafe(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function validatePublicUrls(env, productionMode, push) {
  const urls = {};
  for (const key of ["VIF_PUBLIC_WEB_URL", "VIF_PUBLIC_API_URL", "VIF_PUBLIC_KDS_URL"]) {
    const raw = env[key]?.trim();
    if (!raw) {
      if (key === "VIF_PUBLIC_KDS_URL") {
        push("warning", "missing-public-url", `${key} is not set`, key);
      } else {
        push("error", "missing-public-url", `${key} is required`, key);
      }
      continue;
    }
    const result = validatePublicUrl(raw, {
      requireHttps: productionMode,
      rejectPublicHttp: true,
    });
    if (result.problem) {
      push("error", "invalid-public-url", `${key} ${result.problem}`, key);
    } else {
      urls[key] = result;
    }
  }
  const corsRaw = env.VIF_CORS_ORIGINS?.trim();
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
        push(
          "error",
          "invalid-cors-origin",
          `VIF_CORS_ORIGINS contains an invalid origin (${result.problem})`,
          "VIF_CORS_ORIGINS",
        );
      }
    }
  }
  const cookieName = env.VIF_COOKIE_NAME?.trim();
  if (cookieName && !COOKIE_NAME_PATTERN.test(cookieName)) {
    push(
      "error",
      "invalid-cookie-name",
      "VIF_COOKIE_NAME must contain only letters, digits, underscores, or hyphens (1-64 chars)",
      "VIF_COOKIE_NAME",
    );
  }
  const cookieDomain = env.VIF_COOKIE_DOMAIN?.trim();
  if (cookieDomain && !COOKIE_DOMAIN_PATTERN.test(cookieDomain)) {
    push(
      "error",
      "invalid-cookie-domain",
      "VIF_COOKIE_DOMAIN must be a valid cookie domain (for example .example.com)",
      "VIF_COOKIE_DOMAIN",
    );
  }
  const secure = parseBooleanValue(env.VIF_COOKIE_SECURE, productionMode, "VIF_COOKIE_SECURE");
  if (secure.problem) {
    push("error", "invalid-cookie-secure", secure.problem, "VIF_COOKIE_SECURE");
  } else if (productionMode && env.VIF_COOKIE_SECURE?.trim() && secure.value !== true) {
    push(
      "error",
      "insecure-cookie",
      "VIF_COOKIE_SECURE must be true in production/HTTPS mode",
      "VIF_COOKIE_SECURE",
    );
  } else if (productionMode && !env.VIF_COOKIE_SECURE?.trim()) {
    push(
      "warning",
      "missing-cookie-secure",
      "VIF_COOKIE_SECURE should be true in production/HTTPS mode",
      "VIF_COOKIE_SECURE",
    );
  }
  const trustProxy = parseBooleanValue(env.VIF_TRUST_PROXY, false, "VIF_TRUST_PROXY");
  if (trustProxy.problem) {
    push("error", "invalid-trust-proxy", trustProxy.problem, "VIF_TRUST_PROXY");
  } else if (trustProxy.value !== true) {
    push(
      "warning",
      "trust-proxy-disabled",
      "VIF_TRUST_PROXY should be true when the API runs behind Caddy",
      "VIF_TRUST_PROXY",
    );
  }
  const siteInfo = validateSiteAddress(env, productionMode, push);
  if (siteInfo && urls.VIF_PUBLIC_WEB_URL?.url && siteInfo.origin) {
    const web = urls.VIF_PUBLIC_WEB_URL.url;
    const siteUrl = new URL(siteInfo.origin);
    const expectedPort = web.port || (web.protocol === "https:" ? "443" : "80");
    const actualPort = siteUrl.port || (siteUrl.protocol === "https:" ? "443" : "80");
    if (siteUrl.hostname !== web.hostname || actualPort !== expectedPort) {
      push(
        "warning",
        "site-url-mismatch",
        "VIF_SITE_ADDRESS host/port differs from VIF_PUBLIC_WEB_URL",
        "VIF_SITE_ADDRESS",
      );
    }
  }
}

function validateMail(env, profileSet, push, targets) {
  const rawDriver = env.MAIL_DRIVER?.trim().toLowerCase();
  const driver = rawDriver || (env.SMTP_HOST?.trim() || env.SMTP_FROM?.trim() ? "smtp" : "log");
  if (!["log", "smtp", "postmark"].includes(driver)) {
    push(
      "error",
      "invalid-mail-driver",
      "MAIL_DRIVER must be one of: log, smtp, postmark",
      "MAIL_DRIVER",
    );
    return;
  }
  if (profileSet.has("mail") && driver !== "smtp") {
    push(
      "error",
      "mail-profile-driver",
      "COMPOSE_PROFILES includes mail but MAIL_DRIVER is not smtp",
      "MAIL_DRIVER",
    );
  }
  if (driver === "smtp") {
    const host = env.SMTP_HOST?.trim();
    if (!host) {
      push(
        "error",
        "missing-smtp-host",
        "SMTP_HOST is required when MAIL_DRIVER=smtp",
        "SMTP_HOST",
      );
    } else if (!isValidHostname(host)) {
      push("error", "invalid-smtp-host", "SMTP_HOST must be a valid hostname or IP", "SMTP_HOST");
    }
    const portResult = parsePortValue(env.SMTP_PORT, "SMTP_PORT", undefined);
    if (portResult.problem) {
      push("error", "invalid-smtp-port", portResult.problem, "SMTP_PORT");
    } else if (portResult.value === undefined) {
      push(
        "error",
        "missing-smtp-port",
        "SMTP_PORT is required when MAIL_DRIVER=smtp",
        "SMTP_PORT",
      );
    }
    const secure = parseBooleanValue(env.SMTP_SECURE, false, "SMTP_SECURE");
    if (secure.problem) {
      push("error", "invalid-smtp-secure", secure.problem, "SMTP_SECURE");
    }
    const from = env.SMTP_FROM?.trim() || env.SMTP_FROM_EMAIL?.trim();
    if (!from) {
      push(
        "error",
        "missing-smtp-from",
        "SMTP_FROM is required when MAIL_DRIVER=smtp",
        "SMTP_FROM",
      );
    } else if (!EMAIL_PATTERN.test(from)) {
      push("error", "invalid-smtp-from", "SMTP_FROM must be a valid email address", "SMTP_FROM");
    }
    if (env.SMTP_USER?.trim() && !env.SMTP_PASS?.trim()) {
      push(
        "error",
        "missing-smtp-password",
        "SMTP_PASS is required when SMTP_USER is set",
        "SMTP_PASS",
      );
    }
    if (host && isValidHostname(host) && typeof portResult.value === "number") {
      targets.smtp = { host, port: portResult.value };
    }
  }
  if (driver === "postmark") {
    if (!env.POSTMARK_SERVER_TOKEN?.trim()) {
      push(
        "error",
        "missing-postmark-token",
        "POSTMARK_SERVER_TOKEN is required when MAIL_DRIVER=postmark",
        "POSTMARK_SERVER_TOKEN",
      );
    } else if (/placeholder|change[-_ ]?me|local[-_ ]?only/i.test(env.POSTMARK_SERVER_TOKEN)) {
      push(
        "error",
        "weak-postmark-token",
        "POSTMARK_SERVER_TOKEN must not use a development placeholder",
        "POSTMARK_SERVER_TOKEN",
      );
    }
    const from = env.POSTMARK_FROM_EMAIL?.trim() || env.SMTP_FROM?.trim();
    if (!from) {
      push(
        "error",
        "missing-postmark-from",
        "POSTMARK_FROM_EMAIL is required when MAIL_DRIVER=postmark",
        "POSTMARK_FROM_EMAIL",
      );
    } else if (!EMAIL_PATTERN.test(from)) {
      push(
        "error",
        "invalid-postmark-from",
        "POSTMARK_FROM_EMAIL must be a valid email address",
        "POSTMARK_FROM_EMAIL",
      );
    }
  }
}

function validateStorage(env, profileSet, productionMode, push, targets) {
  const rawDriver = env.STORAGE_DRIVER?.trim().toLowerCase();
  const allS3Set = Boolean(
    env.S3_ENDPOINT?.trim() &&
      env.S3_BUCKET?.trim() &&
      env.S3_ACCESS_KEY?.trim() &&
      env.S3_SECRET_KEY?.trim(),
  );
  const driver = rawDriver || (allS3Set ? "s3" : "local");
  if (!["local", "s3"].includes(driver)) {
    push(
      "error",
      "invalid-storage-driver",
      "STORAGE_DRIVER must be one of: local, s3",
      "STORAGE_DRIVER",
    );
    return;
  }
  if (profileSet.has("s3") && driver !== "s3") {
    push(
      "error",
      "s3-profile-driver",
      "COMPOSE_PROFILES includes s3 but STORAGE_DRIVER is not s3",
      "STORAGE_DRIVER",
    );
  }
  if (driver !== "s3") {
    return;
  }
  const endpointRaw = env.S3_ENDPOINT?.trim();
  let endpointUrl = null;
  if (!endpointRaw) {
    push(
      "error",
      "missing-s3-endpoint",
      "S3_ENDPOINT is required when STORAGE_DRIVER=s3",
      "S3_ENDPOINT",
    );
  } else {
    try {
      const url = new URL(endpointRaw);
      if (
        (url.protocol !== "http:" && url.protocol !== "https:") ||
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        url.pathname !== "/"
      ) {
        throw new Error("invalid");
      }
      endpointUrl = url;
      if (
        productionMode &&
        url.protocol === "http:" &&
        !isLocalOrPrivateHostname(url.hostname) &&
        url.hostname.includes(".")
      ) {
        push(
          "error",
          "insecure-s3-endpoint",
          "S3_ENDPOINT must use https:// in production/HTTPS mode",
          "S3_ENDPOINT",
        );
      }
      targets.s3 = { url: endpointRaw };
    } catch {
      push(
        "error",
        "invalid-s3-endpoint",
        "S3_ENDPOINT must be a valid http(s) origin without credentials, query, or path",
        "S3_ENDPOINT",
      );
    }
  }
  const bucket = env.S3_BUCKET?.trim();
  if (!bucket) {
    push("error", "missing-s3-bucket", "S3_BUCKET is required when STORAGE_DRIVER=s3", "S3_BUCKET");
  } else if (!BUCKET_PATTERN.test(bucket)) {
    push("error", "invalid-s3-bucket", "S3_BUCKET must be a valid S3 bucket name", "S3_BUCKET");
  }
  if (!env.S3_ACCESS_KEY?.trim()) {
    push(
      "error",
      "missing-s3-access-key",
      "S3_ACCESS_KEY is required when STORAGE_DRIVER=s3",
      "S3_ACCESS_KEY",
    );
  }
  if (!env.S3_SECRET_KEY?.trim()) {
    push(
      "error",
      "missing-s3-secret-key",
      "S3_SECRET_KEY is required when STORAGE_DRIVER=s3",
      "S3_SECRET_KEY",
    );
  } else {
    const problem = validateProductionSecret(env.S3_SECRET_KEY);
    if (problem) {
      push("error", "weak-secret", `S3_SECRET_KEY ${problem}`, "S3_SECRET_KEY");
    }
  }
  return endpointUrl;
}

function validateHub(env, profileSet, productionMode, push, targets) {
  const hubProfile = profileSet.has("hub");
  for (const key of ["HUB_PORT", "VIF_HUB_PORT"]) {
    if (env[key]?.trim()) {
      const portResult = parsePortValue(env[key], key, undefined);
      if (portResult.problem) {
        push("error", "invalid-hub-port", portResult.problem, key);
      }
    }
  }
  const token = env.HUB_SYNC_TOKEN?.trim() ?? "";
  if (token) {
    const problem = validateHubToken(token);
    if (problem) {
      push("error", "invalid-hub-token", `HUB_SYNC_TOKEN ${problem}`, "HUB_SYNC_TOKEN");
    } else {
      targets.hubToken = true;
    }
  }
  const cloudUrl = env.HUB_CLOUD_API_URL?.trim();
  if (cloudUrl) {
    try {
      const url = new URL(cloudUrl);
      if ((url.protocol !== "http:" && url.protocol !== "https:") || !url.hostname) {
        throw new Error("invalid");
      }
      if (
        productionMode &&
        url.protocol === "http:" &&
        !isLocalOrPrivateHostname(url.hostname) &&
        url.hostname.includes(".")
      ) {
        push(
          "error",
          "insecure-hub-cloud-url",
          "HUB_CLOUD_API_URL must use https:// in production/HTTPS mode",
          "HUB_CLOUD_API_URL",
        );
      }
    } catch {
      push(
        "error",
        "invalid-hub-cloud-url",
        "HUB_CLOUD_API_URL must be a valid http(s) URL",
        "HUB_CLOUD_API_URL",
      );
    }
  } else if (token && !env.VIF_PUBLIC_API_URL?.trim()) {
    push(
      "error",
      "missing-hub-cloud-url",
      "HUB_CLOUD_API_URL is required when HUB_SYNC_TOKEN is set",
      "HUB_CLOUD_API_URL",
    );
  }
  if (hubProfile) {
    if (!env.HUB_VENUE_ID?.trim()) {
      push(
        "error",
        "missing-hub-venue",
        "HUB_VENUE_ID is required when the hub profile is enabled",
        "HUB_VENUE_ID",
      );
    }
    if (
      env.HUB_PRINTER_MODE?.trim() &&
      !["sandbox", "disabled"].includes(env.HUB_PRINTER_MODE.trim())
    ) {
      push(
        "error",
        "invalid-hub-printer-mode",
        "HUB_PRINTER_MODE must be sandbox or disabled",
        "HUB_PRINTER_MODE",
      );
    }
    if (env.HUB_DATA_DIR?.trim() && !env.HUB_DATA_DIR.trim().startsWith("/")) {
      push(
        "warning",
        "hub-data-dir-path",
        "HUB_DATA_DIR should be an absolute container path (for example /data/hub)",
        "HUB_DATA_DIR",
      );
    }
    if (!token) {
      push(
        "info",
        "hub-lan-only",
        "Hub profile is LAN-only (HUB_SYNC_TOKEN is blank); cloud sync is disabled.",
        "HUB_SYNC_TOKEN",
      );
    }
  }
}

/**
 * Pure-ish offline configuration validation. Returns structured issues and
 * reachability targets; it never performs network I/O and never echoes secrets.
 */
export function validateEnvConfig(env = {}, { extraProfiles = [] } = {}) {
  const issues = [];
  const push = (severity, code, message, key) => {
    const entry = issue(severity, code, message, key);
    issues.push(entry);
    return entry;
  };
  const productionMode = isProductionMode(env);
  const profiles = resolveProfiles(env, extraProfiles);
  const profileSet = new Set(profiles);
  for (const profile of profiles) {
    if (!ALLOWED_PROFILES.has(profile)) {
      push(
        "warning",
        "unknown-profile",
        `COMPOSE_PROFILES includes unknown profile "${profile}"`,
        "COMPOSE_PROFILES",
      );
    }
  }
  const targets = {};

  for (const key of REQUIRED_SECRET_KEYS) {
    const problem = validateProductionSecret(env[key]);
    if (problem) {
      push("error", "weak-secret", `${key} ${problem}`, key);
    }
  }
  validateDatabase(env, push);
  validatePublicUrls(env, productionMode, push);
  validateMail(env, profileSet, push, targets);
  validateStorage(env, profileSet, productionMode, push, targets);
  validateHub(env, profileSet, productionMode, push, targets);

  const version = env.VIF_VERSION?.trim();
  if (!version) {
    push(
      "warning",
      "missing-version",
      "VIF_VERSION is not set; images default to 0.1.0",
      "VIF_VERSION",
    );
  } else if (version === "latest") {
    push(
      "error",
      "unpinned-version",
      "VIF_VERSION must be a pinned release tag, not latest",
      "VIF_VERSION",
    );
  } else if (!SAFE_IMAGE_TAG.test(version) || version === "." || version === "..") {
    push("error", "invalid-version", "VIF_VERSION must be a valid image tag", "VIF_VERSION");
  }

  return {
    productionMode,
    profiles,
    issues,
    errors: issues.filter((entry) => entry.severity === "error"),
    warnings: issues.filter((entry) => entry.severity === "warning"),
    infos: issues.filter((entry) => entry.severity === "info"),
    targets,
  };
}

export function probeTcp(host, port, { timeoutMs = 2500 } = {}) {
  return new Promise((resolve) => {
    let settled = false;
    const socket = net.createConnection({ host, port });
    const finish = (result) => {
      if (settled) {
        return;
      }
      settled = true;
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish({ ok: true }));
    socket.once("timeout", () => finish({ ok: false, error: "timeout" }));
    socket.once("error", (error) =>
      finish({ ok: false, error: error.code ? String(error.code) : String(error.message) }),
    );
  });
}

export async function probeHttpReachableUrl(
  rawUrl,
  { timeoutMs = 2500, fetchImpl = globalThis.fetch } = {},
) {
  try {
    const signal =
      typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
        ? AbortSignal.timeout(timeoutMs)
        : undefined;
    const response = await fetchImpl(rawUrl, {
      method: "GET",
      ...(signal ? { signal } : {}),
    });
    if (response.status >= 500) {
      return { ok: false, status: response.status, error: `HTTP ${response.status}` };
    }
    return { ok: true, status: response.status };
  } catch (error) {
    const message =
      error?.name === "TimeoutError" || error?.name === "AbortError"
        ? "timeout"
        : String(error?.message ?? error);
    return { ok: false, status: null, error: message };
  }
}

function singleLabelHost(host) {
  return Boolean(host) && !host.includes(".") && !host.includes(":") && host !== "localhost";
}

async function probeWithFallback({ primary, fallback, probe }) {
  let result = await probe(primary);
  if (result.ok) {
    return { ...result, target: primary };
  }
  if (fallback) {
    const fallbackResult = await probe(fallback);
    if (fallbackResult.ok) {
      return { ...fallbackResult, target: fallback };
    }
    result = fallbackResult;
  }
  return { ...result, target: primary };
}

function composeFallbackUrl(url, env) {
  const parsed = new URL(url);
  if (!singleLabelHost(parsed.hostname)) {
    return null;
  }
  const fallback = new URL(url);
  fallback.hostname = "127.0.0.1";
  const portOverride = env.S3_PORT?.trim();
  if (portOverride && /^\d+$/.test(portOverride)) {
    fallback.port = portOverride;
  } else if (!parsed.port) {
    fallback.port = "9000";
  }
  return fallback.toString();
}

/**
 * Full doctor run: loads the env file (when not passed directly), validates
 * config, probes configured SMTP/S3 reachability, and optionally checks live
 * compose containers + the public readiness endpoint.
 */
export async function runDoctor({
  env: providedEnv,
  envFile,
  composeFile,
  extraProfiles = [],
  offline = false,
  live = false,
  runner,
  probes = {},
  fetchImpl = globalThis.fetch,
  healthUrl,
  timeoutMs = 2500,
} = {}) {
  const issues = [];
  const push = (severity, code, message, key) => {
    issues.push(issue(severity, code, message, key));
  };
  let env = providedEnv;
  let envLoaded = false;
  if (!env) {
    if (!envFile) {
      push("error", "missing-env-file", "No env file specified", "VIF_ENV_FILE");
      env = {};
    } else {
      try {
        env = readEnvFile(envFile);
        envLoaded = true;
      } catch (error) {
        push(
          "error",
          "missing-env-file",
          error instanceof Error ? error.message : String(error),
          "VIF_ENV_FILE",
        );
        env = {};
      }
    }
  }
  if (composeFile && !existsSync(composeFile)) {
    push(
      "error",
      "missing-compose-file",
      `Compose file not found at ${composeFile}`,
      "VIF_COMPOSE_FILE",
    );
  }
  const validation = validateEnvConfig(env, { extraProfiles });
  issues.push(...validation.issues);
  const checkResults = {};

  if (!offline) {
    const tcpProbe = probes.tcp ?? probeTcp;
    const httpProbe =
      probes.http ?? ((url) => probeHttpReachableUrl(url, { timeoutMs, fetchImpl }));
    if (validation.targets.smtp) {
      const { host, port } = validation.targets.smtp;
      const fallback = singleLabelHost(host) && port ? { host: "127.0.0.1", port } : null;
      const result = await probeWithFallback({
        primary: { host, port },
        fallback,
        probe: (target) => tcpProbe(target.host, target.port, { timeoutMs }),
      });
      checkResults.smtp = result;
      if (!result.ok) {
        push(
          "error",
          "smtp-unreachable",
          `SMTP endpoint ${host}:${port} is not reachable${result.error ? ` (${result.error})` : ""}`,
          "SMTP_HOST",
        );
      } else {
        push("info", "smtp-reachable", `SMTP endpoint ${host}:${port} is reachable`, "SMTP_HOST");
      }
    }
    if (validation.targets.s3) {
      const url = validation.targets.s3.url;
      const fallbackUrl = composeFallbackUrl(url, env);
      const result = await probeWithFallback({
        primary: url,
        fallback: fallbackUrl,
        probe: (target) => httpProbe(target),
      });
      checkResults.s3 = result;
      if (!result.ok) {
        push(
          "error",
          "s3-unreachable",
          `S3 endpoint ${new URL(url).origin} is not reachable${result.error ? ` (${result.error})` : ""}`,
          "S3_ENDPOINT",
        );
      } else {
        push(
          "info",
          "s3-reachable",
          `S3 endpoint ${new URL(url).origin} is reachable`,
          "S3_ENDPOINT",
        );
      }
    }
  }

  if (live) {
    if (!composeFile) {
      push(
        "error",
        "missing-compose-file",
        "Live check requires --compose-file",
        "VIF_COMPOSE_FILE",
      );
    } else if (typeof runner === "function") {
      const profiles = resolveProfiles(env, extraProfiles);
      const result = runner(
        composeCommand({ composeFile, envFile, profiles, project: COMPOSE_PROJECT }, [
          "ps",
          "--status",
          "running",
          "-q",
        ]),
        { encoding: "utf8" },
      );
      if (result.status !== 0) {
        push(
          "error",
          "compose-ps-failed",
          "Could not query running Compose containers",
          "VIF_COMPOSE_FILE",
        );
      } else {
        const running = String(result.stdout ?? "")
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean);
        if (running.length === 0) {
          push(
            "error",
            "compose-not-running",
            "No running containers found for the self-host Compose project",
            "VIF_COMPOSE_FILE",
          );
        } else {
          push(
            "info",
            "compose-running",
            `${running.length} running container(s) for the self-host Compose project`,
            "VIF_COMPOSE_FILE",
          );
        }
      }
    } else {
      push("error", "missing-runner", "Live check requires a Docker runner", "VIF_COMPOSE_FILE");
    }
    const url = resolveHealthUrl({ env, healthUrl });
    const health = await checkHealthOnce(url, { fetchImpl, timeoutMs: Math.max(timeoutMs, 1000) });
    checkResults.health = health;
    if (!health.healthy) {
      push(
        "error",
        "health-failed",
        `Health check failed at ${url} (${health.detail})`,
        "VIF_HEALTH_URL",
      );
    } else {
      push("info", "health-ok", `Health check passed at ${url}`, "VIF_HEALTH_URL");
    }
  }

  return {
    ok: !issues.some((entry) => entry.severity === "error"),
    envLoaded,
    productionMode: validation.productionMode,
    profiles: validation.profiles,
    errors: issues.filter((entry) => entry.severity === "error"),
    warnings: issues.filter((entry) => entry.severity === "warning"),
    infos: issues.filter((entry) => entry.severity === "info"),
    issues,
    targets: validation.targets,
    checks: checkResults,
  };
}

export function formatDoctorReport(report) {
  const lines = [];
  for (const entry of report.issues ?? []) {
    const label =
      entry.severity === "error" ? "ERROR" : entry.severity === "warning" ? "WARN" : "INFO";
    lines.push(`[selfhost:doctor] ${label} ${entry.message}`);
  }
  const errorCount = report.errors?.length ?? 0;
  const warningCount = report.warnings?.length ?? 0;
  lines.push(
    errorCount === 0
      ? `[selfhost:doctor] PASS (${warningCount} warning${warningCount === 1 ? "" : "s"})`
      : `[selfhost:doctor] FAIL (${errorCount} error${errorCount === 1 ? "" : "s"}, ${warningCount} warning${warningCount === 1 ? "" : "s"})`,
  );
  return lines;
}
