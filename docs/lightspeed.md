# Lightspeed integration (STEP-022)

Vif syncs menus, tables, orders/checks, payments, and sales with the certified
POS/SRS boundary (fictional pilot assumption: Lightspeed Restaurant K-Series).
STEP-022 ships the Lightspeed sandbox adapter and the full cloud integration
surface. **No test or local run makes a live Lightspeed call**, and Vif never
issues a legal Quebec bill: the certified SRS produces legal fiscal documents.

## Configuration

| Variable | Default (local) | Purpose |
| --- | --- | --- |
| `LIGHTSPEED_MODE` | `sandbox` | Only `sandbox` is supported; it uses the deterministic contract fake in `@vif/integrations`. |
| `LIGHTSPEED_API_URL` | empty | Reserved for a verified partner endpoint; unused in sandbox mode. |
| `LIGHTSPEED_CLIENT_ID` / `LIGHTSPEED_CLIENT_SECRET` | empty | Reserved partner OAuth credentials; never committed. |
| `LIGHTSPEED_WEBHOOK_SECRET` | `vif-local-only-lightspeed-webhook-secret` | HMAC-SHA256 secret for `x-lightspeed-signature`; required in production. |
| `INTEGRATION_ENCRYPTION_KEY` | `vif-local-only-integration-encryption-key-change-me` | AES-256-GCM key for OAuth tokens at rest; required and >= 32 chars in production. |

`resolveIntegrationsConfig()` validates these values in `apps/api/src/env.ts`.
Tokens are stored only as `v1.<iv>.<tag>.<ciphertext>` in
`integration_oauth_token.token_ciphertext`; `integration_connection.credentials_ref`
is a pointer (`vault://encrypted/tok_…`). Tokens never appear in API responses,
audit rows, or logs.

## Data model

Migration `0012_lightspeed_integration.sql` adds four forced-RLS tables with
`vif_app` grants (59 tables total through `0012`):

- `integration_oauth_token` — encrypted OAuth token material, scopes, access/refresh
  expiry, last refresh, revocation, unique per connection and venue/provider.
- `integration_entity_map` — local ↔ external IDs unique per venue/provider/entity
  type for categories, menu items, modifier groups/options, tables, orders, and
  checks (`BR-I-04`).
- `integration_job` — durable job queue (`menu_sync`, `tables_sync`, `order_inject`,
  `check_sync`, `sales_readback`) with idempotency keys, attempts, max attempts,
  next-attempt timestamps, last error, result JSONB, and external ref.
- `integration_sales_reconciliation` — daily readback reports with local/remote
  net, tax, tips, total, variance in basis points, and discrepancy JSONB.

The existing `integration_connection` (`provider = 'lightspeed'`) and
`external_order` tables are reused. Seeded/sandbox rows with
`credentials_ref = 'vault://local-sandbox/lightspeed'` lazily auto-provision an
encrypted sandbox token on first use so the demo venue remains usable.

## API

All venue routes require an authenticated owner or manager (`manage_integrations`
permission; hosts, servers, and accountants receive audited 403s) and run inside
tenant RLS.

- `POST /v1/venues/:venueId/integrations/lightspeed/connect` — exchange an
  authorization code (sandbox default is accepted when omitted), encrypt tokens,
  mark connected, set `last_sync_at`, audit `integration.lightspeed.connected`.
- `POST /v1/venues/:venueId/integrations/lightspeed/disconnect` — revoke/delete
  token material, mark disconnected, audit `integration.lightspeed.disconnected`.
  (Additive route documented here.)
- `GET /v1/venues/:venueId/integrations/lightspeed/status` — connection/token
  metadata (no secrets), state (`disconnected`/`connected`/`warning`/
  `reauth_required`), counts, latest jobs and errors, mapping counts, last menu
  sync with unmatched items, table mapping totals, latest sales reconciliation,
  and retry policy.
- `POST /v1/venues/:venueId/integrations/lightspeed/sync` — manual sync with
  optional `scopes` (`menu`, `tables`, `sales`, `jobs`), optional published
  `menuId`, and optional sales `date` (venue service day, 04:00 boundary).
  Always processes due retries and audits `integration.lightspeed.resynced`
  (`BR-I-05`).
- `POST /v1/venues/:venueId/integrations/lightspeed/retry` — reset all failed/DLQ
  jobs or one `jobId`, process immediately, audit
  `integration.lightspeed.retried`. (Additive route documented here.)
- `POST /v1/webhooks/lightspeed` — public signature-verified webhook.

### OAuth lifecycle (`BR-I-01`, `AT-INT-01`, `AT-INT-12`)

