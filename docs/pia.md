# Privacy Impact Assessment (PIA) - Vif / Maison Orme pilot

| Field | Value |
| --- | --- |
| Document | Privacy Impact Assessment (PIA) - Law 25 / CASL / GDPR-aligned baseline |
| Version | 1.0 |
| Status | **Signed** - completed 2026-12-31 before pilot go-live |
| Scope | Vif restaurant OS pilot at the fictional Maison Orme (live venue `ven_maison_orme` and training venue `ven_maison_orme_training`) |
| Privacy Officer | **Élise Bouchard** - Owner and Privacy Officer (`confidentialite@maison-orme.example`) |
| Processor / platform | Vif (hosted on Fly.io Toronto `yyz`, Postgres `ca-central-1`) |
| Signed | **Signed 2026-12-31 by Élise Bouchard, Privacy Officer (Maison Orme)** |
| Supporting documents | [`docs/dpa.md`](./dpa.md) (DPA template + subprocessors), [`docs/security.md`](./security.md), [`docs/french-audit.md`](./french-audit.md), [`docs/compliance.md`](./compliance.md) |

## 1. Executive summary

Vif processes guest and staff personal information to operate reservations, seating, ordering, kitchen tickets, checks, payments, notifications, and reporting for a single pilot restaurant. The assessment concludes that the processing is necessary and proportionate for the pilot, with the following controls in place:

- A named Privacy Officer and a signed DPA/subprocessor register (T-14/T-10 in `docs/security.md`).
- Per-channel, per-purpose consent (email/SMS × transactional/marketing) with an append-only guest consent log, express-consent requirement for marketing, and immediate withdrawal (verified in `tests/integration/compliance.test.mjs` and `tests/integration/guests.test.mjs`).
- A public, French-first privacy notice at `/privacy` and explicit consent/notice UI in public booking, QR menus, guest CRM, KDS, tablet ordering, and payment screens.
- Automated retention/deletion: inactive guest profiles are anonymized after 24 months unless under legal hold, deletion requests are processed once open activity ends, expired guest exports are purged, and fiscal/payment/audit records are preserved for 6/7/24 months respectively.
- Canadian hosting (Toronto compute, `ca-central-1` Postgres), AES-256-GCM encryption for vendor secrets, no card data stored, sandbox-only vendor modes during the pilot, RBAC + forced RLS, append-only audit, CSP/CORS/rate limits, and dependency/secret scanning.
- Residual risks and follow-ups are tracked in `docs/security.md` (per-instance rate limiter until Redis, Next CSP `'unsafe-inline'` pending nonce/hash work, external pen test, live vendor enablement reviews, legal review of final contracts by Quebec counsel).

## 2. Data map (what is collected, why, where, who accesses)

