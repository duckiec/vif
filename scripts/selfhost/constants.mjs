import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Repo root derived from this module, never a hardcoded machine path. */
export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

export const CLI_VERSION = "0.1.0";
export const COMPATIBLE_RELEASE = "0.1.0";
export const API_CONTRACT_VERSION = "v1";

export const COMPOSE_PROJECT = "vif-selfhost";
export const DEFAULT_COMPOSE_FILE = "deploy/selfhost/compose.yml";
export const DEFAULT_ENV_FILE = "deploy/selfhost/.env";
export const DEFAULT_BACKUP_ROOT = "backups/selfhost";

export const DEFAULT_WEB_URL = "http://localhost:8080";
export const DEFAULT_API_URL = "http://localhost:8080";
export const DEFAULT_KDS_URL = "http://localhost:8082";
export const DEFAULT_WEB_PORT = 8080;
export const DEFAULT_KDS_PORT = 8082;
export const DEFAULT_HUB_PORT = 4000;

export const IMAGE_REPOSITORIES = {
  api: "ghcr.io/duckiec/vif-api",
  web: "ghcr.io/duckiec/vif-web",
  kds: "ghcr.io/duckiec/vif-kds",
  hub: "ghcr.io/duckiec/vif-hub",
};

export const DEFAULT_IMAGE_TAG = "0.1.0";
export const IMAGE_TAG_TEMPLATE = ["$", "{VIF_VERSION:-0.1.0}"].join("");

export const REQUIRED_COMPOSE_SERVICES = ["postgres", "redis", "migrate", "api"];
export const ALLOWED_PROFILES = ["s3", "mail", "hub", "observability"];

/** Helper image used only to stream persistent Docker volumes during backup/restore. */
export const BACKUP_HELPER_IMAGE = "postgres:16.16-alpine";

export const BACKUP_FORMAT_VERSION = 1;
export const BACKUP_TOOL_NAME = "vif-selfhost-cli";

export const SECRET_MIN_LENGTH = 32;

export function absoluteFromRepo(repoRoot, value) {
  return resolve(repoRoot, value);
}
