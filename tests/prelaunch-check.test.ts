import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
const script = join(root, "scripts", "prelaunch-check.mjs");

interface PrelaunchSummary {
  result: string;
  failed: number;
  passed: number;
  checks: Array<{ name: string; ok: boolean; detail: string }>;
}

function run(args: string[]) {
  const result = spawnSync(process.execPath, [script, ...args], {
    cwd: root,
    encoding: "utf8",
  });
  return {
    status: result.status,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  };
}

describe("prelaunch-check", () => {
  it("prints help and exits 0", () => {
    const result = run(["--help"]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Usage: node scripts/prelaunch-check.mjs");
    expect(result.stdout).toContain("--root <dir>");
    expect(result.stdout).toContain("Exit codes: 0 = PASS, 1 = FAIL, 2 = usage");
  });

  it("passes the repository launch preflight as JSON", () => {
    const result = run(["--root", root, "--json"]);
    expect(result.status, result.stderr || result.stdout).toBe(0);
    const summary = JSON.parse(result.stdout) as PrelaunchSummary;
    expect(summary.result).toBe("PASS");
    expect(summary.failed).toBe(0);
    expect(summary.checks.map((check) => check.name)).toEqual([
      "required-files",
      "license-and-claims",
      "package-license-metadata",
      "demo-seed-opt-in",
      "docs-links",
      "launch-docs",
    ]);
    expect(summary.checks.every((check) => check.ok)).toBe(true);
  });

  it("fails an empty root with clear PASS/FAIL output and exit code 1", () => {
    const fixture = mkdtempSync(join(tmpdir(), "vif-prelaunch-empty-"));
    try {
      const result = run(["--root", fixture]);
      expect(result.status).toBe(1);
      expect(result.stdout).toContain("[prelaunch] FAIL required-files:");
      expect(result.stdout).toContain("[prelaunch] FAIL docs-links:");
      expect(result.stdout).toContain("[prelaunch] FAIL: 0/6 checks passed");
    } finally {
      rmSync(fixture, { recursive: true, force: true });
    }
  });

  it("flags a default seed that includes demo batches and truthy VIF_SEED_DEMO", () => {
    const fixture = mkdtempSync(join(tmpdir(), "vif-prelaunch-seed-"));
    try {
      mkdirSync(join(fixture, "packages", "db", "src"), { recursive: true });
      writeFileSync(
        join(fixture, "package.json"),
        JSON.stringify({
          name: "vif",
          version: "0.0.0",
          license: "SEE LICENSE IN LICENSE",
          repository: { type: "git", url: "https://example.invalid/vif.git" },
          homepage: "https://example.invalid/vif#readme",
          bugs: { url: "https://example.invalid/vif/issues" },
          scripts: {
            "db:seed": "pnpm --filter @vif/db seed",
            "db:seed:demo": "pnpm --filter @vif/db seed --demo",
            "db:reset": "pnpm --filter @vif/db reset",
            "db:reset:demo": "pnpm --filter @vif/db reset --demo",
          },
        }),
      );
      writeFileSync(join(fixture, ".env.example"), "VIF_SEED_DEMO=1\n");
      writeFileSync(
        join(fixture, "packages", "db", "src", "seed.ts"),
        [
          "export const baselineBatch = { key: 'local.baseline' };",
          "export const authFixturesBatch = { key: 'auth.fixtures' };",
          "export const maisonOrmeBatch = { key: 'maison-orme.dataset' };",
          "export const defaultSeedBatches: ReadonlyArray<unknown> = [baselineBatch, authFixturesBatch];",
          "export const demoSeedBatches: ReadonlyArray<unknown> = [baselineBatch, authFixturesBatch, maisonOrmeBatch];",
          "export function resolveSeedDemoOption() { return false; }",
          "export const envName = 'VIF_SEED_DEMO';",
        ].join("\n"),
      );
      const result = run(["--root", fixture, "--json"]);
      expect(result.status).toBe(1);
      const summary = JSON.parse(result.stdout) as PrelaunchSummary;
      const seedCheck = summary.checks.find((check) => check.name === "demo-seed-opt-in");
      expect(seedCheck?.ok).toBe(false);
      expect(seedCheck?.detail).toContain("defaultSeedBatches includes demo/fixture batches");
      expect(seedCheck?.detail).toContain(".env.example enables VIF_SEED_DEMO");
    } finally {
      rmSync(fixture, { recursive: true, force: true });
    }
  });

  it("rejects an unknown option with exit code 2", () => {
    const result = run(["--not-a-real-option"]);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("[prelaunch] ERROR unknown option");
  });
});
