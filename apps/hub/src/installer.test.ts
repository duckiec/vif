import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  createInstallPlan,
  defaultInstallerOptions,
  renderEnvTemplate,
  renderLaunchdPlist,
  renderSystemdUnit,
  writeInstallPlan,
} from "./installer.js";

const tempDirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "vif-hub-install-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("hub installer", () => {
  it("renders a launchd daemon plist that starts at boot and restarts on exit", () => {
    const options = defaultInstallerOptions({
      platform: "launchd",
      nodePath: "/opt/homebrew/bin/node",
      entryPath: "/opt/vif-hub/dist/main.js",
      dataDir: "/usr/local/var/lib/vif-hub",
      logDir: "/usr/local/var/log/vif-hub",
      envPath: "/usr/local/etc/vif-hub/hub.env",
      unitPath: "/Library/LaunchDaemons/com.vif.hub.plist",
      user: "vifhub",
    });
    const plist = renderLaunchdPlist(options);
    expect(plist).toContain("<key>Label</key>");
    expect(plist).toContain("<string>com.vif.hub</string>");
    expect(plist).toContain("<string>/opt/homebrew/bin/node</string>");
    expect(plist).toContain("<string>/opt/vif-hub/dist/main.js</string>");
    expect(plist).toContain("<key>RunAtLoad</key>");
    expect(plist).toContain("<key>KeepAlive</key>");
    expect(plist).toContain("<true/>");
    expect(plist).toContain("<key>UserName</key>");
    expect(plist).toContain("<string>vifhub</string>");
    expect(plist).toContain("<key>StandardOutPath</key>");
    expect(plist).toContain("/usr/local/var/log/vif-hub/hub.out.log");
    expect(plist).toContain("<key>StandardErrorPath</key>");
    expect(plist).toContain("/usr/local/var/log/vif-hub/hub.err.log");
    expect(plist).toContain("<key>HUB_ENV_FILE</key>");
    expect(plist).toContain("<string>/usr/local/etc/vif-hub/hub.env</string>");
    expect(plist).not.toContain("HUB_SYNC_TOKEN");
  });

  it("renders a systemd unit with Restart=always and WantedBy=multi-user.target", () => {
    const options = defaultInstallerOptions({
      platform: "systemd",
      nodePath: "/usr/bin/node",
      entryPath: "/opt/vif-hub/dist/main.js",
      dataDir: "/var/lib/vif-hub",
      logDir: "/var/log/vif-hub",
      envPath: "/etc/vif-hub/hub.env",
      unitPath: "/etc/systemd/system/vif-hub.service",
      user: "vif-hub",
      venueId: "ven_maison_orme",
    });
    const unit = renderSystemdUnit(options);
    expect(unit).toContain("[Unit]");
    expect(unit).toContain("After=network-online.target");
    expect(unit).toContain("User=vif-hub");
    expect(unit).toContain("Group=vif-hub");
    expect(unit).toContain("ExecStart=/usr/bin/node /opt/vif-hub/dist/main.js");
    expect(unit).toContain("Restart=always");
    expect(unit).toContain("RestartSec=5");
    expect(unit).toContain("HUB_ENV_FILE=/etc/vif-hub/hub.env");
    expect(unit).toContain("ReadWritePaths=/var/lib/vif-hub /var/log/vif-hub");
    expect(unit).toContain("WantedBy=multi-user.target");
    expect(unit).not.toContain("HUB_SYNC_TOKEN");

    const withoutUser = renderSystemdUnit(defaultInstallerOptions({ platform: "systemd" }));
    expect(withoutUser).not.toContain("User=");
  });

  it("renders an env template without a real sync token or card data", () => {
    const template = renderEnvTemplate(
      defaultInstallerOptions({
        platform: "systemd",
        venueId: "ven_test",
        dataDir: "/var/lib/vif-hub",
      }),
    );
    expect(template).toContain("HUB_VENUE_ID=ven_test");
    expect(template).toContain("HUB_DATA_DIR=/var/lib/vif-hub");
    expect(template).toContain("HUB_SYNC_TOKEN=\n");
    expect(template).toContain("HUB_MDNS_HOST=hub.local");
    expect(template).not.toMatch(/HUB_SYNC_TOKEN=\S+/);
  });

  it("builds platform install/uninstall commands and writes files while preserving env", () => {
    const dir = tempDir();
    const macPlan = createInstallPlan({
      platform: "launchd",
      unitPath: join(dir, "com.vif.hub.plist"),
      envPath: join(dir, "etc", "hub.env"),
      dataDir: join(dir, "data"),
      logDir: join(dir, "logs"),
      entryPath: join(dir, "dist", "main.js"),
      nodePath: "/opt/homebrew/bin/node",
    });
    expect(macPlan.commands).toEqual([
      `launchctl bootstrap system ${join(dir, "com.vif.hub.plist")}`,
      "launchctl enable system/com.vif.hub",
      "launchctl kickstart -k system/com.vif.hub",
    ]);
    expect(macPlan.uninstallCommands[0]).toContain("launchctl bootout system/com.vif.hub");

    const linuxPlan = createInstallPlan({
      platform: "systemd",
      unitPath: join(dir, "vif-hub.service"),
      envPath: join(dir, "etc", "hub.env"),
      dataDir: join(dir, "data"),
      logDir: join(dir, "logs"),
      entryPath: join(dir, "dist", "main.js"),
      nodePath: "/usr/bin/node",
    });
    expect(linuxPlan.commands).toContain("systemctl daemon-reload");
    expect(linuxPlan.commands).toContain("systemctl enable --now vif-hub.service");
    expect(linuxPlan.uninstallCommands).toContain("systemctl disable --now vif-hub.service");

    const first = writeInstallPlan(macPlan);
    expect(first.written).toContain(macPlan.unitPath);
    expect(first.written).toContain(macPlan.envPath);
    expect(existsSync(macPlan.unitPath)).toBe(true);
    expect(existsSync(macPlan.envPath)).toBe(true);
    expect(readFileSync(macPlan.unitPath, "utf8")).toContain("<key>RunAtLoad</key>");

    writeFileSync(macPlan.envPath, "HUB_SYNC_TOKEN=operator-secret\n", "utf8");
    const second = writeInstallPlan(macPlan);
    expect(second.skipped).toContain(macPlan.envPath);
    expect(readFileSync(macPlan.envPath, "utf8")).toBe("HUB_SYNC_TOKEN=operator-secret\n");
  });
});
