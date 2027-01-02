import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createServer as createHttpServer } from "node:http";
import net from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import type {
  BackupManifest,
  DockerRunner,
  EnvRecord,
  InitFlags,
  RunnerOptions,
  RunnerResult,
} from "../scripts/selfhost/index.mjs";
import * as selfhost from "../scripts/selfhost/index.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const tempDirs: string[] = [];

function makeTempDir(prefix = "vif-selfhost-test-") {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

function makeEnvFixture(flags: InitFlags = {}) {
  const dir = makeTempDir();
  const envFile = join(dir, ".env");
  const composeFile = join(dir, "compose.yml");
  writeFileSync(composeFile, "services: {}\n", "utf8");
  const built = selfhost.buildInitEnvironment({ flags, processEnv: {} });
  writeFileSync(envFile, selfhost.renderEnvTemplate(built.env), { mode: 0o600 });
  return { dir, envFile, composeFile, env: { ...built.env }, summary: built.summary };
}

function ok(stdout = ""): RunnerResult {
  return { status: 0, stdout, stderr: "" };
}

function capture() {
  const out: string[] = [];
  const err: string[] = [];
  return {
    out,
    err,
    io: {
      out: (line: string) => out.push(line),
      err: (line: string) => err.push(line),
    },
  };
}

describe("self-host CLI contract and no-side-effect commands", () => {
  it("exposes the frozen root package scripts", () => {
    const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    const expected = {
      "selfhost:init": "node scripts/selfhost/cli.mjs init",
      "selfhost:setup": "node scripts/selfhost/cli.mjs init",
      "selfhost:up": "node scripts/selfhost/cli.mjs up",
      "selfhost:down": "node scripts/selfhost/cli.mjs down",
      "selfhost:logs": "node scripts/selfhost/cli.mjs logs",
      "selfhost:ps": "node scripts/selfhost/cli.mjs ps",
      "selfhost:doctor": "node scripts/selfhost/cli.mjs doctor",
      "selfhost:backup": "node scripts/selfhost/cli.mjs backup",
      "selfhost:restore": "node scripts/selfhost/cli.mjs restore",
      "selfhost:upgrade": "node scripts/selfhost/cli.mjs upgrade",
      "selfhost:hub-token": "node scripts/selfhost/cli.mjs hub-token",
      "selfhost:version": "node scripts/selfhost/cli.mjs version",
    };
    for (const [name, command] of Object.entries(expected)) {
      expect(manifest.scripts[name]).toBe(command);
    }
    expect(manifest.scripts["dev:infra"]).toBe("node scripts/infra.mjs up");
  });

  it("runs --help and version without touching Docker or creating files", () => {
    const cli = join(root, "scripts", "selfhost", "cli.mjs");
    const envBefore = existsSync(join(root, "deploy", "selfhost", ".env"));
    const help = spawnSync(process.execPath, [cli, "--help"], { cwd: root, encoding: "utf8" });
    expect(help.status).toBe(0);
    expect(help.stdout).toContain("selfhost:init");
    expect(help.stdout).toContain("selfhost:restore");
    expect(help.stdout).toContain("selfhost:upgrade");
    const version = spawnSync(process.execPath, [cli, "version"], {
      cwd: root,
      encoding: "utf8",
    });
    expect(version.status).toBe(0);
    expect(version.stdout).toContain("Vif self-host CLI 0.1.0");
    expect(version.stdout).toContain("Compatible Vif release: 0.1.0");
    expect(version.stdout).toContain("vif-selfhost");
    expect(version.stdout).toContain("ghcr.io/duckiec/vif-api");
    expect(version.stdout).toContain("API contract: v1");
    const initHelp = spawnSync(process.execPath, [cli, "init", "--help"], {
      cwd: root,
      encoding: "utf8",
    });
    expect(initHelp.status).toBe(0);
    expect(initHelp.stdout).toContain("--bootstrap");
    expect(initHelp.stdout).toContain("--domain");
    expect(existsSync(join(root, "deploy", "selfhost", ".env"))).toBe(envBefore);
  });

  it("delegates Docker to WSL on win32 with configurable env and paths", () => {
    const calls: Array<{ command: string; args: string[]; options?: Record<string, unknown> }> = [];
    const runner = selfhost.createDockerRunner({
      platform: "win32",
      env: {},
      cwd: "C:\\repo",
      wslDistro: "Ubuntu",
      spawnSyncImpl: (command, args, options) => {
        calls.push({ command, args, ...(options ? { options } : {}) });
        return { status: 0, stdout: "compose-ok\n", stderr: "" };
      },
    });
    const result = runner(["compose", "-f", "C:\\repo\\deploy\\selfhost\\compose.yml", "ps"], {
      encoding: "utf8",
      env: { VIF_VERSION: "0.2.0" },
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toBe("compose-ok\n");
    expect(calls).toHaveLength(1);
    const call = calls[0];
    expect(call?.command).toBe("wsl.exe");
    expect(call?.args.slice(0, 5)).toEqual(["-d", "Ubuntu", "-e", "bash", "-lc"]);
    const script = call?.args[5] ?? "";
    expect(script).toContain("cd \"$(wslpath -a 'C:/repo')\"");
    expect(script).toContain("wslpath -a 'C:/repo/deploy/selfhost/compose.yml'");
    expect(script).toContain("VIF_VERSION");
    expect(script).toContain("0.2.0");
    expect(script).toContain("docker");
    expect(script).toContain("compose");
  });
});

describe("env file, secrets, and URL helpers", () => {
  it("parses env files and patches keys while preserving comments", () => {
    const parsed = selfhost.parseEnvFile(
      [
        "# comment",
        "export FOO=bar",
        'QUOTED="hello world"',
        "SINGLE='literal # value'",
        "WITH_COMMENT=value # trailing",
        "EMPTY=",
      ].join("\n"),
    );
    expect(parsed).toEqual({
      FOO: "bar",
      QUOTED: "hello world",
      SINGLE: "literal # value",
      WITH_COMMENT: "value",
      EMPTY: "",
    });
    const updated = selfhost.updateEnvFileContent("# keep me\nAUTH_JWT_SECRET=old\nOTHER=1\n", {
      AUTH_JWT_SECRET: "new-value",
      ADDED: "x",
    });
    expect(updated).toContain("# keep me");
    expect(updated).toContain("AUTH_JWT_SECRET=new-value");
    expect(updated).toContain("OTHER=1");
    expect(updated).toContain("ADDED=x");
    expect(updated).not.toContain("AUTH_JWT_SECRET=old");
  });

  it("writes env files atomically and refuses to overwrite by default", () => {
    const dir = makeTempDir();
    const envFile = join(dir, ".env");
    selfhost.writeEnvFileAtomic(envFile, "A=1\n", { overwrite: false, mode: 0o600 });
    expect(readFileSync(envFile, "utf8")).toBe("A=1\n");
    expect(() =>
      selfhost.writeEnvFileAtomic(envFile, "A=2\n", { overwrite: false, mode: 0o600 }),
    ).toThrow(/already exists/);
    expect(readFileSync(envFile, "utf8")).toBe("A=1\n");
    selfhost.writeEnvFileAtomic(envFile, "A=2\n", { overwrite: true, mode: 0o600 });
    expect(readFileSync(envFile, "utf8")).toBe("A=2\n");
    expect(readdirSync(dir).filter((name) => name.endsWith(".tmp"))).toEqual([]);
    if (process.platform !== "win32") {
      expect(statSync(envFile).mode & 0o777).toBe(0o600);
    }
  });

  it("generates strong secrets and validates hub tokens and URLs", () => {
    expect(selfhost.validateProductionSecret("short")).toContain("at least 32");
    expect(
      selfhost.validateProductionSecret("vif-local-only-jwt-secret-change-me-before-production"),
    ).toContain("placeholder");
    expect(selfhost.validateProductionSecret("a".repeat(40))).toContain("variety");
    expect(selfhost.validateProductionSecret(undefined)).toContain("required");
    for (let index = 0; index < 5; index += 1) {
      const secret = selfhost.generateSecret();
      expect(secret.length).toBeGreaterThanOrEqual(32);
      expect(selfhost.validateProductionSecret(secret)).toBeNull();
    }
    const token = selfhost.generateHubToken();
    expect(selfhost.validateHubToken(token)).toBeNull();
    expect(selfhost.validateHubToken("too-short")).toContain("at least 32");
    expect(selfhost.validateHubToken(`${token} whitespace`)).toContain("whitespace");
    expect(selfhost.validateHubToken(`placeholder-${token}`)).toContain("placeholder");

    expect(selfhost.isLocalOrPrivateHostname("192.168.1.20")).toBe(true);
    expect(selfhost.isLocalOrPrivateHostname("10.0.0.5")).toBe(true);
    expect(selfhost.isLocalOrPrivateHostname("localhost")).toBe(true);
    expect(selfhost.isLocalOrPrivateHostname("vif.example.com")).toBe(false);
    expect(selfhost.validatePublicUrl("https://vif.example.com").origin).toBe(
      "https://vif.example.com",
    );
    expect(
      selfhost.validatePublicUrl("http://vif.example.com", { rejectPublicHttp: true }).problem,
    ).toContain("https://");
    expect(selfhost.validatePublicUrl("http://localhost:8080/").origin).toBe(
      "http://localhost:8080",
    );
    expect(selfhost.validatePublicUrl("http://localhost:8080/path").problem).toContain("path");
    expect(selfhost.validatePublicUrl("http://user:pass@localhost:8080").problem).toContain(
      "credentials",
    );
    expect(selfhost.validatePublicUrl("http://localhost:8080?x=1").problem).toContain("query");
    expect(
      selfhost.validatePublicUrl("http://localhost:8080", { requireHttps: true }).problem,
    ).toContain("https://");
  });
});

describe("init/setup", () => {
  it("generates a valid local config without printing secrets", async () => {
    const dir = makeTempDir();
    const envFile = join(dir, ".env");
    const composeFile = join(dir, "compose.yml");
    writeFileSync(composeFile, "services: {}\n", "utf8");
    const output = capture();
    const result = await selfhost.runInit({
      envFile,
      composeFile,
      processEnv: {},
      stdout: output.io.out,
      stderr: output.io.err,
    });
    expect(result.wrote).toBe(true);
    expect(result.webUrl).toBe("http://localhost:8080");
    expect(result.kdsUrl).toBe("http://localhost:8082");
    expect(existsSync(envFile)).toBe(true);
    const env = selfhost.readEnvFile(envFile);
    expect(env.VIF_VERSION).toBe("0.1.0");
    expect(env.VIF_SITE_ADDRESS).toBe(":8080");
    expect(env.VIF_KDS_SITE_ADDRESS).toBe(":8082");
    expect(env.VIF_HTTP_PORT).toBe("8080");
    expect(env.VIF_ALLOW_INSECURE_HTTP).toBe("true");
    expect(env.VIF_PUBLIC_API_URL).toBe("http://localhost:8080");
    expect(env.VIF_PUBLIC_KDS_URL).toBe("http://localhost:8082");
    expect(env.VIF_COOKIE_SECURE).toBe("false");
    expect(env.HUB_SYNC_TOKEN).toBe("");
    expect(env.DATABASE_URL).toContain("@postgres:5432/vif");
    expect(env.DATABASE_URL).toContain(encodeURIComponent(env.POSTGRES_PASSWORD ?? ""));
    expect(env.REDIS_URL).toBe("redis://redis:6379");
    expect(env).not.toHaveProperty("VIF_BOOTSTRAP_PASSWORD");
    const validation = selfhost.validateEnvConfig(env);
    expect(validation.errors).toEqual([]);
    const text = output.out.join("\n");
    for (const secretKey of [
      "AUTH_JWT_SECRET",
      "INTEGRATION_ENCRYPTION_KEY",
      "POSTGRES_PASSWORD",
      "S3_SECRET_KEY",
      "LIGHTSPEED_WEBHOOK_SECRET",
    ]) {
      const value = env[secretKey];
      expect(value).toBeTruthy();
      expect(text).not.toContain(value as string);
    }
    expect(text).toContain("Strong secrets were generated and are not displayed");

    const before = readFileSync(envFile, "utf8");
    await expect(
      selfhost.runInit({
        envFile,
        composeFile,
        processEnv: {},
        stdout: () => {},
        stderr: () => {},
      }),
    ).rejects.toThrow(/already exists/);
    expect(readFileSync(envFile, "utf8")).toBe(before);

    const forced = await selfhost.runInit({
      envFile,
      composeFile,
      processEnv: {},
      flags: { force: true },
      stdout: () => {},
      stderr: () => {},
    });
    expect(forced.wrote).toBe(true);
    const rotated = selfhost.readEnvFile(envFile);
    expect(rotated.AUTH_JWT_SECRET).not.toBe(env.AUTH_JWT_SECRET);
  });

  it("supports domain HTTPS, LAN, profiles, and rejects invalid combinations", () => {
    const domain = selfhost.buildInitEnvironment({
      flags: { domain: "vif.example.com", acmeEmail: "ops@example.com" },
      processEnv: {},
    });
    expect(domain.env.VIF_ENV).toBe("production");
    expect(domain.env.VIF_HTTPS).toBe("true");
    expect(domain.env.VIF_COOKIE_SECURE).toBe("true");
    expect(domain.env.VIF_SITE_ADDRESS).toBe("vif.example.com");
    expect(domain.env.VIF_KDS_SITE_ADDRESS).toBe("kds.vif.example.com");
    expect(domain.env.VIF_ALLOW_INSECURE_HTTP).toBe("false");
    expect(domain.env.VIF_ACME_EMAIL).toBe("ops@example.com");
    expect(domain.env.VIF_PUBLIC_WEB_URL).toBe("https://vif.example.com");
    expect(domain.env.VIF_PUBLIC_API_URL).toBe("https://vif.example.com");
    expect(domain.env.VIF_PUBLIC_KDS_URL).toBe("https://kds.vif.example.com");
    expect(selfhost.validateEnvConfig(domain.env).errors).toEqual([]);

    const lan = selfhost.buildInitEnvironment({
      flags: { lan: true, host: "192.168.1.20", webPort: "8090", kdsPort: "8092" },
      processEnv: {},
    });
    expect(lan.env.VIF_ENV).toBe("local");
    expect(lan.env.VIF_PUBLIC_WEB_URL).toBe("http://192.168.1.20:8090");
    expect(lan.env.VIF_PUBLIC_API_URL).toBe("http://192.168.1.20:8090");
    expect(lan.env.VIF_PUBLIC_KDS_URL).toBe("http://192.168.1.20:8092");
    expect(lan.env.VIF_SITE_ADDRESS).toBe(":8090");
    expect(lan.env.VIF_KDS_SITE_ADDRESS).toBe(":8092");
    expect(lan.env.VIF_HTTP_PORT).toBe("8090");
    expect(lan.env.VIF_ALLOW_INSECURE_HTTP).toBe("true");
    expect(selfhost.validateEnvConfig(lan.env).errors).toEqual([]);

    const profiles = selfhost.buildInitEnvironment({
      flags: { profile: ["s3", "mail", "hub", "observability"] },
      processEnv: {},
    });
    expect(profiles.env.COMPOSE_PROFILES).toBe("s3,mail,hub,observability");
    expect(profiles.env.STORAGE_DRIVER).toBe("s3");
    expect(profiles.env.MAIL_DRIVER).toBe("smtp");
    expect(profiles.env.SMTP_HOST).toBe("mailpit");
    expect(selfhost.validateEnvConfig(profiles.env).errors).toEqual([]);

    expect(() =>
      selfhost.buildInitEnvironment({
        flags: { domain: "a.example.com", lan: true },
        processEnv: {},
      }),
    ).toThrow(/cannot be used together/);
    expect(() => selfhost.buildInitEnvironment({ flags: { https: true }, processEnv: {} })).toThrow(
      /requires --domain/,
    );
    expect(() =>
      selfhost.buildInitEnvironment({ flags: { profile: ["unknown"] }, processEnv: {} }),
    ).toThrow(/Unknown profile/);
    expect(() =>
      selfhost.buildInitEnvironment({ flags: { release: "latest" }, processEnv: {} }),
    ).toThrow(/pinned/);

    const fromEnv = selfhost.buildInitEnvironment({
      flags: {},
      processEnv: { VIF_DOMAIN: "env.example.com", VIF_ACME_EMAIL: "ops@env.example.com" },
    });
    expect(fromEnv.env.VIF_ENV).toBe("production");
    expect(fromEnv.env.VIF_SITE_ADDRESS).toBe("env.example.com");
    expect(fromEnv.env.VIF_PUBLIC_WEB_URL).toBe("https://env.example.com");
    expect(fromEnv.env.VIF_ACME_EMAIL).toBe("ops@env.example.com");

    const lanFromEnv = selfhost.buildInitEnvironment({
      flags: {},
      processEnv: { VIF_LAN: "true", VIF_HOST: "10.1.2.3", VIF_WEB_PORT: "9090" },
    });
    expect(lanFromEnv.env.VIF_PUBLIC_WEB_URL).toBe("http://10.1.2.3:9090");
    expect(lanFromEnv.env.VIF_SITE_ADDRESS).toBe(":9090");
    expect(lanFromEnv.env.VIF_HTTP_PORT).toBe("9090");
  });

  it("bootstraps the first admin via the API container and prints credentials once", async () => {
    const dir = makeTempDir();
    const envFile = join(dir, ".env");
    const composeFile = join(dir, "compose.yml");
    writeFileSync(composeFile, "services: {}\n", "utf8");
    const calls: Array<{ args: string[]; options: RunnerOptions | undefined }> = [];
    const runner: DockerRunner = (args, options) => {
      calls.push({ args: [...args], options });
      if (args.includes("exec")) {
        return ok(
          [
            "[bootstrap] Vif first-run bootstrap complete",
            "[bootstrap] Venue: Main Venue (ven_bootstrapped_123)",
            "[bootstrap] One-time credentials (printed once; store them now):",
            "[bootstrap]   username: owner",
            "[bootstrap]   password: OneTimePass!12345",
          ].join("\n"),
        );
      }
      return ok();
    };
    const output = capture();
    const result = await selfhost.runInit({
      envFile,
      composeFile,
      processEnv: {},
      flags: { bootstrap: true, tenant: "Bistro Test", username: "proprio" },
      runner,
      stdout: output.io.out,
      stderr: output.io.err,
    });
    expect(result.started).toBe(true);
    expect(result.bootstrapped).toBe(true);
    expect(calls.length).toBe(2);
    expect(calls[0]?.args).toContain("up");
    expect(calls[1]?.args).toContain("exec");
    expect(calls[1]?.args).toContain("node_modules/@vif/db/dist/bootstrap-cli.js");
    expect(calls[1]?.args).toContain("Bistro Test");
    const combined = output.out.join("\n");
    expect(combined.split("OneTimePass!12345").length - 1).toBe(1);
    expect(combined).not.toContain("AUTH_JWT_SECRET");
    const env = selfhost.readEnvFile(envFile);
    expect(env.HUB_VENUE_ID).toBe("ven_bootstrapped_123");
    expect(env.VIF_BOOTSTRAP_USERNAME).toBe("proprio");
    expect(readFileSync(envFile, "utf8")).not.toContain("OneTimePass!12345");

    // Existing env file is kept when running bootstrap later (no secret rotation).
    const keptOutput = capture();
    const kept = await selfhost.runInit({
      envFile,
      composeFile,
      processEnv: {},
      flags: { bootstrap: true, noUp: true },
      runner: () => ({ status: 1, stdout: "", stderr: "Vif is already initialized." }),
      stdout: keptOutput.io.out,
      stderr: keptOutput.io.err,
    });
    expect(kept.keptExisting).toBe(true);
    expect(kept.wrote).toBe(false);
    expect(kept.bootstrapped).toBe(false);
    expect(selfhost.readEnvFile(envFile).AUTH_JWT_SECRET).toBe(env.AUTH_JWT_SECRET);
    expect(keptOutput.out.join("\n")).toContain("already initialized");

    await expect(
      selfhost.runInit({
        envFile: join(dir, "conflict.env"),
        composeFile,
        processEnv: {},
        flags: { bootstrap: true, noBootstrap: true },
        runner,
      }),
    ).rejects.toThrow(/cannot be used together/);
  });
});

describe("doctor", () => {
  const baseEnv = (): EnvRecord => ({
    ...selfhost.buildInitEnvironment({ processEnv: {} }).env,
  });

  it("catches missing config, weak secrets, and bad URLs without leaking values", () => {
    const base = baseEnv();
    expect(selfhost.validateEnvConfig(base).errors).toEqual([]);

    const missingDb = { ...base, DATABASE_URL: "", REDIS_URL: "" };
    const missingReport = selfhost.validateEnvConfig(missingDb);
    expect(missingReport.errors.some((entry) => entry.key === "DATABASE_URL")).toBe(true);
    expect(missingReport.errors.some((entry) => entry.key === "REDIS_URL")).toBe(true);

    const weakSecret = "vif-local-only-jwt-secret-change-me-before-production";
    const weakReport = selfhost.validateEnvConfig({
      ...base,
      AUTH_JWT_SECRET: weakSecret,
      POSTGRES_PASSWORD: "vif",
      INTEGRATION_ENCRYPTION_KEY: "short-key",
    });
    expect(weakReport.errors.some((entry) => entry.key === "AUTH_JWT_SECRET")).toBe(true);
    expect(weakReport.errors.some((entry) => entry.key === "POSTGRES_PASSWORD")).toBe(true);
    expect(weakReport.errors.some((entry) => entry.key === "INTEGRATION_ENCRYPTION_KEY")).toBe(
      true,
    );
    const reportText = weakReport.issues.map((entry) => entry.message).join("\n");
    expect(reportText).not.toContain(weakSecret);
    expect(reportText).not.toContain(base.POSTGRES_PASSWORD as string);

    const mismatch = selfhost.validateEnvConfig({
      ...base,
      POSTGRES_PASSWORD: selfhost.generatePassword(),
    });
    expect(mismatch.errors.some((entry) => entry.code === "database-password-mismatch")).toBe(true);

    const badUrl = selfhost.validateEnvConfig({
      ...base,
      VIF_PUBLIC_WEB_URL: "http://localhost:8080/path",
      VIF_PUBLIC_API_URL: "not a url",
      VIF_CORS_ORIGINS: "ftp://bad,https://ok.example.com/path",
    });
    expect(badUrl.errors.filter((entry) => entry.code === "invalid-public-url").length).toBe(2);
    expect(badUrl.errors.filter((entry) => entry.code === "invalid-cors-origin").length).toBe(2);

    const productionBase = selfhost.buildInitEnvironment({
      flags: { domain: "vif.example.com" },
      processEnv: {},
    }).env;
    const insecureProduction = selfhost.validateEnvConfig({
      ...productionBase,
      VIF_PUBLIC_WEB_URL: "http://vif.example.com",
      VIF_PUBLIC_API_URL: "http://vif.example.com",
      VIF_COOKIE_SECURE: "false",
    });
    expect(
      insecureProduction.errors.some(
        (entry) => entry.key === "VIF_PUBLIC_WEB_URL" && entry.message.includes("https://"),
      ),
    ).toBe(true);
    expect(insecureProduction.errors.some((entry) => entry.key === "VIF_COOKIE_SECURE")).toBe(true);

    const publicHttpLocal = selfhost.validateEnvConfig({
      ...base,
      VIF_PUBLIC_WEB_URL: "http://vif.example.com",
    });
    expect(publicHttpLocal.errors.some((entry) => entry.key === "VIF_PUBLIC_WEB_URL")).toBe(true);

    const missingSite = selfhost.validateEnvConfig({ ...base, VIF_SITE_ADDRESS: "" });
    expect(missingSite.errors.some((entry) => entry.key === "VIF_SITE_ADDRESS")).toBe(true);

    const badCookies = selfhost.validateEnvConfig({
      ...base,
      VIF_COOKIE_NAME: "bad name!",
      VIF_COOKIE_DOMAIN: "not a domain",
    });
    expect(badCookies.errors.some((entry) => entry.key === "VIF_COOKIE_NAME")).toBe(true);
    expect(badCookies.errors.some((entry) => entry.key === "VIF_COOKIE_DOMAIN")).toBe(true);
  });

  it("validates SMTP, S3, hub token, and required profiles", () => {
    const base = baseEnv();
    expect(selfhost.validateEnvConfig(base).targets.smtp).toBeUndefined();
    expect(selfhost.validateEnvConfig(base).targets.s3).toBeUndefined();

    const smtp = selfhost.validateEnvConfig({
      ...base,
      MAIL_DRIVER: "smtp",
      SMTP_HOST: "smtp.example.com",
      SMTP_PORT: "587",
      SMTP_FROM: "ops@example.com",
    });
    expect(smtp.errors).toEqual([]);
    expect(smtp.targets.smtp).toEqual({ host: "smtp.example.com", port: 587 });

    const smtpMissing = selfhost.validateEnvConfig({
      ...base,
      MAIL_DRIVER: "smtp",
      SMTP_HOST: "",
      SMTP_PORT: "not-a-port",
      SMTP_FROM: "",
      SMTP_FROM_EMAIL: "",
      SMTP_USER: "user",
    });
    expect(smtpMissing.errors.some((entry) => entry.key === "SMTP_HOST")).toBe(true);
    expect(smtpMissing.errors.some((entry) => entry.key === "SMTP_PORT")).toBe(true);
    expect(smtpMissing.errors.some((entry) => entry.key === "SMTP_FROM")).toBe(true);
    expect(smtpMissing.errors.some((entry) => entry.key === "SMTP_PASS")).toBe(true);

    const s3 = selfhost.validateEnvConfig({
      ...base,
      STORAGE_DRIVER: "s3",
      S3_ENDPOINT: "http://minio:9000",
      S3_BUCKET: "vif",
      S3_ACCESS_KEY: "vifminio",
      S3_SECRET_KEY: selfhost.generateSecret(),
    });
    expect(s3.errors).toEqual([]);
    expect(s3.targets.s3).toEqual({ url: "http://minio:9000" });

    const s3Missing = selfhost.validateEnvConfig({
      ...base,
      STORAGE_DRIVER: "s3",
      S3_ENDPOINT: "not-a-url",
      S3_BUCKET: "Bad Bucket",
      S3_ACCESS_KEY: "",
      S3_SECRET_KEY: "short",
    });
    for (const key of ["S3_ENDPOINT", "S3_BUCKET", "S3_ACCESS_KEY", "S3_SECRET_KEY"]) {
      expect(s3Missing.errors.some((entry) => entry.key === key)).toBe(true);
    }

    const profileErrors = selfhost.validateEnvConfig({
      ...base,
      COMPOSE_PROFILES: "s3,mail",
      STORAGE_DRIVER: "local",
      MAIL_DRIVER: "log",
    });
    expect(profileErrors.errors.some((entry) => entry.code === "s3-profile-driver")).toBe(true);
    expect(profileErrors.errors.some((entry) => entry.code === "mail-profile-driver")).toBe(true);

    const hubProfile = selfhost.validateEnvConfig(
      { ...base, HUB_SYNC_TOKEN: "" },
      { extraProfiles: ["hub"] },
    );
    expect(hubProfile.errors).toEqual([]);
    expect(hubProfile.infos.some((entry) => entry.code === "hub-lan-only")).toBe(true);

    const weakHub = selfhost.validateEnvConfig({
      ...base,
      HUB_SYNC_TOKEN: "short-token",
      HUB_CLOUD_API_URL: "http://api:3001",
    });
    expect(weakHub.errors.some((entry) => entry.key === "HUB_SYNC_TOKEN")).toBe(true);
    expect(weakHub.issues.map((entry) => entry.message).join("\n")).not.toContain("short-token");

    const hubMissing = selfhost.validateEnvConfig(
      { ...base, HUB_VENUE_ID: "" },
      { extraProfiles: ["hub"] },
    );
    expect(hubMissing.errors.some((entry) => entry.key === "HUB_VENUE_ID")).toBe(true);
  });

  it("runs offline checks, SMTP/HTTP reachability probes, and live checks", async () => {
    const fixture = makeEnvFixture();
    const offline = await selfhost.runDoctor({
      envFile: fixture.envFile,
      composeFile: fixture.composeFile,
      offline: true,
    });
    expect(offline.ok).toBe(true);

    const missingFiles = await selfhost.runDoctor({
      envFile: join(fixture.dir, "missing.env"),
      composeFile: join(fixture.dir, "missing-compose.yml"),
      offline: true,
    });
    expect(missingFiles.ok).toBe(false);
    expect(missingFiles.errors.some((entry) => entry.code === "missing-env-file")).toBe(true);
    expect(missingFiles.errors.some((entry) => entry.code === "missing-compose-file")).toBe(true);

    // Fake SMTP server
    const smtpServer = net.createServer((socket) => socket.end());
    await new Promise<void>((resolveReady) => smtpServer.listen(0, "127.0.0.1", resolveReady));
    const smtpAddress = smtpServer.address();
    const smtpPort = typeof smtpAddress === "object" && smtpAddress ? smtpAddress.port : 0;
    try {
      const smtpEnv = {
        ...fixture.env,
        MAIL_DRIVER: "smtp",
        SMTP_HOST: "127.0.0.1",
        SMTP_PORT: String(smtpPort),
        SMTP_FROM: "ops@example.com",
      };
      const reachable = await selfhost.runDoctor({
        env: smtpEnv,
        offline: false,
        timeoutMs: 1000,
      });
      expect(reachable.ok).toBe(true);
      expect(reachable.infos.some((entry) => entry.code === "smtp-reachable")).toBe(true);
    } finally {
      await new Promise<void>((resolveClosed) => smtpServer.close(() => resolveClosed()));
    }
    const unreachableSmtp = await selfhost.runDoctor({
      env: {
        ...fixture.env,
        MAIL_DRIVER: "smtp",
        SMTP_HOST: "127.0.0.1",
        SMTP_PORT: String(smtpPort || 1),
        SMTP_FROM: "ops@example.com",
      },
      offline: false,
      timeoutMs: 500,
    });
    expect(unreachableSmtp.ok).toBe(false);
    expect(unreachableSmtp.errors.some((entry) => entry.code === "smtp-unreachable")).toBe(true);

    // Fake S3 endpoint HTTP server
    const s3Server = createHttpServer((_request, response) => {
      response.statusCode = 200;
      response.end("ok");
    });
    await new Promise<void>((resolveReady) => s3Server.listen(0, "127.0.0.1", resolveReady));
    const s3Address = s3Server.address();
    const s3Port = typeof s3Address === "object" && s3Address ? s3Address.port : 0;
    const s3Env = {
      ...fixture.env,
      STORAGE_DRIVER: "s3",
      S3_ENDPOINT: `http://127.0.0.1:${s3Port}`,
      S3_BUCKET: "vif",
      S3_ACCESS_KEY: "vifminio",
      S3_SECRET_KEY: selfhost.generateSecret(),
    };
    try {
      const reachable = await selfhost.runDoctor({ env: s3Env, offline: false, timeoutMs: 1000 });
      expect(reachable.ok).toBe(true);
      expect(reachable.infos.some((entry) => entry.code === "s3-reachable")).toBe(true);
    } finally {
      await new Promise<void>((resolveClosed) => s3Server.close(() => resolveClosed()));
    }
    const unreachableS3 = await selfhost.runDoctor({
      env: s3Env,
      offline: false,
      timeoutMs: 500,
    });
    expect(unreachableS3.ok).toBe(false);
    expect(unreachableS3.errors.some((entry) => entry.code === "s3-unreachable")).toBe(true);

    // Live compose + health checks with injected runner/fetch
    const runningRunner: DockerRunner = () => ok("abc123\n");
    const healthyFetch = (async () =>
      new Response(JSON.stringify({ status: "ok", service: "vif-api" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })) as unknown as typeof fetch;
    const liveOk = await selfhost.runDoctor({
      env: fixture.env,
      envFile: fixture.envFile,
      composeFile: fixture.composeFile,
      offline: true,
      live: true,
      runner: runningRunner,
      fetchImpl: healthyFetch,
      healthUrl: "http://localhost:8080/readyz",
    });
    expect(liveOk.ok).toBe(true);
    expect(liveOk.infos.some((entry) => entry.code === "compose-running")).toBe(true);
    expect(liveOk.infos.some((entry) => entry.code === "health-ok")).toBe(true);

    const failingRunner: DockerRunner = () => ok("");
    const unhealthyFetch = (async () =>
      new Response(JSON.stringify({ status: "degraded" }), {
        status: 503,
        headers: { "content-type": "application/json" },
      })) as unknown as typeof fetch;
    const liveFail = await selfhost.runDoctor({
      env: fixture.env,
      envFile: fixture.envFile,
      composeFile: fixture.composeFile,
      offline: true,
      live: true,
      runner: failingRunner,
      fetchImpl: unhealthyFetch,
      healthUrl: "http://localhost:8080/readyz",
    });
    expect(liveFail.ok).toBe(false);
    expect(liveFail.errors.some((entry) => entry.code === "compose-not-running")).toBe(true);
    expect(liveFail.errors.some((entry) => entry.code === "health-failed")).toBe(true);
  });
});

describe("backup and restore", () => {
  it("builds safe Docker/Compose commands and validates manifests", () => {
    const composeFile = "/repo/deploy/selfhost/compose.yml";
    const envFile = "/repo/deploy/selfhost/.env";
    const dump = selfhost.buildPgDumpArgs({
      composeFile,
      envFile,
      env: { POSTGRES_USER: "vif", POSTGRES_DB: "vif" },
    });
    expect(dump.slice(0, 8)).toEqual([
      "compose",
      "-p",
      "vif-selfhost",
      "-f",
      composeFile,
      "--env-file",
      envFile,
      "exec",
    ]);
    expect(dump).toContain("pg_dump");
    expect(dump).toContain("--format=plain");
    const query = selfhost.buildPsqlQueryArgs({
      composeFile,
      envFile,
      env: { POSTGRES_USER: "vif", POSTGRES_DB: "vif" },
      sql: "select 1",
    });
    expect(query).toContain("-c");
    expect(query[query.length - 1]).toBe("select 1");
    const restoreArgs = selfhost.buildPsqlRestoreArgs({
      composeFile,
      envFile,
      env: { POSTGRES_USER: "vif", POSTGRES_DB: "vif" },
      database: "vif",
    });
    expect(restoreArgs).toContain("--single-transaction");
    expect(restoreArgs).not.toContain("-c");
    const volumeBackup = selfhost.buildVolumeBackupArgs("vif-selfhost_storage_data");
    expect(volumeBackup).toContain("vif-selfhost_storage_data:/source:ro");
    expect(volumeBackup.at(-1)).toBe(".");
    const volumeRestore = selfhost.buildVolumeRestoreArgs("vif-selfhost_storage_data");
    expect(volumeRestore).toContain("-i");
    expect(volumeRestore).toContain("vif-selfhost_storage_data:/target");
    expect(volumeRestore).toContain("-xzf");

    expect(selfhost.computeSha256("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
    expect(selfhost.safeResolveRelative("/tmp/backup", "volumes/a.tar.gz")).toBe(
      resolve("/tmp/backup", "volumes/a.tar.gz"),
    );
    for (const bad of [
      "../secret",
      "/etc/passwd",
      "C:\\secret",
      "a/../../b",
      "",
      "a//b",
      "a/./b",
    ]) {
      expect(() => selfhost.safeResolveRelative("/tmp/backup", bad)).toThrow();
    }

    const dir = makeTempDir();
    const file = join(dir, "postgres.sql");
    writeFileSync(file, "SELECT 1;\n", "utf8");
    const sha = selfhost.computeSha256("SELECT 1;\n");
    const manifest: BackupManifest = {
      formatVersion: 1,
      tool: "vif-selfhost-cli",
      version: "0.1.0",
      cliVersion: "0.1.0",
      createdAt: "2027-01-01T00:00:00.000Z",
      composeProject: "vif-selfhost",
      checksumAlgorithm: "sha256",
      files: { "postgres.sql": { sha256: sha, bytes: 10 } },
      database: {
        engine: "postgresql",
        file: "postgres.sql",
        bytes: 10,
        sha256: sha,
        user: "vif",
        database: "vif",
        tables: [{ name: "tenant", rowCount: 1, hash: "abc" }],
        totalRows: 1,
        migrations: { count: 2, lastCreatedAt: "123", lastHash: "hash2" },
      },
      volumes: [],
      volumesSkipped: [],
    };
    expect(selfhost.validateManifest(manifest)).toEqual([]);
    writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest), "utf8");
    expect(selfhost.verifyBackup(dir).files).toHaveLength(1);
    writeFileSync(file, "SELECT 2;\n", "utf8");
    expect(() => selfhost.verifyBackup(dir)).toThrow(/checksum|size/);
    writeFileSync(file, "SELECT 1;\n", "utf8");
    expect(() => selfhost.validateManifest({ ...manifest, files: {} })).not.toThrow();
    expect(selfhost.validateManifest({ ...manifest, formatVersion: 99 }).length).toBeGreaterThan(0);
    expect(
      selfhost
        .validateManifest({
          ...manifest,
          files: { "../escape": { sha256: sha, bytes: 1 } },
        })
        .some((problem) => problem.includes("unsafe")),
    ).toBe(true);

    const comparison = selfhost.compareDatabaseMetadata(manifest.database, {
      tables: [{ name: "tenant", rowCount: 2, hash: "def" }],
      totalRows: 2,
      migrations: { count: 1, lastHash: "old" },
    });
    expect(comparison.ok).toBe(false);
    expect(comparison.mismatches).toContain("rows:tenant:2!==1");
    expect(comparison.mismatches).toContain("hash:tenant");
    expect(comparison.mismatches).toContain("migrations:1<2");
  });

  function createFakeStack(initial: {
    tables: Record<string, Array<Record<string, unknown>>>;
    migrations: { count: number; lastCreatedAt: string; lastHash: string };
    volumes: Record<string, string>;
  }) {
    const state = {
      tables: structuredClone(initial.tables),
      migrations: { ...initial.migrations },
      volumes: new Map<string, string>(Object.entries(initial.volumes)),
      running: false,
      calls: [] as Array<{ args: string[]; options?: RunnerOptions }>,
    };
    const composeSubcommand = (args: string[]) => {
      let index = 1;
      while (index < args.length) {
        const token = args[index];
        if (token === "-p" || token === "-f" || token === "--env-file" || token === "--profile") {
          index += 2;
          continue;
        }
        return args.slice(index);
      }
      return [];
    };
    const tableHash = (rows: Array<Record<string, unknown>>) =>
      createHash("md5")
        .update(
          rows
            .map((row) => JSON.stringify(row))
            .sort()
            .join("\n"),
        )
        .digest("hex");
    const runner: DockerRunner = (args, options) => {
      state.calls.push({ args: [...args], ...(options ? { options } : {}) });
      if (args[0] !== "compose") {
        if (args[0] === "volume" && args[1] === "inspect") {
          const name = args[2] ?? "";
          return { status: state.volumes.has(name) ? 0 : 1, stdout: "", stderr: "" };
        }
        if (args[0] === "volume" && args[1] === "rm") {
          state.volumes.delete(args[2] ?? "");
          return ok();
        }
        if (args[0] === "volume" && args[1] === "create") {
          const name = args[2] ?? "";
          if (!state.volumes.has(name)) {
            state.volumes.set(name, "");
          }
          return ok();
        }
        if (args[0] === "run") {
          const mountIndex = args.indexOf("-v");
          const mount = mountIndex >= 0 ? (args[mountIndex + 1] ?? "") : "";
          const volumeName = mount.split(":")[0] ?? "";
          if (args.includes("-i")) {
            if (!state.volumes.has(volumeName)) {
              return { status: 1, stdout: "", stderr: "volume missing" };
            }
            const input = Buffer.isBuffer(options?.input)
              ? options?.input.toString("utf8")
              : String(options?.input ?? "");
            const prefix = `TAR:${volumeName}:`;
            if (!input.startsWith(prefix)) {
              return { status: 1, stdout: "", stderr: "bad archive" };
            }
            state.volumes.set(volumeName, input.slice(prefix.length));
            return ok();
          }
          if (!state.volumes.has(volumeName)) {
            return { status: 1, stdout: "", stderr: "volume missing" };
          }
          const payload = Buffer.from(
            `TAR:${volumeName}:${state.volumes.get(volumeName) ?? ""}`,
            "utf8",
          );
          return options?.encoding === "buffer"
            ? { status: 0, stdout: payload, stderr: "" }
            : { status: 0, stdout: payload.toString("utf8"), stderr: "" };
        }
        return { status: 1, stdout: "", stderr: `unexpected docker command ${args.join(" ")}` };
      }
      const sub = composeSubcommand(args);
      if (sub[0] === "config" && sub[1] === "--volumes") {
        return ok(
          [
            "postgres_data",
            "redis_data",
            "caddy_data",
            "caddy_config",
            "mailpit_data",
            "storage_data",
            "hub_data",
            "minio_data",
          ].join("\n"),
        );
      }
      if (sub[0] === "exec" && sub[1] === "-T" && sub[2] === "postgres") {
        const tool = sub[3];
        if (tool === "pg_dump") {
          const payload = Buffer.from(
            JSON.stringify({ tables: state.tables, migrations: state.migrations }),
            "utf8",
          ).toString("base64");
          return ok(`-- fake pg_dump\n-- VIFSTATE:${payload}\n`);
        }
        if (tool === "psql") {
          const cIndex = sub.indexOf("-c");
          if (cIndex >= 0) {
            const sql = sub[cIndex + 1] ?? "";
            if (sql.includes("information_schema.tables")) {
              return ok(`${Object.keys(state.tables).sort().join("\n")}\n`);
            }
            if (sql.includes("drizzle.__drizzle_migrations")) {
              return ok(
                `${state.migrations.count}|${state.migrations.lastCreatedAt}|${state.migrations.lastHash}\n`,
              );
            }
            const tableMatch = /FROM public\."((?:[^"]|"")+)"/.exec(sql);
            if (tableMatch?.[1]) {
              const tableName = tableMatch[1].replaceAll('""', '"');
              const rows = state.tables[tableName] ?? [];
              return ok(`${rows.length}|${tableHash(rows)}\n`);
            }
            if (/^DROP DATABASE/i.test(sql)) {
              return ok();
            }
            if (/^CREATE DATABASE/i.test(sql)) {
              state.tables = {};
              state.migrations = { count: 0, lastCreatedAt: "", lastHash: "" };
              return ok();
            }
            if (sql.includes("pg_roles") && sql.includes("vif_app")) {
              return ok();
            }
            return { status: 1, stdout: "", stderr: `unexpected sql: ${sql.slice(0, 40)}` };
          }
          const input = Buffer.isBuffer(options?.input)
            ? options.input.toString("utf8")
            : String(options?.input ?? "");
          const marker = "-- VIFSTATE:";
          const line = input.split(/\r?\n/).find((candidate) => candidate.startsWith(marker));
          if (!line) {
            return { status: 1, stdout: "", stderr: "bad dump" };
          }
          const parsed = JSON.parse(
            Buffer.from(line.slice(marker.length), "base64").toString("utf8"),
          ) as {
            tables: Record<string, Array<Record<string, unknown>>>;
            migrations: { count: number; lastCreatedAt: string; lastHash: string };
          };
          state.tables = parsed.tables;
          state.migrations = parsed.migrations;
          return ok();
        }
      }
      if (sub[0] === "run" && sub.includes("migrate")) {
        return ok();
      }
      if (sub[0] === "down") {
        state.running = false;
        return ok();
      }
      if (sub[0] === "up") {
        state.running = true;
        return ok();
      }
      if (sub[0] === "ps") {
        return ok(state.running ? "container1\n" : "");
      }
      if (sub[0] === "pull") {
        return ok();
      }
      return { status: 1, stdout: "", stderr: `unexpected compose command ${sub.join(" ")}` };
    };
    return { state, runner, tableHash };
  }

  it("backs up Postgres + volumes and restores into a fresh database/volume with verification", async () => {
    const fixture = makeEnvFixture();
    const backupRoot = join(fixture.dir, "backups");
    const originalTables = {
      tenant: [
        { id: "ten_1", name: "Vif" },
        { id: "ten_2", name: "Deux" },
      ],
      app_user: [{ id: "usr_1", username: "owner" }],
    };
    const originalMigrations = { count: 3, lastCreatedAt: "1700000000000", lastHash: "hash3" };
    const fake = createFakeStack({
      tables: originalTables,
      migrations: originalMigrations,
      volumes: {
        "vif-selfhost_storage_data": "storage-v1",
        "vif-selfhost_hub_data": "hub-v1",
        "vif-selfhost_postgres_data": "ignored",
      },
    });

    const backup = await selfhost.runBackup({
      env: fixture.env,
      envFile: fixture.envFile,
      composeFile: fixture.composeFile,
      runner: fake.runner,
      backupRoot,
      now: new Date("2027-01-01T12:00:00.000Z"),
    });
    expect(backup.backupDir).toBe(join(backupRoot, "20270101T120000Z"));
    const manifest = backup.manifest;
    expect(manifest.formatVersion).toBe(1);
    expect(manifest.version).toBe("0.1.0");
    expect(manifest.createdAt).toBe("2027-01-01T12:00:00.000Z");
    expect(manifest.database.totalRows).toBe(3);
    expect(manifest.database.tables.map((table) => table.name)).toEqual(["app_user", "tenant"]);
    expect(manifest.database.migrations).toEqual(originalMigrations);
    expect(manifest.volumes.map((volume) => volume.name)).toEqual([
      "vif-selfhost_storage_data",
      "vif-selfhost_hub_data",
    ]);
    expect(manifest.volumesSkipped).toContain("minio_data");
    expect(existsSync(join(backup.backupDir, "postgres.sql"))).toBe(true);
    expect(existsSync(join(backup.backupDir, "volumes"))).toBe(true);
    const manifestText = readFileSync(backup.manifestPath, "utf8");
    expect(manifestText).not.toContain(fixture.env.POSTGRES_PASSWORD as string);
    expect(manifestText).not.toContain(fixture.env.AUTH_JWT_SECRET as string);
    expect(() => selfhost.verifyBackup(backup.backupDir)).not.toThrow();

    // Simulate post-backup drift, then restore into the fresh database/volumes.
    fake.state.tables.tenant?.push({ id: "ten_3", name: "Extra" });
    fake.state.tables.app_user = [];
    fake.state.volumes.set("vif-selfhost_storage_data", "corrupted");
    fake.state.volumes.delete("vif-selfhost_hub_data");
    const callsBeforeRestore = fake.state.calls.length;
    await expect(
      selfhost.runRestore({
        env: fixture.env,
        envFile: fixture.envFile,
        composeFile: fixture.composeFile,
        runner: fake.runner,
        backupDir: backup.backupDir,
      }),
    ).rejects.toThrow(/confirmation/);
    expect(fake.state.calls.length).toBe(callsBeforeRestore);

    const dryRun = await selfhost.runRestore({
      env: fixture.env,
      envFile: fixture.envFile,
      composeFile: fixture.composeFile,
      runner: fake.runner,
      backupDir: backup.backupDir,
      dryRun: true,
    });
    expect(dryRun.verified).toBe(true);
    expect(fake.state.calls.length).toBe(callsBeforeRestore);

    const restored = await selfhost.runRestore({
      env: fixture.env,
      envFile: fixture.envFile,
      composeFile: fixture.composeFile,
      runner: fake.runner,
      backupDir: backup.backupDir,
      yes: true,
    });
    expect(restored.verified).toBe(true);
    expect(restored.tablesChecked).toBe(2);
    expect(restored.totalRows).toBe(3);
    expect(restored.volumesRestored).toBe(2);
    expect(fake.state.tables).toEqual(originalTables);
    expect(fake.state.migrations).toEqual(originalMigrations);
    expect(fake.state.volumes.get("vif-selfhost_storage_data")).toBe("storage-v1");
    expect(fake.state.volumes.get("vif-selfhost_hub_data")).toBe("hub-v1");
    expect(fake.state.running).toBe(true);
    const restoreCalls = fake.state.calls.slice(callsBeforeRestore);
    expect(restoreCalls.some((call) => call.args.includes("down"))).toBe(true);
    expect(restoreCalls.some((call) => call.args.includes("migrate"))).toBe(true);
    const restoreCommands = restoreCalls.map((call) => call.args.join(" "));
    expect(restoreCommands.some((command) => command.includes("CREATE DATABASE"))).toBe(true);
    expect(restoreCommands.some((command) => command.includes("DROP DATABASE IF EXISTS"))).toBe(
      true,
    );

    // Tampered backups fail checksum verification before any destructive call.
    writeFileSync(join(backup.backupDir, "postgres.sql"), "-- tampered\n", "utf8");
    const callsBeforeTamper = fake.state.calls.length;
    await expect(
      selfhost.runRestore({
        env: fixture.env,
        envFile: fixture.envFile,
        composeFile: fixture.composeFile,
        runner: fake.runner,
        backupDir: backup.backupDir,
        yes: true,
      }),
    ).rejects.toThrow(/checksum|size/);
    expect(fake.state.calls.length).toBe(callsBeforeTamper);
  });
});

describe("upgrade", () => {
  it("pulls pinned images, migrates before API, polls readiness, and reports rollback", async () => {
    const fixture = makeEnvFixture();
    const calls: Array<{ args: string[]; options?: RunnerOptions }> = [];
    const runner: DockerRunner = (args, options) => {
      calls.push({ args: [...args], ...(options ? { options } : {}) });
      return ok("");
    };
    let clock = 0;
    let fetchCount = 0;
    const fetchedUrls: string[] = [];
    const fetchImpl = (async (url: string) => {
      fetchedUrls.push(url);
      fetchCount += 1;
      if (fetchCount === 1) {
        return new Response(JSON.stringify({ status: "degraded" }), {
          status: 503,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ status: "ok" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }) as unknown as typeof fetch;
    const output = capture();
    const result = await selfhost.runUpgrade({
      env: fixture.env,
      envFile: fixture.envFile,
      composeFile: fixture.composeFile,
      runner,
      to: "0.2.0",
      healthUrl: "http://localhost:8080/readyz",
      timeoutMs: 1000,
      pollIntervalMs: 100,
      fetchImpl,
      sleep: async (ms) => {
        clock += ms;
      },
      now: () => clock,
      log: output.io.out,
    });
    expect(result.fromVersion).toBe("0.1.0");
    expect(result.toVersion).toBe("0.2.0");
    expect(result.health?.healthy).toBe(true);
    expect(result.health?.attempts).toBe(2);
    const subcommands = calls.map((call) => {
      const args = call.args;
      for (let index = 0; index < args.length; index += 1) {
        if (args[index] === "pull" || args[index] === "run" || args[index] === "up") {
          return args[index];
        }
      }
      return "unknown";
    });
    expect(subcommands).toEqual(["pull", "run", "up"]);
    for (const call of calls) {
      expect(call.options?.env?.VIF_VERSION).toBe("0.2.0");
    }
    expect(calls[0]?.args).toContain("pull");
    expect(calls[1]?.args.slice(-2)).toEqual(["--rm", "migrate"]);
    expect(calls[2]?.args).toContain("--wait");
    expect(fetchedUrls).toEqual(["http://localhost:8080/readyz", "http://localhost:8080/readyz"]);
    const updated = selfhost.readEnvFile(fixture.envFile);
    expect(updated.VIF_VERSION).toBe("0.2.0");
    expect(updated.VIF_RELEASE).toBe("0.2.0");
    const rollback = result.rollbackInstructions;
    expect(rollback).toContain("0.2.0 -> 0.1.0");
    expect(rollback).toContain("VIF_VERSION=0.1.0");
    expect(rollback).toContain("pnpm selfhost:upgrade --to 0.1.0");
    expect(rollback).toContain("pnpm selfhost:restore --from");
    expect(rollback).toContain("--yes");
    expect(output.out.join("\n")).toContain("Rollback 0.2.0 -> 0.1.0");
  });

  it("supports dry-run, keeps the env file intact on failure, and validates tags", async () => {
    const fixture = makeEnvFixture();
    const original = readFileSync(fixture.envFile, "utf8");
    let runnerCalls = 0;
    const countingRunner: DockerRunner = () => {
      runnerCalls += 1;
      return ok();
    };
    const dry = await selfhost.runUpgrade({
      env: fixture.env,
      envFile: fixture.envFile,
      composeFile: fixture.composeFile,
      runner: countingRunner,
      to: "0.2.0",
      dryRun: true,
    });
    expect(dry.dryRun).toBe(true);
    expect(runnerCalls).toBe(0);
    expect(readFileSync(fixture.envFile, "utf8")).toBe(original);
    const drySteps = dry.steps as Array<{ id: string; command: string[] }>;
    expect(drySteps.map((step) => step.id)).toEqual(["pull", "migrate", "up"]);
    expect(drySteps[0]?.command).toContain("compose");
    expect(drySteps[0]?.command).toContain("pull");
    expect(dry.rollbackInstructions).toContain("VIF_VERSION=0.1.0");

    const failingRunner: DockerRunner = (args) => {
      if (args.includes("pull")) {
        return { status: 1, stdout: "", stderr: "image pull failed" };
      }
      return ok();
    };
    await expect(
      selfhost.runUpgrade({
        env: fixture.env,
        envFile: fixture.envFile,
        composeFile: fixture.composeFile,
        runner: failingRunner,
        to: "0.2.0",
        timeoutMs: 100,
        fetchImpl: (async () => new Response("{}", { status: 200 })) as unknown as typeof fetch,
      }),
    ).rejects.toThrow(/rollback|Rollback/);
    expect(readFileSync(fixture.envFile, "utf8")).toBe(original);

    let healthClock = 0;
    let fetchCalls = 0;
    await expect(
      selfhost.runUpgrade({
        env: fixture.env,
        envFile: fixture.envFile,
        composeFile: fixture.composeFile,
        runner: () => ok(),
        to: "0.2.0",
        timeoutMs: 300,
        pollIntervalMs: 100,
        fetchImpl: (async () => {
          fetchCalls += 1;
          return new Response(JSON.stringify({ status: "degraded" }), {
            status: 503,
            headers: { "content-type": "application/json" },
          });
        }) as unknown as typeof fetch,
        sleep: async (ms) => {
          healthClock += ms;
        },
        now: () => healthClock,
      }),
    ).rejects.toThrow(/health check failed/i);
    expect(fetchCalls).toBeGreaterThanOrEqual(1);
    expect(readFileSync(fixture.envFile, "utf8")).toBe(original);

    expect(selfhost.validateImageTag("0.2.0")).toBe("0.2.0");
    expect(() => selfhost.validateImageTag("latest")).toThrow(/pinned/);
    expect(() => selfhost.validateImageTag("bad tag;rm")).toThrow(/pinned/);

    const rollback = selfhost.formatRollbackInstructions({
      fromVersion: "0.1.0",
      toVersion: "0.2.0",
      envFile: "deploy/selfhost/.env",
      composeFile: "deploy/selfhost/compose.yml",
    });
    expect(rollback).toContain("Rollback 0.2.0 -> 0.1.0");
    expect(rollback).toContain("pnpm selfhost:restore --from <backup-dir> --yes");
    expect(rollback).toContain("VIF_VERSION=0.1.0");
  });
});

describe("hub-token and version", () => {
  it("issues and rotates hub tokens, printing them only once", async () => {
    const fixture = makeEnvFixture();
    const first = capture();
    const issued = await selfhost.runHubToken({
      envFile: fixture.envFile,
      stdout: first.io.out,
    });
    expect(issued.rotated).toBe(false);
    expect(issued.token.length).toBeGreaterThanOrEqual(32);
    expect(selfhost.validateHubToken(issued.token)).toBeNull();
    expect(selfhost.readEnvFile(fixture.envFile).HUB_SYNC_TOKEN).toBe(issued.token);
    expect(first.out.join("\n").split(issued.token).length - 1).toBe(1);
    expect(first.out.join("\n")).not.toContain(fixture.env.AUTH_JWT_SECRET as string);
    expect(first.out.join("\n")).not.toContain(fixture.env.POSTGRES_PASSWORD as string);

    const second = capture();
    await expect(
      selfhost.runHubToken({
        envFile: fixture.envFile,
        stdout: second.io.out,
      }),
    ).rejects.toThrow(/already set/);
    expect(second.out.join("\n")).not.toContain(issued.token);
    expect(selfhost.readEnvFile(fixture.envFile).HUB_SYNC_TOKEN).toBe(issued.token);

    const rotatedOutput = capture();
    const rotated = await selfhost.runHubToken({
      envFile: fixture.envFile,
      rotate: true,
      stdout: rotatedOutput.io.out,
    });
    expect(rotated.rotated).toBe(true);
    expect(rotated.token).not.toBe(issued.token);
    expect(rotatedOutput.out.join("\n")).toContain(rotated.token);
    expect(rotatedOutput.out.join("\n")).not.toContain(issued.token);
    expect(selfhost.readEnvFile(fixture.envFile).HUB_SYNC_TOKEN).toBe(rotated.token);
  });

  it("prints version compatibility info and CLI help without side effects", async () => {
    const info = selfhost.getVersionInfo();
    expect(info.cliVersion).toBe("0.1.0");
    expect(info.compatibleRelease).toBe("0.1.0");
    expect(info.composeProject).toBe("vif-selfhost");
    expect(info.composeFile).toBe("deploy/selfhost/compose.yml");
    expect(info.envFile).toBe("deploy/selfhost/.env");
    expect(info.imageTagTemplate).toBe(["$", "{VIF_VERSION:-0.1.0}"].join(""));
    expect(info.images).toEqual({
      api: "ghcr.io/duckiec/vif-api",
      web: "ghcr.io/duckiec/vif-web",
      kds: "ghcr.io/duckiec/vif-kds",
      hub: "ghcr.io/duckiec/vif-hub",
    });
    expect(selfhost.formatVersion()).toContain("API contract: v1");
    const output = capture();
    const exitCode = await selfhost.runCli(["version"], { io: output.io });
    expect(exitCode).toBe(0);
    expect(output.out.join("\n")).toContain("Vif self-host CLI 0.1.0");
    const helpOutput = capture();
    const helpCode = await selfhost.runCli(["--help"], { io: helpOutput.io });
    expect(helpCode).toBe(0);
    expect(helpOutput.out.join("\n")).toContain("selfhost:doctor");
  });

  it("runs setup, doctor, hub-token, and usage errors through runCli", async () => {
    const dir = makeTempDir();
    const envFile = join(dir, ".env");
    const composeFile = join(dir, "compose.yml");
    writeFileSync(composeFile, "services: {}\n", "utf8");
    const setupOutput = capture();
    const setupCode = await selfhost.runCli(
      ["setup", "--env-file", envFile, "--compose-file", composeFile, "--no-bootstrap"],
      { io: setupOutput.io, processEnv: {} },
    );
    expect(setupCode).toBe(0);
    expect(setupOutput.out.join("\n")).toContain("Wrote");
    const env = selfhost.readEnvFile(envFile);
    expect(setupOutput.out.join("\n")).not.toContain(env.AUTH_JWT_SECRET as string);

    const doctorOutput = capture();
    const doctorCode = await selfhost.runCli(
      ["doctor", "--env-file", envFile, "--compose-file", composeFile, "--offline"],
      { io: doctorOutput.io, processEnv: {} },
    );
    expect(doctorCode).toBe(0);
    expect(doctorOutput.out.join("\n")).toContain("PASS");

    const jsonOutput = capture();
    const jsonCode = await selfhost.runCli(
      ["doctor", "--env-file", envFile, "--compose-file", composeFile, "--offline", "--json"],
      { io: jsonOutput.io, processEnv: {} },
    );
    expect(jsonCode).toBe(0);
    const report = JSON.parse(jsonOutput.out.join("\n")) as { ok: boolean };
    expect(report.ok).toBe(true);

    const tokenOutput = capture();
    const tokenCode = await selfhost.runCli(["hub-token", "--env-file", envFile], {
      io: tokenOutput.io,
    });
    expect(tokenCode).toBe(0);
    expect(tokenOutput.out.filter((line) => line.startsWith("vif_hub_"))).toHaveLength(1);

    const badOutput = capture();
    const badCode = await selfhost.runCli(["doctor", "--bogus"], { io: badOutput.io });
    expect(badCode).toBe(2);
    expect(badOutput.err.join("\n")).toContain("Unknown option");

    const missingRestore = capture();
    const missingRestoreCode = await selfhost.runCli(
      ["restore", "--env-file", envFile, "--compose-file", composeFile],
      { io: missingRestore.io, backupRoot: join(dir, "empty-backups") },
    );
    expect(missingRestoreCode).toBe(2);
    expect(missingRestore.err.join("\n")).toContain("No backup directory");
  });

  it("wraps compose up/down/ps with the frozen project and env file", async () => {
    const fixture = makeEnvFixture();
    const calls: Array<{ args: string[]; options?: RunnerOptions }> = [];
    const runner: DockerRunner = (args, options) => {
      calls.push({ args: [...args], ...(options ? { options } : {}) });
      return ok("container-list\n");
    };
    const upOutput = capture();
    const upCode = await selfhost.runCli(
      ["up", "--env-file", fixture.envFile, "--compose-file", fixture.composeFile],
      {
        io: upOutput.io,
        runner,
      },
    );
    expect(upCode).toBe(0);
    expect(calls[0]?.args).toContain("compose");
    expect(calls[0]?.args).toContain("vif-selfhost");
    expect(calls[0]?.args).toContain(fixture.envFile);
    expect(calls[0]?.args).toContain("up");
    expect(calls[0]?.args).toContain("--wait");
    const downCode = await selfhost.runCli(
      ["down", "--env-file", fixture.envFile, "--compose-file", fixture.composeFile],
      {
        io: capture().io,
        runner,
      },
    );
    expect(downCode).toBe(0);
    expect(calls[1]?.args).toContain("down");
    expect(calls[1]?.args).toContain("--remove-orphans");
    const psOutput = capture();
    const psCode = await selfhost.runCli(
      ["ps", "--env-file", fixture.envFile, "--compose-file", fixture.composeFile],
      {
        io: psOutput.io,
        runner,
      },
    );
    expect(psCode).toBe(0);
    expect(psOutput.out.join("\n")).toContain("container-list");
  });
});
