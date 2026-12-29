import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { resolveHubConfig } from "./config.js";
import { createHubLogger } from "./logger.js";

describe("hub logger", () => {
  it("writes structured JSON lines to HUB_LOG_FILE and redacts secrets", async () => {
    const dir = mkdtempSync(join(tmpdir(), "vif-hub-log-"));
    try {
      const logFile = join(dir, "logs", "hub.log");
      const config = resolveHubConfig(
        {
          HUB_DATA_DIR: dir,
          HUB_LOG_FILE: logFile,
          HUB_LOG_LEVEL: "info",
          HUB_MDNS_ENABLED: "0",
          HUB_VENUE_ID: "ven_test",
        },
        { cwd: dir },
      );
      const handle = createHubLogger(config);
      handle.logger.info(
        {
          token: "secret-token-value",
          syncToken: "another-secret",
          authorization: "Bearer hidden",
          password: "pw",
          nested: { token: "nested-secret" },
        },
        "hub log test",
      );
      handle.logger.error({ err: "boom" }, "hub error test");
      await handle.close();
      expect(handle.filePath).toBe(logFile);
      const lines = readFileSync(logFile, "utf8").trim().split("\n");
      expect(lines).toHaveLength(2);
      const parsed = JSON.parse(lines[0] ?? "{}") as Record<string, unknown>;
      expect(parsed).toMatchObject({
        level: "info",
        service: "vif-hub",
        venueId: "ven_test",
        version: "0.1.0",
        msg: "hub log test",
        token: "[redacted]",
        syncToken: "[redacted]",
        authorization: "[redacted]",
        password: "[redacted]",
      });
      expect((parsed.nested as Record<string, unknown>).token).toBe("[redacted]");
      const text = lines.join("\n");
      expect(text).toContain('"msg":"hub error test"');
      expect(text).not.toContain("secret-token-value");
      expect(text).not.toContain("another-secret");
      expect(text).not.toContain("Bearer hidden");
      expect(text).not.toContain("nested-secret");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
