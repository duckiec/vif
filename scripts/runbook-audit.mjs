import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/**
 * STEP-034 runbook audit / tabletop sign-off check (`pnpm test:runbooks`).
 *
 * Validates the pilot runbook docs against the shared domain contracts:
 * required sections + numbered steps for every runbook, complete coverage of
 * all PLAN 10.4 scenarios, on-call contacts/hours, certified POS fallback,
 * tabletop sign-off, and that all relative markdown links resolve.
 */

const root = fileURLToPath(new URL("..", import.meta.url));
const mode = process.argv.includes("--tabletop") ? "tabletop" : "runbooks";

let runbooksModule;
try {
  runbooksModule = await import(pathToFileURL(join(root, "packages/domain/dist/runbooks.js")).href);
} catch {
  console.error("[runbook:audit] build @vif/domain first (pnpm build).");
  process.exit(2);
}

const {
  ESCALATION_SEVERITIES,
  evaluateRunbookDocument,
  PILOT_ONCALL_CONTACTS,
  PILOT_REQUIRED_SCENARIO_IDS,
  PILOT_RUNBOOKS,
  PILOT_SUPPORT_HOURS,
  RUNBOOK_REQUIRED_SECTIONS,
} = runbooksModule;

const failures = [];
function check(condition, message) {
  if (!condition) {
    failures.push(message);
  }
}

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
    check(source.includes(contract), `${label} missing contract: ${contract}`);
  }
}

const readme = read("docs/runbooks/README.md");
const onCall = read("docs/runbooks/on-call.md");
const quickReference = read("docs/runbooks/quick-reference.md");
const fallback = read("docs/runbooks/certified-pos-fallback.md");
const tabletop = read("docs/tabletop-exercise.md");
const supportRunbook = read("docs/support-runbook.md");

requireText(readme, "docs/runbooks/README.md", [
  "RB-01",
  "RB-17",
  "Trigger, Symptoms, Steps",
  "Owner",
  "Escalation",
  "Rollback",
  "P0",
  "P1",
  "P2",
  "certified POS",
  "legal bill",
  "on-call.md",
  "certified-pos-fallback.md",
  "quick-reference.md",
  "../tabletop-exercise.md",
  "../support-runbook.md",
  "15 required PLAN §10.4 runbooks",
]);

requireText(quickReference, "docs/runbooks/quick-reference.md", [
  "Open service",
  "Close service",
  "P0",
  "P1",
  "P2",
  "Certified POS fallback",
  "legal bill",
  "514-555-0101",
  "514-555-0102",
  "514-555-0103",
  "Never present a Vif receipt/bill as a legal Quebec bill",
]);

for (const contact of PILOT_ONCALL_CONTACTS) {
  requireText(onCall, "docs/runbooks/on-call.md", [
    contact.name,
    contact.role,
    contact.email,
    contact.phone,
  ]);
}
requireText(onCall, "docs/runbooks/on-call.md", [
  PILOT_SUPPORT_HOURS.timeZone,
  "On-site",
  "WhatsApp/Slack",
  "Phone (P0)",
  "Email",
  "first 3 live services",
  "16:00-00:00",
  "09:30-14:30",
  "next business day",
  "5 min",
  "15 min",
  "P0",
  "P1",
  "P2",
  "backup",
  "Privacy Officer",
  "confidentialite@maison-orme.example",
  "private pilot contact sheet",
  ...ESCALATION_SEVERITIES.map((severity) => severity.id),
]);

requireText(fallback, "docs/runbooks/certified-pos-fallback.md", [
  "Lightspeed Restaurant K-Series",
  "certified Quebec SRS/POS assumed for pilot",
  "Auphan",
  "Maitre'D",
  "manual check opening in the certified POS",
  "Moneris",
  "legal bill",
  "WEB-SRM",
  "reconcile",
  "$0.01",
  "P0",
  "514-555-0101",
  "514-555-0102",
]);

requireText(tabletop, "docs/tabletop-exercise.md", [
  "Status:** **PASS**",
  "2027-01-01",
  "## Sign-off",
  "PASS",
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
]);
for (const runbook of PILOT_RUNBOOKS) {
  requireText(tabletop, "docs/tabletop-exercise.md", [runbook.code]);
}
check(!tabletop.includes("- [ ]"), "docs/tabletop-exercise.md has unchecked sign-off boxes");
check(
  (tabletop.match(/^\s*-\s*\[x\]/gm) ?? []).length >= 6,
  "docs/tabletop-exercise.md requires at least 6 checked sign-off entries",
);

