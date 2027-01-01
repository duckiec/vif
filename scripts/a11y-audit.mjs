import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const failures = [];

function read(relativePath) {
  const absolute = join(root, relativePath);
  if (!existsSync(absolute)) {
    failures.push(`missing file: ${relativePath}`);
    return "";
  }
  return readFileSync(absolute, "utf8");
}

function requireText(source, label, contracts) {
  for (const contract of contracts) {
    if (!source.includes(contract)) {
      failures.push(`${label} missing contract: ${contract}`);
    }
  }
}

let accessibility;
try {
  accessibility = await import(
    pathToFileURL(join(root, "packages/domain/dist/accessibility.js")).href
  );
} catch {
  console.error("[a11y:audit] build @vif/domain first (pnpm build).");
  process.exit(2);
}

if (accessibility.ACCESSIBILITY_STANDARD !== "WCAG 2.2 AA") {
  failures.push("accessibility standard must be WCAG 2.2 AA");
}
if (
  JSON.stringify(accessibility.BLOCKING_AXE_IMPACTS) !== JSON.stringify(["serious", "critical"])
) {
  failures.push("blocking axe impacts must be serious/critical");
}
if (accessibility.ACCESSIBILITY_CONTRAST?.bodyText !== 4.5) {
  failures.push("body text contrast target must be 4.5:1");
}
if (accessibility.ACCESSIBILITY_TOUCH?.minimumPx !== 44) {
  failures.push("minimum touch target must be 44 px");
}
if (accessibility.ACCESSIBILITY_TOUCH?.primaryPx !== 56) {
  failures.push("primary host/KDS touch target must be 56 px");
}
if (accessibility.ACCESSIBILITY_ZOOM_PERCENT !== 200) {
  failures.push("text zoom check must target 200%");
}

const tailwind = read("packages/config/src/tailwind.css");
requireText(tailwind, "packages/config/src/tailwind.css", [
  ":focus-visible",
  ".vif-focus-ring:focus-visible",
  "prefers-reduced-motion: reduce",
  ".vif-sync-pulse",
  ".vif-progress-indeterminate",
  ".vif-skeleton::after",
]);

const tokensCss = read("packages/tokens/src/styles.css");
requireText(tokensCss, "packages/tokens/src/styles.css", [
  "--touch-min: 44px",
  "--touch-primary: 56px",
  "--focus:",
  "prefers-reduced-motion: reduce",
]);

const managerShell = read("apps/web/src/components/manager-shell.tsx");
requireText(managerShell, "apps/web/src/components/manager-shell.tsx", [
  'href="#main-content"',
  'id="main-content"',
  "tabIndex={-1}",
  "skipToContent",
  'aria-current={active ? "page" : undefined}',
  "openNavigation",
  "sidebarLabel",
]);

const charts = read("apps/web/src/components/dashboard/charts.tsx");
requireText(charts, "apps/web/src/components/dashboard/charts.tsx", [
  "aria-pressed={showTable}",
  "-table-toggle",
  "viewTable",
]);
const reportsCharts = read("apps/web/src/components/reports/reports-charts.tsx");
requireText(reportsCharts, "apps/web/src/components/reports/reports-charts.tsx", [
  "aria-pressed={showTable}",
  "table-toggle",
  "viewTable",
  'aria-live="polite"',
]);

const toast = read("packages/ui/src/components/toast.tsx");
requireText(toast, "packages/ui/src/components/toast.tsx", [
  "ToastPrimitive.Viewport",
  "aria-label={label}",
  "ToastPrimitive.Title",
  "ToastPrimitive.Description",
  "ToastPrimitive.Action",
]);

const syncPill = read("apps/web/src/features/sync/components/sync-pill.tsx");
requireText(syncPill, "apps/web/src/features/sync/components/sync-pill.tsx", [
  "aria-label={ariaLabel}",
  'data-testid="sync-pill"',
  "StatusDot",
]);
const syncBanner = read("apps/web/src/features/sync/components/sync-offline-banner.tsx");
requireText(syncBanner, "apps/web/src/features/sync/components/sync-offline-banner.tsx", [
  'role="status"',
  'data-testid="sync-offline-banner"',
]);

const kdsShell = read("apps/kds/src/components/pass-shell.tsx");
requireText(kdsShell, "apps/kds/src/components/pass-shell.tsx", [
  'aria-live="polite"',
  "announcement",
  "kds-allergen-disclaimer",
]);
const board86 = read("apps/web/src/components/board86/item-card.tsx");
requireText(board86, "apps/web/src/components/board86/item-card.tsx", [
  'variant="status"',
  "stateSoldOut",
  "stateAvailable",
  "aria-label=",
]);
const statusDot = read("packages/ui/src/components/status-dot.tsx");
requireText(statusDot, "packages/ui/src/components/status-dot.tsx", [
  "Never rely on color alone",
  "icon",
  "sr-only",
]);
const sheet = read("packages/ui/src/components/sheet.tsx");
requireText(sheet, "packages/ui/src/components/sheet.tsx", [
  "prefers-reduced-motion: reduce",
  "dragToDismiss",
  "DialogPrimitive.Title",
  "DialogPrimitive.Close",
]);

const a11ySpec = read("tests/e2e/a11y.spec.ts");
requireText(a11ySpec, "tests/e2e/a11y.spec.ts", [
  "AT-A11Y-01",
  "AT-A11Y-02",
  "AT-A11Y-05..10",
  "AxeBuilder",
  "wcag2a",
  "wcag22aa",
  "reducedMotion",
  "scrollWidth > window.innerWidth",
  "keyboard",
  "compliance-retention-button",
  '"vif_theme"',
]);

const a11yDoc = read("docs/accessibility.md");
requireText(a11yDoc, "docs/accessibility.md", [
  "Status:** **PASS**",
  "WCAG 2.2 AA",
  "AT-A11Y-01",
  "AT-A11Y-09",
  "0 serious/critical",
  "pnpm test:a11y",
  "scripts/a11y-audit.mjs",
  "scripts/french-audit.mjs",
  "manual device",
]);
if (a11yDoc.includes("- [ ]")) {
  failures.push("docs/accessibility.md has unchecked acceptance checklist items");
}

const rootPackage = JSON.parse(read("package.json") || "{}");
if (!rootPackage.scripts?.["test:a11y"]) {
  failures.push("package.json missing test:a11y script");
}

if (failures.length > 0) {
  for (const failure of failures) {
    console.error(`[a11y:audit] FAIL ${failure}`);
  }
  console.error(`[a11y:audit] ${failures.length} failure(s).`);
  process.exit(1);
}

console.log(
  "[a11y:audit] PASS static WCAG 2.2 AA contracts: focus rings, skip link, live regions, chart table toggles, reduced motion, 44/56 px touch tokens, icon+label state, dialog/sheet labels.",
);
console.log(
  "[a11y:audit] Automated axe + keyboard + reflow/reduced-motion checks live in tests/e2e/a11y.spec.ts; pnpm test:a11y runs them with the domain/tokens/UI unit suites.",
);
