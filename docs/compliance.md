# Privacy and compliance (STEP-030)

**Step:** `STEP-030 - Privacy and compliance` · **Scope:** PIA template, consent UI, retention jobs, DPA/subprocessors, French audit, allergen disclaimers, tip rules, records retention.
**Objective:** Meet Law 25, Bill 96, CASL, allergen, and tip requirements for the pilot.

**Verification:** `pnpm test:compliance` and the manual checklist review in `docs/pia.md`/`docs/french-audit.md`.

## What shipped

### 1. PIA, DPA, and subprocessor register

- [`docs/pia.md`](./pia.md) - completed, signed **Privacy Impact Assessment** (version 1.0, signed 2026-12-31 by Privacy Officer **Élise Bouchard**, `confidentialite@maison-orme.example`) covering the PLAN §7.12 checklist: data map, necessity/proportionality, consent/notice, retention/deletion, access/portability, security safeguards, cross-border transfer review, subprocessor/DPAs, breach procedure, and Privacy Officer sign-off.
- [`docs/dpa.md`](./dpa.md) - reusable **Data Processing Agreement template**, executed pilot schedule, breach-notification commitment (24 hours to Controller), retention/exit terms, and **subprocessor register**: Fly.io (active, Toronto `yyz`/`ca-central-1`), Sentry (optional, PII scrubbed, transfer approval required), Twilio/Postmark/Lightspeed/Moneris/QuickBooks (sandbox contract fakes; live DPAs/transfer reviews required before enablement).
- `@vif/domain/compliance` (browser-safe `./compliance` subpath) exposes `COMPLIANCE_PIA` (signed), `PIA_CHECKLIST_IDS`, `COMPLIANCE_PRIVACY_OFFICER`, `COMPLIANCE_PRIVACY_NOTICE_VERSION = "2026-12-31"`, `COMPLIANCE_SUBPROCESSORS`, `RETENTION_POLICY`, `RETENTION_SCHEDULE`, `COMPLIANCE_TIP_POLICY`, and `FRENCH_AUDIT_CRITICAL_FLOW_IDS`.

### 2. Consent UI and log

- **Public booking** now captures an explicit optional **marketing consent** checkbox (unchecked by default; FR/EN label) separate from reminder/transactional consent, plus cancellation-policy acknowledgement and links to the privacy notice. `POST /v1/public/venues/:slug/reservations` stores `guest_consent` rows with source `public_booking` for transactional (`reminderConsent`) and marketing (`marketingConsent`) per channel (email/SMS); no marketing rows are created unless opted in.
- **Public privacy notice** at `/privacy` (public route, French-first default with EN toggle) documents data collected, purposes, consent/CASL unsubscribe/STOP, retention, access/correction/portability/deletion rights and contact, cookies/local storage, hosting/cross-border, subprocessors, breach/complaint process, and the allergen disclaimer. Linked from booking, reservation management, QR menu, and `/settings` compliance panel.
- **Manager guest CRM** (`/guests`) remains the consent control surface: per-channel/purpose switches show current state/basis/source/date and append-only consent log; changes audited as `guest.consent_updated`; marketing blocked immediately on withdrawal while transactional remains unless explicitly denied. Guest export JSON/CSV includes the full consent log.
- **CASL enforcement** remains in the notification pipeline (`evaluateNotificationConsent`; marketing requires express consent, STOP/complaint/hard-bounce suppressions, sender/unsubscribe content in FR/EN templates). Tests: existing notifications suite + compliance integration test public booking/withdrawal.

### 3. Retention and deletion jobs

- Migration [`packages/db/migrations/0016_compliance_privacy.sql`](../packages/db/migrations/0016_compliance_privacy.sql) adds `guest.legal_hold` (default false), `guest.legal_hold_reason`, `guest.legal_hold_at`, and `guest_tenant_legal_hold_idx` (67 tables through `0016`; no new table).
- `ComplianceModule` (`apps/api/src/compliance/`) exposes:
  - `GET /v1/tenants/:tenantId/compliance` - tenant-scoped compliance status (signed PIA, Privacy Officer, notice version, retention policy/schedule, subprocessors, tip policy, guest data counts, expired exports, last run, `canRunRetention`). Requires venue/tenant auth + `view_audit_log` read (owner/manager/accountant); cross-tenant forbidden.
  - `POST /v1/tenants/:tenantId/compliance/retention/run` - requires `export_anonymize_guest_data` (owner/manager). Body `{ dryRun?: boolean, asOf?: ISO datetime }`. Serialized with `pg_advisory_xact_lock`; dry-run reports counts without mutation.
