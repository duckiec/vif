# Self-host configuration reference

All runtime configuration is environment-driven. `pnpm selfhost:init` writes `deploy/selfhost/.env` from `deploy/selfhost/.env.example` with generated secrets, public URLs, driver defaults, and the chosen local/LAN or HTTPS mode. You should not need to hand-edit it for a first install; edit it only for optional profiles or advanced tuning.

- **Never commit `deploy/selfhost/.env`.** Keep it mode `0600` and owned by the operator account.
- The generated `deploy/selfhost/.env` is authoritative for your release; the repository's development template is [`.env.example`](../../.env.example). Some development-only variables below are not used by the Compose stack but are included so every documented variable has a default and security note.
- Production validation (`NODE_ENV=production`) rejects missing, short (`<32` chars), placeholder (`change-me`, `local-only`, `replace-me`), or low-variety secrets for `AUTH_JWT_SECRET`, `INTEGRATION_ENCRYPTION_KEY`, and all four webhook secrets (`LIGHTSPEED`, `MONERIS`, `TWILIO`, `POSTMARK`).
- `/v1/meta` reports effective adapter modes and public URLs (never secrets). `pnpm selfhost:doctor` validates secrets, URLs, DB, Redis, SMTP/storage connectivity, and hub token issues.

## Configuration modes

| Mode | `VIF_ENV` | `VIF_PUBLIC_WEB_URL` / `VIF_PUBLIC_API_URL` | Cookies | Proxy |
| --- | --- | --- | --- | --- |
| Local/LAN HTTP (default, no domain) | `local` | `http://<host-or-lan-ip>:8080` (same origin for web + API behind Caddy) | `VIF_COOKIE_SECURE=false` (HTTP) | `VIF_TRUST_PROXY=1` behind bundled Caddy |
| HTTPS domain | `production` | `https://<your-domain>` origins (both required, no paths/queries/credentials) | `VIF_COOKIE_SECURE=true` | `VIF_TRUST_PROXY=1` behind bundled Caddy |

`NODE_ENV=production` is set by the production images in both modes, so production secret validation always applies. In local/LAN mode `VIF_ENV=local` permits `http://` public URLs and `VIF_ALLOW_INSECURE_HTTP=true` disables browser HTTPS-upgrade/HSTS directives; `VIF_COOKIE_SECURE=false` is required for the session cookie to work over plain HTTP on a LAN. In HTTPS/domain mode keep `VIF_ENV=production` and set `VIF_ALLOW_INSECURE_HTTP=false` (production rejects non-HTTPS public URLs unless the explicit insecure-HTTP opt-in is set). Local/LAN HTTP is for a trusted venue network only - never expose it to the internet. See [reverse-proxy.md](./reverse-proxy.md).

If the browser calls the KDS or tablet on another origin, add those origins to `VIF_CORS_ORIGINS` (comma-separated `scheme://host[:port]`). In production (`VIF_ENV=production`, without the explicit `VIF_ALLOW_INSECURE_HTTP` opt-in) every listed and derived origin must be `https://`; wildcards, paths, credentials, and `http://` origins are rejected at startup.

## Self-host stack

| Variable | Default | Required | Security / notes |
| --- | --- | --- | --- |
| `VIF_VERSION` | `0.1.0` | No | Image tag for `ghcr.io/duckiec/vif-{api,web,kds,hub}`. Pin an exact semver for production; `latest` is published but not recommended for unattended upgrades. |
| `COMPOSE_PROFILES` | blank | No | Standard Docker Compose profile switch; optional values are `s3`, `mail`, `hub`, `observability`. Leave blank for the default no-account stack. |
| `TZ` | `America/Toronto` | No | Container timezone for logs/scheduling. Does not change venue business timezone (`VIF_BOOTSTRAP_TIMEZONE`). |
| `NODE_ENV` | `production` (images) | Set by stack | Enables production secret/cookie/header validation. Do not set to `development` in a deployed stack. |
| `VIF_HTTP_PORT` | `8080` | No | Host port published by Caddy for web + API in local/LAN HTTP mode. Update `VIF_PUBLIC_WEB_URL`/`VIF_PUBLIC_API_URL` to match if changed. HTTPS override uses 80/443. |
| `VIF_KDS_PORT` | `8082` | No | Host port published by Caddy for the KDS site. Update `VIF_PUBLIC_KDS_URL` to match if changed. |
| `VIF_HUB_PORT` | `4000` | No | Host port for the optional Venue Hub profile (`hub`); never expose to the internet. |

