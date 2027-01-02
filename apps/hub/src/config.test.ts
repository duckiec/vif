import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  HUB_DEFAULT_CLOUD_API_URL,
  HUB_DEFAULT_PORT,
  HUB_DEFAULT_VENUE_ID,
  HUB_VERSION,
  resolveHubConfig,
} from "./config.js";

describe("hub configuration", () => {
  it("provides LAN-first defaults for port 4000, Maison Orme, mDNS, and sandbox printing", () => {
    const config = resolveHubConfig({ NODE_ENV: "test" }, { cwd: "/srv/vif" });
    expect(config.port).toBe(HUB_DEFAULT_PORT);
    expect(config.host).toBe("0.0.0.0");
    expect(config.venueId).toBe(HUB_DEFAULT_VENUE_ID);
    expect(config.venueName).toBe("Maison Orme");
    expect(config.instanceName).toBe("Vif Hub Maison Orme");
    expect(config.cloudApiUrl).toBe(HUB_DEFAULT_CLOUD_API_URL);
    expect(config.syncToken).toBeNull();
    expect(config.mdnsEnabled).toBe(true);
    expect(config.mdnsHost).toBe("hub.local");
    expect(config.printerMode).toBe("sandbox");
    expect(config.printerId).toBe("default");
    expect(config.logLevel).toBe("silent");
    expect(config.version).toBe(HUB_VERSION);
    expect(config.healthMinFreeBytes).toBe(256 * 1024 * 1024);
  });

  it("falls back to VIF_PUBLIC_API_URL when HUB_CLOUD_API_URL is unset", () => {
    const config = resolveHubConfig(
      { VIF_PUBLIC_API_URL: "https://api.example.test/" },
      { cwd: "/srv/vif" },
    );
    expect(config.cloudApiUrl).toBe("https://api.example.test");
  });

  it("reads HUB_* env overrides and resolves relative paths from the working directory", () => {
    const config = resolveHubConfig(
      {
        HUB_PORT: "4100",
        HUB_HOST: "127.0.0.1",
        HUB_DATA_DIR: "var/hub",
        HUB_VENUE_ID: "ven_test",
        HUB_VENUE_NAME: "Bistro Test",
        HUB_INSTANCE_NAME: "Hub Test",
        HUB_CLOUD_API_URL: "https://api.example.test/",
        HUB_SYNC_TOKEN: "  secret-token  ",
        HUB_SYNC_INTERVAL_MS: "250",
        HUB_SYNC_BATCH_SIZE: "10",
        HUB_SYNC_MAX_ATTEMPTS: "3",
        HUB_MDNS_ENABLED: "0",
        HUB_MDNS_HOST: "hub.test.local",
        HUB_PRINTER_MODE: "disabled",
        HUB_PRINTER_ID: "bar",
        HUB_PRINTER_NAME: "Bar",
        HUB_PRINT_INTERVAL_MS: "100",
        HUB_LOG_LEVEL: "debug",
        HUB_LOG_FILE: "logs/hub.log",
        HUB_MIN_FREE_MB: "0",
        HUB_EVENT_RETENTION: "123",
        HUB_WS_HEARTBEAT_MS: "500",
        VIF_ENV: "staging",
        VIF_RELEASE: "abc123",
      },
      { cwd: "/srv/vif" },
    );
    expect(config).toMatchObject({
      port: 4100,
      host: "127.0.0.1",
      venueId: "ven_test",
      venueName: "Bistro Test",
      instanceName: "Hub Test",
      cloudApiUrl: "https://api.example.test",
      syncToken: "secret-token",
      syncIntervalMs: 250,
      syncBatchSize: 10,
      syncMaxAttempts: 3,
      mdnsEnabled: false,
      mdnsHost: "hub.test.local",
      printerMode: "disabled",
      printerId: "bar",
      printerName: "Bar",
      printIntervalMs: 100,
      logLevel: "debug",
      environment: "staging",
      release: "abc123",
      healthMinFreeBytes: 0,
      eventRetentionLimit: 123,
      heartbeatMs: 500,
    });
    const cwd = resolve("/srv/vif");
    expect(config.dataDir).toBe(join(cwd, "var", "hub"));
    expect(config.dbPath).toBe(join(config.dataDir, "hub.sqlite"));
    expect(config.logFile).toBe(join(cwd, "logs", "hub.log"));
  });

  it("rejects invalid ports, URLs, log levels, printer modes, and batch sizes", () => {
    expect(() => resolveHubConfig({ HUB_PORT: "0" })).toThrow("HUB_PORT");
    expect(() => resolveHubConfig({ HUB_PORT: "70000" })).toThrow("HUB_PORT");
    expect(() => resolveHubConfig({ HUB_CLOUD_API_URL: "ftp://api.test" })).toThrow(
      "HUB_CLOUD_API_URL",
    );
    expect(() => resolveHubConfig({ HUB_LOG_LEVEL: "loud" })).toThrow("HUB_LOG_LEVEL");
    expect(() => resolveHubConfig({ HUB_PRINTER_MODE: "laser" })).toThrow("HUB_PRINTER_MODE");
    expect(() => resolveHubConfig({ HUB_SYNC_BATCH_SIZE: "101" })).toThrow("HUB_SYNC_BATCH_SIZE");
  });
});
