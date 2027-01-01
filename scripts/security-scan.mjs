import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

let rules;
try {
  const securityModule = await import(
    pathToFileURL(join(root, "packages/domain/dist/security.js")).href
  );
  rules = securityModule.SECRET_SCAN_RULES;
} catch {
  console.error("[security:scan] build @vif/domain first (pnpm build) to load scan rules.");
  process.exit(2);
}
if (!Array.isArray(rules) || rules.length === 0) {
  console.error("[security:scan] no scan rules loaded.");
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
const forbiddenNames = /^\.env(\..+)?$/;
const forbiddenExtensions = new Set([".pem", ".key"]);
const allowedEnvExample = ".env.example";

function listCandidateFiles() {
  const raw = execFileSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
    { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  return raw
    .split("\0")
    .map((value) => value.trim())
    .filter((value) => value.length > 0);
}

const findings = [];
let scanned = 0;
const files = listCandidateFiles();
for (const file of files) {
  const absolute = join(root, file);
  if (!existsSync(absolute)) {
    continue;
  }
  const normalized = file.replaceAll("\\", "/");
  const basename = normalized.split("/").at(-1) ?? normalized;
  const extensionIndex = basename.lastIndexOf(".");
  const extension = extensionIndex >= 0 ? basename.slice(extensionIndex).toLowerCase() : "";
  if (forbiddenExtensions.has(extension)) {
    findings.push({ file: normalized, line: 1, rule: "forbidden-file", detail: "key file" });
    continue;
  }
  if (forbiddenNames.test(basename) && basename !== allowedEnvExample) {
    findings.push({ file: normalized, line: 1, rule: "forbidden-file", detail: "env file" });
    continue;
  }
  if (skippedExtensions.has(extension) || normalized === "pnpm-lock.yaml") {
    continue;
  }
  let stats;
  try {
    stats = statSync(absolute);
  } catch {
    continue;
  }
  if (!stats.isFile() || stats.size > 2 * 1024 * 1024) {
    continue;
  }
  let buffer;
  try {
    buffer = readFileSync(absolute);
  } catch {
    continue;
  }
  if (buffer.subarray(0, 8192).includes(0)) {
    continue;
  }
  scanned += 1;
  const lines = buffer.toString("utf8").split(/\r?\n/);
  for (const rule of rules) {
    for (let index = 0; index < lines.length; index += 1) {
      if (rule.pattern.test(lines[index])) {
        findings.push({
          file: normalized,
          line: index + 1,
          rule: rule.id,
          detail: rule.label,
        });
      }
    }
  }
}

if (findings.length > 0) {
  for (const finding of findings) {
    console.error(
      `[security:scan] ${finding.file}:${finding.line} ${finding.rule} (${finding.detail})`,
    );
  }
  console.error(`[security:scan] ${findings.length} secret finding(s) across ${scanned} files.`);
  process.exit(1);
}
const relRoot = relative(process.cwd(), root) || ".";
console.log(`[security:scan] 0 secrets found across ${scanned} files in ${relRoot}`);
