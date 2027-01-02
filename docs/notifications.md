# Notifications - Twilio SMS and Postmark email (STEP-027)

**Step:** `STEP-027 - Notifications` · **Scope:** Twilio SMS, Postmark email, FR/EN templates, consent log, opt-out, delivery status, retry, rate limits.

STEP-027 turns the STEP-010 sandbox notification stub into the full outbound notification pipeline described in `PLAN.md` §3.9, `DESIGN.md` §9.19, and acceptance tests `AT-INT-09`/`AT-INT-10`/`AT-RES-15`/`AT-RES-16`/`AT-RES-21`/`AT-COMP-08`/`AT-COMP-09`: localized transactional and marketing templates, per-channel/purpose consent, STOP/complaint/bounce suppression, provider status webhooks, durable retries with DLQ alerts, outbound rate limits, encrypted sandbox credentials, and the manager `/settings` notifications panel.

**No live Twilio or Postmark calls are made in tests or local runs.** Local defaults use safe `log` drivers (no vendor account required, no recipient bodies or PII logged). Optional `SMS_DRIVER=twilio` / `MAIL_DRIVER=postmark` select the deterministic contract fakes in `@vif/integrations` (`TwilioSandboxClient`, `PostmarkSandboxClient`) with signed webhook contracts; `MAIL_DRIVER=smtp` delivers through the generic SMTP adapter (`packages/integrations/src/smtp.ts`). No credentials, recipient bodies, or PII are written to audit rows or logs. See `docs/providers.md` for driver selection and validation.

## Configuration

| Variable | Default (local) | Purpose |
| --- | --- | --- |
| `MAIL_DRIVER` | `log` | `log`, `smtp`, or `postmark` (STEP-044). Local log mode records metadata only; SMTP uses the generic relay/capture adapter; Postmark uses the sandbox contract client. |
| `SMS_DRIVER` | `log` | `log` or `twilio` (STEP-044). Local log mode records metadata only; Twilio uses the sandbox contract client. |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` | empty / `587` / `false` | Generic SMTP relay/capture (required host for `MAIL_DRIVER=smtp`; loopback Mailpit works without TLS/auth). |
| `SMTP_USER` / `SMTP_PASS` | empty | Optional SMTP AUTH PLAIN/LOGIN credentials (provide both or neither). |
| `SMTP_FROM` (fallback `SMTP_FROM_EMAIL`) | `SMTP_FROM_EMAIL` / `reservations@maison-orme.example` | Sender address; required when `MAIL_DRIVER=smtp`. Temporary/test addresses allowed. |
| `TWILIO_MODE` | `sandbox` | Only `sandbox` is supported; live calls are forbidden in tests. |
| `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN` | empty | Reserved partner credentials; never committed. |
| `TWILIO_FROM_NUMBER` | `+15145550100` | Sandbox sender number. |
| `TWILIO_WEBHOOK_SECRET` | `vif-local-only-twilio-webhook-secret` | HMAC-SHA256 secret for `x-twilio-signature`; required in production. |
| `POSTMARK_MODE` | `sandbox` | Only `sandbox` is supported. |
| `POSTMARK_SERVER_TOKEN` | empty | Reserved partner token; never committed. |
| `POSTMARK_FROM_EMAIL` | `reservations@maison-orme.example` | Sender address. |
| `POSTMARK_FROM_NAME` | `Maison Orme` | Sender display name. |
| `POSTMARK_WEBHOOK_SECRET` | `vif-local-only-postmark-webhook-secret` | HMAC-SHA256 secret for `x-postmark-signature`; required in production. |
| `NOTIFICATION_RECIPIENT_HOURLY_LIMIT` | `8` | Per guest/channel/hour outbound cap. |
| `NOTIFICATION_VENUE_MINUTE_LIMIT` | `120` | Per venue/channel/minute outbound cap. |
| `INTEGRATION_ENCRYPTION_KEY` | local-only default | AES-256-GCM key for encrypted provider credentials (>= 32 chars in production). |

`resolveNotificationsConfig()` validates these values in `apps/api/src/env.ts`. Provider credentials live encrypted in `integration_oauth_token` (`provider = 'twilio' | 'postmark'`, `v1.<iv>.<tag>.<ciphertext>`); `integration_connection.credentials_ref` is only a vault pointer. Seeded/lazy sandbox connections auto-provision encrypted sandbox credentials on first send; explicit `connect` stores `vault://encrypted/tok_...` and `disconnect` deletes token material and marks the connection disconnected. The notifications status payload reports active `drivers: { sms, email }` (never secrets) and the manager panel shows local-log/local-driver states clearly when no vendor account is configured.

