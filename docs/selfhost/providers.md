# Providers: email, storage, hub, and sandbox vendors

**No provider account is required to run Vif.** The default stack boots and all core flows work with the `log`, `sandbox`, and `local` drivers:

```text
MAIL_DRIVER=log
SMS_DRIVER=log
PAYMENT_DRIVER=sandbox
POS_DRIVER=sandbox
STORAGE_DRIVER=local
```

`GET /v1/meta` reports the configured modes and capabilities (never secrets), and the UI shows clear "not configured" states instead of failing when an optional provider is absent. `pnpm selfhost:doctor` checks reachability/configuration for whatever drivers you enable. Optional providers are opt-in; enabling live vendors requires provider-specific credentials and review, and no test or local default makes live calls.

## Email and identity are optional

Vif is username-first:

- `pnpm selfhost:init` / `pnpm bootstrap` creates the first owner with **username + password**; email is optional and can be omitted entirely.
- Login accepts either username or email (one "username or email" field in web, tablet, and KDS). Email is an optional profile field and login alias, not a verification gate — there is no email-verification step.
- Staff invites are **copyable links** (`/invite/<token>`); Vif sends no email automatically unless you enable a mail driver and use email-based notifications. Invites can target a username, an email, or both.
- Lost credentials are recovered offline with `pnpm admin reset-password --identifier <username-or-email>` (optionally `--reset-mfa`), with no SMTP server.
- Outbound notification email (reservations, reminders, waitlist, optional marketing) uses the mail driver. Consent/STOP/CASL enforcement is described in [notifications.md](../notifications.md).

### Mail drivers

| `MAIL_DRIVER` | What it does | Requirements | Notes |
| --- | --- | --- | --- |
| `log` (default) | Records delivery attempts locally without external network delivery. | None | Best for no-email installs; no vendor account. Sensitive fields stay redacted. Copyable invites and CLI recovery are unaffected. |
| `smtp` | Sends through any standard SMTP relay, including Mailpit for local capture. | `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`; optional `SMTP_USER`, `SMTP_PASS`, `SMTP_SECURE`. | Works with a venue mail relay, transactional relay, or Mailpit. Use TLS (`SMTP_SECURE=true` for 465; STARTTLS on 587) and a real sender domain for production delivery. |
| `postmark` | Optional Postmark vendor adapter. | Postmark server token and verified sender; `POSTMARK_WEBHOOK_SECRET` for callbacks. | Existing Postmark integration remains sandbox/contract-tested; live enablement requires a provider account and review. Never commit the token. |

### Mailpit (optional `mail` profile)

Enable the `mail` profile to run Mailpit alongside the stack:

```bash
# Option A: enable for one compose invocation
docker compose -f deploy/selfhost/compose.yml --profile mail up -d
# Option B: persist profile selection in deploy/selfhost/.env
# COMPOSE_PROFILES=mail
```

Then set `MAIL_DRIVER=smtp`, `SMTP_HOST=mailpit`, `SMTP_PORT=1025`, `SMTP_SECURE=false`, `SMTP_FROM=reservations@example.test` (or your real sender), and open `http://localhost:8025` to inspect captured messages. Mailpit accepts **no authentication** — keep `1025`/`8025` on localhost/LAN, never expose them to the internet. The default stack does not start Mailpit and does not need it.

### Temporary/test email addresses

Temp or fictional email addresses are acceptable for optional third-party accounts and local testing:

- For Mailpit/development, use reserved `.example`/`.test` addresses such as `reservations@maison-orme.example` or `owner@example.test`; they are safe placeholders and cannot receive real mail.
- For signing up to an **optional** vendor (if you choose to enable Postmark, a relay, etc.), a temporary email address is fine for the account signup as long as you later configure a real, deliverable sender identity and keep recovery access. The Vif product itself never requires an email account.
- For a real venue in production, use real staff email addresses only where you want email delivery/login aliases; never use fictional `.example` addresses as production senders (relays will reject them), and never commit real addresses/secrets to the repo.
- Vif does not send email to verify accounts, so a temp address cannot lock you out of Vif; recovery is CLI-based.

See [bootstrap.md](../bootstrap.md) and [notifications.md](../notifications.md).

## Storage: local by default, S3/MinIO optional

Vif stores uploads/exports/documents through a storage driver. The default is local disk; no bucket or cloud account is required.