requireText(supportRunbook, "docs/support-runbook.md", [
  "runbooks/README.md",
  "runbooks/on-call.md",
  "tabletop-exercise.md",
]);

let runbookCount = 0;
let totalSteps = 0;
for (const runbook of PILOT_RUNBOOKS) {
  runbookCount += 1;
  const relativePath = `docs/runbooks/${runbook.file}`;
  const markdown = read(relativePath);
  if (!markdown) {
    continue;
  }
  const evaluation = evaluateRunbookDocument(markdown);
  check(
    evaluation.ok,
    `${relativePath} is missing required sections/steps: missing=${evaluation.missingSections.join(",")} empty=${evaluation.emptySections.join(",")} steps=${evaluation.stepCount}`,
  );
  check(
    evaluation.stepCount >= 3,
    `${relativePath} needs at least 3 numbered steps (found ${evaluation.stepCount})`,
  );
  totalSteps += evaluation.stepCount;
  requireText(markdown, relativePath, [
    `# ${runbook.code} - `,
    "**Owner:**",
    "**Escalation:**",
    "**Last tested:**",
  ]);
  requireText(readme, "docs/runbooks/README.md", [
    runbook.code,
    runbook.title,
    `./${runbook.file}`,
  ]);
  if (runbook.fallback && runbook.id !== "certified-pos-fallback") {
    requireText(markdown, relativePath, ["certified-pos-fallback.md"]);
  }
}

for (const scenario of PILOT_REQUIRED_SCENARIO_IDS) {
  check(
    PILOT_RUNBOOKS.some((runbook) => runbook.id === scenario),
    `required scenario missing from runbook metadata: ${scenario}`,
  );
}

// Validate relative markdown links in the runbooks, tabletop sign-off, and support guide.
const linkFiles = [
  "docs/runbooks/README.md",
  "docs/runbooks/on-call.md",
  "docs/runbooks/quick-reference.md",
  "docs/runbooks/certified-pos-fallback.md",
  ...PILOT_RUNBOOKS.map((runbook) => `docs/runbooks/${runbook.file}`),
  "docs/tabletop-exercise.md",
  "docs/support-runbook.md",
];
let linksChecked = 0;
const linkPattern = /\[[^\]]+\]\(([^)]+)\)/g;
for (const relativePath of linkFiles) {
  const source = read(relativePath);
  if (!source) {
    continue;
  }
  const baseDir = dirname(join(root, relativePath));
  for (const match of source.matchAll(linkPattern)) {
    const rawTarget = (match[1] ?? "").trim();
    if (
      rawTarget.length === 0 ||
      rawTarget.startsWith("#") ||
      rawTarget.startsWith("http://") ||
      rawTarget.startsWith("https://") ||
      rawTarget.startsWith("mailto:") ||
      rawTarget.startsWith("tel:")
    ) {
      continue;
    }
    const targetWithoutAnchor = rawTarget.split("#")[0] ?? "";
    if (targetWithoutAnchor.length === 0) {
      continue;
    }
    linksChecked += 1;
    const resolved = resolve(baseDir, targetWithoutAnchor);
    check(existsSync(resolved), `${relativePath} has broken link: ${rawTarget}`);
  }
}

const packageJson = JSON.parse(read("package.json") || "{}");
check(
  typeof packageJson.scripts?.["test:runbooks"] === "string",
  "package.json missing test:runbooks script",
);
check(
  typeof packageJson.scripts?.["test:tabletop"] === "string",
  "package.json missing test:tabletop script",
);

if (failures.length > 0) {
  for (const failure of failures) {
    console.error(`[runbook:audit] FAIL ${failure}`);
  }
  console.error(`[runbook:audit] ${failures.length} failure(s).`);
  process.exit(1);
}

console.log(
  JSON.stringify(
    {
      scenario: mode === "tabletop" ? "tabletop-signoff" : "runbook-audit",
      result: "PASS",
      requiredScenarios: PILOT_REQUIRED_SCENARIO_IDS.length,
      runbooks: runbookCount,
      requiredSections: RUNBOOK_REQUIRED_SECTIONS.length,
      numberedSteps: totalSteps,
      onCallContacts: PILOT_ONCALL_CONTACTS.length,
      linksChecked,
      tabletopSignOff: "PASS (2027-01-01)",
    },
    null,
    2,
  ),
);
