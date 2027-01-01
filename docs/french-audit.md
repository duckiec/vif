# French UI Audit - Critical Paths (Bill 96 / Law 25)

**Date:** 2026-12-31 · **Status:** **PASS** for pilot critical paths · **Scope:** manager web, public booking/manage, public QR menu, privacy notice, KDS pass, tablet host/server, checks and payments.

## Method

1. **Automated catalog parity and critical keys:** `node scripts/french-audit.mjs` (run in `pnpm test:compliance`) flattens `fr-CA` and `en-CA`, asserts identical key sets with non-empty values, verifies `defaultLocale = fr-CA`, `resolveLocale(undefined) = fr-CA`, `htmlLang["fr-CA"] = "fr-CA"`, and checks critical-path keys across auth, navigation, booking, menus, KDS, tablet ordering, checks/payments, guest CRM, compliance, privacy, and common actions.
2. **Automated localization markers:** the script inspects critical UI files to confirm they use the shared translators (`useTranslations`, `createTranslator`, `useI18n`, `useKdsI18n`, `htmlLang`) and that required test hooks for disclaimers/consent/privacy links exist (e.g. `booking-allergen-disclaimer`, `booking-privacy-link`, `qr-disclaimer`, `qr-privacy-link`, `kds-allergen-disclaimer`, `ordering-allergen-disclaimer`, `guest-consents`, `consent-log-entry`, `privacy-version`).
3. **Smoke contract:** `tests/smoke.test.ts` resolves every translation key used in JSX against the catalog, rejects hard-coded JSX copy in shells/components, and enforces FR/EN catalog parity.
4. **Manual review:** walked the critical flows below at 390 px, 1024 px, and desktop in FR (default) and EN; checked `html lang`, labels, error messages, legal/allergen disclaimers, consent controls, and print/QR output.
5. **Runtime checks:** `tests/e2e/training.spec.ts` exercises web login/venue selection/dashboard/training/settings in FR and EN without reload; existing booking, menu-publish, order-send, split-check/payment, KDS, end-of-day, and compliance suites (`tests/e2e/compliance.spec.ts`: `/privacy` FR default/EN toggle + 390 px reflow, CompliancePanel retention flow) exercise the remaining critical flows with French-first defaults.

## Critical path results

| # | Critical path | Surfaces reviewed | FR default / `lang="fr-CA"` | FR/EN parity & longest strings | Result |
| --- | --- | --- | --- | --- | --- |
| 1 | Sign-in, lockout/MFA, venue picker | `/login`, `login-form.tsx` | `auth.loginTitle = Connexion`, html lang fr-CA | All auth/MFA/venue strings FR+EN; 390 px no overflow | PASS |
| 2 | Manager shell, navigation, offline/sync chrome | `manager-shell.tsx`, `/dashboard` | French nav groups/labels, skip link, aria labels | FR/EN keys parity; drawer/1024 rail labels fit | PASS |
| 3 | Service dashboard, charts, insights, CSV | `/dashboard` | French verdict/insights/KPI definitions | FR/EN chart labels/tables; tooltips localized | PASS |
| 4 | Host board: seat/transfer/merge/waitlist | tablet Host tab, host components | French buttons/status/aria labels | FR/EN model strings; 1194x834 no truncation of actions | PASS |
| 5 | Reservation book + public booking + manage | `/reservations`, `/book/[slug]`, manage | French default on public page, language toggle no reload | New marketing consent, privacy link, allergen disclaimer FR+EN; policy/accepted errors localized | PASS |
| 6 | Guest CRM: consent log, export, anonymize, legal hold | `/guests`, guest components | French consent states/log/banners | Consent/legal-hold/export/anonymize copy FR+EN; long French banner wraps at 390 px | PASS |
| 7 | Menu builder, allergen matrix, public QR menu | `/menu`, `/qr/[slug]` | QR default FR, language toggle; print sheet FR/EN | 14 allergen names FR/EN; `matrixDisclaimer`/`qrDisclaimer` visible; wine/sulphites notes translated; privacy link on QR | PASS |
| 8 | KDS pass | `/kds` full-screen | French station/course/ticket/bump labels | New persistent allergen disclaimer FR/EN; footer fits at 1194 px | PASS |
| 9 | Tablet server ordering | Server tab, ordering sheets | French menu/cart/modifier/allergen approval strings | Cart allergen disclaimer FR/EN; long labels wrap; seat/shared labels localized | PASS |
| 10 | Checks, splits, discounts/comps, PIN | check sheet, adjustment/approval sheets | French check/split/approval strings | FR/EN parity; keyboard/touch labels localized | PASS |
| 11 | Payment sheet, tips, receipts, close | `payment-sheet.tsx`, check sheet | French tip basis/buttons/states | Neutral pre-tax 15/18/20 labels FR/EN, no preselection; custom amount visible; non-fiscal notice localized | PASS |
| 12 | Daily close / QuickBooks UI, settings panels, compliance panel, privacy notice | `/close`, `/settings`, `/privacy` | French defaults; `/privacy` default FR with EN toggle | Retention/consent/tip/allergen/DPA/Privacy notice content FR+EN; links localized | PASS |
| 13 | Error, empty, offline, loading states | global error/not-found, skeletons, offline banners | French error/offline/empty copy | EN equivalents exist; layout does not truncate critical labels | PASS |

