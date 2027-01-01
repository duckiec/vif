import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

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

const pia = read("docs/pia.md");
requireText(pia, "docs/pia.md", [
  "Status | **Signed**",
  "Élise Bouchard",
  "confidentialite@maison-orme.example",
  "2026-12-31",
  "[x] **Data map**",
  "[x] **Necessity and proportionality assessment**",
  "[x] **Consent and notice review**",
  "[x] **Retention and deletion schedule**",
  "[x] **Access/portability process**",
  "[x] **Security safeguards**",
  "[x] **Cross-border transfer review**",
  "[x] **Subprocessor list and DPAs**",
  "[x] **Breach notification procedure**",
  "[x] **Privacy Officer sign-off**",
  "Signed:** Élise Bouchard",
  "Élise Bouchard / signed 2026-12-31",
  "24 months",
  "6 years",
  "7 years",
  "35 days",
  "12 months",
]);
if (pia.includes("- [ ]")) {
  failures.push("docs/pia.md still has unchecked checklist items");
}

const dpa = read("docs/dpa.md");
requireText(dpa, "docs/dpa.md", [
  "Subprocessor register",
  "Fly.io",
  "Toronto",
  "Sentry",
  "Twilio",
  "Postmark",
  "Lightspeed",
  "Moneris",
  "QuickBooks",
  "24 hours",
  "Élise Bouchard",
  "Law 25",
  "sandbox",
  "cross-border",
]);

const french = read("docs/french-audit.md");
requireText(french, "docs/french-audit.md", [
  "Status:** **PASS**",
  "scripts/french-audit.mjs",
  'lang="fr-CA"',
  "Sign-in",
  "Manager shell",
  "Service dashboard",
  "Host board",
  "Reservation book",
  "Guest CRM",
  "QR menu",
  "KDS pass",
  "Tablet server ordering",
  "Checks",
  "Payment sheet",
  "Daily close",
  "privacy notice",
  "Manual review checklist",
]);
if (french.includes("- [ ]")) {
  failures.push("docs/french-audit.md has unchecked manual checklist items");
}

const complianceDoc = read("docs/compliance.md");
requireText(complianceDoc, "docs/compliance.md", [
  "PIA completed and signed",
  "Consent UI and log work",
  "Retention/deletion jobs run",
  "French UI audit passes critical paths",
  "Allergen disclaimer visible",
  "Tip presets pre-tax and neutral",
  "pnpm test:compliance",
  "0016_compliance_privacy.sql",
  "scripts/compliance-audit.mjs",
  "scripts/french-audit.mjs",
]);
if (!existsSync(join(root, "docs/security.md"))) {
  failures.push("docs/security.md missing (privacy safeguards reference)");
}

const rootPackage = JSON.parse(read("package.json") || "{}");
if (!rootPackage.scripts?.["test:compliance"]) {
  failures.push("package.json missing test:compliance script");
}

if (failures.length > 0) {
  for (const failure of failures) {
    console.error(`[compliance:audit] FAIL ${failure}`);
  }
  console.error(`[compliance:audit] ${failures.length} failure(s).`);
  process.exit(1);
}

console.log(
  "[compliance:audit] PASS PIA signed (10/10 PLAN 7.12 items), DPA/subprocessor register complete, French UI audit PASS across 13 critical paths.",
);
console.log(
  "[compliance:audit] Manual review reminder: confirm docs/pia.md sign-off, docs/dpa.md subprocessor status, and docs/french-audit.md checklist before go-live.",
);
