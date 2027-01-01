# QuickBooks and daily close (STEP-026)

**Step:** `STEP-026 - QuickBooks and daily close` · **Scope:** cash count, card batch readback, tips, tax, sales, refunds, variance, close period, QuickBooks export, audit.

STEP-026 adds the end-of-day close described in `PLAN.md` §3.9 and the QuickBooks daily export (`AT-INT-11`). A closed service day is an immutable snapshot of the venue's sales, taxes, tips, payments, refunds, cash count, card batch readback, and variance; it is audited, cannot be changed without an owner reopening it with manager approval, and is exported to QuickBooks through a deterministic sandbox adapter.

## Migration `0014_daily_close_quickbooks.sql`

Adds `daily_close` (64 tables through `0014`) with forced tenant RLS, `vif_app` `SELECT/INSERT/UPDATE` grants (no `DELETE`), and a `BEFORE UPDATE` trigger that makes snapshots immutable:

- One active `closed` row per venue/business date (`daily_close_one_active_idx`), unique `(venue_id, business_date, revision)` for revision history.
- Snapshot columns: `snapshot` JSONB + `snapshot_hash`, cash/card expected/batch/count/variance cents, `total_variance_cents`, `variance_reason`, `notes`, `closed_by`/`closed_at`, `reopened_by`/`reopened_at`/`reopen_reason`/`reopen_approval_id`.
- Constraint checks enforce `status in ('closed','reopened')`, revision > 0, non-negative expected/counted/batch amounts, and reopen fields present only on reopened rows.
- `vif_daily_close_immutable()` rejects any update that is not `closed -> reopened`, rejects updates to reopened rows, and rejects changes to snapshot/hash/totals/reason/notes/closed metadata. Reopening only flips lifecycle fields; a later close inserts the next revision with a fresh snapshot/hash.
- QuickBooks exports reuse the existing `integration_connection`, `integration_oauth_token`, and `integration_job` tables (`provider='quickbooks'`, `job_type='daily_close_export'`); no extra table is needed. The Maison Orme seed already seeds the connected `quickbooks` integration connection.

## Domain rules (`packages/domain/src/close.ts`)

Pure, browser-safe helpers shared by the API, QuickBooks sandbox, and tests:

- `closePaymentKind(provider)`: `cash` is cash; every other provider (`moneris`, `moneris_manual`, card) is card.
- `buildClosePayments(lines)`: per-provider lines plus cash/card/total groups, `total = amountCents + tipsCents`.
- `buildCloseSnapshot(input)`:
  - `expectedCashCents = cash payments (amount + tips) − cash refunds (amount + tips)`;
  - `expectedCardCents = card payments (amount + tips) − card refunds (amount + tips)`;
  - `cashVarianceCents = countedCash − expectedCash`; `cardVarianceCents = cardBatch − expectedCard`; `totalVarianceCents = cash + card`;
  - `buildQuickBooksCloseExport({ closeId, revision, currency, generatedAt, snapshot })` returns exact `totals` (`netSales`, `gst`, `qst`, `tax`, `tips`, `serviceCharge`, `totalSales`, `payments`, `refunds`, `cashExpected`, `cardExpected`, `variance`) and the full snapshot; `quickBooksCloseJournalLines(totals)` builds Cash/Card debits and Sales/GST/QST/Service charge/Tips credits.
- `computeCloseVariance(...)`, `isCloseVarianceExplained(variance, reason)`, `normalizeVarianceReason(...)`: any non-zero cash or card variance requires a reason of at least 3 characters (`CLOSE_MIN_VARIANCE_REASON_LENGTH`); a zero variance closes without one.

## API (`apps/api/src/close/`)

All routes require auth, venue access, and tenant RLS. Reads use `close_service_day` with `{ readOnly: true }` (owner, manager, accountant); closing requires `close_service_day` (owner/manager); reopening requires `reopen_service_day` (owner only per the RBAC matrix) plus a manager approval token; QuickBooks export requires `export_reports` (owner/manager/accountant); QuickBooks connect/disconnect requires `manage_integrations` (owner/manager).

| Method | Route                                                      | Purpose                                                          |
| ------ | ---------------------------------------------------------- | ---------------------------------------------------------------- |
| GET    | `/v1/venues/:venueId/close?date=YYYY-MM-DD`                | Close state, live daily summary, current snapshot, history, QB   |
| POST   | `/v1/venues/:venueId/close`                                | Close the service day (`cashCountedCents`, optional `cardBatchCents`, `varianceReason`, `notes`) |
| POST   | `/v1/venues/:venueId/close/reopen`                         | Owner-only reopen with `{ date, reason, approvalId }`            |
| POST   | `/v1/venues/:venueId/close/:closeId/export`                | Trigger/retry QuickBooks export for a closed revision            |
| GET    | `/v1/venues/:venueId/integrations/quickbooks/status`       | QuickBooks connection, token, job counts, recent exports         |
| POST   | `/v1/venues/:venueId/integrations/quickbooks/connect`      | Sandbox connect (encrypted token at rest)                        |
| POST   | `/v1/venues/:venueId/integrations/quickbooks/disconnect`   | Best-effort revoke + local token deletion                        |