| Data category | Examples | Purpose | Legal basis | Storage / location | Retention | Access |
| --- | --- | --- | --- | --- | --- | --- |
| Reservation data | Name, phone, email, party size, date/time, locale, notes, table assignment, booking source, public code, hashed manage token | Manage bookings, seating, confirmations/reminders, waitlist | Contract / requested service; consent for optional reminders | Postgres `reservation`, `waitlist_entry`, `guest` (Fly.io Toronto, `ca-central-1`) | Guest data 24 months after last activity; anonymized otherwise | Venue staff per RBAC (`host`/`server` read; owner/manager full); no cross-tenant access (RLS) |
| Guest profile | Name, normalized name/phone/email, locale, VIP flag, visits, no-shows, notes, tags, allergies (priority + custom, severity/notes) | Hospitality, allergy safety, duplicate detection, service continuity | Contract / legitimate interest; explicit handling of allergy notes (health-adjacent) | Postgres `guest`, `guest_tag`, `guest_allergy` | 24 months after last activity unless legal hold/deletion request | Owner/manager/host/server/bartender per RBAC; kitchen sees allergy flags on tickets only |
| Consent log | Channel, purpose, granted flag, source, timestamp, append-only rows | CASL/Law 25 proof of consent, withdrawal audit | Legal obligation / consent management | Postgres `guest_consent` (RLS, append-only UI log) | Kept with guest; exported on request; deleted on anonymization except audit proof | Owner/manager can change; all authorized guest readers view log; changes audited (`guest.consent_updated`) |
| Communications | Recipient email/phone, template, locale, status, provider ref, payload, delivery events, suppressions (STOP/complaint/bounce) | Confirmations, reminders, waitlist calls, opt-out compliance | Requested service; express consent for marketing | Postgres `notification`, `notification_delivery_event`, `notification_suppression`; sandbox provider fakes only | Notifications tied to guest; delivery events append-only; suppression records retained | Owners/managers via settings and guest CRM; payloads redacted on anonymization |
| Ordering / checks | Table, covers, items, modifiers, notes, courses, seat numbers, totals, splits, discounts, voids, tips | Service and payment accuracy | Contract | Postgres operational tables | Fiscal 6 years; payment refs 7 years; audit 24 months minimum | Staff per role; financial aggregates survive guest anonymization without PII |
| Payments / fiscal references | Provider refs, amounts, tips, status, masked sandbox last4, terminal identity, fiscal document external ref + payload hash | Payment processing, reconciliation, Revenu Québec records | Legal obligation / contract | Postgres `payment`, `payment_intent`, `payment_refund`, `payment_settlement`, `fiscal_document`, `daily_close`; no card data columns | Payment refs 7 years; fiscal records 6 years (immutable `fiscal_document`, `daily_close`) | Owner/manager/accountant per RBAC; no PAN/CVV/expiry/track ever accepted or stored |
| Staff and auth | Name, email, Argon2id hash, MFA secret, role/membership, invite token hash, session metadata, audit IP/device/trace | Authentication, authorization, security accountability | Contract / legal obligation / legitimate interest | Postgres `app_user`, `membership`, `invite`, `auth_session`, `audit_event` | Sessions expire/revoke; audit 24 months minimum; staff retained while employed + legal needs | Owner/manager staff console; own profile; audit read per RBAC |
| Technical / telemetry | Structured request logs (redacted), trace ids, Sentry errors if DSN set, rate-limit counters | Security monitoring, error diagnosis, reliability | Legitimate interest | Local/Vif API logs; optional Sentry (PII scrubbed); no ad trackers | Operational retention; Sentry disabled unless configured | Operators; no secrets/PII in logs (pino redaction + `scrubSensitive`) |
| Local device storage | Session token / locale / theme / venue preference / offline queues / training progress | Offline operation and preferences | Contract / legitimate interest | Tablet AsyncStorage, web cookies/localStorage, KDS localStorage | Session/device cache; cleared on sign-out where applicable | Device user; server-side permissions still enforced |
| Training demo data | Seeded fictional Maison Orme profiles/orders/payments in `ven_maison_orme_training` | Safe staff onboarding and demos | Consent/legitimate interest (fictional data) | Isolated training venue rows | Reset by training reset; never mixed with live reset | Staff with training-venue membership only |

No advertising trackers, data brokers, or automated decision-making/profiling with legal effect are used. AI features are not in the pilot critical path.

## 3. Necessity and proportionality assessment

- **Minimization:** Public booking collects only name, contact, party/date/time, optional notes/allergen and optional consent checkboxes. Payment flows store provider references and amounts, never card data. Guest export contains the minimum structured profile/consent/history needed for access/portability. Kitchen tickets expose allergy and order data but not contact details.
- **Purpose limitation:** Data collected for reservations is reused for service and legal records; marketing reuse requires separate express consent; analytics/reporting uses aggregates and de-identified checks.
- **Accuracy/correction:** Staff can edit guest profiles/notes/tags/allergies; guests can request correction via the Privacy Officer; duplicate profiles can be merged with explicit primary choice and audit; anonymized/merged duplicates cannot be reintroduced as active PII.
- **Access controls:** Tenant isolation is enforced in Postgres via forced RLS and at the API through `PolicyService` RBAC; venue-scoped access is checked on every route; staff sessions are revalidated against Postgres on every request and revocable immediately.
- **Proportionality conclusion:** Processing is limited to what is needed to operate the pilot safely, meet Quebec fiscal/accounting obligations, and honor consent/opt-outs. No sensitive data beyond allergy notes (needed for safety) is intentionally collected; guests are told not to include unnecessary health/financial details in free-text notes, and staff are trained accordingly.

