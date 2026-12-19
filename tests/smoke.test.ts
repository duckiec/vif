import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as ts from "typescript";
import { describe, expect, it } from "vitest";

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
const implementedApps = ["web", "tablet", "kds"] as const;
const placeholderApps = ["hub"] as const;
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
const placeholderPackages = ["api-client", "integrations", "fiscal"] as const;
const implementedPackages = ["domain"] as const;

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

    for (const route of [
      "dashboard",
      "floor",
      "reservations",
      "guests",
      "menu",
      "reports",
      "settings",
    ]) {
      const page = read(`apps/web/src/app/(manager)/${route}/page.tsx`);
      expect(page, route).toContain("PlaceholderPage");
      expect(page, route).toContain("getTranslations");
    }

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
    expect(read("packages/db/src/seed-cli.ts")).toContain("printed once");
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
