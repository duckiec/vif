# Self-host architecture and network

**Scope:** the v0.1 `deploy/selfhost/compose.yml` stack, its images, persistent storage, startup order, and trust boundaries. The Compose file and Dockerfiles are implemented in `STEP-045`; the CLI is `STEP-046`; images are published by `STEP-047`.

## Components

| Component | Image / build | Exposure | Purpose |
| --- | --- | --- | --- |
| Caddy reverse proxy | Compose-managed Caddy | Public HTTP `8080` (local/LAN) or HTTPS `80`/`443` (domain mode) | Single entry point for web + API; optional TLS; forwards forwarded headers, WebSocket upgrades, and SSE without buffering. |
| Web | `ghcr.io/duckiec/vif-web:${VIF_VERSION:-0.1.0}` | Behind Caddy | Next.js standalone manager web, public booking/QR, status/support, and same-origin `/api/*` proxies to the API. |
| API | `ghcr.io/duckiec/vif-api:${VIF_VERSION:-0.1.0}` | Behind Caddy; `/readyz`, `/v1/meta`, `/socket.io` | NestJS + Fastify REST/Socket.IO API, RLS-backed Postgres access, Redis fan-out, auth, notifications, payments/POS sandbox or optional adapters. |
| KDS | `ghcr.io/duckiec/vif-kds:${VIF_VERSION:-0.1.0}` | `8082` (static site) | Static full-screen kitchen display; talks to the public API URL. |
| Migrations (`migrate`) | API image (one-shot command) | None | Runs pending database migrations **before** the API starts. Migrations only — never seeds demo data. |
| Postgres | Postgres 16 container | Internal network only | Primary data store with forced RLS and `vif_app` runtime role. |
| Redis | Redis 7 container | Internal network only | Realtime fan-out and shared ephemeral state. |
| MinIO (profile `s3`) | Compose-managed MinIO | `9000` S3 API, `9001` console (bind/restrict in production) | Optional local S3-compatible storage for `STORAGE_DRIVER=s3`. |
| Mailpit (profile `mail`) | Compose-managed Mailpit | `1025` SMTP, `8025` web UI (keep on LAN/localhost) | Optional local SMTP capture for `MAIL_DRIVER=smtp` and email testing. |
| Venue Hub (profile `hub`) | `ghcr.io/duckiec/vif-hub:${VIF_VERSION:-0.1.0}` | `4000` on venue LAN | Optional LAN appliance: SQLite outbox, LAN WebSocket/printing, optional cloud sync. Not required for core Vif. |
| Observability (profile `observability`) | Compose-managed observability services | Internal / operator-only | Optional local telemetry stack; blank Sentry/OTLP settings disable export by default. |

All application images are multi-stage, slim, and run as non-root users with healthchecks and graceful shutdown. Image tags are pinned through `VIF_VERSION` (default `0.1.0`); pin an exact semver for reproducible production installs.

## Network diagram

```text
                         Venue LAN / Internet
                                  │
                    ┌─────────────▼─────────────┐
                    │ Caddy reverse proxy        │
                    │ :8080 HTTP (local/LAN)     │
                    │ :80/:443 HTTPS (domain)    │
                    └───────┬─────────────┬──────┘
                            │             │
               web routes   │             │  /v1, /socket.io, probes, /docs
                    ┌───────▼─────┐ ┌─────▼─────────┐
                    │ web :3000   │ │ api :3001      │◄──── KDS :8082 (browser)
                    │ Next standalone│ │ NestJS+Fastify │
                    └───────┬─────┘ └──┬────┬────┬───┘
                            │          │    │    │
             same-origin    │          │    │    └─────────► optional S3/MinIO
             /api/* proxies └──────────┘    │                (profile s3, :9000)
                                           │
                            ┌──────────────┴──────────────┐
                            │                             │
                     ┌──────▼──────┐               ┌──────▼──────┐
                     │ Postgres 16 │               │ Redis 7     │
                     │ internal    │               │ internal    │
                     └──────▲──────┘               └─────────────┘
                            │
                     ┌──────┴──────┐
                     │ migrate job │  one-shot: migrations only, runs before API
                     └─────────────┘

Optional, isolated:
  profile mail  ──► Mailpit :1025 SMTP / :8025 UI  ◄── api (MAIL_DRIVER=smtp)
  profile s3    ──► MinIO :9000 / :9001             ◄── api (STORAGE_DRIVER=s3)
  profile hub   ──► Venue Hub :4000 (LAN trusted)   ──► api /v1/venues/:id/sync/push
  profile observability ──► local telemetry stack   ◄── api/web exports (optional)
```

- **Browser traffic** goes through Caddy. The web app proxies browser calls to the API server-side (`VIF_API_URL`) or via same-origin `/api/*`, so session cookies stay on one origin. API clients (tablet, KDS, hub) use `VIF_PUBLIC_API_URL` directly through Caddy.
- **Realtime** uses `/socket.io` WebSockets (and SSE endpoints for floor/host-board/menu events) through Caddy. The proxy must pass `Upgrade`/`Connection` and must not buffer SSE.
- **Internal services** (Postgres, Redis) are not published on the host. Do not add host port mappings for them on an internet-facing host.
- **Optional profiles** are additive. The default stack has no `s3`, `mail`, `hub`, or `observability` containers running.

## Startup and migration ordering