Published port defaults (not secrets): web + API through Caddy `8080` (HTTP mode) or `80`/`443` (HTTPS mode), KDS `8082`, optional hub `4000`, MinIO `9000`/`9001`, Mailpit `1025`/`8025`. Change host port mappings only in a documented compose override and update `VIF_PUBLIC_*` URLs to match.

## Public URLs, proxy, and cookies

See [runtime-config.md](../runtime-config.md) for origin validation rules and `/v1/meta` behavior.

| Variable | Default (local dev / stack) | Required | Security / notes |
| --- | --- | --- | --- |
| `VIF_PUBLIC_WEB_URL` | `http://localhost:3000` dev; stack `http://<host>:8080` or `https://<domain>` | **Yes in production** | Browser-facing manager/public origin. Scheme + host + optional port only; no path/query/hash/credentials. Must be `https://` when `VIF_ENV=production`. |
| `VIF_PUBLIC_API_URL` | `http://127.0.0.1:${API_PORT}` dev; stack same origin as web | **Yes in production** | Public API origin returned by `/v1/meta` and used by KDS/tablets/hub. Same origin constraint as above. Keep aligned with `VIF_PUBLIC_WEB_URL` and web build-time API URL. |
| `VIF_PUBLIC_KDS_URL` | `http://localhost:5174` dev; in production defaults to `VIF_PUBLIC_WEB_URL`; stack KDS is `http://<host>:8082` / HTTPS equivalent | No | Optional public KDS origin used for CORS derivation and `/v1/meta`. Must be an origin without a path; `https://` in production. |
| `VIF_CORS_ORIGINS` | blank | No | Comma-separated allow-list. If blank, derived from `VIF_PUBLIC_WEB_URL` + `VIF_PUBLIC_KDS_URL`. Wildcards, paths, credentials, and non-HTTPS origins in production are rejected at startup unless `VIF_ALLOW_INSECURE_HTTP=true`. |
| `VIF_ALLOW_INSECURE_HTTP` | `false` (`true` in local/LAN `.env`) | Local/LAN HTTP only | Explicit opt-in allowing `http://` public URLs/CORS in production mode and removing browser HTTPS-upgrade/HSTS directives. Keep `false` with `VIF_ENV=production` for HTTPS/domain or internet-facing deployments. |
| `VIF_SITE_ADDRESS` | `:8080` local; `<domain>` HTTPS | Caddy | Caddy site address for web + API. `:8080` binds any host on the internal port for local/LAN HTTP; a bare domain enables Caddy automatic HTTPS. |
| `VIF_KDS_SITE_ADDRESS` | `:8082` local; `kds.<domain>` HTTPS | Caddy | Caddy site address for KDS. Use a DNS name/subdomain for HTTPS; local mode uses `:8082`. |
| `VIF_TRUST_PROXY` | `0` / `false` | Set `1`/`true` behind Caddy | Enables parsing `X-Forwarded-*` for client IP and rate limits. Only enable when every request arrives through a trusted proxy; otherwise clients can spoof forwarded headers. |
| `VIF_COOKIE_NAME` | `vif_session` | No | Letters/digits/underscore/hyphen, 1–64 chars. Must match between API and web build/runtime. |
| `VIF_COOKIE_DOMAIN` | blank (host-only) | No | Optional cookie domain such as `.example.com`; validated at startup. Prefer host-only for single-host installs. |
| `VIF_COOKIE_SECURE` | `true` when `NODE_ENV=production`, else `false` | Yes in local/LAN HTTP mode (`false`) | Boolean `true/false`, `1/0`, `yes/no`, `on/off`. Must be `false` for HTTP LAN mode and `true` for HTTPS; a `Secure` cookie over HTTP prevents login. |
| `VIF_API_URL` | `http://127.0.0.1:3001` dev; stack uses internal API URL | Internal | Next.js server-side proxy target. Alias `API_URL`; `VIF_PUBLIC_API_URL` is the fallback. Do not include credentials. |
| `EXPO_PUBLIC_API_URL` | `http://127.0.0.1:3001` | No | Tablet (Expo) API base URL. Set to the public API URL for the venue tablet build. |
| `NEXT_PUBLIC_API_URL` | derived from `VIF_PUBLIC_API_URL` | Build/runtime | Web browser CSP/realtime endpoint. Must match the public API origin or CSP `connect-src` blocks realtime. Not a secret. |
| `VITE_API_URL` | API fallback | Build-time (KDS) | KDS build-time API endpoint. |
| `VITE_HUB_URL` | `http://hub.local:4000` | Build-time (KDS) | KDS build-time hub discovery URL; only relevant with the optional hub. |

