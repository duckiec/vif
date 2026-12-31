# Moneris integration (STEP-023)

Vif takes card-present payments through semi-integrated Moneris terminals and
reconciles them with settlement batches. STEP-023 ships the Moneris sandbox
contract fake, encrypted partner credentials, terminal pairing/health, payment
intents, manager-approved refunds, webhook verification, settlement readback,
offline store-and-forward queueing, and the `/settings` Moneris panel.
Check presentment, split tender, pre-tax tips, cash/standalone tenders,
non-fiscal receipt choice, readback, and zero-balance close are covered in
[`docs/payments.md`](./payments.md) (STEP-024).

**No live Moneris calls are made in tests, and no card data is collected,
logged, or stored.** The terminal handles card-present data (P2PE/semi-integrated
boundary); Vif stores only provider references, authorization codes, amounts,
terminal IDs, and manager approval reasons. No PAN, expiry, CVV, or track data
columns exist.

## Configuration

| Variable | Default (local) | Purpose |
| --- | --- | --- |
| `MONERIS_MODE` | `sandbox` | Only `sandbox` is supported; uses the deterministic contract fake in `@vif/integrations`. |
| `MONERIS_STORE_ID` / `MONERIS_API_TOKEN` | empty | Reserved partner credentials; never committed. |
| `MONERIS_WEBHOOK_SECRET` | `vif-local-only-moneris-webhook-secret` | HMAC-SHA256 secret for `x-moneris-signature`; required in production. |
| `MONERIS_OFFLINE_LIMIT_CENTS` | `10000` ($100) | Store-and-forward limit per offline payment intent. |
| `INTEGRATION_ENCRYPTION_KEY` | local-only default | AES-256-GCM key for encrypted credentials at rest; required and >= 32 chars in production. |

Partner credentials/access material live encrypted in
`integration_oauth_token` (`provider = 'moneris'`, AES-256-GCM `v1.` ciphertext)
with `integration_connection.credentials_ref = 'vault://encrypted/tok_…'`.
Expired access tokens refresh silently (`integration.moneris.token_refreshed`);
revoked tokens mark the connection `reauth_required`
(`integration.moneris.reauth_required`) and block pairing/payment/sync with
`409 reauth_required` until reconnect. Seeded `vault://local-sandbox/moneris`
connections lazily auto-provision an encrypted sandbox credential row.

## Data model

Migration `0013_moneris_integration.sql` adds four forced-RLS tables with
`vif_app` grants (63 tables total through `0013`):

- `payment_terminal` — paired terminal identity, label, status
  (`paired`/`unpaired`), health (`healthy`/`degraded`/`offline`/`unknown`),
  sandbox simulator outcome, last health check/seen timestamps.
- `payment_intent` — idempotent payment requests (`Idempotency-Key` unique per
  venue/provider), request hash, amounts, status (`pending`/`sent`/`waiting`/
  `approved`/`declined`/`timeout`/`queued_offline`/`failed`), provider ref,
  authorization code, failure details, manual reference, payment link, status
  timeline, and metadata. No card data columns.
- `payment_refund` — manager-approved refunds linked to payment/check, unique
  provider ref and idempotency key, amount/tip, reason, status, auth code,
  requested/approved by.
- `payment_settlement` — daily batch readback with remote/local gross, refunds,
  net, tips, optional POS sales, signed variance cents, 1-cent tolerance, and
  discrepancy JSONB.

Existing `payment`, `integration_connection`, `external_order`, and
`integration_job` tables are reused (`provider = 'moneris'`). Webhook events
dedupe in `external_order` as `webhook:<eventId>`.

## API

Management routes require owner/manager (`manage_integrations` + venue access +
RLS). Payment routes follow the RBAC matrix: owner/manager/server/bartender may
take payments; only owner/manager may refund (`refund_void_payment`).

### Moneris integration endpoints

- `POST /v1/venues/:venueId/integrations/moneris/connect` — exchange sandbox
  credential code (optional `authorizationCode` / `storeId` / `apiToken` /
  `terminalId` to auto-pair), encrypt credentials, mark connected, audit
  `integration.moneris.connected`.
- `POST .../integrations/moneris/disconnect` — revoke/delete credentials, mark
  connection disconnected and terminals unpaired/offline, audit.
- `GET .../integrations/moneris/status` — connection/token metadata (no
  secrets), terminals with effective health, connectivity counts, offline queue
  count/limit, jobs/errors, latest settlement, and retry policy.
- `POST .../integrations/moneris/terminals` — pair/update a terminal
  (`terminalId`, optional `label`, sandbox-only `sandboxOutcome`:
  `approved`/`declined`/`timeout`/`offline`), persist health, audit
  `integration.moneris.terminal_paired`.
- `DELETE .../integrations/moneris/terminals/:terminalId` — unpair terminal,
  audit `integration.moneris.terminal_unpaired`.
- `POST .../integrations/moneris/terminals/:terminalId/health` — health check,
  update health/timestamps, audit `integration.moneris.terminal_health_checked`;
  healthy terminals also process due offline payment jobs.
- `POST .../integrations/moneris/sync` — manual settlement batch readback and
  reconciliation for an optional `date` (default current venue service day,
  04:00 boundary). Processes due offline jobs first, then queues/processes
  `settlement_readback`, audits `integration.moneris.synced`.
- `POST .../integrations/moneris/retry` — reset all failed/DLQ Moneris jobs (or
  one `jobId`), process immediately, audit `integration.moneris.retried`.

### Payments endpoints

