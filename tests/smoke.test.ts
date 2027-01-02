import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as ts from "typescript";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";

const root = fileURLToPath(new URL("..", import.meta.url));

function read(relativePath: string): string {
  return readFileSync(join(root, relativePath), "utf8");
}

function readJson<T>(relativePath: string): T {
  return JSON.parse(read(relativePath)) as T;
}

function listFiles(relativeDir: string, pattern: RegExp): string[] {
  return readdirSync(join(root, relativeDir), { withFileTypes: true }).flatMap((entry) => {
    const relativePath = `${relativeDir}/${entry.name}`;
    if (entry.isDirectory()) {
      return listFiles(relativePath, pattern);
    }
    return pattern.test(entry.name) ? [relativePath] : [];
  });
}

/** Flattens the French source catalog object literal into dotted key names. */
function catalogKeys(source: string): Set<string> {
  const file = ts.createSourceFile(
    "fr-CA.ts",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const keys = new Set<string>();

  const collect = (node: ts.Node, prefix: string): void => {
    if (!ts.isObjectLiteralExpression(node)) {
      return;
    }
    for (const property of node.properties) {
      if (!ts.isPropertyAssignment(property)) {
        continue;
      }
      const name =
        ts.isIdentifier(property.name) ||
        ts.isStringLiteral(property.name) ||
        ts.isNumericLiteral(property.name)
          ? property.name.text
          : undefined;
      if (!name) {
        continue;
      }
      const next = prefix ? `${prefix}.${name}` : name;
      if (ts.isObjectLiteralExpression(property.initializer)) {
        collect(property.initializer, next);
      } else {
        keys.add(next);
      }
    }
  };

  const visit = (node: ts.Node): void => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === "frCA" &&
      node.initializer
    ) {
      let initializer = node.initializer;
      while (
        ts.isAsExpression(initializer) ||
        ts.isSatisfiesExpression(initializer) ||
        ts.isParenthesizedExpression(initializer)
      ) {
        initializer = initializer.expression;
      }
      collect(initializer, "");
    }
    ts.forEachChild(node, visit);
  };

  visit(file);
  return keys;
}

const literalTextAttributes = new Set([
  "label",
  "title",
  "placeholder",
  "accessibilityLabel",
  "accessibilityHint",
  "aria-label",
  "aria-description",
]);

/** Finds user-visible copy written directly in JSX instead of through `t()`. */
function hardCodedCopy(relativePath: string): string[] {
  const file = ts.createSourceFile(
    relativePath,
    read(relativePath),
    ts.ScriptTarget.Latest,
    true,
    relativePath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const findings: string[] = [];
  const hasLetters = (value: string): boolean => /\p{L}/u.test(value);
  const describe = (node: ts.Node, detail: string): string => {
    const line = file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1;
    return `${relativePath}:${line} ${detail}`;
  };

  const visit = (node: ts.Node): void => {
    if (ts.isJsxText(node)) {
      const text = node.text.trim();
      if (hasLetters(text)) {
        findings.push(describe(node, `JSX text "${text}"`));
      }
    }

    if (
      ts.isJsxAttribute(node) &&
      literalTextAttributes.has(node.name.getText(file)) &&
      node.initializer &&
      ts.isStringLiteral(node.initializer) &&
      hasLetters(node.initializer.text)
    ) {
      findings.push(describe(node, `literal attribute ${node.name.getText(file)}`));
    }

    if (
      ts.isJsxExpression(node) &&
      node.expression &&
      ts.isStringLiteral(node.expression) &&
      hasLetters(node.expression.text) &&
      node.parent &&
      (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent))
    ) {
      findings.push(describe(node, `JSX string child "${node.expression.text}"`));
    }

    ts.forEachChild(node, visit);
  };

  visit(file);
  return findings;
}

interface WorkspaceManifest {
  name: string;
  private: boolean;
  type: string;
  main?: string;
  scripts: Record<string, string>;
  exports?: Record<string, { types: string; default: string }>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

const allApps = ["web", "tablet", "kds", "hub", "api"] as const;
const implementedApps = ["web", "tablet", "kds", "hub"] as const;
const nodeApps = ["hub", "api"] as const;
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
const placeholderPackages = ["fiscal"] as const;
const implementedPackages = ["domain", "integrations", "api-client"] as const;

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
    expect(manifest.scripts.typecheck).toBe("tsc -p tsconfig.json --noEmit");
    expect(manifest.scripts.build).toBeTruthy();
    expect(existsSync(join(root, "apps", app, "tsconfig.json"))).toBe(true);
    expect(existsSync(join(root, "apps", app, "src", "index.ts"))).toBe(true);
  });

  it.each(nodeApps)("node service app keeps the compiled package shape: apps/%s", (app) => {
    const manifest = readJson<WorkspaceManifest>(`apps/${app}/package.json`);

    expect(manifest.scripts.build).toBe("tsc -p tsconfig.json");
    expect(manifest.exports?.["."]).toEqual({
      types: "./dist/index.d.ts",
      default: "./dist/index.js",
    });
  });

  it.each(implementedApps)("implemented app replaces its placeholder: apps/%s", (app) => {
    const source = read(`apps/${app}/src/index.ts`);

    expect(source).toContain("APP_ID");
    expect(source).not.toContain("PLACEHOLDER");
    expect(source).not.toContain("no business logic");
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

  it.each(implementedPackages)(
    "implemented package replaces its placeholder: packages/%s",
    (pkg) => {
      const source = read(`packages/${pkg}/src/index.ts`);

      expect(source).not.toContain("PLACEHOLDER");
      expect(source).not.toContain("PACKAGE_ID");
    },
  );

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

  it("keeps DESIGN.md in canonical Impeccable form with a matching design sidecar", () => {
    const design = read("DESIGN.md");
    expect(design).toMatch(/^---\r?\n/);
    const frontmatterEnd = design.indexOf("\n---", 4);
    expect(frontmatterEnd).toBeGreaterThan(0);
    const frontmatter = design.slice(4, frontmatterEnd);
    for (const key of [
      "name: Vif",
      "colors:",
      "typography:",
      "rounded:",
      "spacing:",
      "components:",
    ]) {
      expect(frontmatter, key).toContain(key);
    }

    const canonicalHeadings = [
      "## Overview",
      "## Colors",
      "## Typography",
      "## Layout",
      "## Elevation & Depth",
      "## Shapes",
      "## Components",
      "## Do's and Don'ts",
    ];
    let previous = -1;
    for (const heading of canonicalHeadings) {
      const index = design.indexOf(`\n${heading}\n`);
      expect(index, heading).toBeGreaterThan(previous);
      previous = index;
    }
    expect(design).toContain("## 0. How this file is used");
    expect(design).toContain("**The No One-Sided Rail Rule.**");
    expect(design).toContain("**The No Dead-End Rule.**");

    const sidecar = readJson<{
      schemaVersion: number;
      title: string;
      extensions: { colorMeta: Record<string, unknown>; motion: Array<{ name: string }> };
      components: Array<{ name: string; css: string; html: string }>;
      narrative: {
        northStar: string;
        overview: string;
        keyCharacteristics: string[];
        rules: Array<{ name: string }>;
        dos: string[];
        donts: string[];
      };
    }>(".impeccable/design.json");
    expect(sidecar.schemaVersion).toBe(2);
    expect(sidecar.title).toBe("Design System: Vif");
    expect(sidecar.narrative.northStar).toBe("Service Clair");
    expect(sidecar.narrative.overview.length).toBeGreaterThan(200);
    expect(sidecar.narrative.keyCharacteristics.length).toBeGreaterThanOrEqual(5);
    expect(sidecar.narrative.rules.map((rule) => rule.name)).toContain(
      "The No One-Sided Rail Rule",
    );
    expect(sidecar.narrative.dos.length).toBeGreaterThanOrEqual(5);
    expect(sidecar.narrative.donts.length).toBeGreaterThanOrEqual(5);
    expect(sidecar.extensions.colorMeta.accent).toBeDefined();
    expect(sidecar.extensions.motion.some((entry) => entry.name === "motion-reduced")).toBe(true);
    expect(sidecar.components.length).toBeGreaterThanOrEqual(5);
    for (const component of sidecar.components) {
      expect(component.html, component.name).toContain("ds-");
      expect(component.css, component.name).toContain(".ds-");
    }

    expect(read("packages/ui/src/components/stat.tsx")).not.toContain("sparkline");
    expect(read("apps/kds/src/components/pass-shell.tsx")).not.toContain("passLoadRatios");
    expect(read("docs/acceptance-tests.md")).not.toContain("Amber / red rail");
  });
});

describe("STEP-004 app shells and i18n", () => {
  const shellSourceFiles = implementedApps
    .flatMap((app) => listFiles(`apps/${app}/src`, /\.(ts|tsx)$/))
    .filter((file) => !/\.test\.tsx?$/.test(file));
  const sourceCatalogKeys = catalogKeys(read("packages/i18n/src/messages/fr-CA.ts"));

  it("promotes i18n from placeholder to the shared source catalog", () => {
    const index = read("packages/i18n/src/index.ts");
    expect(index).not.toContain("PLACEHOLDER");

    for (const symbol of [
      "catalogs",
      "createTranslator",
      "defaultLocale",
      "getMessage",
      "htmlLang",
      "localeCookieName",
      "locales",
      "messages",
      "resolveLocale",
    ]) {
      expect(index, symbol).toContain(symbol);
    }

    const locales = read("packages/i18n/src/locales.ts");
    expect(locales).toContain('["fr-CA", "en-CA"]');
    expect(locales).toContain('defaultLocale: Locale = "fr-CA"');
    expect(sourceCatalogKeys.size).toBeGreaterThan(100);

    expect(read("apps/web/src/i18n/request.ts")).toContain('from "@vif/i18n"');
    expect(read("apps/kds/src/i18n/provider.tsx")).toContain('from "@vif/i18n"');
    expect(read("apps/tablet/src/i18n/instance.ts")).toContain('from "@vif/i18n"');
  });

  it("resolves every shell translation key against the shared catalog", () => {
    const missing: string[] = [];

    for (const file of shellSourceFiles) {
      const source = read(file);
      const namespaces = [
        ...source.matchAll(/\b(?:getTranslations|useTranslations)\(\s*"([^"]+)"\s*\)/g),
      ].map((match) => match[1] as string);

      for (const match of source.matchAll(/(?:\bt[A-Z]\w*|\bt|\.t)\(\s*"([^"]+)"/g)) {
        const key = match[1] as string;
        const resolved =
          sourceCatalogKeys.has(key) ||
          namespaces.some((namespace) => sourceCatalogKeys.has(`${namespace}.${key}`));
        if (!resolved) {
          missing.push(`${file}: ${key}`);
        }
      }
    }

    expect(missing).toEqual([]);
  });

  it("keeps user-facing shell copy out of hard-coded JSX strings", () => {
    const findings = [...shellSourceFiles]
      .filter((file) => file.endsWith(".tsx"))
      .flatMap((file) => hardCodedCopy(file));

    expect(findings).toEqual([]);
  });

  it("ships the web manager shell with routes, chrome, and state boundaries", () => {
    const manifest = readJson<WorkspaceManifest>("apps/web/package.json");
    expect(manifest.scripts.dev).toContain("next dev");
    expect(manifest.scripts.build).toContain("next build");
    expect(manifest.scripts.start).toContain("next start");

    const reportsPage = read("apps/web/src/app/(manager)/reports/page.tsx");
    expect(reportsPage).toContain("ReportsWorkspace");
    expect(reportsPage).not.toContain("PlaceholderPage");
    expect(reportsPage).toContain("getTranslations");
    const settingsPage = read("apps/web/src/app/(manager)/settings/page.tsx");
    expect(settingsPage).toContain("LightspeedPanel");
    expect(settingsPage).toContain("getTranslations");
    expect(settingsPage).not.toContain("PlaceholderPage");
    expect(read("apps/web/src/app/(manager)/dashboard/page.tsx")).toContain("Dashboard");
    expect(read("apps/web/src/app/(manager)/dashboard/page.tsx")).toContain("getTranslations");
    expect(read("apps/web/src/app/(manager)/dashboard/page.tsx")).not.toContain("PlaceholderPage");
    expect(read("apps/web/src/app/(manager)/floor/page.tsx")).toContain("FloorPlanEditor");
    expect(read("apps/web/src/app/(manager)/reservations/page.tsx")).toContain("ReservationBook");
    expect(read("apps/web/src/app/(manager)/reservations/page.tsx")).toContain("getTranslations");
    expect(read("apps/web/src/app/(manager)/guests/page.tsx")).toContain("GuestCrm");
    expect(read("apps/web/src/app/(manager)/guests/page.tsx")).toContain("getTranslations");
    expect(read("apps/web/src/app/(manager)/menu/page.tsx")).toContain("MenuBuilder");
    expect(read("apps/web/src/app/(manager)/menu/page.tsx")).toContain("getTranslations");
    expect(read("apps/web/src/app/(manager)/menu/page.tsx")).not.toContain("PlaceholderPage");

    for (const file of [
      "apps/web/src/app/layout.tsx",
      "apps/web/src/app/page.tsx",
      "apps/web/src/app/error.tsx",
      "apps/web/src/app/global-error.tsx",
      "apps/web/src/app/not-found.tsx",
      "apps/web/src/app/(manager)/layout.tsx",
      "apps/web/src/app/(manager)/loading.tsx",
      "apps/web/src/app/(auth)/layout.tsx",
      "apps/web/src/app/(auth)/loading.tsx",
      "apps/web/src/app/(auth)/login/page.tsx",
      "apps/web/src/components/manager-shell.tsx",
      "apps/web/src/components/page-placeholder.tsx",
      "apps/web/src/components/page-header.tsx",
      "apps/web/src/components/locale-switcher.tsx",
      "apps/web/src/components/theme-provider.tsx",
      "apps/web/src/components/theme-toggle.tsx",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }

    const shell = read("apps/web/src/components/manager-shell.tsx");
    for (const contract of [
      "<aside",
      "<header",
      "<main",
      'id="main-content"',
      "SidebarNav",
      "LocaleSwitcher",
      "ThemeToggle",
      "Drawer",
      "CommandPalette",
      "useTranslations",
    ]) {
      expect(shell, contract).toContain(contract);
    }
    expect(read("apps/web/src/app/(manager)/layout.tsx")).toContain("ManagerShell");
    expect(read("apps/web/src/app/page.tsx")).toContain('redirect("/dashboard")');
    expect(read("apps/web/src/components/page-placeholder.tsx")).toContain("@vif/ui/server");
  });

  it("web switches locale and theme without a full reload", () => {
    const request = read("apps/web/src/i18n/request.ts");
    expect(request).toContain("localeCookieName");
    expect(request).toContain("messages[locale]");
    expect(request).toContain("defaultTimeZone");

    const switcher = read("apps/web/src/components/locale-switcher.tsx");
    expect(switcher).toContain("localeCookieString");
    expect(switcher).toContain("router.refresh()");
    expect(switcher).toContain("document.documentElement.lang");
    expect(switcher).not.toContain("location.reload");

    const layout = read("apps/web/src/app/layout.tsx");
    expect(layout).toContain("htmlLang[locale]");
    expect(layout).toContain("messages[locale]");
    expect(layout).toContain("data-theme={initialTheme}");
    expect(layout).toContain("suppressHydrationWarning");
    expect(layout).toContain("themeBootstrapScript");

    const preferences = read("apps/web/src/lib/preferences.ts");
    expect(preferences).toContain('themeCookieName = "vif_theme"');
    expect(preferences).toContain("prefers-color-scheme: dark");

    const theme = read("apps/web/src/components/theme-provider.tsx");
    expect(theme).toContain("themeCookieString");
    expect(theme).toContain("document.documentElement.dataset.theme");
    expect(theme).toContain("matchMedia");

    const uiManifest = readJson<WorkspaceManifest>("packages/ui/package.json");
    expect(uiManifest.exports?.["./server"]).toEqual({
      types: "./dist/server.d.ts",
      default: "./dist/server.js",
    });
  });

  it("ships the KDS as an always-Pass full-screen shell", () => {
    const manifest = readJson<WorkspaceManifest>("apps/kds/package.json");
    expect(manifest.scripts.dev).toContain("vite");
    expect(manifest.scripts.build).toContain("vite build");
    expect(manifest.scripts.preview).toContain("vite preview");

    const html = read("apps/kds/index.html");
    expect(html).toContain('lang="fr-CA"');
    expect(html).toContain('data-theme="pass"');

    const app = read("apps/kds/src/app.tsx");
    expect(app).toContain("BrowserRouter");
    expect(app).toContain("PassErrorBoundary");
    expect(app).toContain("KdsI18nProvider");

    const provider = read("apps/kds/src/i18n/provider.tsx");
    expect(provider).toContain('document.documentElement.dataset.theme = "pass"');
    expect(provider).toContain("document.title =");
    expect(provider).toContain("kdsLocaleStorageKey");

    const shell = read("apps/kds/src/components/pass-shell.tsx");
    for (const contract of [
      "h-dvh",
      "SegmentedControl",
      "Select",
      "LocaleSwitcher",
      "StatusDot",
      "PassSkeleton",
      "allDay",
      "connection",
    ]) {
      expect(shell, contract).toContain(contract);
    }

    const switcher = read("apps/kds/src/components/locale-switcher.tsx");
    expect(switcher).toContain("setLocale");
    expect(switcher).toContain("document.documentElement.lang");
    expect(switcher).not.toContain("location.reload");

    const boundary = read("apps/kds/src/components/error-boundary.tsx");
    expect(boundary).toContain("componentDidCatch");
    expect(boundary).toContain("kds.errorTitle");

    expect(read("apps/kds/src/components/pass-skeleton.tsx")).toContain('aria-live="polite"');
    expect(read("apps/kds/src/index.css")).toContain("@vif/config/tailwind.css");
    expect(existsSync(join(root, "apps/kds/vite.config.ts"))).toBe(true);
  });

  it("ships the tablet host/server tabs with persisted locale and theme providers", () => {
    const manifest = readJson<WorkspaceManifest>("apps/tablet/package.json");
    expect(manifest.main).toBe("expo-router/entry");
    expect(manifest.scripts.start).toContain("expo start");

    const appConfig = readJson<{
      expo: { plugins: string[]; web: { bundler: string } };
    }>("apps/tablet/app.json");
    expect(appConfig.expo.plugins).toContain("expo-router");
    expect(appConfig.expo.web.bundler).toBe("metro");

    const tabs = read("apps/tablet/src/app/(tabs)/_layout.tsx");
    expect(tabs).toContain("Tabs.Screen");
    expect(tabs).toContain('name="index"');
    expect(tabs).toContain('name="server"');
    expect(tabs).toContain('t("nav.host")');
    expect(tabs).toContain('t("nav.server")');

    for (const file of [
      "apps/tablet/src/app/_layout.tsx",
      "apps/tablet/src/app/(tabs)/_layout.tsx",
      "apps/tablet/src/app/(tabs)/index.tsx",
      "apps/tablet/src/app/(tabs)/server.tsx",
      "apps/tablet/src/app/+not-found.tsx",
      "apps/tablet/src/components/boot-skeleton.tsx",
      "apps/tablet/src/components/topbar.tsx",
      "apps/tablet/src/providers/preferences-provider.tsx",
      "apps/tablet/src/providers/i18n-provider.tsx",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }

    const layout = read("apps/tablet/src/app/_layout.tsx");
    expect(layout).toContain("SafeAreaProvider");
    expect(layout).toContain("export function ErrorBoundary");

    const instance = read("apps/tablet/src/i18n/instance.ts");
    expect(instance).toContain('from "i18n-js"');
    expect(instance).toContain("placeholder: /\\{(\\w+)\\}/g");
    expect(instance).toContain("enableFallback: true");
    expect(instance).toContain("defaultLocale");

    const preferences = read("apps/tablet/src/providers/preferences-provider.tsx");
    expect(preferences).toContain("AsyncStorage");
    expect(preferences).toContain("BootSkeleton");
    expect(preferences).toContain("useColorScheme");
    expect(read("apps/tablet/src/providers/i18n-provider.tsx")).toContain("createTabletI18n");
    expect(read("apps/tablet/src/providers/i18n-provider.tsx")).toContain(
      "document.documentElement.lang",
    );

    const host = read("apps/tablet/src/app/(tabs)/index.tsx");
    expect(host).toContain("hostRailReservations");
    expect(host).toContain("hostRailWaitlist");
    expect(host).toContain("RoomRibbon");

    const server = read("apps/tablet/src/app/(tabs)/server.tsx");
    expect(server).toContain("serverEmptyTitle");
    expect(server).toContain("seatStrip");

    expect(read("apps/tablet/src/lib/preferences.ts")).toContain("AsyncStorage");
  });
});

describe("STEP-005 auth, tenancy, and RBAC", () => {
  it("implements the RBAC matrix and auth helpers in @vif/domain", () => {
    const domainManifest = readJson<WorkspaceManifest>("packages/domain/package.json");
    expect(domainManifest.dependencies).toMatchObject({
      "hash-wasm": "4.13.0",
      zod: "4.6.7",
    });

    const rbac = read("packages/domain/src/rbac.ts");
    for (const contract of [
      "export const roles",
      "export const permissionActions",
      "export const rbacMatrix",
      "export function evaluatePermission",
      "export function hasPermission",
      "export function canAssignRole",
      '"approval"',
      '"own"',
      '"bar"',
      '"kitchen_manager"',
      '"invite_edit_staff"',
      '"grant_revoke_owner"',
      '"view_audit_log"',
    ]) {
      expect(rbac, contract).toContain(contract);
    }

    const auth = read("packages/domain/src/auth.ts");
    for (const contract of [
      "export function generateTotp",
      "export function verifyTotp",
      "export async function hashPassword",
      "export async function verifyPassword",
      "argon2id",
      "export function totpUri",
      "loginSchema",
      "inviteAcceptSchema",
    ]) {
      expect(auth, contract).toContain(contract);
    }
    expect(existsSync(join(root, "packages/domain/src/rbac.test.ts"))).toBe(true);
    expect(existsSync(join(root, "packages/domain/src/auth.test.ts"))).toBe(true);
  });

  it("adds the auth schema with RLS policies and append-only audit grants", () => {
    const migration = read("packages/db/migrations/0001_auth_tenancy_rbac.sql");
    for (const table of [
      "tenant",
      "venue",
      "membership",
      "invite",
      "auth_session",
      "audit_event",
    ]) {
      expect(migration, table).toContain(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY`);
      expect(migration, table).toContain(`ALTER TABLE "${table}" FORCE ROW LEVEL SECURITY`);
    }
    expect(migration).toContain(
      "CREATE ROLE vif_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS",
    );
    expect(migration).toContain('REVOKE ALL ON "audit_event" FROM vif_app');
    expect(migration).toContain('GRANT SELECT, INSERT ON "audit_event" TO vif_app');
    expect(migration).toContain("current_setting('app.tenant_id', true)");
    expect(migration).toContain("current_setting('app.user_id', true)");
    expect(migration).toContain("current_setting('app.invite_token_hash', true)");

    const schema = read("packages/db/src/schema.ts");
    for (const table of [
      "tenant",
      "venue",
      "app_user",
      "membership",
      "invite",
      "auth_session",
      "audit_event",
    ]) {
      expect(schema, table).toMatch(new RegExp(`pgTable\\(\\s*"${table}"`));
    }
    expect(read("packages/db/src/rls.ts")).toContain("set local role vif_app");
    expect(read("packages/db/src/rls.ts")).toContain("set_config('app.tenant_id'");
    expect(read("packages/db/src/seed-auth.ts")).toContain("runAuthSeed");
    expect(read("packages/db/src/seed-auth.ts")).toContain("printed once");
    expect(read("packages/db/src/seed-cli.ts")).toContain("runSeedBatches");
  });

  it("wires server-side auth, RBAC enforcement, audit, and problem+json errors in the API", () => {
    for (const file of [
      "apps/api/src/problem.ts",
      "apps/api/src/auth/cookies.ts",
      "apps/api/src/auth/jwt.ts",
      "apps/api/src/auth/auth.types.ts",
      "apps/api/src/auth/auth.service.ts",
      "apps/api/src/auth/session.service.ts",
      "apps/api/src/auth/policy.service.ts",
      "apps/api/src/auth/staff.service.ts",
      "apps/api/src/auth/venues.service.ts",
      "apps/api/src/auth/auth.controller.ts",
      "apps/api/src/auth/tenants.controller.ts",
      "apps/api/src/auth/venues.controller.ts",
      "apps/api/src/auth/me.controller.ts",
      "apps/api/src/auth/auth.guard.ts",
      "apps/api/src/audit/audit.ts",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }

    expect(read("apps/api/src/app.ts")).toContain("ProblemFilter");
    expect(read("apps/api/src/problem.ts")).toContain("application/problem+json");
    expect(read("apps/api/src/auth/cookies.ts")).toContain("HttpOnly");
    expect(read("apps/api/src/auth/cookies.ts")).toContain("SameSite=Lax");
    expect(read("apps/api/src/auth/jwt.ts")).toContain("HS256");

    const authService = read("apps/api/src/auth/auth.service.ts");
    expect(authService).toContain("MAX_LOGIN_ATTEMPTS = 5");
    expect(authService).toContain("LOCKOUT_SECONDS = 15 * 60");
    expect(authService).toContain("MAX_MFA_ATTEMPTS = 5");
    expect(authService).toContain("verifyTotp");
    expect(authService).toContain("hashPassword");

    const sessionService = read("apps/api/src/auth/session.service.ts");
    expect(sessionService).toContain('action: "auth.login"');
    expect(sessionService).toContain('action: "auth.logout"');
    expect(sessionService).toContain("revoked_at");
    expect(sessionService).toContain("resolveActor");

    const policy = read("apps/api/src/auth/policy.service.ts");
    expect(policy).toContain("hasPermission");
    expect(policy).toContain("canAssignRole");
    expect(policy).toContain('action: "rbac.denied"');

    const staff = read("apps/api/src/auth/staff.service.ts");
    expect(staff).toContain('action: "staff.invited"');
    expect(staff).toContain('action: "staff.role_changed"');

    const authController = read("apps/api/src/auth/auth.controller.ts");
    for (const route of [
      '@Post("login")',
      '@Post("mfa/verify")',
      '@Post("mfa/setup")',
      '@Post("mfa/enable")',
      '@Post("logout")',
      '@Post("invites/accept")',
      '@Get("invites/:token")',
    ]) {
      expect(authController, route).toContain(route);
    }
    expect(read("apps/api/src/auth/tenants.controller.ts")).toContain('@Controller("v1/tenants")');
    expect(read("apps/api/src/auth/venues.controller.ts")).toContain('@Controller("v1/venues")');
    expect(read("apps/api/src/auth/me.controller.ts")).toContain('@Controller("v1/me")');
    expect(read("apps/api/src/auth/auth.guard.ts")).toContain("readSessionCookie");

    const rootPackage = readJson<{ scripts: Record<string, string> }>("package.json");
    expect(rootPackage.scripts["test:auth"]).toContain("tests/integration/auth.test.mjs");
    expect(rootPackage.scripts["test:rls"]).toContain("tests/integration/rls.test.mjs");
    expect(existsSync(join(root, "tests/integration/auth.test.mjs"))).toBe(true);
    expect(existsSync(join(root, "tests/integration/rls.test.mjs"))).toBe(true);
  });

  it("ships the web login, MFA, venue picker, invite acceptance, and staff console", () => {
    for (const file of [
      "apps/web/src/middleware.ts",
      "apps/web/src/lib/session-cookies.ts",
      "apps/web/src/lib/session.ts",
      "apps/web/src/lib/api.ts",
      "apps/web/src/lib/api-route.ts",
      "apps/web/src/app/api/auth/login/route.ts",
      "apps/web/src/app/api/auth/mfa/verify/route.ts",
      "apps/web/src/app/api/auth/logout/route.ts",
      "apps/web/src/app/api/auth/invites/accept/route.ts",
      "apps/web/src/app/api/staff/invites/route.ts",
      "apps/web/src/app/api/staff/memberships/[membershipId]/role/route.ts",
      "apps/web/src/components/auth/login-form.tsx",
      "apps/web/src/components/auth/invite-form.tsx",
      "apps/web/src/components/staff/staff-manager.tsx",
      "apps/web/src/app/(auth)/invite/[token]/page.tsx",
      "apps/web/src/app/(manager)/settings/staff/page.tsx",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }

    const middleware = read("apps/web/src/middleware.ts");
    expect(middleware).toContain("sessionCookieName");
    expect(middleware).toContain("NextResponse.redirect");

    const loginForm = read("apps/web/src/components/auth/login-form.tsx");
    for (const contract of [
      'fetch("/api/auth/login"',
      'fetch("/api/auth/mfa/verify"',
      "challengeToken",
      "venueCookieString",
      'role="alert"',
      'autoComplete="one-time-code"',
      'autoComplete="current-password"',
    ]) {
      expect(loginForm, contract).toContain(contract);
    }

    const inviteForm = read("apps/web/src/components/auth/invite-form.tsx");
    expect(inviteForm).toContain('fetch("/api/auth/invites/accept"');
    expect(inviteForm).toContain("invitePasswordError");

    const staffManager = read("apps/web/src/components/staff/staff-manager.tsx");
    expect(staffManager).toContain('fetch("/api/staff/invites"');
    expect(staffManager).toContain("/api/staff/memberships/");
    expect(staffManager).toContain("canAssignOwner");

    expect(read("apps/web/src/app/(manager)/layout.tsx")).toContain("requireServerSession");
    const shell = read("apps/web/src/components/manager-shell.tsx");
    expect(shell).toContain("handleLogout");
    expect(shell).toContain('tAuth("logout")');
    expect(shell).toContain("venueName");
    expect(read("apps/web/src/app/(manager)/settings/staff/page.tsx")).toContain(
      "invite_edit_staff",
    );
    expect(read("apps/web/src/app/(manager)/settings/staff/page.tsx")).toContain("lockedTitle");
    expect(read("apps/web/src/app/(auth)/layout.tsx")).toContain("LocaleSwitcher");
    expect(read("apps/web/src/app/(auth)/layout.tsx")).toContain('tAuth("tagline")');
  });
});

interface WorkflowStep {
  uses?: string;
  run?: string;
  env?: Record<string, string>;
}

interface WorkflowJob {
  name?: string;
  needs?: string[];
  if?: string;
  runsOn?: string;
  environment?: string | { name?: string; url?: string };
  services?: Record<string, unknown>;
  env?: Record<string, string>;
  steps?: WorkflowStep[];
}

interface Workflow {
  on?: unknown;
  jobs: Record<string, WorkflowJob>;
}

function readWorkflow(relativePath: string): Workflow {
  return parseYaml(read(relativePath)) as Workflow;
}

function jobRuns(job: WorkflowJob): string {
  return (job.steps ?? [])
    .map((step) => step.run ?? "")
    .filter((value) => value.length > 0)
    .join("\n");
}

function requireJob(workflow: Workflow, jobId: string): WorkflowJob {
  const job = workflow.jobs[jobId];
  if (!job) {
    throw new Error(`Missing workflow job: ${jobId}`);
  }
  return job;
}

describe("STEP-006 CI/CD, observability, feature flags, and seed runner", () => {
  it("runs every required quality gate on PRs and deploys staging after main is green", () => {
    const ci = readWorkflow(".github/workflows/ci.yml");
    const triggers = ci.on as { pull_request?: unknown; push?: { branches?: string[] } };
    expect(triggers.pull_request).toBeDefined();
    expect(triggers.push?.branches).toContain("main");

    const expectedJobs: Record<string, string> = {
      lint: "pnpm lint",
      typecheck: "pnpm typecheck",
      unit: "pnpm test",
      integration: "pnpm test:db",
      e2e: "pnpm test:e2e",
      visual: "pnpm test:visual",
      build: "pnpm build",
    };
    for (const [jobId, command] of Object.entries(expectedJobs)) {
      const job = requireJob(ci, jobId);
      expect(jobRuns(job), jobId).toContain("pnpm install --frozen-lockfile");
      expect(jobRuns(job), jobId).toContain(command);
      expect(JSON.stringify(job.steps ?? []), jobId).toContain("actions/checkout@v4");
      expect(JSON.stringify(job.steps ?? []), jobId).toContain("pnpm/action-setup@v4");
      expect(JSON.stringify(job.steps ?? []), jobId).toContain("actions/setup-node@v4");
    }

    for (const serviceJob of ["integration", "e2e"]) {
      const services = ci.jobs[serviceJob]?.services ?? {};
      expect(Object.keys(services), serviceJob).toEqual(
        expect.arrayContaining(["postgres", "redis"]),
      );
      expect(JSON.stringify(services.postgres), serviceJob).toContain("postgres:16.16-alpine");
      expect(JSON.stringify(services.redis), serviceJob).toContain("redis:7.4.12-alpine");
    }
    expect(ci.jobs.e2e?.env?.VIF_E2E_BROWSER).toBe("default");
    expect(jobRuns(ci.jobs.e2e ?? {})).toContain(
      "pnpm exec playwright install --with-deps chromium",
    );
    expect(ci.jobs.visual?.env?.VIF_VISUAL_BROWSER).toBe("default");

    const deployStaging = requireJob(ci, "deploy-staging");
    const requiredChecks = Object.keys(expectedJobs);
    expect(deployStaging.needs).toEqual(expect.arrayContaining(requiredChecks));
    expect(deployStaging.if).toContain("refs/heads/main");
    expect(deployStaging.if).toContain("github.event_name == 'push'");
    expect(JSON.stringify(deployStaging.environment)).toContain("staging");
    expect(jobRuns(deployStaging)).toContain("node scripts/deploy.mjs staging");
    expect(JSON.stringify(deployStaging.steps ?? [])).toContain("secrets.FLY_API_TOKEN");

    const production = readWorkflow(".github/workflows/deploy-production.yml");
    const productionTrigger = production.on as { push?: { tags?: string[] } };
    expect(productionTrigger.push?.tags).toContain("v*");
    const productionJob = requireJob(production, "deploy-production");
    expect(JSON.stringify(productionJob.environment)).toContain("production");
    expect(jobRuns(productionJob)).toContain("node scripts/deploy.mjs production");

    const preview = readWorkflow(".github/workflows/preview.yml");
    expect((preview.on as { pull_request?: unknown }).pull_request).toBeDefined();
    const previewJob = requireJob(preview, "deploy-preview");
    expect(JSON.stringify(previewJob.environment)).toContain("preview");
    expect(jobRuns(previewJob)).toContain("node scripts/deploy.mjs preview --pr");

    const playwrightConfig = read("playwright.config.ts");
    expect(playwrightConfig).toContain("VIF_E2E_BROWSER");
    expect(playwrightConfig).toContain('"default"');
    expect(playwrightConfig).toContain("pnpm --filter api serve");
    expect(read("playwright.visual.config.ts")).toContain("VIF_VISUAL_BROWSER");
    expect(read("playwright.visual.config.ts")).toContain('"default"');
  });

  it("ships Fly.io staging/production/preview configs, container builds, and deploy scripts", async () => {
    const environments = await import("../deploy/environments.mjs");
    expect(Object.keys(environments.environments)).toEqual(["preview", "staging", "production"]);
    expect(environments.requiredStatusChecks).toEqual([
      "lint",
      "typecheck",
      "unit",
      "integration",
      "e2e",
      "visual",
      "build",
    ]);
    expect(environments.environments.staging?.apiUrl).toBe("https://staging.api.vif.app");
    expect(environments.environments.staging?.webUrl).toBe("https://staging.app.vif.app");
    expect(environments.environments.staging?.region).toBe("yyz");
    expect(environments.previewApps(42)).toMatchObject({
      apiApp: "vif-api-pr-42",
      webApp: "vif-web-pr-42",
      apiUrl: "https://vif-api-pr-42.fly.dev",
      webUrl: "https://vif-web-pr-42.fly.dev",
    });

    for (const file of [
      "infra/docker/api.Dockerfile",
      "infra/docker/web.Dockerfile",
      "infra/fly/api.staging.toml",
      "infra/fly/web.staging.toml",
      "infra/fly/api.production.toml",
      "infra/fly/web.production.toml",
      "deploy/environments.mjs",
      "scripts/deploy.mjs",
      ".dockerignore",
      "docs/ci-cd.md",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }

    const apiDocker = read("infra/docker/api.Dockerfile");
    expect(apiDocker).toContain("pnpm@9.15.9");
    expect(apiDocker).toContain('--filter "api..."');
    expect(apiDocker).toContain('CMD ["node", "apps/api/dist/main.js"]');
    const webDocker = read("infra/docker/web.Dockerfile");
    expect(webDocker).toContain("NEXT_PUBLIC_SENTRY_DSN");
    expect(webDocker).toContain("next");
    expect(webDocker).toContain("start");

    for (const environment of ["staging", "production"]) {
      const apiToml = read(`infra/fly/api.${environment}.toml`);
      expect(apiToml).toContain(`app = "vif-api-${environment}"`);
      expect(apiToml).toContain('primary_region = "yyz"');
      expect(apiToml).toContain('release_command = "node packages/db/dist/migrate-cli.js"');
      expect(apiToml).toContain('path = "/health"');
      const webToml = read(`infra/fly/web.${environment}.toml`);
      expect(webToml).toContain(`app = "vif-web-${environment}"`);
      expect(webToml).toContain('primary_region = "yyz"');
      expect(webToml).toContain('path = "/login"');
    }
    expect(read("infra/fly/api.production.toml")).toContain('VIF_ENV = "production"');

    const deployScript = read("scripts/deploy.mjs");
    for (const contract of [
      "--local",
      "--dry-run",
      "waitForHttp",
      "apiHealthCheck",
      "webLoginCheck",
      "http://127.0.0.1:",
      "db:migrate",
      "OBSERVABILITY_TEST_ROUTE",
      "VIF_API_URL",
      "pnpm.cmd",
      "FLY_API_TOKEN",
    ]) {
      expect(deployScript, contract).toContain(contract);
    }

    const rootPackage = readJson<{ scripts: Record<string, string> }>("package.json");
    expect(rootPackage.scripts["deploy:staging"]).toBe("node scripts/deploy.mjs staging");
    expect(rootPackage.scripts["deploy:staging:local"]).toBe(
      "node scripts/deploy.mjs staging --local",
    );
    expect(rootPackage.scripts["deploy:production"]).toBe("node scripts/deploy.mjs production");
    expect(rootPackage.scripts["deploy:preview"]).toBe("node scripts/deploy.mjs preview");
    expect(rootPackage.scripts["test:observability"]).toContain(
      "tests/integration/observability.test.mjs",
    );
  });

  it("wires pino logs, OpenTelemetry traces, and Sentry reporting for API and web", () => {
    const apiManifest = readJson<WorkspaceManifest>("apps/api/package.json");
    expect(apiManifest.dependencies).toMatchObject({
      "@opentelemetry/api": "1.10.0",
      "@opentelemetry/exporter-trace-otlp-http": "0.303.0",
      "@opentelemetry/resources": "3.2.0",
      "@opentelemetry/sdk-trace": "3.2.0",
      "@sentry/node": "11.28.0",
      pino: "10.4.0",
    });
    expect(apiManifest.scripts.serve).toContain("tsx src/main.ts");
    expect(apiManifest.scripts.serve).not.toContain("tsx watch");
    const webManifest = readJson<WorkspaceManifest>("apps/web/package.json");
    expect(webManifest.dependencies?.["@sentry/nextjs"]).toBe("11.28.0");

    for (const file of [
      "apps/api/src/observability/logger.ts",
      "apps/api/src/observability/telemetry.ts",
      "apps/api/src/observability/sentry.ts",
      "apps/api/src/observability/request-observability.ts",
      "apps/api/src/observability/observability.controller.ts",
      "apps/api/src/observability/observability.test.ts",
      "apps/web/src/instrumentation.ts",
      "apps/web/src/instrumentation-client.ts",
      "apps/web/src/lib/client-observability.ts",
      "tests/integration/observability.test.mjs",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }

    const logger = read("apps/api/src/observability/logger.ts");
    expect(logger).toContain("redact");
    expect(logger).toContain("[redacted]");
    expect(logger).toContain("sensitiveKeyPattern");
    expect(logger).toContain("PinoNestLogger");
    expect(logger).not.toContain("console.log");

    const telemetry = read("apps/api/src/observability/telemetry.ts");
    expect(telemetry).toContain("BatchSpanProcessor");
    expect(telemetry).toContain("OTLPTraceExporter");
    expect(telemetry).toContain('"service.name"');
    expect(telemetry).toContain("/v1/traces");
    expect(telemetry).toContain("TracerProvider");

    const sentry = read("apps/api/src/observability/sentry.ts");
    expect(sentry).toContain("Sentry.init");
    expect(sentry).toContain("beforeSend");
    expect(sentry).toContain("sanitizeSentryEvent");
    expect(sentry).toContain('scope.setTag("trace_id"');
    expect(sentry).toContain("userInfo: false");
    expect(sentry).toContain("tracesSampleRate: 0");

    const requestObs = read("apps/api/src/observability/request-observability.ts");
    for (const field of [
      "trace_id",
      "tenant_id",
      "venue_id",
      "user_id",
      "request.completed",
      "x-trace-id",
      "vif.tenant_id",
      "vif.user_id",
    ]) {
      expect(requestObs, field).toContain(field);
    }

    const app = read("apps/api/src/app.ts");
    expect(app).toContain("registerRequestObservability");
    expect(app).toContain("createErrorReporter");
    expect(app).toContain("createTelemetry");
    expect(app).toContain("telemetry.shutdown()");
    expect(app).toContain("errorReporter.flush");
    expect(read("apps/api/src/app.module.ts")).toContain("ObservabilityModule");
    expect(read("apps/api/src/observability/observability.controller.ts")).toContain(
      "VIF observability test error",
    );
    expect(read("apps/api/src/env.ts")).toContain("testRouteEnabled");
    expect(read("apps/api/src/env.ts")).toContain('environment !== "production"');
    expect(read("apps/api/src/problem.ts")).toContain("reportError");
    expect(read("apps/api/src/problem.ts")).toContain("request.failed");

    expect(read("apps/web/src/instrumentation.ts")).toContain("captureRequestError");
    expect(read("apps/web/src/instrumentation.ts")).toContain("NEXT_PUBLIC_SENTRY_DSN");
    expect(read("apps/web/src/instrumentation-client.ts")).toContain('import("@sentry/nextjs")');
    expect(read("apps/web/src/lib/client-observability.ts")).toContain("captureClientException");
    expect(read("apps/web/src/app/error.tsx")).toContain("captureClientException");
    expect(read("apps/web/src/app/global-error.tsx")).toContain("captureClientException");

    const envExample = read(".env.example");
    for (const key of [
      "VIF_ENV=development",
      "VIF_RELEASE=dev",
      "LOG_LEVEL=info",
      "OTEL_SERVICE_NAME=vif-api",
      "OTEL_EXPORTER_OTLP_ENDPOINT=",
      "OBSERVABILITY_TEST_ROUTE=0",
      "SENTRY_DSN=",
      "NEXT_PUBLIC_SENTRY_DSN=",
    ]) {
      expect(envExample, key).toContain(key);
    }

    const docs = read("docs/ci-cd.md");
    for (const heading of [
      "## 1. Continuous integration",
      "## 2. Environments and deployment",
      "## 3. Observability",
      "## 4. Feature flags",
      "## 5. Seed runner scaffold",
    ]) {
      expect(docs, heading).toContain(heading);
    }
  });

  it("adds RLS-protected feature flags and a versioned seed runner wired to db:seed", () => {
    const schema = read("packages/db/src/schema.ts");
    expect(schema).toMatch(/pgTable\(\s*"feature_flag"/);
    expect(schema).toContain("featureFlag");

    const migration = read("packages/db/migrations/0002_feature_flags.sql");
    expect(migration).toContain('ALTER TABLE "feature_flag" ENABLE ROW LEVEL SECURITY');
    expect(migration).toContain('ALTER TABLE "feature_flag" FORCE ROW LEVEL SECURITY');
    expect(migration).toContain('CREATE POLICY "feature_flag_tenant_isolation"');
    expect(migration).toContain(
      'GRANT SELECT, INSERT, UPDATE, DELETE ON "feature_flag" TO vif_app',
    );
    expect(migration).toContain("current_setting('app.tenant_id', true)");

    for (const file of [
      "apps/api/src/feature-flags/feature-flags.service.ts",
      "apps/api/src/feature-flags/feature-flags.controller.ts",
      "apps/api/src/feature-flags/feature-flags.module.ts",
      "packages/db/src/seed-feature-flags.ts",
      "tests/integration/feature-flags.test.mjs",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }
    expect(read("apps/api/src/feature-flags/feature-flags.service.ts")).toContain("rules?.venues");
    expect(read("apps/api/src/feature-flags/feature-flags.controller.ts")).toContain(
      "assertVenueAccess",
    );
    expect(read("apps/api/src/feature-flags/feature-flags.controller.ts")).toContain(
      ":venueId/feature-flags",
    );
    expect(read("apps/api/src/app.module.ts")).toContain("FeatureFlagsModule");

    const flagsSeed = read("packages/db/src/seed-feature-flags.ts");
    for (const key of [
      "training_mode",
      "public_booking",
      "moneris_direct",
      "google_reserve",
      "delivery",
      "ven_maison_orme_training",
    ]) {
      expect(flagsSeed, key).toContain(key);
    }

    const seed = read("packages/db/src/seed.ts");
    for (const contract of [
      "runSeedBatches",
      "defaultSeedBatches",
      "checksum changed",
      'status: "applied"',
      'status: "skipped"',
      "printSeedOutput",
      "local.baseline",
    ]) {
      expect(seed, contract).toContain(contract);
    }
    expect(read("packages/db/src/seed-cli.ts")).toContain("runSeedBatches");
    expect(read("packages/db/src/seed-cli.ts")).toContain("printSeedOutput");
    expect(read("packages/db/src/reset-cli.ts")).toContain("runSeedBatches");
    expect(read("packages/db/src/seed-auth.ts")).toContain("authFixturesBatch");
    expect(read("packages/db/src/seed.ts")).toContain("featureFlagsBatch");
    expect(read("packages/db/src/seed.ts")).not.toContain("credentials (printed once");
  });
});

describe("STEP-007 core schema, repositories, and Maison Orme seed", () => {
  const tenantTables = [
    "tenant",
    "venue",
    "legal_entity",
    "app_user",
    "membership",
    "invite",
    "auth_session",
    "feature_flag",
    "floor",
    "section",
    "table",
    "table_join",
    "table_session",
    "table_state_event",
    "reservation",
    "waitlist_entry",
    "guest",
    "guest_consent",
    "guest_tag",
    "guest_allergy",
    "menu",
    "category",
    "menu_item",
    "modifier_group",
    "modifier_option",
    "order",
    "order_item",
    "order_item_modifier",
    "check",
    "check_split",
    "payment",
    "discount",
    "void_log",
    "kds_ticket",
    "kds_ticket_item",
    "station",
    "item_86",
    "shift",
    "section_assignment",
    "integration_connection",
    "external_order",
    "sync_outbox",
    "sync_conflict",
    "fiscal_document",
    "audit_event",
    "notification",
  ];

  it("defines every MVP entity with Drizzle tables, FKs, indexes, and check constraints", () => {
    const schema = read("packages/db/src/schema.ts");
    const declaredTables = new Set(
      [...schema.matchAll(/pgTable\(\s*"([a-z0-9_]+)"/g)].map((match) => match[1]),
    );
    for (const table of tenantTables) {
      expect(declaredTables.has(table), `missing pgTable(${table})`).toBe(true);
    }
    expect(schema).toContain("table_session_one_open_per_table_idx");
    expect(schema).toContain(".where(sql`status = 'open'`)");
    expect(schema).toContain("pgCheck");
    expect(schema).toContain('"check_total_formula"');
    expect(schema).toContain('"check_tax_split"');
    expect(schema).toContain('"check_amounts_non_negative"');
    expect(schema).toContain("primaryKey");
    expect(schema).toContain("uniqueIndex");
    expect(schema).toContain("index(");
    expect(schema).toContain("AnyPgColumn");
    expect(schema).not.toMatch(/\b(numeric|real|doublePrecision)\(/);
    expect(schema).toMatch(/integer\("[a-z_]+_cents"\)/);
    expect(schema).toMatch(/timestamp\("[a-z_]+", \{ withTimezone: true, mode: "date" \}\)/);

    const migration = read("packages/db/migrations/0003_core_schema.sql");
    expect(migration).toContain('CREATE TABLE "fiscal_document"');
    expect(migration).toContain(
      'CREATE UNIQUE INDEX "table_session_one_open_per_table_idx" ON "table_session" USING btree ("table_id") WHERE status = \'open\'',
    );
    expect(migration).toContain('CONSTRAINT "check_total_formula" CHECK');
    expect(migration).toContain('CONSTRAINT "check_tax_split" CHECK');
    expect(migration).toContain("FOREIGN KEY");
    expect(migration).toContain("CREATE INDEX");
    const journal = readJson<{ entries: Array<{ tag: string }> }>(
      "packages/db/migrations/meta/_journal.json",
    );
    expect(journal.entries.map((entry) => entry.tag)).toEqual(
      expect.arrayContaining([
        "0000_baseline",
        "0001_auth_tenancy_rbac",
        "0002_feature_flags",
        "0003_core_schema",
      ]),
    );
  });

  it("enables and forces tenant RLS on all core tables and keeps fiscal_document append-only", () => {
    const migration = read("packages/db/migrations/0003_core_schema.sql");
    const newTables = tenantTables.filter(
      (table) =>
        ![
          "tenant",
          "venue",
          "app_user",
          "membership",
          "invite",
          "auth_session",
          "audit_event",
          "feature_flag",
        ].includes(table),
    );
    for (const table of newTables) {
      expect(migration, `${table} create`).toContain(`CREATE TABLE "${table}"`);
      expect(migration, `${table} enable RLS`).toContain(
        `ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY`,
      );
      expect(migration, `${table} force RLS`).toContain(
        `ALTER TABLE "${table}" FORCE ROW LEVEL SECURITY`,
      );
      expect(migration, `${table} policy`).toContain(
        `CREATE POLICY "${table}_tenant_isolation" ON "${table}"`,
      );
      expect(migration, `${table} tenant setting`).toContain(
        `USING ("tenant_id" = current_setting('app.tenant_id', true))`,
      );
      expect(migration, `${table} grant`).toContain(
        table === "fiscal_document"
          ? `GRANT SELECT, INSERT ON "fiscal_document" TO vif_app`
          : `GRANT SELECT, INSERT, UPDATE, DELETE ON "${table}" TO vif_app`,
      );
    }
    expect(migration).not.toContain('UPDATE ON "fiscal_document"');
    expect(migration).not.toContain('DELETE ON "fiscal_document"');
    const schema = read("packages/db/src/schema.ts");
    expect(schema).toContain('"fiscal_document"');
    expect(schema).toContain('"original_document_id"');
  });

  it("ships the repository layer with money, split, session, check, and guest helpers", () => {
    for (const file of [
      "packages/db/src/repositories/errors.ts",
      "packages/db/src/repositories/floors.ts",
      "packages/db/src/repositories/sessions.ts",
      "packages/db/src/repositories/checks.ts",
      "packages/db/src/repositories/guests.ts",
      "packages/db/src/repositories/index.ts",
      "tests/integration/schema.test.mjs",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }
    const index = read("packages/db/src/index.ts");
    expect(index).toContain('export * from "./repositories/index.js"');
    expect(index).toContain('export * from "./seed-maison-orme.js"');

    const errors = read("packages/db/src/repositories/errors.ts");
    for (const name of [
      "RepositoryError",
      "SessionAlreadyOpenError",
      "CheckAlreadyClosedError",
      "CheckNotFoundError",
      "PaymentBalanceError",
    ]) {
      expect(errors, name).toContain(name);
    }
    const checks = read("packages/db/src/repositories/checks.ts");
    for (const contract of [
      "GST_RATE = 0.05",
      "QST_RATE = 0.09975",
      "calculateCheckTotals",
      "allocateSplit",
      "createOrderWithCheck",
      "recalculateCheckTotals",
      "recordPayment",
      "sumCheckPayments",
      "closeCheck",
      "PaymentBalanceError",
      "for update",
    ]) {
      expect(checks, contract).toContain(contract);
    }
    const sessions = read("packages/db/src/repositories/sessions.ts");
    for (const contract of [
      "openTableSession",
      "closeTableSession",
      "listOpenSessions",
      "table_session_one_open_per_table_idx",
      "SessionAlreadyOpenError",
    ]) {
      expect(sessions, contract).toContain(contract);
    }
    expect(read("packages/db/src/repositories/floors.ts")).toContain("listPublishedFloors");
    expect(read("packages/db/src/repositories/floors.ts")).toContain("getFloorLayout");
    expect(read("packages/db/src/repositories/guests.ts")).toContain("searchGuests");
    expect(read("packages/db/src/repositories/guests.ts")).toContain("name_normalized");
  });

  it("runs the deterministic Maison Orme dataset through the seeded versioned runner", () => {
    for (const file of [
      "packages/db/src/seed-maison-orme.ts",
      "packages/db/src/seed-maison-orme-data.ts",
      "tests/integration/seed-dataset.test.mjs",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }
    const data = read("packages/db/src/seed-maison-orme-data.ts");
    expect(data).toContain("MAISON-ORME-2026");
    expect(data).toContain("mulberry32");
    expect(data).not.toContain("Math.random");
    for (const contract of [
      "generateWineLabels",
      "buildVenueConfig",
      "localDateTime",
      "NAMED_GUESTS",
      "MODIFIER_GROUPS_BY_ITEM",
    ]) {
      expect(data, contract).toContain(contract);
    }
    expect(data).toContain("zone");
    expect(data).toContain("America/Toronto");
    expect(data).toContain("Salle");
    expect(data).toContain("Terrasse");
    expect(data).toContain("D16");

    const seed = read("packages/db/src/seed-maison-orme.ts");
    expect(seed).toContain('MAISON_ORME_SEED_KEY = "maison-orme.dataset"');
    expect(seed).toContain("seedMaisonOrmeDataset");
    expect(seed).toContain("maisonOrmeBatch");
    expect(seed).toContain("calculateCheckTotals");
    expect(seed).toContain("allocateSplit");
    expect(seed).toContain("on conflict do nothing");
    expect(seed).toContain("ven_maison_orme_training");
    expect(seed).toContain("fiscal_document");
    expect(seed).toContain("vault://local-sandbox/");
    expect(seed).not.toContain("Math.random");
    expect(seed).not.toMatch(/admin123|password\s*[:=]\s*["'][^"']+["']/i);

    const runner = read("packages/db/src/seed.ts");
    expect(runner).toContain("maisonOrmeBatch");
    expect(runner.indexOf("maisonOrmeBatch")).toBeGreaterThan(runner.indexOf("featureFlagsBatch"));
    expect(runner).toContain("baselineBatch");
    expect(runner).toContain("authFixturesBatch");
  });
});

describe("STEP-008 floor plan editor", () => {
  it("adds the floor object overlay column and floor API with validation, immutability, and RLS context", () => {
    const schema = read("packages/db/src/schema.ts");
    expect(schema).toContain('jsonb("objects")');
    const migration = read("packages/db/migrations/0004_floor_plan_objects.sql");
    expect(migration).toContain('ALTER TABLE "floor" ADD COLUMN "objects" jsonb');
    expect(migration).toContain("DEFAULT '[]'::jsonb NOT NULL");

    for (const file of [
      "apps/api/src/floors/floor-plan.ts",
      "apps/api/src/floors/floors.service.ts",
      "apps/api/src/floors/floors.controller.ts",
      "apps/api/src/floors/floors.module.ts",
      "apps/api/src/floors/floor-events.service.ts",
      "tests/integration/floor-plan.test.mjs",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }
    expect(read("apps/api/src/app.module.ts")).toContain("FloorsModule");
    const controller = read("apps/api/src/floors/floors.controller.ts");
    for (const contract of [
      '@Controller("v1/venues")',
      '@Get(":venueId/floors")',
      '@Post(":venueId/floors")',
      '@Put(":venueId/floors/:floorId")',
      '@Post(":venueId/floors/:floorId/publish")',
      '@Delete(":venueId/floors/:floorId")',
      ":venueId/floors/events",
      "text/event-stream",
      "floor.published",
    ]) {
      expect(controller, contract).toContain(contract);
    }
    const service = read("apps/api/src/floors/floors.service.ts");
    for (const contract of [
      "edit_publish_floor_plan",
      "withAppContext",
      "assertVenueAccess",
      'action: "floor.created"',
      'action: "floor.draft_saved"',
      'action: "floor.published"',
      'action: "floor.deleted"',
      "Published floor versions are immutable",
      "status = 'draft'",
      "status = 'published'",
      "publishFloor",
      "this.events.publish",
      "validateFloorLayout",
      "for update",
    ]) {
      expect(service, contract).toContain(contract);
    }
    const plan = read("apps/api/src/floors/floor-plan.ts");
    for (const contract of [
      "JOIN_ADJACENCY_THRESHOLD_PX",
      "overlapping_tables",
      "duplicate_label",
      "zero_seats",
      "outside_floor_bounds",
      "non_adjacent_join",
      "duplicate_join",
      "summarizeFloor",
      "normalizeRotation",
      "floorCreateSchema",
      "floorSaveSchema",
    ]) {
      expect(plan, contract).toContain(contract);
    }
  });

  it("ships the Konva floor editor model, canvas, inspector, preview, and full-screen route", () => {
    const manifest = readJson<WorkspaceManifest>("apps/web/package.json");
    expect(manifest.dependencies).toMatchObject({
      konva: "10.14.0",
      "react-konva": "19.2.7",
    });
    expect(manifest.devDependencies?.vitest).toBe("5.1.2");
    expect(manifest.scripts.test).toContain("vitest run");

    for (const file of [
      "apps/web/src/features/floor-plan/model.ts",
      "apps/web/src/features/floor-plan/types.ts",
      "apps/web/src/features/floor-plan/model.test.ts",
      "apps/web/src/components/floor-plan/floor-canvas.tsx",
      "apps/web/src/components/floor-plan/floor-canvas-loader.tsx",
      "apps/web/src/components/floor-plan/floor-plan-editor.tsx",
      "apps/web/src/components/floor-plan/floor-inspector.tsx",
      "apps/web/src/components/floor-plan/floor-palette.tsx",
      "apps/web/src/components/floor-plan/floor-preview.tsx",
      "apps/web/src/components/floor-plan/floor-history-dialog.tsx",
      "apps/web/src/components/floor-plan/floor-publish-dialog.tsx",
      "apps/web/src/components/floor-plan/new-floor-dialog.tsx",
      "apps/web/vitest.config.ts",
      "tests/e2e/floor-plan.spec.ts",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }

    const model = read("apps/web/src/features/floor-plan/model.ts");
    for (const contract of [
      "GRID_SIZE = 8",
      "SNAP_SIZE = 8",
      "UNDO_LIMIT = 50",
      "JOIN_ADJACENCY_THRESHOLD_PX = 64",
      "snapValue",
      "tableBounds",
      "validateFloorLayout",
      "pushHistory",
      "undoHistory",
      "redoHistory",
      "alignTables",
      "distributeTables",
      "addJoinToLayout",
      "computeSectionBounds",
      "toFloorSavePayload",
      "latestPublishedLayouts",
      "activeLayoutForRoom",
    ]) {
      expect(model, contract).toContain(contract);
    }

    const canvas = read("apps/web/src/components/floor-plan/floor-canvas.tsx");
    for (const contract of [
      'from "react-konva"',
      "Stage",
      "Layer",
      "Transformer",
      "Ellipse",
      "onDragMove",
      "onTransformEnd",
      "snapValue",
      "dash={[6 / zoom, 4 / zoom]}",
      "pointerWorld",
      "handleBackgroundDown",
      "zoomBy",
      "floor-background",
    ]) {
      expect(canvas, contract).toContain(contract);
    }

    const editor = read("apps/web/src/components/floor-plan/floor-plan-editor.tsx");
    for (const contract of [
      "FloorCanvasLoader",
      "FloorPalette",
      "FloorInspector",
      "FloorPreview",
      "FloorHistoryDialog",
      "FloorPublishDialog",
      "NewFloorDialog",
      "handleTableDragStart",
      "handleTableTransform",
      "handleUndo",
      "handleRedo",
      "handleConfirmDelete",
      "handlePublishConfirm",
      "handleRestoreVersion",
      "isDraftStatus",
      "handleMarqueeSelect",
      "event.metaKey",
      "event.shiftKey",
      "ArrowDown",
      "Delete",
      "publishServerErrors",
    ]) {
      expect(editor, contract).toContain(contract);
    }

    const preview = read("apps/web/src/components/floor-plan/floor-preview.tsx");
    expect(preview).toContain("useVenueRealtime");
    expect(preview).toContain("floor.published");
    expect(preview).toContain("FloorCanvasLoader");
    expect(preview).toContain("latestPublishedLayouts");
    expect(preview).toContain("floor-presence");

    const page = read("apps/web/src/app/(manager)/floor/page.tsx");
    expect(page).toContain("FloorPlanEditor");
    expect(page).toContain("edit_publish_floor_plan");
    expect(page).toContain("includeDrafts=1");
    expect(page).toContain("lockedTitle");
    expect(page).not.toContain("PlaceholderPage");

    const shell = read("apps/web/src/components/manager-shell.tsx");
    expect(shell).toContain("isFullScreenRoute");
    expect(shell).toContain('pathname === "/floor"');

    for (const file of [
      "apps/web/src/app/api/venues/[venueId]/floors/route.ts",
      "apps/web/src/app/api/venues/[venueId]/floors/[floorId]/route.ts",
      "apps/web/src/app/api/venues/[venueId]/floors/[floorId]/publish/route.ts",
      "apps/web/src/app/api/venues/[venueId]/floors/events/route.ts",
      "apps/web/src/lib/floor-proxy.ts",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }

    const fr = read("packages/i18n/src/messages/fr-CA.ts");
    const en = read("packages/i18n/src/messages/en-CA.ts");
    for (const key of [
      "paletteRectangle",
      "paletteRound",
      "paletteBooth",
      "paletteBarSeat",
      "paletteWall",
      "paletteSection",
      "paletteLabel",
      "paletteJoin",
      "publishWarning",
      "errorOverlap",
      "sectionDeleteBlocked",
      "previewTitle",
    ]) {
      expect(fr, `fr ${key}`).toContain(`${key}:`);
      expect(en, `en ${key}`).toContain(`${key}:`);
    }
  });
});

describe("STEP-009 host board", () => {
  it("adds the host board API with seating/transfer/merge/block transactions, audit, validation, and auth context", () => {
    for (const file of [
      "apps/api/src/host-board/host-board.ts",
      "apps/api/src/host-board/host-board.service.ts",
      "apps/api/src/host-board/host-board.controller.ts",
      "apps/api/src/host-board/host-board.module.ts",
      "apps/api/src/host-board/host-board-events.service.ts",
      "apps/api/src/cors.ts",
      "tests/integration/host-board.test.mjs",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }
    expect(read("apps/api/src/app.module.ts")).toContain("HostBoardModule");
    expect(read("apps/api/src/app.ts")).toContain("registerCors");
    expect(read("apps/api/src/floors/floors.module.ts")).toContain("exports: [FloorsService]");
    expect(read("apps/api/src/cors.ts")).toContain("VIF_CORS_ORIGINS");
    expect(read("apps/api/src/cors.ts")).toContain("LOCAL_ORIGIN");
    expect(read("apps/api/src/cors.ts")).toContain("access-control-allow-origin");

    const controller = read("apps/api/src/host-board/host-board.controller.ts");
    for (const contract of [
      '@Controller("v1/venues")',
      '@Get(":venueId/host-board")',
      '@Get(":venueId/host-board/events")',
      '@Post(":venueId/host-board/seat")',
      '@Post(":venueId/host-board/transfer")',
      '@Post(":venueId/host-board/merge")',
      '@Post(":venueId/host-board/block")',
      "host_board.updated",
      "text/event-stream",
      "corsHeadersForOrigin",
    ]) {
      expect(controller, contract).toContain(contract);
    }

    const service = read("apps/api/src/host-board/host-board.service.ts");
    for (const contract of [
      "assertVenueAccess",
      'assert(actor, "view_host_board"',
      'assert(actor, "seat_transfer_merge_tables"',
      "withAppContext",
      "for update",
      'action: "table.session.opened"',
      'action: "table.session.transferred"',
      'action: "table.session.merged"',
      'action: "table.blocked"',
      'action: "table.unblocked"',
      "session_already_open",
      "table_$" + "{state}",
      "merge_payments_exist",
      "merge_check_split",
      "merge_check_closed",
      "recalculateCheckTotals",
      "createOrderWithCheck",
      "openTableSession",
      "table_state_event",
      "logStateEvent",
      "serviceWindow",
      "sectionBalances",
      "timerSnapshot",
      "waitlist_entry",
      "blockReason",
    ]) {
      expect(service, contract).toContain(contract);
    }

    const contracts = read("apps/api/src/host-board/host-board.ts");
    for (const contract of [
      "TIMER_WARNING_RATIO = 0.8",
      "TIMER_CRITICAL_RATIO = 1",
      "DEFAULT_TURN_MIN = 105",
      "timerToneAt",
      "timerSnapshot",
      "seatPartySchema",
      "transferTableSchema",
      "mergeTablesSchema",
      "blockTableSchema",
      "hostBoardQuerySchema",
      "HostBoardSnapshot",
      "HostBoardSectionBalance",
      "isValidServiceDate",
      "initialsForName",
    ]) {
      expect(contracts, contract).toContain(contract);
    }
  });

  it("ships the iPad host board model, optimistic reconciliation, live rails, timer/state tiles, and device auth", () => {
    const manifest = readJson<WorkspaceManifest>("apps/tablet/package.json");
    expect(manifest.scripts.test).toContain("vitest run");
    expect(manifest.scripts.web).toContain("expo start --web --port 8081");
    expect(manifest.devDependencies?.vitest).toBe("5.1.2");
    expect(existsSync(join(root, "apps/tablet/vitest.config.ts"))).toBe(true);

    for (const file of [
      "apps/tablet/src/features/host/types.ts",
      "apps/tablet/src/features/host/model.ts",
      "apps/tablet/src/features/host/model.test.ts",
      "apps/tablet/src/features/host/api.ts",
      "apps/tablet/src/features/host/use-host-board.ts",
      "apps/tablet/src/providers/auth-provider.tsx",
      "apps/tablet/src/components/host/primitives.tsx",
      "apps/tablet/src/components/host/table-tile.tsx",
      "apps/tablet/src/components/host/host-floor-canvas.tsx",
      "apps/tablet/src/components/host/host-rails.tsx",
      "apps/tablet/src/components/host/host-context-panel.tsx",
      "apps/tablet/src/components/host/host-sheets.tsx",
      "apps/tablet/src/components/host/host-sign-in.tsx",
      "apps/tablet/src/components/host/host-skeleton.tsx",
      "tests/e2e/host-board.spec.ts",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }

    const model = read("apps/tablet/src/features/host/model.ts");
    for (const contract of [
      "TIMER_WARNING_RATIO = 0.8",
      "TIMER_CRITICAL_RATIO = 1",
      "timerToneAt",
      "liveTimer",
      "elapsedSecondsSince",
      "formatElapsedCompact",
      "waitlistElapsedSeconds",
      "isWaitlistOverdue",
      "sortWaitlist",
      "groupReservationSlots",
      "applyOptimisticSeat",
      "applyOptimisticTransfer",
      "applyOptimisticMerge",
      "applyOptimisticBlock",
      "liveSnapshotTimers",
      "cloneBoard",
    ]) {
      expect(model, contract).toContain(contract);
    }

    const hook = read("apps/tablet/src/features/host/use-host-board.ts");
    for (const contract of [
      "useHostBoard",
      "refreshSnapshot",
      "performSeat",
      "performTransfer",
      "performMerge",
      "performBlock",
      "connectVenueRealtime",
      "host_board.updated",
      "realtime.replay",
      "presence.updated",
      "lastEventId",
      "10_000",
      "applyOptimisticSeat",
      "applyOptimisticTransfer",
      "applyOptimisticMerge",
      "applyOptimisticBlock",
      "setSyncState",
    ]) {
      expect(hook, contract).toContain(contract);
    }

    const tile = read("apps/tablet/src/components/host/table-tile.tsx");
    for (const contract of [
      "fontSize: 13",
      "borderWidth: selected ? 2 : 1.5",
      "timerSoon",
      "timerOver",
      "coverDot",
      "8+",
      "accessibilityLabel={ariaLabel}",
      "host.tableAria",
    ]) {
      expect(tile, contract).toContain(contract);
    }

    const sheets = read("apps/tablet/src/components/host/host-sheets.tsx");
    for (const contract of [
      "SeatSheet",
      "TransferSheet",
      "MergeSheet",
      "BlockSheet",
      "host.seatTitle",
      "host.transferTitle",
      "host.mergeTitle",
      "host.blockTitle",
      "host.unblockTitle",
      "trimmed.length >= 3",
      "onBlock",
      "mapHostError",
    ]) {
      expect(sheets, contract).toContain(contract);
    }

    const rails = read("apps/tablet/src/components/host/host-rails.tsx");
    for (const contract of [
      "ReservationsRail",
      "WaitlistRail",
      "groupReservationSlots",
      "sortWaitlist",
      "host.reservationRowAria",
      "host.waitlistRowAria",
      "host.waitlistQuote",
      "host.waitlistOverdue",
    ]) {
      expect(rails, contract).toContain(contract);
    }

    const index = read("apps/tablet/src/app/(tabs)/index.tsx");
    for (const contract of [
      "HostBoardView",
      "HostFloorCanvas",
      "HostContextPanel",
      "HostSheets",
      "ReservationsRail",
      "WaitlistRail",
      "RoomRibbon",
      "HostSignIn",
      "useHostBoard",
      "hostRailReservations",
      "hostRailWaitlist",
      "host.primarySeatFor",
      "host.primaryTransferFor",
      "offlineBanner",
    ]) {
      expect(index, contract).toContain(contract);
    }

    const ribbon = read("apps/tablet/src/components/room-ribbon.tsx");
    for (const contract of [
      "pacingStrip",
      "pacingCell",
      "reservationBlock",
      "ribbonCollapse",
      "ribbonExpand",
      "ribbonBlockAria",
      "toneColor",
    ]) {
      expect(ribbon, contract).toContain(contract);
    }

    const e2e = read("tests/e2e/host-board.spec.ts");
    for (const contract of [
      "1194",
      "834",
      "table.session.opened",
      "table.session.transferred",
      "table.session.merged",
      "table.blocked",
      "optimistically",
      "under one second",
      "toHaveCount(16)",
    ]) {
      expect(e2e, contract).toContain(contract);
    }

    const playwright = read("playwright.config.ts");
    expect(playwright).toContain("pnpm --filter tablet web");
    expect(playwright).toContain("http://localhost:8081");
    expect(playwright).toContain("EXPO_PUBLIC_API_URL");
  });

  it("keeps host copy in both FR and EN catalogs", () => {
    const fr = read("packages/i18n/src/messages/fr-CA.ts");
    const en = read("packages/i18n/src/messages/en-CA.ts");
    for (const key of [
      "stateAvailable",
      "stateReserved",
      "stateSeated",
      "stateOrdering",
      "stateCoursed",
      "stateBill",
      "statePaid",
      "stateDirty",
      "stateCleaning",
      "stateBlocked",
      "actionSeat",
      "actionTransfer",
      "actionMerge",
      "actionBlock",
      "actionUnblock",
      "seatTitle",
      "transferTitle",
      "mergeTitle",
      "blockTitle",
      "waitlistOverdue",
      "waitlistQuote",
      "ribbonLabel",
      "errorTableDirty",
      "errorMergeSplit",
      "blockReasonRequired",
      "offlineBanner",
      "today",
      "tableAria",
    ]) {
      expect(fr, `fr ${key}`).toContain(`${key}:`);
      expect(en, `en ${key}`).toContain(`${key}:`);
    }
    expect(fr).toContain('syncing: "Synchronisation"');
    expect(en).toContain('syncing: "Syncing"');
  });
});

describe("STEP-010 reservation engine", () => {
  it("ships the reservation API, public booking page, manager book, and host actions", () => {
    for (const file of [
      "apps/api/src/reservations/reservations.ts",
      "apps/api/src/reservations/reservations.service.ts",
      "apps/api/src/reservations/reservations.controller.ts",
      "apps/api/src/reservations/public-reservations.controller.ts",
      "apps/api/src/reservations/notifications.service.ts",
      "apps/api/src/reservations/public-rate-limit.service.ts",
      "apps/api/src/reservations/reservations.module.ts",
      "apps/web/src/components/booking/public-booking.tsx",
      "apps/web/src/components/booking/public-manage.tsx",
      "apps/web/src/components/reservations/reservation-book.tsx",
      "apps/web/src/app/(public)/book/[slug]/page.tsx",
      "apps/web/src/app/(public)/book/[slug]/manage/[code]/page.tsx",
      "packages/db/migrations/0005_reservation_engine.sql",
      "tests/integration/reservations.test.mjs",
      "tests/e2e/booking.spec.ts",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }
    expect(read("apps/api/src/app.module.ts")).toContain("ReservationsModule");
    expect(read("apps/web/src/middleware.ts")).toContain('"/book"');
    const schema = read("packages/db/src/schema.ts");
    for (const contract of [
      "reservationPacingRule",
      "reservation_venue_public_code_idx",
      "venue_slug_unique_idx",
      "manage_token_hash",
      "actual_wait_min",
      "called_at",
      "service_charge_bps",
      "no_show_at",
    ]) {
      expect(schema, contract).toContain(contract);
    }
    const controller = read("apps/api/src/reservations/reservations.controller.ts");
    for (const contract of [
      '@Get(":venueId/reservations")',
      '@Post(":venueId/reservations")',
      '@Patch(":venueId/reservations/:id")',
      '@Post(":venueId/reservations/:id/seat")',
      '@Post(":venueId/reservations/:id/no-show")',
      '@Get(":venueId/waitlist")',
      '@Post(":venueId/waitlist")',
      '@Post(":venueId/waitlist/:id/seat")',
      '@Post(":venueId/waitlist/:id/call")',
      "reminders/run",
    ]) {
      expect(controller, contract).toContain(contract);
    }
    const publicController = read("apps/api/src/reservations/public-reservations.controller.ts");
    for (const contract of [
      '@Controller("v1/public/venues")',
      '@Get(":slug")',
      '@Get(":slug/availability")',
      '@Post(":slug/reservations")',
      "rate_limited",
    ]) {
      expect(publicController, contract).toContain(contract);
    }
    const service = read("apps/api/src/reservations/reservations.service.ts");
    for (const contract of [
      "computeReservationAvailability",
      "computeWaitQuote",
      "computeWaitlistSuggestions",
      "canMarkNoShow",
      "canUndoNoShow",
      "pg_advisory_xact_lock",
      "LARGE_PARTY_MIN",
      "LARGE_PARTY_SERVICE_CHARGE_BPS",
      "reservation.no_show",
      "reservation.moved",
      "waitlist.called",
      "duplicateGuest",
      "manageTokenHash",
    ]) {
      expect(service, contract).toContain(contract);
    }
    const hostService = read("apps/api/src/host-board/host-board.service.ts");
    for (const contract of ["reservation.seated", "waitlist.seated", "actualWaitMin"]) {
      expect(hostService, contract).toContain(contract);
    }
    const booking = read("apps/web/src/components/booking/public-booking.tsx");
    for (const contract of [
      "createTranslator",
      "policyAccepted",
      "reminderConsent",
      "timeGridLabel",
      "waitlistJoin",
      "summaryRailLabel",
      "min-h-11",
      "min-h-12",
    ]) {
      expect(booking, contract).toContain(contract);
    }
    const book = read("apps/web/src/components/reservations/reservation-book.tsx");
    for (const contract of [
      "handleTimelineDrop",
      "data-reservation-id",
      "data-table-id",
      "moveDialogTitle",
      "noShowConfirm",
      "waitlistSuggestBody",
      "Dialog",
    ]) {
      expect(book, contract).toContain(contract);
    }
  });

  it("keeps reservation and booking copy in both FR and EN catalogs", () => {
    const fr = read("packages/i18n/src/messages/fr-CA.ts");
    const en = read("packages/i18n/src/messages/en-CA.ts");
    for (const key of [
      "confirmationSubject",
      "reminderSubject",
      "waitlistReadySubject",
      "heroTitle",
      "policyAckLabel",
      "manageCancelButton",
      "newReservation",
      "moveDialogTitle",
      "waitlistSuggestBody",
      "noShowConfirm",
      "resStatusPending",
    ]) {
      expect(fr, `fr ${key}`).toContain(`${key}:`);
      expect(en, `en ${key}`).toContain(`${key}:`);
    }
  });
});

describe("STEP-011 guest CRM", () => {
  it("ships the guest CRM API, schema migration, manager UI, merge flow, and tests", () => {
    for (const file of [
      "apps/api/src/guests/guests.ts",
      "apps/api/src/guests/guests.service.ts",
      "apps/api/src/guests/guests.controller.ts",
      "apps/api/src/guests/public-exports.controller.ts",
      "apps/api/src/guests/guests.module.ts",
      "apps/web/src/components/guests/guest-card.tsx",
      "apps/web/src/components/guests/guest-crm.tsx",
      "apps/web/src/components/guests/guest-hud.tsx",
      "apps/web/src/features/guests/types.ts",
      "apps/web/src/app/(manager)/guests/page.tsx",
      "apps/web/src/app/api/venues/[venueId]/guests/route.ts",
      "apps/web/src/app/api/venues/[venueId]/guests/duplicates/route.ts",
      "apps/web/src/app/api/venues/[venueId]/guests/[id]/route.ts",
      "apps/web/src/app/api/venues/[venueId]/guests/[id]/consent/route.ts",
      "apps/web/src/app/api/venues/[venueId]/guests/[id]/merge/route.ts",
      "apps/web/src/app/api/venues/[venueId]/guests/[id]/export/route.ts",
      "apps/web/src/app/api/venues/[venueId]/guests/[id]/anonymize/route.ts",
      "apps/web/src/app/api/public/guests/exports/[token]/route.ts",
      "packages/db/migrations/0006_guest_crm.sql",
      "packages/domain/src/guests.ts",
      "packages/domain/src/guests.test.ts",
      "tests/integration/guests.test.mjs",
      "tests/e2e/guest-merge.spec.ts",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }
    expect(read("apps/api/src/app.module.ts")).toContain("GuestsModule");
    const schema = read("packages/db/src/schema.ts");
    for (const contract of [
      "guest_export",
      "name_normalized",
      "phone_normalized",
      "email_normalized",
      "merged_into_id",
      "anonymized_at",
      "deletion_requested_at",
      "guest_tenant_phone_normalized_unique_idx",
      "guest_tenant_email_normalized_unique_idx",
      "guest_export_token_hash_key",
    ]) {
      expect(schema, contract).toContain(contract);
    }
    const migration = read("packages/db/migrations/0006_guest_crm.sql");
    for (const contract of [
      "vif_normalize_guest_name",
      "vif_normalize_guest_phone",
      "guest_normalize_columns_trigger",
      'GRANT SELECT, INSERT, UPDATE, DELETE ON "guest_export" TO vif_app',
      'ALTER TABLE "guest_export" ENABLE ROW LEVEL SECURITY',
      'ALTER TABLE "guest_export" FORCE ROW LEVEL SECURITY',
    ]) {
      expect(migration, contract).toContain(contract);
    }
    const controller = read("apps/api/src/guests/guests.controller.ts");
    for (const contract of [
      '@Get(":venueId/guests")',
      '@Get(":venueId/guests/duplicates")',
      '@Get(":venueId/guests/:id")',
      '@Post(":venueId/guests")',
      '@Patch(":venueId/guests/:id")',
      '@Post(":venueId/guests/:id/consent")',
      '@Post(":venueId/guests/:id/merge")',
      '@Post(":venueId/guests/:id/export")',
      '@Post(":venueId/guests/:id/anonymize")',
    ]) {
      expect(controller, contract).toContain(contract);
    }
    const publicController = read("apps/api/src/guests/public-exports.controller.ts");
    for (const contract of [
      '@Controller("v1/public/guests/exports")',
      '@Get(":token")',
      "content-disposition",
      "x-export-expires-at",
    ]) {
      expect(publicController, contract).toContain(contract);
    }
    const service = read("apps/api/src/guests/guests.service.ts");
    for (const contract of [
      "EXPORT_TTL_MS = 15 * 60_000",
      "canSendMarketing",
      "canSendTransactional",
      "mergeAllergies",
      "mergeTags",
      "mergeNotes",
      "guestExportCsv",
      "guest.merged",
      "guest.consent_updated",
      "guest.exported",
      "guest.deletion_requested",
      "guest.anonymized",
      "duplicate_guest",
      "edit_allergies_vip_merge_guests",
      "export_anonymize_guest_data",
      'createHash("sha256")',
    ]) {
      expect(service, contract).toContain(contract);
    }
    const domain = read("packages/domain/src/guests.ts");
    for (const contract of [
      "normalizePhone",
      "normalizeEmail",
      "normalizeGuestName",
      "latestConsentState",
      "canSendMarketing",
      "canSendTransactional",
      "mergeTags",
      "mergeAllergies",
      "mergeNotes",
      "formatCsv",
      "guestExportCsv",
    ]) {
      expect(domain, contract).toContain(contract);
    }
    const repository = read("packages/db/src/repositories/guests.ts");
    for (const contract of [
      "normalizeGuestName",
      "normalizePhone",
      "normalizeEmail",
      "name_normalized",
      "phone_normalized",
      "email_normalized",
      "lastVisitFrom",
      "lastVisitTo",
    ]) {
      expect(repository, contract).toContain(contract);
    }
    const card = read("apps/web/src/components/guests/guest-card.tsx");
    for (const contract of [
      "GuestCard",
      "bg-amber-soft",
      "border-amber",
      "line-clamp-2",
      "TriangleAlert",
      "Star",
      "viewSeeAll",
      "IconButton",
    ]) {
      expect(card, contract).toContain(contract);
    }
    const crm = read("apps/web/src/components/guests/guest-crm.tsx");
    for (const contract of [
      "GuestCard",
      "GuestHud",
      "guest-search-input",
      "guest-merge-dialog",
      "guest-merge-column-",
      "guest-merge-field-",
      "guest-merge-confirm",
      "guest-export-button",
      "guest-export-json-link",
      "guest-anonymize-button",
      "guest-duplicate-state",
      "consent-log-entry",
      "min-h-11",
    ]) {
      expect(crm, contract).toContain(contract);
    }
    const hud = read("apps/web/src/components/guests/guest-hud.tsx");
    for (const contract of [
      "GuestHud",
      "guest-hud",
      "fixed",
      "z-floating",
      "hudLabel",
      "bg-amber-soft",
      "border-amber",
      "guest-hud-edit",
      "guest-hud-merge",
      "guest-hud-export",
      "guest-hud-toggle",
    ]) {
      expect(hud, contract).toContain(contract);
    }
    expect(read("apps/web/src/app/(manager)/guests/page.tsx")).toContain("GuestCrm");
    expect(read("apps/web/src/lib/api-route.ts")).toContain("content-disposition");
  });

  it("keeps guest CRM copy in both FR and EN catalogs", () => {
    const fr = read("packages/i18n/src/messages/fr-CA.ts");
    const en = read("packages/i18n/src/messages/en-CA.ts");
    for (const key of [
      "searchLabel",
      "filterAllergy",
      "columnConsent",
      "allergyLine",
      "vipLabel",
      "consentLogTitle",
      "consentMarketingBlocked",
      "duplicateDetected",
      "mergeTitle",
      "mergeFieldNotes",
      "mergeConfirm",
      "exportBody",
      "exportJson",
      "anonymizeBody",
      "anonymizeFlagged",
      "deletionFlagged",
      "hudLabel",
      "hudTitle",
      "hudCollapse",
      "hudExpand",
      "hudAllergyCount",
    ]) {
      expect(fr, `fr ${key}`).toContain(`${key}:`);
      expect(en, `en ${key}`).toContain(`${key}:`);
    }
  });
});

describe("STEP-012 menu builder and allergens", () => {
  it("ships the menu domain rules, API, web builder, QR menu, proxies, and tests", () => {
    for (const file of [
      "packages/domain/src/menu.ts",
      "packages/domain/src/menu.test.ts",
      "apps/api/src/menus/menus.ts",
      "apps/api/src/menus/menus.service.ts",
      "apps/api/src/menus/menus.controller.ts",
      "apps/api/src/menus/public-menus.controller.ts",
      "apps/api/src/menus/menu-events.service.ts",
      "apps/api/src/menus/menus.module.ts",
      "apps/web/src/features/menu/types.ts",
      "apps/web/src/features/menu/model.ts",
      "apps/web/src/features/menu/model.test.ts",
      "apps/web/src/features/menu/client.ts",
      "apps/web/src/components/menu/menu-builder.tsx",
      "apps/web/src/components/menu/menu-item-editor.tsx",
      "apps/web/src/components/menu/allergen-matrix-view.tsx",
      "apps/web/src/components/menu/money-input.tsx",
      "apps/web/src/components/menu/public-qr-menu.tsx",
      "apps/web/src/app/(manager)/menu/page.tsx",
      "apps/web/src/app/(public)/qr/[slug]/page.tsx",
      "apps/web/src/app/api/venues/[venueId]/menus/route.ts",
      "apps/web/src/app/api/venues/[venueId]/menus/allergen-sheet/route.ts",
      "apps/web/src/app/api/venues/[venueId]/menus/[menuId]/route.ts",
      "apps/web/src/app/api/venues/[venueId]/menus/[menuId]/draft/route.ts",
      "apps/web/src/app/api/venues/[venueId]/menus/[menuId]/publish/route.ts",
      "apps/web/src/app/api/venues/[venueId]/menus/[menuId]/categories/route.ts",
      "apps/web/src/app/api/venues/[venueId]/menus/[menuId]/categories/[categoryId]/route.ts",
      "apps/web/src/app/api/venues/[venueId]/menus/[menuId]/items/route.ts",
      "apps/web/src/app/api/venues/[venueId]/menus/[menuId]/items/[itemId]/route.ts",
      "apps/web/src/app/api/venues/[venueId]/menus/[menuId]/items/[itemId]/modifier-groups/route.ts",
      "apps/web/src/app/api/venues/[venueId]/menus/[menuId]/modifier-groups/[groupId]/route.ts",
      "apps/web/src/app/api/venues/[venueId]/menus/[menuId]/modifier-groups/[groupId]/options/route.ts",
      "apps/web/src/app/api/venues/[venueId]/menus/[menuId]/modifier-options/[optionId]/route.ts",
      "apps/web/src/app/api/venues/[venueId]/menus/events/route.ts",
      "apps/web/src/app/api/public/venues/[slug]/menu/route.ts",
      "tests/integration/menu.test.mjs",
      "tests/e2e/menu-publish.spec.ts",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }
    expect(read("apps/api/src/app.module.ts")).toContain("MenusModule");
    expect(read("apps/web/src/middleware.ts")).toContain('"/qr"');
    const domain = read("packages/domain/src/menu.ts");
    for (const contract of [
      "PRIORITY_ALLERGENS",
      "MENU_MAX_IMAGE_BYTES",
      "validateModifierSelection",
      "validateMenuForPublish",
      "buildAllergenMatrix",
      "allergenMatrixCsv",
      "resolveMenuItemPriceCents",
      "contributionMarginCents",
      "foodCostBps",
      "allergenConflict",
      "varies",
    ]) {
      expect(domain, contract).toContain(contract);
    }
    const controller = read("apps/api/src/menus/menus.controller.ts");
    for (const contract of [
      '@Controller("v1/venues")',
      '@Get(":venueId/menus")',
      '@Post(":venueId/menus")',
      '@Get(":venueId/menus/events")',
      '@Get(":venueId/menus/allergen-sheet")',
      '@Put(":venueId/menus/:menuId")',
      '@Post(":venueId/menus/:menuId/draft")',
      '@Post(":venueId/menus/:menuId/publish")',
      '@Post(":venueId/menus/:menuId/categories")',
      '@Patch(":venueId/menus/:menuId/items/:itemId")',
      '@Post(":venueId/menus/:menuId/items/:itemId/modifier-groups")',
      '@Post(":venueId/menus/:menuId/modifier-groups/:groupId/options")',
      "text/event-stream",
      "menu.published",
      "content-disposition",
    ]) {
      expect(controller, contract).toContain(contract);
    }
    const publicController = read("apps/api/src/menus/public-menus.controller.ts");
    for (const contract of [
      '@Controller("v1/public/venues")',
      '@Get(":slug/menu")',
      "getPublicMenu",
    ]) {
      expect(publicController, contract).toContain(contract);
    }
    const service = read("apps/api/src/menus/menus.service.ts");
    for (const contract of [
      "edit_publish_menu",
      "withAppContext",
      "assertVenueAccess",
      'action: "menu.published"',
      'action: "menu.draft_saved"',
      'action: "menu.item_archived"',
      "sync_outbox",
      "menu_immutable",
      "validateMenuForPublish",
      "this.events.publish",
      "hardDeleted: false",
      "getPublicMenu",
      "getAllergenSheet",
      "publishedAt",
    ]) {
      expect(service, contract).toContain(contract);
    }
    const builder = read("apps/web/src/components/menu/menu-builder.tsx");
    for (const contract of [
      "MenuBuilder",
      "MenuItemEditor",
      "AllergenMatrixView",
      "10_000",
      "lg:grid-cols-[240px_minmax(0,1fr)_400px]",
      "validateMenuTree",
      "publish-blocked-dialog",
      "publish-confirm-dialog",
      "publishedImmutable",
      "archiveConfirm",
      "restoreItem",
      'data-testid="menu-builder"',
      "autosaveHint",
    ]) {
      expect(builder, contract).toContain(contract);
    }
    const editor = read("apps/web/src/components/menu/menu-item-editor.tsx");
    for (const contract of [
      "identityTitle",
      "pricingTitle",
      "allergensTitle",
      "dietaryTitle",
      "modifiersTitle",
      "availabilityTitle",
      "imageTitle",
      "PRIORITY_ALLERGENS",
      "customAllergenLabel",
      "channelPrice",
      "aspect-[4/3]",
      "archiveItem",
    ]) {
      expect(editor, contract).toContain(contract);
    }
    const matrix = read("apps/web/src/components/menu/allergen-matrix-view.tsx");
    for (const contract of [
      "AllergenMatrixView",
      "PRIORITY_ALLERGENS",
      "matrixDisclaimer",
      "matrixMissing",
      "allergen-sheet?format=csv",
      "window.print()",
      "print:block",
      "matrixNoData",
    ]) {
      expect(matrix, contract).toContain(contract);
    }
    const qr = read("apps/web/src/components/menu/public-qr-menu.tsx");
    for (const contract of [
      "PublicQrMenu",
      "max-w-[720px]",
      "sticky top-0",
      "qr-allergen-filter",
      "qr-disclaimer",
      "qr-item-sheet",
      "qr-allergen-sheet",
      "qrSoldOut",
      "qrGlassDefault",
      "qrWineGlassDefaults",
      "qrSulphitesNote",
      "qr-item-",
      "10_000",
      "window.print()",
      "print:block",
    ]) {
      expect(qr, contract).toContain(contract);
    }
  });

  it("keeps menu builder, allergen, and QR copy in both FR and EN catalogs", () => {
    const fr = read("packages/i18n/src/messages/fr-CA.ts");
    const en = read("packages/i18n/src/messages/en-CA.ts");
    for (const key of [
      "title",
      "autosaveHint",
      "publishBlockedTitle",
      "publishConfirmTitle",
      "publishedImmutable",
      "identityTitle",
      "pricingTitle",
      "allergensTitle",
      "modifiersTitle",
      "availabilityTitle",
      "imageTitle",
      "matrixTitle",
      "matrixDisclaimer",
      "matrixMissing",
      "matrixNoData",
      "validationNameFr",
      "validationNameEn",
      "validationPrice",
      "validationStation",
      "validationModifierMax",
      "qrDisclaimer",
      "qrAllergenFilterLabel",
      "qrSoldOut",
      "qrGlassDefault",
      "qrWineGlassDefaults",
      "qrSulphitesNote",
      "qrMenuSheetTitle",
      "qrPrint",
      "qrNoResults",
    ]) {
      expect(fr, `fr ${key}`).toContain(`${key}:`);
      expect(en, `en ${key}`).toContain(`${key}:`);
    }
  });
});

describe("STEP-013 manager dashboard v1", () => {
  it("ships the dashboard domain rules, API, web surface, proxies, and tests", () => {
    for (const file of [
      "packages/domain/src/reports.ts",
      "packages/domain/src/reports.test.ts",
      "apps/api/src/reports/reports.ts",
      "apps/api/src/reports/reports.service.ts",
      "apps/api/src/reports/reports.controller.ts",
      "apps/api/src/reports/reports.module.ts",
      "apps/web/src/features/dashboard/types.ts",
      "apps/web/src/features/dashboard/model.ts",
      "apps/web/src/features/dashboard/model.test.ts",
      "apps/web/src/components/dashboard/dashboard.tsx",
      "apps/web/src/components/dashboard/kpi-band.tsx",
      "apps/web/src/components/dashboard/charts.tsx",
      "apps/web/src/components/dashboard/dashboard-skeleton.tsx",
      "apps/web/src/app/(manager)/dashboard/page.tsx",
      "apps/web/src/app/(manager)/dashboard/loading.tsx",
      "apps/web/src/app/api/venues/[venueId]/reports/summary/route.ts",
      "tests/integration/dashboard.test.mjs",
      "tests/e2e/dashboard.spec.ts",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }
    expect(read("apps/api/src/app.module.ts")).toContain("ReportsModule");
    const domain = read("packages/domain/src/reports.ts");
    for (const contract of [
      "SERVICE_DAY_BOUNDARY_HOUR = 4",
      "reportWindow",
      "serviceDayBounds",
      "computeCheckAverageCents",
      "computeRevPashCents",
      "computeAverageTurnMinutes",
      "buildTurnDistribution",
      "buildSalesMix",
      "buildWaitlistFunnel",
      "buildServiceInsights",
      "availableSeatsFromFloors",
      "previousComparableDateIso",
      "DASHBOARD_TARGETS",
    ]) {
      expect(domain, contract).toContain(contract);
    }
    const controller = read("apps/api/src/reports/reports.controller.ts");
    for (const contract of [
      '@Controller("v1/venues")',
      '@Get(":venueId/reports/summary")',
      "parseInput(reportSummaryQuerySchema",
      "text/csv; charset=utf-8",
      "content-disposition",
      "cache-control",
    ]) {
      expect(controller, contract).toContain(contract);
    }
    const service = read("apps/api/src/reports/reports.service.ts");
    for (const contract of [
      "view_reports",
      "export_reports",
      "withAppContext",
      "assertVenueAccess",
      "serviceDateForInstant",
      "reportWindow",
      "buildServiceInsights",
      "formatCsv",
      "dateDefaulted",
      "closed_day",
      "pre_service",
      "in_progress",
      "waitlist_entry",
      "table_session",
      "status = 'published'",
      "oi.status <> 'voided'",
    ]) {
      expect(service, contract).toContain(contract);
    }
    const dashboard = read("apps/web/src/components/dashboard/dashboard.tsx");
    for (const contract of [
      "Dashboard",
      "DashboardReserved",
      'data-testid="dashboard-sheet"',
      'data-testid="dashboard-verdict"',
      'testId="dashboard-empty"',
      'testId="dashboard-permission"',
      'data-testid="dashboard-error"',
      'data-testid="dashboard-offline"',
      'data-testid="dashboard-in-progress"',
      "window.history.replaceState",
      "dashboardApiPath",
      "SegmentedControl",
      "Select",
      "300",
    ]) {
      expect(dashboard, contract).toContain(contract);
    }
    const charts = read("apps/web/src/components/dashboard/charts.tsx");
    for (const contract of [
      "ChartFigure",
      "DashboardCharts",
      "VerticalBarPlot",
      "chart-covers",
      "chart-turns",
      "chart-sales-mix",
      "chart-waitlist",
      "table-toggle",
      "chartCoversAria",
      "chartTurnsAria",
      "chartSalesMixAria",
      "chartWaitlistAria",
      "chart-covers-summary",
      "dashboard-chart-tooltip",
      "bg-accent",
    ]) {
      expect(charts, contract).toContain(contract);
    }
    const kpiBand = read("apps/web/src/components/dashboard/kpi-band.tsx");
    for (const contract of [
      "KpiBand",
      "kpiCoversDefinition",
      "kpiCheckAverageDefinition",
      "kpiTurnTimeDefinition",
      "kpiRevPashDefinition",
      "kpiDrilldownLabel",
      "kpi-detail-dialog",
      "kpi-detail-export",
      'aria-haspopup="dialog"',
    ]) {
      expect(kpiBand, contract).toContain(contract);
    }
  });

  it("keeps dashboard copy in both FR and EN catalogs", () => {
    const fr = read("packages/i18n/src/messages/fr-CA.ts");
    const en = read("packages/i18n/src/messages/en-CA.ts");
    for (const key of [
      "title",
      "dateLabel",
      "exportCsv",
      "exportLockedHint",
      "verdictFinal",
      "verdictTrendFaster",
      "verdictTrendSlower",
      "inProgressBanner",
      "kpiCovers",
      "kpiCheckAverage",
      "kpiTurnTime",
      "kpiRevPash",
      "kpiRevPashDefinition",
      "comparisonVs",
      "noComparison",
      "chartCoversTitle",
      "chartTurnsTitle",
      "chartSalesMixTitle",
      "chartWaitlistTitle",
      "chartCoversAria",
      "chartTurnsAria",
      "chartSalesMixAria",
      "chartWaitlistAria",
      "tableTotal",
      "insightsEmpty",
      "insightNoShowHigh",
      "insightTurnSlower",
      "insightWaitlistBelow",
      "insightSalesMixTop",
      "insightCoversPeak",
      "preServiceTitle",
      "preServiceBookReservations",
      "preServiceBookWaitlist",
      "closedDayTitle",
      "noDataTitle",
      "latestService",
      "offlineBanner",
      "loadErrorTitle",
    ]) {
      expect(fr, `fr ${key}`).toContain(`${key}:`);
      expect(en, `en ${key}`).toContain(`${key}:`);
    }
  });
});

describe("STEP-014 real-time layer", () => {
  it("ships the Socket.IO gateway, Redis adapter, durable event log, auth handshake, replay, presence, and clients", () => {
    for (const file of [
      "packages/domain/src/realtime.ts",
      "packages/domain/src/realtime.test.ts",
      "packages/db/migrations/0007_realtime_events.sql",
      "packages/db/migrations/meta/0007_snapshot.json",
      "apps/api/src/realtime/realtime.ts",
      "apps/api/src/realtime/realtime.service.ts",
      "apps/api/src/realtime/realtime.controller.ts",
      "apps/api/src/realtime/realtime.module.ts",
      "apps/web/src/features/realtime/use-venue-realtime.ts",
      "apps/web/src/app/api/realtime/token/route.ts",
      "apps/tablet/src/features/realtime/client.ts",
      "scripts/load.mjs",
      "tests/integration/realtime.test.mjs",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }

    expect(readJson<WorkspaceManifest>("apps/api/package.json").dependencies).toMatchObject({
      "@socket.io/redis-adapter": "8.3.0",
      "socket.io": "4.8.4",
    });
    expect(readJson<WorkspaceManifest>("apps/web/package.json").dependencies).toMatchObject({
      "socket.io-client": "4.8.4",
    });
    expect(readJson<WorkspaceManifest>("apps/tablet/package.json").dependencies).toMatchObject({
      "socket.io-client": "4.8.4",
    });
    expect(
      readJson<{ devDependencies: Record<string, string> }>("package.json").devDependencies,
    ).toMatchObject({
      "socket.io-client": "4.8.4",
    });
    const rootPackage = readJson<{ scripts: Record<string, string> }>("package.json");
    expect(rootPackage.scripts["test:realtime"]).toContain("tests/integration/realtime.test.mjs");
    expect(rootPackage.scripts["test:load"]).toContain("scripts/load.mjs");

    const schema = read("packages/db/src/schema.ts");
    for (const contract of [
      'pgTable(\n  "realtime_event"',
      "bigserial",
      "realtime_event_venue_seq_idx",
      "realtime_event_venue_idempotency_idx",
      "NewRealtimeEvent",
    ]) {
      expect(schema, contract).toContain(contract);
    }
    const migration = read("packages/db/migrations/0007_realtime_events.sql");
    for (const contract of [
      'CREATE TABLE "realtime_event"',
      'GRANT SELECT, INSERT, DELETE ON "realtime_event" TO vif_app',
      'GRANT USAGE, SELECT ON SEQUENCE "realtime_event_seq_seq" TO vif_app',
      'ALTER TABLE "realtime_event" ENABLE ROW LEVEL SECURITY',
      'ALTER TABLE "realtime_event" FORCE ROW LEVEL SECURITY',
      'CREATE POLICY "realtime_event_tenant_isolation" ON "realtime_event"',
      "current_setting('app.tenant_id', true)",
    ]) {
      expect(migration, contract).toContain(contract);
    }
    expect(migration).not.toContain('GRANT SELECT, INSERT, UPDATE, DELETE ON "realtime_event"');

    const domain = read("packages/domain/src/realtime.ts");
    for (const contract of [
      "REALTIME_EVENT_CATALOG",
      "table.state.changed",
      "order.sent",
      "order.item.fired",
      "order.item.bumped",
      "item.86ed",
      "realtimeEventId",
      "parseRealtimeEventId",
      "venueRoom",
      "tenantRoom",
      "userRoom",
      "REALTIME_CONTROL_EVENTS",
      "dedupeRealtimeEvents",
      "selectEventsAfter",
      "reconnectDelayMs",
      "presenceUpdateSchema",
      "presenceSnapshot",
      "prunePresence",
      "enqueueOptimistic",
      "rollbackOptimistic",
      "commitOptimistic",
      "reconcileOptimistic",
    ]) {
      expect(domain, contract).toContain(contract);
    }
    expect(read("packages/domain/src/index.ts")).toContain('export * from "./realtime.js"');

    const jwt = read("apps/api/src/auth/jwt.ts");
    expect(jwt).toContain('typ: "realtime"');
    const session = read("apps/api/src/auth/session.service.ts");
    for (const contract of [
      "REALTIME_TICKET_TTL_SECONDS",
      "resolveRealtimeActor",
      "resolveActorForSession",
      "issueRealtimeTicket",
    ]) {
      expect(session, contract).toContain(contract);
    }
    expect(read("apps/api/src/auth/auth.controller.ts")).toContain('@Post("realtime-token")');

    const service = read("apps/api/src/realtime/realtime.service.ts");
    for (const contract of [
      "createAdapter",
      "@socket.io/redis-adapter",
      "resolveRealtimeActor",
      "assertVenueAccess",
      "venueRoom",
      "REALTIME_CONTROL_EVENTS.presenceUpdate",
      "presenceSnapshot",
      "dedupe",
      "last_event_id",
      "realtime_event",
      "on conflict (venue_id, idempotency_key) do nothing",
      "serverSideEmit",
      "memoryAdapterCtor",
      "degradeRedisAdapter",
      "scheduleRedisRetry",
      "rejoinRooms",
      "onApplicationBootstrap",
      "onApplicationShutdown",
      "publishForVenue",
      "REALTIME_CONTROL_EVENTS.presenceUpdated",
      "REALTIME_CONTROL_EVENTS.ready",
      "REALTIME_CONTROL_EVENTS.replay",
    ]) {
      expect(service, contract).toContain(contract);
    }
    expect(service).toContain("guardRedisClient");
    const controller = read("apps/api/src/realtime/realtime.controller.ts");
    for (const contract of [
      '@Controller("v1/venues")',
      '@Get(":venueId/realtime/events")',
      '@Get(":venueId/realtime/presence")',
      "AuthGuard",
    ]) {
      expect(controller, contract).toContain(contract);
    }
    expect(read("apps/api/src/realtime/realtime.module.ts")).toContain("@Global()");
    expect(read("apps/api/src/app.module.ts")).toContain("RealtimeModule");
    for (const file of [
      "apps/api/src/floors/floor-events.service.ts",
      "apps/api/src/host-board/host-board-events.service.ts",
      "apps/api/src/menus/menu-events.service.ts",
    ]) {
      expect(read(file), file).toContain("publishForVenue");
    }

    const load = read("scripts/load.mjs");
    for (const contract of [
      "AT-PERF-06",
      'VIF_LOAD_SOCKETS ?? "200"',
      "p95BudgetMs = 300",
      "expectedReceipts",
      'adapter !== "redis"',
    ]) {
      expect(load, contract).toContain(contract);
    }
    expect(load).toContain('scenario !== "sockets"');

    const webHook = read("apps/web/src/features/realtime/use-venue-realtime.ts");
    for (const contract of [
      "/api/realtime/token",
      "socket.io-client",
      "reconnectDelayMs",
      "lastEventId",
      "realtime.replay",
      "realtime.ready",
      "presence.updated",
      "updatePresence",
    ]) {
      expect(webHook, contract).toContain(contract);
    }
    expect(read("apps/web/src/app/api/realtime/token/route.ts")).toContain(
      "/v1/auth/realtime-token",
    );
    expect(read("apps/web/src/components/floor-plan/floor-preview.tsx")).toContain(
      "useVenueRealtime",
    );

    const tabletClient = read("apps/tablet/src/features/realtime/client.ts");
    for (const contract of [
      "socket.io-client",
      "connectVenueRealtime",
      "REALTIME_RECONNECT_BASE_MS = 500",
      "REALTIME_RECONNECT_MAX_MS = 10_000",
      "REALTIME_RECONNECT_JITTER = 0.2",
      "lastEventId",
    ]) {
      expect(tabletClient, contract).toContain(contract);
    }
    const tabletHook = read("apps/tablet/src/features/host/use-host-board.ts");
    for (const contract of [
      "connectVenueRealtime",
      "presence.update",
      "presence.updated",
      "lastEventId",
      "updatePresence",
    ]) {
      expect(tabletHook, contract).toContain(contract);
    }
    expect(read("apps/tablet/src/components/topbar.tsx")).toContain("presence-pill");
    expect(read("apps/tablet/src/app/(tabs)/index.tsx")).toContain("presence={presence}");

    const fr = read("packages/i18n/src/messages/fr-CA.ts");
    const en = read("packages/i18n/src/messages/en-CA.ts");
    for (const key of [
      "viewingCount",
      "viewingOne",
      "viewingAria",
      "self",
      "editing",
      "reconnecting",
      "live",
    ]) {
      expect(fr, `fr ${key}`).toContain(`${key}:`);
      expect(en, `en ${key}`).toContain(`${key}:`);
    }
  });
});

describe("STEP-015 server ordering app", () => {
  it("ships ordering domain rules, API gateway/approvals, tablet model/UI, offline queue, and tests", () => {
    for (const file of [
      "packages/domain/src/ordering.ts",
      "packages/domain/src/ordering.test.ts",
      "packages/db/migrations/0008_fresh_polaris.sql",
      "packages/db/migrations/meta/0008_snapshot.json",
      "apps/api/src/ordering/ordering.ts",
      "apps/api/src/ordering/ordering.service.ts",
      "apps/api/src/ordering/ordering.controller.ts",
      "apps/api/src/ordering/ordering.module.ts",
      "apps/api/src/approvals/approvals.ts",
      "apps/api/src/approvals/approval.service.ts",
      "apps/api/src/approvals/approval.controller.ts",
      "apps/api/src/approvals/approval.module.ts",
      "apps/tablet/src/features/ordering/types.ts",
      "apps/tablet/src/features/ordering/model.ts",
      "apps/tablet/src/features/ordering/model.test.ts",
      "apps/tablet/src/features/ordering/api.ts",
      "apps/tablet/src/features/ordering/use-ordering.ts",
      "apps/tablet/src/components/ordering/labels.ts",
      "apps/tablet/src/components/ordering/ordering-parts.tsx",
      "apps/tablet/src/components/ordering/ordering-sheets.tsx",
      "apps/tablet/src/app/(tabs)/server.tsx",
      "tests/integration/ordering.test.mjs",
      "tests/e2e/order-send.spec.ts",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }

    const schema = read("packages/db/src/schema.ts");
    for (const contract of [
      'pgTable(\n  "order_send"',
      "order_send_id",
      "order_send_venue_idempotency_idx",
      'pgTable(\n  "approval"',
      "approval_pin_hash",
      "approval_venue_purpose_created_idx",
    ]) {
      expect(schema, contract).toContain(contract);
    }
    const migration = read("packages/db/migrations/0008_fresh_polaris.sql");
    for (const contract of [
      'CREATE TABLE "order_send"',
      'CREATE TABLE "approval"',
      'ALTER TABLE "app_user" ADD COLUMN "approval_pin_hash" text',
      'ALTER TABLE "order_item" ADD COLUMN "order_send_id" text',
      'GRANT SELECT, INSERT, UPDATE, DELETE ON "order_send" TO vif_app',
      'GRANT SELECT, INSERT, UPDATE, DELETE ON "approval" TO vif_app',
      'ALTER TABLE "order_send" ENABLE ROW LEVEL SECURITY',
      'ALTER TABLE "order_send" FORCE ROW LEVEL SECURITY',
      'ALTER TABLE "approval" ENABLE ROW LEVEL SECURITY',
      'ALTER TABLE "approval" FORCE ROW LEVEL SECURITY',
      'CREATE POLICY "order_send_tenant_isolation" ON "order_send"',
      'CREATE POLICY "approval_tenant_isolation" ON "approval"',
      "current_setting('app.tenant_id', true)",
    ]) {
      expect(migration, contract).toContain(contract);
    }
    expect(read("apps/api/src/cors.ts")).toContain("idempotency-key");

    const domain = read("packages/domain/src/ordering.ts");
    for (const contract of [
      "ORDER_COURSES",
      "orderCourseSchema",
      "canonicalAllergen",
      "defaultCourseForMenuItem",
      "validateOrderingModifiers",
      "orderingAllergenConflicts",
      "requiresManagerApproval",
      "modifierPriceDeltaCents",
      "orderLineUnitPriceCents",
      "orderLineAllergens",
      "stableStringify",
    ]) {
      expect(domain, contract).toContain(contract);
    }
    expect(read("packages/domain/src/index.ts")).toContain('export * from "./ordering.js"');

    const controller = read("apps/api/src/ordering/ordering.controller.ts");
    for (const contract of [
      '@Controller("v1/venues")',
      '@Get(":venueId/ordering")',
      '@Post(":venueId/ordering/send")',
      '@Post(":venueId/ordering/sends/:sendId/undo")',
      "Idempotency-Key",
      "requireIdempotencyKey",
      "idempotency_key_required",
      "AuthGuard",
    ]) {
      expect(controller, contract).toContain(contract);
    }
    const service = read("apps/api/src/ordering/ordering.service.ts");
    for (const contract of [
      'policies.assert(actor, "take_order_send_to_kitchen"',
      "idempotency_conflict",
      "requestHash",
      "item_86",
      "item_unavailable",
      "modifier_required",
      "modifier_max",
      "allergen_confirmation_required",
      "manager_approval_required",
      "consumed_at = now()",
      "recalculateCheckTotals",
      "kds_ticket",
      "kds_ticket_item",
      "table_state_event",
      'type: "order.sent"',
      'type: "order.item.voided"',
      "undo_expired",
      "item_already_fired",
      'action: "order.sent"',
      'action: "order.send.undone"',
      "created_at >= now() - interval '15 seconds'",
    ]) {
      expect(service, contract).toContain(contract);
    }
    const approvalService = read("apps/api/src/approvals/approval.service.ts");
    for (const contract of [
      "approval_pin_hash",
      "verifyPassword",
      "approval.granted",
      "approval.pin_rejected",
      "invalid_pin",
      "pin_locked",
      "recordFailure",
      "APPROVAL_MAX_FAILURES",
    ]) {
      expect(approvalService, contract).toContain(contract);
    }
    expect(read("apps/api/src/approvals/approvals.ts")).toContain("APPROVAL_TTL_MS");
    expect(read("apps/api/src/approvals/approvals.ts")).toContain("allergen_override");
    expect(read("apps/api/src/approvals/approval.controller.ts")).toContain(
      '@Post(":venueId/approvals")',
    );
    expect(read("apps/api/src/app.module.ts")).toContain("OrderingModule");
    expect(read("apps/api/src/app.module.ts")).toContain("ApprovalsModule");
    expect(read("packages/db/src/repositories/checks.ts")).toContain("oi.qty");

    const model = read("apps/tablet/src/features/ordering/model.ts");
    for (const contract of [
      "ORDER_COURSES",
      "toggleModifierOption",
      "validateModifierSelectionForItem",
      "buildCartLine",
      "patchCartLine",
      "groupCartLines",
      "allergenConflictsForAllergens",
      "lineAllergenStatus",
      "buildAllergenAcknowledgement",
      "lineIssue",
      "cartLineIssues",
      "canSendCart",
      "buildSendPayload",
      "substitutesForItem",
      "filteredMenuItems",
      "toggleFavorite",
      "recordRecent",
      "createQueuedSend",
      "enqueueQueuedSend",
      "removeQueuedSend",
      "queuedEntriesForSession",
      "parseStoredCart",
      "parseStoredQueue",
      "createIdempotencyKey",
    ]) {
      expect(model, contract).toContain(contract);
    }
    const hook = read("apps/tablet/src/features/ordering/use-ordering.ts");
    for (const contract of [
      "useOrdering",
      'connectVenueRealtime({ token, venueId, surface: "server" })',
      "AsyncStorage",
      "orderingStorageKeys",
      "flushQueue",
      "sendOrderRequest",
      "undoOrderSendRequest",
      "cancelQueued",
      "isNetworkError",
      "recordRecents",
      'window.addEventListener("online"',
      "orderingStorageKeys.queue",
    ]) {
      expect(hook, contract).toContain(contract);
    }
    const api = read("apps/tablet/src/features/ordering/api.ts");
    for (const contract of [
      "fetchOrdering",
      "sendOrderRequest",
      'headers: { "Idempotency-Key": idempotencyKey }',
      "undoOrderSendRequest",
      "verifyManagerApproval",
      "/approvals",
    ]) {
      expect(api, contract).toContain(contract);
    }

    const sheets = read("apps/tablet/src/components/ordering/ordering-sheets.tsx");
    for (const contract of [
      "ModifierSheet",
      "AllergenWarningSheet",
      "SubstitutesSheet",
      "CartSheet",
      "ordering.allergenTitle",
      "ordering.confirmWithGuest",
      "ordering.managerPinLabel",
      "ordering.addAnyway",
      "ordering.chooseElse",
      "ordering.holdLine",
      "ordering.fireLine",
      "ordering.pendingTitle",
      "ordering.sendToKitchen",
      "ordering.sent",
      "ordering.saveLine",
    ]) {
      expect(sheets, contract).toContain(contract);
    }
    const server = read("apps/tablet/src/app/(tabs)/server.tsx");
    for (const contract of [
      "useOrdering",
      "TablesPanel",
      "OrderingHeader",
      "SeatStrip",
      "MenuToolbar",
      "MenuItemRow",
      "CartBar",
      "verifyManagerApproval",
      "sendErrorMessage",
      "approvalErrorMessage",
      't("tablet.serverEmptyTitle")',
      't("tablet.seatStrip")',
      "ordering.offlineBanner",
      "ordering.pendingQueuedToast",
      "ordering.sentToast",
      "ordering.undo",
    ]) {
      expect(server, contract).toContain(contract);
    }

    const e2e = read("tests/e2e/order-send.spec.ts");
    for (const contract of [
      "sends a common item in three taps",
      "enforces modifier rules",
      "disables 86 items with substitutes",
      "queues an offline send until reconnect without duplicates",
      "Envoyer en cuisine",
      "Confirmer avec l",
      "PIN du gérant",
      "pin du gérant non reconnu",
      "Suggestion : Poulet rôti",
      "Article épuisé",
      "En attente de synchronisation",
      "order.sent",
    ]) {
      expect(e2e.toLowerCase(), contract).toContain(contract.toLowerCase());
    }
    const integration = read("tests/integration/ordering.test.mjs");
    for (const contract of [
      "idempotency_conflict",
      "idempotency_key_required",
      "item_86",
      "allergen_confirmation_required",
      "manager_approval_required",
      "order.sent",
      "order.item.voided",
      "order.send.undone",
      "idempotencyKey",
    ]) {
      expect(integration, contract).toContain(contract);
    }

    const fr = read("packages/i18n/src/messages/fr-CA.ts");
    const en = read("packages/i18n/src/messages/en-CA.ts");
    for (const key of [
      "tablesTitle",
      "seatAll",
      "seatShared",
      "searchPlaceholder",
      "filterFavorites",
      "filterRecents",
      "soldOut",
      "modifierRequiredSingle",
      "modifierRequiredRange",
      "modifierOptionalMax",
      "allergenTitle",
      "confirmWithGuest",
      "managerPinLabel",
      "pinInvalid",
      "addAnyway",
      "chooseElse",
      "courseSelector",
      "courseStarter",
      "courseMain",
      "courseDessert",
      "courseDrink",
      "cartTitle",
      "sendToKitchen",
      "sent",
      "keep",
      "holdLine",
      "fireLine",
      "pendingTitle",
      "pendingQueuedToast",
      "pendingFailed",
      "offlineBanner",
      "lineSoldOut",
      "sentToast",
      "undo",
    ]) {
      expect(fr, `fr ${key}`).toContain(`${key}:`);
      expect(en, `en ${key}`).toContain(`${key}:`);
    }
  });
});

describe("STEP-016 check management and splits", () => {
  it("ships check domain rules, split migration, API lifecycle, approvals, tablet check UI, and tests", () => {
    for (const file of [
      "packages/domain/src/checks.ts",
      "packages/domain/src/checks.test.ts",
      "packages/db/migrations/0009_fantastic_nico_minoru.sql",
      "packages/db/migrations/meta/0009_snapshot.json",
      "apps/api/src/checks/checks.ts",
      "apps/api/src/checks/checks.service.ts",
      "apps/api/src/checks/checks.controller.ts",
      "apps/api/src/checks/checks.module.ts",
      "apps/tablet/src/features/checks/types.ts",
      "apps/tablet/src/features/checks/model.ts",
      "apps/tablet/src/features/checks/model.test.ts",
      "apps/tablet/src/features/checks/api.ts",
      "apps/tablet/src/features/checks/use-check.ts",
      "apps/tablet/src/components/check/check-sheet.tsx",
      "apps/tablet/src/components/check/adjustment-sheet.tsx",
      "tests/integration/checks.test.mjs",
      "tests/e2e/split-check.spec.ts",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }

    const schema = read("packages/db/src/schema.ts");
    for (const contract of [
      "check_split_check_status_idx",
      "check_split_breakdown_non_negative",
      'kind: text("kind").notNull().default("amount")',
      'subtotalCents: integer("subtotal_cents").notNull().default(0)',
      'discountCents: integer("discount_cents").notNull().default(0)',
      'gstCents: integer("gst_cents").notNull().default(0)',
      'qstCents: integer("qst_cents").notNull().default(0)',
      'serviceChargeCents: integer("service_charge_cents").notNull().default(0)',
      'metadata: jsonb("metadata")',
    ]) {
      expect(schema, contract).toContain(contract);
    }
    const migration = read("packages/db/migrations/0009_fantastic_nico_minoru.sql");
    for (const contract of [
      'ALTER TABLE "check_split" ADD COLUMN "kind"',
      'ALTER TABLE "check_split" ADD COLUMN "subtotal_cents"',
      'ALTER TABLE "check_split" ADD COLUMN "discount_cents"',
      'ALTER TABLE "check_split" ADD COLUMN "gst_cents"',
      'ALTER TABLE "check_split" ADD COLUMN "qst_cents"',
      'ALTER TABLE "check_split" ADD COLUMN "service_charge_cents"',
      'ALTER TABLE "check_split" ADD COLUMN "metadata" jsonb',
      'CREATE INDEX "check_split_check_status_idx" ON "check_split"',
      'ADD CONSTRAINT "check_split_breakdown_non_negative" CHECK',
      "subtotal_cents >= 0 AND discount_cents >= 0",
    ]) {
      expect(migration, contract).toContain(contract);
    }

    const domain = read("packages/domain/src/checks.ts");
    for (const contract of [
      "CHECK_SPLIT_MODES",
      "MIN_EQUAL_WAYS",
      "MAX_EQUAL_WAYS",
      "DISCOUNT_APPROVAL_THRESHOLD_BPS",
      "TIP_PRESET_BPS",
      "allocateProportional",
      "allocateEqual",
      "computeCheckSplits",
      "computeDiscountCents",
      "computeCompCents",
      "checkLineTotalCents",
      "calculateTipCents",
      "tipPresets",
    ]) {
      expect(domain, contract).toContain(contract);
    }
    expect(read("packages/domain/src/index.ts")).toContain('export * from "./checks.js"');

    const approvalContracts = read("apps/api/src/approvals/approvals.ts");
    for (const contract of [
      "APPROVAL_TTL_MS = 5 * 60_000",
      "allergen_override",
      "void_after_fire",
      "apply_comp",
      "apply_discount",
    ]) {
      expect(approvalContracts, contract).toContain(contract);
    }

    const controller = read("apps/api/src/checks/checks.controller.ts");
    for (const contract of [
      '@Controller("v1/venues/:venueId/checks")',
      '@Get(":checkId")',
      '@Post(":checkId/items/:itemId/void")',
      '@Post(":checkId/discounts")',
      '@Post(":checkId/comps")',
      '@Post(":checkId/splits/preview")',
      '@Put(":checkId/splits")',
      '@Delete(":checkId/splits")',
      '@Post(":checkId/close")',
      '@Post(":checkId/reopen")',
      "AuthGuard",
    ]) {
      expect(controller, contract).toContain(contract);
    }
    const checksSchemas = read("apps/api/src/checks/checks.ts");
    for (const contract of [
      "voidCheckItemSchema",
      "applyDiscountSchema",
      "applyCompSchema",
      "splitConfigSchema",
      "reopenCheckSchema",
    ]) {
      expect(checksSchemas, contract).toContain(contract);
    }
    const service = read("apps/api/src/checks/checks.service.ts");
    for (const contract of [
      'policies.assert(actor, "split_check"',
      'policies.assert(actor, "void_item_before_fire"',
      'policies.assert(actor, "close_check"',
      'policies.assert(actor, "reopen_closed_check"',
      "paid_split_locked",
      "balance_outstanding",
      "check_open",
      "check_closed",
      "table_reseated",
      "void_after_fire",
      "apply_discount",
      "apply_comp",
      "consumed_at = now()",
      "recalculateCheckTotals",
      "check.splits_created",
      "check.splits_cleared",
      "check.discount_applied",
      "check.comp_applied",
      "check.closed",
      "check.reopened",
      "order.item.voided",
      "void_log",
      "kds_ticket_item",
      "table_state_event",
      "table.state.changed",
      'type: "check.opened"',
      "check_reopened",
      "paymentRefs",
    ]) {
      expect(service, contract).toContain(contract);
    }
    expect(read("apps/api/src/app.module.ts")).toContain("ChecksModule");

    const model = read("apps/tablet/src/features/checks/model.ts");
    for (const contract of [
      "SPLIT_MODES",
      "MIN_WAYS",
      "MAX_WAYS",
      "allocateProportional",
      "allocateEqual",
      "computeTabletSplits",
      "computeDraftPlan",
      "defaultSplitDraft",
      "draftFromSavedSplits",
      "draftFromDetail",
      "buildSplitConfigFromDraft",
      "parseAmountInputCents",
      "parsePercentInputBps",
      "isManagerRoles",
      "pushUndo",
      "popUndo",
      "remainingToAllocateCents",
    ]) {
      expect(model, contract).toContain(contract);
    }
    const api = read("apps/tablet/src/features/checks/api.ts");
    for (const contract of [
      "fetchCheckDetail",
      "voidCheckItemRequest",
      "applyCheckDiscountRequest",
      "applyCheckCompRequest",
      "saveCheckSplitsRequest",
      "clearCheckSplitsRequest",
      "closeCheckRequest",
      "reopenCheckRequest",
      "/discounts",
      "/comps",
      "/splits",
      "/close",
      "/reopen",
    ]) {
      expect(api, contract).toContain(contract);
    }
    const hook = read("apps/tablet/src/features/checks/use-check.ts");
    for (const contract of [
      "useCheck",
      "status === 401",
      "voidItem",
      "applyDiscount",
      "applyComp",
      "saveSplits",
      "clearSplits",
      "closeCheck",
      "reopenCheck",
    ]) {
      expect(hook, contract).toContain(contract);
    }
    const sheet = read("apps/tablet/src/components/check/check-sheet.tsx");
    for (const contract of [
      "CheckSheet",
      "AdjustmentSheet",
      "checks.title",
      "checks.splitTitle",
      "splitModeSeat",
      "splitModeItem",
      "checks.sharedWeightsTitle",
      "checks.moveSeatPrev",
      "checks.createAddition",
      "checks.amountPayer",
      "checks.equalWays",
      "checks.undoAction",
      "checks.saveSplits",
      "checks.closeCheck",
      "checks.reopenCheck",
      "checks.closeBlocked",
      "checks.nonFiscalNotice",
      "checks.reopenManagerOnly",
    ]) {
      expect(sheet, contract).toContain(contract);
    }
    const adjustment = read("apps/tablet/src/components/check/adjustment-sheet.tsx");
    for (const contract of [
      "AdjustmentSheet",
      "adjustmentErrorText",
      "verifyManagerApproval",
      "void_after_fire",
      "apply_discount",
      "apply_comp",
      "checks.voidTitle",
      "checks.discountTitle",
      "checks.compTitle",
      "checks.reasonLabel",
      "checks.managerPinLabel",
      "checks.confirm",
    ]) {
      expect(adjustment, contract).toContain(contract);
    }
    const ordering = read("apps/tablet/src/features/ordering/api.ts");
    expect(ordering).toContain("ManagerApprovalPurpose");
    expect(ordering).toContain("metadata");
    const parts = read("apps/tablet/src/components/ordering/ordering-parts.tsx");
    expect(parts).toContain("checks.open");
    const server = read("apps/tablet/src/app/(tabs)/server.tsx");
    expect(server).toContain("CheckSheet");
    expect(server).toContain("setCheckId(selectedTable.checkId)");
    expect(read("apps/tablet/src/features/ordering/use-ordering.ts")).toContain(
      '"order.item.voided"',
    );

    const integration = read("tests/integration/checks.test.mjs");
    for (const contract of [
      "check_open",
      "paid_split_locked",
      "invalid_weights",
      "amounts_mismatch",
      "discount_exceeds_subtotal",
      "balance_outstanding",
      "check.discount_applied",
      "check.comp_applied",
      "check.closed",
      "check.reopened",
      "apply_discount",
      "apply_comp",
      "void_after_fire",
      "check_reopened",
    ]) {
      expect(integration, contract).toContain(contract);
    }
    const e2e = read("tests/e2e/split-check.spec.ts");
    for (const contract of [
      "splits by seat, shared weights, moves items with undo",
      "saves amount/equal splits",
      "blocks close until settled",
      "applies discount, void, and comp with reason + manager PIN approval",
      "manager comps a check to zero, closes it, and reopens it",
      "PIN du gérant",
      "Reste à répartir",
      "Créer les additions",
      "Rouvrir l’addition",
      "check.reopened",
    ]) {
      expect(e2e, contract).toContain(contract);
    }

    const fr = read("packages/i18n/src/messages/fr-CA.ts");
    const en = read("packages/i18n/src/messages/en-CA.ts");
    for (const key of [
      "open",
      "title",
      "statusOpen",
      "statusClosed",
      "nonFiscalNotice",
      "itemsTitle",
      "voidItemAria",
      "compItemAria",
      "splitTitle",
      "splitModeSeat",
      "splitModeItem",
      "splitModeAmount",
      "splitModeEqual",
      "sharedWeightsTitle",
      "moveSeatPrev",
      "createAddition",
      "remaining",
      "equalWays",
      "balanced",
      "undoAction",
      "saveSplits",
      "splitsSaved",
      "discountTitle",
      "compTitle",
      "voidTitle",
      "reasonLabel",
      "managerPinLabel",
      "pinInvalid",
      "closeCheck",
      "closeBlocked",
      "reopenCheck",
      "reopenReasonLabel",
      "reopenManagerOnly",
      "paidSplitLocked",
    ]) {
      expect(fr, `fr ${key}`).toContain(`${key}:`);
      expect(en, `en ${key}`).toContain(`${key}:`);
    }
  });
});

describe("STEP-017 kitchen display system", () => {
  it("ships KDS rules, ticket API, hub/offline pass client, sound/station persistence, and tests", () => {
    for (const file of [
      "packages/domain/src/kds.ts",
      "packages/domain/src/kds.test.ts",
      "apps/api/src/kds/kds.ts",
      "apps/api/src/kds/kds.service.ts",
      "apps/api/src/kds/kds.controller.ts",
      "apps/api/src/kds/kds.module.ts",
      "apps/kds/vitest.config.ts",
      "apps/kds/src/features/kds/types.ts",
      "apps/kds/src/features/kds/api.ts",
      "apps/kds/src/features/kds/model.ts",
      "apps/kds/src/features/kds/model.test.ts",
      "apps/kds/src/features/kds/offline.ts",
      "apps/kds/src/features/kds/session.ts",
      "apps/kds/src/features/kds/labels.ts",
      "apps/kds/src/features/kds/use-kds.ts",
      "apps/kds/src/features/kds/realtime.ts",
      "apps/kds/src/components/kds/ticket-card.tsx",
      "apps/kds/src/components/kds/expo-view.tsx",
      "apps/kds/src/components/kds/kds-sign-in.tsx",
      "apps/kds/src/components/pass-shell.tsx",
      "apps/kds/src/lib/chime.ts",
      "apps/kds/src/lib/chime.test.ts",
      "tests/integration/kds.test.mjs",
      "tests/e2e/kds.spec.ts",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }

    const domain = read("packages/domain/src/kds.ts");
    for (const contract of [
      "KDS_STATIONS",
      "KDS_WARNING_MINUTES = 8",
      "KDS_CRITICAL_MINUTES = 15",
      "KDS_MAX_VISIBLE_TICKETS = 12",
      "canonicalKdsStation",
      "fallbackKdsStation",
      "resolveKdsStation",
      "kdsTicketAge",
      "formatKdsElapsed",
      "kdsChimeEvents",
      "summarizeKdsTickets",
    ]) {
      expect(domain, contract).toContain(contract);
    }
    expect(read("packages/domain/src/index.ts")).toContain('export * from "./kds.js"');
    expect(read("packages/domain/package.json")).toContain('"./kds":');
    expect(read("packages/domain/package.json")).toContain('"./dist/kds.js"');

    const rbac = read("packages/domain/src/rbac.ts");
    for (const contract of ["view_kds", "bump_recall_kds", 'kitchen_manager: "allow"']) {
      expect(rbac, contract).toContain(contract);
    }
    expect(read("apps/api/src/ordering/ordering.service.ts")).toContain("resolveKdsStation");

    expect(read("apps/api/src/app.module.ts")).toContain("KdsModule");
    const controller = read("apps/api/src/kds/kds.controller.ts");
    for (const contract of [
      '@Controller("v1/venues/:venueId/kds")',
      '@Get("tickets")',
      '@Post("tickets/:ticketId/bump")',
      '@Post("tickets/:ticketId/recall")',
      '@Post("courses/ready")',
      "AuthGuard",
    ]) {
      expect(controller, contract).toContain(contract);
    }
    expect(read("apps/api/src/kds/kds.ts")).toContain("kdsCourseReadySchema");
    const service = read("apps/api/src/kds/kds.service.ts");
    for (const contract of [
      'policies.assert(actor, "view_kds"',
      'policies.assert(actor, "bump_recall_kds"',
      "loadSnapshot",
      "summarizeKdsTickets",
      "canonicalKdsStation",
      "canonicalAllergen",
      "guest_allergies",
      "kds_ticket_item",
      "for update of kt",
      "order.item.bumped",
      "order.item.recalled",
      "order.item.fired",
      "ticket_not_fired",
      "ticket_not_bumped",
      "bumpLockedTicket",
      "recallLockedTicket",
      "bumpCourse",
    ]) {
      expect(service, contract).toContain(contract);
    }

    const packageJson = read("apps/kds/package.json");
    for (const contract of [
      '"test": "vitest run --config vitest.config.ts"',
      '"socket.io-client": "4.8.4"',
      '"vitest": "5.1.2"',
      '"@vif/domain": "workspace:*"',
    ]) {
      expect(packageJson, contract).toContain(contract);
    }
    const preferences = read("apps/kds/src/lib/preferences.ts");
    for (const contract of [
      "kdsStationStorageKey",
      "kdsViewStorageKey",
      "kdsSessionStorageKey",
      "readStoredStation",
      "stationStorageValue",
      "readStoredSoundEnabled",
      "soundStorageValue",
    ]) {
      expect(preferences, contract).toContain(contract);
    }
    const chime = read("apps/kds/src/lib/chime.ts");
    for (const contract of [
      "createKdsChime",
      "AudioContext",
      "exponentialRampToValueAtTime",
      '"new"',
      '"critical"',
    ]) {
      expect(chime, contract).toContain(contract);
    }
    const model = read("apps/kds/src/features/kds/model.ts");
    for (const contract of [
      "buildLineView",
      "filterKdsTickets",
      "sortLineTickets",
      "recallTickets",
      "buildExpoColumns",
      "withBumpedTicket",
      "withRecalledTicket",
      "withBumpedCourse",
      "withHubTicket",
      "selectStationOptions",
      "ticketsAllDay",
      "KDS_MAX_VISIBLE_TICKETS",
    ]) {
      expect(model, contract).toContain(contract);
    }
    const offline = read("apps/kds/src/features/kds/offline.ts");
    for (const contract of [
      "parseStoredSnapshot",
      "parseStoredOps",
      "applyPendingOps",
      "mergeHubSnapshot",
      "kdsSnapshotCacheKey",
      "kdsOutboxKey",
    ]) {
      expect(offline, contract).toContain(contract);
    }
    const api = read("apps/kds/src/features/kds/api.ts");
    for (const contract of [
      "signInKds",
      "signOutKds",
      "fetchKdsSnapshot",
      "bumpKdsTicket",
      "recallKdsTicket",
      "fireKdsCourse",
      "KdsApiError",
      "KDS_ROLES",
    ]) {
      expect(api, contract).toContain(contract);
    }
    const hook = read("apps/kds/src/features/kds/use-kds.ts");
    for (const contract of [
      "useKds",
      "KDS_HUB_CHANNEL",
      "vif-kds-hub-ticket",
      "BroadcastChannel",
      "flushOutbox",
      "queueOperation",
      "withBumpedTicket",
      "withRecalledTicket",
      "withBumpedCourse",
      "kdsChimeEvents",
      "createKdsChime",
      "realtime.ready",
      "realtime.replay",
      "lastEventId",
      "order.item.bumped",
      "order.item.fired",
      "guest.updated",
      "host_board.updated",
      "syncState",
      "pendingCount",
    ]) {
      expect(hook, contract).toContain(contract);
    }
    const realtime = read("apps/kds/src/features/kds/realtime.ts");
    for (const contract of [
      "connectKdsRealtime",
      'surface: "kds"',
      "RECONNECT_BASE_DELAY_MS",
      "RECONNECT_MAX_DELAY_MS",
      "reconnectionAttempts: Infinity",
    ]) {
      expect(realtime, contract).toContain(contract);
    }
    const session = read("apps/kds/src/features/kds/session.ts");
    for (const contract of [
      "parseStoredSession",
      "readStoredSession",
      "writeStoredSession",
      "clearStoredSession",
    ]) {
      expect(session, contract).toContain(contract);
    }
    const card = read("apps/kds/src/components/kds/ticket-card.tsx");
    for (const contract of [
      "TicketCard",
      "kdsTicketAge",
      "kds-ticket-enter",
      "kds.criticalLabel",
      "kds.allergenBanner",
      "kds.allergenSeverity",
      "kds.bumpAria",
      "kds.ticketAria",
      "data-tone",
      "Button",
    ]) {
      expect(card, contract).toContain(contract);
    }
    const expo = read("apps/kds/src/components/kds/expo-view.tsx");
    for (const contract of [
      "ExpoView",
      "buildExpoColumns",
      "kds.allReady",
      "kds.allReadyAria",
      "kds.stationStatusAria",
      "kds.stationReady",
      "kds.stationFired",
      "kds.expoHeading",
    ]) {
      expect(expo, contract).toContain(contract);
    }
    const signIn = read("apps/kds/src/components/kds/kds-sign-in.tsx");
    for (const contract of ["KdsSignIn", "signInKds", "auth.loginTitle", "kds.signInForbidden"]) {
      expect(signIn, contract).toContain(contract);
    }
    const shell = read("apps/kds/src/components/pass-shell.tsx");
    for (const contract of [
      "PassShell",
      "useKds",
      "TicketCard",
      "ExpoView",
      "KdsSignIn",
      "SegmentedControl",
      "Select",
      "LocaleSwitcher",
      "StatusDot",
      "PassSkeleton",
      "ToastProvider",
      "kds-hub-badge",
      "kds-pending-sync",
      "kds.hubBadge",
      "kds.hubAria",
      "kds.connection",
      "kds.cloudOffline",
      "kds.pendingSync",
      "kds.allDay",
      "kds.recall",
      "kds.signOut",
    ]) {
      expect(shell, contract).toContain(contract);
    }
    const css = read("apps/kds/src/index.css");
    expect(css).toContain("kds-ticket-in");
    expect(css).toContain("prefers-reduced-motion");

    const integration = read("tests/integration/kds.test.mjs");
    for (const contract of [
      "AT-KDS-01/05/06",
      "AT-KDS-03/04/10/11",
      "order.item.bumped",
      "order.item.recalled",
      "order.item.fired",
      "guestAllergens",
      "allDay",
    ]) {
      expect(integration, contract).toContain(contract);
    }
    const e2e = read("tests/e2e/kds.spec.ts");
    for (const contract of [
      "AT-KDS-01/02/03/04/05/06/07/08/12",
      "AT-KDS-09",
      "AT-KDS-10",
      "vif-kds-hub-ticket",
      "kds-hub-badge",
      "Bumper le billet",
      "Tout prêt",
      "Critique",
      "en attente",
    ]) {
      expect(e2e, contract).toContain(contract);
    }

    const fr = read("packages/i18n/src/messages/fr-CA.ts");
    const en = read("packages/i18n/src/messages/en-CA.ts");
    for (const key of [
      "stationPass",
      "courseDrink",
      "signOut",
      "hubBadge",
      "cloudOffline",
      "pendingSync",
      "allergenBanner",
      "allergenCrustaceans",
      "severitySevere",
      "bump",
      "bumpAria",
      "bumpedToast",
      "recall",
      "recallTitle",
      "recallBody",
      "recallAria",
      "expoHeading",
      "allReady",
      "allReadyAria",
      "stationReady",
      "stationFired",
      "stationStatusAria",
      "allDayAria",
      "warningLabel",
      "criticalLabel",
      "hiddenTickets",
      "notifications",
    ]) {
      expect(fr, `fr ${key}`).toContain(`${key}:`);
      expect(en, `en ${key}`).toContain(`${key}:`);
    }
  });
});

describe("STEP-018 86 board and propagation", () => {
  it("ships 86 rules, migration 0010, propagation API, POS sandbox hook, and tests", () => {
    for (const file of [
      "packages/domain/src/board86.ts",
      "packages/domain/src/board86.test.ts",
      "packages/db/migrations/0010_board86.sql",
      "packages/db/migrations/meta/0010_snapshot.json",
      "apps/api/src/board86/board86.ts",
      "apps/api/src/board86/board86.service.ts",
      "apps/api/src/board86/board86.controller.ts",
      "apps/api/src/board86/board86.module.ts",
      "apps/api/src/board86/pos-sandbox.service.ts",
      "apps/web/src/features/board86/types.ts",
      "apps/web/src/features/board86/model.ts",
      "apps/web/src/features/board86/model.test.ts",
      "apps/web/src/features/board86/client.ts",
      "apps/web/src/components/board86/board86-view.tsx",
      "apps/web/src/components/board86/item-card.tsx",
      "apps/web/src/components/board86/mark-86-sheet.tsx",
      "apps/web/src/components/board86/restore-86-dialog.tsx",
      "apps/web/src/components/board86/propagation-panel.tsx",
      "apps/web/src/app/(manager)/86/page.tsx",
      "apps/web/src/app/api/venues/[venueId]/86/route.ts",
      "apps/web/src/app/api/venues/[venueId]/86/[id]/route.ts",
      "apps/web/src/app/api/venues/[venueId]/86/[id]/retry/route.ts",
      "tests/integration/board86.test.mjs",
      "tests/e2e/86-propagation.spec.ts",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }

    const domain = read("packages/domain/src/board86.ts");
    for (const contract of [
      "ITEM_86_SCOPES",
      "ITEM_86_REASONS",
      "ITEM_86_PROPAGATION_CHANNELS",
      "BOARD86_HUB_CHANNEL",
      "normalizeItem86Reason",
      "isBarMenuItem",
      "dependentItemIds",
      "affectedItemIdsFor86",
      "create86PropagationPlan",
      "propagationTone",
      "hasRetryablePropagation",
    ]) {
      expect(domain, contract).toContain(contract);
    }
    expect(read("packages/domain/src/index.ts")).toContain('export * from "./board86.js"');
    expect(read("packages/domain/package.json")).toContain('"./board86":');
    expect(read("packages/domain/package.json")).toContain('"./dist/board86.js"');
    expect(read("apps/web/package.json")).toContain('"@vif/domain": "workspace:*"');

    const schema = read("packages/db/src/schema.ts");
    for (const contract of [
      'batchId: text("batch_id")',
      'ingredientKey: text("ingredient_key")',
      'restoreNote: text("restore_note")',
      "export const item86Propagation",
      "export const ingredient = pgTable",
      "export const menuItemIngredient",
      "item_86_venue_active_idx",
    ]) {
      expect(schema, contract).toContain(contract);
    }
    const migration = read("packages/db/migrations/0010_board86.sql");
    for (const contract of [
      'ALTER TABLE "item_86" ADD COLUMN "batch_id"',
      'ALTER TABLE "item_86" ADD COLUMN "scope"',
      'ALTER TABLE "item_86" ADD COLUMN "ingredient_key"',
      'CREATE TABLE "item_86_propagation"',
      'CREATE TABLE "ingredient"',
      'CREATE TABLE "menu_item_ingredient"',
      "item_86_propagation_channel_valid",
      'GRANT SELECT, INSERT, UPDATE, DELETE ON "item_86_propagation" TO vif_app',
      'GRANT SELECT, INSERT, UPDATE, DELETE ON "ingredient" TO vif_app',
      'GRANT SELECT, INSERT, UPDATE, DELETE ON "menu_item_ingredient" TO vif_app',
      'ALTER TABLE "item_86_propagation" ENABLE ROW LEVEL SECURITY',
      'ALTER TABLE "item_86_propagation" FORCE ROW LEVEL SECURITY',
      'CREATE POLICY "item_86_propagation_tenant_isolation"',
      'CREATE POLICY "ingredient_tenant_isolation"',
      'CREATE POLICY "menu_item_ingredient_tenant_isolation"',
    ]) {
      expect(migration, contract).toContain(contract);
    }
    const seedData = read("packages/db/src/seed-maison-orme-data.ts");
    for (const contract of [
      "boeuf_braise",
      "INGREDIENT_DEFINITIONS",
      "RECIPES_BY_ITEM",
      "menuItemIngredients",
    ]) {
      expect(seedData, contract).toContain(contract);
    }
    const seed = read("packages/db/src/seed-maison-orme.ts");
    for (const contract of ["version: 3", "step-018-maison-orme-v3", "menu_item_ingredient"]) {
      expect(seed, contract).toContain(contract);
    }

    expect(read("apps/api/src/app.module.ts")).toContain("Board86Module");
    const controller = read("apps/api/src/board86/board86.controller.ts");
    for (const contract of [
      '@Controller("v1/venues/:venueId/86")',
      "@Get()",
      "@Post()",
      '@Delete(":id")',
      '@Post(":id/retry")',
      "AuthGuard",
      "mark86Schema",
      "restore86Schema",
    ]) {
      expect(controller, contract).toContain(contract);
    }
    const apiContract = read("apps/api/src/board86/board86.ts");
    for (const contract of [
      "mark86Schema",
      "restore86Schema",
      "ITEM_86_REASONS",
      "clientRequestId",
    ]) {
      expect(apiContract, contract).toContain(contract);
    }
    const service = read("apps/api/src/board86/board86.service.ts");
    for (const contract of [
      'assert(actor, "view_menu"',
      '"mark_restore_86"',
      'action: "item.86ed"',
      'action: "item.restored"',
      "pg_advisory_xact_lock",
      "item_86_propagation",
      "sync_outbox",
      "ingredient_key",
      "restore_note",
      "isBarMenuItem",
      'type: "item.86ed"',
      'type: "item.restored"',
      "failedChannels",
      "retry86",
      "restore86",
    ]) {
      expect(service, contract).toContain(contract);
    }
    const pos = read("apps/api/src/board86/pos-sandbox.service.ts");
    for (const contract of [
      "integration_connection",
      "provider = 'lightspeed'",
      "ls_sbx_",
      "pos_not_connected",
      "pos_rejected",
    ]) {
      expect(pos, contract).toContain(contract);
    }
    const kdsService = read("apps/api/src/kds/kds.service.ts");
    expect(kdsService).toContain("items86");
    expect(kdsService).toContain("item_86");
    expect(read("apps/kds/src/features/kds/types.ts")).toContain("items86");
    expect(read("apps/kds/src/components/pass-shell.tsx")).toContain("kds-86-strip");
    expect(read("apps/kds/src/features/kds/use-kds.ts")).toContain('"item.86ed"');
    expect(read("apps/kds/src/features/kds/use-kds.ts")).toContain('"item.restored"');
    expect(read("apps/api/src/menus/menus.service.ts")).toContain("item_86");
    expect(read("apps/api/src/ordering/ordering.service.ts")).toContain("item_86");

    const model = read("apps/web/src/features/board86/model.ts");
    for (const contract of [
      "BOARD86_HUB_CHANNEL",
      "boardAccessModeFromRoles",
      "canManageItem",
      "filterBoardItems",
      "groupBoardItems",
      "parseStoredBoardSnapshot",
      "parseStoredBoardOps",
      "applyOfflineOps",
      "applyHubOverlayOps",
      "parseHub86Message",
      "hubMessageFromEntry",
      "markPayloadFromOp",
      "createOffline86RequestId",
      "channelTone",
    ]) {
      expect(model, contract).toContain(contract);
    }
    const view = read("apps/web/src/components/board86/board86-view.tsx");
    for (const contract of [
      "Board86View",
      "Board86ItemCard",
      "Mark86Sheet",
      "Restore86Dialog",
      "PropagationPanel",
      "useVenueRealtime",
      "BOARD86_HUB_CHANNEL",
      "BroadcastChannel",
      "board-offline-banner",
      "board-pending-sync",
      "board-ask-kitchen",
      "board-notice",
      "flushPendingOps",
      "applyOfflineOps",
    ]) {
      expect(view, contract).toContain(contract);
    }
    const panel = read("apps/web/src/components/board86/propagation-panel.tsx");
    for (const contract of [
      "PropagationPanel",
      "board-propagation-",
      "board-channel-",
      "channelTone",
      "StatusDot",
      "retryAria",
    ]) {
      expect(panel, contract).toContain(contract);
    }
    const sheet = read("apps/web/src/components/board86/mark-86-sheet.tsx");
    for (const contract of [
      "Mark86Sheet",
      "board-86-sheet",
      "board-confirm-86",
      "board-reason-",
      "board-ingredient-select",
      "board-affected-items",
      "BOARD86_REASON_ORDER",
      "SegmentedControl",
    ]) {
      expect(sheet, contract).toContain(contract);
    }
    const restore = read("apps/web/src/components/board86/restore-86-dialog.tsx");
    for (const contract of ["Restore86Dialog", "board-restore-dialog", "board-restore-note"]) {
      expect(restore, contract).toContain(contract);
    }
    const page = read("apps/web/src/app/(manager)/86/page.tsx");
    for (const contract of [
      "Board86View",
      "boardAccessModeFromRoles",
      "getTranslations",
      "mark_restore_86",
    ]) {
      expect(page, contract).toContain(contract);
    }
    expect(page).not.toContain("PlaceholderPage");
    const shell = read("apps/web/src/components/manager-shell.tsx");
    for (const contract of ['"/86"', 'navKey: "board"']) {
      expect(shell, contract).toContain(contract);
    }
    const proxy = read("apps/web/src/app/api/venues/[venueId]/86/route.ts");
    expect(proxy).toContain("proxyApiRequest");
    expect(proxy).toContain("forwardCookie: true");
    const restoreProxy = read("apps/web/src/app/api/venues/[venueId]/86/[id]/route.ts");
    expect(restoreProxy).toContain("DELETE");
    const retryProxy = read("apps/web/src/app/api/venues/[venueId]/86/[id]/retry/route.ts");
    expect(retryProxy).toContain("retry");

    const fr = read("packages/i18n/src/messages/fr-CA.ts");
    const en = read("packages/i18n/src/messages/en-CA.ts");
    for (const key of [
      "board: {",
      "markSoldOut",
      "sheetTitle",
      "reasonIngredientMissing",
      "reasonStockOut",
      "reasonQuality",
      "reasonOther",
      "scopeIngredient",
      "affectedTitle",
      "channelKitchen",
      "channelOrdering",
      "channelQr",
      "channelPos",
      "channelDelivery",
      "channelPending",
      "channelDone",
      "channelFailed",
      "retry",
      "offlineBanner",
      "pendingSync",
      "askingKitchen",
      "barOnlyHint",
      "stationPastry",
      "soldOutAria",
    ]) {
      expect(fr, `fr ${key}`).toContain(`${key}`);
      expect(en, `en ${key}`).toContain(`${key}`);
    }

    const integration = read("tests/integration/board86.test.mjs");
    for (const contract of [
      "AT-86-01/02/03/04/05/08",
      "AT-86-06",
      "AT-86-07",
      "AT-86-10/11",
      "item.86ed",
      "item.restored",
      "item_86_propagation",
      "boeuf_braise",
      "off86_",
    ]) {
      expect(integration, contract).toContain(contract);
    }
    const e2e = read("tests/e2e/86-propagation.spec.ts");
    for (const contract of [
      "AT-86-01/02/03/04/05/08",
      "AT-86-06/07",
      "AT-86-10/11",
      "AT-86-09",
      "board-ask-kitchen",
      "board-restore-confirm",
      "vif.board86.outbox",
      "kds-86-strip",
      "Réessayer la propagation POS",
      "Demandez à la cuisine",
    ]) {
      expect(e2e, contract).toContain(contract);
    }
  });
});

describe("STEP-019 offline-first sync", () => {
  it("ships PowerSync/SQLite schema, outbox, conflict log, idempotency, backoff, and DLQ", () => {
    for (const file of [
      "packages/domain/src/sync.ts",
      "packages/domain/src/sync.test.ts",
      "packages/db/src/powersync.ts",
      "packages/db/src/powersync.test.ts",
      "packages/db/migrations/0011_offline_sync.sql",
      "apps/api/src/sync/sync.ts",
      "apps/api/src/sync/sync.service.ts",
      "apps/api/src/sync/sync.controller.ts",
      "apps/api/src/sync/sync.module.ts",
      "apps/web/src/features/sync/model.ts",
      "apps/web/src/features/sync/model.test.ts",
      "apps/web/src/features/sync/client.ts",
      "apps/web/src/features/sync/context.tsx",
      "apps/web/src/features/sync/components/sync-pill.tsx",
      "apps/web/src/features/sync/components/sync-offline-banner.tsx",
      "apps/web/src/features/sync/components/sync-conflict-panel.tsx",
      "apps/tablet/src/features/sync/model.ts",
      "apps/tablet/src/features/sync/model.test.ts",
      "apps/tablet/src/features/sync/api.ts",
      "scripts/chaos.mjs",
      "tests/integration/sync.test.mjs",
      "tests/e2e/sync.spec.ts",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }

    const rootPackage = readJson<{ scripts: Record<string, string> }>("package.json");
    expect(rootPackage.scripts["test:sync"]).toContain("tests/integration/sync.test.mjs");
    expect(rootPackage.scripts["test:sync"]).toContain("packages/domain/src/sync.test.ts");
    expect(rootPackage.scripts["test:chaos"]).toContain("scripts/chaos-suite.mjs");

    const domain = read("packages/domain/src/sync.ts");
    for (const contract of [
      "SERVER_AUTHORITATIVE_DOMAINS",
      "CLIENT_SYNC_EVENT_TYPES",
      "DEFAULT_SYNC_MAX_ATTEMPTS",
      "classifyServerAuthoritativeDomain",
      "syncOfflinePolicy",
      "outboxFailureOutcome",
      "deriveSyncUiState",
      "resolveTableFieldLww",
      "MAX_CLOCK_SKEW_MS",
    ]) {
      expect(domain, contract).toContain(contract);
    }
    const domainPackage = read("packages/domain/package.json");
    expect(domainPackage).toContain('"./sync"');
    expect(read("packages/domain/src/rbac.ts")).toContain("resolve_sync_conflicts");

    const powersync = read("packages/db/src/powersync.ts");
    for (const contract of [
      "POWERSYNC_SCHEMA",
      "POWERSYNC_SQLITE_DDL",
      "LocalSyncStore",
      "node:sqlite",
      "local_sync_outbox",
      "local_sync_conflict",
      "recordFailure",
      "dead_lettered_at",
      "server_authoritative",
    ]) {
      expect(powersync, contract).toContain(contract);
    }
    const migration = read("packages/db/migrations/0011_offline_sync.sql");
    for (const contract of [
      "sync_outbox",
      "origin",
      "max_attempts",
      "next_attempt_at",
      "dead_lettered_at",
      "sync_conflict",
      "resolution_note",
      "resolved_by",
      "resolved_at",
    ]) {
      expect(migration, contract).toContain(contract);
    }
    const schema = read("packages/db/src/schema.ts");
    for (const contract of [
      "maxAttempts",
      "nextAttemptAt",
      "deadLetteredAt",
      "resolutionNote",
      "resolvedBy",
    ]) {
      expect(schema, contract).toContain(contract);
    }

    const service = read("apps/api/src/sync/sync.service.ts");
    for (const contract of [
      "resolve_sync_conflicts",
      "syncOfflinePolicy",
      "payload_hash_mismatch",
      "server_authoritative",
      "pg_advisory_xact_lock",
      "sync_conflict",
      "sync.outbox.dlq",
      "outboxFailureOutcome",
      "resolveTableFieldLww",
      "sync.conflict",
      "first_write_wins",
    ]) {
      expect(service, contract).toContain(contract);
    }
    const controller = read("apps/api/src/sync/sync.controller.ts");
    for (const contract of [
      '@Controller("v1/venues/:venueId/sync")',
      '@Get("status")',
      '@Get("conflicts")',
      '@Post("conflicts/:id/resolve")',
      '@Post("push")',
      '@Post("retry")',
      '@Post("process")',
      '@Get("outbox")',
    ]) {
      expect(controller, contract).toContain(contract);
    }
    expect(read("apps/api/src/app.module.ts")).toContain("SyncModule");
    expect(read("apps/api/src/ordering/ordering.service.ts")).toContain("order.sent");
    expect(read("apps/api/src/host-board/host-board.service.ts")).toContain("clientRequestId");

    const model = read("apps/web/src/features/sync/model.ts");
    for (const contract of [
      "deriveSyncUiState",
      "parseSyncStatus",
      "parseSyncConflictList",
      "enqueueLocalSyncEntry",
      "blockedOfflineExplanationKey",
      "conflictTitleKey",
      "countLocalPendingOps",
    ]) {
      expect(model, contract).toContain(contract);
    }
    const pill = read("apps/web/src/features/sync/components/sync-pill.tsx");
    for (const contract of [
      "SyncPill",
      'data-testid="sync-pill"',
      "data-sync-state",
      "sync-popover",
      "sync-retry",
      "vif-sync-pulse",
      "sync-conflict-count",
    ]) {
      expect(pill, contract).toContain(contract);
    }
    const shell = read("apps/web/src/components/manager-shell.tsx");
    for (const contract of ["SyncProvider", "SyncPill", "SyncConflictPanel", "SyncOfflineBanner"]) {
      expect(shell, contract).toContain(contract);
    }
    const conflictPanel = read("apps/web/src/features/sync/components/sync-conflict-panel.tsx");
    for (const contract of [
      "SyncConflictPanel",
      "<aside",
      "sync-conflict-panel",
      "sync-resolve-keep_remote",
      "sync-resolve-dismissed",
      "conflictTitleKey",
    ]) {
      expect(conflictPanel, contract).toContain(contract);
    }
    const banner = read("apps/web/src/features/sync/components/sync-offline-banner.tsx");
    for (const contract of ["SyncOfflineBanner", "sync-offline-banner", "offlineBannerDismiss"]) {
      expect(banner, contract).toContain(contract);
    }
    for (const route of [
      "apps/web/src/app/api/venues/[venueId]/sync/status/route.ts",
      "apps/web/src/app/api/venues/[venueId]/sync/conflicts/route.ts",
      "apps/web/src/app/api/venues/[venueId]/sync/conflicts/[id]/resolve/route.ts",
      "apps/web/src/app/api/venues/[venueId]/sync/push/route.ts",
    ]) {
      expect(read(route), route).toContain("proxyApiRequest");
    }

    const tabletModel = read("apps/tablet/src/features/sync/model.ts");
    for (const contract of [
      "deriveTabletSyncState",
      "createHostOfflineSeatOp",
      "parseStoredHostOutbox",
      "seatSyncEntryFromOp",
      "parseTabletSyncPushResponse",
      "hostSeatOutboxKey",
    ]) {
      expect(tabletModel, contract).toContain(contract);
    }
    const tabletHook = read("apps/tablet/src/features/host/use-host-board.ts");
    for (const contract of [
      "AsyncStorage",
      "pushTabletSync",
      "clientRequestId",
      "flushOutbox",
      "conflictCount",
      "deriveTabletSyncState",
      "offlineBlocked",
    ]) {
      expect(tabletHook, contract).toContain(contract);
    }
    expect(read("apps/tablet/src/features/ordering/use-ordering.ts")).toContain(
      "fetchTabletSyncStatus",
    );
    const topbar = read("apps/tablet/src/components/topbar.tsx");
    for (const contract of [
      "TopbarSyncState",
      '"conflict"',
      "sync-details",
      "sync.pendingCount",
      "sync.retry",
    ]) {
      expect(topbar, contract).toContain(contract);
    }
    const kdsHook = read("apps/kds/src/features/kds/use-kds.ts");
    for (const contract of ['"conflict"', "fetchKdsSyncStatus", "conflictCount", "sync.conflict"]) {
      expect(kdsHook, contract).toContain(contract);
    }
    expect(read("apps/kds/src/components/pass-shell.tsx")).toContain("kds.conflict");

    const fr = read("packages/i18n/src/messages/fr-CA.ts");
    const en = read("packages/i18n/src/messages/en-CA.ts");
    for (const key of [
      "sync: {",
      "online:",
      "syncing:",
      "offline:",
      "conflict:",
      "conflictCount:",
      "lastSync:",
      "pendingCount:",
      "retry:",
      "offlineBanner:",
      "conflictsTitle:",
      "conflictsEmptyTitle:",
      "conflictTableSeat:",
      "conflictIdempotency:",
      "conflictTableField:",
      "conflictLocal:",
      "conflictRemote:",
      "resolveKeepRemote:",
      "resolveDismiss:",
      "authoritativeNote:",
      "offlineBlockedNote:",
      "reservationsOffline:",
      "paymentsOffline:",
      "fiscalOffline:",
    ]) {
      expect(fr, `fr ${key}`).toContain(`${key}`);
      expect(en, `en ${key}`).toContain(`${key}`);
    }
    expect(fr).toContain('conflict: "Conflit"');
    expect(en).toContain('conflict: "Conflict"');

    const integration = read("tests/integration/sync.test.mjs");
    for (const contract of [
      "AT-SYNC-02/03/08",
      "AT-SYNC-04/AT-FLOOR-16/AT-CHAOS-10",
      "AT-SYNC-05",
      "AT-SYNC-09",
      "payload_hash_mismatch",
      "sync_conflict",
      "keep_remote",
      "sync.outbox.dlq",
    ]) {
      expect(integration, contract).toContain(contract);
    }
    const e2e = read("tests/e2e/sync.spec.ts");
    for (const contract of [
      "sync-conflict-panel",
      "sync-resolve-keep_remote",
      "sync-offline-banner",
      "AT-SYNC-04",
      "AT-FLOOR-16",
      "data-sync-state",
      "sync-offline-block-note",
    ]) {
      expect(e2e, contract).toContain(contract);
    }
    const chaos = read("scripts/chaos.mjs");
    for (const contract of [
      "OUTAGE_MINUTES = 30",
      "LocalSyncStore",
      "wan-outage",
      "replayMs",
      "order.send",
      "table.seat",
      "sync_conflict",
    ]) {
      expect(chaos, contract).toContain(contract);
    }
  });
});

describe("STEP-020 Venue Hub", () => {
  it("ships the Fastify hub with SQLite, WebSocket, mDNS discovery, health, spooler, sync agent, and logs", () => {
    for (const file of [
      "apps/hub/src/index.ts",
      "apps/hub/src/main.ts",
      "apps/hub/src/config.ts",
      "apps/hub/src/logger.ts",
      "apps/hub/src/logger.test.ts",
      "apps/hub/src/db.ts",
      "apps/hub/src/discovery.ts",
      "apps/hub/src/realtime.ts",
      "apps/hub/src/print-spooler.ts",
      "apps/hub/src/sync-agent.ts",
      "apps/hub/src/server.ts",
      "apps/hub/src/schemas.ts",
      "apps/hub/src/installer.ts",
      "apps/hub/src/install-cli.ts",
      "apps/hub/vitest.config.ts",
      "apps/hub/src/config.test.ts",
      "apps/hub/src/installer.test.ts",
      "apps/hub/src/discovery.test.ts",
      "apps/hub/src/sync-agent.test.ts",
      "apps/hub/src/print-spooler.test.ts",
      "apps/hub/src/server.test.ts",
      "apps/hub/src/realtime.test.ts",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }

    const hubPackage = readJson<{
      scripts: Record<string, string>;
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    }>("apps/hub/package.json");
    expect(hubPackage.scripts.start).toBe("node dist/main.js");
    expect(hubPackage.scripts.test).toContain("vitest run");
    expect(hubPackage.scripts["install:mac"]).toContain("--platform launchd");
    expect(hubPackage.scripts["install:linux"]).toContain("--platform systemd");
    for (const dependency of [
      "fastify",
      "pino",
      "ws",
      "bonjour-service",
      "zod",
      "@vif/db",
      "@vif/domain",
    ]) {
      expect(hubPackage.dependencies[dependency], dependency).toBeTruthy();
    }
    expect(hubPackage.dependencies.fastify).toBe("5.12.8");
    expect(hubPackage.dependencies.ws).toBe("8.23.4");
    expect(hubPackage.dependencies["bonjour-service"]).toBe("1.4.4");
    expect(hubPackage.dependencies["@vif/db"]).toBe("workspace:*");
    expect(hubPackage.devDependencies.vitest).toBe("5.1.2");

    const config = read("apps/hub/src/config.ts");
    for (const contract of [
      'HUB_MDNS_SERVICE = "vif-hub"',
      'HUB_MDNS_SERVICE_TYPE = "_vif-hub._tcp.local"',
      'HUB_DEFAULT_HOSTNAME = "hub.local"',
      "HUB_DEFAULT_PORT = 4000",
      "HUB_DEFAULT_VENUE_ID",
      "HUB_SYNC_TOKEN",
      "HUB_PRINTER_MODE",
      "HUB_LOG_FILE",
      "loadHubEnv",
      "resolveHubConfig",
    ]) {
      expect(config, contract).toContain(contract);
    }
    const index = read("apps/hub/src/index.ts");
    for (const contract of [
      "APP_ID",
      "createHub",
      "HubStore",
      "HubDiscovery",
      "HubRealtime",
      "PrintSpooler",
      "HubSyncAgent",
      "createInstallPlan",
      "renderLaunchdPlist",
      "renderSystemdUnit",
      "writeInstallPlan",
    ]) {
      expect(index, contract).toContain(contract);
    }
    const server = read("apps/hub/src/server.ts");
    for (const contract of [
      "createHub",
      'app.get("/health"',
      '"/.well-known/vif-hub"',
      '"/discover"',
      '"/v1/venues/:venueId/sync/push"',
      '"/v1/venues/:venueId/sync/status"',
      '"/v1/venues/:venueId/sync/outbox"',
      '"/v1/venues/:venueId/sync/retry"',
      '"/v1/venues/:venueId/sync/flush"',
      '"/v1/venues/:venueId/sync/conflicts"',
      '"/v1/venues/:venueId/events"',
      '"/v1/venues/:venueId/print/jobs"',
      "checks: {",
      "database,",
      "disk,",
      "printer,",
      "syncLagMs",
      "server_authoritative",
      "access-control-allow-origin",
      "payload_hash_mismatch",
      'authority: "local"',
    ]) {
      expect(server, contract).toContain(contract);
    }
    const db = read("apps/hub/src/db.ts");
    for (const contract of [
      "HUB_SQLITE_DDL",
      "hub_meta",
      "hub_event",
      "print_printer",
      "print_job",
      "LocalSyncStore",
      "recordConflict",
      "resolveConflict",
      "appendEvent",
      "listEvents",
      "enqueuePrintJob",
      "recoverInterruptedPrintJobs",
      "outboxFailureOutcome",
      "printCounts",
      "checkDatabase",
    ]) {
      expect(db, contract).toContain(contract);
    }
    const discovery = read("apps/hub/src/discovery.ts");
    for (const contract of [
      "BonjourDiscoveryAdvertiser",
      "HubDiscovery",
      "createDiscoveryDocument",
      "mdnsTxtRecord",
      "publish",
      "unpublish",
      "mDNS",
      "wsUrl",
    ]) {
      expect(discovery, contract).toContain(contract);
    }
    const realtime = read("apps/hub/src/realtime.ts");
    for (const contract of [
      "WebSocketServer",
      'pathname !== "/ws"',
      "lastEventId",
      "handleSubscribe",
      "welcome",
      "subscribed",
      "presence",
      "ping",
      "pong",
      "listEvents",
      "EventIdempotencyConflictError",
    ]) {
      expect(realtime, contract).toContain(contract);
    }
    const syncAgent = read("apps/hub/src/sync-agent.ts");
    for (const contract of [
      "HubSyncAgent",
      "wan_unreachable",
      "cloud_auth_failed",
      "cloud_rejected_",
      "/sync/push",
      "/health",
      "markSynced",
      "markConflict",
      "markRejected",
      "markBlocked",
      "markDeadLetter",
      "recordFailure",
      "recordConflict",
      "sync.entry.synced",
      "sync.conflict",
      "sync.entry.dlq",
      "sync.status",
      "recordFailure",
    ]) {
      expect(syncAgent, contract).toContain(contract);
    }
    const spooler = read("apps/hub/src/print-spooler.ts");
    for (const contract of [
      "PrintSpooler",
      "SandboxFilePrinterTransport",
      "DisabledPrinterTransport",
      "processDue",
      "recoverInterruptedPrintJobs",
      "print.job.queued",
      "print.job.printed",
      "print.job.failed",
      "print.job.dlq",
      "printer_offline",
    ]) {
      expect(spooler, contract).toContain(contract);
    }
    const logger = read("apps/hub/src/logger.ts");
    for (const contract of [
      "pino",
      "HUB_LOG_REDACT_PATHS",
      "HUB_SYNC_TOKEN",
      "[redacted]",
      "HUB_LOG_FILE",
      "multistream",
    ]) {
      expect(logger, contract).toContain(contract);
    }
  });

  it("documents launchd/systemd installer, LAN discovery, tablet resolver, and WAN-outage integration", () => {
    const installer = read("apps/hub/src/installer.ts");
    for (const contract of [
      "RunAtLoad",
      "KeepAlive",
      "Restart=always",
      "RestartSec=5",
      "WantedBy=multi-user.target",
      "launchctl bootstrap",
      "systemctl enable --now",
      "StandardOutPath",
      "StandardErrorPath",
      "renderLaunchdPlist",
      "renderSystemdUnit",
      "writeInstallPlan",
    ]) {
      expect(installer, contract).toContain(contract);
    }
    const cli = read("apps/hub/src/install-cli.ts");
    for (const contract of [
      "--platform",
      "--print",
      "--write",
      "--apply",
      "launchd",
      "systemd",
      "spawnSync",
    ]) {
      expect(cli, contract).toContain(contract);
    }
    const docs = read("docs/venue-hub.md");
    for (const contract of [
      "STEP-020",
      "Mac mini",
      "launchd",
      "launchctl bootstrap",
      "RunAtLoad",
      "KeepAlive",
      "systemd",
      "Restart=always",
      "WantedBy=multi-user.target",
      "hub.local",
      "_vif-hub._tcp.local",
      "/.well-known/vif-hub",
      "/health",
      "HUB_SYNC_TOKEN",
      "curl --resolve hub.local:4000:127.0.0.1 http://hub.local:4000/health",
      "print spooler",
      "Print spooler",
      "WAN",
      "LTE",
      "sqlite3",
      "Backup and recovery",
      "AT-SYNC-07",
      "AT-SYNC-11",
    ]) {
      expect(docs, contract).toContain(contract);
    }

    const hubDiscovery = read("apps/tablet/src/features/sync/hub-discovery.ts");
    for (const contract of [
      "discoverHub",
      "parseHubDiscovery",
      "hubDiscoveryCandidates",
      "/.well-known/vif-hub",
      "http://hub.local:4000",
      "wsUrl",
      "EXPO_PUBLIC_HUB_URL",
      '"vif-hub"',
    ]) {
      expect(hubDiscovery, contract).toContain(contract);
    }
    expect(existsSync(join(root, "apps/tablet/src/features/sync/hub-discovery.test.ts"))).toBe(
      true,
    );
    const integration = read("tests/integration/hub.test.mjs");
    for (const contract of [
      "AT-SYNC-01/02/04/06/07/10",
      "createHub",
      "sync/flush",
      "print/jobs",
      "cloud_sync_conflict",
      "wan_unreachable",
      "checks.sync",
      "syncLagMs",
      "table_session",
      "order_send",
    ]) {
      expect(integration, contract).toContain(contract);
    }
    const envExample = read(".env.example");
    for (const contract of [
      "HUB_PORT=4000",
      "HUB_SYNC_TOKEN=",
      "HUB_MDNS_HOST=hub.local",
      "HUB_PRINTER_MODE=sandbox",
    ]) {
      expect(envExample, contract).toContain(contract);
    }
    expect(read(".gitignore")).toContain(".hub-data/");
  });
});

describe("STEP-021 printing", () => {
  it("ships ESC/POS Epson/Star templates, allergen-aware FR/EN copy, routing, spooler alerts, and emulator", () => {
    for (const file of [
      "packages/domain/src/printing.ts",
      "packages/domain/src/printing.test.ts",
      "apps/hub/src/printing.ts",
      "apps/hub/src/printer.test.ts",
      "apps/kds/src/features/kds/printers.ts",
      "apps/kds/src/features/kds/printers.test.ts",
      "docs/printing.md",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }
    const rootPackage = readJson<{ scripts: Record<string, string> }>("package.json");
    expect(rootPackage.scripts["test:print"]).toContain("packages/domain/src/printing.test.ts");
    expect(rootPackage.scripts["test:print"]).toContain("apps/hub/src/printer.test.ts");
    expect(rootPackage.scripts["test:print"]).toContain(
      "apps/kds/src/features/kds/printers.test.ts",
    );
    expect(read("packages/domain/package.json")).toContain('"./printing"');

    const domain = read("packages/domain/src/printing.ts");
    for (const contract of [
      'PRINT_DOCUMENT_KINDS = ["kitchen_ticket", "non_fiscal_receipt"]',
      "PRINTER_VENDORS",
      "LegalBillNotSupportedError",
      "assertPrintableDocumentKind",
      "DEFAULT_STATION_PRINTER_MAP",
      "routeStationToPrinter",
      "renderKitchenTicketDocument",
      "renderNonFiscalReceiptDocument",
      "ESCPOS_PROFILES",
      "renderEscPos",
      "emulateEscPos",
      "encodePrinterText",
      "guestAllergens",
      "nonFiscalNotice",
      "0x1d, 0x56, 0x42, 0x00",
      "0x1b, 0x64, 0x03",
    ]) {
      expect(domain, contract).toContain(contract);
    }
    expect(domain).not.toMatch(/kind:\s*"legal_bill"/);

    const i18nFr = read("packages/i18n/src/messages/fr-CA.ts");
    const i18nEn = read("packages/i18n/src/messages/en-CA.ts");
    for (const key of [
      "printing: {",
      "kitchenTicketTitle:",
      "receiptTitle:",
      "nonFiscalNotice:",
      "guestAllergens:",
      "allergens:",
      "printerFallback:",
      "printerAlertLabel:",
      "printerStatusAria:",
    ]) {
      expect(i18nFr, `fr ${key}`).toContain(key);
      expect(i18nEn, `en ${key}`).toContain(key);
    }
    expect(i18nFr).toContain("Reçu de service — non fiscal");
    expect(i18nEn).toContain("Service receipt — non-fiscal");
    expect(i18nFr).toContain("Document non fiscal.");
    expect(i18nEn).toContain("Non-fiscal document.");

    const hubPrinting = read("apps/hub/src/printing.ts");
    for (const contract of [
      "HubPrintingService",
      "printTemplateMessages",
      "printKitchenTicket",
      "printNonFiscalReceipt",
      "renderKitchenTicketDocument",
      "renderNonFiscalReceiptDocument",
      "renderEscPos",
      "routeFor",
      "fallback",
      "publishFallback",
      "kds.printerFallback",
      "messages.kitchenTicketTitle",
      "messages.receiptTitle",
    ]) {
      expect(hubPrinting, contract).toContain(contract);
    }
    const spooler = read("apps/hub/src/print-spooler.ts");
    for (const contract of [
      "EmulatorPrinterTransport",
      "TcpPrinterTransport",
      "createConnection",
      "emulateEscPos",
      "print.alert",
      "print.fallback",
      "print.job.dlq",
      "print.job.failed",
      "printer_offline",
      "print.job.printed",
      "isPrinterOnline",
      "allStatuses",
    ]) {
      expect(spooler, contract).toContain(contract);
    }
    const hubServer = read("apps/hub/src/server.ts");
    for (const contract of [
      "/v1/venues/:venueId/print/documents",
      "/v1/venues/:venueId/print/kitchen-tickets",
      "/v1/venues/:venueId/print/receipts",
      "/v1/venues/:venueId/print/alerts",
      "legal_bill_not_supported",
      "spooler.allStatuses",
      "printing.routes",
      "listPrintAlerts",
      "alertCount",
    ]) {
      expect(hubServer, contract).toContain(contract);
    }
    const hubDb = read("apps/hub/src/db.ts");
    for (const contract of [
      "document_kind",
      "printer_vendor",
      "content_base64",
      "listPrintAlerts",
      "print_job_dlq",
      "printer_offline",
      "PrintAlertRecord",
    ]) {
      expect(hubDb, contract).toContain(contract);
    }
    const hubConfig = read("apps/hub/src/config.ts");
    for (const contract of [
      "HUB_PRINTERS",
      "HUB_PRINTER_ROUTES",
      "HUB_PRINT_LOCALE",
      "HUB_PRINT_TIMEZONE",
      "parsePrinters",
      "parsePrinterRoutes",
    ]) {
      expect(hubConfig, contract).toContain(contract);
    }
    expect(read("apps/hub/package.json")).toContain('"@vif/i18n": "workspace:*"');
    expect(read(".env.example")).toContain("HUB_PRINT_LOCALE=fr-CA");
    expect(read(".env.example")).toContain("HUB_PRINT_TIMEZONE=America/Toronto");

    const kdsPrinters = read("apps/kds/src/features/kds/printers.ts");
    for (const contract of [
      "parseHubPrintStatus",
      "printerSummaryLabelKey",
      "printerAlertLabelKey",
      "kdsHubBaseUrl",
      "fallbackActive",
      "VITE_HUB_URL",
      "hub.local",
    ]) {
      expect(kdsPrinters, contract).toContain(contract);
    }
    const kdsApi = read("apps/kds/src/features/kds/api.ts");
    expect(kdsApi).toContain("fetchHubPrintStatus");
    expect(kdsApi).toContain("/print/status");
    const kdsHook = read("apps/kds/src/features/kds/use-kds.ts");
    for (const contract of ["refreshPrinterStatus", "printerState", "fetchHubPrintStatus"]) {
      expect(kdsHook, contract).toContain(contract);
    }
    const passShell = read("apps/kds/src/components/pass-shell.tsx");
    for (const contract of [
      "kds-printer-status",
      "kds-printer-strip",
      "kds-printer-alert-count",
      "kds.printerFallback",
      "kds.printerAlertLabel",
      "printerSummaryLabelKey",
      "Printer",
    ]) {
      expect(passShell, contract).toContain(contract);
    }

    const docs = read("docs/printing.md");
    for (const contract of [
      "STEP-021",
      "ESC/POS",
      "Epson",
      "Star",
      "No legal bill template",
      "CP858",
      "HUB_PRINTERS",
      "HUB_PRINTER_ROUTES",
      "print/kitchen-tickets",
      "print/receipts",
      "print/documents",
      "print/status",
      "print.alert",
      "print.fallback",
      "test emulator",
      "test:print",
      "allergen",
      "KDS fallback",
    ]) {
      expect(docs, contract).toContain(contract);
    }
  });
});

describe("STEP-022 Lightspeed integration", () => {
  it("ships the sandbox adapter, OAuth crypto, migration, API routes, webhook handling, hooks, and sync status UI", () => {
    for (const file of [
      "packages/integrations/src/index.ts",
      "packages/integrations/src/types.ts",
      "packages/integrations/src/lightspeed-sandbox.ts",
      "packages/integrations/src/crypto.ts",
      "packages/integrations/src/retry.ts",
      "packages/integrations/src/reconciliation.ts",
      "packages/integrations/src/integrations.test.ts",
      "packages/db/migrations/0012_lightspeed_integration.sql",
      "apps/api/src/integrations/integrations.module.ts",
      "apps/api/src/integrations/lightspeed.ts",
      "apps/api/src/integrations/lightspeed.service.ts",
      "apps/api/src/integrations/lightspeed.controller.ts",
      "apps/api/src/integrations/lightspeed-webhook.controller.ts",
      "apps/web/src/features/integrations/model.ts",
      "apps/web/src/features/integrations/model.test.ts",
      "apps/web/src/features/integrations/client.ts",
      "apps/web/src/components/integrations/lightspeed-panel.tsx",
      "apps/web/src/app/(manager)/settings/page.tsx",
      "apps/web/src/app/api/venues/[venueId]/integrations/lightspeed/status/route.ts",
      "apps/web/src/app/api/venues/[venueId]/integrations/lightspeed/connect/route.ts",
      "apps/web/src/app/api/venues/[venueId]/integrations/lightspeed/disconnect/route.ts",
      "apps/web/src/app/api/venues/[venueId]/integrations/lightspeed/sync/route.ts",
      "apps/web/src/app/api/venues/[venueId]/integrations/lightspeed/retry/route.ts",
      "tests/integration/lightspeed.test.mjs",
      "tests/e2e/pos-sync.spec.ts",
      "docs/lightspeed.md",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }

    const rootPackage = readJson<{ scripts: Record<string, string> }>("package.json");
    expect(rootPackage.scripts["test:integration"]).toContain(
      "vitest run --config vitest.db.config.ts",
    );
    expect(read("apps/api/package.json")).toContain('"@vif/integrations": "workspace:*"');
    expect(read("packages/integrations/src/index.ts")).not.toContain("PLACEHOLDER");
    expect(read("packages/integrations/src/index.ts")).not.toContain("PACKAGE_ID");

    const integrationPackage = read("packages/integrations/src/index.ts");
    for (const contract of [
      'export * from "./crypto.js"',
      'export * from "./lightspeed-sandbox.js"',
      'export * from "./reconciliation.js"',
      'export * from "./retry.js"',
      'export * from "./types.js"',
    ]) {
      expect(integrationPackage, contract).toContain(contract);
    }
    const sandbox = read("packages/integrations/src/lightspeed-sandbox.ts");
    for (const contract of [
      "LightspeedSandboxClient",
      "exchangeAuthorizationCode",
      "refreshAccessToken",
      "syncMenu",
      "syncTables",
      "injectOrder",
      "syncCheck",
      "getSalesReport",
      "signLightspeedWebhook",
      "verifyLightspeedWebhookSignature",
      "DEFAULT_CATALOG_ITEM_NAMES",
      "no_lightspeed_match",
      "timingSafeEqual",
    ]) {
      expect(sandbox, contract).toContain(contract);
    }
    const crypto = read("packages/integrations/src/crypto.ts");
    for (const contract of [
      "aes-256-gcm",
      "encryptIntegrationSecret",
      "decryptIntegrationSecret",
      "randomBytes",
      "IntegrationSecretError",
    ]) {
      expect(crypto, contract).toContain(contract);
    }
    const retry = read("packages/integrations/src/retry.ts");
    for (const contract of [
      "INTEGRATION_MAX_ATTEMPTS = 6",
      "INTEGRATION_RETRY_BASE_MS = 1000",
      "INTEGRATION_RETRY_MAX_MS = 300_000",
      "integrationRetryDelayMs",
      "integrationFailureOutcome",
      "deadLettered",
    ]) {
      expect(retry, contract).toContain(contract);
    }
    const reconciliation = read("packages/integrations/src/reconciliation.ts");
    for (const contract of [
      "SALES_RECONCILIATION_TOLERANCE_BPS = 100",
      "reconcileSalesTotals",
      "varianceBps",
      "discrepancies",
    ]) {
      expect(reconciliation, contract).toContain(contract);
    }

    const migration = read("packages/db/migrations/0012_lightspeed_integration.sql");
    for (const table of [
      "integration_oauth_token",
      "integration_entity_map",
      "integration_job",
      "integration_sales_reconciliation",
    ]) {
      expect(migration, table).toContain(`CREATE TABLE "${table}"`);
      expect(migration, `${table} RLS`).toContain(
        `ALTER TABLE "${table}" FORCE ROW LEVEL SECURITY`,
      );
      expect(migration, `${table} grant`).toContain(
        `GRANT SELECT, INSERT, UPDATE, DELETE ON "${table}" TO vif_app`,
      );
    }
    expect(migration).toContain('CONSTRAINT "integration_job_status_valid" CHECK');
    expect(migration).toContain('CONSTRAINT "integration_sales_reconciliation_status_valid" CHECK');
    const schema = read("packages/db/src/schema.ts");
    for (const contract of [
      "integrationOauthToken",
      "integrationEntityMap",
      "integrationJob",
      "integrationSalesReconciliation",
      "tokenCiphertext",
      "idempotencyKey",
      "varianceBps",
    ]) {
      expect(schema, contract).toContain(contract);
    }

    const env = read("apps/api/src/env.ts");
    for (const contract of [
      "LIGHTSPEED_MODE",
      "INTEGRATION_ENCRYPTION_KEY",
      "LIGHTSPEED_WEBHOOK_SECRET",
      "resolveIntegrationsConfig",
      "integrations: IntegrationsConfig",
    ]) {
      expect(env, contract).toContain(contract);
    }
    const envExample = read(".env.example");
    for (const contract of [
      "LIGHTSPEED_MODE=sandbox",
      "LIGHTSPEED_WEBHOOK_SECRET=",
      "INTEGRATION_ENCRYPTION_KEY=",
    ]) {
      expect(envExample, contract).toContain(contract);
    }

    const service = read("apps/api/src/integrations/lightspeed.service.ts");
    for (const contract of [
      "manage_integrations",
      "LightspeedSandboxClient",
      "encryptTokens",
      "decryptTokens",
      "ensureAccessToken",
      "reauth_required",
      "integration.lightspeed.connected",
      "integration.lightspeed.disconnected",
      "integration.lightspeed.token_refreshed",
      "integration.lightspeed.reauth_required",
      "integration.lightspeed.menu_synced",
      "integration.lightspeed.tables_synced",
      "integration.lightspeed.order_injected",
      "integration.lightspeed.check_synced",
      "integration.lightspeed.sales_reconciled",
      "integration.lightspeed.resynced",
      "integration.lightspeed.retried",
      "integration.lightspeed.job_dlq",
      "integration.webhook.rejected",
      "integration.webhook.processed",
      "reconcileSalesTotals",
      "verifyLightspeedWebhookSignature",
      "order.inject:",
      "menu.publish:",
      "onMenuPublished",
      "onOrderSent",
      "onCheckTransition",
      "vault://encrypted/",
      "serviceDayBounds",
    ]) {
      expect(service, contract).toContain(contract);
    }
    const controller = read("apps/api/src/integrations/lightspeed.controller.ts");
    for (const contract of [
      '@Controller("v1/venues/:venueId/integrations/lightspeed")',
      '@Post("connect")',
      '@Post("disconnect")',
      '@Get("status")',
      '@Post("sync")',
      '@Post("retry")',
    ]) {
      expect(controller, contract).toContain(contract);
    }
    const webhookController = read("apps/api/src/integrations/lightspeed-webhook.controller.ts");
    for (const contract of [
      '@Controller("v1/webhooks")',
      '@Post("lightspeed")',
      "x-lightspeed-signature",
      "handleWebhook",
    ]) {
      expect(webhookController, contract).toContain(contract);
    }
    for (const file of [
      "apps/api/src/menus/menus.service.ts",
      "apps/api/src/ordering/ordering.service.ts",
      "apps/api/src/checks/checks.service.ts",
    ]) {
      expect(read(file), file).toContain("LightspeedService");
    }
    expect(read("apps/api/src/app.module.ts")).toContain("IntegrationsModule");
    expect(read("apps/api/src/menus/menus.module.ts")).toContain("IntegrationsModule");
    expect(read("apps/api/src/ordering/ordering.module.ts")).toContain("IntegrationsModule");
    expect(read("apps/api/src/checks/checks.module.ts")).toContain("IntegrationsModule");

    const model = read("apps/web/src/features/integrations/model.ts");
    for (const contract of [
      "parseLightspeedStatus",
      "lightspeedStateLabelKey",
      "lightspeedStateTone",
      "lightspeedJobTypeKey",
      "lightspeedJobStatusKey",
      "lightspeedErrorKey",
      "discrepancyFieldKey",
      "formatVariancePercent",
      "formatMoneyCents",
    ]) {
      expect(model, contract).toContain(contract);
    }
    const client = read("apps/web/src/features/integrations/client.ts");
    for (const contract of [
      "fetchLightspeedStatus",
      "connectLightspeed",
      "disconnectLightspeed",
      "syncLightspeed",
      "retryLightspeed",
      "LightspeedApiError",
    ]) {
      expect(client, contract).toContain(contract);
    }
    const panel = read("apps/web/src/components/integrations/lightspeed-panel.tsx");
    for (const contract of [
      "LightspeedPanel",
      'data-testid="lightspeed-panel"',
      'data-testid="lightspeed-status"',
      'data-testid="lightspeed-connect"',
      'data-testid="lightspeed-disconnect"',
      'data-testid="lightspeed-sync"',
      'data-testid="lightspeed-retry"',
      'data-testid="lightspeed-errors"',
      'data-testid="lightspeed-unmatched"',
      'data-testid="lightspeed-reconciliation"',
      'data-testid="lightspeed-discrepancies"',
      'useTranslations("integrations")',
    ]) {
      expect(panel, contract).toContain(contract);
    }
    for (const route of ["status", "connect", "disconnect", "sync", "retry"]) {
      const file = `apps/web/src/app/api/venues/[venueId]/integrations/lightspeed/${route}/route.ts`;
      expect(read(file), route).toContain("proxyApiRequest");
    }

    const fr = read("packages/i18n/src/messages/fr-CA.ts");
    const en = read("packages/i18n/src/messages/en-CA.ts");
    for (const key of [
      "integrations: {",
      "title:",
      "sandboxBadge:",
      "stateConnected:",
      "stateDisconnected:",
      "stateWarning:",
      "stateReauth:",
      "connect:",
      "disconnect:",
      "sync:",
      "retry:",
      "menuSyncTitle:",
      "unmatchedTitle:",
      "tablesTitle:",
      "reconciliationTitle:",
      "reconciliationMatched:",
      "reconciliationDiscrepancy:",
      "discrepancyTitle:",
      "errorsTitle:",
      "errorReauth:",
      "errorUnavailable:",
      "jobStatusDlq:",
    ]) {
      expect(fr, `fr ${key}`).toContain(key);
      expect(en, `en ${key}`).toContain(key);
    }
    expect(fr).toContain("Réautorisation requise");
    expect(en).toContain("Reauthorization required");

    const integration = read("tests/integration/lightspeed.test.mjs");
    for (const contract of [
      "AT-INT-01",
      "AT-INT-02",
      "AT-INT-03",
      "AT-INT-04",
      "AT-INT-05",
      "AT-INT-06",
      "AT-INT-12",
      "lightspeed_unavailable",
      "integration.lightspeed.job_dlq",
      "integration.webhook.rejected",
      "integration.lightspeed.sales_reconciled",
    ]) {
      expect(integration, contract).toContain(contract);
    }
    const e2e = read("tests/e2e/pos-sync.spec.ts");
    for (const contract of [
      "lightspeed-panel",
      "lightspeed-connect",
      "lightspeed-disconnect",
      "lightspeed-sync",
      "lightspeed-retry",
      "lightspeed-reconciliation",
      "lightspeed-discrepancies",
      "Aucune correspondance dans Lightspeed",
      "Lightspeed est indisponible",
      "AT-INT-01/02",
      "AT-INT-03/05/06",
    ]) {
      expect(e2e, contract).toContain(contract);
    }

    const docs = read("docs/lightspeed.md");
    for (const contract of [
      "STEP-022",
      "Lightspeed",
      "AES-256-GCM",
      "reauth_required",
      "0012_lightspeed_integration.sql",
      "integration_oauth_token",
      "integration_entity_map",
      "integration_job",
      "integration_sales_reconciliation",
      "x-lightspeed-signature",
      "No test or local run makes a live Lightspeed call",
      "1%",
      "dead-letter queue",
      "test:integration -- lightspeed",
      "test:e2e -- pos-sync",
    ]) {
      expect(docs, contract).toContain(contract);
    }
    expect(read("README.md")).toContain("docs/lightspeed.md");
  });
});

describe("STEP-023 Moneris integration", () => {
  it("ships the Moneris sandbox adapter, terminal pairing, payments, refunds, settlement, webhook, and UI", () => {
    for (const file of [
      "packages/integrations/src/moneris-sandbox.ts",
      "packages/integrations/src/integrations.test.ts",
      "packages/db/migrations/0013_moneris_integration.sql",
      "apps/api/src/payments/payments.ts",
      "apps/api/src/payments/payments.service.ts",
      "apps/api/src/payments/payments.controller.ts",
      "apps/api/src/payments/moneris.controller.ts",
      "apps/api/src/payments/moneris-webhook.controller.ts",
      "apps/api/src/payments/payments.module.ts",
      "apps/web/src/features/integrations/moneris-model.ts",
      "apps/web/src/features/integrations/moneris-model.test.ts",
      "apps/web/src/features/integrations/moneris-client.ts",
      "apps/web/src/components/integrations/moneris-panel.tsx",
      "apps/web/src/app/api/venues/[venueId]/integrations/moneris/status/route.ts",
      "apps/web/src/app/api/venues/[venueId]/integrations/moneris/connect/route.ts",
      "apps/web/src/app/api/venues/[venueId]/integrations/moneris/disconnect/route.ts",
      "apps/web/src/app/api/venues/[venueId]/integrations/moneris/terminals/route.ts",
      "apps/web/src/app/api/venues/[venueId]/integrations/moneris/terminals/[terminalId]/route.ts",
      "apps/web/src/app/api/venues/[venueId]/integrations/moneris/terminals/[terminalId]/health/route.ts",
      "apps/web/src/app/api/venues/[venueId]/integrations/moneris/sync/route.ts",
      "apps/web/src/app/api/venues/[venueId]/integrations/moneris/retry/route.ts",
      "apps/web/src/app/api/venues/[venueId]/payments/route.ts",
      "apps/web/src/app/api/venues/[venueId]/payments/intent/route.ts",
      "apps/web/src/app/api/venues/[venueId]/payments/[id]/refund/route.ts",
      "tests/integration/moneris.test.mjs",
      "tests/e2e/payment.spec.ts",
      "docs/moneris.md",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }
    expect(read("packages/integrations/src/index.ts")).toContain(
      'export * from "./moneris-sandbox.js"',
    );
    const monerisSandbox = read("packages/integrations/src/moneris-sandbox.ts");
    for (const contract of [
      "MonerisSandboxClient",
      "pairTerminal",
      "terminalHealth",
      "charge",
      "refund",
      "readSettlement",
      "signMonerisWebhook",
      "verifyMonerisWebhookSignature",
      "mon_sbx_at_",
      "mon_sbx_ref_",
      "mon_sbx_batch_",
      "timingSafeEqual",
      "sandboxOutcome",
    ]) {
      expect(monerisSandbox, contract).toContain(contract);
    }
    const types = read("packages/integrations/src/types.ts");
    for (const contract of [
      "MonerisCredentials",
      "MonerisChargeRequest",
      "MonerisRefundRequest",
      "MonerisSettlementReport",
      "MonerisClient",
      "MonerisAuthError",
      "MonerisUnavailableError",
    ]) {
      expect(types, contract).toContain(contract);
    }

    const migration = read("packages/db/migrations/0013_moneris_integration.sql");
    for (const table of [
      "payment_terminal",
      "payment_intent",
      "payment_refund",
      "payment_settlement",
    ]) {
      expect(migration, table).toContain(`CREATE TABLE "${table}"`);
      expect(migration, `${table} RLS`).toContain(
        `ALTER TABLE "${table}" FORCE ROW LEVEL SECURITY`,
      );
      expect(migration, `${table} grant`).toContain(
        `GRANT SELECT, INSERT, UPDATE, DELETE ON "${table}" TO vif_app`,
      );
    }
    expect(migration).toContain("payment_intent_venue_idempotency_idx");
    expect(migration).toContain('CONSTRAINT "payment_refund_amounts_valid" CHECK');
    expect(migration).toContain('CONSTRAINT "payment_settlement_status_valid" CHECK');
    const schema = read("packages/db/src/schema.ts");
    for (const contract of [
      "paymentTerminal",
      "paymentIntent",
      "paymentRefund",
      "paymentSettlement",
      "sandboxOutcome",
      "statusHistory",
      "requestHash",
    ]) {
      expect(schema, contract).toContain(contract);
    }

    const env = read("apps/api/src/env.ts");
    for (const contract of [
      "MONERIS_MODE",
      "MONERIS_WEBHOOK_SECRET",
      "MONERIS_OFFLINE_LIMIT_CENTS",
      "monerisOfflineLimitCents",
      "monerisWebhookSecret",
    ]) {
      expect(env, contract).toContain(contract);
    }
    const envExample = read(".env.example");
    for (const contract of [
      "MONERIS_MODE=sandbox",
      "MONERIS_WEBHOOK_SECRET=",
      "MONERIS_OFFLINE_LIMIT_CENTS=10000",
    ]) {
      expect(envExample, contract).toContain(contract);
    }

    const service = read("apps/api/src/payments/payments.service.ts");
    for (const contract of [
      "MonerisSandboxClient",
      "manage_integrations",
      "refund_void_payment",
      "take_payment",
      "integration.moneris.connected",
      "integration.moneris.disconnected",
      "integration.moneris.token_refreshed",
      "integration.moneris.reauth_required",
      "integration.moneris.terminal_paired",
      "integration.moneris.terminal_unpaired",
      "integration.moneris.terminal_health_checked",
      "integration.moneris.synced",
      "integration.moneris.retried",
      "integration.moneris.job_dlq",
      "integration.webhook.rejected",
      "integration.webhook.processed",
      "payment.intent.approved",
      "payment.intent.declined",
      "payment.intent.timeout",
      "payment.intent.queued_offline",
      "payment.manual_reference_recorded",
      "payment.refunded",
      "payment.settlement.reconciled",
      "queued_offline",
      "payment_forward",
      "settlement_readback",
      "sanitizeWebhookData",
      "verifyMonerisWebhookSignature",
      "reconciled",
      "recordPayment",
      "SETTLEMENT_TOLERANCE_CENTS = 1",
    ]) {
      expect(service, contract).toContain(contract);
    }
    const paymentsController = read("apps/api/src/payments/payments.controller.ts");
    for (const contract of [
      '@Controller("v1/venues/:venueId/payments")',
      '@Post("intent")',
      '@Post(":id/refund")',
      "@Get()",
      'Headers("idempotency-key")',
    ]) {
      expect(paymentsController, contract).toContain(contract);
    }
    const monerisController = read("apps/api/src/payments/moneris.controller.ts");
    for (const contract of [
      '@Controller("v1/venues/:venueId/integrations/moneris")',
      '@Post("connect")',
      '@Post("disconnect")',
      '@Get("status")',
      '@Post("terminals")',
      '@Delete("terminals/:terminalId")',
      '@Post("terminals/:terminalId/health")',
      '@Post("sync")',
      '@Post("retry")',
    ]) {
      expect(monerisController, contract).toContain(contract);
    }
    const webhookController = read("apps/api/src/payments/moneris-webhook.controller.ts");
    for (const contract of [
      '@Post("moneris")',
      'Headers("x-moneris-signature")',
      "handleWebhook",
    ]) {
      expect(webhookController, contract).toContain(contract);
    }
    expect(read("apps/api/src/app.module.ts")).toContain("PaymentsModule");

    const model = read("apps/web/src/features/integrations/moneris-model.ts");
    for (const contract of [
      "parseMonerisStatus",
      "parsePaymentList",
      "monerisStateLabelKey",
      "terminalHealthKey",
      "terminalHealthTone",
      "monerisErrorKey",
      "paymentStatusKey",
      "intentStatusKey",
      "settlementFieldKey",
      "settlementDiscrepancyAmounts",
    ]) {
      expect(model, contract).toContain(contract);
    }
    const client = read("apps/web/src/features/integrations/moneris-client.ts");
    for (const contract of [
      "fetchMonerisStatus",
      "connectMoneris",
      "disconnectMoneris",
      "pairMonerisTerminal",
      "unpairMonerisTerminal",
      "checkMonerisTerminalHealth",
      "syncMoneris",
      "retryMoneris",
      "fetchPaymentList",
      "refundPayment",
    ]) {
      expect(client, contract).toContain(contract);
    }
    const panel = read("apps/web/src/components/integrations/moneris-panel.tsx");
    for (const contract of [
      "MonerisPanel",
      'data-testid="moneris-panel"',
      'data-testid="moneris-status"',
      'data-testid="moneris-connect"',
      'data-testid="moneris-disconnect"',
      'data-testid="moneris-terminal-id"',
      'data-testid="moneris-pair"',
      'data-testid="moneris-terminals"',
      'data-testid="moneris-sync"',
      'data-testid="moneris-settlement"',
      'data-testid="moneris-discrepancies"',
      'data-testid="moneris-payments"',
      "moneris-refund-confirm-",
      'useTranslations("moneris")',
    ]) {
      expect(panel, contract).toContain(contract);
    }
    expect(read("apps/web/src/app/(manager)/settings/page.tsx")).toContain("MonerisPanel");
    for (const route of [
      "integrations/moneris/status",
      "integrations/moneris/connect",
      "integrations/moneris/disconnect",
      "integrations/moneris/terminals",
      "integrations/moneris/sync",
      "integrations/moneris/retry",
      "payments",
      "payments/intent",
      "payments/[id]/refund",
    ]) {
      expect(
        existsSync(join(root, `apps/web/src/app/api/venues/[venueId]/${route}/route.ts`)),
        route,
      ).toBe(true);
    }

    const fr = read("packages/i18n/src/messages/fr-CA.ts");
    const en = read("packages/i18n/src/messages/en-CA.ts");
    for (const key of [
      "moneris: {",
      "title:",
      "sandboxBadge:",
      "stateConnected:",
      "stateDisconnected:",
      "stateWarning:",
      "stateReauth:",
      "connect:",
      "disconnect:",
      "terminalsTitle:",
      "pairTerminal:",
      "healthHealthy:",
      "healthOffline:",
      "checkHealth:",
      "unpair:",
      "settlementTitle:",
      "syncSettlement:",
      "settlementMatched:",
      "settlementDiscrepancy:",
      "settlementDiscrepanciesTitle:",
      "offlineQueueTitle:",
      "errorsTitle:",
      "paymentsTitle:",
      "refundButton:",
      "refundReasonLabel:",
      "refundConfirm:",
      "intentsTitle:",
      "errorReauth:",
      "noCardDataNote:",
    ]) {
      expect(fr, `fr ${key}`).toContain(key);
      expect(en, `en ${key}`).toContain(key);
    }
    expect(fr).toContain("Aucune donnée de carte");
    expect(en).toContain("No card data");

    const integration = read("tests/integration/moneris.test.mjs");
    for (const contract of [
      "AT-INT-07",
      "AT-INT-08",
      "AT-INT-12",
      "AT-PAY-04/05/08/11",
      "AT-PAY-07",
      "AT-PAY-10",
      "AT-PAY-15",
      "moneris_vs_vif",
      "manual_reference_recorded",
      "payment.refunded",
      "payment.settlement.reconciled",
      "integration.webhook.rejected",
      "reauth_required",
      "4111111111111111",
    ]) {
      expect(integration, contract).toContain(contract);
    }
    const e2e = read("tests/e2e/payment.spec.ts");
    for (const contract of [
      "AT-INT-07/AT-PAY-04/05/12/15",
      "moneris-panel",
      "moneris-connect",
      "moneris-pair",
      "moneris-terminal-health-button-",
      "moneris-sync",
      "moneris-refund-confirm-",
      "moneris-settlement",
      "moneris-discrepancies",
      "Client insatisfait",
    ]) {
      expect(e2e, contract).toContain(contract);
    }
    const docs = read("docs/moneris.md");
    for (const contract of [
      "STEP-023",
      "Moneris",
      "No live Moneris calls are made",
      "No card data",
      "0013_moneris_integration.sql",
      "payment_terminal",
      "payment_intent",
      "payment_refund",
      "payment_settlement",
      "MONERIS_OFFLINE_LIMIT_CENTS",
      "x-moneris-signature",
      "queued_offline",
      "Tolerance is 1 cent",
      "test:integration -- moneris",
      "test:e2e -- payment",
    ]) {
      expect(docs, contract).toContain(contract);
    }
    expect(read("README.md")).toContain("docs/moneris.md");
  });

  it("ships the payment and check presentment sheet with pre-tax tips, split tender, readback, and zero-balance close (STEP-024)", () => {
    for (const file of [
      "packages/domain/src/payments.ts",
      "packages/domain/src/payments.test.ts",
      "apps/tablet/src/features/payments/types.ts",
      "apps/tablet/src/features/payments/model.ts",
      "apps/tablet/src/features/payments/model.test.ts",
      "apps/tablet/src/features/payments/api.ts",
      "apps/tablet/src/components/check/payment-sheet.tsx",
      "tests/integration/payments.test.mjs",
      "tests/e2e/pay-split.spec.ts",
      "docs/payments.md",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }

    const domain = read("packages/domain/src/payments.ts");
    for (const contract of [
      "preTaxSubtotalCents",
      "tipPresetOptions",
      "customTipPercentBps",
      "validateCashTender",
      "summarizeSplitTender",
      "PAYMENT_METHODS",
    ]) {
      expect(domain, contract).toContain(contract);
    }
    const tabletModel = read("apps/tablet/src/features/payments/model.ts");
    for (const contract of [
      "TIP_PRESETS_BPS",
      "tipPresets",
      "customTipCents",
      "customTipPercentBps",
      "quickCashAmounts",
      "validatePaymentForm",
      "buildPaymentIntentPayload",
      "createPaymentIdempotencyKey",
    ]) {
      expect(tabletModel, contract).toContain(contract);
    }
    const sheet = read("apps/tablet/src/components/check/payment-sheet.tsx");
    for (const contract of [
      "export function PaymentSheet",
      'testID="payment-sheet"',
      "tip-preset-",
      "preset.percentBps",
      "tip-preset-custom",
      "payment-tip-basis",
      "payment-custom-percent",
      "payment-method-",
      "handleMethodPress",
      "payment-terminal-",
      "payment-manual-reference",
      "payment-cash-tendered",
      "payment-change",
      "payment-submit",
      "payment-cancel-wait",
      "payment-retry",
      "payment-other-method",
      "payment-verify-status",
      "payment-continue",
      "payment-confirmed",
      "payment-receipt-options",
      "payment-close-confirm",
      "payment-close-confirm-yes",
      "aria-selected",
      "fetchPaymentContext",
      "fetchPaymentList",
      "savePaymentReceipt",
      "refreshCheck",
    ]) {
      expect(sheet, contract).toContain(contract);
    }
    const checkSheet = read("apps/tablet/src/components/check/check-sheet.tsx");
    for (const contract of ["PaymentSheet", "paymentOpen", "checks.pay", "handleCloseCheck"]) {
      expect(checkSheet, contract).toContain(contract);
    }
    const paymentApi = read("apps/tablet/src/features/payments/api.ts");
    for (const contract of ["function paymentsPath", "/context", "Idempotency-Key", "/receipt"]) {
      expect(paymentApi, contract).toContain(contract);
    }
    const schemas = read("apps/api/src/payments/payments.ts");
    for (const contract of [
      "paymentReceiptSchema",
      "paymentContextQuerySchema",
      '"terminal", "cash", "standalone"',
      "cashTenderedCents",
      "receiptChannel",
      "PaymentContextDto",
    ]) {
      expect(schemas, contract).toContain(contract);
    }
    const service = read("apps/api/src/payments/payments.service.ts");
    for (const contract of [
      "async paymentContext",
      "async recordReceipt",
      'method === "cash"',
      "cash_tendered_insufficient",
      "cashTenderedCents",
      "last4",
      "payment.receipt.selected",
      "insertIntentOrGet",
      "on conflict (venue_id, provider, idempotency_key) do nothing",
      "afterLockPreflight",
    ]) {
      expect(service, contract).toContain(contract);
    }
    const controller = read("apps/api/src/payments/payments.controller.ts");
    for (const contract of ['@Get("context")', '@Post("intent/:id/receipt")']) {
      expect(controller, contract).toContain(contract);
    }

    const fr = read("packages/i18n/src/messages/fr-CA.ts");
    const en = read("packages/i18n/src/messages/en-CA.ts");
    for (const key of [
      "payments: {",
      "title:",
      "amountDue:",
      "remainingBalance:",
      "summaryService:",
      "tipTitle:",
      "tipNone:",
      "tipPresetLabel:",
      "tipCustom:",
      "tipBasis:",
      "tipNeutral:",
      "tipCustomLabel:",
      "tipCustomPercent:",
      "methodTerminal:",
      "methodCash:",
      "methodOther:",
      "terminalOfflineNotice:",
      "standaloneReferenceLabel:",
      "cashTenderedLabel:",
      "cashChange:",
      "sendTerminal:",
      "recordCash:",
      "statusWaiting:",
      "statusDeclined:",
      "statusTimeout:",
      "timeoutHelp:",
      "verifyStatus:",
      "confirmationBody:",
      "receiptTitle:",
      "receiptEmail:",
      "closeCheck:",
      "closeConfirmYes:",
      "pay:",
    ]) {
      expect(fr, `fr ${key}`).toContain(key);
      expect(en, `en ${key}`).toContain(key);
    }
    expect(fr).toContain("Calculé avant taxes");
    expect(en).toContain("Calculated before tax");
    expect(fr).toContain(
      "Paiement enregistré. La facture officielle est émise par le système certifié.",
    );
    expect(en).toContain(
      "Payment recorded. The official invoice is issued by the certified system.",
    );

    const integration = read("tests/integration/payments.test.mjs");
    for (const contract of [
      "AT-PAY-05",
      "cash_tendered_insufficient",
      "cash_tendered_insufficient",
      "payment.receipt.selected",
      "balance_outstanding",
      "manual:MAN-42",
    ]) {
      expect(integration, contract).toContain(contract);
    }
    const e2e = read("tests/e2e/pay-split.spec.ts");
    for (const contract of [
      "AT-PAY-01/02",
      "AT-PAY-03",
      "AT-PAY-04",
      "AT-PAY-06",
      "AT-PAY-07",
      "AT-PAY-09",
      "AT-PAY-10",
      "AT-PAY-16",
      "AT-PAY-17",
      "Paiement enregistré. La facture officielle est émise par le système certifié.",
    ]) {
      expect(e2e, contract).toContain(contract);
    }
    const docs = read("docs/payments.md");
    for (const contract of [
      "STEP-024",
      "No migration is required",
      "pre-tax",
      "GET /v1/venues/:venueId/payments/context",
      "cashTenderedCents",
      "No card data",
      "non-fiscal",
      "pnpm test -- payments",
      "pnpm test:e2e -- pay-split",
    ]) {
      expect(docs, contract).toContain(contract);
    }
    expect(read("README.md")).toContain("docs/payments.md");
  });
});

describe("STEP-025 reports v2", () => {
  it("ships range report rules, menu engineering, signed exports, web workspace, proxies, and tests", () => {
    for (const file of [
      "packages/domain/src/reports.ts",
      "packages/domain/src/reports.test.ts",
      "apps/api/src/reports/reports.ts",
      "apps/api/src/reports/report-documents.ts",
      "apps/api/src/reports/export-token.ts",
      "apps/api/src/reports/export-token.test.ts",
      "apps/api/src/reports/reports.service.ts",
      "apps/api/src/reports/reports-v2.service.ts",
      "apps/api/src/reports/reports.controller.ts",
      "apps/api/src/reports/public-report-exports.controller.ts",
      "apps/api/src/reports/reports.module.ts",
      "apps/web/src/features/reports/types.ts",
      "apps/web/src/features/reports/model.ts",
      "apps/web/src/features/reports/model.test.ts",
      "apps/web/src/components/reports/reports-workspace.tsx",
      "apps/web/src/components/reports/reports-charts.tsx",
      "apps/web/src/app/(manager)/reports/page.tsx",
      "apps/web/src/app/(manager)/reports/loading.tsx",
      "apps/web/src/app/api/venues/[venueId]/reports/[report]/route.ts",
      "apps/web/src/app/api/venues/[venueId]/reports/[report]/export/route.ts",
      "apps/web/src/app/api/reports/exports/[token]/route.ts",
      "tests/integration/reports-v2.test.mjs",
      "tests/e2e/reports.spec.ts",
      "docs/reports.md",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }

    const domain = read("packages/domain/src/reports.ts");
    for (const contract of [
      "REPORT_EXPORT_TTL_SECONDS = 15 * 60",
      "REPORT_RANGE_DEFAULT_DAYS = 28",
      "MENU_ENGINEERING_SMALL_SAMPLE_DAYS = 28",
      "MENU_ENGINEERING_POPULARITY_FACTOR = 0.7",
      "buildMenuEngineering",
      "reportRangeDayCount",
      "listReportDates",
      "computeRevPashFromSeatHoursCents",
      "classification: MenuEngineeringClass",
      "smallSample ? null : MENU_ENGINEERING_ACTIONS[classification]",
    ]) {
      expect(domain, contract).toContain(contract);
    }

    const documents = read("apps/api/src/reports/report-documents.ts");
    for (const contract of [
      '"sales"',
      '"revpash"',
      '"turns"',
      '"sales-mix"',
      '"menu-engineering"',
      '"voids"',
      '"discounts"',
      '"server-performance"',
      '"waitlist"',
      '"86-impact"',
      '"tax"',
      '"tips"',
      "smallSample",
      "matrix",
    ]) {
      expect(documents, contract).toContain(contract);
    }

    const exportToken = read("apps/api/src/reports/export-token.ts");
    for (const contract of [
      'typ: "report_export"',
      "createReportExportToken",
      "verifyReportExportToken",
      "timingSafeEqual",
      "REPORT_EXPORT_TTL_SECONDS",
      "vif-report-export-v1",
    ]) {
      expect(exportToken, contract).toContain(contract);
    }

    const service = read("apps/api/src/reports/reports-v2.service.ts");
    for (const contract of [
      "async getReport",
      "async createExport",
      "async downloadExport",
      "buildMenuEngineering",
      "buildWaitlistFunnel",
      "buildSalesMix",
      "computeRevPashFromSeatHoursCents",
      "serviceDateSql",
      "serviceTimeSql",
      "menu-engineering",
      "server-performance",
      "86-impact",
    ]) {
      expect(service, contract).toContain(contract);
    }
    for (const contract of [
      "exportFilename",
      "vif-report-",
      "estimatedLostRevenue",
      "popularityThresholdShare",
      "taxableBase",
      "noShowRate",
      "waitlistConversion",
    ]) {
      expect(service, contract).toContain(contract);
    }

    const controller = read("apps/api/src/reports/reports.controller.ts");
    for (const contract of [
      '@Get(":venueId/reports/:report")',
      '@Post(":venueId/reports/:report/export")',
      "reportQuerySchema",
      "reportExportSchema",
    ]) {
      expect(controller, contract).toContain(contract);
    }
    const publicController = read("apps/api/src/reports/public-report-exports.controller.ts");
    for (const contract of [
      '@Controller("v1/reports/exports")',
      '@Get(":token")',
      "x-export-expires-at",
      "no-store",
    ]) {
      expect(publicController, contract).toContain(contract);
    }
    expect(read("apps/api/src/reports/reports.module.ts")).toContain(
      "PublicReportExportsController",
    );
    expect(read("apps/api/src/reports/reports.module.ts")).toContain("ReportsV2Service");
    expect(read("apps/api/src/app.ts")).toContain("maxParamLength: 1024");

    const workspace = read("apps/web/src/components/reports/reports-workspace.tsx");
    for (const contract of [
      "export function ReportsWorkspace",
      "export function ReportsReserved",
      "lg:w-60",
      'data-testid="reports-export"',
      'data-testid="reports-export-locked"',
      'data-testid="reports-export-status"',
      'data-testid="report-definition"',
      'data-testid="report-meta"',
      'data-testid="report-generated-at"',
      'data-testid="report-small-sample"',
      'data-testid="report-empty"',
      'data-testid="report-kpis"',
      "report-kpi-info-",
      "recommendationActionKey",
      "reports-range-invalid",
      "data-hydrated",
      "history.replaceState",
    ]) {
      expect(workspace, contract).toContain(contract);
    }
    const charts = read("apps/web/src/components/reports/reports-charts.tsx");
    for (const contract of [
      "export function ReportCharts",
      "ReportDataTable",
      "ariaSummary",
      "table-toggle",
      "QuadrantChart",
      "matrixPointPosition",
      "MatrixShape",
      "menu-matrix-category",
      "aria-pressed",
      "viewTable",
      "viewChart",
    ]) {
      expect(charts, contract).toContain(contract);
    }
    const page = read("apps/web/src/app/(manager)/reports/page.tsx");
    expect(page).toContain("ReportsWorkspace");
    expect(page).not.toContain("PlaceholderPage");
    const model = read("apps/web/src/features/reports/model.ts");
    for (const contract of [
      "parseReportFilters",
      "reportsPageHref",
      "reportApiPath",
      "reportExportApiPath",
      "reportExportDownloadPath",
      "formatReportCell",
      "matrixPointPosition",
      "reportHasSmallSampleWarning",
      "REPORT_NAV_KEYS",
    ]) {
      expect(model, contract).toContain(contract);
    }
    for (const file of [
      "apps/web/src/app/api/venues/[venueId]/reports/[report]/route.ts",
      "apps/web/src/app/api/venues/[venueId]/reports/[report]/export/route.ts",
      "apps/web/src/app/api/reports/exports/[token]/route.ts",
    ]) {
      expect(read(file), file).toContain("proxyApiRequest");
    }

    const fr = read("packages/i18n/src/messages/fr-CA.ts");
    const en = read("packages/i18n/src/messages/en-CA.ts");
    for (const key of [
      "reports: {",
      "title:",
      "subtitle:",
      "filtersLabel:",
      "fromLabel:",
      "toLabel:",
      "rangeInvalid:",
      "serviceLabel:",
      "exportCsv:",
      "exportLocked:",
      "exportLockedHint:",
      "exportReady:",
      "exportError:",
      "permissionTitle:",
      "permissionBody:",
      "loadErrorTitle:",
      "loadErrorBody:",
      "retry:",
      "offlineBanner:",
      "navLabel:",
      "reportSales:",
      "reportRevpash:",
      "reportTurns:",
      "reportSalesMix:",
      "reportMenuEngineering:",
      "reportVoids:",
      "reportDiscounts:",
      "reportServerPerformance:",
      "reportWaitlist:",
      "reportImpact86:",
      "reportTax:",
      "reportTips:",
      "definitionLabel:",
      "venueLabel:",
      "rangeLabel:",
      "rangeValue:",
      "generatedAtLabel:",
      "generatedAt:",
      "boundaryNote:",
      "formulaLabel:",
      "smallSampleTitle:",
      "smallSampleBody:",
      "emptyTitle:",
      "emptyBody:",
      "kpiInfoLabel:",
      "viewTable:",
      "viewChart:",
      "tableTotal:",
      "recommendationsTitle:",
      "recommendationProtect:",
      "recommendationReprice:",
      "recommendationPromote:",
      "recommendationRemove:",
      "classStar:",
      "classPlowhorse:",
      "classPuzzle:",
      "classDog:",
      "matrixCategoryLabel:",
      "matrixAxisX:",
      "matrixAxisY:",
    ]) {
      expect(fr, `fr ${key}`).toContain(key);
      expect(en, `en ${key}`).toContain(key);
    }

    const integration = read("tests/integration/reports-v2.test.mjs");
    for (const contract of [
      "AT-REP-01",
      "AT-REP-02",
      "AT-REP-03",
      "AT-REP-04",
      "AT-REP-05",
      "AT-REP-06",
      "AT-REP-07",
      "AT-REP-08",
      "AT-REP-09",
      "AT-REP-10",
      "AT-REP-13",
      "menu-engineering",
      "vif-report-",
      "p95",
    ]) {
      expect(integration, contract).toContain(contract);
    }
    const e2e = read("tests/e2e/reports.spec.ts");
    for (const contract of [
      "AT-REP-05",
      "AT-REP-08",
      "AT-REP-11",
      "menu-matrix-category",
      "reports-export-status",
      "report-kpi-info",
      "reports-range-invalid",
      "reports-permission",
      "data-hydrated",
    ]) {
      expect(e2e, contract).toContain(contract);
    }
    const docs = read("docs/reports.md");
    for (const contract of [
      "STEP-025",
      "No migration",
      "15 minutes",
      "report_export",
      "POST /v1/venues/:venueId/reports/:report/export",
      "GET /v1/reports/exports/:token",
      "menu-engineering",
      "RevPASH",
      "AT-REP-01",
      "pnpm test -- reports",
      "pnpm test:e2e -- reports",
    ]) {
      expect(docs, contract).toContain(contract);
    }
    expect(read("README.md")).toContain("docs/reports.md");
  });
});

describe("STEP-026 QuickBooks and daily close", () => {
  it("ships the immutable daily close schema, variance rules, QuickBooks sandbox, API, web workspace, and tests", () => {
    for (const file of [
      "packages/domain/src/close.ts",
      "packages/domain/src/close.test.ts",
      "packages/integrations/src/quickbooks-sandbox.ts",
      "packages/integrations/src/quickbooks-close.test.ts",
      "packages/db/migrations/0014_daily_close_quickbooks.sql",
      "apps/api/src/close/close.ts",
      "apps/api/src/close/close.service.ts",
      "apps/api/src/close/close.controller.ts",
      "apps/api/src/close/close.module.ts",
      "apps/web/src/features/close/types.ts",
      "apps/web/src/features/close/model.ts",
      "apps/web/src/features/close/model.test.ts",
      "apps/web/src/components/close/close-workspace.tsx",
      "apps/web/src/app/(manager)/close/page.tsx",
      "apps/web/src/app/(manager)/close/loading.tsx",
      "apps/web/src/app/api/venues/[venueId]/close/route.ts",
      "apps/web/src/app/api/venues/[venueId]/close/reopen/route.ts",
      "apps/web/src/app/api/venues/[venueId]/close/[closeId]/export/route.ts",
      "apps/web/src/app/api/venues/[venueId]/approvals/route.ts",
      "apps/web/src/app/api/venues/[venueId]/integrations/quickbooks/status/route.ts",
      "apps/web/src/app/api/venues/[venueId]/integrations/quickbooks/connect/route.ts",
      "apps/web/src/app/api/venues/[venueId]/integrations/quickbooks/disconnect/route.ts",
      "tests/integration/close.test.mjs",
      "tests/e2e/end-of-day.spec.ts",
      "docs/close.md",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }

    const domain = read("packages/domain/src/close.ts");
    for (const contract of [
      "CLOSE_BOUNDARY_HOUR = 4",
      "CLOSE_MIN_VARIANCE_REASON_LENGTH = 3",
      "closePaymentKind",
      "computeCloseVariance",
      "isCloseVarianceExplained",
      "buildCloseSnapshot",
      "buildQuickBooksCloseExport",
      "quickBooksCloseJournalLines",
      "expectedCashCents = payments.cash.totalCents - input.refunds.cashCents",
      "expectedCardCents = payments.card.totalCents - input.refunds.cardCents",
    ]) {
      expect(domain, contract).toContain(contract);
    }
    expect(read("packages/domain/src/index.ts")).toContain('export * from "./close.js"');

    const migration = read("packages/db/migrations/0014_daily_close_quickbooks.sql");
    for (const contract of [
      'CREATE TABLE "daily_close"',
      'ALTER TABLE "daily_close" ENABLE ROW LEVEL SECURITY',
      'ALTER TABLE "daily_close" FORCE ROW LEVEL SECURITY',
      'GRANT SELECT, INSERT, UPDATE ON "daily_close" TO vif_app',
      "vif_daily_close_immutable",
      "daily_close snapshot is immutable",
      "daily_close_one_active_idx",
      "daily_close_venue_date_revision_idx",
      "daily_close_reopen_fields_valid",
    ]) {
      expect(migration, contract).toContain(contract);
    }
    expect(migration).not.toContain('GRANT SELECT, INSERT, UPDATE, DELETE ON "daily_close"');
    const journal = read("packages/db/migrations/meta/_journal.json");
    expect(journal).toContain("0014_daily_close_quickbooks");
    const schema = read("packages/db/src/schema.ts");
    expect(schema).toContain("export const dailyClose = pgTable(");
    expect(schema).toContain("snapshotHash");
    expect(schema).toContain("reopenApprovalId");

    const quickbooksSandbox = read("packages/integrations/src/quickbooks-sandbox.ts");
    for (const contract of [
      "export class QuickBooksSandboxClient",
      "exchangeAuthorizationCode",
      "refreshAccessToken",
      "exportDailyClose",
      "qbo_sbx_at_",
      "qbo_sbx_close_",
      "qbo_sbx_jrn_",
      "QuickBooksAuthError",
      "QuickBooksUnavailableError",
      "idempotent: true",
    ]) {
      expect(quickbooksSandbox, contract).toContain(contract);
    }
    expect(read("packages/integrations/src/index.ts")).toContain(
      'export * from "./quickbooks-sandbox.js"',
    );

    const service = read("apps/api/src/close/close.service.ts");
    for (const contract of [
      "async getState",
      "async closeDay",
      "async reopenDay",
      "async exportClose",
      "async quickBooksStatus",
      "async connectQuickBooks",
      "async disconnectQuickBooks",
      "buildCloseSnapshot",
      "buildQuickBooksCloseExport",
      "variance_explained_required",
      "already_closed",
      "approval_required",
      "reopen_service_day",
      "close.completed",
      "close.reopened",
      "integration.quickbooks.exported",
      "integration.quickbooks.job_dlq",
      "daily_close",
      "encryptIntegrationSecret",
      "decryptIntegrationSecret",
      "pg_advisory_xact_lock",
    ]) {
      expect(service, contract).toContain(contract);
    }
    const controller = read("apps/api/src/close/close.controller.ts");
    for (const contract of [
      '@Get("close")',
      '@Post("close")',
      '@Post("close/reopen")',
      '@Post("close/:closeId/export")',
      '@Get("integrations/quickbooks/status")',
      '@Post("integrations/quickbooks/connect")',
      '@Post("integrations/quickbooks/disconnect")',
    ]) {
      expect(controller, contract).toContain(contract);
    }
    expect(read("apps/api/src/app.module.ts")).toContain("CloseModule");
    expect(read("apps/api/src/close/close.module.ts")).toContain("CloseService");
    expect(read("apps/api/src/approvals/approvals.ts")).toContain('"reopen_service_day"');

    const workspace = read("apps/web/src/components/close/close-workspace.tsx");
    for (const contract of [
      "export function CloseWorkspace",
      "export function CloseReserved",
      'data-testid="close-summary"',
      'data-testid="close-form"',
      'data-testid="close-cash-counted"',
      'data-testid="close-variance"',
      'data-testid="close-variance-reason"',
      'data-testid="close-submit"',
      'data-testid="close-closed"',
      'data-testid="close-reopen"',
      'data-testid="close-reopen-pin"',
      'data-testid="quickbooks-panel"',
      'data-testid="quickbooks-export"',
      'data-testid="close-history"',
      'data-testid="close-offline"',
      'data-testid="close-error"',
      'testId="close-permission"',
      "previewVariance",
      "varianceIsExplained",
      'purpose: "reopen_service_day"',
      "displaySummaryForState",
      "data-hydrated",
    ]) {
      expect(workspace, contract).toContain(contract);
    }
    const closePage = read("apps/web/src/app/(manager)/close/page.tsx");
    expect(closePage).toContain("CloseWorkspace");
    expect(closePage).toContain("CloseReserved");
    expect(closePage).toContain("getTranslations");
    const shell = read("apps/web/src/components/manager-shell.tsx");
    expect(shell).toContain('href: "/close"');
    expect(shell).toContain('navKey: "close"');
    const model = read("apps/web/src/features/close/model.ts");
    for (const contract of [
      "parseCloseDate",
      "parseDollarsToCents",
      "previewVariance",
      "varianceIsExplained",
      "formatVariance",
      "quickBooksStateKey",
      "quickBooksJobStatusKey",
      "displaySummaryForState",
    ]) {
      expect(model, contract).toContain(contract);
    }
    for (const file of [
      "apps/web/src/app/api/venues/[venueId]/close/route.ts",
      "apps/web/src/app/api/venues/[venueId]/close/reopen/route.ts",
      "apps/web/src/app/api/venues/[venueId]/close/[closeId]/export/route.ts",
      "apps/web/src/app/api/venues/[venueId]/approvals/route.ts",
      "apps/web/src/app/api/venues/[venueId]/integrations/quickbooks/status/route.ts",
      "apps/web/src/app/api/venues/[venueId]/integrations/quickbooks/connect/route.ts",
      "apps/web/src/app/api/venues/[venueId]/integrations/quickbooks/disconnect/route.ts",
    ]) {
      expect(read(file), file).toContain("proxyApiRequest");
    }

    const fr = read("packages/i18n/src/messages/fr-CA.ts");
    const en = read("packages/i18n/src/messages/en-CA.ts");
    for (const key of [
      "close: {",
      "title:",
      "subtitle:",
      "dateLabel:",
      "summaryTitle:",
      "kpiNetSales:",
      "kpiGst:",
      "kpiQst:",
      "kpiTips:",
      "kpiDiscounts:",
      "paymentsTitle:",
      "refundsTitle:",
      "reconciliationTitle:",
      "cashExpected:",
      "cashCounted:",
      "cardExpected:",
      "cardBatch:",
      "varianceCash:",
      "varianceCard:",
      "varianceTotal:",
      "varianceRequired:",
      "varianceReasonLabel:",
      "closeSubmit:",
      "closedTitle:",
      "closedSubtitle:",
      "reopen:",
      "reopenTitle:",
      "reopenReasonLabel:",
      "reopenPinLabel:",
      "reopenPinInvalid:",
      "reopenedBannerTitle:",
      "quickbooksTitle:",
      "quickbooksStateConnected:",
      "quickbooksStateReauth:",
      "quickbooksExport:",
      "quickbooksRetryExport:",
      "quickbooksTotals:",
      "quickbooksLines:",
      "historyTitle:",
      "cardSourceLabel:",
      "permissionReadOnly:",
      "offlineBanner:",
      "loadErrorTitle:",
    ]) {
      expect(fr, `fr ${key}`).toContain(key);
      expect(en, `en ${key}`).toContain(key);
    }
    expect(fr).toContain('close: "Clôture"');
    expect(en).toContain('close: "Close"');

    const integration = read("tests/integration/close.test.mjs");
    for (const contract of [
      "AT-INT-11",
      "variance_explained_required",
      "already_closed",
      "approval_required",
      "close.completed",
      "close.reopened",
      "integration.quickbooks.exported",
      "integration.quickbooks.export_failed",
      "qbo_sbx_close_",
      "/reports/sales",
      "daily_close",
      "reauth_required",
      "snapshot",
    ]) {
      expect(integration, contract).toContain(contract);
    }
    const e2e = read("tests/e2e/end-of-day.spec.ts");
    for (const contract of [
      "close-cash-counted",
      "close-variance-reason",
      "close-reopen-pin",
      "quickbooks-export",
      "PIN de gestion non reconnu.",
      "246810",
      "close-permission",
      "close-history",
      "data-hydrated",
    ]) {
      expect(e2e, contract).toContain(contract);
    }
    const docs = read("docs/close.md");
    for (const contract of [
      "STEP-026",
      "0014_daily_close_quickbooks.sql",
      "daily_close",
      "AT-INT-11",
      "No live QuickBooks calls",
      "variance_explained_required",
      "reopen_service_day",
      "pnpm test -- close",
      "pnpm test:e2e -- end-of-day",
    ]) {
      expect(docs, contract).toContain(contract);
    }
    expect(read("README.md")).toContain("docs/close.md");
  });
});

describe("STEP-027 Notifications", () => {
  it("ships Twilio/Postmark sandbox adapters, consent/opt-out rules, delivery events, retries, rate limits, API, settings panel, and docs", () => {
    for (const file of [
      "packages/domain/src/notifications.ts",
      "packages/domain/src/notifications.test.ts",
      "packages/integrations/src/notifications-sandbox.ts",
      "packages/integrations/src/notifications-sandbox.test.ts",
      "packages/db/migrations/0015_notifications.sql",
      "apps/api/src/notifications/notifications.ts",
      "apps/api/src/notifications/notifications.service.ts",
      "apps/api/src/notifications/notifications.controller.ts",
      "apps/api/src/notifications/notifications-webhook.controller.ts",
      "apps/api/src/notifications/notifications.module.ts",
      "apps/web/src/features/integrations/notifications-model.ts",
      "apps/web/src/features/integrations/notifications-model.test.ts",
      "apps/web/src/features/integrations/notifications-client.ts",
      "apps/web/src/components/integrations/notifications-panel.tsx",
      "apps/web/src/app/api/venues/[venueId]/integrations/notifications/status/route.ts",
      "apps/web/src/app/api/venues/[venueId]/integrations/notifications/connect/route.ts",
      "apps/web/src/app/api/venues/[venueId]/integrations/notifications/disconnect/route.ts",
      "apps/web/src/app/api/venues/[venueId]/notifications/retry/route.ts",
      "apps/web/src/app/api/venues/[venueId]/notifications/process/route.ts",
      "tests/integration/notifications.test.mjs",
      "tests/e2e/notifications.spec.ts",
      "docs/notifications.md",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }

    const domain = read("packages/domain/src/notifications.ts");
    for (const contract of [
      "NOTIFICATION_MAX_ATTEMPTS = 6",
      "NOTIFICATION_SMS_MAX_LENGTH = 160",
      "NOTIFICATION_RATE_LIMITS",
      "evaluateNotificationConsent",
      "isOptOutKeyword",
      "mapTwilioStatus",
      "classifyPostmarkEvent",
      "notificationFailureOutcome",
      "notificationRateLimitDelayMs",
      "fitSmsBody",
      "marketing_offer",
      "marketing_consent_required",
    ]) {
      expect(domain, contract).toContain(contract);
    }
    expect(read("packages/domain/src/index.ts")).toContain('export * from "./notifications.js"');

    const migration = read("packages/db/migrations/0015_notifications.sql");
    for (const contract of [
      'ALTER TABLE "notification" ADD COLUMN "recipient" text',
      'ALTER TABLE "notification" ADD COLUMN "attempts" integer',
      'ALTER TABLE "notification" ADD COLUMN "next_attempt_at"',
      'CREATE TABLE "notification_delivery_event"',
      'CREATE TABLE "notification_suppression"',
      'ALTER TABLE "notification_delivery_event" ENABLE ROW LEVEL SECURITY',
      'ALTER TABLE "notification_delivery_event" FORCE ROW LEVEL SECURITY',
      'ALTER TABLE "notification_suppression" ENABLE ROW LEVEL SECURITY',
      'ALTER TABLE "notification_suppression" FORCE ROW LEVEL SECURITY',
      'GRANT SELECT, INSERT ON "notification_delivery_event" TO vif_app',
      'GRANT SELECT, INSERT, UPDATE, DELETE ON "notification_suppression" TO vif_app',
      "notification_delivery_provider_event_idx",
      "notification_suppression_recipient_idx",
      "notification_purpose_valid",
      "notification_status_next_idx",
      "notification_attempts_non_negative",
      "notification_suppression_reason_valid",
    ]) {
      expect(migration, contract).toContain(contract);
    }
    expect(migration).not.toContain(
      'GRANT SELECT, INSERT, UPDATE, DELETE ON "notification_delivery_event"',
    );
    expect(read("packages/db/migrations/meta/_journal.json")).toContain("0015_notifications");
    const schema = read("packages/db/src/schema.ts");
    for (const contract of [
      "export const notificationDeliveryEvent = pgTable(",
      "export const notificationSuppression = pgTable(",
      'recipient: text("recipient")',
      "nextAttemptAt",
      "notificationDeliveryEvent",
      "notificationSuppression",
    ]) {
      expect(schema, contract).toContain(contract);
    }

    const sandbox = read("packages/integrations/src/notifications-sandbox.ts");
    for (const contract of [
      "export class TwilioSandboxClient",
      "export class PostmarkSandboxClient",
      "exchangeNotificationSandboxCode",
      "twilio_sbx_",
      "postmark_sbx_",
      "NotificationAuthError",
      "NotificationUnavailableError",
      "signTwilioWebhook",
      "verifyTwilioWebhookSignature",
      "signPostmarkWebhook",
      "verifyPostmarkWebhookSignature",
      "outage",
    ]) {
      expect(sandbox, contract).toContain(contract);
    }
    expect(read("packages/integrations/src/index.ts")).toContain(
      'export * from "./notifications-sandbox.js"',
    );

    const service = read("apps/api/src/notifications/notifications.service.ts");
    for (const contract of [
      "async sendDetailed",
      "async sendMarketing",
      "async handleTwilioWebhook",
      "async handlePostmarkWebhook",
      "async runDueNotificationRetries",
      "async processNotifications",
      "async retryNotifications",
      "async connectProvider",
      "async disconnectProvider",
      "async getStatus",
      "rate_limited",
      "notification.delivery_failed",
      "notification.delivery_alert",
      "notification.delivery_updated",
      "notification.opt_out",
      "notification.complained",
      "notification.bounced",
      "notification.retried",
      "notification.marketing_attempted",
      "integration.notifications.connected",
      "integration.notifications.disconnected",
      "twilio_stop",
      "postmark_complaint",
      "postmark_bounce",
      "notification_suppression",
      "notification_delivery_event",
      "encryptIntegrationSecret",
      "decryptIntegrationSecret",
      "verifyTwilioWebhookSignature",
      "verifyPostmarkWebhookSignature",
      "evaluateNotificationConsent",
      "notificationFailureOutcome",
      "notificationRateLimitDelayMs",
    ]) {
      expect(service, contract).toContain(contract);
    }
    const controller = read("apps/api/src/notifications/notifications.controller.ts");
    for (const contract of [
      '@Get("integrations/notifications/status")',
      '@Post("integrations/notifications/connect")',
      '@Post("integrations/notifications/disconnect")',
      '@Post("notifications/process")',
      '@Post("notifications/retry")',
      '@Post("notifications/marketing")',
    ]) {
      expect(controller, contract).toContain(contract);
    }
    const webhookController = read(
      "apps/api/src/notifications/notifications-webhook.controller.ts",
    );
    for (const contract of [
      '@Controller("v1/webhooks")',
      '@Post("twilio")',
      '@Post("postmark")',
      "x-twilio-signature",
      "x-postmark-signature",
    ]) {
      expect(webhookController, contract).toContain(contract);
    }
    expect(read("apps/api/src/app.module.ts")).toContain("NotificationsModule");
    expect(read("apps/api/src/notifications/notifications.module.ts")).toContain(
      "NotificationsService",
    );
    expect(read("apps/api/src/reservations/notifications.service.ts")).toContain(
      'export * from "../notifications/notifications.service.js"',
    );
    expect(read("apps/api/src/reservations/reservations.module.ts")).toContain(
      "NotificationsModule",
    );
    expect(read("apps/api/src/env.ts")).toContain("resolveNotificationsConfig");
    expect(read("apps/api/src/env.ts")).toContain("TWILIO_MODE");
    expect(read("apps/api/src/env.ts")).toContain("NOTIFICATION_RECIPIENT_HOURLY_LIMIT");
    expect(read(".env.example")).toContain("TWILIO_WEBHOOK_SECRET");
    expect(read(".env.example")).toContain("POSTMARK_WEBHOOK_SECRET");

    const model = read("apps/web/src/features/integrations/notifications-model.ts");
    for (const contract of [
      "parseNotificationsStatus",
      "notificationsStateKey",
      "notificationsStateTone",
      "notificationStatusKey",
      "notificationStatusTone",
      "notificationChannelKey",
      "notificationTemplateKey",
      "notificationProviderKey",
      "suppressionReasonKey",
      "notificationsErrorKey",
    ]) {
      expect(model, contract).toContain(contract);
    }
    const client = read("apps/web/src/features/integrations/notifications-client.ts");
    for (const contract of [
      "fetchNotificationsStatus",
      "connectNotificationProvider",
      "disconnectNotificationProvider",
      "retryNotifications",
      "processDueNotifications",
    ]) {
      expect(client, contract).toContain(contract);
    }
    const panel = read("apps/web/src/components/integrations/notifications-panel.tsx");
    for (const contract of [
      "export function NotificationsPanel",
      'data-testid="notifications-panel"',
      'data-testid="notifications-status"',
      'data-testid="notifications-alerts"',
      'data-testid="notifications-retry"',
      'data-testid="notifications-process"',
      "notifications-connect-",
      "notifications-disconnect-",
      'data-testid="notifications-counts"',
      'data-testid="notifications-limits"',
      'data-testid="notifications-suppressions"',
      'data-testid="notifications-recent"',
      'data-testid="notifications-notice"',
      "notifications-row-",
      "notificationsStateKey",
      "notificationStatusKey",
      "suppressionReasonKey",
    ]) {
      expect(panel, contract).toContain(contract);
    }
    expect(read("apps/web/src/app/(manager)/settings/page.tsx")).toContain("NotificationsPanel");
    for (const file of [
      "apps/web/src/app/api/venues/[venueId]/integrations/notifications/status/route.ts",
      "apps/web/src/app/api/venues/[venueId]/integrations/notifications/connect/route.ts",
      "apps/web/src/app/api/venues/[venueId]/integrations/notifications/disconnect/route.ts",
      "apps/web/src/app/api/venues/[venueId]/notifications/retry/route.ts",
      "apps/web/src/app/api/venues/[venueId]/notifications/process/route.ts",
    ]) {
      expect(read(file), file).toContain("proxyApiRequest");
    }

    const fr = read("packages/i18n/src/messages/fr-CA.ts");
    const en = read("packages/i18n/src/messages/en-CA.ts");
    for (const key of [
      "notifications: {",
      "smsConfirmationBody:",
      "smsPendingBody:",
      "smsReminderBody:",
      "smsCancellationBody:",
      "smsWaitlistReadyBody:",
      "marketingSubject:",
      "marketingBody:",
      "marketingSmsBody:",
      "marketingUnsubscribe:",
      "notificationSettings: {",
      "providerTwilio:",
      "providerPostmark:",
      "stateConnected:",
      "stateReauth:",
      "actionConnectSuccess:",
      "actionRetrySuccess:",
      "alertsTitle:",
      "alertsNone:",
      "countDelivered:",
      "recentTitle:",
      "recentEmpty:",
      "rateLimitsTitle:",
      "rateLimitRecipient:",
      "retryPolicyLabel:",
      "suppressionsTitle:",
      "suppressionStop:",
      "suppressionComplaint:",
      "suppressionHardBounce:",
      "templateMarketingOffer:",
      "statusComplained:",
      "fromLabel:",
    ]) {
      expect(fr, `fr ${key}`).toContain(key);
      expect(en, `en ${key}`).toContain(key);
    }

    const integration = read("tests/integration/notifications.test.mjs");
    for (const contract of [
      "AT-INT-09",
      "AT-INT-10",
      "AT-RES-15",
      "AT-RES-16",
      "AT-RES-21",
      "AT-COMP-08",
      "AT-COMP-09",
      "STOP",
      "marketing_consent_required",
      "rate_limited",
      "not_connected",
      "provider_unavailable",
      "twilio_sbx_",
      "postmark_sbx_",
      "notification_suppression",
      "notification_delivery_event",
      "notification.delivery_alert",
      "notification.opt_out",
      "notification.complained",
      "notification.bounced",
      "postmark_complaint",
      "postmark_bounce",
      "twilio_stop",
      "integration.notifications.connected",
      "integration.notifications.disconnected",
      "outage-code",
    ]) {
      expect(integration, contract).toContain(contract);
    }
    const e2e = read("tests/e2e/notifications.spec.ts");
    for (const contract of [
      "notifications-panel",
      "notifications-status",
      "notifications-disconnect-postmark",
      "notifications-connect-postmark",
      "notifications-alerts-empty",
      "notifications-recent",
      "Fournisseur déconnecté.",
      "Fournisseur connecté.",
      "document.documentElement.scrollWidth",
    ]) {
      expect(e2e, contract).toContain(contract);
    }
    const docs = read("docs/notifications.md");
    for (const contract of [
      "STEP-027",
      "0015_notifications.sql",
      "notification_delivery_event",
      "notification_suppression",
      "AT-INT-09",
      "AT-INT-10",
      "No live Twilio",
      "pnpm test:notifications",
      "pnpm test:e2e -- notifications",
      "tests/e2e/notifications.spec.ts",
      "STOP",
      "rate_limited",
      "notification.delivery_alert",
      "postmark_complaint",
      "twilio_stop",
    ]) {
      expect(docs, contract).toContain(contract);
    }
    expect(read("package.json")).toContain('"test:notifications"');
    expect(read("README.md")).toContain("docs/notifications.md");
  });
});

describe("STEP-028 Training mode and demo data", () => {
  it("ships the isolated training venue, deterministic reset, role-based 22-minute tour, persistent banners, API/proxies, and docs", () => {
    for (const file of [
      "packages/domain/src/training.ts",
      "packages/domain/src/training.test.ts",
      "apps/api/src/training/training.ts",
      "apps/api/src/training/training.service.ts",
      "apps/api/src/training/training.controller.ts",
      "apps/api/src/training/training.module.ts",
      "apps/api/src/training/training-mode.ts",
      "apps/web/src/features/training/model.ts",
      "apps/web/src/features/training/model.test.ts",
      "apps/web/src/features/training/client.ts",
      "apps/web/src/components/training/training-banner.tsx",
      "apps/web/src/components/training/training-workspace.tsx",
      "apps/web/src/components/training/training-settings-panel.tsx",
      "apps/web/src/app/(manager)/training/page.tsx",
      "apps/web/src/app/api/venues/[venueId]/training/route.ts",
      "apps/web/src/app/api/venues/[venueId]/training/reset/route.ts",
      "apps/tablet/src/components/training-tour-card.tsx",
      "apps/kds/src/components/training-tour-card.tsx",
      "tests/integration/training.test.mjs",
      "tests/e2e/training.spec.ts",
      "docs/training.md",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }

    const domain = read("packages/domain/src/training.ts");
    for (const contract of [
      "TRAINING_ONBOARDING_BUDGET_MINUTES = 30",
      'TRAINING_TOUR_STEP_IDS = ["host", "seat", "order", "kds", "pay"]',
      "TRAINING_TOUR_STEPS",
      "trainingStepsForRole",
      "trainingStepsForRoles",
      "trainingOnboardingMinutes",
      "isTrainingOnboardingWithinBudget",
      "trainingProgressStorageKey",
      "parseTrainingProgress",
      "serializeTrainingProgress",
      "resumeTrainingStep",
      "startTrainingStep",
      "completeTrainingStep",
      "skipTrainingProgress",
      "resumeTrainingProgress",
      "trainingProgressPercent",
      "isTrainingEnabledForVenue",
      'TRAINING_DEMO_OPEN_TABLES = ["D04", "D07", "D13", "PAT02", "B01"]',
      'TRAINING_DEMO_RESERVATION_TIMES = ["18:30", "19:00", "19:30", "20:00"]',
    ]) {
      expect(domain, contract).toContain(contract);
    }
    expect(read("packages/domain/src/index.ts")).toContain('export * from "./training.js"');
    expect(read("packages/domain/package.json")).toContain('"./training"');
    expect(read("packages/domain/src/training.test.ts")).toContain("22");
    expect(read("packages/domain/src/training.test.ts")).toContain(
      "isTrainingOnboardingWithinBudget",
    );

    const service = read("apps/api/src/training/training.service.ts");
    for (const contract of [
      "async getStatus",
      "async reset",
      "reset_training_venue",
      "not_training_venue",
      "isVenueTraining",
      "pg_advisory_xact_lock",
      "training.reset",
      "resetDemo",
      "recalculateCheckTotals",
      "int_tr_demo_moneris",
      "vault://local-sandbox/moneris",
      "training-1",
      "res_tr_demo_",
      "wait_tr_demo_",
      "notification_delivery_event",
      "fiscal_document",
    ]) {
      expect(service, contract).toContain(contract);
    }
    const controller = read("apps/api/src/training/training.controller.ts");
    for (const contract of [
      '@Controller("v1/venues/:venueId/training")',
      "@Get()",
      '@Post("reset")',
      "trainingResetSchema",
    ]) {
      expect(controller, contract).toContain(contract);
    }
    expect(read("apps/api/src/app.module.ts")).toContain("TrainingModule");
    expect(read("apps/api/src/training/training.module.ts")).toContain("TrainingService");
    expect(read("apps/api/src/auth/session.service.ts")).toContain("isTrainingEnabledForVenue");
    expect(read("apps/api/src/auth/auth.types.ts")).toContain("training");
    expect(read("apps/api/src/notifications/notifications.service.ts")).toContain(
      "isVenueTraining",
    );
    expect(read("apps/api/src/notifications/notifications.service.ts")).toContain("training_sim_");
    expect(read("apps/api/src/notifications/notifications.service.ts")).toContain(
      "training_simulated",
    );
    const seedAuth = read("packages/db/src/seed-auth.ts");
    expect(seedAuth).toContain("ven_maison_orme_training");
    expect(seedAuth).toContain("step-028-auth-fixtures-v3");
    expect(seedAuth).toContain("ORME_VENUES");

    const model = read("apps/web/src/features/training/model.ts");
    for (const contract of [
      "parseTrainingProgress",
      "trainingStorageKey",
      "trainingProgressFromStorage",
      "trainingProgressToStorage",
      "resumeTourStep",
      "beginTourStep",
      "finishTourStep",
      "skipTour",
      "resumeTour",
      "tourPercent",
      "trainingStepTitleKey",
      "trainingStepBodyKey",
      "trainingSurfaceKey",
      "trainingQuickRefKey",
      "trainingRoleLabelKey",
      "trainingQuickRefGroups",
      "formatTrainingDate",
    ]) {
      expect(model, contract).toContain(contract);
    }
    const client = read("apps/web/src/features/training/client.ts");
    for (const contract of ["fetchTrainingStatus", "resetTrainingDemo", "trainingApiPath"]) {
      expect(client, contract).toContain(contract);
    }
    const banner = read("apps/web/src/components/training/training-banner.tsx");
    for (const contract of [
      "export function TrainingBanner",
      'data-testid="training-banner"',
      "amber-soft",
      "min-h-10",
      't("banner")',
    ]) {
      expect(banner, contract).toContain(contract);
    }
    const workspace = read("apps/web/src/components/training/training-workspace.tsx");
    for (const contract of [
      "export function TrainingWorkspace",
      'data-testid="training-workspace"',
      'data-hydrated={hydrated ? "true" : "false"}',
      'data-testid="training-estimate"',
      'data-testid="training-progress-label"',
      'data-testid="training-tour-current"',
      'data-testid="training-next"',
      'data-testid="training-skip"',
      'data-testid="training-resume"',
      'data-testid="training-restart"',
      'data-testid="training-skipped"',
      'data-testid="training-completed"',
      "training-step-",
      'data-testid="training-demo"',
      'data-testid="training-quickref"',
      "trainingQuickRefGroups",
      "trainingStorageKey",
    ]) {
      expect(workspace, contract).toContain(contract);
    }
    const settingsPanel = read("apps/web/src/components/training/training-settings-panel.tsx");
    for (const contract of [
      "export function TrainingSettingsPanel",
      'data-testid="training-settings-panel"',
      'data-testid="training-reset"',
      'data-testid="training-reset-notice"',
      'data-testid="training-reset-cancel"',
      'data-testid="training-reset-confirm"',
      "resetTrainingDemo",
      "fetchTrainingStatus",
    ]) {
      expect(settingsPanel, contract).toContain(contract);
    }
    expect(read("apps/web/src/app/(manager)/layout.tsx")).toContain(
      "training={venue?.training === true}",
    );
    expect(read("apps/web/src/components/manager-shell.tsx")).toContain("TrainingBanner");
    expect(read("apps/web/src/app/(manager)/settings/page.tsx")).toContain("TrainingSettingsPanel");
    for (const file of [
      "apps/web/src/app/api/venues/[venueId]/training/route.ts",
      "apps/web/src/app/api/venues/[venueId]/training/reset/route.ts",
    ]) {
      expect(read(file), file).toContain("proxyApiRequest");
    }

    const tabletCard = read("apps/tablet/src/components/training-tour-card.tsx");
    for (const contract of [
      "export function TrainingTourCard",
      'testID="training-tour"',
      'testID="training-tour-step"',
      'testID="training-next"',
      'testID="training-skip"',
      'testID="training-resume"',
      'testID="training-restart"',
      'testID="training-skipped"',
      'testID="training-completed"',
      "AsyncStorage",
      "trainingProgressStorageKey",
    ]) {
      expect(tabletCard, contract).toContain(contract);
    }
    const tabletTopbar = read("apps/tablet/src/components/topbar.tsx");
    for (const contract of [
      'testID="venue-switcher"',
      'testID="training-banner"',
      "amberSoft",
      '"training.banner"',
      "switchVenue",
    ]) {
      expect(tabletTopbar, contract).toContain(contract);
    }
    const tabletAuth = read("apps/tablet/src/providers/auth-provider.tsx");
    for (const contract of ["switchVenue", "tabletVenueStorageKey", "preferredVenueId"]) {
      expect(tabletAuth, contract).toContain(contract);
    }
    expect(read("apps/tablet/src/app/(tabs)/index.tsx")).toContain("TrainingTourCard");
    expect(read("apps/tablet/src/app/(tabs)/server.tsx")).toContain("TrainingTourCard");

    const kdsCard = read("apps/kds/src/components/training-tour-card.tsx");
    for (const contract of [
      "export function KdsTrainingTourCard",
      'data-testid="training-tour"',
      'data-testid="training-tour-step"',
      'data-testid="training-next"',
      'data-testid="training-skip"',
      'data-testid="training-resume"',
      'data-testid="training-restart"',
      'data-testid="training-skipped"',
      'data-testid="training-completed"',
      "trainingProgressStorageKey",
    ]) {
      expect(kdsCard, contract).toContain(contract);
    }
    const passShell = read("apps/kds/src/components/pass-shell.tsx");
    for (const contract of [
      "KdsTrainingTourCard",
      'data-testid="venue-switcher"',
      'data-testid="training-banner"',
      '"training.banner"',
      "venue-option-",
      "amber-soft",
    ]) {
      expect(passShell, contract).toContain(contract);
    }

    const fr = read("packages/i18n/src/messages/fr-CA.ts");
    const en = read("packages/i18n/src/messages/en-CA.ts");
    for (const key of [
      "training: {",
      "banner:",
      "bannerLink:",
      "estimatedTime:",
      "stepHostTitle:",
      "stepSeatTitle:",
      "stepOrderTitle:",
      "stepKdsTitle:",
      "stepPayTitle:",
      "quickRefHostTitle:",
      "quickRefServerTitle:",
      "quickRefKdsTitle:",
      "quickRefManagerTitle:",
      "resetConfirmTitle:",
      "resetSuccess:",
      "resetNotTraining:",
      "resetForbidden:",
      "trainingBadge:",
      "tourProgressStored:",
    ]) {
      expect(fr, `fr ${key}`).toContain(key);
      expect(en, `en ${key}`).toContain(key);
    }
    for (const key of ["trainingTitle:", "trainingSubtitle:", "training:"]) {
      expect(fr, `fr ${key}`).toContain(key);
      expect(en, `en ${key}`).toContain(key);
    }

    expect(read("packages/domain/src/rbac.ts")).toContain("reset_training_venue");
    const integration = read("tests/integration/training.test.mjs");
    for (const contract of [
      "training_mode",
      "not_training_venue",
      "training_simulated",
      "training-1",
      "vault://local-sandbox/moneris",
      "D04",
      "403",
      "409",
      "training.reset",
      "training_sim_",
    ]) {
      expect(integration, contract).toContain(contract);
    }
    const e2e = read("tests/e2e/training.spec.ts");
    for (const contract of [
      "training-banner",
      "training-workspace",
      "training-estimate",
      "22 min",
      "training-reset-confirm",
      "training-demo",
      "training-tour-step",
      "venue-switcher",
      "training-skipped",
      "training-completed",
      "document.documentElement.scrollWidth",
      "venue-option-",
    ]) {
      expect(e2e, contract).toContain(contract);
    }
    const docs = read("docs/training.md");
    for (const contract of [
      "STEP-028",
      "ven_maison_orme_training",
      "training_mode",
      "not_training_venue",
      "reset_training_venue",
      "training.reset",
      "training_simulated",
      "TRAINING_ONBOARDING_BUDGET_MINUTES = 30",
      "22 minutes",
      "training-1",
      "No live",
      "pnpm test:e2e -- training",
      "tests/e2e/training.spec.ts",
      "resumable on reload",
    ]) {
      expect(docs, contract).toContain(contract);
    }
    expect(read("README.md")).toContain("docs/training.md");
    expect(read("PLAN.md")).toContain("STEP-028");
  });
});

describe("STEP-029 Security hardening", () => {
  it("ships layered rate limits, strict CORS/CSP headers, secret validation/scan, audit contracts, dependency overrides, and threat/pen-test docs", () => {
    for (const file of [
      "packages/domain/src/security.ts",
      "packages/domain/src/security.test.ts",
      "apps/api/src/security/rate-limit.ts",
      "apps/api/src/security/security-headers.ts",
      "apps/api/src/security/security.test.ts",
      "apps/api/src/env.test.ts",
      "apps/web/src/lib/security-headers.ts",
      "apps/web/src/lib/security-headers.test.ts",
      "scripts/security-scan.mjs",
      "tests/integration/security.test.mjs",
      "docs/security.md",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }

    const domain = read("packages/domain/src/security.ts");
    for (const contract of [
      "SECURITY_RATE_LIMIT_WINDOW_MS = 60_000",
      "SECURITY_RATE_LIMITS",
      "globalPerMinute: 1000",
      "authPerMinute: 100",
      "publicBookingCreatePerMinute: 60",
      "publicExportPerMinute: 60",
      "evaluateRateLimit",
      "securityRateLimitBucketsForPath",
      "areRateLimitsExemptPath",
      "normalizeCorsOrigin",
      "parseCorsOrigins",
      "isCorsOriginAllowed",
      "API_CONTENT_SECURITY_POLICY",
      "apiSecurityHeaders",
      "buildWebContentSecurityPolicy",
      "webSecurityHeaders",
      "validateProductionSecret",
      "SECRET_SCAN_RULES",
      "PRIVILEGED_AUDIT_ACTIONS",
      "isPrivilegedAuditAction",
    ]) {
      expect(domain, contract).toContain(contract);
    }
    expect(read("packages/domain/src/index.ts")).toContain('export * from "./security.js"');
    expect(read("packages/domain/package.json")).toContain('"./security"');
    expect(read("packages/domain/src/rbac.test.ts")).toContain("RBAC matrix");

    const app = read("apps/api/src/app.ts");
    for (const contract of [
      "registerSecurityHeaders",
      "registerSecurityRateLimits",
      "registerCors",
      "registerRequestObservability",
    ]) {
      expect(app, contract).toContain(contract);
    }
    const hookSection = app.slice(app.indexOf("const fastify"));
    expect(hookSection.indexOf("registerSecurityHeaders(fastify")).toBeLessThan(
      hookSection.indexOf("registerCors(fastify"),
    );
    expect(hookSection.indexOf("registerRequestObservability(fastify")).toBeLessThan(
      hookSection.indexOf("registerSecurityRateLimits(fastify"),
    );

    const cors = read("apps/api/src/cors.ts");
    for (const contract of [
      "resolveCorsOrigins",
      "isAllowedCorsOrigin",
      "corsHeadersForOrigin",
      "parseCorsOrigins",
      "isCorsOriginAllowed",
      "no wildcards",
      "https:// origins in production",
      "access-control-allow-credentials",
      "access-control-allow-origin",
      'vary: "Origin"',
    ]) {
      expect(cors, contract).toContain(contract);
    }

    const env = read("apps/api/src/env.ts");
    for (const contract of [
      "interface SecurityConfig",
      "resolveSecurityConfig",
      "SECURITY_RATE_LIMIT_PER_MINUTE",
      "SECURITY_AUTH_RATE_LIMIT_PER_MINUTE",
      "SECURITY_PUBLIC_EXPORT_RATE_LIMIT_PER_MINUTE",
      "validateProductionSecret",
      "AUTH_JWT_SECRET",
      "INTEGRATION_ENCRYPTION_KEY",
      "LIGHTSPEED_WEBHOOK_SECRET",
      "MONERIS_WEBHOOK_SECRET",
      "TWILIO_WEBHOOK_SECRET",
      "POSTMARK_WEBHOOK_SECRET",
    ]) {
      expect(env, contract).toContain(contract);
    }
    expect(read("apps/api/src/index.ts")).toContain("resolveSecurityConfig");
    expect(read(".env.example")).toContain("SECURITY_RATE_LIMIT_PER_MINUTE=1000");
    expect(read(".env.example")).toContain("SECURITY_AUTH_RATE_LIMIT_PER_MINUTE=100");
    expect(read(".env.example")).toContain("SECURITY_PUBLIC_EXPORT_RATE_LIMIT_PER_MINUTE=60");
    expect(read(".env.example")).toContain("wildcards, paths, credentials");

    const rateLimit = read("apps/api/src/security/rate-limit.ts");
    for (const contract of [
      "export class FixedWindowRateLimiter",
      "export function registerSecurityRateLimits",
      "maxBuckets = 20_000",
      "evaluateRateLimit",
      "areRateLimitsExemptPath",
      "securityRateLimitBucketsForPath",
      'code: "rate_limited"',
      "status: 429",
      '"retry-after"',
      "x-ratelimit-limit",
      "x-ratelimit-remaining",
      "x-ratelimit-reset",
      "request.rate_limited",
    ]) {
      expect(rateLimit, contract).toContain(contract);
    }
    const headers = read("apps/api/src/security/security-headers.ts");
    for (const contract of ["registerSecurityHeaders", "apiSecurityHeaders", "production"]) {
      expect(headers, contract).toContain(contract);
    }
    const publicRateLimit = read("apps/api/src/reservations/public-rate-limit.service.ts");
    expect(publicRateLimit).toContain("FixedWindowRateLimiter");
    for (const file of [
      "apps/api/src/reservations/public-reservations.controller.ts",
      "apps/api/src/menus/public-menus.controller.ts",
    ]) {
      expect(read(file), file).toContain("SECURITY_RATE_LIMITS");
    }
    for (const file of [
      "apps/api/src/floors/floors.controller.ts",
      "apps/api/src/menus/menus.controller.ts",
      "apps/api/src/host-board/host-board.controller.ts",
    ]) {
      const source = read(file);
      expect(source, file).toContain("apiSecurityHeaders");
      expect(source, file).toContain("corsHeadersForOrigin");
    }

    const webConfig = read("apps/web/next.config.ts");
    for (const contract of [
      "resolveWebSecurityHeaders",
      "poweredByHeader: false",
      "headers()",
      "securityHeaders",
    ]) {
      expect(webConfig, contract).toContain(contract);
    }
    const webHeaders = read("apps/web/src/lib/security-headers.ts");
    for (const contract of [
      "webSecurityHeaders",
      "NEXT_PUBLIC_API_URL",
      "NEXT_PUBLIC_SENTRY_DSN",
    ]) {
      expect(webHeaders, contract).toContain(contract);
    }

    const scan = read("scripts/security-scan.mjs");
    for (const contract of [
      "SECRET_SCAN_RULES",
      "git",
      "forbidden-file",
      ".env",
      ".pem",
      ".key",
      "forbiddenNames",
    ]) {
      expect(scan, contract).toContain(contract);
    }

    const integration = read("tests/integration/security.test.mjs");
    for (const contract of [
      "default-src 'none'",
      "access-control-allow-origin",
      "access-control-allow-credentials",
      "OPTIONS",
      "429",
      "retry-after",
      "rate_limited",
      "x-ratelimit-limit",
      "1000",
      "venueGetPaths",
      "rbac.denied",
      "role_table_grants",
      "vif_app",
      "INSERT",
      "SELECT",
      "x-moneris-signature",
      "x-lightspeed-signature",
    ]) {
      expect(integration, contract).toContain(contract);
    }

    const apiSource = listFiles("apps/api/src", /\.ts$/).reduce(
      (combined, file) => combined + read(file),
      "",
    );
    for (const action of [
      "auth.login",
      "auth.logout",
      "auth.mfa_enabled",
      "staff.invited",
      "staff.invite_accepted",
      "staff.role_changed",
      "venue.updated",
      "rbac.denied",
      "approval.granted",
      "approval.pin_rejected",
      "floor.created",
      "floor.published",
      "floor.deleted",
      "menu.published",
      "guest.merged",
      "guest.exported",
      "guest.anonymized",
      "check.closed",
      "check.reopened",
      "check.comp_applied",
      "check.discount_applied",
      "close.completed",
      "close.reopened",
      "payment.refunded",
      "training.reset",
      "integration.lightspeed.connected",
      "integration.lightspeed.disconnected",
      "integration.moneris.connected",
      "integration.moneris.disconnected",
      "integration.notifications.connected",
      "integration.notifications.disconnected",
      "integration.quickbooks.connected",
      "integration.quickbooks.disconnected",
      "sync.conflict.resolved",
    ]) {
      expect(apiSource, `privileged audit action ${action}`).toContain(action);
    }

    const pkg = read("package.json");
    for (const contract of [
      '"test:security"',
      "packages/domain/src/security.test.ts",
      "packages/domain/src/rbac.test.ts",
      "apps/api/src/security/security.test.ts",
      "apps/web/src/lib/security-headers.test.ts",
      "tests/integration/security.test.mjs",
      "scripts/security-scan.mjs",
      "pnpm audit --audit-level=high",
      '"postcss": "8.5.35"',
      '"node-forge": "1.7.0"',
      '"glob": "15.0.21"',
      '"minimatch": "11.0.33"',
      '"@isaacs/nonrecursive-glob-match": "1.1.15"',
      '"esbuild": "0.28.2"',
    ]) {
      expect(pkg, contract).toContain(contract);
    }

    const docs = read("docs/security.md");
    for (const contract of [
      "STEP-029",
      "Threat model",
      "Pen-test checklist",
      "T-01",
      "T-20",
      "PT-01",
      "PT-28",
      "RBAC matrix",
      "PRIVILEGED_AUDIT_ACTIONS",
      "SECURITY_RATE_LIMITS",
      "Retry-After",
      "CSP",
      "CORS",
      "Content-Security-Policy",
      "validateProductionSecret",
      "scripts/security-scan.mjs",
      "pnpm audit",
      "pnpm test:security",
      "vif_app",
      "0 vulnerabilities",
      "no high/critical",
    ]) {
      expect(docs, contract).toContain(contract);
    }
    expect(read("README.md")).toContain("docs/security.md");
    expect(read("PLAN.md")).toContain("STEP-029");
  });
});

describe("STEP-030 Privacy and compliance", () => {
  it("ships a signed PIA/DPA, consent capture/log, retention jobs with legal hold, compliance UI, French audit, allergen disclaimers, and tip rules", () => {
    for (const file of [
      "packages/domain/src/compliance.ts",
      "packages/domain/src/compliance.test.ts",
      "packages/db/migrations/0016_compliance_privacy.sql",
      "apps/api/src/compliance/compliance.ts",
      "apps/api/src/compliance/compliance.service.ts",
      "apps/api/src/compliance/compliance.controller.ts",
      "apps/api/src/compliance/compliance.module.ts",
      "apps/web/src/features/compliance/model.ts",
      "apps/web/src/features/compliance/client.ts",
      "apps/web/src/features/compliance/model.test.ts",
      "apps/web/src/components/compliance/compliance-panel.tsx",
      "apps/web/src/components/privacy/public-privacy-notice.tsx",
      "apps/web/src/app/(public)/privacy/page.tsx",
      "apps/web/src/app/api/tenants/[tenantId]/compliance/route.ts",
      "apps/web/src/app/api/tenants/[tenantId]/compliance/retention/run/route.ts",
      "apps/web/src/app/api/venues/[venueId]/guests/[id]/legal-hold/route.ts",
      "scripts/compliance-audit.mjs",
      "scripts/french-audit.mjs",
      "tests/integration/compliance.test.mjs",
      "tests/e2e/compliance.spec.ts",
      "docs/pia.md",
      "docs/dpa.md",
      "docs/compliance.md",
      "docs/french-audit.md",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }

    const domain = read("packages/domain/src/compliance.ts");
    for (const contract of [
      'COMPLIANCE_PRIVACY_NOTICE_VERSION = "2026-12-31"',
      "COMPLIANCE_PRIVACY_OFFICER",
      "PIA_CHECKLIST_IDS",
      "COMPLIANCE_PIA",
      'status: "signed"',
      'signedAt: "2026-12-31"',
      "RETENTION_POLICY",
      "fiscalRecordsYears: 6",
      "guestInactiveMonths: 24",
      "auditLogsMonths: 24",
      "paymentReferencesYears: 7",
      "backupsPitrDays: 35",
      "backupArchivesMonths: 12",
      "RETENTION_SCHEDULE",
      "COMPLIANCE_SUBPROCESSORS",
      "COMPLIANCE_TIP_POLICY",
      "FRENCH_AUDIT_CRITICAL_FLOW_IDS",
      "subtractUtcMonths",
      "guestRetentionCutoff",
      "evaluateGuestRetention",
      "legal_hold",
      "deletion_requested",
      "inactive_24_months",
      "open_activity",
    ]) {
      expect(domain, contract).toContain(contract);
    }
    expect(read("packages/domain/src/index.ts")).toContain('export * from "./compliance.js"');
    expect(read("packages/domain/package.json")).toContain('"./compliance"');

    const migration = read("packages/db/migrations/0016_compliance_privacy.sql");
    for (const contract of [
      'ALTER TABLE "guest" ADD COLUMN "legal_hold" boolean DEFAULT false NOT NULL',
      'ALTER TABLE "guest" ADD COLUMN "legal_hold_reason" text',
      'ALTER TABLE "guest" ADD COLUMN "legal_hold_at" timestamp with time zone',
      'CREATE INDEX "guest_tenant_legal_hold_idx"',
    ]) {
      expect(migration, contract).toContain(contract);
    }
    expect(read("packages/db/migrations/meta/_journal.json")).toContain("0016_compliance_privacy");
    const schema = read("packages/db/src/schema.ts");
    for (const contract of ['legalHold: boolean("legal_hold")', "legalHoldReason", "legalHoldAt"]) {
      expect(schema, contract).toContain(contract);
    }

    const service = read("apps/api/src/compliance/compliance.service.ts");
    for (const contract of [
      "export class ComplianceService",
      "onModuleInit",
      "onModuleDestroy",
      "runScheduledRetention",
      "async getStatus",
      "async runRetention",
      "private async executeRetention",
      "loadCandidates",
      "evaluateGuestRetention",
      "anonymizeFromRetention",
      "pg_advisory_xact_lock",
      "compliance_retention:",
      "compliance.retention_run",
      "guest.anonymized",
      "retention_job",
      "retention_scheduler",
      "deletion_requested",
      "inactive_24_months",
      "skippedLegalHold",
      "skippedOpenActivity",
      "skippedActive",
      "expiredExportsDeleted",
      '"check" c',
      "Invité anonymisé",
      "dryRun",
    ]) {
      expect(service, contract).toContain(contract);
    }
    const controller = read("apps/api/src/compliance/compliance.controller.ts");
    for (const contract of [
      '@Controller("v1/tenants/:tenantId/compliance")',
      "@Get()",
      '@Post("retention/run")',
      "retentionRunSchema",
      "getStatus",
      "runRetention",
    ]) {
      expect(controller, contract).toContain(contract);
    }
    expect(read("apps/api/src/app.module.ts")).toContain("ComplianceModule");
    expect(read("apps/api/src/compliance/compliance.module.ts")).toContain("ComplianceService");
    const env = read("apps/api/src/env.ts");
    for (const contract of [
      "interface ComplianceConfig",
      "resolveComplianceConfig",
      "COMPLIANCE_RETENTION_INTERVAL_HOURS",
      "retentionIntervalHours",
    ]) {
      expect(env, contract).toContain(contract);
    }
    expect(read("apps/api/src/index.ts")).toContain("resolveComplianceConfig");
    expect(read(".env.example")).toContain("COMPLIANCE_RETENTION_INTERVAL_HOURS=24");

    const guestService = read("apps/api/src/guests/guests.service.ts");
    for (const contract of [
      "setLegalHold",
      "guest.legal_hold_changed",
      "legal_hold",
      "Release the legal hold",
    ]) {
      expect(guestService, contract).toContain(contract);
    }
    expect(read("apps/api/src/guests/guests.controller.ts")).toContain(
      '@Post(":venueId/guests/:id/legal-hold")',
    );
    expect(read("apps/api/src/guests/guests.ts")).toContain("legalHoldSchema");
    expect(read("apps/web/src/features/guests/types.ts")).toContain("legalHold: boolean");

    expect(read("apps/api/src/reservations/reservations.ts")).toContain("marketingConsent");
    const reservationService = read("apps/api/src/reservations/reservations.service.ts");
    expect(reservationService).toContain("if (input.marketingConsent)");
    expect(reservationService).toContain("'marketing', true, 'public_booking'");
    expect(read("apps/web/src/components/booking/public-booking.tsx")).toContain(
      "marketingConsent",
    );
    expect(read("apps/web/src/components/booking/public-booking.tsx")).toContain(
      'data-testid="booking-allergen-disclaimer"',
    );
    expect(read("apps/web/src/components/booking/public-booking.tsx")).toContain(
      'data-testid="booking-privacy-link"',
    );

    const panel = read("apps/web/src/components/compliance/compliance-panel.tsx");
    for (const contract of [
      "export function CompliancePanel",
      'data-testid="compliance-panel"',
      'data-testid="compliance-pia"',
      'data-testid="compliance-counts"',
      'data-testid="compliance-retention"',
      'data-testid="compliance-policies"',
      'data-testid="compliance-subprocessors"',
      'data-testid="compliance-retention-button"',
      'data-testid="compliance-retention-confirm"',
      'data-testid="compliance-retention-cancel"',
      'data-testid="compliance-notice"',
      'data-testid="compliance-last-run"',
      "fetchComplianceStatus",
      "runRetention",
      "Dialog",
      "retentionLabelKey",
      "subprocessorModeKey",
    ]) {
      expect(panel, contract).toContain(contract);
    }
    expect(read("apps/web/src/app/(manager)/settings/page.tsx")).toContain("CompliancePanel");
    expect(read("apps/web/src/app/(manager)/settings/page.tsx")).toContain("view_audit_log");
    for (const file of [
      "apps/web/src/app/api/tenants/[tenantId]/compliance/route.ts",
      "apps/web/src/app/api/tenants/[tenantId]/compliance/retention/run/route.ts",
      "apps/web/src/app/api/venues/[venueId]/guests/[id]/legal-hold/route.ts",
    ]) {
      expect(read(file), file).toContain("proxyApiRequest");
    }
    const client = read("apps/web/src/features/compliance/client.ts");
    for (const contract of ["fetchComplianceStatus", "runRetention", "ComplianceApiError"]) {
      expect(client, contract).toContain(contract);
    }
    const model = read("apps/web/src/features/compliance/model.ts");
    for (const contract of [
      "retentionLabelKey",
      "subprocessorModeKey",
      "complianceRunErrorKey",
      "lastRunNumber",
      "formatComplianceDate",
    ]) {
      expect(model, contract).toContain(contract);
    }

    const privacy = read("apps/web/src/components/privacy/public-privacy-notice.tsx");
    for (const contract of [
      "export function PublicPrivacyNotice",
      'data-testid="privacy-notice"',
      'data-testid="privacy-version"',
      "COMPLIANCE_PRIVACY_NOTICE_VERSION",
      "COMPLIANCE_PRIVACY_OFFICER",
      "privacy.officerTitle",
      "privacy.retentionBody",
      "privacy.rightsBody",
      "privacy.allergenBody",
      "htmlLang",
    ]) {
      expect(privacy, contract).toContain(contract);
    }
    expect(read("apps/web/src/app/(public)/privacy/page.tsx")).toContain("PublicPrivacyNotice");
    expect(read("apps/web/src/middleware.ts")).toContain('"/privacy"');
    expect(read("apps/web/src/components/booking/public-manage.tsx")).toContain(
      'data-testid="manage-privacy-link"',
    );
    expect(read("apps/web/src/components/menu/public-qr-menu.tsx")).toContain(
      'data-testid="qr-privacy-link"',
    );
    expect(read("apps/kds/src/components/pass-shell.tsx")).toContain(
      'data-testid="kds-allergen-disclaimer"',
    );
    expect(read("apps/tablet/src/components/ordering/ordering-sheets.tsx")).toContain(
      'testID="ordering-allergen-disclaimer"',
    );
    expect(read("apps/web/src/components/guests/guest-crm.tsx")).toContain(
      'data-testid="guest-legal-hold"',
    );

    const frenchScript = read("scripts/french-audit.mjs");
    for (const contract of [
      "FRENCH_AUDIT_CRITICAL_FLOW_IDS",
      "defaultLocale",
      "fr-CA",
      "criticalKeys",
      "booking-allergen-disclaimer",
      "kds-allergen-disclaimer",
      "ordering-allergen-disclaimer",
    ]) {
      expect(frenchScript, contract).toContain(contract);
    }
    const complianceScript = read("scripts/compliance-audit.mjs");
    for (const contract of [
      "docs/pia.md",
      "docs/dpa.md",
      "docs/french-audit.md",
      "docs/compliance.md",
      "test:compliance",
      "Privacy Officer sign-off",
    ]) {
      expect(complianceScript, contract).toContain(contract);
    }

    const fr = read("packages/i18n/src/messages/fr-CA.ts");
    const en = read("packages/i18n/src/messages/en-CA.ts");
    for (const key of [
      "compliance: {",
      "privacy: {",
      "marketingConsentLabel:",
      "privacyNoticeLink:",
      "allergenDisclaimer:",
      "legalHoldFlag:",
      "legalHoldReason:",
      "retentionGuestData:",
      "retentionFiscal:",
      "subprocessorModeSandbox:",
      "runConfirmTitle:",
      "runSuccess:",
      "dataTitle:",
      "consentTitle:",
      "retentionBody:",
      "rightsBody:",
      "allergenBody:",
    ]) {
      expect(fr, `fr ${key}`).toContain(key);
      expect(en, `en ${key}`).toContain(key);
    }

    const integration = read("tests/integration/compliance.test.mjs");
    for (const contract of [
      'signedBy: "Élise Bouchard"',
      "marketingConsent",
      "public_booking",
      "guest.consent_updated",
      "legal_hold",
      "guest.legal_hold_changed",
      "skippedLegalHold",
      "skippedOpenActivity",
      "deletion_requested",
      "inactive_24_months",
      "expiredExportsDeleted",
      "fiscal_document",
      "compliance.retention_run",
      "guest.anonymized",
      "runScheduledRetention",
      "retention_scheduler",
    ]) {
      expect(integration, contract).toContain(contract);
    }

    const pkg = read("package.json");
    for (const contract of [
      '"test:compliance"',
      "packages/domain/src/compliance.test.ts",
      "apps/web/src/features/compliance/model.test.ts",
      "tests/integration/compliance.test.mjs",
      "scripts/compliance-audit.mjs",
      "scripts/french-audit.mjs",
    ]) {
      expect(pkg, contract).toContain(contract);
    }

    const pia = read("docs/pia.md");
    for (const contract of [
      "Status | **Signed**",
      "Élise Bouchard",
      "2026-12-31",
      "[x] **Data map**",
      "[x] **Necessity and proportionality assessment**",
      "[x] **Consent and notice review**",
      "[x] **Retention and deletion schedule**",
      "[x] **Access/portability process**",
      "[x] **Security safeguards**",
      "[x] **Cross-border transfer review**",
      "[x] **Subprocessor list and DPAs**",
      "[x] **Breach notification procedure**",
      "[x] **Privacy Officer sign-off**",
      "Élise Bouchard / signed 2026-12-31",
    ]) {
      expect(pia, contract).toContain(contract);
    }
    const dpa = read("docs/dpa.md");
    for (const contract of [
      "Data Processing Agreement",
      "Subprocessor register",
      "Fly.io",
      "Toronto",
      "Sentry",
      "Twilio",
      "Postmark",
      "Lightspeed",
      "Moneris",
      "QuickBooks",
      "24 hours",
    ]) {
      expect(dpa, contract).toContain(contract);
    }
    const french = read("docs/french-audit.md");
    for (const contract of [
      "Status:** **PASS**",
      "scripts/french-audit.mjs",
      "Critical path results",
      "Manual review checklist",
      'lang="fr-CA"',
    ]) {
      expect(french, contract).toContain(contract);
    }
    const complianceDoc = read("docs/compliance.md");
    for (const contract of [
      "STEP-030",
      "docs/pia.md",
      "docs/dpa.md",
      "docs/french-audit.md",
      "0016_compliance_privacy.sql",
      "ComplianceService",
      "evaluateGuestRetention",
      "pnpm test:compliance",
      "PIA completed and signed",
      "Consent UI and log work",
      "Retention/deletion jobs run",
      "French UI audit passes critical paths",
      "Allergen disclaimer visible",
      "Tip presets pre-tax and neutral",
    ]) {
      expect(complianceDoc, contract).toContain(contract);
    }
    expect(read("README.md")).toContain("docs/compliance.md");
    expect(read("PLAN.md")).toContain("STEP-030");
  });
});

describe("STEP-031 Accessibility and performance", () => {
  it("ships axe/keyboard/contrast/reflow audits, Lighthouse and load budgets, bundle optimizations, and focus fixes", () => {
    for (const file of [
      "packages/domain/src/accessibility.ts",
      "packages/domain/src/accessibility.test.ts",
      "packages/domain/src/performance.ts",
      "packages/domain/src/performance.test.ts",
      "scripts/a11y-audit.mjs",
      "scripts/perf-audit.mjs",
      "tests/e2e/a11y.spec.ts",
      "docs/accessibility.md",
      "docs/performance.md",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }

    const accessibility = read("packages/domain/src/accessibility.ts");
    for (const contract of [
      'ACCESSIBILITY_STANDARD = "WCAG 2.2 AA"',
      "BLOCKING_AXE_IMPACTS",
      '"serious"',
      '"critical"',
      "ACCESSIBILITY_CONTRAST",
      "bodyText: 4.5",
      "ACCESSIBILITY_TOUCH",
      "minimumPx: 44",
      "primaryPx: 56",
      "gapPx: 8",
      "ACCESSIBILITY_ZOOM_PERCENT = 200",
      "ACCESSIBILITY_REDUCED_MOTION_QUERY",
      "ACCESSIBILITY_KEYBOARD_FLOW_IDS",
      "ACCESSIBILITY_ROUTE_IDS",
      "ACCESSIBILITY_LIVE_REGIONS",
      "isBlockingAxeImpact",
      "summarizeAxeViolations",
    ]) {
      expect(accessibility, contract).toContain(contract);
    }
    expect(read("packages/domain/src/index.ts")).toContain('export * from "./accessibility.js"');
    expect(read("packages/domain/package.json")).toContain('"./accessibility"');

    const performance = read("packages/domain/src/performance.ts");
    for (const contract of [
      "PERFORMANCE_BUDGETS",
      "routeBundleGzipKb: 250",
      "fontGzipKb: 120",
      "lighthousePerformance: 90",
      "apiP95Ms: 300",
      "apiErrorRate: 0.001",
      "orderToKdsP95Ms: 2000",
      "realtimeFanoutP95Ms: 300",
      "reportQueryP95Ms: 1000",
      "publicBooking4gCompletionMs: 45_000",
      "hostBoardInteractiveMs: 2000",
      "LIGHTHOUSE_KEY_ROUTE_IDS",
      "PERFORMANCE_LOAD_SCENARIOS",
      "API_LOAD_PROFILE",
      "targetRps: 100",
      "ORDER_TO_KDS_PROFILE",
      "REPORT_QUERY_PROFILE",
      "percentile",
      "meetsLatencyBudget",
      "meetsErrorRateBudget",
      "withinBundleBudget",
    ]) {
      expect(performance, contract).toContain(contract);
    }
    expect(read("packages/domain/src/index.ts")).toContain('export * from "./performance.js"');
    expect(read("packages/domain/package.json")).toContain('"./performance"');

    const tokensTest = read("packages/tokens/src/tokens.test.ts");
    for (const contract of [
      "large text, UI state, and focus rings",
      "Pass (KDS) theme meets 4.5:1",
      "passColors",
      "allergen ink on allergen bg",
    ]) {
      expect(tokensTest, contract).toContain(contract);
    }
    const tokensCss = read("packages/tokens/src/styles.css");
    for (const contract of [
      "--touch-min: 44px",
      "--touch-primary: 56px",
      "prefers-reduced-motion: reduce",
    ]) {
      expect(tokensCss, contract).toContain(contract);
    }
    const tailwind = read("packages/config/src/tailwind.css");
    for (const contract of [
      ":focus-visible",
      ".vif-focus-ring:focus-visible",
      "prefers-reduced-motion: reduce",
      ".vif-sync-pulse",
    ]) {
      expect(tailwind, contract).toContain(contract);
    }

    expect(read("packages/ui/package.json")).toContain('"sideEffects": false');
    const dialog = read("packages/ui/src/components/dialog.tsx");
    for (const contract of ["onCloseAutoFocus", "onCloseAutoFocus ? { onCloseAutoFocus } : {}"]) {
      expect(dialog, contract).toContain(contract);
    }
    const sheet = read("packages/ui/src/components/sheet.tsx");
    for (const contract of [
      "handlePointerDown",
      "handlePointerMove",
      "finishDrag",
      "dragOffset",
      "prefers-reduced-motion: reduce",
      "setPointerCapture",
    ]) {
      expect(sheet, contract).toContain(contract);
    }
    expect(sheet).not.toContain('from "motion/react"');

    const managerShell = read("apps/web/src/components/manager-shell.tsx");
    for (const contract of [
      'href="#main-content"',
      'id="main-content"',
      "tabIndex={-1}",
      'aria-current={active ? "page" : undefined}',
      "skipToContent",
    ]) {
      expect(managerShell, contract).toContain(contract);
    }
    const booking = read("apps/web/src/components/booking/public-booking.tsx");
    for (const contract of [
      "text-accent-hover",
      "min-[440px]:grid-cols-7",
      "aria-label={",
      "dayMonth}",
      "booking-allergen-disclaimer",
      "booking-privacy-link",
    ]) {
      expect(booking, contract).toContain(contract);
    }
    const qr = read("apps/web/src/components/menu/public-qr-menu.tsx");
    expect(qr).toContain('t("menu.qrItemAction")');
    expect(qr).toContain("text-accent-hover");
    expect(read("apps/web/src/components/reports/reports-workspace.tsx")).toContain(
      "bg-accent-soft text-ink",
    );
    const floorPalette = read("apps/web/src/components/floor-plan/floor-palette.tsx");
    for (const contract of ['t("sectionRowLabel"', 't("tableRowLabel"', "sr-only"]) {
      expect(floorPalette, contract).toContain(contract);
    }
    const compliancePanel = read("apps/web/src/components/compliance/compliance-panel.tsx");
    for (const contract of [
      "retentionButtonRef",
      "onCloseAutoFocus",
      "retentionButtonRef.current?.focus()",
    ]) {
      expect(compliancePanel, contract).toContain(contract);
    }
    const login = read("apps/web/src/components/auth/login-form.tsx");
    expect(login).toContain('method="post"');

    const fr = read("packages/i18n/src/messages/fr-CA.ts");
    const en = read("packages/i18n/src/messages/en-CA.ts");
    expect(fr).toContain("qrItemAction:");
    expect(en).toContain("qrItemAction:");

    const a11ySpec = read("tests/e2e/a11y.spec.ts");
    for (const contract of [
      "@axe-core/playwright",
      "AxeBuilder",
      "AT-A11Y-01",
      "AT-A11Y-02",
      "AT-A11Y-05..10",
      "withTags",
      "wcag22aa",
      "setThemeCookie",
      "tabUntil",
      "compliance-retention-button",
      "reducedMotion",
      "scrollWidth > window.innerWidth",
      "chart",
      "-table-toggle",
      "aria-live",
      "aria-pressed",
      "vif_theme",
      "every web route",
    ]) {
      expect(a11ySpec, contract).toContain(contract);
    }

    const a11yScript = read("scripts/a11y-audit.mjs");
    for (const contract of [
      "ACCESSIBILITY_STANDARD",
      "docs/accessibility.md",
      "tests/e2e/a11y.spec.ts",
      "vif-focus-ring",
      "skip link",
      "live regions",
      "table toggles",
      "prefers-reduced-motion",
      "test:a11y",
    ]) {
      expect(a11yScript, contract).toContain(contract);
    }

    const perfScript = read("scripts/perf-audit.mjs");
    for (const contract of [
      "runBundleAudit",
      "app-build-manifest.json",
      "PERFORMANCE_BUDGETS",
      "fonts",
      "runApiLoad",
      "API_LOAD_PROFILE",
      "runOrderToKds",
      "order.sent",
      "kds/tickets",
      "runReportQueries",
      "REPORT_QUERY_PROFILE",
      "runLighthouse",
      "desktopConfig",
      "lighthouse(",
      "cross-origin-opener-policy",
      "puppeteer",
    ]) {
      expect(perfScript, contract).toContain(contract);
    }
    expect(read("package.json")).toContain('"test:a11y"');
    expect(read("package.json")).toContain('"test:perf"');
    expect(read("turbo.json")).toContain('".next/**"');

    const perfDoc = read("docs/performance.md");
    for (const contract of [
      "221.4 KB",
      "81.9 KB",
      "21.34 ms",
      "67.37 ms",
      "63.12 ms",
      "pnpm test:perf",
      "Lighthouse",
      "250 KB gzip",
      "100 rps mixed",
      "order-to-KDS",
      "scripts/perf-audit.mjs",
    ]) {
      expect(perfDoc, contract).toContain(contract);
    }
    const a11yDoc = read("docs/accessibility.md");
    for (const contract of [
      "Status:** **PASS**",
      "0 serious/critical",
      "AT-A11Y-01",
      "AT-A11Y-02",
      "AT-A11Y-05..10",
      "pnpm test:a11y",
      "keyboard",
      "reduced motion",
      "No critical/serious axe violations",
      "Keyboard-only flows pass",
      "Contrast meets AA",
      "Lighthouse performance > 90",
      "API p95 < 300 ms; order-to-KDS p95 < 2 s",
      "scripts/a11y-audit.mjs",
    ]) {
      expect(a11yDoc, contract).toContain(contract);
    }
    expect(read("README.md")).toContain("docs/accessibility.md");
    expect(read("README.md")).toContain("docs/performance.md");
    expect(read("PLAN.md")).toContain("STEP-031");
  });
});

describe("STEP-032 Reliability and chaos tests", () => {
  it("ships SLO/error-budget policy, seven-scenario chaos suite, verified restore drill, and reliability docs", () => {
    for (const file of [
      "packages/domain/src/reliability.ts",
      "packages/domain/src/reliability.test.ts",
      "scripts/chaos-suite.mjs",
      "scripts/reliability-chaos.mjs",
      "scripts/restore-drill.mjs",
      "docs/reliability.md",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }

    const reliability = read("packages/domain/src/reliability.ts");
    for (const contract of [
      "RELIABILITY_TARGETS",
      "uptime: 0.999",
      "syncSuccess: 0.999",
      "apiP95Ms: 300",
      "orderToKdsP95Ms: 2000",
      "lostOrders: 0",
      "reconciliationVarianceCents: 1",
      "wanOutageMinutes: 30",
      "rpoMinutes: 5",
      "rtoMinutes: 60",
      "ERROR_BUDGET_POLICY",
      "windowMinutes: 30 * 24 * 60",
      "warningRemainingFraction: 0.25",
      "criticalRemainingFraction: 0.1",
      "BACKUP_POLICY",
      "pitrDays: 35",
      "monthlyArchivesMonths: 12",
      "CHAOS_SCENARIO_IDS",
      "AT-CHAOS-01",
      "AT-CHAOS-10",
      "evaluateErrorBudget",
      "evaluateRestoreDrill",
      "allowedDowntimeMinutes",
      "burnRate",
      "remainingFraction",
      "meetsRpo",
      "meetsRto",
    ]) {
      expect(reliability, contract).toContain(contract);
    }
    expect(read("packages/domain/src/index.ts")).toContain('export * from "./reliability.js"');
    expect(read("packages/domain/package.json")).toContain('"./reliability"');

    const suite = read("scripts/chaos-suite.mjs");
    for (const contract of [
      "wan-outage",
      "hub-restart",
      "printer-failure",
      "terminal-failure",
      "duplicate-order",
      "duplicate-payment",
      "error-budget",
      "scripts/chaos.mjs",
      "scripts/reliability-chaos.mjs",
      "spawnSync",
      "chaos:suite",
    ]) {
      expect(suite, contract).toContain(contract);
    }

    const chaos = read("scripts/reliability-chaos.mjs");
    for (const contract of [
      "createHub",
      "main.js",
      "hub-restart",
      "printer-failure",
      "terminal-failure",
      "duplicate-order",
      "duplicate-payment",
      "error-budget",
      "taskkill",
      "SIGKILL",
      "ChaosPrinterTransport",
      "printer_offline",
      "term-chaos-timeout",
      "standaloneReference",
      "manual:CHAOS-MAN-42",
      "chaos_duplicate_order_0001",
      "chaos_duplicate_payment_0001",
      "evaluateErrorBudget",
      "evaluateRestoreDrill",
      "partialOrderRolledBack",
      "duplicatePrintSuppressed",
      "doubleCharge",
      "order.sent",
      "kds_ticket",
    ]) {
      expect(chaos, contract).toContain(contract);
    }

    const restore = read("scripts/restore-drill.mjs");
    for (const contract of [
      "runMigrations",
      "snapshotTables",
      'createHash("sha256")',
      "writeFileSync",
      "audit_event",
      "restore.drill.post_backup_marker",
      "create database",
      "json_populate_recordset",
      "session_replication_role = replica",
      "restoreSequences",
      "setval",
      "drop database if exists",
      "vif_restore_drill_",
      "evaluateRestoreDrill",
      "postBackupMarkerAbsent",
      "dataHashVerified",
      "rpoSeconds",
      "rtoSeconds",
      "migrations",
      "rlsTables",
    ]) {
      expect(restore, contract).toContain(contract);
    }

    const pkg = JSON.parse(read("package.json"));
    expect(pkg.scripts["test:chaos"]).toContain("scripts/chaos-suite.mjs");
    expect(pkg.scripts["test:restore"]).toContain("scripts/restore-drill.mjs");

    const doc = read("docs/reliability.md");
    for (const contract of [
      "Status:** **PASS**",
      "AT-CHAOS-01",
      "AT-CHAOS-10",
      "RPO <= 5 min",
      "RTO <= 60 min",
      "43.2 minutes",
      "pnpm test:chaos",
      "pnpm test:restore",
      "wan-outage",
      "hub-restart",
      "printer-failure",
      "terminal-failure",
      "duplicate-order",
      "duplicate-payment",
      "error-budget",
      "Fly Postgres",
      "0.19 s",
      "4.59 s",
      "93,189",
      "66 public tables",
      "17 migrations",
      "64 RLS tables",
      "scripts/restore-drill.mjs",
      "scripts/chaos-suite.mjs",
    ]) {
      expect(doc, contract).toContain(contract);
    }
    expect(read("README.md")).toContain("docs/reliability.md");
    expect(read("PLAN.md")).toContain("STEP-032");
  });
});

describe("STEP-033 Observability and support tooling", () => {
  it("ships shared health/alert/redaction contracts, ops APIs, hub heartbeat, dashboard, status/support pages, docs, and tests", () => {
    for (const file of [
      "packages/domain/src/observability.ts",
      "packages/domain/src/observability.test.ts",
      "packages/db/migrations/0017_observability_support.sql",
      "apps/api/src/observability/observability.ts",
      "apps/api/src/observability/observability.service.ts",
      "apps/api/src/observability/observability.module.ts",
      "apps/api/src/observability/operations.controller.ts",
      "apps/api/src/observability/log-buffer.ts",
      "apps/web/src/features/observability/model.ts",
      "apps/web/src/features/observability/model.test.ts",
      "apps/web/src/features/observability/client.ts",
      "apps/web/src/components/observability/observability-dashboard.tsx",
      "apps/web/src/components/status/public-status-page.tsx",
      "apps/web/src/components/support/support-runbook.tsx",
      "apps/web/src/app/(manager)/observability/page.tsx",
      "apps/web/src/app/(public)/status/page.tsx",
      "apps/web/src/app/(public)/support/page.tsx",
      "scripts/alert-drill.mjs",
      "tests/e2e/observability.spec.ts",
      "docs/observability.md",
      "docs/support-runbook.md",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }

    const observability = read("packages/domain/src/observability.ts");
    for (const contract of [
      "OBSERVABILITY_COMPONENTS",
      "OBSERVABILITY_THRESHOLDS",
      "apiErrorRatePct: 5",
      "syncLagSeconds: 60",
      "syncLagCriticalSeconds: 180",
      "paymentFailureWindowMinutes: 15",
      "paymentFailureSpikeCount: 3",
      "kdsOfflineMinutes: 5",
      "kdsLateMinutes: 8",
      "hubOfflineSeconds: 120",
      "ALERT_RULE_IDS",
      "api_down",
      "api_error_rate",
      "sync_lag",
      "sync_dlq",
      "payment_failure_spike",
      "kds_offline",
      "hub_offline",
      "evaluateAlerts",
      "evaluateApiHealth",
      "evaluateSyncHealth",
      "evaluateKdsHealth",
      "evaluatePaymentsHealth",
      "evaluateHubHealth",
      "overallHealth",
      "LOG_BUNDLE_POLICY",
      "vif-log-bundle-v1",
      "OBSERVABILITY_SENSITIVE_KEY_PATTERN",
      "sanitizeObservabilityText",
      "sanitizeLogEntry",
      "sanitizeLogBundle",
    ]) {
      expect(observability, contract).toContain(contract);
    }
    expect(read("packages/domain/src/index.ts")).toContain('export * from "./observability.js"');
    expect(read("packages/domain/package.json")).toContain('"./observability"');
    expect(read("packages/domain/src/rbac.ts")).toContain('"view_observability"');
    expect(read("packages/domain/src/rbac.ts")).toContain('"manage_observability"');

    const migration = read("packages/db/migrations/0017_observability_support.sql");
    for (const contract of [
      'CREATE TABLE "ops_hub_heartbeat"',
      'CREATE TABLE "ops_alert"',
      "ENABLE ROW LEVEL SECURITY",
      "FORCE ROW LEVEL SECURITY",
      'CREATE POLICY "ops_hub_heartbeat_tenant_isolation"',
      'CREATE POLICY "ops_alert_tenant_isolation"',
      'GRANT SELECT, INSERT, UPDATE, DELETE ON "ops_alert" TO vif_app',
    ]) {
      expect(migration, contract).toContain(contract);
    }
    expect(read("packages/db/src/schema.ts")).toContain('pgTable(\n  "ops_hub_heartbeat"');
    expect(read("packages/db/src/schema.ts")).toContain('pgTable(\n  "ops_alert"');

    const service = read("apps/api/src/observability/observability.service.ts");
    for (const contract of [
      "computeVenueMetrics",
      "view_observability",
      "manage_observability",
      "ops_hub_heartbeat",
      "ops_alert",
      "observability.alert.fired",
      "observability.alert.resolved",
      "sanitizeLogBundle",
      "recentApiLogs",
      "supportRunbook",
      "docs/support-runbook.md",
    ]) {
      expect(service, contract).toContain(contract);
    }
    const controller = read("apps/api/src/observability/operations.controller.ts");
    for (const contract of [
      '@Get("overview")',
      '@Get("diagnostics")',
      '@Get("log-bundle")',
      '@Post("alerts/evaluate")',
      '@Post("heartbeat")',
      '@Controller("v1/public/status")',
      "content-disposition",
    ]) {
      expect(controller, contract).toContain(contract);
    }
    const env = read("apps/api/src/env.ts");
    for (const contract of [
      "alertIntervalSeconds",
      "statusVenueId",
      "OBSERVABILITY_ALERT_INTERVAL_SECONDS",
      "OBSERVABILITY_STATUS_VENUE_ID",
    ]) {
      expect(env, contract).toContain(contract);
    }
    expect(read("apps/api/src/app.ts")).toContain(
      "teeDestination(options.logDestination, recentApiLogs)",
    );
    expect(read("apps/hub/src/server.ts")).toContain("sendHeartbeat");
    expect(read("apps/hub/src/server.ts")).toContain("/hub/heartbeat");

    const dashboard = read("apps/web/src/components/observability/observability-dashboard.tsx");
    for (const contract of [
      'data-testid="observability-dashboard"',
      "health-card-",
      'data-testid="observability-evaluate-alerts"',
      'data-testid="observability-export-bundle"',
      'data-testid="observability-export-diagnostics"',
      'data-testid="observability-support-link"',
      'data-testid="observability-status-link"',
      "alertRuleKey",
    ]) {
      expect(dashboard, contract).toContain(contract);
    }
    expect(read("apps/web/src/components/status/public-status-page.tsx")).toContain(
      'data-testid="status-page"',
    );
    expect(read("apps/web/src/components/support/support-runbook.tsx")).toContain(
      'data-testid="support-runbook"',
    );
    expect(read("apps/web/src/components/manager-shell.tsx")).toContain('href: "/observability"');
    expect(read("apps/web/src/middleware.ts")).toContain('"/status"');
    expect(read("apps/web/src/middleware.ts")).toContain('"/support"');
    expect(read("apps/web/src/features/observability/model.ts")).toContain(
      "parseObservabilityOverview",
    );
    expect(read("apps/web/src/features/observability/model.ts")).toContain("parsePublicStatus");

    const fr = read("packages/i18n/src/messages/fr-CA.ts");
    const en = read("packages/i18n/src/messages/en-CA.ts");
    for (const contract of [
      "observability: {",
      "status: {",
      "support: {",
      "alertHubOffline",
      "diagnosticsRedaction",
      "escalationTitle",
      "triageStep3",
    ]) {
      expect(fr, contract).toContain(contract);
      expect(en, `EN ${contract}`).toContain(contract);
    }
    expect(fr).toContain('observability: "Supervision"');
    expect(en).toContain('observability: "Observability"');

    const pkg = JSON.parse(read("package.json"));
    expect(pkg.scripts["test:observability"]).toContain("tests/integration/observability.test.mjs");
    expect(pkg.scripts["test:observability"]).toContain("scripts/alert-drill.mjs");
    expect(pkg.scripts["test:alerts"]).toContain("scripts/alert-drill.mjs");
    const drill = read("scripts/alert-drill.mjs");
    for (const contract of [
      "manual-alert",
      "sync_lag",
      "sync_dlq",
      "payment_failure_spike",
      "kds_offline",
      "ops_alert",
      "cleanupFixtures",
    ]) {
      expect(drill, contract).toContain(contract);
    }

    const integration = read("tests/integration/observability.test.mjs");
    for (const contract of [
      "STEP-033",
      "serves the five-component dashboard with RBAC and tenant isolation",
      "records hub heartbeats and fires hub_offline",
      "fires sync, payment, KDS, and DLQ alerts",
      "exports a redacted log bundle and diagnostics without secrets or PII",
      "publishes a sanitized public status feed",
      "observability/overview",
      "observability/log-bundle",
      "observability/diagnostics",
      "observability/alerts/evaluate",
      "hub/heartbeat",
      "/v1/public/status",
    ]) {
      expect(integration, contract).toContain(contract);
    }
    expect(read("tests/e2e/observability.spec.ts")).toContain("observability-alert-hub_offline");
    expect(read("tests/e2e/observability.spec.ts")).toContain("status-page");
    const a11ySpec = read("tests/e2e/a11y.spec.ts");
    expect(a11ySpec).toContain('{ label: "status", path: "/status" }');
    expect(a11ySpec).toContain('{ label: "support", path: "/support" }');
    expect(a11ySpec).toContain('{ label: "observability", path: "/observability" }');

    const doc = read("docs/observability.md");
    for (const contract of [
      "Status:** **PASS**",
      "pnpm test:observability",
      "pnpm test:alerts",
      "AT-OBS-01",
      "AT-OBS-07",
      "API, sync, KDS, payments, hub",
      "sync_lag",
      "sync_dlq",
      "payment_failure_spike",
      "kds_offline",
      "hub_offline",
      "60 s",
      "120 s",
      "vif-log-bundle-v1",
      "ops_hub_heartbeat",
      "ops_alert",
      "view_observability",
      "manage_observability",
      "/status",
      "/support",
      "/observability",
      "docs/support-runbook.md",
      "0017_observability_support.sql",
      "scripts/alert-drill.mjs",
      "log bundle",
    ]) {
      expect(doc, contract).toContain(contract);
    }
    const runbook = read("docs/support-runbook.md");
    for (const contract of [
      "docs/support-runbook",
      "Alert triage",
      "hub_offline",
      "kds_offline",
      "payment_failure_spike",
      "sync_lag",
      "sync_dlq",
      "api_down",
      "api_error_rate",
      "vif-log-bundle-v1",
      "pnpm test:alerts",
      "Escalation",
      "P0",
      "log bundle",
    ]) {
      expect(runbook, contract).toContain(contract);
    }
    const ciDoc = read("docs/ci-cd.md");
    for (const contract of [
      "Support tooling (STEP-033)",
      "vif-log-bundle-v1",
      "/status",
      "/support",
      "pnpm test:alerts",
      "ops_alert",
    ]) {
      expect(ciDoc, contract).toContain(contract);
    }
    const acceptance = read("docs/acceptance-tests.md");
    expect(acceptance).toContain("AT-OBS-01");
    expect(acceptance).toContain("AT-OBS-07");
    expect(acceptance).toContain("Observability and support (STEP-033)");
    expect(read("README.md")).toContain("docs/observability.md");
    expect(read("README.md")).toContain("docs/support-runbook.md");
    expect(read("README.md")).toContain("STEP-033");
    expect(read("PLAN.md")).toContain("STEP-033");
    expect(read("PLAN.md")).toContain("Observability and support tooling");
  });
});

describe("STEP-034 Pilot runbooks and tabletop exercise", () => {
  it("ships 17 versioned runbooks, on-call contacts/hours, certified POS fallback, tabletop sign-off, and automated audit", () => {
    for (const file of [
      "packages/domain/src/runbooks.ts",
      "packages/domain/src/runbooks.test.ts",
      "scripts/runbook-audit.mjs",
      "docs/runbooks/README.md",
      "docs/runbooks/on-call.md",
      "docs/runbooks/quick-reference.md",
      "docs/runbooks/certified-pos-fallback.md",
      "docs/tabletop-exercise.md",
      "docs/runbooks/open-service.md",
      "docs/runbooks/close-service.md",
      "docs/runbooks/wan-outage.md",
      "docs/runbooks/hub-restart.md",
      "docs/runbooks/printer-failure.md",
      "docs/runbooks/payment-terminal-failure.md",
      "docs/runbooks/pos-sync-failure.md",
      "docs/runbooks/duplicate-order.md",
      "docs/runbooks/payment-stuck-unknown.md",
      "docs/runbooks/kds-offline.md",
      "docs/runbooks/no-show-waitlist.md",
      "docs/runbooks/86-miscommunication.md",
      "docs/runbooks/allergen-incident.md",
      "docs/runbooks/guest-data-request.md",
      "docs/runbooks/security-incident.md",
      "docs/runbooks/support-escalation.md",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }

    const runbooks = read("packages/domain/src/runbooks.ts");
    for (const contract of [
      "RUNBOOK_REQUIRED_SECTIONS",
      "Trigger",
      "Symptoms",
      "Steps",
      "Owner",
      "Escalation",
      "Rollback",
      "PILOT_RUNBOOKS",
      "RB-01",
      "RB-17",
      "PILOT_REQUIRED_SCENARIO_IDS",
      "PILOT_RUNBOOK_IDS",
      "PILOT_ONCALL_CONTACTS",
      "PILOT_SUPPORT_HOURS",
      "ESCALATION_SEVERITIES",
      "CERTIFIED_POS_FALLBACK",
      "Lightspeed Restaurant K-Series",
      "Auphan",
      "Maitre'D",
      "Manual check opening",
      "legal Quebec bill",
      "$0.01",
      "evaluateRunbookDocument",
      "isPilotRunbookId",
      "findPilotRunbook",
      "pilot-lead@vif.example",
      "oncall@vif.example",
      "oncall-backup@vif.example",
      "confidentialite@maison-orme.example",
      "America/Toronto",
      "16:00-00:00",
      "P0",
      "P1",
      "P2",
    ]) {
      expect(runbooks, contract).toContain(contract);
    }
    expect(read("packages/domain/src/index.ts")).toContain('export * from "./runbooks.js"');
    expect(read("packages/domain/package.json")).toContain('"./runbooks"');

    const pkg = JSON.parse(read("package.json"));
    expect(pkg.scripts["test:runbooks"]).toContain("scripts/runbook-audit.mjs");
    expect(pkg.scripts["test:tabletop"]).toContain("scripts/runbook-audit.mjs");
    expect(pkg.scripts["test:tabletop"]).toContain("--tabletop");

    const audit = read("scripts/runbook-audit.mjs");
    for (const contract of [
      "evaluateRunbookDocument",
      "PILOT_RUNBOOKS",
      "PILOT_REQUIRED_SCENARIO_IDS",
      "PILOT_ONCALL_CONTACTS",
      "PILOT_SUPPORT_HOURS",
      "ESCALATION_SEVERITIES",
      "RUNBOOK_REQUIRED_SECTIONS",
      "docs/runbooks/",
      "docs/tabletop-exercise.md",
      "docs/support-runbook.md",
      "--tabletop",
      "broken link",
      "tabletopSignOff",
    ]) {
      expect(audit, contract).toContain(contract);
    }

    const index = read("docs/runbooks/README.md");
    for (const contract of [
      "RB-01",
      "RB-17",
      "Trigger, Symptoms, Steps",
      "Owner",
      "Escalation",
      "Rollback",
      "15 required PLAN §10.4 runbooks",
      "on-call.md",
      "certified-pos-fallback.md",
      "quick-reference.md",
      "[`docs/tabletop-exercise.md`](../tabletop-exercise.md)",
      "Certified POS fallback",
      "legal bill",
    ]) {
      expect(index, contract).toContain(contract);
    }

    const runbookFiles = [
      "open-service.md",
      "close-service.md",
      "wan-outage.md",
      "hub-restart.md",
      "printer-failure.md",
      "payment-terminal-failure.md",
      "pos-sync-failure.md",
      "duplicate-order.md",
      "payment-stuck-unknown.md",
      "kds-offline.md",
      "no-show-waitlist.md",
      "86-miscommunication.md",
      "allergen-incident.md",
      "guest-data-request.md",
      "security-incident.md",
      "support-escalation.md",
      "certified-pos-fallback.md",
    ];
    for (const file of runbookFiles) {
      const doc = read(`docs/runbooks/${file}`);
      for (const heading of [
        "## Trigger",
        "## Symptoms",
        "## Steps",
        "## Owner",
        "## Escalation",
        "## Rollback",
      ]) {
        expect(doc, `${file} missing ${heading}`).toContain(heading);
      }
      expect((doc.match(/^\s*\d+\.\s+\S/gm) ?? []).length, `${file} steps`).toBeGreaterThanOrEqual(
        3,
      );
      expect(doc).toContain("**Owner:**");
      expect(doc).toContain("**Escalation:**");
    }

    const onCall = read("docs/runbooks/on-call.md");
    for (const contract of [
      "America/Toronto",
      "pilot-lead@vif.example",
      "514-555-0101",
      "oncall@vif.example",
      "514-555-0102",
      "oncall-backup@vif.example",
      "514-555-0103",
      "soutien@vif.example",
      "elise@maison-orme.example",
      "camille@maison-orme.example",
      "marc-antoine.roy@maison-orme.example",
      "confidentialite@maison-orme.example",
      "Élise Bouchard",
      "Camille Tremblay",
      "Marc-Antoine Roy",
      "On-site",
      "WhatsApp/Slack",
      "Phone (P0)",
      "next business day",
      "5 min",
      "15 min",
      "P0",
      "P1",
      "P2",
      "private pilot contact sheet",
      "backup",
    ]) {
      expect(onCall, contract).toContain(contract);
    }

    const fallback = read("docs/runbooks/certified-pos-fallback.md");
    for (const contract of [
      "Lightspeed Restaurant K-Series",
      "Auphan",
      "Maitre'D",
      "manual check opening in the certified POS",
      "legal bill",
      "WEB-SRM",
      "Moneris",
      "$0.01",
      "present a Vif receipt/bill as a legal Quebec bill",
    ]) {
      expect(fallback, contract).toContain(contract);
    }
    const quick = read("docs/runbooks/quick-reference.md");
    for (const contract of [
      "Open service",
      "Close service",
      "P0",
      "P1",
      "P2",
      "Certified POS fallback",
      "514-555-0101",
      "Never present a Vif receipt/bill as a legal Quebec bill",
    ]) {
      expect(quick, contract).toContain(contract);
    }

    const tabletop = read("docs/tabletop-exercise.md");
    for (const contract of [
      "Status:** **PASS**",
      "2027-01-01",
      "## Sign-off",
      "RB-01",
      "RB-17",
      "Élise Bouchard",
      "Camille Tremblay",
      "Marc-Antoine Roy",
      "Vif Pilot Lead",
      "Vif Engineering On-Call",
      "Vif Support Lead",
      "pilot-lead@vif.example",
      "elise@maison-orme.example",
      "confidentialite@maison-orme.example",
      "oncall@vif.example",
      "soutien@vif.example",
      "Findings and actions",
      "No blocking gaps",
    ]) {
      expect(tabletop, contract).toContain(contract);
    }
    expect((tabletop.match(/^\s*-\s*\[x\]/gm) ?? []).length).toBeGreaterThanOrEqual(6);
    expect(tabletop).not.toContain("- [ ]");
    for (let index = 1; index <= 17; index += 1) {
      const code = `RB-${String(index).padStart(2, "0")}`;
      expect(tabletop, `tabletop missing ${code}`).toContain(code);
    }

    const support = read("docs/support-runbook.md");
    for (const contract of [
      "runbooks/README.md",
      "runbooks/on-call.md",
      "tabletop-exercise.md",
      "runbooks/certified-pos-fallback.md",
      "quick-reference.md",
    ]) {
      expect(support, contract).toContain(contract);
    }
    const acceptance = read("docs/acceptance-tests.md");
    for (const contract of [
      "AT-RB-01",
      "AT-RB-02",
      "AT-RB-03",
      "AT-RB-04",
      "AT-RB-05",
      "AT-RB-06",
      "AT-RB-07",
      "Pilot runbooks and tabletop exercise (STEP-034)",
    ]) {
      expect(acceptance, contract).toContain(contract);
    }
    expect(read("docs/ci-cd.md")).toContain("Pilot runbooks and tabletop");
    expect(read("README.md")).toContain("docs/runbooks/README.md");
    expect(read("README.md")).toContain("docs/tabletop-exercise.md");
    expect(read("README.md")).toContain("STEP-034");
    expect(read("PLAN.md")).toContain("STEP-034");
    expect(read("PLAN.md")).toContain("Pilot runbooks");
    expect(read("PLAN.md")).toContain("STEP-035");
  });
});

describe("STEP-035..STEP-040 Pilot readiness and closure bundle", () => {
  it("ships pilot contracts, rehearsal/audit scripts, readiness docs, E2E smoke, acceptance, and plan statuses", () => {
    for (const file of [
      "packages/domain/src/pilot.ts",
      "packages/domain/src/pilot.test.ts",
      "scripts/pilot-audit.mjs",
      "scripts/pilot-rehearsal.mjs",
      "docs/shadow-services.md",
      "docs/go-live.md",
      "docs/pilot-review.md",
      "docs/scale-decision.md",
      "docs/post-mvp-backlog.md",
      "tests/e2e/pilot-smoke.spec.ts",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }

    const pilot = read("packages/domain/src/pilot.ts");
    for (const contract of [
      "PILOT_PHASES",
      "PILOT_REHEARSAL_SERVICES",
      "SH-01",
      "SH-02",
      "SH-03",
      "2027-03-16",
      "2027-03-19",
      "2027-03-20",
      "PILOT_RECONCILIATION_TOLERANCE_CENTS = 1",
      "evaluatePilotReconciliation",
      "PILOT_SCORECARD_METRICS",
      "evaluatePilotMetric",
      "evaluatePilotScorecard",
      "PILOT_GATES",
      "evaluatePilotGate",
      "PILOT_REHEARSAL_FEEDBACK",
      "FB-01",
      "FB-08",
      "PILOT_REHEARSAL_SIGNOFF",
      "realProductionSignOff: false",
      "PILOT_GO_LIVE_CHECKLIST",
      "GL-01",
      "GL-12",
      "PILOT_SCALE_DECISION",
      "CONDITIONAL_HOLD",
      "requiresRealGateB: true",
      "PILOT_SCALE_ROADMAP",
      "PILOT_BUDGET_HYPOTHESIS_CAD",
      "amountCad: 35000",
      "PILOT_SCALE_RISKS",
      "SR-01",
      "SR-05",
      "POST_MVP_BACKLOG",
      "POST_MVP_CATEGORIES",
      "scorePostMvpItem",
      "POST_MVP_FIRST_STEP",
      "POST_MVP_PRIORITY_ORDER",
      "PM-01",
      "Inventory",
      "Delivery",
      "Loyalty",
      "AI",
      "Native SRS",
      "Multi-location",
      "Enterprise features",
    ]) {
      expect(pilot, contract).toContain(contract);
    }
    expect(read("packages/domain/src/index.ts")).toContain('export * from "./pilot.js"');
    expect(read("packages/domain/package.json")).toContain('"./pilot"');

    const pkg = JSON.parse(read("package.json"));
    expect(pkg.scripts["test:pilot"]).toContain("scripts/pilot-audit.mjs");
    expect(pkg.scripts["test:pilot"]).toContain("scripts/pilot-rehearsal.mjs");
    expect(pkg.scripts["test:pilot:audit"]).toContain("scripts/pilot-audit.mjs");
    expect(pkg.scripts["test:pilot:rehearsal"]).toContain("scripts/pilot-rehearsal.mjs");

    const audit = read("scripts/pilot-audit.mjs");
    for (const contract of [
      "PILOT_GO_LIVE_CHECKLIST",
      "PILOT_REHEARSAL_FEEDBACK",
      "PILOT_SCORECARD_METRICS",
      "PILOT_SCALE_DECISION",
      "PILOT_SCALE_ROADMAP",
      "PILOT_BUDGET_HYPOTHESIS_CAD",
      "PILOT_SCALE_RISKS",
      "POST_MVP_BACKLOG",
      "POST_MVP_FIRST_STEP",
      "docs/shadow-services.md",
      "docs/go-live.md",
      "docs/pilot-review.md",
      "docs/scale-decision.md",
      "docs/post-mvp-backlog.md",
      "AT-PILOT-01",
      "AT-PILOT-08",
      "broken link",
      "pilot-readiness-audit",
    ]) {
      expect(audit, contract).toContain(contract);
    }

    const rehearsal = read("scripts/pilot-rehearsal.mjs");
    for (const contract of [
      "evaluatePilotReconciliation",
      "evaluatePilotGate",
      "evaluatePilotScorecard",
      "PILOT_REHEARSAL_SERVICES",
      "PILOT_REHEARSAL_FEEDBACK",
      "PILOT_REHEARSAL_SIGNOFF",
      "fiscal_document",
      "ops_alert",
      "evidenceKind",
      "realProductionSignOff: false",
      "PENDING_REAL_SHADOW_SERVICES",
      "gateARehearsal",
      "scorecardNote",
    ]) {
      expect(rehearsal, contract).toContain(contract);
    }

    const e2e = read("tests/e2e/pilot-smoke.spec.ts");
    for (const contract of [
      "STEP-035",
      "STEP-036",
      "STEP-037",
      "STEP-038",
      "STEP-039",
      "STEP-040",
      "pilot smoke",
      "/health",
      "/status",
      "/support",
      "/observability",
      "signInWebAtVenue",
      "TABLET_URL",
      "KDS_URL",
    ]) {
      expect(e2e, contract).toContain(contract);
    }

    const shadow = read("docs/shadow-services.md");
    for (const contract of [
      "## Rehearsal method",
      "## Shadow service schedule",
      "## Reconciliation",
      "## Incidents and operational readiness",
      "## Staff feedback",
      "## Go/no-go checklist",
      "### Rehearsal Gate A (2027-01-01)",
      "### Real pilot Gate A (PENDING)",
      "## Rehearsal evidence",
      "REHEARSAL PASS",
      "production Gate A sign-off **pending**",
      "SH-01",
      "SH-02",
      "SH-03",
      "675",
      "$51,902.95",
      "$0.00",
      "$0.01",
      "realProductionSignOff: false",
      "PENDING_REAL_SHADOW_SERVICES",
      "Élise Bouchard",
      "Camille Tremblay",
      "Vif Pilot Lead",
      "- [ ] 3 real shadow services",
      "- [ ] Go/no-go signed",
      "pnpm test:pilot",
      "pnpm test:e2e -- pilot-smoke",
    ]) {
      expect(shadow, contract).toContain(contract);
    }
    for (let index = 1; index <= 8; index += 1) {
      const code = `FB-${String(index).padStart(2, "0")}`;
      expect(shadow, `shadow missing ${code}`).toContain(code);
    }

    const goLive = read("docs/go-live.md");
    for (const contract of [
      "## Go-live sequence",
      "## Deployment and production health",
      "## Hardware and venue checklist",
      "## Staff briefing",
      "## On-site support and monitoring",
      "## Daily standup and hotfix process",
      "## Rollback plan",
      "## Sign-off",
      "Real production execution and sign-off: PENDING",
      "2027-03-23",
      "curl https://api.vif.app/health",
      "pnpm deploy:staging:local -- --skip-build",
      "RB-17",
      "15:30-23:30",
      "09:30-14:30",
      "Élise Bouchard",
      "Marc-Antoine Roy",
      "Camille Tremblay",
      "Vif Pilot Lead",
    ]) {
      expect(goLive, contract).toContain(contract);
    }
    for (let index = 1; index <= 12; index += 1) {
      const code = `GL-${String(index).padStart(2, "0")}`;
      expect(goLive, `go-live missing ${code}`).toContain(code);
    }

    const review = read("docs/pilot-review.md");
    for (const contract of [
      "## Cadence",
      "## Scorecard",
      "## Week 1 mid-pilot review",
      "## Week 2 evaluation",
      "## Gate B",
      "## Templates",
      "5 services completed",
      "10 services completed",
      "P0 5 min",
      "P1 15 min",
      "PENDING real",
      "pnpm test:pilot",
      "baseline replay",
    ]) {
      expect(review, contract).toContain(contract);
    }
    for (const metric of [
      "Covers per night",
      "Check average",
      "Turn time",
      "Turns per night",
      "RevPASH",
      "No-show rate",
      "Wait quote error",
      "Waitlist conversion",
      "Check close time",
      "86 propagation",
      "Split bill time",
      "Online booking share",
      "Guest profiles",
      "Food cost",
      "Prime cost",
      "Staff adoption",
      "Guest rating",
    ]) {
      expect(review, metric).toContain(metric);
    }
    for (const gateItem of [
      "live_services",
      "order_to_kds",
      "wan_outage",
      "reconciliation",
      "wait_estimate",
      "propagation_86",
      "split_bill",
      "staff_adoption",
      "guest_rating",
      "no_show_double_seating",
      "french_ui",
      "privacy_security",
      "p0_incidents",
    ]) {
      expect(review, gateItem).toContain(gateItem);
    }

    const scale = read("docs/scale-decision.md");
    for (const contract of [
      "## Decision",
      "## Evidence",
      "## 90-day roadmap",
      "## Budget and owners",
      "## Risks",
      "## Approval",
      "CONDITIONAL_HOLD",
      "Conditional hold",
      "Gate B",
      "65,500",
      "PENDING",
      "R1",
      "R5",
      "B1",
      "B4",
      "SR-01",
      "SR-05",
      "Élise Bouchard",
      "Camille Tremblay",
      "Marc-Antoine Roy",
      "Diane Pelletier",
      "Vif Pilot Lead",
    ]) {
      expect(scale, contract).toContain(contract);
    }

    const backlog = read("docs/post-mvp-backlog.md");
    for (const contract of [
      "## Prioritization method",
      "## Backlog",
      "## Dependencies",
      "## First post-MVP step",
      "## Plan update",
      "impact x 2 - effort",
      "Inventory",
      "Delivery",
      "Loyalty",
      "AI",
      "Native SRS",
      "Multi-location",
      "Enterprise features",
      "POST_MVP_FIRST_STEP",
      "PM-01",
      "2 weeks",
      "Vif Pilot Lead",
      "CONDITIONAL_HOLD",
      "Gate C",
    ]) {
      expect(backlog, contract).toContain(contract);
    }
    for (let index = 1; index <= 10; index += 1) {
      const code = `PM-${String(index).padStart(2, "0")}`;
      expect(backlog, `backlog missing ${code}`).toContain(code);
    }

    const acceptance = read("docs/acceptance-tests.md");
    for (const contract of [
      "## 20. Pilot readiness and closure (STEP-035..STEP-040)",
      "AT-PILOT-01",
      "AT-PILOT-02",
      "AT-PILOT-03",
      "AT-PILOT-04",
      "AT-PILOT-05",
      "AT-PILOT-06",
      "AT-PILOT-07",
      "AT-PILOT-08",
      "Rehearsal evidence (2027-01-01)",
      "does **not** check the real Gate A/B/C boxes",
      "- [ ] 3 shadow services",
      "- [ ] 10 live services",
      "- [ ] Gate B passed",
    ]) {
      expect(acceptance, contract).toContain(contract);
    }

    expect(read("docs/ci-cd.md")).toContain("Pilot readiness and closure (STEP-035..STEP-040)");
    expect(read("docs/ci-cd.md")).toContain("pnpm test:pilot");
    const readme = read("README.md");
    for (const contract of [
      "docs/shadow-services.md",
      "docs/go-live.md",
      "docs/pilot-review.md",
      "docs/scale-decision.md",
      "docs/post-mvp-backlog.md",
      "pnpm test:pilot",
      "pnpm test:e2e -- pilot-smoke",
      "scripts/pilot-audit.mjs",
      "scripts/pilot-rehearsal.mjs",
      "STEP-035",
      "STEP-040",
      "REHEARSAL",
      "Pilot readiness and closure bundle (STEP-035..STEP-040)",
    ]) {
      expect(readme, contract).toContain(contract);
    }
    const plan = read("PLAN.md");
    for (const contract of [
      "REHEARSAL",
      "STEP-035",
      "STEP-036",
      "STEP-037",
      "STEP-038",
      "STEP-039",
      "STEP-040",
      "POST_MVP_FIRST_STEP",
      "PM-01",
      "docs/shadow-services.md",
      "docs/go-live.md",
      "docs/pilot-review.md",
      "docs/scale-decision.md",
      "docs/post-mvp-backlog.md",
      "Pilot readiness and closure bundle",
    ]) {
      expect(plan, contract).toContain(contract);
    }
    expect(read("docs/runbooks/README.md")).toContain("../shadow-services.md");
  });
});

describe("STEP-041 Open-source repository baseline and community files", () => {
  it("ships license, community docs, GitHub templates, package metadata, and repo-hygiene checks", () => {
    for (const file of [
      "LICENSE",
      "CONTRIBUTING.md",
      "CODE_OF_CONDUCT.md",
      "SECURITY.md",
      "SUPPORT.md",
      "GOVERNANCE.md",
      "CHANGELOG.md",
      "docs/README.md",
      ".github/ISSUE_TEMPLATE/config.yml",
      ".github/ISSUE_TEMPLATE/bug_report.yml",
      ".github/ISSUE_TEMPLATE/feature_request.yml",
      ".github/pull_request_template.md",
      "scripts/docs-link-check.mjs",
      "scripts/history-secret-scan.mjs",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }

    const license = read("LICENSE");
    for (const contract of [
      "MIT NON-AI License",
      "Copyright (c) 2027, Vif contributors",
      "may not be used for the purpose of training or improving machine learning algorithms",
      "AI-training dataset",
      'THE SOFTWARE IS PROVIDED "AS IS"',
    ]) {
      expect(license, contract).toContain(contract);
    }

    const rootPkg = JSON.parse(read("package.json"));
    expect(rootPkg.license).toBe("SEE LICENSE IN LICENSE");
    expect(rootPkg.repository?.url).toBe("https://github.com/duckiec/vif.git");
    expect(rootPkg.homepage).toBe("https://github.com/duckiec/vif#readme");
    expect(rootPkg.bugs?.url).toBe("https://github.com/duckiec/vif/issues");
    expect(rootPkg.scripts["test:docs"]).toContain("scripts/docs-link-check.mjs");
    expect(rootPkg.scripts["test:history"]).toContain("scripts/history-secret-scan.mjs");
    for (const workspace of ["apps", "packages"]) {
      for (const entry of readdirSync(join(root, workspace), { withFileTypes: true })) {
        if (!entry.isDirectory()) {
          continue;
        }
        const manifestPath = join(root, workspace, entry.name, "package.json");
        if (!existsSync(manifestPath)) {
          continue;
        }
        const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
        expect(manifest.license, manifestPath).toBe("SEE LICENSE IN LICENSE");
      }
    }

    const readme = read("README.md");
    for (const contract of [
      "Why Vif",
      "Features",
      "Architecture",
      "Quick start (local development)",
      "Self-hosting",
      "Documentation",
      "Project status",
      "Community",
      "License",
      "MIT NON-AI License",
      "Maison Orme",
      "fictional",
      "pnpm dev:infra",
      "pnpm db:reset",
      "CONTRIBUTING.md",
      "CODE_OF_CONDUCT.md",
      "SECURITY.md",
      "GOVERNANCE.md",
      "CHANGELOG.md",
      "docs/README.md",
    ]) {
      expect(readme, contract).toContain(contract);
    }

    expect(read("CONTRIBUTING.md")).toContain("MIT NON-AI License");
    expect(read("CONTRIBUTING.md")).toContain("Developer Certificate of Origin");
    expect(read("CODE_OF_CONDUCT.md")).toContain("Contributor Covenant");
    expect(read("SECURITY.md")).toContain("Report a vulnerability");
    expect(read("SECURITY.md")).toContain("Do not open a public issue");
    expect(read("SUPPORT.md")).toContain("Licensing or AI-use permission");
    expect(read("GOVERNANCE.md")).toContain("Decision making");
    expect(read("CHANGELOG.md")).toContain("## [Unreleased]");
    expect(read("CHANGELOG.md")).toContain("STEP-041");
    expect(read("docs/README.md")).toContain("Public/internal boundary");
    expect(read("docs/README.md")).toContain("Never public");
    expect(read(".github/ISSUE_TEMPLATE/config.yml")).toContain("security/advisories/new");
    expect(read(".github/ISSUE_TEMPLATE/bug_report.yml")).toContain("Bug report");
    expect(read(".github/ISSUE_TEMPLATE/feature_request.yml")).toContain("Feature request");
    expect(read(".github/pull_request_template.md")).toContain("MIT NON-AI License");

    const docsScript = read("scripts/docs-link-check.mjs");
    for (const contract of ["docs:links", "filesChecked", "linksChecked", "broken link"]) {
      expect(docsScript, contract).toContain(contract);
    }
    const historyScript = read("scripts/history-secret-scan.mjs");
    for (const contract of [
      "history:scan",
      "SECRET_SCAN_RULES",
      "rev-list",
      "forbidden-file",
      "addedLinesScanned",
    ]) {
      expect(historyScript, contract).toContain(contract);
    }
  });
});

describe("STEP-042 Runtime configuration and API contracts", () => {
  it("ships env-driven URLs/cookies/proxy, health/meta/OpenAPI/docs endpoints, and a generated client", () => {
    for (const file of [
      "apps/api/src/meta/meta.service.ts",
      "apps/api/src/meta/meta.controller.ts",
      "apps/api/src/meta/meta.module.ts",
      "apps/api/src/meta/openapi.ts",
      "apps/api/src/meta/openapi.service.ts",
      "apps/api/src/meta/openapi-docs.ts",
      "apps/api/src/auth/cookies.test.ts",
      "scripts/generate-openapi.mjs",
      "scripts/generate-api-client.mjs",
      "docs/openapi.json",
      "docs/runtime-config.md",
      "tests/integration/runtime-contracts.test.mjs",
      "packages/api-client/src/index.test.ts",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }

    const rootPkg = JSON.parse(read("package.json"));
    expect(rootPkg.scripts["openapi:generate"]).toContain("scripts/generate-openapi.mjs");
    expect(rootPkg.scripts["api-client:generate"]).toContain("scripts/generate-api-client.mjs");
    expect(rootPkg.scripts["api:generate"]).toContain("scripts/generate-openapi.mjs");
    expect(rootPkg.scripts["api:generate"]).toContain("scripts/generate-api-client.mjs");
    const apiPkg = JSON.parse(read("apps/api/package.json"));
    expect(apiPkg.dependencies["@nestjs/swagger"]).toBeTruthy();

    const env = read("apps/api/src/env.ts");
    for (const contract of [
      "export interface RuntimeConfig",
      "resolveRuntimeConfig",
      "VIF_PUBLIC_WEB_URL",
      "VIF_PUBLIC_API_URL",
      "VIF_PUBLIC_KDS_URL",
      "VIF_CORS_ORIGINS",
      "VIF_TRUST_PROXY",
      "VIF_COOKIE_NAME",
      "VIF_COOKIE_DOMAIN",
      "VIF_COOKIE_SECURE",
      "normalizePublicUrl",
      "origin without a path",
      "must use https:// in production",
      "trustProxy",
    ]) {
      expect(env, contract).toContain(contract);
    }
    const cors = read("apps/api/src/cors.ts");
    for (const contract of [
      "VIF_PUBLIC_WEB_URL",
      "VIF_PUBLIC_KDS_URL",
      "normalizePublicUrl",
      "no wildcards",
      "https:// origins in production",
    ]) {
      expect(cors, contract).toContain(contract);
    }
    const cookies = read("apps/api/src/auth/cookies.ts");
    for (const contract of [
      "SessionCookieOptions",
      "readSessionCookie",
      "serializeSessionCookie",
      "clearSessionCookie",
      "Domain=",
      "Secure",
    ]) {
      expect(cookies, contract).toContain(contract);
    }

    const appSource = read("apps/api/src/app.ts");
    expect(appSource).toContain("trustProxy: config.runtime.trustProxy");
    expect(appSource).toContain("registerOpenApi");
    expect(read("apps/api/src/app.module.ts")).toContain("MetaModule");
    expect(read("apps/api/src/auth/auth.guard.ts")).toContain("this.config.auth.cookieName");
    expect(read("apps/api/src/realtime/realtime.service.ts")).toContain(
      "this.config.runtime.corsOrigins",
    );

    const health = read("apps/api/src/health/health.controller.ts");
    for (const contract of [
      '@Controller("health")',
      "@Get()",
      '@Get("healthz")',
      '@Get("readyz")',
      "getLiveness",
      "getReadiness",
      "ProbeController",
    ]) {
      expect(health, contract).toContain(contract);
    }
    expect(read("packages/domain/src/security.ts")).toContain('pathname === "/healthz"');
    expect(read("packages/domain/src/security.ts")).toContain('pathname === "/readyz"');

    const metaService = read("apps/api/src/meta/meta.service.ts");
    for (const contract of [
      "VIF_API_VERSION",
      "VIF_API_CONTRACT_VERSION",
      "capabilities",
      "adapters",
      "publicUrls",
      "sessionCookie",
      "socket.io",
      "publicUrls",
    ]) {
      expect(metaService, contract).toContain(contract);
    }
    const metaController = read("apps/api/src/meta/meta.controller.ts");
    for (const contract of [
      '@Controller("v1/meta")',
      "getMeta",
      "openapi.json",
      "docs",
      "renderOpenApiDocsHtml",
    ]) {
      expect(metaController, contract).toContain(contract);
    }

    const spec = JSON.parse(read("docs/openapi.json"));
    expect(spec.openapi).toMatch(/^3\./);
    expect(spec.info).toMatchObject({ title: "Vif API", version: "0.1.0" });
    expect(Object.keys(spec.paths).length).toBeGreaterThan(100);
    for (const path of [
      "/health",
      "/healthz",
      "/readyz",
      "/v1/meta",
      "/openapi.json",
      "/docs",
      "/v1/auth/login",
      "/v1/venues/{venueId}/reservations",
    ]) {
      expect(spec.paths[path], path).toBeDefined();
    }
    expect(spec.components?.securitySchemes?.bearerAuth).toBeDefined();

    const client = read("packages/api-client/src/index.ts");
    for (const contract of [
      "AUTO-GENERATED from docs/openapi.json",
      "API_CLIENT_SOURCE",
      "VIF_API_OPERATIONS",
      "VifApiClient",
      "VifApiError",
      "buildVifApiUrl",
      "createVifApiClient",
      "requestOrThrow",
      '"/v1/meta"',
      '"/healthz"',
      '"/readyz"',
      '"/openapi.json"',
      '"/docs"',
    ]) {
      expect(client, contract).toContain(contract);
    }
    expect(read("scripts/generate-openapi.mjs")).toContain("OpenApiService");
    expect(read("scripts/generate-openapi.mjs")).toContain("docs/openapi.json");
    expect(read("scripts/generate-api-client.mjs")).toContain("docs/openapi.json");
    expect(read("scripts/generate-api-client.mjs")).toContain("packages/api-client/src/index.ts");

    const envExample = read(".env.example");
    for (const contract of [
      "VIF_PUBLIC_WEB_URL=http://localhost:3000",
      "VIF_PUBLIC_API_URL=http://127.0.0.1:3001",
      "VIF_PUBLIC_KDS_URL=http://localhost:5174",
      "VIF_TRUST_PROXY=0",
      "VIF_COOKIE_NAME=vif_session",
      "VIF_COOKIE_DOMAIN=",
      "VIF_COOKIE_SECURE=",
      "VIF_CORS_ORIGINS=",
    ]) {
      expect(envExample, contract).toContain(contract);
    }

    const webApi = read("apps/web/src/lib/api.ts");
    expect(webApi).toContain("VIF_PUBLIC_API_URL");
    expect(read("apps/web/next.config.ts")).toContain("VIF_PUBLIC_API_URL");
    expect(read("apps/web/src/lib/security-headers.ts")).toContain("VIF_PUBLIC_API_URL");
    const webCookies = read("apps/web/src/lib/session-cookies.ts");
    for (const contract of [
      "VIF_COOKIE_NAME",
      "VIF_COOKIE_DOMAIN",
      "VIF_COOKIE_SECURE",
      "clearSessionCookieHeader",
    ]) {
      expect(webCookies, contract).toContain(contract);
    }
    expect(read("apps/kds/src/features/kds/api.ts")).toContain("VITE_PUBLIC_API_URL");
    expect(read("apps/kds/src/features/kds/printers.ts")).toContain("VITE_PUBLIC_HUB_URL");
    expect(read("apps/hub/src/config.ts")).toContain("VIF_PUBLIC_API_URL");
    expect(read("apps/tablet/src/features/host/api.ts")).toContain("EXPO_PUBLIC_API_URL");

    const runtimeDoc = read("docs/runtime-config.md");
    for (const contract of [
      "VIF_PUBLIC_WEB_URL",
      "VIF_PUBLIC_API_URL",
      "VIF_PUBLIC_KDS_URL",
      "VIF_CORS_ORIGINS",
      "VIF_TRUST_PROXY",
      "VIF_COOKIE_NAME",
      "VIF_COOKIE_DOMAIN",
      "VIF_COOKIE_SECURE",
      "/healthz",
      "/readyz",
      "/v1/meta",
      "/openapi.json",
      "/docs",
      "reverse proxy",
      "WebSocket",
      "SSE",
      "pnpm api:generate",
    ]) {
      expect(runtimeDoc, contract).toContain(contract);
    }
    expect(read("README.md")).toContain("docs/runtime-config.md");
    expect(read("docs/README.md")).toContain("runtime-config.md");
    expect(read("docs/ci-cd.md")).toContain("Runtime configuration and API contracts (STEP-042)");
  });
});

describe("STEP-043 First-run bootstrap and optional email identity", () => {
  it("ships bootstrap/recovery CLIs, optional email/username schema, copyable invites, and strict demo opt-in", () => {
    for (const file of [
      "packages/db/migrations/0018_auth_bootstrap.sql",
      "packages/db/src/bootstrap.ts",
      "packages/db/src/bootstrap-cli.ts",
      "packages/db/src/admin.ts",
      "packages/db/src/admin-cli.ts",
      "tests/integration/bootstrap.test.mjs",
      "docs/bootstrap.md",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }

    const rootPkg = JSON.parse(read("package.json"));
    for (const script of ["bootstrap", "admin", "db:seed:demo", "db:reset:demo"]) {
      expect(rootPkg.scripts[script], script).toBeTruthy();
    }
    expect(rootPkg.scripts.bootstrap).toContain("bootstrap");
    expect(rootPkg.scripts.admin).toContain("admin");
    expect(rootPkg.scripts["db:seed:demo"]).toContain("--demo");
    expect(rootPkg.scripts["db:reset:demo"]).toContain("--demo");
    const dbPkg = JSON.parse(read("packages/db/package.json"));
    expect(dbPkg.scripts.bootstrap).toContain("bootstrap-cli.ts");
    expect(dbPkg.scripts.admin).toContain("admin-cli.ts");

    const migration = read("packages/db/migrations/0018_auth_bootstrap.sql");
    for (const contract of [
      'ADD COLUMN "username" text',
      'ALTER COLUMN "email" DROP NOT NULL',
      'CREATE UNIQUE INDEX "app_user_username_key"',
      "app_user_identity_present",
      "app_user_username_format",
      "invite_identity_present",
      "invite_username_format",
    ]) {
      expect(migration, contract).toContain(contract);
    }
    const journal = read("packages/db/migrations/meta/_journal.json");
    expect(journal).toContain("0018_auth_bootstrap");
    const schema = read("packages/db/src/schema.ts");
    expect(schema).toContain('username: text("username")');
    expect(schema).toContain('uniqueIndex("app_user_username_key")');
    expect(schema).toContain('email: text("email"),');

    const domainAuth = read("packages/domain/src/auth.ts");
    for (const contract of [
      "usernameSchema",
      "bootstrapInputSchema",
      "optionalEmail",
      "optionalUsername",
      "Email or username is required.",
      "normalizeUsername",
    ]) {
      expect(domainAuth, contract).toContain(contract);
    }

    const authService = read("apps/api/src/auth/auth.service.ts");
    for (const contract of [
      "findUserByLogin",
      "accountUsername",
      "accountEmail",
      "This invitation was issued for a different username.",
      'detail: "Invalid credentials."',
      "actor.email ?? actor.username ?? actor.userId",
    ]) {
      expect(authService, contract).toContain(contract);
    }
    const authTypes = read("apps/api/src/auth/auth.types.ts");
    expect(authTypes).toContain("username: string | null");
    expect(authTypes).toContain("email: string | null");
    const staffService = read("apps/api/src/auth/staff.service.ts");
    for (const contract of [
      "u.username",
      "const username = input.username ?? null",
      "This email or username already belongs to a staff member.",
      "invitePath",
    ]) {
      expect(staffService, contract).toContain(contract);
    }

    const bootstrap = read("packages/db/src/bootstrap.ts");
    for (const contract of [
      "bootstrapFirstRun",
      "generateInitialPassword",
      "BootstrapError",
      "already initialized",
      "auth.bootstrap",
      "insert into app_user",
      "passwordGenerated",
    ]) {
      expect(bootstrap, contract).toContain(contract);
    }
    const bootstrapCli = read("packages/db/src/bootstrap-cli.ts");
    for (const contract of [
      "VIF_BOOTSTRAP_TENANT_NAME",
      "VIF_BOOTSTRAP_USERNAME",
      "--password",
      "runMigrations",
      "One-time credentials",
    ]) {
      expect(bootstrapCli, contract).toContain(contract);
    }
    const admin = read("packages/db/src/admin.ts");
    for (const contract of [
      "resetPassword",
      "auth.password_reset",
      "failed_login_attempts = 0",
      "locked_until = null",
      "revoked_at = now()",
      "mfa_enabled = case when $3 then false",
      "sessionsRevoked",
    ]) {
      expect(admin, contract).toContain(contract);
    }
    const adminCli = read("packages/db/src/admin-cli.ts");
    for (const contract of ["reset-password", "--reset-mfa", "VIF_ADMIN_IDENTIFIER"]) {
      expect(adminCli, contract).toContain(contract);
    }

    const seed = read("packages/db/src/seed.ts");
    expect(seed).toContain(
      "export const defaultSeedBatches: ReadonlyArray<SeedBatch> = [baselineBatch]",
    );
    expect(seed).toContain("export const demoSeedBatches: ReadonlyArray<SeedBatch> =");
    expect(seed).toContain("resolveSeedDemoOption");
    expect(seed).toContain("VIF_SEED_DEMO");
    expect(seed).toContain("seedBatchesForOptions");
    for (const cli of ["packages/db/src/seed-cli.ts", "packages/db/src/reset-cli.ts"]) {
      const source = read(cli);
      expect(source, cli).toContain("resolveSeedDemoOption");
      expect(source, cli).toContain("seedBatchesForOptions");
      expect(source, cli).toContain("--demo");
    }

    const webLogin = read("apps/web/src/components/auth/login-form.tsx");
    for (const contract of ["identifierLabel", 'includes("@")', "username:", "email:"]) {
      expect(webLogin, contract).toContain(contract);
    }
    const inviteForm = read("apps/web/src/components/auth/invite-form.tsx");
    for (const contract of ["preview.username", "preview.email", "inviteUsernameLabel"]) {
      expect(inviteForm, contract).toContain(contract);
    }
    const staffManager = read("apps/web/src/components/staff/staff-manager.tsx");
    for (const contract of [
      "inviteUsername",
      "inviteIdentityHint",
      "inviteIdentityRequired",
      "inviteOptional",
      "data.username",
    ]) {
      expect(staffManager, contract).toContain(contract);
    }
    expect(read("apps/kds/src/components/kds/kds-sign-in.tsx")).toContain("auth.identifierLabel");
    expect(read("apps/tablet/src/components/host/host-sign-in.tsx")).toContain(
      "auth.identifierLabel",
    );
    const fr = read("packages/i18n/src/messages/fr-CA.ts");
    const en = read("packages/i18n/src/messages/en-CA.ts");
    for (const pair of [
      ["identifierLabel", "identifierLabel"],
      ["inviteUsernameLabel", "inviteUsernameLabel"],
      ["inviteIdentityHint", "inviteIdentityHint"],
      ["inviteIdentityRequired", "inviteIdentityRequired"],
    ] as const) {
      expect(fr).toContain(`${pair[0]}:`);
      expect(en).toContain(`${pair[1]}:`);
    }

    const spec = JSON.parse(read("docs/openapi.json"));
    expect(spec.paths["/v1/auth/login"]).toBeDefined();
    expect(spec.paths["/v1/auth/invites/accept"]).toBeDefined();
    expect(spec.paths["/v1/tenants/{tenantId}/invites"]).toBeDefined();

    const doc = read("docs/bootstrap.md");
    for (const contract of [
      "pnpm bootstrap",
      "pnpm admin reset-password",
      "username",
      "optional",
      "copyable",
      "pnpm db:seed:demo",
      "pnpm db:reset:demo",
      "VIF_SEED_DEMO",
      "never runs automatically in production",
      "0018_auth_bootstrap.sql",
    ]) {
      expect(doc, contract).toContain(contract);
    }
    expect(read("README.md")).toContain("docs/bootstrap.md");
    expect(read("docs/README.md")).toContain("bootstrap.md");
    for (const contract of ["AT-AUTH-16", "AT-AUTH-17", "AT-AUTH-18", "AT-AUTH-19", "AT-AUTH-20"]) {
      expect(read("docs/acceptance-tests.md")).toContain(contract);
    }
    expect(read("CHANGELOG.md")).toContain("STEP-043");
    expect(read("PLAN.md")).toContain("STEP-043");
    expect(read(".env.example")).toContain("VIF_BOOTSTRAP_USERNAME");
  });
});

describe("STEP-044 Pluggable provider adapters", () => {
  it("ships driver selection, generic SMTP, local/S3 storage, capability reporting, UI states, and docs", () => {
    for (const file of [
      "packages/integrations/src/smtp.ts",
      "packages/integrations/src/smtp.test.ts",
      "packages/integrations/src/log-providers.ts",
      "packages/integrations/src/log-providers.test.ts",
      "packages/integrations/src/storage.ts",
      "packages/integrations/src/storage.test.ts",
      "apps/api/src/env.ts",
      "apps/api/src/env.test.ts",
      "apps/api/src/meta/meta.service.ts",
      "apps/api/src/meta/meta.service.test.ts",
      "apps/api/src/notifications/notifications.service.ts",
      "docs/providers.md",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }

    const env = read("apps/api/src/env.ts");
    for (const contract of [
      "MAIL_DRIVER",
      "SMS_DRIVER",
      "PAYMENT_DRIVER",
      "POS_DRIVER",
      "STORAGE_DRIVER",
      "STORAGE_LOCAL_DIR",
      "SMTP_HOST",
      "SMTP_PORT",
      "SMTP_USER",
      "SMTP_PASS",
      "SMTP_SECURE",
      "SMTP_FROM",
      "SMTP_FROM_EMAIL",
      "S3_ENDPOINT",
      "S3_REGION",
      "S3_BUCKET",
      "S3_ACCESS_KEY",
      "S3_SECRET_KEY",
      "resolveStorageConfig",
      "SMTP_HOST is required when MAIL_DRIVER=smtp",
      "S3_SECRET_KEY is required when STORAGE_DRIVER=s3",
      "must be one of:",
      ".vif-storage",
    ]) {
      expect(env, contract).toContain(contract);
    }

    const meta = read("apps/api/src/meta/meta.service.ts");
    for (const contract of [
      "storage: string",
      "pos: this.config.integrations.posDriver",
      "payments: this.config.integrations.paymentDriver",
      "sms: this.config.notifications.smsDriver",
      "email: this.config.notifications.mailDriver",
      "storage: this.config.storage.driver",
    ]) {
      expect(meta, contract).toContain(contract);
    }

    const smtp = read("packages/integrations/src/smtp.ts");
    for (const contract of [
      "export class SmtpMailAdapter",
      "STARTTLS",
      "AUTH PLAIN",
      "AUTH LOGIN",
      "MAIL FROM:",
      "RCPT TO:",
      "dotStuff",
      "smtp_rejected",
      "node:net",
      "node:tls",
      "node:crypto",
    ]) {
      expect(smtp, contract).toContain(contract);
    }
    const storage = read("packages/integrations/src/storage.ts");
    for (const contract of [
      "export class LocalStorageAdapter",
      "export class S3StorageAdapter",
      "AWS4-HMAC-SHA256",
      "aws4_request",
      "x-amz-content-sha256",
      "x-amz-date",
      "invalid_key",
      "list-type",
      "rename(",
      "realpath(",
    ]) {
      expect(storage, contract).toContain(contract);
    }
    const logProviders = read("packages/integrations/src/log-providers.ts");
    for (const contract of [
      "export class LogMailAdapter",
      "export class LogSmsAdapter",
      "log_email_",
      "log_sms_",
      "LogDriverEvent",
    ]) {
      expect(logProviders, contract).toContain(contract);
    }
    const integrationIndex = read("packages/integrations/src/index.ts");
    for (const contract of [
      'export * from "./smtp.js"',
      'export * from "./storage.js"',
      'export * from "./log-providers.js"',
    ]) {
      expect(integrationIndex, contract).toContain(contract);
    }

    const service = read("apps/api/src/notifications/notifications.service.ts");
    for (const contract of [
      "mailDriver",
      "smsDriver",
      "SmtpMailAdapter",
      "LogMailAdapter",
      "LogSmsAdapter",
      "drivers: { sms: this.smsDriver, email: this.mailDriver }",
      "SmtpError",
    ]) {
      expect(service, contract).toContain(contract);
    }
    const dto = read("apps/api/src/notifications/notifications.ts");
    expect(dto).toContain("NotificationDriversDto");

    const envExample = read(".env.example");
    for (const contract of [
      "MAIL_DRIVER=log",
      "SMS_DRIVER=log",
      "PAYMENT_DRIVER=sandbox",
      "POS_DRIVER=sandbox",
      "STORAGE_DRIVER=local",
      "STORAGE_LOCAL_DIR=.vif-storage",
      "SMTP_FROM=",
      "SMTP_USER=",
      "SMTP_PASS=",
      "SMTP_SECURE=0",
    ]) {
      expect(envExample, contract).toContain(contract);
    }

    const model = read("apps/web/src/features/integrations/notifications-model.ts");
    for (const contract of [
      "NotificationDrivers",
      "notificationDriverKey",
      "isLogDriver",
      "driverLog",
      "driverSmtp",
    ]) {
      expect(model, contract).toContain(contract);
    }
    const panel = read("apps/web/src/components/integrations/notifications-panel.tsx");
    for (const contract of [
      'data-testid="notifications-drivers"',
      'data-testid="notifications-local-note"',
      "notificationDriverKey",
      "localLogNote",
      "providerNotConfigured",
    ]) {
      expect(panel, contract).toContain(contract);
    }
    const fr = read("packages/i18n/src/messages/fr-CA.ts");
    const en = read("packages/i18n/src/messages/en-CA.ts");
    for (const key of [
      "driverSummary:",
      "driverLog:",
      "driverSmtp:",
      "driverPostmark:",
      "driverTwilio:",
      "localDriverBadge:",
      "localLogNote:",
      "providerNotConfigured:",
      "smtpDriverNote:",
    ]) {
      expect(fr, `fr ${key}`).toContain(key);
      expect(en, `en ${key}`).toContain(key);
    }

    const runtimeDoc = read("docs/runtime-config.md");
    expect(runtimeDoc).toContain("docs/providers.md");
    const notificationsDoc = read("docs/notifications.md");
    for (const contract of ["MAIL_DRIVER", "SMS_DRIVER", "SMTP_HOST", "docs/providers.md"]) {
      expect(notificationsDoc, contract).toContain(contract);
    }
    const providersDoc = read("docs/providers.md");
    for (const contract of [
      "STEP-044",
      "MAIL_DRIVER",
      "SMS_DRIVER",
      "PAYMENT_DRIVER",
      "POS_DRIVER",
      "STORAGE_DRIVER",
      "STORAGE_LOCAL_DIR",
      "SMTP_HOST",
      "SMTP_FROM",
      "S3_ENDPOINT",
      "capabilities.adapters",
      "Mailpit",
      "STARTTLS",
      "AUTH PLAIN",
      "no live S3",
    ]) {
      expect(providersDoc, contract).toContain(contract);
    }
  });
});