## Auth, secrets, and first-run bootstrap

| Variable | Default | Required | Security / notes |
| --- | --- | --- | --- |
| `AUTH_JWT_SECRET` | local-only dev value; generated by `selfhost:init` | **Yes in production** | Session JWT signing secret; generate ≥32 chars with high variety. Never reuse the dev placeholder; rotating it invalidates active sessions. |
| `AUTH_SESSION_TTL_SECONDS` | `43200` (12 h) | No | Positive integer; shorter TTL reduces stolen-session window. |
| `AUTH_MFA_CHALLENGE_TTL_SECONDS` | `300` | No | Positive integer; short-lived MFA challenge window. |
| `AUTH_INVITE_TTL_HOURS` | `168` (7 days) | No | Positive integer; how long copyable invite links stay valid. |
| `VIF_BOOTSTRAP_TENANT_NAME` | `Vif` (`selfhost:init`) | No | Tenant name for `pnpm bootstrap`/`selfhost:init`; CLI flag wins. Not a secret. |
| `VIF_BOOTSTRAP_VENUE_NAME` | `Main Venue` (`selfhost:init`) | No | Venue name; CLI flag wins. |
| `VIF_BOOTSTRAP_OWNER_NAME` | `Owner` (`selfhost:init`) | No | Owner display name; CLI flag wins. |
| `VIF_BOOTSTRAP_USERNAME` | `owner` (`selfhost:init`) | No | Owner username (lowercase, 3-32 chars, `[a-z0-9][a-z0-9._-]*`). Required identity for username-first login. |
| `VIF_BOOTSTRAP_EMAIL` | blank | No | Optional owner email/login alias. No verification gate or SMTP required. |
| `VIF_BOOTSTRAP_PASSWORD` | generated 24-char password | No | Optional supplied owner password; not echoed. Avoid env storage of real passwords when an interactive prompt is possible. |
| `VIF_BOOTSTRAP_LOCALE` | `fr-CA` | No | Owner locale (`fr-CA` default, `en-CA`). |
| `VIF_BOOTSTRAP_TIMEZONE` | `America/Toronto` | No | Venue timezone used for service days/close/reports. |
| `VIF_ADMIN_IDENTIFIER` | interactive prompt | No | Identifier (username or email) for offline admin recovery via `pnpm admin`; not used unless the command runs. |
| `VIF_ADMIN_PASSWORD` | generated 24-char password | No | Optional recovery password for `pnpm admin`; avoid leaving it in env files. |
| `VIF_SEED_DEMO` | `0` | **Never in production** | Set only for explicit local/demo seeding (`--demo`). Production compose never auto-seeds fictional Maison Orme data. |
| `INTEGRATION_ENCRYPTION_KEY` | local-only dev value; generated by `selfhost:init` | **Yes in production** | AES-256-GCM key protecting stored vendor OAuth tokens; ≥32 chars, high variety, backed up with the database (tokens become unreadable without it). |

## Database and Redis

| Variable | Default | Required | Security / notes |
| --- | --- | --- | --- |
| `POSTGRES_USER` | `vif` | Stack-managed | Database owner/init role. Do not expose Postgres port publicly. Use generated credentials in self-host. |
| `POSTGRES_PASSWORD` | generated by `selfhost:init` | **Yes** | Strong random password; never reuse dev `vif`/`vif`. |
| `POSTGRES_DB` | `vif` | Stack-managed | Database name. |
| `POSTGRES_PORT` | `5432` (dev) | No | Host port in local dev only; Compose self-host keeps Postgres internal. |
| `DATABASE_URL` | `postgresql://vif:vif@localhost:5432/vif` dev; compose internal URL | **Yes** | Connection string with credentials; keep internal to the Compose network. `vif_app` runtime role remains non-owner with forced RLS. Never log or commit. |
| `DATABASE_POOL_MAX` | `10` | No | Connection pool per API process; size below Postgres `max_connections` for your host. |
| `REDIS_PORT` | `6379` (dev) | No | Host port in local dev only; Compose keeps Redis internal. |
| `REDIS_URL` | `redis://localhost:6379` dev; compose internal URL | **Yes in production** | Realtime fan-out. Internal network only; no public Redis exposure (no auth in default dev Redis). |

