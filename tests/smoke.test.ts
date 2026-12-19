import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));

function read(relativePath: string): string {
  return readFileSync(join(root, relativePath), "utf8");
}

function readJson<T>(relativePath: string): T {
  return JSON.parse(read(relativePath)) as T;
}

interface WorkspaceManifest {
  name: string;
  private: boolean;
  type: string;
  scripts: Record<string, string>;
  exports?: Record<string, { types: string; default: string }>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

const allApps = ["web", "tablet", "kds", "hub", "api"] as const;
const placeholderApps = ["web", "tablet", "kds", "hub"] as const;
const allPackages = [
  "db",
  "domain",
  "api-client",
  "ui",
  "tokens",
  "i18n",
  "integrations",
  "fiscal",
  "config",
] as const;
const placeholderPackages = ["domain", "api-client", "i18n", "integrations", "fiscal"] as const;

const exactVersion = /^\d+\.\d+\.\d+$/;

describe("monorepo invariants", () => {
  it("pins the package manager and Node baseline", () => {
    const rootPackage = readJson<{
      packageManager: string;
      engines: { node: string };
      devDependencies: Record<string, string>;
    }>("package.json");

    expect(rootPackage.packageManager).toBe("pnpm@9.15.9");
    expect(rootPackage.engines.node).toBe(">=22");
    expect(read(".nvmrc").trim()).toBe("22");
  });

  it("uses exact toolchain versions (no ranges or latest)", () => {
    const rootPackage = readJson<{ devDependencies: Record<string, string> }>("package.json");

    for (const [name, version] of Object.entries(rootPackage.devDependencies)) {
      expect(version, `${name} must be an exact version`).toMatch(exactVersion);
    }
  });

  it("pins exact external dependency versions in every workspace", () => {
    for (const workspace of [
      ...allApps.map((app) => `apps/${app}`),
      ...allPackages.map((pkg) => `packages/${pkg}`),
    ]) {
      const manifest = readJson<WorkspaceManifest>(`${workspace}/package.json`);
      const dependencies = { ...manifest.dependencies, ...manifest.devDependencies };

      for (const [name, version] of Object.entries(dependencies)) {
        if (version === "workspace:*") {
          continue;
        }
        expect(version, `${workspace} -> ${name} must be an exact version`).toMatch(exactVersion);
      }
    }
  });

  it("enforces TypeScript strict mode", () => {
    const base = readJson<{ compilerOptions: Record<string, unknown> }>("tsconfig.base.json");

    expect(base.compilerOptions.strict).toBe(true);
    expect(base.compilerOptions.noUncheckedIndexedAccess).toBe(true);
    expect(base.compilerOptions.exactOptionalPropertyTypes).toBe(true);
    expect(base.compilerOptions.verbatimModuleSyntax).toBe(true);
  });

  it.each(allApps)("app workspace is wired: apps/%s", (app) => {
    const manifest = readJson<WorkspaceManifest>(`apps/${app}/package.json`);

    expect(manifest.name).toBe(app);
    expect(manifest.private).toBe(true);
    expect(manifest.type).toBe("module");
    expect(manifest.scripts.build).toBe("tsc -p tsconfig.json");
    expect(manifest.scripts.typecheck).toBe("tsc -p tsconfig.json --noEmit");
    expect(manifest.exports?.["."]).toEqual({
      types: "./dist/index.d.ts",
      default: "./dist/index.js",
    });
    expect(existsSync(join(root, "apps", app, "tsconfig.json"))).toBe(true);
    expect(existsSync(join(root, "apps", app, "src", "index.ts"))).toBe(true);
  });

  it.each(placeholderApps)("app placeholder has no business logic: apps/%s", (app) => {
    const source = read(`apps/${app}/src/index.ts`);

    expect(source).toContain("no business logic");
    expect(source).toContain("APP_ID");
  });

  it.each(allPackages)("package workspace is wired: packages/%s", (pkg) => {
    const manifest = readJson<WorkspaceManifest>(`packages/${pkg}/package.json`);

    expect(manifest.name).toBe(`@vif/${pkg}`);
    expect(manifest.private).toBe(true);
    expect(manifest.type).toBe("module");
    expect(manifest.scripts.build).toBe("tsc -p tsconfig.json");
    expect(manifest.scripts.typecheck).toBe("tsc -p tsconfig.json --noEmit");
    expect(manifest.exports?.["."]).toEqual({
      types: "./dist/index.d.ts",
      default: "./dist/index.js",
    });
    expect(existsSync(join(root, "packages", pkg, "tsconfig.json"))).toBe(true);
    expect(existsSync(join(root, "packages", pkg, "src", "index.ts"))).toBe(true);
  });

  it.each(placeholderPackages)("package placeholder is not yet implemented: packages/%s", (pkg) => {
    const source = read(`packages/${pkg}/src/index.ts`);

    expect(source).toContain("PLACEHOLDER");
    expect(source).toContain("PACKAGE_ID");
  });

  it("declares apps and packages as pnpm workspaces", () => {
    const workspace = read("pnpm-workspace.yaml");
    expect(workspace).toContain('"apps/*"');
    expect(workspace).toContain('"packages/*"');
  });
});

describe("STEP-002 local stack and database wiring", () => {
  const compose = read("docker-compose.yml");

  it("defines pinned Postgres, Redis, MinIO, and Mailpit services", () => {
    for (const service of ["postgres", "redis", "minio", "mailpit"]) {
      expect(compose, `missing service ${service}`).toMatch(new RegExp(`^  ${service}:$`, "m"));
    }
    expect(compose).toMatch(/image: postgres:16\.16-alpine/);
    expect(compose).toMatch(/image: redis:7\.4\.12-alpine/);
    expect(compose).toMatch(/image: axllent\/mailpit:v1\.29\.7/);
    expect(compose).toMatch(/image: chainguard\/minio@sha256:[a-f0-9]{64}/);
    expect(compose).not.toMatch(/image:\s*\S+:latest\b/);
  });

  it("binds local ports to loopback and stores data in named volumes", () => {
    const portLines = compose.split(/\r?\n/).filter((line) => /^\s*-\s+"\d/.test(line));
    expect(portLines.length).toBeGreaterThanOrEqual(6);
    for (const line of portLines) {
      expect(line).toContain('"127.0.0.1:');
    }
    expect(compose).toContain("postgres_data:/var/lib/postgresql/data");
    expect(compose).toContain("minio_data:/data");
    expect(compose).not.toMatch(/[A-Za-z]:\\|\/mnt\/[a-z]\//);
  });

  it("delegates local Docker to WSL on Windows", () => {
    const launcher = read("scripts/infra.mjs");
    expect(launcher).toContain('process.platform === "win32"');
    expect(launcher).toContain("wsl.exe");
    expect(launcher).toContain("VIF_WSL_DISTRO");
    expect(launcher).toContain("docker");
  });

  it("ships Drizzle config, migrations, and the health endpoint", () => {
    const rootPackage = readJson<{ scripts: Record<string, string> }>("package.json");
    for (const script of [
      "dev:infra",
      "db:generate",
      "db:migrate",
      "db:seed",
      "db:reset",
      "test:db",
    ]) {
      expect(rootPackage.scripts[script], `missing root script ${script}`).toBeTruthy();
    }
    expect(existsSync(join(root, "packages/db/drizzle.config.ts"))).toBe(true);
    expect(existsSync(join(root, "packages/db/migrations"))).toBe(true);
    expect(read("apps/api/src/index.ts")).toContain("createApp");
    expect(read("apps/api/src/health/health.controller.ts")).toContain('@Controller("health")');
  });

  it("documents local-only defaults in .env.example", () => {
    const envExample = read(".env.example");
    for (const key of [
      "DATABASE_URL",
      "DATABASE_POOL_MAX",
      "REDIS_URL",
      "S3_ENDPOINT",
      "SMTP_HOST",
      "API_PORT",
    ]) {
      expect(envExample).toContain(`${key}=`);
    }
  });
});

describe("STEP-003 design system", () => {
  const uiComponents = [
    "button",
    "icon-button",
    "input",
    "textarea",
    "select",
    "combobox",
    "checkbox",
    "switch",
    "radio",
    "badge",
    "status-dot",
    "card",
    "stat",
    "tabs",
    "segmented-control",
    "dialog",
    "sheet",
    "drawer",
    "toast",
    "tooltip",
    "popover",
    "avatar",
    "progress",
    "skeleton",
    "empty-state",
    "data-table",
    "command-palette",
  ] as const;

  it("ships every required component and a Storybook story for it", () => {
    for (const component of uiComponents) {
      expect(
        existsSync(join(root, "packages/ui/src/components", `${component}.tsx`)),
        `missing component ${component}`,
      ).toBe(true);
      expect(
        existsSync(join(root, "packages/ui/stories", `${component}.stories.tsx`)),
        `missing story ${component}`,
      ).toBe(true);
    }
    expect(existsSync(join(root, "packages/ui/stories/foundations.stories.tsx"))).toBe(true);
  });

  it("exports every public component from @vif/ui", () => {
    const index = read("packages/ui/src/index.ts");
    for (const component of uiComponents) {
      const exported = component
        .split("-")
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join("");
      expect(index, `missing export ${exported}`).toContain(exported);
    }
    expect(index).not.toContain("PLACEHOLDER");
  });

  it("provides light, dark, and Pass themes plus self-hosted fonts", () => {
    const styles = read("packages/tokens/src/styles.css");
    for (const selector of ['[data-theme="light"]', '[data-theme="dark"]', '[data-theme="pass"]']) {
      expect(styles, `missing ${selector}`).toContain(selector);
    }
    expect(styles).toContain("--accent:");
    expect(styles).toContain("--focus:");
    expect(styles).toContain("--motion-base:");
    for (const font of [
      "geist-latin-wght-normal.woff2",
      "geist-latin-ext-wght-normal.woff2",
      "geist-mono-latin-wght-normal.woff2",
      "geist-mono-latin-ext-wght-normal.woff2",
    ]) {
      expect(existsSync(join(root, "packages/tokens/src/fonts", font)), font).toBe(true);
    }
  });

  it("maps Tailwind utilities to tokens instead of literal colors", () => {
    const preset = read("packages/config/src/tailwind.css");
    expect(preset).toContain('@import "@vif/tokens/styles.css"');
    expect(preset).toContain("--color-accent: var(--accent)");
    expect(preset).toContain("--color-ink-2: var(--ink-2)");
    expect(preset).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(preset).not.toMatch(/\brgba?\(/);
    expect(preset).not.toMatch(/\bhsla?\(/);
  });

  it("keeps hard-coded colors out of component sources", () => {
    const sourceFiles = [
      ...readdirSync(join(root, "packages/ui/src/components")).map(
        (file) => `packages/ui/src/components/${file}`,
      ),
      "packages/ui/src/index.ts",
      "packages/ui/src/defaults.ts",
      "packages/ui/src/tones.ts",
      "packages/ui/src/utils.ts",
    ];
    for (const file of sourceFiles) {
      const source = read(file);
      expect(source, `${file} has a hex color`).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(source, `${file} has an rgb color`).not.toMatch(/\brgba?\(/);
      expect(source, `${file} has an hsl color`).not.toMatch(/\bhsla?\(/);
    }
  });

  it("wires Storybook themes, a11y, and static builds", () => {
    const preview = read("packages/ui/.storybook/preview.tsx");
    const manifest = readJson<WorkspaceManifest>("packages/ui/package.json");
    const rootPackage = readJson<{ scripts: Record<string, string> }>("package.json");

    expect(preview).toContain('title: "Thème"');
    expect(preview).toContain('value: "light"');
    expect(preview).toContain('value: "dark"');
    expect(preview).toContain('value: "pass"');
    expect(preview).toContain("dataset.theme");
    expect(manifest.scripts.storybook).toBe("storybook dev -p 6006 --no-open");
    expect(manifest.scripts["build-storybook"]).toBe("storybook build");
    expect(manifest.scripts["typecheck:stories"]).toBe("tsc -p tsconfig.storybook.json");
    expect(rootPackage.scripts.storybook).toBeTruthy();
    expect(rootPackage.scripts["test:visual"]).toBeTruthy();
    expect(rootPackage.scripts["test:visual:update"]).toBeTruthy();
  });
});
