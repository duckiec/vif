#!/usr/bin/env node
/**
 * STEP-049 offline launch preflight (`node scripts/prelaunch-check.mjs`).
 *
 * Checks repository files only: no git commands, no network calls, no
 * database/Docker, and no dependencies beyond Node's standard library. It
 * verifies community/license/docs artifacts, workspace license metadata, the
 * opt-in demo-seed guard, filesystem-relative Markdown links, and the launch
 * docs/placeholders. Human/GitHub-admin launch steps remain in
 * docs/launch-checklist.md and are intentionally not asserted here.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const IGNORED_DIRS = new Set([
  ".git",
  ".next",
  ".turbo",
  ".opencode",
  ".impeccable",
  ".hub-data",
  "coverage",
  "dist",
  "node_modules",
  "playwright-report",
  "test-results",
]);
const REQUIRED_FILES = [
  ".env.example",
  ".github/ISSUE_TEMPLATE/bug_report.yml",
  ".github/ISSUE_TEMPLATE/config.yml",
  ".github/ISSUE_TEMPLATE/feature_request.yml",
  ".github/pull_request_template.md",
  ".github/workflows/ci.yml",
  "CHANGELOG.md",
  "CODE_OF_CONDUCT.md",
  "CONTRIBUTING.md",
  "GOVERNANCE.md",
  "LICENSE",
  "README.md",
  "SECURITY.md",
  "SUPPORT.md",
  "docker-compose.yml",
  "docs/README.md",
  "docs/bootstrap.md",
  "docs/compliance.md",
  "docs/openapi.json",
  "docs/runtime-config.md",
  "docs/security.md",
  "packages/api-client/src/index.ts",
  "pnpm-workspace.yaml",
  "scripts/docs-link-check.mjs",
  "scripts/history-secret-scan.mjs",
];
const LAUNCH_DOCS = [
  "docs/release-notes-v0.1.0.md",
  "docs/launch-checklist.md",
  "docs/cloud-reference.md",
  "docs/roadmap.md",
];

function toPosix(value) {
  return value.replaceAll("\\", "/");
}

function readText(root, relativePath) {
  const absolute = join(root, relativePath);
  return existsSync(absolute) ? readFileSync(absolute, "utf8") : null;
}

function readJson(root, relativePath) {
  const raw = readText(root, relativePath);
  if (raw === null) {
    return { error: `missing ${relativePath}` };
  }
  try {
    return { value: JSON.parse(raw) };
  } catch (error) {
    return {
      error: `invalid JSON in ${relativePath}: ${error instanceof Error ? error.message : error}`,
    };
  }
}

function walkMarkdownFiles(root, directory = root, collected = []) {
  let entries;
  try {
    entries = readdirSync(directory, { withFileTypes: true });
  } catch {
    return collected;
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (!IGNORED_DIRS.has(entry.name)) {
        walkMarkdownFiles(root, join(directory, entry.name), collected);
      }
      continue;
    }
    if (!entry.isFile()) {
      continue;
    }
    const extension = extname(entry.name).toLowerCase();
    if (extension === ".md" || extension === ".mdx") {
      collected.push(join(directory, entry.name));
    }
  }
  return collected;
}

function stripMarkdownCode(source) {
  return source.replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]*`/g, "");
}

function checkMarkdownLinks(root) {
  const linkPattern = /!?\[[^\]]*\]\(([^)\n]+)\)/g;
  const failures = [];
  let filesChecked = 0;
  let linksChecked = 0;
  for (const absolutePath of walkMarkdownFiles(root)) {
    if (!existsSync(absolutePath)) {
      continue;
    }
    filesChecked += 1;
    const relativePath = toPosix(relative(root, absolutePath));
    const source = stripMarkdownCode(readFileSync(absolutePath, "utf8"));
    const baseDir = dirname(absolutePath);
    for (const match of source.matchAll(linkPattern)) {
      let rawTarget = (match[1] ?? "").trim();
      if (rawTarget.startsWith("<") && rawTarget.endsWith(">")) {
        rawTarget = rawTarget.slice(1, -1).trim();
      }
      const titleMatch = rawTarget.match(/^(\S+)\s+["'(]/);
      if (titleMatch?.[1]) {
        rawTarget = titleMatch[1];
      }
      if (
        rawTarget.length === 0 ||
        rawTarget.startsWith("#") ||
        /^(?:https?:|mailto:|tel:|data:|javascript:)/i.test(rawTarget)
      ) {
        continue;
      }
      const withoutAnchor = rawTarget.split("#")[0] ?? "";
      const withoutQuery = withoutAnchor.split("?")[0] ?? "";
      if (withoutQuery.length === 0) {
        continue;
      }
      let decoded = withoutQuery;
      try {
        decoded = decodeURIComponent(withoutQuery);
      } catch {
        // Keep malformed encoding as-is so the existence check flags it.
      }
      linksChecked += 1;
      const targetPath = decoded.startsWith("/")
        ? resolve(root, decoded.slice(1))
        : resolve(baseDir, decoded);
      if (!existsSync(targetPath)) {
        failures.push(`${relativePath} -> ${rawTarget}`);
      }
    }
  }
  return { filesChecked, linksChecked, failures };
}

function listWorkspaceDirs(root, parent) {
  const absoluteParent = join(root, parent);
  if (!existsSync(absoluteParent)) {
    return [];
  }
  return readdirSync(absoluteParent, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => `${parent}/${entry.name}`)
    .filter((workspaceDir) => existsSync(join(root, workspaceDir, "package.json")))
    .sort();
}

function requireTerms(source, label, terms, failures) {
  const normalizedSource = source.toLowerCase();
  for (const term of terms) {
    if (!normalizedSource.includes(term.toLowerCase())) {
      failures.push(`${label} missing contract: ${term}`);
    }
  }
}

function runPrelaunchCheck(root) {
  const checks = [];
  const record = (name, ok, detail) => {
    checks.push({ name, ok, detail });
  };

  // 1. Required repository artifacts.
  const missingRequired = REQUIRED_FILES.filter((file) => !existsSync(join(root, file)));
  record(
    "required-files",
    missingRequired.length === 0,
    missingRequired.length === 0
      ? `${REQUIRED_FILES.length} required files present`
      : `missing: ${missingRequired.join(", ")}`,
  );

  // 2. License text and public license/claims wording.
  {
    const failures = [];
    const license = readText(root, "LICENSE");
    const readme = readText(root, "README.md");
    const support = readText(root, "SUPPORT.md");
    if (license === null) {
      failures.push("missing LICENSE");
    } else {
      requireTerms(
        license,
        "LICENSE",
        ["MIT NON-AI License", "Copyright (c)", "training or improving machine learning"],
        failures,
      );
    }
    for (const [label, source] of [
      ["README.md", readme],
      ["SUPPORT.md", support],
    ]) {
      if (source === null) {
        failures.push(`missing ${label}`);
        continue;
      }
      if (!/MIT NON-AI License/i.test(source)) {
        failures.push(`${label} does not name the MIT NON-AI License`);
      }
      if (!/not OSI-approved/i.test(source)) {
        failures.push(`${label} does not state the license is not OSI-approved`);
      }
      if (!/source-available/i.test(source)) {
        failures.push(`${label} does not state the license is source-available`);
      }
    }
    record(
      "license-and-claims",
      failures.length === 0,
      failures.length === 0
        ? "LICENSE plus README/SUPPORT state MIT NON-AI, source-available, not OSI-approved"
        : failures.join("; "),
    );
  }

  // 3. Root and workspace manifest license/version metadata.
  {
    const failures = [];
    const rootManifest = readJson(root, "package.json");
    let rootPackage = null;
    if (rootManifest.error) {
      failures.push(rootManifest.error);
    } else {
      rootPackage = rootManifest.value;
      if (rootPackage?.license !== "SEE LICENSE IN LICENSE") {
        failures.push("package.json license is not SEE LICENSE IN LICENSE");
      }
      if (typeof rootPackage?.version !== "string" || !/^\d+\.\d+\.\d+/.test(rootPackage.version)) {
        failures.push("package.json version is not valid semver");
      }
      if (
        typeof rootPackage?.repository?.url !== "string" ||
        rootPackage.repository.url.length === 0
      ) {
        failures.push("package.json missing repository.url");
      }
      if (typeof rootPackage?.homepage !== "string" || rootPackage.homepage.length === 0) {
        failures.push("package.json missing homepage");
      }
      if (typeof rootPackage?.bugs?.url !== "string" || rootPackage.bugs.url.length === 0) {
        failures.push("package.json missing bugs.url");
      }
    }
    const workspaceDirs = [
      ...listWorkspaceDirs(root, "apps"),
      ...listWorkspaceDirs(root, "packages"),
    ];
    if (workspaceDirs.length === 0) {
      failures.push("no apps/* or packages/* workspace manifests found");
    }
    for (const workspaceDir of workspaceDirs) {
      const manifest = readJson(root, `${workspaceDir}/package.json`);
      if (manifest.error) {
        failures.push(manifest.error);
        continue;
      }
      if (manifest.value?.license !== "SEE LICENSE IN LICENSE") {
        failures.push(`${workspaceDir}/package.json license is not SEE LICENSE IN LICENSE`);
      }
      if (
        typeof manifest.value?.version !== "string" ||
        !/^\d+\.\d+\.\d+/.test(manifest.value.version)
      ) {
        failures.push(`${workspaceDir}/package.json version is not valid semver`);
      }
    }
    record(
      "package-license-metadata",
      failures.length === 0,
      failures.length === 0
        ? `root + ${workspaceDirs.length} workspace manifests carry license and semver metadata`
        : failures.join("; "),
    );
  }

  // 4. Demo seed must stay strictly opt-in.
  {
    const failures = [];
    const rootManifest = readJson(root, "package.json");
    if (rootManifest.error) {
      failures.push(rootManifest.error);
    } else {
      const scripts = rootManifest.value?.scripts ?? {};
      if (typeof scripts["db:seed"] !== "string" || scripts["db:seed"].includes("--demo")) {
        failures.push("package.json db:seed must not pass --demo");
      }
      if (
        typeof scripts["db:seed:demo"] !== "string" ||
        !scripts["db:seed:demo"].includes("--demo")
      ) {
        failures.push("package.json db:seed:demo must pass --demo");
      }
      if (typeof scripts["db:reset"] !== "string" || scripts["db:reset"].includes("--demo")) {
        failures.push("package.json db:reset must not pass --demo");
      }
      if (
        typeof scripts["db:reset:demo"] !== "string" ||
        !scripts["db:reset:demo"].includes("--demo")
      ) {
        failures.push("package.json db:reset:demo must pass --demo");
      }
    }
    const seedSource = readText(root, "packages/db/src/seed.ts");
    if (seedSource === null) {
      failures.push("missing packages/db/src/seed.ts");
    } else {
      const defaultMatch = seedSource.match(
        /export const defaultSeedBatches\s*:[^=]*=\s*\[([\s\S]*?)\];/,
      );
      if (!defaultMatch) {
        failures.push("could not find defaultSeedBatches declaration");
      } else {
        const contents = defaultMatch[1] ?? "";
        if (!contents.includes("baselineBatch")) {
          failures.push("defaultSeedBatches does not include baselineBatch");
        }
        if (/authFixturesBatch|featureFlagsBatch|maisonOrmeBatch|maison-orme/.test(contents)) {
          failures.push("defaultSeedBatches includes demo/fixture batches");
        }
      }
      const demoMatch = seedSource.match(
        /export const demoSeedBatches\s*:[^=]*=\s*\[([\s\S]*?)\];/,
      );
      if (!demoMatch) {
        failures.push("could not find demoSeedBatches declaration");
      } else if (!/maisonOrmeBatch/.test(demoMatch[1] ?? "")) {
        failures.push("demoSeedBatches does not include the fictional Maison Orme batch");
      }
      if (!seedSource.includes("resolveSeedDemoOption") || !seedSource.includes("VIF_SEED_DEMO")) {
        failures.push("seed.ts missing explicit --demo / VIF_SEED_DEMO opt-in handling");
      }
    }
    const envExample = readText(root, ".env.example");
    if (envExample === null) {
      failures.push("missing .env.example");
    } else {
      const activeDemoLines = envExample
        .split(/\r?\n/)
        .filter((line) => /^\s*VIF_SEED_DEMO\s*=/i.test(line));
      for (const line of activeDemoLines) {
        const value = line.split("=")[1]?.trim().toLowerCase() ?? "";
        if (["1", "true", "yes", "on"].includes(value)) {
          failures.push(".env.example enables VIF_SEED_DEMO");
        }
      }
    }
    record(
      "demo-seed-opt-in",
      failures.length === 0,
      failures.length === 0
        ? "default seed is baseline-only; demo requires explicit --demo / VIF_SEED_DEMO"
        : failures.join("; "),
    );
  }

  // 5. Relative Markdown links over the filesystem (no git dependency).
  {
    const { filesChecked, linksChecked, failures } = checkMarkdownLinks(root);
    record(
      "docs-links",
      failures.length === 0 && filesChecked > 0,
      failures.length === 0
        ? `${filesChecked} Markdown files / ${linksChecked} relative links resolve`
        : `${failures.length} broken link(s) across ${filesChecked} files: ${failures.slice(0, 8).join("; ")}${failures.length > 8 ? "; ..." : ""}`,
    );
  }

  // 6. Launch docs exist and contain the required launch/version/placeholder contracts.
  {
    const failures = [];
    const missingDocs = LAUNCH_DOCS.filter((file) => !existsSync(join(root, file)));
    if (missingDocs.length > 0) {
      failures.push(`missing launch docs: ${missingDocs.join(", ")}`);
    }
    const releaseNotes = readText(root, "docs/release-notes-v0.1.0.md");
    if (releaseNotes !== null) {
      requireTerms(
        releaseNotes,
        "release notes",
        [
          "v0.1.0",
          "MIT NON-AI License",
          "not OSI-approved",
          "source-available",
          "fictional",
          "opt-in",
          "certified POS",
          "legal bill",
          "sandbox",
          "self-host",
          "Fly.io",
          "optional",
          "ghcr.io/<owner>/vif-api:v0.1.0",
        ],
        failures,
      );
    }
    const checklist = readText(root, "docs/launch-checklist.md");
    if (checklist !== null) {
      requireTerms(
        checklist,
        "launch checklist",
        [
          "Repository-ready",
          "Human/GitHub-admin",
          "v0.1.0",
          "topics",
          "Discussions",
          "labels",
          "secret",
          "GHCR",
          "fresh-clone",
          "Compose",
          "legal counsel",
          "git tag -s v0.1.0",
          "ghcr.io/<owner>/vif-api:v0.1.0",
        ],
        failures,
      );
    }
    const cloud = readText(root, "docs/cloud-reference.md");
    if (cloud !== null) {
      requireTerms(
        cloud,
        "cloud reference",
        [
          "self-hosting does not require Fly.io",
          "VIF_PUBLIC_WEB_URL",
          "VIF_PUBLIC_API_URL",
          "VIF_CORS_ORIGINS",
          "VIF_TRUST_PROXY",
          "VIF_COOKIE_NAME",
          "DATABASE_URL",
          "REDIS_URL",
          "S3",
          "SMTP",
          "backup",
          "rollback",
          "v0.1.0",
          "ghcr.io/<owner>/",
        ],
        failures,
      );
      if (/vif\.app/i.test(cloud)) {
        failures.push("cloud reference must not hardcode pilot domains");
      }
      if (/FLY_API_TOKEN\s*=\s*[A-Za-z0-9_]/i.test(cloud)) {
        failures.push("cloud reference appears to include a token value");
      }
    }
    const roadmap = readText(root, "docs/roadmap.md");
    if (roadmap !== null) {
      requireTerms(
        roadmap,
        "roadmap",
        [
          "PM-01",
          "post-mvp-backlog.md",
          "Discussions",
          "semantic versioning",
          "SECURITY.md",
          "MIT NON-AI License",
        ],
        failures,
      );
    }
    record(
      "launch-docs",
      failures.length === 0,
      failures.length === 0
        ? "release notes, checklist, cloud reference, and roadmap present with v0.1.0/placeholder contracts"
        : failures.join("; "),
    );
  }

  const failed = checks.filter((entry) => !entry.ok);
  return {
    scenario: "prelaunch-check",
    result: failed.length === 0 ? "PASS" : "FAIL",
    root: toPosix(root),
    passed: checks.length - failed.length,
    failed: failed.length,
    checks,
  };
}

function usage() {
  return `Usage: node scripts/prelaunch-check.mjs [options]

Offline preflight checks for the Vif v0.1.0 public launch (no git, network,
database, Docker, or extra dependencies).

Options:
  --root <dir>   Repository root to check (default: this repository)
  --json         Print the summary as JSON
  -h, --help     Show this help

Checks:
  required-files            community/license/docs/template/tooling files
  license-and-claims        MIT NON-AI license text + source-available wording
  package-license-metadata  root/workspace manifest license + semver fields
  demo-seed-opt-in          default seed excludes demo; --demo / VIF_SEED_DEMO only
  docs-links                relative Markdown links resolve on the filesystem
  launch-docs               release notes/checklist/cloud/roadmap + placeholders

Exit codes: 0 = PASS, 1 = FAIL, 2 = usage or invocation error.
`;
}

function parseArgs(argv) {
  const options = { help: false, json: false, root: DEFAULT_ROOT };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === undefined) {
      continue;
    }
    if (arg === "-h" || arg === "--help") {
      options.help = true;
    } else if (arg === "--json") {
      options.json = true;
    } else if (arg === "--root") {
      const value = argv[index + 1];
      if (value === undefined) {
        throw new Error("--root requires a directory");
      }
      options.root = resolve(value);
      index += 1;
    } else if (arg.startsWith("--root=")) {
      const value = arg.slice("--root=".length);
      if (value.length === 0) {
        throw new Error("--root requires a directory");
      }
      options.root = resolve(value);
    } else {
      throw new Error(`unknown option: ${arg}`);
    }
  }
  return options;
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : "";
if (invokedPath && invokedPath === resolve(fileURLToPath(import.meta.url))) {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`[prelaunch] ERROR ${error instanceof Error ? error.message : error}`);
    console.error(usage());
    process.exit(2);
  }
  if (options.help) {
    console.log(usage().trimEnd());
    process.exit(0);
  }
  if (!existsSync(options.root)) {
    console.error(`[prelaunch] ERROR root does not exist: ${options.root}`);
    process.exit(2);
  }
  let summary;
  try {
    summary = runPrelaunchCheck(options.root);
  } catch (error) {
    console.error(`[prelaunch] ERROR ${error instanceof Error ? error.message : error}`);
    process.exit(2);
  }
  if (options.json) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    for (const check of summary.checks) {
      const status = check.ok ? "PASS" : "FAIL";
      console.log(`[prelaunch] ${status} ${check.name}: ${check.detail}`);
    }
    console.log(
      `[prelaunch] ${summary.result}: ${summary.passed}/${summary.checks.length} checks passed (root: ${summary.root})`,
    );
  }
  process.exit(summary.result === "PASS" ? 0 : 1);
}

export { parseArgs, runPrelaunchCheck, usage };