## Storage (`STORAGE_DRIVER`)

| Variable | Default | Required | Security / notes |
| --- | --- | --- | --- |
| `STORAGE_DRIVER` | `local` | No | `local` (persistent volume, default) or `s3` (S3-compatible/MinIO, optional). No vendor account needed for `local`. |
| `STORAGE_LOCAL_DIR` | generated stack volume path (persistent volume); local dev directory when unset | When `STORAGE_DRIVER=local` | Must be writable by the non-root API user and on a persistent volume so uploads/exports survive restarts. Included in backups. Set restrictive directory permissions. |
| `S3_ENDPOINT` | `http://localhost:9000` dev; stack `http://minio:9000` with profile `s3` | When `STORAGE_DRIVER=s3` | S3 API endpoint. Use HTTPS for external S3; restrict MinIO console. |
| `S3_REGION` | `us-east-1` | When `STORAGE_DRIVER=s3` | Signing region; match your provider/bucket (choose Canadian region for Canadian residency when available). |
| `S3_BUCKET` | `vif-local` dev; generated stack bucket | When `STORAGE_DRIVER=s3` | Private bucket; block public access. |
| `S3_ACCESS_KEY` | `vif-minio` dev; generated stack secret | When `STORAGE_DRIVER=s3` | Access key ID; generated random value in self-host. |
| `S3_SECRET_KEY` | `vif-minio-local` dev; generated stack secret | When `STORAGE_DRIVER=s3` | Secret access key; ≥32 chars in production, never committed or logged. |
| `S3_PORT` | `9000` | No | MinIO host API port (profile `s3`); do not expose to internet unless intentionally terminating TLS in front of it. |
| `S3_CONSOLE_PORT` | `9001` | No | MinIO console host port; restrict to operator/localhost or disable external mapping. |
| `S3_CONSOLE_URL` | `http://localhost:9001` | No | Operator-facing console URL (documentation/UI convenience only; not a secret). |

## Email (`MAIL_DRIVER`) and Mailpit

| Variable | Default | Required | Security / notes |
| --- | --- | --- | --- |
| `MAIL_DRIVER` | `log` | No | `log` (default; no external delivery), `smtp` (Mailpit or standard relay), or `postmark` (optional vendor). Email is optional for identity; copyable invites and CLI recovery work without SMTP. |
| `SMTP_HOST` | `localhost` dev; `mailpit` in stack `mail` profile | When `MAIL_DRIVER=smtp` | Relay hostname/internal service name. No SMTP credentials needed for Mailpit on a trusted network. |
| `SMTP_PORT` | `1025` | When `MAIL_DRIVER=smtp` | Relay port (`1025` Mailpit, `587` submission, `465` implicit TLS). |
| `SMTP_USER` | blank | Optional | SMTP auth username for a relay; leave blank for Mailpit. Never log/commit. |
| `SMTP_PASS` | blank | Optional | SMTP auth password/token; never log/commit. Use an app-specific credential. |
| `SMTP_SECURE` | `false` | No | `true` for implicit TLS (usually port 465), `false` for STARTTLS on 587 or plaintext Mailpit on localhost. Plaintext relay should only be used on a trusted local network. |
| `SMTP_FROM` | `reservations@maison-orme.example` dev; set a real sender for relays | When `MAIL_DRIVER=smtp` | Envelope/From address verified by your relay. Must be a domain you control for production delivery. The development template's `SMTP_FROM_EMAIL` is the legacy alias for the same setting. |
| `SMTP_FROM_EMAIL` | `reservations@maison-orme.example` | Dev template only | Legacy development alias for the From address; prefer `SMTP_FROM` in self-host. |
| `MAILPIT_UI_PORT` | `8025` | No | Mailpit web UI host port (profile `mail`); keep on localhost/LAN, never public. |
| `MAILPIT_URL` | `http://localhost:8025` | No | Operator link to Mailpit UI; not used for delivery. |

For `MAIL_DRIVER=postmark`, the existing Postmark sandbox/vendor settings also apply:

| Variable | Default | Required | Security / notes |
| --- | --- | --- | --- |
| `POSTMARK_MODE` | `sandbox` | No | Existing notification integration mode; `sandbox` is the only tested mode (no live vendor calls in tests). Live vendor enablement requires separate review. |
| `POSTMARK_SERVER_TOKEN` | blank | Optional (`postmark`) | Reserved partner token; never commit/log. |
| `POSTMARK_FROM_EMAIL` | `reservations@maison-orme.example` | Optional | Sender address for Postmark notifications. |
| `POSTMARK_FROM_NAME` | `Maison Orme` | Optional | Sender display name; replace fictional name in real deployments. |
| `POSTMARK_WEBHOOK_SECRET` | local-only dev value; generated by `selfhost:init` | **Yes in production** | HMAC-SHA256 verification for Postmark webhooks; ≥32 chars, high variety. |

## SMS, payments, and POS

| Variable | Default | Required | Security / notes |
| --- | --- | --- | --- |
| `SMS_DRIVER` | `log` | No | `log` (default, no external SMS) or `twilio` (optional vendor). No SMS account needed. |
| `PAYMENT_DRIVER` | `sandbox` | No | `sandbox` (default deterministic Moneris contract fake, no live calls) or `moneris` (optional live-capable partner adapter, requires onboarding/review). |
| `POS_DRIVER` | `sandbox` | No | `sandbox` (default deterministic Lightspeed contract fake) or `lightspeed` (optional partner adapter). Certified POS/SRS still issues legal bills. |
| `LIGHTSPEED_MODE` | `sandbox` | No | Existing integration mode; only `sandbox` is supported/tested. No live Lightspeed calls in tests/local defaults. |
| `LIGHTSPEED_API_URL` | blank | Optional | Reserved partner endpoint; unused in sandbox. Use HTTPS. |
| `LIGHTSPEED_CLIENT_ID` / `LIGHTSPEED_CLIENT_SECRET` | blank | Optional | Reserved partner OAuth credentials; never commit/log. |
| `LIGHTSPEED_WEBHOOK_SECRET` | local-only dev value; generated | **Yes in production** | HMAC-SHA256 secret for `x-lightspeed-signature`; ≥32 chars, high variety. |
| `MONERIS_MODE` | `sandbox` | No | Existing integration mode; only `sandbox` is supported/tested. No live Moneris calls or card data. |
| `MONERIS_STORE_ID` / `MONERIS_API_TOKEN` | blank | Optional | Reserved partner credentials; never commit/log. |
| `MONERIS_WEBHOOK_SECRET` | local-only dev value; generated | **Yes in production** | HMAC-SHA256 secret for `x-moneris-signature`; ≥32 chars, high variety. |
| `MONERIS_OFFLINE_LIMIT_CENTS` | `10000` ($100) | No | Store-and-forward limit per offline payment intent; tune to venue policy. |
| `TWILIO_MODE` | `sandbox` | No | Existing integration mode; only `sandbox` is supported/tested. |
| `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN` | blank | Optional | Reserved partner credentials; never commit/log. |
| `TWILIO_FROM_NUMBER` | `+15145550100` | Optional | Sandbox sender number; replace with a real provisioned number when live enablement is reviewed. |
| `TWILIO_WEBHOOK_SECRET` | local-only dev value; generated | **Yes in production** | HMAC-SHA256 secret for `x-twilio-signature`; ≥32 chars, high variety. |
| `NOTIFICATION_RECIPIENT_HOURLY_LIMIT` | `8` | No | Per guest/channel/hour outbound cap. |
| `NOTIFICATION_VENUE_MINUTE_LIMIT` | `120` | No | Per venue/channel/minute outbound cap. |

The default `sandbox`/`log` drivers need no account and make no live vendor calls. Vif never stores card data; payment confirmation is non-fiscal. See [providers.md](./providers.md), [notifications.md](../notifications.md), [lightspeed.md](../lightspeed.md), [moneris.md](../moneris.md), and [payments.md](../payments.md).

## Venue Hub (optional profile `hub`)

Hub variables configure the Venue Hub appliance/service. They are only needed with the optional `hub` profile or a dedicated hub host; LAN-only mode works without a token.