## Migration `0015_notifications.sql`

Adds forced-RLS notification state (67 tables through `0015`):

- Extends `notification` with `recipient`, `purpose` (`transactional`/`marketing`), `locale`, `attempts`, `max_attempts`, `next_attempt_at`, `last_error`, `delivered_at`, `failed_at`, `updated_at`, check constraints, and indexes for venue/created, status/next attempt, tenant/channel/recipient, and provider ref. Existing rows are backfilled from `payload`, `sent_at`, and template name.
- `notification_delivery_event` - append-only provider callback/attempt event log (`SELECT, INSERT` grants only) with `provider`, optional unique `provider_event_id`, `event_type`, normalized `status`, sanitized `payload`, `occurred_at`. Results are deduplicated by `(provider, provider_event_id)`.
- `notification_suppression` - tenant-scoped STOP/complaint/hard-bounce/manual suppression list keyed by `(tenant_id, channel, recipient_normalized, scope)` with `scope` (`all`/`marketing`) and `reason` (`stop`/`complaint`/`hard_bounce`/`manual`).

All new tables carry `tenant_id`, forced RLS scoped by `app.tenant_id`, and `vif_app` grants (`notification_suppression` supports SELECT/INSERT/UPDATE/DELETE; delivery events are append-only).

## Domain rules (`packages/domain/src/notifications.ts`)

- Templates: `reservation_confirmation`, `reservation_pending`, `reservation_reminder`, `reservation_cancelled`, `waitlist_ready` (transactional) and `marketing_offer` (marketing).
- `evaluateNotificationConsent` enforces per-channel/purpose policy:
  - transactional sends use the legitimate-purpose basis unless the newest `transactional`/legacy `reservation_updates` row explicitly denies or suppression scope `all` exists;
  - marketing requires a current express `marketing` grant (`granted=true`) and is blocked by any suppression (scope `all` or `marketing`);
  - STOP/hard bounce suppress all messages on the channel; Postmark complaint suppresses marketing only.
- `isOptOutKeyword` recognizes `STOP`, `STOPALL`, `UNSUBSCRIBE`, `CANCEL`, `END`, `QUIT`, `ARRET`/`ARRÊT` (accent/case-insensitive) and `isStartKeyword` recognizes `START`/`UNSTOP`.
- `mapTwilioStatus` maps Twilio callback statuses (`queued`/`sent`/`delivered`/`read`/`failed`/`undelivered`/`canceled`) to internal states.
- `classifyPostmarkEvent` maps `delivery`, `bounce`/`hard_bounce`/`soft_bounce`, `spam_complaint`/`complaint`, and `deferred`, returning status and suppression scope/reason.
- `fitSmsBody` clamps each SMS body to 160 characters (`NOTIFICATION_SMS_MAX_LENGTH`) and `smsSegmentCount` reports segments.
- `notificationFailureOutcome` uses 6 attempts with exponential backoff starting at 60 s (1, 2, 4, 8, 16 min, capped at 1 h) and dead-letters at attempt 6; `notificationRateLimitDelayMs` computes retry windows.

## Templates and copy

All copy lives in `@vif/i18n` `notifications.*` (FR/EN parity): existing email subject/body keys plus concise `smsConfirmationBody`, `smsPendingBody`, `smsReminderBody`, `smsCancellationBody`, `smsWaitlistReadyBody`, `marketingSubject`, `marketingBody`, `marketingSmsBody`, and `marketingUnsubscribe`. Email subjects/bodies keep the guest locale; SMS uses the compact locale-specific body (with venue name, time, party, code) clamped to 160 chars and no emoji/ALL CAPS. Marketing copy identifies the venue and includes STOP/unsubscribe instructions (`AT-COMP-09`).

## API (`apps/api/src/notifications/`)

