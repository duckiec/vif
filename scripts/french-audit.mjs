import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

async function loadDist(relativePath) {
  const url = pathToFileURL(join(root, relativePath)).href;
  return import(url);
}

let i18n;
let compliance;
try {
  i18n = await loadDist("packages/i18n/dist/index.js");
  compliance = await loadDist("packages/domain/dist/compliance.js");
} catch {
  console.error("[french:audit] build @vif/i18n and @vif/domain first (pnpm build).");
  process.exit(2);
}

function flatten(value, prefix = "", target = new Map()) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const [key, child] of Object.entries(value)) {
      flatten(child, prefix ? `${prefix}.${key}` : key, target);
    }
  } else if (typeof value === "string") {
    target.set(prefix, value);
  }
  return target;
}

const failures = [];
function check(condition, message) {
  if (!condition) {
    failures.push(message);
  }
}

const fr = flatten(i18n.messages["fr-CA"] ?? i18n.frCA);
const en = flatten(i18n.messages["en-CA"] ?? i18n.enCA);

check(i18n.defaultLocale === "fr-CA", "default locale must be fr-CA");
check(i18n.resolveLocale(undefined) === "fr-CA", "missing locale must resolve to fr-CA");
check(i18n.resolveLocale("en") === "en-CA", "English locale must resolve to en-CA");
check(i18n.htmlLang["fr-CA"] === "fr-CA", "html lang for fr-CA must be fr-CA");

const frKeys = new Set(fr.keys());
const enKeys = new Set(en.keys());
for (const key of frKeys) {
  if (!enKeys.has(key)) {
    failures.push(`missing EN key: ${key}`);
  }
}
for (const key of enKeys) {
  if (!frKeys.has(key)) {
    failures.push(`missing FR key: ${key}`);
  }
}
for (const [key, value] of fr) {
  if (value.trim().length === 0) {
    failures.push(`empty FR value: ${key}`);
  }
}
for (const [key, value] of en) {
  if (value.trim().length === 0) {
    failures.push(`empty EN value: ${key}`);
  }
}

const criticalNamespaces = [
  "auth",
  "nav",
  "web",
  "booking",
  "menu",
  "kds",
  "host",
  "tablet",
  "ordering",
  "checks",
  "payments",
  "guests",
  "compliance",
  "privacy",
  "observability",
  "status",
  "support",
  "common",
];
for (const namespace of criticalNamespaces) {
  const count = [...frKeys].filter((key) => key.startsWith(`${namespace}.`)).length;
  check(count > 0, `critical namespace missing or empty: ${namespace}`);
}

const criticalKeys = [
  "auth.loginTitle",
  "auth.signIn",
  "auth.invalidCredentials",
  "nav.dashboard",
  "nav.reservations",
  "nav.guests",
  "nav.menu",
  "nav.reports",
  "nav.close",
  "nav.training",
  "nav.settings",
  "common.close",
  "booking.policyTitle",
  "booking.policyBody",
  "booking.allergenDisclaimer",
  "booking.marketingConsentLabel",
  "booking.privacyNoticeLink",
  "menu.qrDisclaimer",
  "menu.matrixDisclaimer",
  "kds.allergenDisclaimer",
  "kds.bump",
  "ordering.allergenDisclaimer",
  "ordering.sendToKitchen",
  "payments.tipBasis",
  "guests.consentLogTitle",
  "guests.legalHoldFlag",
  "compliance.title",
  "compliance.retentionTitle",
  "privacy.title",
  "privacy.allergenBody",
  "privacy.officerTitle",
  "observability.title",
  "observability.alertsTitle",
  "support.title",
  "status.title",
];
for (const key of criticalKeys) {
  check(fr.has(key) && (fr.get(key) ?? "").trim().length > 0, `missing critical FR key: ${key}`);
  check(en.has(key) && (en.get(key) ?? "").trim().length > 0, `missing critical EN key: ${key}`);
}

const criticalFiles = [
  {
    file: "apps/web/src/components/auth/login-form.tsx",
    markers: ['useTranslations("auth")'],
  },
  {
    file: "apps/web/src/components/manager-shell.tsx",
    markers: ['useTranslations("nav")', 'useTranslations("web")'],
  },
  {
    file: "apps/web/src/layout.tsx",
    markers: [],
    optional: true,
  },
  {
    file: "apps/web/src/app/layout.tsx",
    markers: ["htmlLang[locale]"],
  },
  {
    file: "apps/web/src/components/booking/public-booking.tsx",
    markers: ["createTranslator(locale)", "booking-allergen-disclaimer", "booking-privacy-link"],
  },
  {
    file: "apps/web/src/components/booking/public-manage.tsx",
    markers: ["createTranslator(locale)", "manage-privacy-link"],
  },
  {
    file: "apps/web/src/components/privacy/public-privacy-notice.tsx",
    markers: ["createTranslator(locale)", "privacy-version"],
  },
  {
    file: "apps/web/src/components/observability/observability-dashboard.tsx",
    markers: ['useTranslations("observability")', "data-testid"],
  },
  {
    file: "apps/web/src/components/status/public-status-page.tsx",
    markers: ["createTranslator(locale)", 'data-testid="status-page"'],
  },
  {
    file: "apps/web/src/components/support/support-runbook.tsx",
    markers: ["createTranslator(locale)", 'data-testid="support-runbook"'],
  },
  {
    file: "apps/web/src/components/menu/public-qr-menu.tsx",
    markers: ["createTranslator(locale)", "qr-disclaimer", "qr-privacy-link"],
  },
  {
    file: "apps/web/src/components/menu/allergen-matrix-view.tsx",
    markers: ["matrixDisclaimer"],
  },
  {
    file: "apps/web/src/components/guests/guest-crm.tsx",
    markers: ['useTranslations("guests")', "guest-consents", "consent-log-entry"],
  },
  {
    file: "apps/tablet/src/components/ordering/ordering-sheets.tsx",
    markers: ["ordering-allergen-disclaimer", "useI18n()"],
  },
  {
    file: "apps/kds/src/components/pass-shell.tsx",
    markers: ["kds-allergen-disclaimer", "useKdsI18n()"],
  },
];
for (const entry of criticalFiles) {
  if (entry.optional) {
    continue;
  }
  const path = join(root, entry.file);
  if (!existsSync(path)) {
    failures.push(`critical file missing: ${entry.file}`);
    continue;
  }
  const source = readFileSync(path, "utf8");
  for (const marker of entry.markers) {
    check(source.includes(marker), `${entry.file} missing localization marker: ${marker}`);
  }
}

check(
  Array.isArray(compliance.FRENCH_AUDIT_CRITICAL_FLOW_IDS) &&
    compliance.FRENCH_AUDIT_CRITICAL_FLOW_IDS.length >= 10,
  "French audit critical flow catalog missing",
);

if (failures.length > 0) {
  for (const failure of failures) {
    console.error(`[french:audit] FAIL ${failure}`);
  }
  console.error(`[french:audit] ${failures.length} failure(s).`);
  process.exit(1);
}

console.log(
  `[french:audit] PASS ${fr.size} keys FR/EN in parity; ${criticalKeys.length} critical keys; ` +
    `${compliance.FRENCH_AUDIT_CRITICAL_FLOW_IDS.length} critical flows; default ${i18n.defaultLocale}; charset=${i18n.htmlLang["fr-CA"]}`,
);