| Variable | Default | Required | Security / notes |
| --- | --- | --- | --- |
| `HUB_HOST` | `0.0.0.0` | No | LAN bind address inside hub container/appliance. Keep on trusted LAN only. |
| `HUB_PORT` | `4000` | No | Hub HTTP/WS port. Never publish to the WAN. |
| `HUB_DATA_DIR` | `.hub-data` dev; hub volume path in stack | No | SQLite DB + print spool root; persistent volume, included in backups when profile used. |
| `HUB_DB_PATH` | `<data>/hub.sqlite` | No | Optional explicit SQLite path override. |
| `HUB_SPOOL_DIR` | `<data>/spool` | No | Optional print spool directory override. |
| `HUB_VENUE_ID` | `ven_maison_orme` (dev/seed) | Set for real venue | Venue identifier the hub serves; set to your real venue id. |
| `HUB_VENUE_NAME` | `Maison Orme` | Set for real venue | Display name; replace fictional default. |
| `HUB_INSTANCE_NAME` | `Vif Hub Maison Orme` | No | mDNS instance name. |
| `HUB_INSTANCE_ID` | `hub_<venueId>` | No | Hub discovery identity. |
| `HUB_DEVICE_ID` | `hub:<instanceId>` | No | Device identifier sent to cloud sync API. |
| `HUB_CLOUD_API_URL` | `http://127.0.0.1:3001` dev; public API URL in stack | No | Cloud API base URL; `VIF_PUBLIC_API_URL` fallback. Use HTTPS outside loopback/LAN. |
| `HUB_SYNC_TOKEN` | blank | No (blank = LAN-only) | Bearer token for `/sync/push`. Generate/rotate with `pnpm selfhost:hub-token`; never commit/log. Blank runs LAN-only with no cloud sync. |
| `HUB_SYNC_INTERVAL_MS` | `5000` | No | Sync polling interval. |
| `HUB_SYNC_BATCH_SIZE` | `50` | No | Outbox batch size (max 100). |
| `HUB_SYNC_TIMEOUT_MS` | `8000` | No | Request timeout per push. |
| `HUB_SYNC_MAX_ATTEMPTS` | `6` | No | Failures before an entry moves to DLQ. |
| `HUB_SYNC_LAG_WARN_MS` | `60000` | No | Pending age that marks hub health degraded. |
| `HUB_MDNS_ENABLED` | `1` | No | mDNS advertisement (`_vif-hub._tcp.local`); needs UDP 5353 on LAN. |
| `HUB_MDNS_HOST` | `hub.local` | No | Advertised hostname; resolve in containers/hosts if needed. |
| `HUB_PRINTER_MODE` | `sandbox` | No | Single-printer default (`sandbox`, `disabled`, or as configured by `HUB_PRINTERS`). No live printer needed. |
| `HUB_PRINTER_ID` | `default` | No | Default printer id. |
| `HUB_PRINTER_NAME` | `Pass` | No | Default printer display name. |
| `HUB_PRINTERS` | blank | No | JSON array of Epson/Star TCP, emulator, sandbox, or disabled printers; overrides the single-printer defaults. |
| `HUB_PRINTER_ROUTES` | `{}` | No | JSON station → printer route overrides. |
| `HUB_PRINT_LOCALE` | `fr-CA` | No | Kitchen ticket/receipt language. |
| `HUB_PRINT_TIMEZONE` | `America/Toronto` | No | Ticket timestamp timezone. |
| `HUB_PRINT_INTERVAL_MS` | `2000` | No | Print spooler poll interval. |
| `HUB_LOG_LEVEL` | `info` | No | Pino log level for the hub. |
| `HUB_LOG_FILE` | blank (stdout JSON) | No | Optional JSON-lines log file; avoid PII and protect file permissions. |
| `HUB_EVENT_RETENTION` | `5000` | No | Per-venue WebSocket replay events retained in SQLite. |
| `HUB_MIN_FREE_MB` | `256` | No | Free-space threshold before hub health degrades. |
| `HUB_WS_HEARTBEAT_MS` | `15000` | No | WebSocket ping interval. |
| `HUB_ENV_FILE` | blank | No | Optional env file path (appliance installer); keep mode `0600`. |

See [venue-hub.md](../venue-hub.md) and [printing.md](../printing.md) for hub behavior, mDNS, printer JSON, and appliance installation.

## Security, rate limits, and compliance