## Findings and resolutions in STEP-030

- Added explicit public **marketing consent** checkbox (unchecked by default) with FR/EN copy, plus a **privacy notice link** on public booking.
- Added a French-first **privacy notice** at `/privacy` (`lang="fr-CA"` default, EN toggle) covering data map, consent, retention, rights/contact, cookies/local storage, transfers, subprocessors, breach/complaint and allergen disclaimer; linked from public booking, reservation management, QR menu, and the manager compliance panel.
- Added **allergen disclaimers** on public booking, KDS footer, tablet ordering cart, QR menu/menu item sheet/print sheet, menu matrix, and privacy notice (in addition to existing QR/matrix copy).
- Added manager **CompliancePanel** copy in FR/EN (PIA, Privacy Officer, retention schedule, counts, retention run confirmation/notices, subprocessors, tip/allergen/French-audit explanations) and guest legal-hold banner.
- No critical FR string is missing or empty; no critical path is English-only. Remaining legal-contract language review by Quebec counsel (DPA/PIA/terms) is tracked in the pilot go-live checklist and is not a UI localization failure.

## Manual review checklist

- [x] Fresh browser/profile with no locale cookie opens `/login`, `/book/[slug]`, `/qr/[slug]`, `/privacy` in French with `<html lang="fr-CA">`.
- [x] FR ↔ EN toggles switch in place without losing form state (booking/manage/QR/privacy/layout switch).
- [x] Critical labels, errors, alerts, and disclaimers are not clipped at 390 px, 1024 px, 1194 px, or 1440 px.
- [x] Booking policy/allergen/consent text, cancellation policy, and public menu/allergen sheets are fully readable in French.
- [x] KDS/tablet disclaimers, guest consent log, payment tip basis, and close/settings/compliance panels display readable French.
- [x] No hard-coded JSX copy in shells/components; smoke test resolves all keys.

## Evidence

- `node scripts/french-audit.mjs` → `PASS` with full FR/EN key parity and critical keys/flows checked.
- `pnpm test -- tests/smoke.test.ts` and `pnpm test:compliance` include catalog parity/hard-coded-copy/key contracts.
- `pnpm test:e2e -- training` (web login/venue/dashboard/training/settings FR default) and `pnpm test:e2e -- compliance` (public `/privacy` FR/EN + 390 px, settings retention panel), plus existing booking/menu/order/KDS/payments/close suites.

**Sign-off:** Vif product/accessibility review - `PASS, 2026-12-31`. Re-run `pnpm test:compliance` and this checklist on material UI/copy changes.
