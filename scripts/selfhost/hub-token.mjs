import { EnvFileError, patchEnvFile, readEnvFile } from "./env-file.mjs";
import { generateHubToken, validateHubToken } from "./secrets.mjs";

export class HubTokenError extends Error {
  constructor(message, code = "HUB_TOKEN_ERROR") {
    super(message);
    this.name = "HubTokenError";
    this.code = code;
  }
}

export async function runHubToken({ envFile, rotate = false, stdout = () => {} } = {}) {
  if (!envFile) {
    throw new HubTokenError("An env file is required for hub-token.");
  }
  let current;
  try {
    current = readEnvFile(envFile);
  } catch (error) {
    if (error instanceof EnvFileError) {
      throw error;
    }
    throw new HubTokenError(error instanceof Error ? error.message : String(error));
  }
  const existing = current.HUB_SYNC_TOKEN?.trim() ?? "";
  if (existing && !rotate) {
    throw new HubTokenError(
      "HUB_SYNC_TOKEN is already set. Re-run with --rotate to replace it (the existing token is never printed).",
    );
  }
  const token = generateHubToken();
  const problem = validateHubToken(token);
  if (problem) {
    throw new HubTokenError(`Generated hub token is invalid: ${problem}`);
  }
  patchEnvFile(envFile, { HUB_SYNC_TOKEN: token });
  const rotated = Boolean(existing);
  stdout(
    `[selfhost:hub-token] ${rotated ? "Rotated" : "Issued"} HUB_SYNC_TOKEN (shown once; store it now):`,
  );
  stdout(token);
  stdout(
    `[selfhost:hub-token] Written to ${envFile}. Leave HUB_SYNC_TOKEN blank for LAN-only mode.`,
  );
  return { envFile, token, rotated, printed: true };
}
