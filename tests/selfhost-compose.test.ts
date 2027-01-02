// biome-ignore-all lint/suspicious/noTemplateCurlyInString: compose interpolation strings are asserted verbatim
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";

const root = fileURLToPath(new URL("..", import.meta.url));

function read(relativePath: string): string {
  return readFileSync(join(root, relativePath), "utf8");
}

interface ComposeBuild {
  context?: string;
  dockerfile?: string;
  args?: Record<string, string>;
}

interface ComposePortLong {
  target?: number;
  published?: string | number;
}

interface ComposeService {
  image?: string;
  build?: string | ComposeBuild;
  profiles?: string[];
  command?: string | string[];
  environment?: Record<string, string> | string[];
  ports?: Array<string | ComposePortLong>;
  expose?: string[];
  volumes?: string[];
  depends_on?: Record<string, { condition?: string }> | string[];
  healthcheck?: { test?: string | string[] };
  restart?: string;
  user?: string;
  stop_grace_period?: string;
  privileged?: boolean;
  network_mode?: string;
}

interface ComposeFile {
  name?: string;
  services: Record<string, ComposeService>;
  volumes?: Record<string, unknown>;
}

const compose = parseYaml(read("deploy/selfhost/compose.yml")) as ComposeFile;
const httpsOverride = parseYaml(read("deploy/selfhost/compose.https.yml")) as ComposeFile;
const envExample = read("deploy/selfhost/.env.example");
const caddyfile = read("deploy/selfhost/Caddyfile");

function environmentOf(service: ComposeService): Record<string, string> {
  if (!service.environment || Array.isArray(service.environment)) {
    return {};
  }
  return service.environment;
}

function portStrings(service: ComposeService): string[] {
  return (service.ports ?? []).map((entry) => {
    if (typeof entry === "string") {
      return entry;
    }
    return `${String(entry.published ?? "")}:${String(entry.target ?? "")}`;
  });
}

function buildOf(service: ComposeService): ComposeBuild | undefined {
  return typeof service.build === "object" ? service.build : undefined;
}

function commandString(service: ComposeService): string {
  if (!service.command) {
    return "";
  }
  return Array.isArray(service.command) ? service.command.join(" ") : service.command;
}

const defaultServices = ["postgres", "redis", "migrate", "api", "web", "kds", "caddy"];
const profileServices: Record<string, { service: string; profile: string }> = {
  minio: { service: "minio", profile: "s3" },
  mailpit: { service: "mailpit", profile: "mail" },
  hub: { service: "hub", profile: "hub" },
  "otel-lgtm": { service: "otel-lgtm", profile: "observability" },
};