Expired access tokens refresh silently before API calls (`integration.lightspeed.token_refreshed`
audit, rotated encrypted ciphertext). A revoked refresh token (for example a
sandbox code containing `revoked`) or corrupted/missing token marks the
connection `reauth_required`, audits `integration.lightspeed.reauth_required`,
and makes sync/retry return `409` with error code `reauth_required` until a new
`connect` replaces the tokens.

### Menu and table sync (`AT-INT-02`)

Publishing a menu enqueues `menu_sync` automatically after the publish
transaction; manual sync can resync the latest published menu. Categories and
modifier groups/options map deterministically. Items map when
`metadata.lightspeedItemId` is set or the normalized French name matches the
sandbox remote catalog; otherwise they are returned in `unmatchedItems` with
reason `no_lightspeed_match` and are not mapped. Manual sync also maps every
venue table to a deterministic Lightspeed table ID (`tableMapping`).

### Order injection and check status (`AT-INT-03`, `BR-I-04`)

Every accepted order send enqueues `order_inject` with idempotency key
`order.inject:<sendId>`. The first send creates a Lightspeed check mapping and
`external_order` row; later sends on the same check update the same external ref.
Retrying a job reuses its idempotency key and returns the original result without
duplicate mappings or external orders. On check close/reopen, `check_sync`
pushes status, payments, and totals; closed checks populate the sandbox sales
ledger for their venue service date, and reopening removes them.

### Payment/sales readback (`AT-INT-05`)

Manual or nightly `sales` sync compares local closed-check totals for the venue
service day against Lightspeed readback. Each component (net, tax, tips, total)
must be within **1% (100 bps)**; variance is stored as integer basis points with
no floating-point database columns. Discrepancies are persisted and returned
in the status sheet with field, local/remote cents, and tolerance.

### Webhooks (`BR-I-02`, `AT-INT-04`)

`POST /v1/webhooks/lightspeed` verifies `x-lightspeed-signature` as HMAC-SHA256
over the compact JSON body (optional `sha256=` prefix). Invalid signatures
return `401`, are ignored, and append an audited
`integration.webhook.rejected` row. Valid events are deduplicated through
`external_order` (`external_id = webhook:<eventId>`): the first processes and
audits `integration.webhook.processed`; duplicates return
`{ received: true, duplicate: true }` without reprocessing.

### Retries, dead-letter queue, and errors (`BR-I-03`, `BR-I-06`, `AT-INT-06`)

Jobs increment attempts on claim. Failures schedule retries with exponential
backoff (1 s, 2 s, 4 s, 8 s, 16 s; capped at 5 min) up to 6 attempts, then move
to `dlq` with audit `integration.lightspeed.job_dlq`. Non-retryable auth or
disconnect failures stay `failed` until reconnect/retry. Order sends, menu
publishes, and check closes never fail because Lightspeed is down; data stays in
Vif and the failed job is visible in status JSON and the `/settings` UI.

## Manager UI

`/settings` renders `LightspeedPanel` (FR/EN via `@vif/i18n` `integrations.*`):
connection state and last sync, Connect/Reauthorize/Disconnect/Sync now/Retry
actions (44 px targets), error list with per-job retry, last menu sync summary,
table mapping, unmatched items, and the reconciliation table with discrepancy
list. Next.js proxies mirror status/connect/disconnect/sync/retry under
`/api/venues/[venueId]/integrations/lightspeed/*`.

## Sandbox contract fake

`@vif/integrations` exports `LightspeedSandboxClient`, AES-256-GCM secret
helpers, retry policy helpers, and `reconcileSalesTotals`. Fault/behavior hooks:

- `metadata.lightspeedItemId` on a menu item forces a mapped external ID.
- A sandbox authorization code containing `revoked` yields a refresh token that
  fails with `invalid_grant` (`reauth_required`).
- Setting `integration_connection.credentials_ref` to a value containing `fail`,
  `simulate_failure`, or `outage` simulates a Lightspeed API outage for retry/DLQ
  testing; restore `vault://encrypted/tok_…` to recover.

## Audit events

`integration.lightspeed.connected`, `disconnected`, `token_refreshed`,
`reauth_required`, `menu_synced`, `tables_synced`, `order_injected`,
`check_synced`, `sales_reconciled`, `resynced`, `retried`, `job_dlq`,
`integration.webhook.rejected`, and `integration.webhook.processed`.

## Verification

```bash
pnpm test:integration -- lightspeed
pnpm test:e2e -- pos-sync
```

Unit coverage lives in `packages/integrations/src/integrations.test.ts` and
`apps/web/src/features/integrations/model.test.ts`; API coverage in
`tests/integration/lightspeed.test.mjs` (AT-INT-01..06, AT-INT-12); browser
coverage in `tests/e2e/pos-sync.spec.ts`.