1. `pnpm selfhost:init --bootstrap` generates `deploy/selfhost/.env` (secrets, public URLs, mode, Caddy site addresses), starts the Compose stack, and runs the first-owner bootstrap. No SMTP, S3, hub, or external vendor account is required.
2. `docker compose -f deploy/selfhost/compose.yml up` starts Postgres and Redis and waits for their healthchecks.
3. The one-shot `migrate` job runs `packages/db` migrations and exits. Compose gates the API on successful job completion.
4. The API starts and binds only after migrations succeed, then reports readiness on `GET /readyz` (Postgres + Redis) and liveness on `GET /healthz`.
5. The web app and KDS become available through Caddy on `8080` and `8082` once the API is healthy.
6. The migration job and production compose **never** run the fictional demo seed. For a real install, `pnpm bootstrap` (wrapped by `selfhost:init`) creates the first tenant/venue/owner; for evaluation only, the demo seed can be requested explicitly with `--demo`/`VIF_SEED_DEMO=1` against a local stack. See [bootstrap.md](../bootstrap.md).

If a migration fails, the API does not start; `pnpm selfhost:logs` and `pnpm selfhost:doctor` show the failing job. Fix the cause or restore the pre-upgrade backup before retrying.

## Persistent volumes

Named Docker volumes survive `pnpm selfhost:down` and container restarts. `docker compose ... down -v` (or similar volume deletion) is destructive.

| Volume | Contents | Backed up by `pnpm selfhost:backup`? |
| --- | --- | --- |
| Postgres data volume | Database files (tenants, venues, guests, orders, payments, audit, etc.) | Yes, via logical database dump plus volume metadata; see [operations.md](./operations.md). |
| Redis data volume (if persistent) | Realtime fan-out/ephemeral keys | Not required for correctness; Redis state is reconstructible. |
| Local storage volume | Files written with `STORAGE_DRIVER=local` (`STORAGE_LOCAL_DIR`) | Yes (part of persistent volumes). |
| Hub data volume (profile `hub`) | SQLite outbox/spool (`HUB_DATA_DIR`) | Yes when the hub profile is used; the hub also has its own backup guidance in [venue-hub.md](../venue-hub.md). |
| Caddy data/config | Certificates and generated Caddy config | Certificates are re-issued on restore if needed; config is generated. |

Backup/restore procedures and pre-upgrade safety are in [operations.md](./operations.md).

## Trust boundaries and security model

| Boundary | What crosses it | Controls |
| --- | --- | --- |
| Internet/LAN ↔ Caddy | Browser, KDS, tablet, hub HTTP/WS/SSE | HTTPS + HSTS in domain mode; local/LAN HTTP is trusted-LAN only. CORS allow-list derived from `VIF_PUBLIC_WEB_URL`/`VIF_PUBLIC_KDS_URL` or `VIF_CORS_ORIGINS`; security headers set by web/API and not stripped by Caddy. |
| Caddy ↔ API/web | Forwarded host/proto/client IP, cookies | `VIF_TRUST_PROXY=1` only behind the trusted proxy; cookies `HttpOnly; SameSite=Lax; Secure` (secure required in HTTPS mode); `VIF_PUBLIC_*` URLs and build-time `NEXT_PUBLIC_API_URL` aligned. |
| API ↔ Postgres | Tenant-scoped queries as `vif_app` | Forced RLS on tenant tables; `vif_app` is non-owner; append-only audit/fiscal grants; database port not published. |
| API ↔ Redis | Realtime pub/sub and ephemeral state | Internal network only; no public exposure. |
| API ↔ local/S3 storage | Uploads/exports/documents | Local volume permissions for non-root container user; S3 bucket private, credentials generated/rotated; MinIO console not exposed to internet. |
| API ↔ SMTP/Postmark/Twilio/vendors | Optional email/SMS/payment/POS calls | Defaults are `log`/`sandbox` (no live calls, no card data). Enabling live providers requires credentials, TLS, webhook secrets, and provider review. |
| Venue Hub ↔ LAN devices | LAN HTTP/WS/printing | Trusted venue VLAN only; never publish port `4000` to the internet; optional `HUB_SYNC_TOKEN` for cloud sync, issued/rotated with `pnpm selfhost:hub-token`. |
| Operator ↔ host/Docker | Env file, backups, Docker socket | `deploy/selfhost/.env` mode `0600`, not committed; backups encrypted off-host; host patched; Docker access is root-equivalent. |

Vif never stores card data (PAN/CVV/expiry/track) and never prints a legal Quebec bill. The certified POS/SRS remains the legal-billing boundary; see [payments.md](../payments.md), [printing.md](../printing.md), and the [certified POS fallback runbook](../runbooks/certified-pos-fallback.md).

## Data flows in brief

- **First-run bootstrap:** operator CLI → one-shot bootstrap against Postgres → tenant/venue/owner created transactionally, one-time password printed once, `auth.bootstrap` audit row written. No email/SMTP required.
- **Sign-in:** browser → Caddy → web/API → Postgres session row + HttpOnly cookie; optional TOTP MFA. Username or email both work.
- **Service flow:** tablet/KDS → public API URL through Caddy → Postgres + Redis fan-out → Kitchen display; Venue Hub optional for LAN offline outbox and printing.
- **Public booking/QR:** anonymous browser → Caddy → web/API public routes with rate limits, capability tokens, and explicit consent capture.
- **Payments:** tablet → API → payment adapter (`sandbox` by default) → non-fiscal receipt/record; legal invoice stays in certified POS.
- **Notifications:** API → `MAIL_DRIVER`/`SMS_DRIVER` adapter → `log` (default), SMTP/Mailpit, Postmark, Twilio, or sandbox contracts.

Related: [configuration.md](./configuration.md), [reverse-proxy.md](./reverse-proxy.md), [providers.md](./providers.md), [security.md](../security.md), [runtime-config.md](../runtime-config.md).
