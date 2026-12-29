import { createWriteStream, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import pino, { type DestinationStream, type Logger } from "pino";
import type { HubConfig } from "./config.js";

/**
 * Structured pino logging for the Venue Hub with credential/card redaction.
 * Logs go to stdout (launchd/systemd capture it) and optionally to `HUB_LOG_FILE`.
 */
export const HUB_LOG_REDACT_PATHS = [
  "password",
  "newPassword",
  "token",
  "syncToken",
  "accessToken",
  "refreshToken",
  "challengeToken",
  "secret",
  "mfa_secret",
  "mfaSecret",
  "authorization",
  "cookie",
  "set-cookie",
  "x-api-key",
  "apiKey",
  "req.headers.authorization",
  "req.headers.cookie",
  "req.headers['x-api-key']",
  "headers.authorization",
  "headers.cookie",
  "*.password",
  "*.token",
  "*.syncToken",
  "*.secret",
  "*.authorization",
  "*.cookie",
  "*.cardNumber",
  "*.cvv",
  "HUB_SYNC_TOKEN",
];

export interface HubLoggerHandle {
  logger: Logger;
  filePath: string | null;
  close: () => Promise<void>;
}

export function createHubLogger(
  config: HubConfig,
  options: { destination?: DestinationStream } = {},
): HubLoggerHandle {
  const pinoOptions = {
    level: config.logLevel,
    base: {
      service: "vif-hub",
      environment: config.environment,
      release: config.release,
      version: config.version,
      venueId: config.venueId,
    },
    messageKey: "msg",
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: {
      level: (label: string) => ({ level: label }),
    },
    redact: {
      paths: HUB_LOG_REDACT_PATHS,
      censor: "[redacted]",
    },
  };

  if (options.destination) {
    return {
      logger: pino(pinoOptions, options.destination),
      filePath: null,
      close: async () => {},
    };
  }

  if (config.logFile) {
    mkdirSync(dirname(config.logFile), { recursive: true });
    const fileStream = createWriteStream(config.logFile, { flags: "a" });
    const stream = pino.multistream([{ stream: process.stdout }, { stream: fileStream }]);
    return {
      logger: pino(pinoOptions, stream),
      filePath: config.logFile,
      close: () =>
        new Promise((resolveClose) => {
          fileStream.end(() => resolveClose());
          fileStream.once("error", () => resolveClose());
        }),
    };
  }

  return {
    logger: pino(pinoOptions),
    filePath: null,
    close: async () => {},
  };
}