All management routes require auth, venue access, and `manage_integrations` (owner/manager; hosts/servers/accountants get audited 403s). Webhooks are unauthenticated but signature-verified.

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/v1/venues/:venueId/integrations/notifications/status` | Aggregate state, per-provider connection/token metadata (no secrets), counts, alerts, last 25 sends, suppressions, rate limits, retry policy |
| POST | `/v1/venues/:venueId/integrations/notifications/connect` | Connect `twilio` or `postmark` (optional sandbox `authorizationCode`; e.g. `outage-code` to simulate failures); encrypt credentials; audit |
| POST | `/v1/venues/:venueId/integrations/notifications/disconnect` | Delete token material, mark disconnected, audit |
| POST | `/v1/venues/:venueId/notifications/process` | Process due retries for the venue immediately; audit when rows processed |
| POST | `/v1/venues/:venueId/notifications/retry` | Reset one `notificationId` or all failed/DLQ/retry rows to queued and process immediately; audit `notification.retried` |
| POST | `/v1/venues/:venueId/notifications/marketing` | Attempt marketing `marketing_offer` for a guest on optional channels; returns `{ sent, suppressed }`; consent/suppression enforced |
| POST | `/v1/webhooks/twilio` | Signed Twilio status callback or inbound SMS (`STOP`); deduped; audits `notification.delivery_updated`/`delivery_alert`/`opt_out` |
| POST | `/v1/webhooks/postmark` | Signed Postmark delivery/bounce/complaint webhook; deduped; audits `notification.complained`/`bounced`/`delivery_alert` |

**Send pipeline.** Reservation confirmation/pending/cancellation, reminders, and waitlist call SMS call `NotificationsService.send` inside the existing RLS transaction:
1. Render locale-specific copy for the channel.
2. Load consent rows + suppression rows; skip suppressed recipients without creating a notification row (waitlist call returns `409 consent_required` when no channel can send).
3. Enforce recipient-hourly and venue-minute rate limits; a limited send is stored as `status='retry'`, `attempts=0`, `last_error='rate_limited'`, with a `rate_limited` delivery event and future `next_attempt_at`.
4. Insert `notification` (`queued`) then attempt sandbox delivery; success stores `status='delivered'`, `provider_ref` (`twilio_sbx_*`/`postmark_sbx_*`), `sent_at`/`delivered_at`, and a `delivered` delivery event.
5. Failure increments `attempts`; retryable failures (sandbox outage/not_connected) store `status='retry'` with backoff or `dlq` at max attempts; auth failures mark the connection `reauth_required` and final `failed`. Audits `notification.delivery_failed`; final failures also audit `notification.delivery_alert` (with no PII) and log the alert. A background 60 s timer processes due retries across venues.

**Reminders.** The existing 24 h reminder scheduler and manager `POST /v1/venues/:venueId/reservations/reminders/run` keep the same locking and `reservation.reminder_sent_at` semantics, now sending through Twilio/Postmark with delivery status stored. Withdrawn marketing consent never blocks reminders; explicit transactional consent denial is respected.

**Webhook security.** Both webhooks verify HMAC-SHA256 of the raw JSON payload in constant time against `x-twilio-signature`/`x-postmark-signature` (`sha256=` prefix accepted) and return `401` on mismatch. Duplicate provider event ids return `{ received: true, duplicate: true }` without double-updating rows or appending duplicate consent log entries. Inbound Twilio `STOP` resolves the guest by normalized phone/recent notification, inserts a tenant-level SMS suppression scope `all` (`twilio_inbound`), appends `guest_consent` denied rows for both SMS purposes (`twilio_stop`), and audits `notification.opt_out` with a masked recipient. Postmark hard bounce suppresses all email and appends denied transactional+marketing email consent rows (`postmark_bounce`); complaint suppresses marketing email, appends a denied marketing email consent row (`postmark_complaint`), and leaves transactional email allowed.

## Manager settings UI (`/settings`)

`apps/web/src/components/integrations/notifications-panel.tsx` renders below the Lightspeed/Moneris panels on `/settings`:

- Sandbox badge, aggregate state (`Connecté`/`Déconnecté`/`Réautorisation requise`/`Avertissement`), latest provider activity, refresh/process-due/retry-failures actions, and transient success/error notices.
- Delivery alert card with per-alert retry when `alerts` exist; otherwise an honest empty state.
- Twilio SMS and Postmark Courriel cards with state dot, connection last activity, sender, connect/disconnect actions (44 px controls), and audit note.
- Delivery counts (delivered, retry, failed, DLQ, bounced, complained), rate-limit + retry-policy card, suppression list (masked recipients, reason labels), and recent-sends table (channel, template, masked recipient, status badge, attempts, created time, error, per-row retry).
- Non-managers see a locked `Accès réservé` card. All copy is in `notificationSettings.*` catalogs with no JSX literals; Next proxies cover status/connect/disconnect and notification retry/process routes.

## Acceptance mapping

| Criterion / ID | Evidence |
| --- | --- |
| Confirmation/reminder with correct locale | `notifications.test.mjs` T1 books FR public reservation (email+SMS subject `confirmée`, locale `fr-CA`, SMS body <=160 chars), creates EN host reservation and runs reminders endpoint (email+SMS locale `en-CA`, subject/body `Reminder`), and waitlist SMS in `en-CA`; templates in both catalogs; unit tests domain/integrations/web model. |
| Consent enforced | `evaluateNotificationConsent` unit tests; integration T5 blocked marketing without consent returns `marketing_consent_required` with no notification rows and audit `notification.marketing_attempted`; explicit transactional denial/withdrawn marketing behavior covered by existing + new tests; `AT-RES-16`. |
| Opt-out works | Integration T2 signs Twilio inbound `STOP` -> `notification_suppression` scope `all`, guest consent log rows, `notification.opt_out` audit; duplicate STOP idempotent; re-booking still sends only email; waitlist call returns `409 consent_required`; T3 Postmark complaint blocks marketing even after re-grant; hard bounce blocks all email. |
| Delivery status recorded | `notification` status/attempts/provider_ref/delivered_at/failed_at + `notification_delivery_event` for send, retry, rate limit, Twilio callback (deduped, stored once), Postmark complaint/bounce; manager status endpoint reports counts/recent/alerts/suppressions. |
| Failures retry and alert | Integration T4 outage code -> `retry` attempts 1/backoff audit `notification.delivery_failed`; backdated attempts 5 -> process -> `dlq` attempt 6, `notification.delivery_alert`, status `alerts` + counts.dlq; reconnect + retry -> delivered + `notification.retried`; disconnect -> retryable `not_connected`; background retry timer + manual process endpoint. |
| Rate limits | Unit `notificationFailureOutcome`/`notificationRateLimitDelayMs` + config; T5 seeds 8 recent recipient emails -> next send stored `retry` `rate_limited` with delivery event and future next-attempt, then processes to delivered; status endpoint exposes recipient/hour + venue/minute limits. |
| AT-INT-09 Twilio | T1/T2/T4: sandbox send+idempotent provider ref, status callback stored/deduped, 401 invalid signature, STOP opt-out honored, encrypted tokens, connect/disconnect/retry. |
| AT-INT-10 Postmark | T3: marketing send, spam complaint recorded + no marketing + consent false, hard bounce recorded + all email suppressed, duplicate webhook idempotent, 401 invalid signature, status displayed. |
| AT-RES-15/16/21 | T1 reminders/waitlist SMS; T2 STOP blocks waitlist SMS; existing reservations integration suite still passes. |
| AT-COMP-08/09 | T3/S5 marketing requires express consent; marketing email/SMS includes venue identity + STOP/unsubscribe copy; complaint suppression immediate. |
| Settings panel / roles | E2E notifications settings spec (manager panel, connects/disconnects, recent masked sends, counts, alerts empty, 390 px reflow); web model tests + typecheck/build + smoke contracts; integration T1/T4/T5 host/ownerB/accountant forbidden (403) for status/connect/process/retry/marketing. |
| No live calls / PII | Sandbox only (`TWILIO_MODE=sandbox`, `POSTMARK_MODE=sandbox`); audit rows contain ids/channel/template/error code, never recipients/bodies; status DTO masks recipients; no secrets returned. |

## Verification

```bash
pnpm test:notifications
pnpm test:e2e -- notifications
```

`pnpm test:notifications` builds all workspaces and runs:

- Unit: `packages/domain/src/notifications.test.ts` (4), `packages/integrations/src/notifications-sandbox.test.ts` (2), `apps/web/src/features/integrations/notifications-model.test.ts` (2).
- Integration: `tests/integration/notifications.test.mjs` (5 API tests covering `AT-INT-09`, `AT-INT-10`, `AT-RES-15/16/21`, `AT-COMP-08/09`, consent, opt-out, delivery statuses, retries/DLQ alerts, reconnect/retry, rate limits, token encryption, role/tenant isolation).
- E2E: `tests/e2e/notifications.spec.ts` (1 Playwright test: manager signs in, sees connected Twilio/Postmark providers, counts, alerts empty, masked recent marketing sends, disconnect/reconnect providers with encrypted token persistence, notices, and 390 px reflow without horizontal overflow).
- Regressions: full `pnpm test`, `pnpm test:db` (includes `tests/integration/notifications.test.mjs` plus schema/RLS seed checks), lint/typecheck/build gates.

Smoke contracts in `tests/smoke.test.ts`. No live Twilio or Postmark calls; no card data; no secrets/PII in logs or audit.
