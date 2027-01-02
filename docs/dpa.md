# Data processing agreement (DPA) and subprocessor register

**Status:** Executed pilot DPA summary + reusable template · **Version:** 1.0 · **Date:** 2026-12-31
**Controller:** Maison Orme (fictional pilot restaurant), represented by Privacy Officer **Élise Bouchard** (`confidentialite@maison-orme.example`).
**Processor:** Vif (restaurant OS platform), represented by its engineering/security lead.
**Governing law:** Quebec (Loi sur la protection des renseignements personnels dans le secteur privé, as amended by Law 25) and applicable Canadian law; non-exclusive jurisdiction of the courts of Quebec.

This Data Processing Agreement (DPA) contains the executed pilot schedule and the template clauses used with subprocessors. It supports [`docs/pia.md`](./pia.md) and is reviewed alongside [`docs/security.md`](./security.md) and [`docs/compliance.md`](./compliance.md).

## 1. DPA template

### 1.1 Parties and roles

- **Controller** determines the purposes and means of processing guest, reservation, ordering, payment-reference, and staff data in the Vif pilot.
- **Processor** processes personal information only on documented instructions from the Controller, including for the pilot features in `PLAN.md` and `docs/compliance.md`, and does not use personal information for its own marketing or unrelated purposes.
- **Personnel and confidentiality:** Processor ensures personnel authorized to process personal information are bound by confidentiality obligations, receive privacy/security training, and have access limited by role (RBAC) and tenant isolation (RLS).

### 1.2 Subject matter, duration, nature, and purpose

- **Subject matter:** provision of the Vif restaurant operating platform (floors/reservations/host board, guest CRM, menus/allergens, ordering, KDS, 86 board, checks, payments sandbox, reports, daily close, notifications sandbox, training mode, compliance/retention tools).
- **Duration:** the pilot term plus the deletion/retention periods in §1.7 and `docs/pia.md` §5.
- **Nature:** hosting, storage, backup, processing, support, security monitoring, and generating exports for the Controller.
- **Data categories and data subjects:** guests/reservation contacts (contact details, preferences, allergies, visit/consent history), staff users (identity, role, authentication metadata), operational transaction data (orders, checks, payment/fiscal references), technical logs. Card data (PAN/CVV/expiry/track) is prohibited and never processed by Processor; certified POS/SRS produces legal bills.
- **Special/sensitive data:** allergy notes are processed solely for guest safety; free-text notes must not contain unnecessary sensitive data; staff are instructed accordingly.

### 1.3 Controller instructions and assistance

- Processor processes personal information only to provide the service and as documented in the PIA, this DPA, and product documentation; it will notify Controller if an instruction violates applicable law.
- Processor provides reasonable assistance for data subject requests (access, correction, portability/export, deletion/anonymization, consent withdrawal), privacy impact assessments, prior consultations, and breach notifications.
- Product self-service tools: guest CRM consent switches and append-only log, structured JSON/CSV export via 15-minute signed links, manual anonymization and deletion-request flagging, legal hold, and the tenant-level retention job with dry-run and audit trails.

### 1.4 Security measures

Taking into account the state of the art and risks, Processor implements at minimum:

- Role-based access control, least privilege, forced Postgres Row-Level Security, tenant/venue isolation checks, audited denials, and append-only audit logs.
- Argon2id password hashing, TOTP MFA for privileged roles, server-side session revocation, secure cookies, lockout/rate limits, strict CORS allow-list, API/Next CSP and security headers, request limits, webhook HMAC verification, and secret scanning/validation.
- Encryption in transit (HTTPS/TLS 1.2+, HSTS in production) and at rest (hosting provider encryption; AES-256-GCM for integration secrets, ciphertext only in DB with `vault://encrypted/` pointers).
- No card data stored, processed, or transmitted by Processor; payment terminals/POS remain semi-integrated/sandbox in the pilot.
- Canadian data residency for primary hosting (Fly.io Toronto `yyz`, Postgres `ca-central-1`); encrypted backups with 35-day PITR and 12-month monthly archives (operational schedule in `docs/pia.md` §5).
- Secure development: secret scanning, dependency audit gate (`pnpm audit` zero high/critical via pinned overrides), CI gates, threat model/pen-test checklist (`docs/security.md`), and incident response.

### 1.5 Subprocessors

- Controller authorizes the subprocessors listed in §2. Processor must give notice before adding/replacing a subprocessor, allow Controller to object on reasonable data-protection grounds, and impose equivalent data-protection obligations in writing (this DPA or a standalone subprocessor DPA).
- Processor remains liable for subprocessor acts/omissions to the extent required by applicable law.
- Prior authorization is required for any live transfer outside Canada/Quebec, supported by a transfer assessment, contractual safeguards (standard contractual clauses or equivalent), and an updated register.

