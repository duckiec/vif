import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * STEP-041 docs link check (`pnpm test:docs`).
 *
 * Verifies relative Markdown links and images resolve to existing files for
 * every tracked/untracked public Markdown document. External URLs, mailto/tel,
 * and same-document anchors are skipped; code fences are ignored.
 */

const root = fileURLToPath(new URL("..", import.meta.url));

function markdownFiles() {
  const raw = execFileSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
    { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  return raw
    .split("\0")
    .map((value) => value.trim())
    .filter((value) => value.length > 0)
    .filter((value) => {
      const extension = extname(value).toLowerCase();
      return extension === ".md" || extension === ".mdx";
    })
    .filter((value) => !value.startsWith("node_modules/") && !value.startsWith(".next/"))
    .sort();
}

function stripCode(source) {
  return source.replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]*`/g, "");
}

const linkPattern = /!?\[[^\]]*\]\(([^)\n]+)\)/g;
const failures = [];
let filesChecked = 0;
let linksChecked = 0;

for (const relativePath of markdownFiles()) {
  const absolutePath = join(root, relativePath);
  if (!existsSync(absolutePath)) {
    continue;
  }
  filesChecked += 1;
  const source = stripCode(readFileSync(absolutePath, "utf8"));
  const baseDir = dirname(absolutePath);
  for (const match of source.matchAll(linkPattern)) {
    let rawTarget = (match[1] ?? "").trim();
    if (rawTarget.startsWith("<") && rawTarget.endsWith(">")) {
      rawTarget = rawTarget.slice(1, -1).trim();
    }
    // Drop optional Markdown link titles: `(./file.md "Title")`.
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
      // Leave malformed encoding as-is so the existence check reports it.
    }
    linksChecked += 1;
    const targetPath = decoded.startsWith("/")
      ? resolve(root, decoded.slice(1))
      : resolve(baseDir, decoded);
    if (!existsSync(targetPath)) {
      failures.push(`${relativePath} has broken link: ${rawTarget}`);
    }
  }
}

if (failures.length > 0) {
  for (const failure of failures) {
    console.error(`[docs:links] FAIL ${failure}`);
  }
  console.error(`[docs:links] ${failures.length} broken link(s) across ${filesChecked} files.`);
  process.exit(1);
}

console.log(
  JSON.stringify(
    {
      scenario: "docs-link-check",
      result: "PASS",
      filesChecked,
      linksChecked,
    },
    null,
    2,
  ),
);