- Retention logic in `@vif/domain/compliance` (`evaluateGuestRetention`, `subtractUtcMonths` UTC month-end safe):
  - **Legal hold** always wins (including over deletion request) - skipped, counted `skippedLegalHold`; manual anonymization returns `409 legal_hold`.
  - **Deletion request** (`guest.deletion_requested_at`) anonymized immediately once no open reservation/session/waitlist activity remains (`reason=deletion_requested`); while open activity exists it is skipped (`open_activity`) and processed on a later run.
  - **Inactive 24 months** based on latest reservation start, table-session open, waitlist creation, or guest creation (`<= asOf - 24 months`) - anonymized with `reason=inactive_24_months` unless held/open.
  - Active/recent profiles untouched.
  - **Expired exports** (`guest_export.expires_at <= asOf`) purged.
  - **Preserved records:** fiscal documents, payments, closed checks, sessions, reservations (without notes), and audit history are never deleted by the job; anonymization mirrors the manual flow (replace name with `Invité anonymisé`, clear phone/email/notes/VIP, remove tags/allergies/consents/exports, redact notification payloads, clear reservation notes, clear legal hold/deletion flags, preserve aggregates). `guest.anonymized` audit includes `source=retention_job|retention_scheduler`, `reason`, `retentionRunId`, preserved counts; `compliance.retention_run` summary is PII-free. Idempotent on repeat runs.
- **Scheduled job:** `ComplianceService.onModuleInit` runs `runScheduledRetention()` every `COMPLIANCE_RETENTION_INTERVAL_HOURS` (default 24; `0` disables; skipped when `NODE_ENV=test`), iterating tenants with system actor `null` and auditing `scheduled: true`. Manual runs remain available immediately.
- **Legal hold API/UI:** `POST /v1/venues/:venueId/guests/:id/legal-hold` (`{ held, reason? }`, privacy permission; audited `guest.legal_hold_changed`; proxied by Next) plus guest profile banner (`guest-legal-hold`) and disabled anonymize button while held.
- **Manager UI:** `/settings` adds `CompliancePanel` (PIA signed/privacy officer/notice link, retention schedule, guest data counts, last retention run, run-with-confirmation dialog and notices, subprocessors/DPA register, consent/tip/allergen/French-audit summaries). Next proxies: `GET/POST /api/tenants/[tenantId]/compliance[/retention/run]`.

### 4. Records retention schedule

| Record | Policy | Implementation / evidence |
| --- | --- | --- |
| Fiscal records | 6 years | `fiscal_document`/`daily_close` immutable, untouched by retention job; integration test asserts preservation |
| Guest data | 24 months after last activity unless legal hold/deletion | `RETENTION_POLICY.guestInactiveMonths = 24`, `evaluateGuestRetention` + `ComplianceService` job; integration test |
| Audit logs | 24 months minimum | Append-only `audit_event` (never deleted by job; tested grants in security suite) |
| Payment references | 7 years | `payment`/payment refs preserved; no card data; integration test |
| Backups | 35 days PITR; 12-month monthly archives | Documented in PIA/DPA/runbook targets; restore drill in STEP-032 |
| Guest exports | 15-minute signed URLs; expired rows purged | `guest_export.expires_at`; retention job deletes expired rows |

### 5. French UI audit (Bill 96)

- `docs/french-audit.md` records the audit method, 13 critical flows table, findings/resolutions, manual checklist, and `PASS` sign-off for the pilot. `scripts/french-audit.mjs` runs in `pnpm test:compliance`: verifies FR/EN key parity/non-empty values, `defaultLocale`/`htmlLang` `fr-CA`, critical keys and localization markers/disclaimer hooks in critical UI files. Existing smoke tests reject missing keys/hard-coded JSX copy. Remaining counsel review of legal contracts is tracked separately.
- Public `/privacy` and `/book`/`/qr` default to French with in-place FR/EN toggle; KDS/tablet/web default to French (`fr-CA`) per shared i18n package.

### 6. Allergen disclaimers

- Visible disclaimer copy FR/EN on: public QR menu top/item/print (`qr-disclaimer`), menu allergen matrix/print sheet (`matrixDisclaimer`), public booking allergen selector (`booking-allergen-disclaimer`), KDS pass footer (`kds-allergen-disclaimer`), tablet ordering cart (`ordering-allergen-disclaimer`), privacy notice allergen section. Disclaimers state information is a guide and guests must inform staff; 14 priority allergens plus custom entries and `varies` ("ask your server") remain supported.

