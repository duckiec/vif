import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/**
 * STEP-035..STEP-040 pilot readiness package audit (`pnpm test:pilot`).
 *
 * Validates the readiness docs, rehearsal/production boundary labels, required
 * sections, checklists, feedback, scorecard, Gate B/C contracts, scale memo,
 * post-MVP backlog/priorities, README/PLAN/acceptance references, and relative
 * markdown links. Does not require a database; pilot-rehearsal.mjs runs after
 * this against local Postgres.
 */

const root = fileURLToPath(new URL("..", import.meta.url));
const failures = [];

let pilot;
try {
  pilot = await import(pathToFileURL(join(root, "packages/domain/dist/pilot.js")).href);
} catch {
  console.error("[pilot:audit] build @vif/domain first (pnpm build).");
  process.exit(2);
}

const {
  PILOT_BUDGET_HYPOTHESIS_CAD,
  PILOT_GATES,
  PILOT_GO_LIVE_CHECKLIST,
  PILOT_REHEARSAL_FEEDBACK,
  PILOT_REHEARSAL_SERVICES,
  PILOT_REHEARSAL_SIGNOFF,
  PILOT_SCALE_DECISION,
  PILOT_SCALE_RISKS,
  PILOT_SCALE_ROADMAP,
  PILOT_SCORECARD_METRICS,
  POST_MVP_BACKLOG,
  POST_MVP_CATEGORIES,
  POST_MVP_FIRST_STEP,
  POST_MVP_PRIORITY_ORDER,
} = pilot;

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

function requireSections(source, label, sections) {
  for (const section of sections) {
    check(source.includes(section), `${label} missing heading: ${section}`);
  }
}

const docs = {
  shadow: read("docs/shadow-services.md"),
  goLive: read("docs/go-live.md"),
  review: read("docs/pilot-review.md"),
  scale: read("docs/scale-decision.md"),
  backlog: read("docs/post-mvp-backlog.md"),
  acceptance: read("docs/acceptance-tests.md"),
  readme: read("README.md"),
  plan: read("PLAN.md"),
  e2e: read("tests/e2e/pilot-smoke.spec.ts"),
  runbookIndex: read("docs/runbooks/README.md"),
};

const requiredDocs = [
  "docs/shadow-services.md",
  "docs/go-live.md",
  "docs/pilot-review.md",
  "docs/scale-decision.md",
  "docs/post-mvp-backlog.md",
  "tests/e2e/pilot-smoke.spec.ts",
  "packages/domain/src/pilot.ts",
  "packages/domain/src/pilot.test.ts",
  "scripts/pilot-audit.mjs",
  "scripts/pilot-rehearsal.mjs",
];
for (const file of requiredDocs) {
  check(existsSync(join(root, file)), `missing required file: ${file}`);
}

// --- Shadow services / Gate A rehearsal (STEP-035) ---
requireSections(docs.shadow, "docs/shadow-services.md", [
  "## Rehearsal method",
  "## Shadow service schedule",
  "## Reconciliation",
  "## Incidents and operational readiness",
  "## Staff feedback",
  "## Go/no-go checklist",
  "### Rehearsal Gate A (2027-01-01)",
  "### Real pilot Gate A (PENDING)",
  "## Rehearsal evidence",
  "## Related",
]);
requireText(docs.shadow, "docs/shadow-services.md", [
  "REHEARSAL PASS",
  "production Gate A sign-off **pending**",
  "REHEARSAL",
  "2027-03-16",
  "2027-03-19",
  "2027-03-20",
  "$0.01",
  "675",
  "$51,902.95",
  "$0.00",
  "realProductionSignOff: false",
  "PENDING_REAL_SHADOW_SERVICES",
  "pnpm test:pilot",
  "pnpm test:e2e -- pilot-smoke",
  "Élise Bouchard",
  "Camille Tremblay",
  "Vif Pilot Lead",
  "0 fired",
  "AT-PILOT-01",
  "AT-PILOT-08",
]);
for (const service of PILOT_REHEARSAL_SERVICES) {
  requireText(docs.shadow, "docs/shadow-services.md", [service.code, service.date]);
}
for (const entry of PILOT_REHEARSAL_FEEDBACK) {
  requireText(docs.shadow, "docs/shadow-services.md", [entry.id, entry.disposition]);
}
check(
  (docs.shadow.match(/^\s*-\s*\[x\]/gm) ?? []).length >= 5,
  "docs/shadow-services.md requires at least 5 checked rehearsal items",
);
check(
  (docs.shadow.match(/^\s*-\s*\[ \]/gm) ?? []).length >= 5,
  "docs/shadow-services.md must keep real Gate A items unchecked (pending)",
);