| `STORAGE_DRIVER` | What it does | Requirements | Notes |
| --- | --- | --- | --- |
| `local` (default) | Writes files under `STORAGE_LOCAL_DIR` on a persistent Docker volume. | Writable directory/volume owned for the non-root container user. | Survives restarts and is included in `pnpm selfhost:backup`. Set directory permissions restrictively and back it up with the database. |
| `s3` | Optional S3-compatible object storage (MinIO profile or external provider). | `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`. | Use a private bucket, TLS for external endpoints, scoped credentials, and a Canadian region for residency where available. Never commit keys. |

**Local storage checks:**

- `pnpm selfhost:doctor` verifies the driver configuration and writability.
- If you customize the volume mount, keep it a named volume or bind mount owned by the API container's non-root UID; otherwise uploads fail with permission errors after a restart.
- Include `STORAGE_LOCAL_DIR` in host-level snapshots too if you use bind mounts outside Compose volumes.

**Optional MinIO (`s3` profile):**

```bash
docker compose -f deploy/selfhost/compose.yml --profile s3 up -d
```

- S3 API: `9000`; web console: `9001`. The stack's generated `.env` provides credentials; the repo dev defaults (`vif-minio`/`vif-minio-local`) are **not** production credentials.
- Set `STORAGE_DRIVER=s3` and `S3_ENDPOINT=http://minio:9000` (container network) with `S3_BUCKET`/keys from `deploy/selfhost/.env`.
- Do not expose the console to the internet; if you need it remotely, tunnel through SSH/VPN. Prefer backing up MinIO data through the stack volumes or provider-native snapshots in addition to `pnpm selfhost:backup`.
- For an external S3 provider, use HTTPS endpoints, a private bucket, least-privilege keys, and confirm data residency/transfer obligations in your PIA/DPA.

## Optional Venue Hub (`hub` profile)

The Venue Hub is an optional on-site appliance (SQLite outbox, LAN WebSocket, print spooler, optional cloud sync). **Vif works without it** — manager web, API, public booking/QR, and static KDS run on the core stack. Without a hub you do not get LAN offline queueing/mDNS/print spooling; tablets/KDS talk to the public API directly.

- **Enable the profile:** `docker compose -f deploy/selfhost/compose.yml --profile hub up -d` or `COMPOSE_PROFILES=hub` in `deploy/selfhost/.env`. The hub listens on `4000`; health is `GET http://<host>:4000/health`.
- **LAN-only by default:** with `HUB_SYNC_TOKEN` blank the hub still serves LAN devices/printers but does not sync to the cloud API. Set `HUB_CLOUD_API_URL` to your public API URL (HTTPS in domain mode) when enabling sync.
- **Token lifecycle:** `pnpm selfhost:hub-token` issues or rotates the pairing/sync token. Rotating invalidates the previous token — update `HUB_SYNC_TOKEN` for the hub container/appliance and restart it. Never commit or log the token.
- **Production guidance:** for real venues, a dedicated Mac mini or Linux mini PC running the hub on the venue LAN (see [venue-hub.md](../venue-hub.md)) is preferable to sharing the server host; keep port `4000` on the venue VLAN and never expose it to the WAN. mDNS (`_vif-hub._tcp.local` / `hub.local`) needs UDP `5353` on LAN; in containers it may need host networking or explicit URLs.
- **Backups:** hub SQLite/spool data is in the hub volume; `pnpm selfhost:backup` includes persistent volumes when the profile is running. The hub also documents its own online/offline backup steps in [venue-hub.md](../venue-hub.md).

## Sandbox vendors (no live calls, no card data)

The default adapters are deterministic sandbox contracts that make **no outbound vendor calls**:

- **Payments — `PAYMENT_DRIVER=sandbox` (default) / `moneris` (optional):** simulates Moneris terminal outcomes (`approved`/`declined`/`timeout`/`offline`), settlement readback, and refunds. No real charges, terminals, or card data. Vif never accepts/stores PAN/CVV/expiry/track; the terminal/certified boundary handles card data. Live Moneris enablement requires partner onboarding and PCI/P2PE review. See [moneris.md](../moneris.md) and [payments.md](../payments.md).
- **POS — `POS_DRIVER=sandbox` (default) / `lightspeed` (optional):** simulates menu/table sync, order injection, check sync, webhooks, and sales reconciliation. No live Lightspeed calls. Live enablement requires partner credentials and verification. See [lightspeed.md](../lightspeed.md).
- **SMS — `SMS_DRIVER=log` (default) / `twilio` (optional):** log mode records locally; Twilio remains sandbox/contract-tested in this codebase, with live enablement subject to partner credentials and review. Consent/STOP/suppression rules apply. See [notifications.md](../notifications.md).
- **Email — `MAIL_DRIVER=log` (default):** see above; `smtp` uses your relay, `postmark` is optional.
- **Observability — optional:** blank `SENTRY_DSN`/`OTEL_*` disables exports; the `observability` profile is optional and never required. See [observability.md](../observability.md).