### 7. Tip rules

- Existing pre-tax neutral tip implementation verified under compliance:
  - `COMPLIANCE_TIP_POLICY` matches `TIP_PRESET_BPS` `[1500, 1800, 2000]` (15/18/20%), equal weight, **none preselected**, basis `pre_tax_subtotal` (excludes taxes), custom tip always visible/live percentage.
  - Service charge (mandatory 18% for parties of 8+) is disclosed before booking and on check, treated as a tip, and not taxed; card fees are not deducted from tips; employees' pooling is employee-led (product policy).
  - Tests: `packages/domain/src/payments.test.ts`, `apps/tablet/src/features/payments/model.test.ts`, `packages/domain/src/compliance.test.ts`, `packages/domain/src/checks.test.ts`, existing payment E2E (`pay-split`).

## Acceptance mapping

| Criterion | Evidence |
| --- | --- |
| PIA completed and signed | `docs/pia.md` (all 10 PLAN §7.12 items checked, data map, assessments, sign-off block signed by Privacy Officer 2026-12-31); `docs/dpa.md`; `COMPLIANCE_PIA.status = signed`; `GET /tenants/:id/compliance` test; `scripts/compliance-audit.mjs` checks signed doc/checklist. |
| Consent UI and log work | Manager guest CRM consent switches/log (`guest-consents`, `consent-log-entry`) with append-only `guest_consent`; public booking express marketing/reminder checkboxes storing `guest_consent` rows (`source=public_booking`); withdrawal audited (`guest.consent_updated`) and blocks marketing; `/privacy` notice; integration compliance test + existing guest/notifications tests. |
| Retention/deletion jobs run | `ComplianceService` manual (`POST .../retention/run`) and scheduled (`onModuleInit`) job; legal-hold skip, deletion-request processing after open activity, 24-month inactive anonymization, expired export purge, fiscal/payment/audit preservation, dry-run, idempotency; `tests/integration/compliance.test.mjs` 4 tests; migration 0016 legal hold fields. |
| French UI audit passes critical paths | `docs/french-audit.md` PASS report; `scripts/french-audit.mjs` (catalog parity, `fr-CA` defaults, critical keys/flows, UI markers) in `test:compliance`; smoke tests for key resolution/no hard-coded JSX; E2E regressions. |
| Allergen disclaimer visible | FR/EN disclaimers in QR menu/item sheet/print, menu matrix, public booking, KDS footer, tablet cart, privacy notice; `booking-allergen-disclaimer`/`kds-allergen-disclaimer`/`ordering-allergen-disclaimer` markers checked by `scripts/french-audit.mjs`; existing menu/QR/KDS tests + `menu.test.ts`. |
| Tip presets pre-tax and neutral | `COMPLIANCE_TIP_POLICY` + `payments.ts` (`preTaxSubtotalCents`, `tipPresetOptions`, `TIP_PRESET_BPS`), tablet `PaymentSheet` (`tipBasis`, no default selection), domain/tablet/compliance tests and `pay-split` E2E. |

## Verification

```bash
pnpm test:compliance
pnpm test:e2e -- compliance
# manual checklist review:
# - docs/pia.md §11 (all items checked + signed by Privacy Officer)
# - docs/dpa.md §2 subprocessor register/DPA status
# - docs/french-audit.md critical-path table + manual checklist
```

`pnpm test:compliance` runs: `pnpm build`; unit tests `compliance.test.ts` (4), `guests.test.ts`, `payments.test.ts`, `menu.test.ts`, `notifications.test.ts`, web `compliance/model.test.ts` (2); integration `tests/integration/compliance.test.mjs` (4 API tests: status/PIA/RBAC/tenant isolation, public marketing consent + CRM withdrawal audit, retention dry/actual/legal hold/deletion/fiscal preservation/expired exports/idempotency, scheduled job); `node scripts/compliance-audit.mjs` (PIA/DPA/French-audit docs + manual checklist contracts); and `node scripts/french-audit.mjs` (critical paths/localization). E2E `tests/e2e/compliance.spec.ts` (1 browser test) covers the public `/privacy` notice in FR default/EN toggle at 390 px and the settings `CompliancePanel` retention confirmation/anonymization flow.

Full gates expected: `pnpm test`, `pnpm test:db`, `pnpm lint`, `pnpm typecheck`, `pnpm build`, fresh `pnpm db:reset` (migration 0016) + idempotent `db:migrate`/`db:seed`. No live vendor calls; no card data.
