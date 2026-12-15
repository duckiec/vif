import { existsSync, readFileSync } from "node:fs";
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
  exports: Record<string, { types: string; default: string }>;
}

const apps = ["web", "tablet", "kds", "hub", "api"] as const;
const packages = [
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

describe("STEP-001 monorepo invariants", () => {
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
    const exact = /^\d+\.\d+\.\d+$/;

    for (const [name, version] of Object.entries(rootPackage.devDependencies)) {
      expect(version, `${name} must be an exact version`).toMatch(exact);
    }
  });

  it("enforces TypeScript strict mode", () => {
    const base = readJson<{ compilerOptions: Record<string, unknown> }>("tsconfig.base.json");

    expect(base.compilerOptions.strict).toBe(true);
    expect(base.compilerOptions.noUncheckedIndexedAccess).toBe(true);
    expect(base.compilerOptions.exactOptionalPropertyTypes).toBe(true);
    expect(base.compilerOptions.verbatimModuleSyntax).toBe(true);
  });

  it.each(apps)("app placeholder exists with no business logic: apps/%s", (app) => {
    const manifest = readJson<WorkspaceManifest>(`apps/${app}/package.json`);
    const source = read(`apps/${app}/src/index.ts`);

    expect(manifest.name).toBe(app);
    expect(manifest.private).toBe(true);
    expect(manifest.type).toBe("module");
    expect(manifest.scripts.build).toBe("tsc -p tsconfig.json");
    expect(manifest.scripts.typecheck).toBe("tsc -p tsconfig.json --noEmit");
    expect(manifest.exports["."]).toEqual({
      types: "./dist/index.d.ts",
      default: "./dist/index.js",
    });
    expect(source).toContain("no business logic");
    expect(source).toContain("APP_ID");
    expect(existsSync(join(root, "apps", app, "tsconfig.json"))).toBe(true);
  });

  it.each(packages)("package placeholder exists: packages/%s", (pkg) => {
    const manifest = readJson<WorkspaceManifest>(`packages/${pkg}/package.json`);
    const source = read(`packages/${pkg}/src/index.ts`);

    expect(manifest.name).toBe(`@vif/${pkg}`);
    expect(manifest.private).toBe(true);
    expect(manifest.type).toBe("module");
    expect(manifest.scripts.build).toBe("tsc -p tsconfig.json");
    expect(manifest.scripts.typecheck).toBe("tsc -p tsconfig.json --noEmit");
    expect(source).toContain("PLACEHOLDER");
    expect(source).toContain("PACKAGE_ID");
    expect(existsSync(join(root, "packages", pkg, "tsconfig.json"))).toBe(true);
  });

  it("declares apps and packages as pnpm workspaces", () => {
    const workspace = read("pnpm-workspace.yaml");
    expect(workspace).toContain('"apps/*"');
    expect(workspace).toContain('"packages/*"');
  });
});