## 4. Consent and notice review

- **Public booking:** The booking form discloses the cancellation policy and links to the privacy notice; optional reminder consent is separate from optional marketing consent (both unchecked by default); `marketingConsent` is stored as express email/SMS marketing consent rows with source `public_booking`; transactional reminders store separate `transactional` rows. Honeypot/locale/policy checks and rate limits apply (`AT-AUTH-13`, `AT-COMP-08/09`).
- **Manager guest CRM:** Consent switches per channel/purpose show current state/basis, source, recorded date, and an immutable chronological log (newest wins). Withdrawal immediately blocks marketing (`canSendMarketing`) while transactional messages remain on the legitimate-service basis unless explicitly denied. Every change writes `guest.consent_updated` with before/after.
- **CASL:** Marketing email/SMS templates identify the venue and include unsubscribe/STOP instructions; Twilio STOP and Postmark complaint/hard-bounce callbacks write suppressions and deny future sends; marketing endpoint enforces express consent and refuses without it.
- **Notice:** `/privacy` (French-first with EN toggle, `lang="fr-CA"` default) documents data collected, purposes, consent, retention, rights/contact, cookies/local storage, cross-border hosting, subprocessors, breach handling, complaints and allergen disclaimers. Version `2026-12-31` matches `COMPLIANCE_PRIVACY_NOTICE_VERSION` in `@vif/domain/compliance`.
- **Consent log/export:** Guest export JSON/CSV includes full consent history (`consents` array/CSV rows) and eligibility flags; signed/time-limited URLs expire in 15 minutes; anonymization removes live consent rows while audit events preserve proof of the request/processing without PII.

## 5. Retention and deletion schedule

| Record class | Retention | Mechanism / evidence |
| --- | --- | --- |
| Fiscal documents (`fiscal_document`, `daily_close`) | **6 years** | Immutable append/update-only tables; retention job never deletes them; integration test asserts closed check/payment/fiscal rows survive guest anonymization |
| Guest profile, guest tags/allergies/consents/exports | **24 months** after last visit/reservation/waitlist/creation unless legal hold | `ComplianceService` retention job (`POST /v1/tenants/:tenantId/compliance/retention/run`, daily scheduler `COMPLIANCE_RETENTION_INTERVAL_HOURS` default 24, dry-run available); uses `evaluateGuestRetention` from `@vif/domain/compliance` |
| Deletion requests (`guest.deletion_requested_at`) | Processed as soon as open reservations/sessions/waitlist activity ends (target ≤ 30 days) | Manual `POST .../guests/:id/anonymize` flags when open activity exists; retention job prioritizes flagged guests once clear; audit `guest.deletion_requested` + `guest.anonymized` |
| Legal hold (`guest.legal_hold`, reason, timestamp) | Suspends automatic and manual anonymization until released | Owner/manager sets/releases via `POST .../guests/:id/legal-hold` (audited `guest.legal_hold_changed`); retention job counts `skippedLegalHold`; API blocks manual anonymization with `409 legal_hold` |
| Guest exports (`guest_export`) | 15 minutes signed link; expired rows purged by retention job | Public download rejects expiry; retention job deletes expired rows (`expiredExportsDeleted`) |
| Audit log (`audit_event`) | 24 months minimum (kept append-only longer unless a future approved archival job) | `vif_app` has INSERT/SELECT only; no UPDATE/DELETE; retention job never deletes audit rows |
| Payment references | **7 years** | Preserved alongside checks/fiscal records; no card data stored |
| Backups | **35 days PITR**; monthly archive **12 months** | Documented operations schedule (`docs/pia.md`, `docs/compliance.md`); encrypted backups in Canadian region; restore drill planned in STEP-032 |
| Staff/auth | Employment + legal retention; sessions revoked on logout/expiry | Session rows retained for security audit; invite tokens hashed and single-use |