| Variable | Default | Required | Security / notes |
| --- | --- | --- | --- |
| `SECURITY_RATE_LIMIT_PER_MINUTE` | `1000` | No | Global per-IP fixed-window limit. Higher values weaken DoS protection; `/health*` is exempt. |
| `SECURITY_AUTH_RATE_LIMIT_PER_MINUTE` | `100` | No | Auth/invite per-IP limit layered on global; account lockout still applies. |
| `SECURITY_PUBLIC_EXPORT_RATE_LIMIT_PER_MINUTE` | `60` | No | Public capability export/download limit. |
| `COMPLIANCE_RETENTION_INTERVAL_HOURS` | `24` | No | Scheduled guest retention/anonymization cadence; `0` disables the scheduler (manual endpoint still works). Set a policy-approved value. |

Rate-limit buckets are per API process; keep one API replica unless you move limits to Redis/review the impact.

## Observability

All observability exports are optional and disabled when blank. `SENTRY_DSN`/`NEXT_PUBLIC_SENTRY_DSN` and OTLP endpoints are outbound calls to third parties if you configure them; review your subprocessor/transfer obligations.

| Variable | Default | Required | Security / notes |
| --- | --- | --- | --- |
| `VIF_ENV` | `development` dev; `local` or `production` in self-host | Set by mode | Environment label used in logs/traces/Sentry. `production` enforces HTTPS public URLs unless `VIF_ALLOW_INSECURE_HTTP=true` is explicitly set. |
| `VIF_RELEASE` | `dev` (or `GITHUB_SHA`) | Set by release/stack | Release/version label; injected by images/release workflow. |
| `LOG_LEVEL` | `info` (`silent` in tests) | No | `fatal|error|warn|info|debug|trace|silent`. Use `info` in production; sensitive fields are redacted. |
| `OTEL_SERVICE_NAME` | `vif-api` | No | OpenTelemetry service name. |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | blank | No | OTLP/HTTP endpoint; blank drops spans while preserving trace ids. |
| `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` | blank | No | Overrides the traces endpoint. |
| `OBSERVABILITY_TEST_ROUTE` | `0` | No | `1` enables `/internal/observability/test-error` only when `VIF_ENV != production`; never enable in production. |
| `SENTRY_DSN` | blank | No | API Sentry DSN; PII scrubbed. Blank disables Sentry. |
| `OBSERVABILITY_ALERT_INTERVAL_SECONDS` | `60` | No | Background alert evaluation interval; `0` disables scheduled evaluation. |
| `OBSERVABILITY_STATUS_VENUE_ID` | `ven_maison_orme` | Set for real venue | Public `/status` venue id; change from the fictional demo value. |
| `NEXT_PUBLIC_SENTRY_DSN` | blank | No | Browser Sentry DSN; baked at web build/runtime, blank disables. |

## Web, tablet, and KDS build/runtime extras

These are used by apps/tests or build-time configuration; `selfhost:init` generates matching values for the stack where needed.

| Variable | Default | Required | Security / notes |
| --- | --- | --- | --- |
| `API_HOST` | `127.0.0.1` dev; `0.0.0.0` in containers | Stack/container | API bind address. Do not publish API directly outside the Compose network. |
| `API_PORT` | `3001` | Stack/container | Internal API port used by web/API containers. |

`EXPO_PUBLIC_HUB_URL`, `VITE_PUBLIC_API_URL`, and `VITE_PUBLIC_HUB_URL` are supported aliases for the tablet/KDS public API/hub URLs in [runtime-config.md](../runtime-config.md); set them in builds that use those surfaces. All public URLs must be origins without paths or credentials.

## Secrets handling summary

- **Generated by `pnpm selfhost:init` / `--bootstrap`:** `AUTH_JWT_SECRET`, `INTEGRATION_ENCRYPTION_KEY`, all four webhook secrets, Postgres/S3 credentials, and (with `--bootstrap`) the first owner one-time password. The password is printed once; store it in a password manager.
- **Never commit or share:** `deploy/selfhost/.env`, backup archives, database dumps, `HUB_SYNC_TOKEN`, SMTP/S3/vendor credentials, one-time credentials, and any exported guest/audit data.
- **Rotate:** credentials after suspected exposure or staff departure; `pnpm selfhost:hub-token` rotates the hub token; rotating `AUTH_JWT_SECRET` signs users out; changing `INTEGRATION_ENCRYPTION_KEY` without re-encrypting stored tokens breaks vendor connections.
- **Back up:** `INTEGRATION_ENCRYPTION_KEY` and `deploy/selfhost/.env` must be recoverable with the database backup, or stored vendor tokens cannot be decrypted after a total host loss. Keep the env backup encrypted and separate from the database backup if possible.