**Daily summary matches reports.** The close summary runs the same 04:00-to-04:00 venue-timezone closed-session/closed-check query as the STEP-025 `sales` report (sessions, covers, checks, subtotal, discounts, net sales, GST, QST, tax, service charge, tips, total), so the close snapshot reconciles to the daily report within the cent (`AT-REP-01`/`AT-INT-11`). Taxes are shown separately (`gstCents`, `qstCents`, `taxCents`), tips are a separate figure and excluded from net sales and taxable base, and refunds are attributed to the original service day by joining `payment_refund -> payment -> check -> order -> table_session.opened_at` and subtracted from expected cash/card totals.

**Card batch readback.** If a Moneris `payment_settlement` row exists for the business date, its `remote_net_cents + remote_tips_cents` is the default card batch (`cardBatchSource: "settlement"`, with `batchRef`); otherwise the local card payment total is used (`"local"`). An explicit `cardBatchCents` in the close body records a manual readback (`"manual"`).

**Close rules.**
- `date` defaults to today's service date when it has sessions or an existing close, else the latest service day with a closed session.
- If `cashVarianceCents`, `cardVarianceCents`, or `totalVarianceCents` is non-zero and the trimmed reason is under 3 characters, close returns `409 conflict` with `errors[0].code = "variance_explained_required"` and nothing is written.
- Closing an already-closed date returns `409` (`already_closed`); a reopen followed by a close creates revision `latest + 1`.
- Close inserts the snapshot, computes a SHA-256 hash of the canonical snapshot, creates a `quickbooks` `integration_job` (`daily_close_export`), processes it immediately through the sandbox, and audits `close.completed` plus QuickBooks audit events. A QuickBooks failure does not roll back the closure: the job records `failed`/`dlq` with `last_error`, the connection becomes `reauth_required` on auth errors, and the owner can reconnect and retry via `POST /close/:closeId/export`.

**Reopen with manager approval.** `POST /close/reopen` requires the owner role, a reason (3+ chars), and a single-use `approvalId` created with `POST /v1/venues/:venueId/approvals` (`purpose: "reopen_service_day"`, manager PIN verified against `approval_pin_hash`, expires in 5 minutes). The service locks the `approval` row (`for update`), verifies venue/purpose/requester/unconsumed/active/approver, consumes it (`consumed_at`), updates the close row to `status='reopened'` with reopener/reason/approval id, and appends `close.reopened` with before/after snapshot summaries. The trigger blocks snapshot changes and re-updating a reopened row; a new close creates the next revision while the old snapshot remains in `recentCloses`.

**QuickBooks sandbox (`packages/integrations/src/quickbooks-sandbox.ts`).** No live QuickBooks calls are made in tests or local runs. `QuickBooksSandboxClient` never calls QuickBooks: deterministic `qbo_sbx_*` realm/access/refresh tokens, `exchangeAuthorizationCode` (code `denied` -> `QuickBooksAuthError`, `revoked-*` issues revoked tokens, `outage-*` token triggers `QuickBooksUnavailableError` on export), token refresh/revoke, and `exportDailyClose` returning deterministic `externalId`/`journalId`, totals, and journal lines; replaying the same close revision is idempotent (`idempotent: true`, same refs). Tokens are encrypted with AES-256-GCM in `integration_oauth_token` via the existing integration encryption key; the connection stores only `credentials_ref`. Jobs use the shared 6-attempt exponential backoff / DLQ policy (`integration.quickbooks.job_dlq`) and audits `integration.quickbooks.exported` / `export_failed` / `connected` / `disconnected`.

## Web workspace (`/close`)

`apps/web/src/app/(manager)/close/page.tsx` and `components/close/close-workspace.tsx` add a **Clôture** navigation entry:

- Sticky header (`Clôture de journée` / `End-of-day close`) with service date picker and refresh action.
- **Résumé quotidien**: long date, 04:00 boundary note, status pill (`Ouverte` / `Clôturée` / `Réouverte`), revision, KPI grid (Ventes nettes with checks/covers, TPS, TVQ separated, Pourboires, Rabais et comps, Total des additions), payments-by-method table (Comptant/Carte, payments, amount, tips, total), and a refunds line. Closed days display the immutable snapshot values, not live recalculated data.
- **Rapprochement**: expected cash and expected card (with Moneris settlement readback or local fallback), editable cash-counted and card-batch inputs (`Input` with decimal parsing in `features/close/model.ts`), one-tap "Utiliser le montant attendu", live cash/card/total variance, required variance reason when non-zero, optional notes, and a disabled-until-valid close action. Server errors map to localized variance/already-closed/generic messages.
- **Closed panel**: immutable snapshot banner with closed-at/by, snapshot hash prefix, counted vs expected cash/card, variance and explanation, notes, and owner-only reopen button. Reopen dialog collects a reason and 6-digit manager PIN, requests the `reopen_service_day` approval, then calls reopen; invalid PIN/locked/error messages are announced.
- **QuickBooks card**: sandbox badge, connection state (`Connecté` / `Déconnecté` / `Réautorisation requise`), realm/last sync, connect/disconnect controls for integration managers, export/retry action for `export_reports`, job status/attempts/refs/error/exported-at, exported totals, and journal lines table.
- **Historique**: recent close revisions with date jump links, revision, status, variance, and QuickBooks status.
- **States/accessibility**: server/accountant read-only (`permissionReadOnly`, inputs disabled, no close/reopen), host/server locked panel (`close-permission`), error panel with retry, offline read-only banner disabling date/actions, 44 px primary controls, 390/1024/1440 reflow without horizontal overflow, `aria-label`/`aria-labelledby` landmarks, role=status/alert notices, and delayed route loading skeleton. All copy is in the parity `close.*`/`nav.close` FR/EN catalogs with no hard-coded JSX. Next proxies cover close GET/POST, reopen, close export, approvals, and QuickBooks status/connect/disconnect.

## Acceptance mapping

| Criterion / ID                         | Evidence                                                                                                                                                                                                                                                                               |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Close blocks until variance explained  | Domain `isCloseVarianceExplained`/`computeCloseVariance`; API returns `409 variance_explained_required` when cash/card variance is non-zero without a 3+ char reason (integration test `blocks closure until variance is explained...`); e2e changing cash to 120.00 disables submit, shows `-7,23`, requires reason. |
| Export matches daily summary / AT-INT-11 | Integration test compares close snapshot sales/tax/tips/total to `/reports/sales` for the same service date and to the QuickBooks job `totals` for all 12 fields; e2e verifies exported totals (`155,00`, GST `7,75`, QST `15,47`, tips `28,00`, payments `206,22`) and line accounts (`GST collected`, `QST collected`, `Tips payable`). |
| Tips and tax separated                 | Snapshot has separate `gstCents`, `qstCents`, `taxCents`, `tipsCents`, `serviceChargeCents`, `netSalesCents`; daily report and QuickBooks totals keep the same separation; UI renders separate TPS/TVQ/Pourboires cards; e2e checks them.                                                |
| Close is audited and immutable         | `daily_close` no-delete grants + immutable trigger reject snapshot updates; API rejects duplicate close (`409 already_closed`); reopen preserves snapshot/hash; integration asserts audit `close.completed` with snapshot summary and DB trigger rejection; e2e closed state removes the form and shows hash. |
| Re-open requires manager approval      | Reopen policy `reopen_service_day` is owner-only; API requires a valid single-use `approval` (`purpose='reopen_service_day'`, manager PIN, 5-min expiry, `requested_by` match) and consumes it; manager role gets `403`; integration tests fake approval -> `403 approval_required`, valid approval -> reopened with audit `close.reopened`; e2e rejects wrong PIN then accepts `246810` and preserves revision 1. |
| QuickBooks recovery / AT-INT-12        | Integration revokes sandbox token -> close still succeeds with job `failed`/`reauth_required`, quickbooks state `reauth_required`; reconnect + retry succeeds; accountant can trigger export; disconnect status/audit covered.                                                        |
| 390/1024 reflow                        | E2E checks no horizontal overflow and 44 px close/refresh controls at 1024 and 390 px.                                                                                                                                                                                                 |

## Verification

```bash
pnpm test -- close
pnpm test:integration -- close
pnpm test:e2e -- end-of-day
```

Unit tests: `packages/domain/src/close.test.ts` (4), `packages/integrations/src/quickbooks-close.test.ts` (2), `apps/web/src/features/close/model.test.ts` (4). Integration: `tests/integration/close.test.mjs` (4 API tests: RBAC/validation, daily summary + reports/QuickBooks reconciliation + immutability + RLS, variance blocking + manager-approval reopen + revision 2, QuickBooks reauth/retry/disconnect). E2E: `tests/e2e/end-of-day.spec.ts` (3 browser tests: full close/variance/QuickBooks/reopen/reclose flow, 390/1024 reflow + error retry + offline, accountant read/export + host/server denial). Smoke contracts in `tests/smoke.test.ts`.