- `POST /v1/venues/:venueId/payments/intent` — requires `Idempotency-Key` header
  (or body `idempotencyKey`). Body is strict: `checkId`, optional `amountCents`
  (default remaining balance), `tipCents`, `terminalId`, `standaloneReference`.
  Unknown fields such as `pan`/`cvv` are rejected with `422 validation` and
  never stored or audited. Reusing a key with the same body returns the original
  intent (`duplicate: true`); a different body returns `409 idempotency_conflict`.
  Status timeline records `sent → waiting → approved|declined|timeout` (or
  `queued_offline`). Approved intents create a `payment` row (`provider =
  'moneris'`) via `recordPayment`, update check tips, and return in < 5 s in
  sandbox. Declined intents return HTTP 200 with `status: "declined"`, failure
  code/message, and no payment.
- `POST /v1/venues/:venueId/payments/:id/refund` — manager/owner + required
  `reason` (3–240 chars); optional `amountCents` for partial refunds (defaults
  to remaining refundable total including tip) and optional `Idempotency-Key`.
  Calls Moneris refund, inserts `payment_refund`, marks payment
  `partially_refunded`/`refunded`, returns payment with refunds, and audits
  `payment.refunded` with reason, actor/approver, amount, tip, provider ref, and
  auth code. Server attempts get audited 403.
- `GET /v1/venues/:venueId/payments?checkId=&limit=` — recent payments with
  nested refunds/refund status/auth codes and recent intents, plus gross/refunds/
  net summary.

### Webhooks (`AT-INT-08`, `AT-PAY-07`)

`POST /v1/webhooks/moneris` verifies `x-moneris-signature` as HMAC-SHA256 over
the compact JSON body (optional `sha256=` prefix). Invalid signatures return
`401`, are ignored, and append `integration.webhook.rejected` with provider
`moneris`. Valid events dedupe through `external_order` (`webhook:<eventId>`):
`payment.approved` reconciles a timed-out intent (creating/resolving the payment
once without duplicating), `payment.declined` closes a pending intent as
declined, and all events audit `integration.webhook.processed`. Stored webhook
payloads use a strict allowlist (`intentId`, `providerRef`, `authCode`, amounts,
failure codes) so even unexpected card-like fields are never persisted.

### Offline queue and fallback (`BR-P-05`, `AT-PAY-10`)

When the terminal simulator is offline or the connection credentials outage
marker is set, an intent under `MONERIS_OFFLINE_LIMIT_CENTS` (including tip) is
stored `queued_offline` and enqueued as a `payment_forward` integration job
(idempotent per intent). Restoring terminal health or running `sync`/`retry`
forwards the charge once, transitions the intent to approved/declined/timeout,
and creates no duplicate payment. Above the limit the API returns `409` with
`terminal_offline` and `manual_reference_required`; supplying
`standaloneReference` records a manual `moneris_manual` payment (`manual:<ref>`)
with audit `payment.manual_reference_recorded` and no card data.

### Settlement reconciliation (`AT-PAY-15`, `BR-P-07`)

`settlement_readback` compares the Moneris sandbox batch for the venue service
day (gross charges including tips minus refunds) with Vif Moneris payments and
refunds, and with the latest Lightspeed POS sales readback when present.
Tolerance is 1 cent (`toleranceCents = 1`); discrepancies are listed as
`moneris_vs_vif` and `pos_vs_vif` entries with local/remote cents and message.
Reports persist in `payment_settlement` and audit
`payment.settlement.reconciled`.

### Retries and dead-letter queue (`BR-I-03`)

Moneris jobs share the 6-attempt exponential backoff (1 s base, 5 min cap) and
DLQ policy from `@vif/integrations`; failures expose `lastError`, attempts, and
next attempt in status JSON/UI, dead-letter events audit
`integration.moneris.job_dlq`, and manual retry is available per job or for all
failed jobs.

## Manager UI

`/settings` renders `MonerisPanel` below the Lightspeed panel (FR/EN via
`@vif/i18n` `moneris.*`): connection state, connect/reauthorize/disconnect,
refresh, terminal pairing form, terminal list with health badges and per-terminal
health/unpair actions, offline queue state, settlement readback/reconciliation
table and discrepancy list, error list with per-job retry, payments list with
status/refund badges, and an inline manager refund form requiring a reason.
Next.js proxies mirror Moneris status/connect/disconnect/terminals/unpair/health/
sync/retry and payments list/refund/intent under `/api/venues/[venueId]/…`.

## Audit events

`integration.moneris.connected`, `disconnected`, `token_refreshed`,
`reauth_required`, `terminal_paired`, `terminal_unpaired`,
`terminal_health_checked`, `synced`, `retried`, `job_dlq`,
`integration.webhook.rejected`, `integration.webhook.processed`,
`payment.intent.approved`, `payment.intent.declined`, `payment.intent.timeout`,
`payment.intent.queued_offline`, `payment.manual_reference_recorded`,
`payment.refunded`, and `payment.settlement.reconciled`.

## Sandbox contract fake

`@vif/integrations` exports `MonerisSandboxClient`, `MonerisAuthError`,
`MonerisUnavailableError`, `signMonerisWebhook`, and
`verifyMonerisWebhookSignature`. Terminal `sandboxOutcome` selects
approved/declined/timeout/offline behavior; authorization codes containing
`revoked` issue a refresh token that fails with `invalid_grant`; ledger readback
is scoped per encrypted sandbox store ID and business date. No network calls or
card numbers are ever used.

## Verification

```bash
pnpm test:integration -- moneris
pnpm test:e2e -- payment
```

Unit coverage is in `packages/integrations/src/integrations.test.ts` and
`apps/web/src/features/integrations/moneris-model.test.ts`; API coverage in
`tests/integration/moneris.test.mjs` (AT-INT-07/08/12, AT-PAY-04/05/07/08/10/11/
12/13/15); browser coverage in `tests/e2e/payment.spec.ts`.