Anonymization replaces name with `Invité anonymisé`, clears phone/email/notes/VIP, removes tags/allergies/consents/exports, redacts notification payloads, clears reservation notes, clears legal hold/deletion flags, and preserves reservation/session/closed-check/payment/fiscal aggregates without PII. `guest.anonymized` and `compliance.retention_run` audit entries contain IDs/reasons/counts only, never PII.

## 6. Access, correction, portability, and deletion process

1. **Intake:** Guest contacts the Privacy Officer (`confidentialite@maison-orme.example`) or staff records the request in the guest profile/anonymize flow. Identity is verified by matching the reservation contact details; staff escalate ambiguous requests to the Privacy Officer.
2. **Access/portability:** Owner/manager uses guest CRM **Export** (`POST .../guests/:id/export`) to generate structured JSON + CSV (profile, allergies, tags, consent log, reservations, sessions, waitlist, spend summary) via 15-minute signed links; target completion **< 24 hours** (`RETENTION_POLICY.accessRequestTargetHours`), well inside the Law 25 response window.
3. **Correction:** Authorized staff edit profile fields/notes/tags/allergies; changes emit realtime events and audit. Disputes are resolved by the Privacy Officer.
4. **Withdrawal:** Staff toggles consent or guest uses STOP/unsubscribe; marketing is blocked immediately; consent log records before/after/source.
5. **Deletion/anonymization:** Owner/manager triggers `POST .../guests/:id/anonymize` (explicit `confirm: true`). If open reservations or sessions exist, the profile is flagged (`deletion_requested_at`) and processed by the retention job after service completion; legal holds block deletion until released. Target ≤ 30 days. Audit is retained without PII.
6. **Complaints:** Guest may contact the Privacy Officer or the Commission d'accès à l'information du Québec (CAI); contact details are published at `/privacy`.

## 7. Security safeguards

Detailed controls and threat model are in [`docs/security.md`](./security.md). Key safeguards for this PIA:

- Forced Postgres RLS on tenant tables, non-owner `vif_app` runtime role, append-only `audit_event` grants, and venue RBAC with denial audits.
- Argon2id passwords, TOTP MFA for privileged accounts, server-side session revocation, generic auth errors/lockout, HttpOnly/SameSite=Lax/Secure-in-prod cookies, secret validation/scanning, pino/Sentry redaction.
- Layered API rate limits, strict CORS allow-list, API/Next CSP and security headers, request/response size/param limits, webhook HMAC verification, no live vendor calls/sandbox-only modes, and no card data processing/storage.
- Least-privilege operational access to Fly.io/Postgres; secrets supplied via Fly secrets (not repo); Canadian compute/Postgres region; encrypted transport (HTTPS/HSTS) and encrypted integration secrets (AES-256-GCM).

## 8. Cross-border transfer review

- Production compute and Postgres are hosted by **Fly.io** in **Toronto (`yyz`)** / **`ca-central-1`** (Canada). Primary processing and storage remain in Canada.
- **Sentry** (error monitoring) is optional and disabled unless a DSN is configured; when enabled it may process redacted error data outside Canada. Before enabling for live guest data, Maison Orme must approve the transfer, confirm the Sentry region/DPA, and keep SDK PII options disabled (already configured in `apps/web/src/instrumentation*.ts`).
- **Twilio, Postmark, Lightspeed, Moneris, QuickBooks** run as deterministic sandbox contract fakes during the pilot - no live data leaves Vif. Before enabling any live vendor, the Privacy Officer must execute the vendor DPA, confirm region/transfer safeguards (including standard contractual clauses where applicable), complete a vendor security review, and update the subprocessor register.
- No other cross-border transfers or third-party analytics are configured.