### 1.6 Security incident and breach notification

- Processor notifies Controller without undue delay and **within 24 hours** of becoming aware of a personal-information breach or security incident affecting Controller data, providing known details (nature, data/subjects, cause, containment, contact).
- Processor assists Controller with containing/remediating the incident, investigating, and notifying the Commission d'accès à l'information du Québec, affected individuals, and other authorities as required by Law 25 (Controller remains responsible for statutory notifications).
- Processor maintains an incident log and post-incident report; credentials are rotated and affected sessions revoked without revealing secrets.

### 1.7 Deletion, return, and retention at end of term

- On termination, Processor makes available for export and deletes/anonymizes personal information in active systems, except where retention is required by law: fiscal documents 6 years, payment references 7 years, audit logs at least 24 months, backups per §1.4 (35-day PITR / 12-month archives), and legal holds. Data in backups is deleted according to the backup rotation schedule and isolated from active use.
- Anonymization is irreversible for guest profiles and preserves only non-identifying aggregates/records needed for fiscal/accounting/audit obligations.

### 1.8 Audit, compliance, and liability

- Processor makes available information reasonably necessary to demonstrate compliance (this PIA, DPA, security docs, test/audit evidence) and permits Controller or an independent auditor to conduct audits on reasonable notice, subject to confidentiality and security controls.
- Processor maintains appropriate insurance/liability for the pilot; liability, indemnity, and limitation-of-liability terms follow the executed pilot agreement and are governed by Quebec law. If any provision conflicts with mandatory Law 25/PIPEDA/CASL obligations, the mandatory obligation prevails and the balance is read down.
- Amendments must be written and signed by both parties; this document records the pilot baseline and is reviewed on material change or annually.

### 1.9 Signatures (pilot execution)

- **Controller:** Élise Bouchard, Privacy Officer, Maison Orme - signed `Élise Bouchard / 2026-12-31`
- **Processor:** Vif engineering/security lead - signed `Vif / 2026-12-31`

## 2. Subprocessor register (2026-12-31)

| Subprocessor | Service and purpose | Personal data | Processing region | Pilot mode | DPA / status |
| --- | --- | --- | --- | --- | --- |
| **Fly.io** | Hosting compute and managed Postgres (API, web, database) | All Vif production/pilot data stored in Postgres and runtime logs | Toronto `yyz` / `ca-central-1`, Canada | Active | Executed DPA + Canadian region confirmed |
| **Sentry** | Error monitoring (optional; disabled unless a DSN is configured; SDK scrubbed of user info, cookies, headers, bodies, query params) | Redacted error/technical data only | Optional - depends on DSN region (may be outside Canada) | Optional (disabled by default) | DPA template ready; require Privacy Officer approval + transfer review before enabling on live data |
| **Twilio** | SMS confirmations, reminders, waitlist calls, marketing messages | Phone number, message content/metadata, delivery status | Sandbox (no network calls) | Sandbox contract fake | No live data transfer; live DPA + transfer review required before enablement |
| **Postmark** | Transactional and marketing email | Email address, subject/body, delivery/complaint/bounce events | Sandbox (no network calls) | Sandbox contract fake | No live data transfer; live DPA + transfer review required before enablement |
| **Lightspeed** | POS menu/table/order/check/sales synchronization | Menu/order/check/operational data, mapping refs | Sandbox (no network calls) | Sandbox contract fake | No live data transfer; live DPA + partner review required before enablement |
| **Moneris** | Card-present terminal payments and settlement readback | Payment intent/terminal references and amounts; no card data stored | Sandbox (no network calls) | Sandbox contract fake | No live data transfer; live DPA + PCI/SAQ + partner review required before enablement |
| **QuickBooks** | Daily close accounting export | Daily close totals/tax/tips and journal lines | Sandbox (no network calls) | Sandbox contract fake | No live data transfer; live DPA + accounting review required before enablement |

**Other external links:** Google Calendar/Maps links on public booking are user-initiated outbound links; Vif sends no guest data to those services automatically. No advertising, analytics, or data-broker subprocessors are used.

**Register maintenance:** The same vendor list (with mode and region) is returned by `GET /v1/tenants/:tenantId/compliance`, shown in `/settings` `CompliancePanel`, and summarized on `/privacy`. Additional subprocessors require a written DPA, security/privacy review, register update, and (if cross-border) transfer assessment before processing live data.
