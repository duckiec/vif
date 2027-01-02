import { execFileSync } from "node:child_process";
import { extname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/**
 * STEP-041 full-history secret scan (`pnpm test:history`).
 *
 * Scans every commit in the repository for the shared `SECRET_SCAN_RULES`
 * patterns in added lines and checks all historical file names for forbidden
 * `.env*` (except `.env.example`), `*.pem`, and `*.key` files. Existing
 * `scripts/security-scan.mjs` covers the working tree; this covers history so
 * a secret that was once committed and later removed is still caught.
 */

const root = fileURLToPath(new URL("..", import.meta.url));

let rules;
try {
  const securityModule = await import(
    pathToFileURL(join(root, "packages/domain/dist/security.js")).href
  );
  rules = securityModule.SECRET_SCAN_RULES;
} catch {
  console.error("[history:scan] build @vif/domain first (pnpm build) to load scan rules.");
  process.exit(2);
}
if (!Array.isArray(rules) || rules.length === 0) {
  console.error("[history:scan] no scan rules loaded.");
  process.exit(2);
}

const skippedExtensions = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".ico",
  ".woff",
  ".woff2",
  ".ttf",
  ".otf",
  ".pdf",
  ".zip",
  ".gz",
  ".wasm",
  ".mp4",
  ".mp3",
  ".sqlite",
  ".db",
]);
const forbiddenName = /^\.env(\..+)?$/;
const forbiddenExtensions = new Set([".pem", ".key"]);
const allowedEnvExample = ".env.example";

const commitCount = Number(
  execFileSync("git", ["rev-list", "--all", "--count"], { cwd: root, encoding: "utf8" }).trim(),
);

const historicalNames = execFileSync("git", ["log", "--all", "--pretty=format:", "--name-only"], {
  cwd: root,
  encoding: "utf8",
  maxBuffer: 256 * 1024 * 1024,
})
  .split(/\r?\n/)
  .map((value) => value.trim())
  .filter((value) => value.length > 0);

const findings = [];
const seenFiles = new Set();
for (const file of historicalNames) {
  const normalized = file.replaceAll("\\", "/");
  if (seenFiles.has(normalized)) {
    continue;
  }
  seenFiles.add(normalized);
  const basename = normalized.split("/").at(-1) ?? normalized;
  const extension = extname(basename).toLowerCase();
  if (forbiddenExtensions.has(extension)) {
    findings.push({ source: "history", file: normalized, rule: "forbidden-file" });
  } else if (forbiddenName.test(basename) && basename !== allowedEnvExample) {
    findings.push({ source: "history", file: normalized, rule: "forbidden-file" });
  }
}

const diff = execFileSync(
  "git",
  [
    "log",
    "--all",
    "-p",
    "--no-ext-diff",
    "--unified=0",
    "--format=@@COMMIT %H",
    "--",
    ".",
    ":(exclude)pnpm-lock.yaml",
  ],
  { cwd: root, encoding: "utf8", maxBuffer: 512 * 1024 * 1024 },
);

let currentCommit = null;
let currentFile = null;
let addedLines = 0;
const patchedFiles = new Set();
for (const line of diff.split(/\r?\n/)) {
  if (line.startsWith("@@COMMIT ")) {
    currentCommit = line.slice("@@COMMIT ".length).trim();
    currentFile = null;
    continue;
  }
  if (line.startsWith("+++ b/")) {
    currentFile = line.slice("+++ b/".length).trim();
    if (currentFile.length > 0) {
      patchedFiles.add(currentFile);
    }
    continue;
  }
  if (line.startsWith("+++ /dev/null")) {
    currentFile = null;
    continue;
  }
  if (!line.startsWith("+") || line.startsWith("+++") || currentFile === null) {
    continue;
  }
  if (currentFile === "pnpm-lock.yaml") {
    continue;
  }
  const extension = extname(currentFile).toLowerCase();
  if (skippedExtensions.has(extension)) {
    continue;
  }
  const content = line.slice(1);
  addedLines += 1;
  for (const rule of rules) {
    if (rule.pattern.test(content)) {
      findings.push({
        source: "history",
        commit: currentCommit,
        file: currentFile,
        rule: rule.id,
        detail: rule.label,
      });
    }
  }
}

if (findings.length > 0) {
  for (const finding of findings) {
    const location = finding.commit
      ? `${finding.commit.slice(0, 12)}:${finding.file}`
      : finding.file;
    console.error(
      `[history:scan] ${location} ${finding.rule}${finding.detail ? ` (${finding.detail})` : ""}`,
    );
  }
  console.error(
    `[history:scan] ${findings.length} finding(s) across ${commitCount} commits. Rotate/remove any real secret before making the repository public.`,
  );
  process.exit(1);
}

console.log(
  JSON.stringify(
    {
      scenario: "history-secret-scan",
      result: "PASS",
      commits: commitCount,
      historicalPaths: seenFiles.size,
      patchedFiles: patchedFiles.size,
      addedLinesScanned: addedLines,
    },
    null,
    2,
  ),
);