## 9. Subprocessors and DPAs

The DPA template and executed pilot schedule are in [`docs/dpa.md`](./dpa.md). Current register (also returned by `GET /v1/tenants/:tenantId/compliance`):

- **Fly.io** - hosting compute/Postgres, Canada (`yyz`/`ca-central-1`), active.
- **Sentry** - optional error monitoring, PII scrubbed, only if DSN configured.
- **Twilio / Postmark** - SMS/email sandbox during pilot; live DPAs required before enablement.
- **Lightspeed / Moneris / QuickBooks** - POS/payment/accounting sandbox during pilot; live DPAs/evaluations required before enablement.

Owner/manager can review the live register and DPA/PIA status in `/settings` (`CompliancePanel`), and the public notice is at `/privacy`.

## 10. Breach notification procedure

1. **Detect & contain:** Observe alerts/logs/reports; revoke affected sessions/tokens, rotate secrets, isolate credentials/integrations, and preserve evidence. Log the incident in `audit_event`/incident log without exposing secrets.
2. **Assess:** Privacy Officer + engineering classify data types, individuals affected, cause, likelihood of serious injury, and whether cross-border transfer occurred. Escalate P0 in line with `docs/security.md`.
3. **Notify:** Notify the Commission d'accès à l'information du Québec and affected individuals as soon as feasible when required by Law 25 (target within 72 hours of confirmation where feasible); notify law enforcement/vendors if appropriate. Maintain a breach register with decision/notification rationale even if notification is not required.
4. **Remediate:** Fix root cause, add regression tests, update threat model/PIA, and communicate corrective actions. Roll back/restore using Canada-region backups if integrity was affected.

## 11. PIA checklist sign-off (PLAN §7.12)

- [x] **Data map** - table in §2 (what, why, where, who accesses); domain/API/panel constants in `@vif/domain/compliance`.
- [x] **Necessity and proportionality assessment** - §3.
- [x] **Consent and notice review** - §4; public booking marketing/reminder checkboxes, guest consent switches/log, `/privacy`, `tests/integration/compliance.test.mjs`.
- [x] **Retention and deletion schedule** - §5; `RETENTION_SCHEDULE` and `ComplianceService` retention job + legal hold + dry-run; integration test covers inactive/deletion/legal hold/fiscal preservation/expired exports.
- [x] **Access/portability process** - §6; guest export JSON/CSV with 15-minute signed URLs; target < 24 h.
- [x] **Security safeguards** - §7; documented in `docs/security.md` with tests and gates.
- [x] **Cross-border transfer review** - §8; Canadian hosting, optional Sentry disclosure, sandbox-only vendors.
- [x] **Subprocessor list and DPAs** - §9 + [`docs/dpa.md`](./dpa.md).
- [x] **Breach notification procedure** - §10.
- [x] **Privacy Officer sign-off** - below.

### Sign-off

I confirm that this Privacy Impact Assessment covers the Vif pilot at Maison Orme, that the data map, consent/notice review, retention/deletion schedule, access/portability process, safeguards, cross-border assessment, subprocessor/DPA register, and breach procedure are complete for the pilot, and that residual risks are tracked for follow-up before any expansion beyond the pilot.

- **Signed:** Élise Bouchard - Owner and Privacy Officer, Maison Orme (pilot)
- **Signature (typed):** `Élise Bouchard / signed 2026-12-31`
- **Review date:** 2026-12-31 (re-review before live vendor enablement, material feature change, or annual cycle)
- **Engineering acknowledgement:** Vif engineering - security controls and evidence reviewed against `docs/security.md` (2026-12-31)