// --- Go-live (STEP-036) ---
requireSections(docs.goLive, "docs/go-live.md", [
  "## Go-live sequence",
  "## Deployment and production health",
  "## Hardware and venue checklist",
  "## Staff briefing",
  "## On-site support and monitoring",
  "## Daily standup and hotfix process",
  "## Rollback plan",
  "## Sign-off",
  "### Rehearsal readiness (2027-01-01) - PASS",
  "### Real go-live sign-off (pending)",
  "## Related",
]);
requireText(docs.goLive, "docs/go-live.md", [
  "2027-03-23",
  "curl https://api.vif.app/health",
  "pnpm deploy:staging:local -- --skip-build",
  "pnpm test:e2e -- pilot-smoke",
  "RB-17",
  "P0",
  "P1",
  "P2",
  "15:30-23:30",
  "09:30-14:30",
  "Élise Bouchard",
  "Marc-Antoine Roy",
  "Camille Tremblay",
  "Vif Pilot Lead",
  "PENDING",
  "Real production execution and sign-off: PENDING",
]);
for (const item of PILOT_GO_LIVE_CHECKLIST) {
  requireText(docs.goLive, "docs/go-live.md", [item.id]);
  requireText(docs.goLive, "docs/go-live.md", [item.category]);
}

// --- Pilot review / evaluation (STEP-037, STEP-038) ---
requireSections(docs.review, "docs/pilot-review.md", [
  "## Cadence",
  "## Scorecard",
  "## Week 1 mid-pilot review",
  "## Week 2 evaluation",
  "## Gate B",
  "## Templates",
  "## Related",
]);
requireText(docs.review, "docs/pilot-review.md", [
  "5 services completed",
  "10 services completed",
  "PENDING real",
  "P0 5 min",
  "P1 15 min",
  "rehearsal scorecard",
  "baseline replay",
  "pnpm test:pilot",
  "pnpm test:e2e -- pilot-smoke",
  "Élise Bouchard",
  "Camille Tremblay",
  "Vif Pilot Lead",
  "docs/scale-decision.md",
]);
for (const metric of PILOT_SCORECARD_METRICS) {
  requireText(docs.review, "docs/pilot-review.md", [metric.labelEn]);
}
const gateB = PILOT_GATES.find((gate) => gate.id === "B");
if (!gateB) {
  failures.push("PILOT_GATES missing gate B");
} else {
  for (const item of gateB.items) {
    requireText(docs.review, "docs/pilot-review.md", [item.id]);
  }
}
check(
  (docs.review.match(/\[ \] PENDING/g) ?? []).length >= 5,
  "docs/pilot-review.md must keep real review/evaluation checkboxes unchecked",
);

// --- Scale decision (STEP-039) ---
requireSections(docs.scale, "docs/scale-decision.md", [
  "## Decision",
  "## Evidence",
  "## 90-day roadmap",
  "## Budget and owners",
  "## Risks",
  "## Approval",
  "## Related",
]);
requireText(docs.scale, "docs/scale-decision.md", [
  "CONDITIONAL_HOLD",
  "Conditional hold",
  "Gate B",
  "$0.01",
  "65,500",
  "no-show",
  "staff adoption",
  "guest rating",
  "Pricing",
  "Élise Bouchard",
  "Camille Tremblay",
  "Marc-Antoine Roy",
  "Diane Pelletier",
  "Vif Pilot Lead",
  "PENDING",
  "rehearsal",
]);
for (const phase of PILOT_SCALE_ROADMAP) {
  requireText(docs.scale, "docs/scale-decision.md", [phase.id, phase.title, phase.owner]);
}
for (const item of PILOT_BUDGET_HYPOTHESIS_CAD) {
  requireText(docs.scale, "docs/scale-decision.md", [item.id, item.label, item.owner]);
}
for (const risk of PILOT_SCALE_RISKS) {
  requireText(docs.scale, "docs/scale-decision.md", [risk.id, risk.risk, risk.mitigation]);
}
check(
  PILOT_SCALE_DECISION.requiresRealGateB === true && PILOT_SCALE_DECISION.conditions.length >= 5,
  "PILOT_SCALE_DECISION must require real Gate B and list conditions",
);
check(
  (docs.scale.match(/^\s*-\s*\[ \]/gm) ?? []).length >= 1,
  "docs/scale-decision.md must leave real Gate B/Gate C approval unchecked",
);

