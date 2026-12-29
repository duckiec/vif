import { chmodSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * launchd (macOS) and systemd (Linux) installer for the Venue Hub appliance
 * (STEP-020). Rendering is pure so operators can review `--print` output and
 * tests can verify `RunAtLoad` / `KeepAlive` / `Restart=always`.
 */

export type InstallerPlatform = "launchd" | "systemd";

export const HUB_LAUNCHD_LABEL = "com.vif.hub";
export const HUB_SYSTEMD_UNIT = "vif-hub.service";

export interface InstallerOptions {
  platform: InstallerPlatform;
  label: string;
  nodePath: string;
  entryPath: string;
  workingDir: string;
  dataDir: string;
  logDir: string;
  envPath: string;
  unitPath: string;
  port: number;
  host: string;
  venueId: string;
  venueName: string;
  cloudApiUrl: string;
  user: string | null;
}

export interface InstallerOverrides {
  platform?: InstallerPlatform;
  label?: string;
  nodePath?: string;
  entryPath?: string;
  workingDir?: string;
  dataDir?: string;
  logDir?: string;
  envPath?: string;
  unitPath?: string;
  port?: number;
  host?: string;
  venueId?: string;
  venueName?: string;
  cloudApiUrl?: string;
  user?: string | null;
}

export interface InstallFile {
  path: string;
  content: string;
  mode: number;
  overwrite: boolean;
}

export interface InstallPlan {
  platform: InstallerPlatform;
  label: string;
  unitPath: string;
  envPath: string;
  dataDir: string;
  logDir: string;
  files: InstallFile[];
  commands: string[];
  uninstallCommands: string[];
  notes: string[];
}

const DEFAULT_ENTRY_PATH = fileURLToPath(new URL("./main.js", import.meta.url));

function xmlEscape(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function quoteIfNeeded(value: string): string {
  return /\s/.test(value) ? `"${value.replaceAll('"', '\\"')}"` : value;
}

export function defaultInstallerOptions(overrides: InstallerOverrides = {}): InstallerOptions {
  const platform = overrides.platform ?? (process.platform === "darwin" ? "launchd" : "systemd");
  const entryPath = overrides.entryPath ?? DEFAULT_ENTRY_PATH;
  const workingDir = overrides.workingDir ?? dirname(entryPath);
  const label = overrides.label ?? (platform === "launchd" ? HUB_LAUNCHD_LABEL : HUB_SYSTEMD_UNIT);
  const launchd = platform === "launchd";
  return {
    platform,
    label,
    nodePath: overrides.nodePath ?? process.execPath,
    entryPath,
    workingDir,
    dataDir: overrides.dataDir ?? (launchd ? "/usr/local/var/lib/vif-hub" : "/var/lib/vif-hub"),
    logDir: overrides.logDir ?? (launchd ? "/usr/local/var/log/vif-hub" : "/var/log/vif-hub"),
    envPath:
      overrides.envPath ?? (launchd ? "/usr/local/etc/vif-hub/hub.env" : "/etc/vif-hub/hub.env"),
    unitPath:
      overrides.unitPath ??
      (launchd
        ? `/Library/LaunchDaemons/${HUB_LAUNCHD_LABEL}.plist`
        : `/etc/systemd/system/${HUB_SYSTEMD_UNIT}`),
    port: overrides.port ?? 4000,
    host: overrides.host ?? "0.0.0.0",
    venueId: overrides.venueId ?? "ven_maison_orme",
    venueName: overrides.venueName ?? "Maison Orme",
    cloudApiUrl: overrides.cloudApiUrl ?? "https://api.vif.app",
    user: overrides.user ?? null,
  };
}

export function launchdLogPaths(options: InstallerOptions): { stdout: string; stderr: string } {
  return {
    stdout: `${options.logDir}/hub.out.log`,
    stderr: `${options.logDir}/hub.err.log`,
  };
}

export function renderLaunchdPlist(options: InstallerOptions): string {
  const logs = launchdLogPaths(options);
  const env: Array<[string, string]> = [
    ["NODE_ENV", "production"],
    ["HUB_ENV_FILE", options.envPath],
    ["HUB_DATA_DIR", options.dataDir],
    ["HUB_PORT", String(options.port)],
    ["HUB_HOST", options.host],
    ["HUB_VENUE_ID", options.venueId],
  ];
  const envEntries = env
    .map(
      ([key, value]) =>
        `      <key>${xmlEscape(key)}</key>\n      <string>${xmlEscape(value)}</string>`,
    )
    .join("\n");
  const userEntries = options.user
    ? `    <key>UserName</key>\n    <string>${xmlEscape(options.user)}</string>\n    <key>GroupName</key>\n    <string>${xmlEscape(options.user)}</string>\n`
    : "";
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>${xmlEscape(options.label)}</string>
    <key>ProgramArguments</key>
    <array>
      <string>${xmlEscape(options.nodePath)}</string>
      <string>${xmlEscape(options.entryPath)}</string>
    </array>
    <key>WorkingDirectory</key>
    <string>${xmlEscape(options.workingDir)}</string>
    <key>EnvironmentVariables</key>
    <dict>
${envEntries}
    </dict>
${userEntries}    <key>RunAtLoad</key>
    <true/>
    <key>KeepAlive</key>
    <true/>
    <key>ThrottleInterval</key>
    <integer>5</integer>
    <key>StandardOutPath</key>
    <string>${xmlEscape(logs.stdout)}</string>
    <key>StandardErrorPath</key>
    <string>${xmlEscape(logs.stderr)}</string>
</dict>
</plist>
`;
}

export function renderSystemdUnit(options: InstallerOptions): string {
  const userLines = options.user ? `User=${options.user}\nGroup=${options.user}\n` : "";
  return `[Unit]
Description=Vif Venue Hub (${options.venueId})
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=${options.workingDir}
Environment=NODE_ENV=production
Environment=${quoteIfNeeded(`HUB_ENV_FILE=${options.envPath}`)}
Environment=${quoteIfNeeded(`HUB_DATA_DIR=${options.dataDir}`)}
Environment=HUB_PORT=${options.port}
Environment=HUB_HOST=${options.host}
Environment=HUB_VENUE_ID=${options.venueId}
${userLines}ExecStart=${quoteIfNeeded(options.nodePath)} ${quoteIfNeeded(options.entryPath)}
Restart=always
RestartSec=5
TimeoutStopSec=15
KillSignal=SIGTERM
KillMode=mixed
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ReadWritePaths=${quoteIfNeeded(options.dataDir)} ${quoteIfNeeded(options.logDir)}
StandardOutput=journal
StandardError=journal
SyslogIdentifier=vif-hub

[Install]
WantedBy=multi-user.target
`;
}

export function renderEnvTemplate(options: InstallerOptions): string {
  return `# Vif Venue Hub environment (chmod 600; never commit real tokens).
NODE_ENV=production
HUB_VENUE_ID=${options.venueId}
HUB_VENUE_NAME=${options.venueName}
HUB_PORT=${options.port}
HUB_HOST=${options.host}
HUB_DATA_DIR=${options.dataDir}
HUB_CLOUD_API_URL=${options.cloudApiUrl}
# Hub bearer token from the cloud API. Leave blank to run LAN-only.
HUB_SYNC_TOKEN=
HUB_SYNC_INTERVAL_MS=5000
HUB_MDNS_ENABLED=1
HUB_MDNS_HOST=hub.local
HUB_PRINTER_MODE=sandbox
HUB_LOG_LEVEL=info
# Optional JSON-lines log file (launchd captures stdout/stderr separately).
# HUB_LOG_FILE=${options.logDir}/hub.jsonl
`;
}

export function createInstallPlan(overrides: InstallerOverrides = {}): InstallPlan {
  const options = defaultInstallerOptions(overrides);
  const launchd = options.platform === "launchd";
  const unitContent = launchd ? renderLaunchdPlist(options) : renderSystemdUnit(options);
  const files: InstallFile[] = [
    { path: options.unitPath, content: unitContent, mode: 0o644, overwrite: true },
    {
      path: options.envPath,
      content: renderEnvTemplate(options),
      mode: 0o600,
      overwrite: false,
    },
  ];
  const commands = launchd
    ? [
        `launchctl bootstrap system ${options.unitPath}`,
        `launchctl enable system/${options.label}`,
        `launchctl kickstart -k system/${options.label}`,
      ]
    : [
        "systemctl daemon-reload",
        `systemctl enable --now ${options.label}`,
        `systemctl status ${options.label} --no-pager`,
      ];
  const uninstallCommands = launchd
    ? [`launchctl bootout system/${options.label}`, `rm -f ${options.unitPath}`]
    : [
        `systemctl disable --now ${options.label}`,
        `rm -f ${options.unitPath}`,
        "systemctl daemon-reload",
      ];
  const logs = launchd ? launchdLogPaths(options) : null;
  const notes = [
    `Review ${options.envPath} (mode 0600) and set HUB_SYNC_TOKEN before starting.`,
    launchd
      ? `launchd starts the hub at boot (RunAtLoad) and restarts it on exit (KeepAlive). Logs: ${logs?.stdout ?? options.logDir}/hub.out.log and hub.err.log.`
      : `systemd starts the hub at boot (WantedBy=multi-user.target) and restarts it on exit (Restart=always). Logs: journalctl -u ${options.label} -f.`,
    "Verify after install/reboot: curl --resolve hub.local:4000:127.0.0.1 http://hub.local:4000/health",
  ];
  return {
    platform: options.platform,
    label: options.label,
    unitPath: options.unitPath,
    envPath: options.envPath,
    dataDir: options.dataDir,
    logDir: options.logDir,
    files,
    commands,
    uninstallCommands,
    notes,
  };
}

export interface WriteInstallResult {
  written: string[];
  skipped: string[];
}

export function writeInstallPlan(plan: InstallPlan): WriteInstallResult {
  mkdirSync(plan.dataDir, { recursive: true });
  mkdirSync(plan.logDir, { recursive: true });
  const result: WriteInstallResult = { written: [], skipped: [] };
  for (const file of plan.files) {
    if (!file.overwrite && existsSync(file.path)) {
      result.skipped.push(file.path);
      continue;
    }
    mkdirSync(dirname(file.path), { recursive: true });
    writeFileSync(file.path, file.content, { encoding: "utf8", mode: file.mode });
    try {
      chmodSync(file.path, file.mode);
    } catch {
      // chmod is a no-op on some filesystems (e.g. Windows dev hosts).
    }
    result.written.push(file.path);
  }
  return result;
}