`/v1/meta` reports these modes; UI panels show not-configured states (for example payments/Lightspeed panels) without breaking core service. `pnpm selfhost:doctor` reports misconfiguration before go-live.

## Certified POS / legal-bill boundary

**Vif is not a certified sales recording system (SRS/SRM) and never prints a legal Quebec bill or fiscal invoice.**

- The certified POS/SRS (pilot assumption: Lightspeed Restaurant K-Series, to be verified; fallback: Auphan/Maitre'D or manual check opening in the certified POS) issues the official legal bill/fiscal document. See the [certified POS fallback runbook](../runbooks/certified-pos-fallback.md) and [maison-orme.md](../maison-orme.md).
- Vif prints **kitchen tickets** and **non-fiscal service receipts** only. Legal/fiscal document kinds are rejected in the domain and hub API (`422 legal_bill_not_supported`). Payment confirmations and receipts are explicitly labeled non-fiscal. See [printing.md](../printing.md) and [payments.md](../payments.md).
- Vif stores fiscal references/payload hashes pointing to the certified POS; it does not replace the certified POS's fiscal numbering or legal invoice.
- Before any real Quebec service, verify your certified POS/SRS arrangement and legal-bill workflow with your accountant/counsel; do not use Vif receipts as legal bills.

## Quebec compliance scope (self-hoster responsibilities)

The repository includes Law 25, Bill 96, CASL, tax/tip, consent, retention, and allergen controls for the pilot, but **self-hosting changes who operates the system**:

- **Privacy (Law 25 / PIPEDA):** you become the controller/operator for venue and guest data. Maintain a privacy impact assessment (see [pia.md](../pia.md)), a DPA/subprocessor register for your hosting, backups, email/SMS, storage, observability, and hub choices (see [dpa.md](../dpa.md)), consent capture and withdrawal, retention/deletion (`COMPLIANCE_RETENTION_INTERVAL_HOURS` and the `/settings` compliance panel), breach procedures, and privacy notice/contact.
- **Data residency and transfers:** choose your server location and optional S3/SMTP/Sentry/OTLP endpoints with Canadian residency in mind; prior authorization/transfer assessment is required for transfers outside Canada/Quebec. The repository's Fly.io references are a pilot/hosted reference, not a requirement for self-hosting — your self-hosted Postgres and local storage keep data on your host by default.
- **French language (Bill 96):** the apps default to `fr-CA` with `en-CA` secondary; keep French-first public/staff flows and complete your own French-language review/audit (see [french-audit.md](../french-audit.md)).
- **CASL / notifications:** marketing email/SMS requires express consent and unsubscribe/STOP handling; transactional messages remain subject to your policy. See [notifications.md](../notifications.md) and [compliance.md](../compliance.md).
- **Taxes, tips, and records:** GST/QST (5% + 9.975%), pre-tax neutral tip presets, service-charge treatment, fiscal record retention (6 years), payment references (7 years), audit logs (24 months minimum) are implemented/documented in [compliance.md](../compliance.md); confirm your accounting/legal requirements. Backups follow your own retention/encryption policy; the pilot policy targets 35-day PITR/12 monthly archives when hosted on managed Postgres.
- **Payments/card data:** keep card handling in the certified POS/terminal boundary; never store card data in Vif.
- **No legal advice:** the repo documentation is engineering/compliance scaffolding, not legal advice; have counsel review your real deployment, contracts, privacy notice, and fiscal arrangement.

Related: [configuration.md](./configuration.md), [operations.md](./operations.md), [security-checklist.md](./security-checklist.md), [compliance.md](../compliance.md), [pia.md](../pia.md), [dpa.md](../dpa.md), [printing.md](../printing.md), [venue-hub.md](../venue-hub.md).