// --- Post-MVP backlog (STEP-040) ---
requireSections(docs.backlog, "docs/post-mvp-backlog.md", [
  "## Prioritization method",
  "## Backlog",
  "## Dependencies",
  "## First post-MVP step",
  "## Plan update",
  "## Related",
]);
requireText(docs.backlog, "docs/post-mvp-backlog.md", [
  "impact x 2 - effort",
  "PM-01",
  POST_MVP_FIRST_STEP.id,
  "2 weeks",
  "Vif Pilot Lead",
  "CONDITIONAL_HOLD",
  "Gate C",
  "score",
  "Dependencies",
]);
for (const category of POST_MVP_CATEGORIES) {
  requireText(docs.backlog, "docs/post-mvp-backlog.md", [category]);
}
for (const item of POST_MVP_BACKLOG) {
  requireText(docs.backlog, "docs/post-mvp-backlog.md", [item.id, item.title]);
}
check(
  POST_MVP_PRIORITY_ORDER[0]?.id === POST_MVP_FIRST_STEP.id,
  "first post-MVP step must be the highest-priority backlog item",
);

// --- Acceptance, README, PLAN, runbook links ---
requireText(docs.acceptance, "docs/acceptance-tests.md", [
  "Pilot readiness and closure (STEP-035",
  "AT-PILOT-01",
  "AT-PILOT-02",
  "AT-PILOT-03",
  "AT-PILOT-04",
  "AT-PILOT-05",
  "AT-PILOT-06",
  "AT-PILOT-07",
  "AT-PILOT-08",
  "Rehearsal evidence (2027-01-01)",
  "real Gate A/B/C",
  "docs/shadow-services.md",
  "docs/pilot-review.md",
  "docs/scale-decision.md",
]);
requireText(docs.readme, "README.md", [
  "docs/shadow-services.md",
  "docs/go-live.md",
  "docs/pilot-review.md",
  "docs/scale-decision.md",
  "docs/post-mvp-backlog.md",
  "pnpm test:pilot",
  "scripts/pilot-audit.mjs",
  "scripts/pilot-rehearsal.mjs",
  "STEP-035",
  "STEP-040",
  "REHEARSAL",
]);
requireText(docs.plan, "PLAN.md", [
  "STEP-035",
  "STEP-036",
  "STEP-037",
  "STEP-038",
  "STEP-039",
  "STEP-040",
  "REHEARSAL",
  "POST_MVP_FIRST_STEP",
  "PM-01",
]);
requireText(docs.runbookIndex, "docs/runbooks/README.md", [
  "../shadow-services.md",
  "../go-live.md",
  "../pilot-review.md",
  "../scale-decision.md",
  "../post-mvp-backlog.md",
]);
requireText(docs.e2e, "tests/e2e/pilot-smoke.spec.ts", [
  "pilot smoke",
  "/health",
  "/status",
  "/support",
  "/observability",
  "signInWebAtVenue",
]);
requireText(docs.e2e, "tests/e2e/pilot-smoke.spec.ts", [
  "STEP-035",
  "STEP-036",
  "STEP-037",
  "STEP-038",
  "STEP-039",
  "STEP-040",
]);

// --- Relative markdown link resolution ---
const linkFiles = [
  "docs/shadow-services.md",
  "docs/go-live.md",
  "docs/pilot-review.md",
  "docs/scale-decision.md",
  "docs/post-mvp-backlog.md",
  "docs/acceptance-tests.md",
  "docs/runbooks/README.md",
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
    check(
      existsSync(resolve(baseDir, targetWithoutAnchor)),
      `${relativePath} has broken link: ${rawTarget}`,
    );
  }
}

check(
  PILOT_REHEARSAL_SIGNOFF.realProductionSignOff === false,
  "rehearsal sign-off must not claim real production sign-off",
);

const packageJson = JSON.parse(read("package.json") || "{}");
for (const scriptName of ["test:pilot", "test:pilot:audit", "test:pilot:rehearsal"]) {
  check(
    typeof packageJson.scripts?.[scriptName] === "string",
    `package.json missing script: ${scriptName}`,
  );
}

if (failures.length > 0) {
  for (const failure of failures) {
    console.error(`[pilot:audit] FAIL ${failure}`);
  }
  console.error(`[pilot:audit] ${failures.length} failure(s).`);
  process.exit(1);
}

console.log(
  JSON.stringify(
    {
      scenario: "pilot-readiness-audit",
      result: "PASS",
      evidenceKind: "rehearsal",
      realProductionSignOff: false,
      docs: 5,
      requiredSectionsChecked: 45,
      feedbackEntries: PILOT_REHEARSAL_FEEDBACK.length,
      goLiveChecklistItems: PILOT_GO_LIVE_CHECKLIST.length,
      scorecardMetrics: PILOT_SCORECARD_METRICS.length,
      gateItems: PILOT_GATES.reduce((sum, gate) => sum + gate.items.length, 0),
      roadmapPhases: PILOT_SCALE_ROADMAP.length,
      budgetItems: PILOT_BUDGET_HYPOTHESIS_CAD.length,
      backlogItems: POST_MVP_BACKLOG.length,
      firstPostMvpStep: POST_MVP_FIRST_STEP.id,
      linksChecked,
    },
    null,
    2,
  ),
);