describe("STEP-045 self-host Compose kit", () => {
  it("declares the default stack, optional profiles, and frozen image names", () => {
    expect(compose.name).toBe("vif-selfhost");
    for (const name of defaultServices) {
      expect(compose.services[name], `missing service ${name}`).toBeTruthy();
      expect(
        compose.services[name]?.profiles,
        `${name} must be in the default stack`,
      ).toBeUndefined();
    }

    for (const { service, profile } of Object.values(profileServices)) {
      expect(compose.services[service], `missing optional service ${service}`).toBeTruthy();
      expect(compose.services[service]?.profiles).toEqual([profile]);
    }

    const expectedImages: Record<string, string> = {
      migrate: "ghcr.io/duckiec/vif-api:${VIF_VERSION:-0.1.0}",
      api: "ghcr.io/duckiec/vif-api:${VIF_VERSION:-0.1.0}",
      web: "ghcr.io/duckiec/vif-web:${VIF_VERSION:-0.1.0}",
      kds: "ghcr.io/duckiec/vif-kds:${VIF_VERSION:-0.1.0}",
      hub: "ghcr.io/duckiec/vif-hub:${VIF_VERSION:-0.1.0}",
    };
    for (const [service, image] of Object.entries(expectedImages)) {
      expect(compose.services[service]?.image).toBe(image);
    }

    const expectedDockerfiles: Record<string, string> = {
      api: "apps/api/Dockerfile",
      web: "apps/web/Dockerfile",
      kds: "apps/kds/Dockerfile",
      hub: "apps/hub/Dockerfile",
    };
    for (const [service, dockerfile] of Object.entries(expectedDockerfiles)) {
      const build = buildOf(compose.services[service] ?? {});
      expect(build?.context).toBe("../..");
      expect(build?.dockerfile).toBe(dockerfile);
    }
    expect(buildOf(compose.services.migrate ?? {})?.dockerfile).toBe("apps/api/Dockerfile");

    for (const [name, service] of Object.entries(compose.services)) {
      expect(service.image, `${name} image`).toBeTruthy();
      expect(service.image, `${name} must pin an explicit tag/digest`).not.toMatch(
        /:latest(?:$|@)/,
      );
      expect(service.privileged, `${name} must not be privileged`).toBeUndefined();
      expect(service.network_mode, `${name} must not use host networking`).toBeUndefined();
    }
    expect(compose.services.postgres?.image).toBe("postgres:16.16-alpine");
    expect(compose.services.redis?.image).toBe("redis:7.4.12-alpine");
    expect(compose.services.caddy?.image).toBe("caddy:2.10.2-alpine");
    expect(compose.services.minio?.image).toMatch(/^chainguard\/minio@sha256:[a-f0-9]{64}$/);
    expect(compose.services.mailpit?.image).toBe("axllent/mailpit:v1.29.7");
    expect(compose.services["otel-lgtm"]?.image).toBe("grafana/otel-lgtm:0.44.0");
  });

  it("publishes the frozen host ports and persists data in named volumes", () => {
    expect(portStrings(compose.services.caddy ?? {})).toEqual(
      expect.arrayContaining(["${VIF_HTTP_PORT:-8080}:8080", "${VIF_KDS_PORT:-8082}:8082"]),
    );
    expect(portStrings(compose.services.hub ?? {})).toContain("${HUB_PORT:-4000}:4000");
    expect(portStrings(compose.services.minio ?? {})).toEqual(
      expect.arrayContaining([
        "127.0.0.1:${S3_PORT:-9000}:9000",
        "127.0.0.1:${S3_CONSOLE_PORT:-9001}:9001",
      ]),
    );
    expect(portStrings(compose.services.mailpit ?? {})).toEqual(
      expect.arrayContaining([
        "127.0.0.1:${SMTP_PORT:-1025}:1025",
        "127.0.0.1:${MAILPIT_UI_PORT:-8025}:8025",
      ]),
    );

    for (const internal of ["postgres", "redis", "migrate", "api", "web", "kds"]) {
      expect(
        compose.services[internal]?.ports,
        `${internal} must stay off host ports`,
      ).toBeUndefined();
    }

    for (const volume of [
      "postgres_data",
      "redis_data",
      "storage_data",
      "caddy_data",
      "caddy_config",
      "minio_data",
      "hub_data",
      "observability_data",
    ]) {
      expect(compose.volumes?.[volume], `missing volume ${volume}`).toBeDefined();
    }
    expect(compose.services.postgres?.volumes).toContain("postgres_data:/var/lib/postgresql/data");
    expect(compose.services.redis?.volumes).toContain("redis_data:/data");
    expect(compose.services.api?.volumes).toContain("storage_data:/data/storage");
    expect(compose.services.minio?.volumes).toContain("minio_data:/data");
    expect(compose.services.hub?.volumes).toContain("hub_data:/data/hub");
    expect(compose.services.caddy?.volumes).toContain("./Caddyfile:/etc/caddy/Caddyfile:ro");

    // Application data must never be a host bind mount.
    for (const name of ["postgres", "redis", "api", "hub", "minio", "otel-lgtm"]) {
      for (const volume of compose.services[name]?.volumes ?? []) {
        expect(volume, `${name} volume ${volume}`).not.toMatch(/^(?:\.|\/|[A-Za-z]:)/);
      }
    }

    expect(httpsOverride.services.caddy?.ports).toEqual(
      expect.arrayContaining(["80:80", "443:443", "443:443/udp"]),
    );
  });

  it("runs migrations before the API and never seeds demo data", () => {
    const migrate = compose.services.migrate;
    expect(migrate?.restart).toBe("no");
    const migrateCommand = commandString(migrate ?? {});
    expect(migrateCommand).toContain("node_modules/@vif/db/dist/migrate-cli.js");
    expect(migrateCommand).not.toMatch(/seed|demo/i);

    const composeText = read("deploy/selfhost/compose.yml");
    expect(composeText).not.toMatch(/seed-cli|db:seed|db:seed:demo|--demo|VIF_SEED_DEMO/i);
    expect(composeText).not.toMatch(/\bseed\b/i);

    expect(compose.services.api?.depends_on).toMatchObject({
      postgres: { condition: "service_healthy" },
      redis: { condition: "service_healthy" },
      migrate: { condition: "service_completed_successfully" },
    });
    expect(compose.services.migrate?.depends_on).toMatchObject({
      postgres: { condition: "service_healthy" },
    });
    expect(compose.services.web?.depends_on).toMatchObject({
      api: { condition: "service_healthy" },
    });
    expect(compose.services.kds?.depends_on).toMatchObject({
      api: { condition: "service_healthy" },
    });
    expect(compose.services.caddy?.depends_on).toMatchObject({
      api: { condition: "service_healthy" },
      web: { condition: "service_healthy" },
      kds: { condition: "service_healthy" },
    });
  });

  it("wires healthchecks, restart policies, graceful shutdown, and non-root Caddy", () => {
    const longRunning = [
      "postgres",
      "redis",
      "api",
      "web",
      "kds",
      "caddy",
      "minio",
      "mailpit",
      "hub",
      "otel-lgtm",
    ];
    for (const name of longRunning) {
      const service = compose.services[name];
      expect(service?.healthcheck?.test, `${name} healthcheck`).toBeTruthy();
      expect(service?.restart, `${name} restart policy`).toBe("unless-stopped");
    }
    for (const name of ["api", "web", "hub", "postgres", "redis", "caddy"]) {
      expect(compose.services[name]?.stop_grace_period, `${name} stop grace period`).toBeTruthy();
    }
    expect(compose.services.migrate?.healthcheck).toBeUndefined();
    expect(compose.services.caddy?.user).toBe("1000:1000");
  });

  it("wires production API env and STEP-044 provider defaults", () => {
    const apiEnv = environmentOf(compose.services.api ?? {});
    expect(apiEnv.NODE_ENV).toBe("production");
    expect(apiEnv.VIF_ENV).toBe("${VIF_ENV:-production}");
    expect(apiEnv.VIF_ALLOW_INSECURE_HTTP).toBe("${VIF_ALLOW_INSECURE_HTTP:-false}");
    expect(apiEnv.VIF_TRUST_PROXY).toBe("true");
    expect(apiEnv.API_HOST).toBe("0.0.0.0");
    expect(apiEnv.API_PORT).toBe("3001");
    expect(apiEnv.DATABASE_URL).toContain("postgresql://");
    expect(apiEnv.DATABASE_URL).toContain("@postgres:5432");
    expect(apiEnv.REDIS_URL).toBe("redis://redis:6379");

    for (const key of [
      "VIF_PUBLIC_WEB_URL",
      "VIF_PUBLIC_API_URL",
      "VIF_PUBLIC_KDS_URL",
      "VIF_CORS_ORIGINS",
      "VIF_COOKIE_NAME",
      "VIF_COOKIE_DOMAIN",
      "VIF_COOKIE_SECURE",
      "AUTH_JWT_SECRET",
      "INTEGRATION_ENCRYPTION_KEY",
      "LIGHTSPEED_WEBHOOK_SECRET",
      "MONERIS_WEBHOOK_SECRET",
      "TWILIO_WEBHOOK_SECRET",
      "POSTMARK_WEBHOOK_SECRET",
    ]) {
      expect(apiEnv[key], `api env ${key}`).toBeTruthy();
    }
    for (const key of [
      "AUTH_JWT_SECRET",
      "INTEGRATION_ENCRYPTION_KEY",
      "LIGHTSPEED_WEBHOOK_SECRET",
      "MONERIS_WEBHOOK_SECRET",
      "TWILIO_WEBHOOK_SECRET",
      "POSTMARK_WEBHOOK_SECRET",
    ]) {
      expect(apiEnv[key], `${key} must not default to a local-only secret`).not.toContain(
        "local-only",
      );
    }

    expect(apiEnv.MAIL_DRIVER).toBe("${MAIL_DRIVER:-log}");
    expect(apiEnv.SMS_DRIVER).toBe("${SMS_DRIVER:-log}");
    expect(apiEnv.PAYMENT_DRIVER).toBe("${PAYMENT_DRIVER:-sandbox}");
    expect(apiEnv.POS_DRIVER).toBe("${POS_DRIVER:-sandbox}");
    expect(apiEnv.STORAGE_DRIVER).toBe("${STORAGE_DRIVER:-local}");
    expect(apiEnv.STORAGE_LOCAL_DIR).toBe("${STORAGE_LOCAL_DIR:-/data/storage}");
    for (const key of [
      "SMTP_HOST",
      "SMTP_PORT",
      "SMTP_USER",
      "SMTP_PASS",
      "SMTP_SECURE",
      "SMTP_FROM",
      "S3_ENDPOINT",
      "S3_REGION",
      "S3_BUCKET",
      "S3_ACCESS_KEY",
      "S3_SECRET_KEY",
    ]) {
      expect(apiEnv[key], `api env ${key}`).toBeTruthy();
    }

    const webEnv = environmentOf(compose.services.web ?? {});
    expect(webEnv.VIF_API_URL).toBe("http://api:3001");
    expect(webEnv.NODE_ENV).toBe("production");
    const webArgs = buildOf(compose.services.web ?? {})?.args ?? {};
    expect(webArgs.VIF_PUBLIC_API_URL).toBe("${VIF_PUBLIC_API_URL:-http://localhost:8080}");
    expect(webArgs.NEXT_PUBLIC_API_URL).toBe("${VIF_PUBLIC_API_URL:-http://localhost:8080}");
    expect(webArgs.VIF_COOKIE_NAME).toBe("${VIF_COOKIE_NAME:-vif_session}");
    const kdsArgs = buildOf(compose.services.kds ?? {})?.args ?? {};
    expect(kdsArgs.VITE_API_URL).toBe("${VITE_API_URL:-/}");
    expect(kdsArgs.VITE_HUB_URL).toBeTruthy();
  });

  it("documents the frozen contract in .env.example", () => {
    const expectedLines = [
      "NODE_ENV=production",
      "VIF_VERSION=0.1.0",
      "VIF_HTTP_PORT=8080",
      "VIF_KDS_PORT=8082",
      "HUB_PORT=4000",
      "S3_PORT=9000",
      "S3_CONSOLE_PORT=9001",
      "SMTP_PORT=1025",
      "MAILPIT_UI_PORT=8025",
      "VIF_SITE_ADDRESS=:8080",
      "VIF_KDS_SITE_ADDRESS=:8082",
      "VIF_PUBLIC_WEB_URL=http://localhost:8080",
      "VIF_PUBLIC_API_URL=http://localhost:8080",
      "VIF_PUBLIC_KDS_URL=http://localhost:8082",
      "VIF_ENV=local",
      "VIF_ALLOW_INSECURE_HTTP=true",
      "VIF_TRUST_PROXY=true",
      "VIF_COOKIE_NAME=vif_session",
      "VIF_COOKIE_DOMAIN=",
      "VIF_COOKIE_SECURE=false",
      "MAIL_DRIVER=log",
      "SMS_DRIVER=log",
      "PAYMENT_DRIVER=sandbox",
      "POS_DRIVER=sandbox",
      "STORAGE_DRIVER=local",
      "STORAGE_LOCAL_DIR=/data/storage",
      "SMTP_HOST=mailpit",
      "SMTP_PORT=1025",
      "SMTP_SECURE=false",
      "S3_ENDPOINT=http://minio:9000",
      "S3_REGION=us-east-1",
      "S3_BUCKET=vif-selfhost",
      "S3_ACCESS_KEY=vif-minio",
      "HUB_CLOUD_API_URL=http://api:3001",
      "HUB_SYNC_TOKEN=",
      "VITE_API_URL=/",
      "OTEL_EXPORTER_OTLP_ENDPOINT=",
    ];
    const lines = envExample.split(/\r?\n/);
    for (const expected of expectedLines) {
      expect(lines, `.env.example missing ${expected}`).toContain(expected);
    }
    for (const key of [
      "AUTH_JWT_SECRET",
      "INTEGRATION_ENCRYPTION_KEY",
      "LIGHTSPEED_WEBHOOK_SECRET",
      "MONERIS_WEBHOOK_SECRET",
      "TWILIO_WEBHOOK_SECRET",
      "POSTMARK_WEBHOOK_SECRET",
      "POSTGRES_PASSWORD",
      "S3_SECRET_KEY",
    ]) {
      expect(
        lines.some((line) => line.startsWith(`${key}=CHANGE_ME`)),
        `.env.example ${key} must use a CHANGE_ME placeholder`,
      ).toBe(true);
    }
    expect(envExample).toContain("CHANGE_ME");
    // Do not ship local dev credentials as self-host defaults.
    expect(envExample).not.toContain("local-only");
  });

  it("defines same-origin Caddy routing, WebSocket/SSE support, and security headers", () => {
    for (const route of [
      "/v1/*",
      "/health",
      "/healthz",
      "/readyz",
      "/openapi.json",
      "/docs",
      "/socket.io/*",
    ]) {
      expect(caddyfile, `Caddyfile missing route ${route}`).toContain(route);
    }
    expect(caddyfile).toContain("reverse_proxy api:3001");
    expect(caddyfile).toContain("reverse_proxy web:3000");
    expect(caddyfile).toContain("reverse_proxy kds:8080");
    expect(caddyfile).toContain("flush_interval -1");
    expect(caddyfile).toContain("X-Forwarded-Proto");
    expect(caddyfile).toContain("X-Forwarded-Host");
    expect(caddyfile).toContain("Strict-Transport-Security");
    expect(caddyfile).toContain("X-Content-Type-Options");
    expect(caddyfile).toContain("X-Frame-Options");
    expect(caddyfile).toContain("Referrer-Policy");
    expect(caddyfile).toContain("VIF_SITE_ADDRESS");
    expect(caddyfile).toContain("VIF_KDS_SITE_ADDRESS");
    expect(caddyfile).toContain("admin localhost:2019");
    expect(caddyfile).not.toContain("admin off");

    const nginx = read("deploy/selfhost/kds.nginx.conf");
    expect(nginx).toContain("listen 8080");
    expect(nginx).toContain("try_files $uri $uri/ /index.html");
    expect(nginx).toContain("location = /healthz");
  });

  it("ships multi-stage, non-root, healthchecked Dockerfiles and standalone web output", () => {
    const dockerfiles: Record<string, { path: string; user: RegExp }> = {
      api: { path: "apps/api/Dockerfile", user: /^USER node$/m },
      web: { path: "apps/web/Dockerfile", user: /^USER node$/m },
      kds: { path: "apps/kds/Dockerfile", user: /^USER 101(?::101)?$/m },
      hub: { path: "apps/hub/Dockerfile", user: /^USER node$/m },
    };
    for (const [name, spec] of Object.entries(dockerfiles)) {
      const dockerfile = read(spec.path);
      const stageHeaders = dockerfile.match(/^FROM\s+\S+(?:\s+AS\s+\S+)?$/gm) ?? [];
      expect(stageHeaders.length, `${name} must be multi-stage`).toBeGreaterThanOrEqual(2);
      expect(dockerfile, `${name} must use frozen lockfile installs`).toContain(
        "pnpm install --frozen-lockfile",
      );
      expect(dockerfile, `${name} must expose HEALTHCHECK`).toMatch(/^HEALTHCHECK /m);
      expect(dockerfile, `${name} must declare a CMD`).toMatch(/^CMD /m);
      expect(dockerfile, `${name} must set a non-root USER`).toMatch(spec.user);
      expect(dockerfile, `${name} must not run as root`).not.toMatch(
        /^USER\s+(?:root|0)(?::\d+)?$/m,
      );

      const finalStage = dockerfile.slice(dockerfile.lastIndexOf("\nFROM "));
      expect(finalStage, `${name} final stage must not install dependencies`).not.toContain(
        "pnpm install",
      );
      expect(finalStage, `${name} final stage must not copy the whole repo`).not.toMatch(
        /COPY\s+--from=\w+\s+\/repo\s+\.\//,
      );
    }

    const apiDocker = read("apps/api/Dockerfile");
    expect(apiDocker).toContain("pnpm --filter api deploy --prod /app");
    expect(apiDocker).toContain('CMD ["node", "dist/main.js"]');
    expect(apiDocker).toContain("STOPSIGNAL SIGTERM");

    const webDocker = read("apps/web/Dockerfile");
    expect(webDocker).toContain(".next/standalone");
    expect(webDocker).toContain(".next/static");
    expect(webDocker).toContain("apps/web/public");
    expect(webDocker).toContain('CMD ["node", "apps/web/server.js"]');
    expect(webDocker).toContain("VIF_PUBLIC_API_URL");
    expect(webDocker).toContain("NEXT_PUBLIC_API_URL");

    const kdsDocker = read("apps/kds/Dockerfile");
    expect(kdsDocker).toContain("nginxinc/nginx-unprivileged:1.29.3-alpine");
    expect(kdsDocker).toContain("deploy/selfhost/kds.nginx.conf");
    expect(kdsDocker).toContain("ARG VITE_API_URL=/");

    const hubDocker = read("apps/hub/Dockerfile");
    expect(hubDocker).toContain("pnpm --filter hub deploy --prod /app");
    expect(hubDocker).toContain("/data/hub");

    expect(read("apps/web/next.config.ts")).toContain('output: "standalone"');

    const dockerignore = read(".dockerignore");
    expect(dockerignore).toContain("**/.env");
    expect(dockerignore).toContain("node_modules");
    expect(dockerignore).toContain("!.env.example");
  });

  it("documents operator usage, HTTPS mode, and build-time caveats", () => {
    const readme = read("deploy/selfhost/README.md");
    for (const needle of [
      "deploy/selfhost/.env",
      "VIF_HTTP_PORT",
      "VIF_KDS_PORT",
      "VIF_SITE_ADDRESS",
      "compose.https.yml",
      "--profile s3",
      "--profile mail",
      "--profile hub",
      "--profile observability",
      "bootstrap-cli.js",
      "VIF_API_URL=http://api:3001",
      "build time",
      "migrate",
      "never runs the demo",
    ]) {
      expect(readme, `README missing ${needle}`).toContain(needle);
    }
  });
});
