# Optional cloud deployment reference (Fly.io)

**Status:** Optional reference — **self-hosting does not require Fly.io, a cloud provider, a public domain, or any vendor account.** The supported v0.1 path is the self-host Docker Compose + Caddy kit (`deploy/selfhost/compose.yml`, `docs/selfhost/`). Use this document only if you prefer managed cloud hosting or want to understand the existing pilot deploy wiring.

This reference is derived from the repository's existing Fly.io/deploy artifacts:

- `infra/fly/api.production.toml`, `infra/fly/api.staging.toml`, `infra/fly/web.production.toml`, `infra/fly/web.staging.toml` — Fly app configs (Dockerfile, region, migrations release command, env, HTTP health checks).
- [`deploy/environments.mjs`](../deploy/environments.mjs) — preview/staging/production metadata and the required status-check list.
- [`scripts/deploy.mjs`](../scripts/deploy.mjs) — `flyctl` deploy orchestration with API-first migration/health checks and web health checks; supports `--dry-run`, `--local` (local rehearsal without cloud), and `--pr <N>`.
- `.github/workflows/deploy-production.yml`, `.github/workflows/preview.yml`, and the `deploy-staging` job in `.github/workflows/ci.yml` — optional CD wiring driven by GitHub environments and `FLY_API_TOKEN`.
- [`infra/docker/api.Dockerfile`](../infra/docker/api.Dockerfile) and [`infra/docker/web.Dockerfile`](../infra/docker/web.Dockerfile) — existing image builds used by the Fly reference.

> **Template warning:** the checked-in `infra/fly/*.toml` and `deploy/environments.mjs` files still contain **pilot/reference app names and hostnames**. Treat them as templates: use your own app names, domains, organization, and secret store. Never commit real domains/credentials you do not intend to publish, and never copy pilot secrets. Replace domains with your own (shown below as `example.com` placeholders).

## Reference topology

| Component | Suggested Fly.io setup | Notes |
| --- | --- | --- |
| API | One Fly app, e.g. `vif-api-<env>`, Dockerfile `infra/docker/api.Dockerfile`, `internal_port = 3001`, region chosen for your users (the pilot reference uses `yyz`, Toronto) | Runs as non-root, `release_command = "node packages/db/dist/migrate-cli.js"` applies migrations before the new release gets traffic. Health check `/health` (or `/readyz` for dependency readiness); `/healthz` is liveness only. |
| Web | One Fly app, e.g. `vif-web-<env>`, Dockerfile `infra/docker/web.Dockerfile`, `internal_port = 3000`, health check `/login` | Needs `VIF_API_URL` for server-side route handlers and build-time `NEXT_PUBLIC_API_URL`/`VIF_PUBLIC_API_URL` aligned with the public API URL. |
| KDS (optional) | Static build served from your own CDN/static host or a small Fly app | Build-time `VITE_API_URL`/`VITE_PUBLIC_API_URL` and optional `VITE_HUB_URL` must point at the public API/hub URLs. |
| Postgres | Fly Postgres or an external managed PostgreSQL 16 in a Canadian region | Configure `DATABASE_URL` as a Fly secret. Keep backups/PITR enabled and verify restore; run the migrator with the owner/migration role and runtime with the non-owner `vif_app` role per migrations. |
| Redis | Fly Redis/Upstash or another managed Redis 7 | Configure `REDIS_URL` as a Fly secret; required for Socket.IO fan-out across API instances. |
| Object storage (optional) | S3-compatible bucket (or MinIO on a Fly volume for testing) | Default storage driver is local filesystem; Fly local disks are ephemeral unless mounted. Use S3 for durable uploads/exports in cloud. |
| Email/SMS (optional) | Generic SMTP relay, Postmark, Twilio — or log/sandbox defaults | No email or SMS account is mandatory. Local/log mail and sandbox SMS work without vendors; live sending requires your own provider configuration. |
| Venue Hub (optional) | Runs on the restaurant LAN; connects out to `HUB_CLOUD_API_URL` (`VIF_PUBLIC_API_URL` fallback) when cloud sync is configured | LAN-only mode works with blank `HUB_SYNC_TOKEN`; hub is never required for the cloud API to boot. |

## Environment-driven configuration (no hardcoded domains)

Set URLs, cookies, CORS, and proxy trust through environment configuration; see [`docs/runtime-config.md`](./runtime-config.md) and [`../.env.example`](../.env.example). In production (`NODE_ENV=production` / `VIF_ENV=production`), the API rejects missing/placeholder/short secrets, non-HTTPS public URLs, wildcard/non-HTTPS CORS origins, and invalid cookie settings.

### API app environment

| Variable | Example / rule | Notes |
| --- | --- | --- |
| `NODE_ENV` | `production` | Enables strict production validation; never use local defaults. |
| `VIF_ENV` | `production` or `staging` | Reported by `/v1/meta` and telemetry. |
| `API_HOST` / `API_PORT` | `0.0.0.0` / `3001` | Must bind to `0.0.0.0` in the container. |
| `VIF_PUBLIC_WEB_URL` | `https://app.example.com` | Required in production; HTTPS origin only (no path/query/credentials). |
| `VIF_PUBLIC_API_URL` | `https://api.example.com` | Required in production; used by `/v1/meta`, clients, and CORS derivation. |
| `VIF_PUBLIC_KDS_URL` | `https://kds.example.com` | Optional separate KDS origin; production defaults to the web origin. |
| `VIF_CORS_ORIGINS` | blank (derive) or `https://app.example.com,https://kds.example.com` | Explicit comma-separated HTTPS origins; no wildcards/paths/credentials. |
| `VIF_TRUST_PROXY` | `true` | Set only behind Fly's trusted proxy so `X-Forwarded-For`/`X-Forwarded-Proto` yield the real client IP and rate-limit key. Never enable without a trusted proxy. |
| `VIF_COOKIE_NAME` | `vif_session` | Must match the web build/runtime. |
| `VIF_COOKIE_DOMAIN` | blank (host-only) or `.example.com` | Only set when intentionally sharing cookies across subdomains; must match your web/API hostnames. |
| `VIF_COOKIE_SECURE` | `true` | Defaults to true in production; keep true behind HTTPS. |
| `DATABASE_URL` | secret | Postgres connection string; store with `fly secrets set`, never in `*.toml`. |
| `REDIS_URL` | secret | Redis 7 connection string; store with `fly secrets set`. |
| `AUTH_JWT_SECRET`, `INTEGRATION_ENCRYPTION_KEY`, `LIGHTSPEED_WEBHOOK_SECRET`, `MONERIS_WEBHOOK_SECRET`, `TWILIO_WEBHOOK_SECRET`, `POSTMARK_WEBHOOK_SECRET` | secrets, ≥32 chars with character variety, no placeholders | Required in production because startup validates them; generate unique values per environment. Rotate via `fly secrets set`. |
| `MAIL_DRIVER`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_SECURE`, `SMTP_FROM` | `log` default; `smtp` optional | Only configure if you want email delivery; log mode needs no SMTP account. `SMTP_PASS` is a secret. |
| `SMS_DRIVER`, `PAYMENT_DRIVER`, `POS_DRIVER`, `STORAGE_DRIVER`, `S3_*` | `log`/`sandbox`/`local` defaults; `s3` optional | Optional provider selection; keep sandbox vendors unless you have partner/security approval. `S3_SECRET_KEY` is a secret. |
| `SENTRY_DSN`, `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` | blank or your endpoint | Optional observability; no PII/secrets are sent. `SENTRY_DSN`/OTLP auth headers are secrets. |
| `VIF_RELEASE` | git tag/sha | Injected as a build arg/deploy env for logs, telemetry, and `/v1/meta`. |
| `LOG_LEVEL` | `info` | Do not use debug/trace with real guest data. |

### Web app environment

- `VIF_API_URL` — server-side API base URL used by Next.js route handlers; set to your API origin (e.g. `https://api.example.com` or an internal address if using a private network).
- `VIF_PUBLIC_API_URL` (mapped to `NEXT_PUBLIC_API_URL` at build time) — must equal the browser-visible API origin so CSP `connect-src`, Socket.IO, and cookies align. Rebuild/redeploy web when it changes.
- `PORT=3000`, `NODE_ENV=production`, `VIF_COOKIE_*` matching the API, optional `NEXT_PUBLIC_SENTRY_DSN` build arg.
- KDS build-time `VITE_API_URL`/`VITE_PUBLIC_API_URL` and `VITE_HUB_URL` when building KDS for cloud.

### Secrets handling

- Store all secrets with `fly secrets set -a <api-app> KEY=value` (or your secret manager) and GitHub environment/repository secrets for CI. Never put values in `infra/fly/*.toml`, docs, issues, or shell history.
- Generate independent secrets per environment, for example `openssl rand -base64 48`; do not reuse `.env.example` local defaults in production.
- Rotate by setting the new secret and redeploying; keep session invalidation and webhook rotation steps in your runbook.
- Never enable `OBSERVABILITY_TEST_ROUTE=1` in production; it is staging/preview-only.
- Configure `FLY_API_TOKEN` only as a GitHub secret/environment secret if you use the optional cloud deploy workflows; least-privilege app scopes.

## Deployment, bootstrap, and first verification

1. **Create your own Fly apps/config** (from the `infra/fly/` templates) in your chosen region, or adapt `deploy/environments.mjs`/your own scripts. Replace pilot app names and domains with your own `example.com` hosts; do not hardcode `example.com` in shared config for everyone — use environment values.
2. **Provision Postgres 16 and Redis 7** in your selected region (Canadian region recommended for Quebec data residency) and set `DATABASE_URL`/`REDIS_URL` via `fly secrets set`. Confirm Postgres backups/PITR and Redis persistence/availability.
3. **Set API secrets and public env** through Fly secrets/env (`VIF_PUBLIC_WEB_URL`, `VIF_PUBLIC_API_URL`, `VIF_PUBLIC_KDS_URL`, optional explicit `VIF_CORS_ORIGINS`, `VIF_TRUST_PROXY=true`, cookie vars, strong auth/webhook/integration secrets, optional providers). Set web `VIF_API_URL` and rebuild with matching `NEXT_PUBLIC_API_URL`/`VIF_PUBLIC_API_URL`.
4. **Attach custom domains/TLS** via `flyctl certs add <hostname>` and DNS records, or use your own proxy/CDN. Keep `force_https` and TLS termination at Fly/proxy; confirm `Set-Cookie`/WebSocket/SSE headers survive the proxy. Review [`docs/runtime-config.md`](./runtime-config.md).
5. **Dry-run and deploy:** `node scripts/deploy.mjs staging --dry-run`, then `pnpm deploy:staging` (push to `main` via CI) or `pnpm deploy:production` (after the optional production environment approval). The Fly `release_command` applies migrations before API traffic; `scripts/deploy.mjs` then polls API health and web `/login`. Manual equivalent: `flyctl deploy --remote-only --config <api.toml> --app <api-app>` then web.
6. **Bootstrap the first owner once** against the empty database with the [`docs/bootstrap.md`](./bootstrap.md) CLI (`--tenant`, `--venue`, `--owner`, `--username`; email optional). Run it as a one-off job/machine or `flyctl ssh console` against the release image that includes the CLI, capture the one-time password out-of-band, and never log it. Do not run the demo seed in production; never set `VIF_SEED_DEMO=1`.
7. **Verify:** `GET https://api.example.com/healthz` (liveness), `/readyz` (Postgres+Redis readiness), `/v1/meta` (version/capabilities/adapters/public URLs, no secrets), `/openapi.json`, `/docs`; `https://app.example.com/login` loads French-first; public booking/QR pages resolve for your venue; optional KDS/hub connect with the configured origins. Verify CORS/cookies/WebSocket through a browser and proxy, and confirm `/readyz` is not exposed beyond your trusted network/proxy if that matters to you.

The local rehearsal (`node scripts/deploy.mjs staging --local` or `pnpm deploy:staging:local`) builds production artifacts, runs migrations, starts the compiled API and Next server on loopback, and checks `/health` + `/login` without cloud credentials; use it before spending cloud time.

## Operations: health, backups, upgrades, rollback

- **Health and alerts:** Fly HTTP checks use `/health` (or `/healthz` for liveness); depend on `/readyz` in your monitoring for Postgres/Redis failures. Use structured logs (`fly logs -a <api-app>`) and optional Sentry/OTLP; logs are PII/secret-redacted, but still treat logs as sensitive. Observability dashboard/alerts are available in the app; see [`docs/observability.md`](./observability.md).
- **Scaling:** API is stateless behind `force_https` with `VIF_TRUST_PROXY=true`; Socket.IO uses Redis fan-out. Use sticky sessions or WebSocket-friendly proxy settings if scaling multiple API machines and verify realtime upgrades. Rate-limit buckets are per process (move to Redis for exact multi-instance limits as noted in [`docs/security.md`](./security.md)).
- **Backups:** enable Fly Postgres backups/PITR or your managed provider's automated backups and retention (targets in [`docs/compliance.md`](./compliance.md): 35-day PITR, 12 monthly archives); schedule logical `pg_dump`/snapshot exports to a separate encrypted bucket/region if required by your policy; enable object-storage versioning for S3; back up secrets in your secret manager. Periodically restore into a fresh database/volume and verify migrations, row counts, RLS grants, append-only audit/fiscal tables, and login. The self-host `backup`/`restore` CLI is for Compose deployments and is not a substitute for Fly/managed backups.
- **Upgrades:** pin image tags (for example `ghcr.io/<owner>/vif-api:v0.1.0` and matching web/KDS/hub tags; never `latest` in production). Deploy API first; `release_command` runs forward-only migrations before traffic. Watch `/readyz` and errors; deploy web with matching build-time `VIF_PUBLIC_API_URL`. Keep the previous image tag/digest and a recent backup. For the first public release (`v0.1.0`) test the upgrade flow on a staging clone/candidate tag.
- **Rollback:** Fly keeps prior releases (`fly releases -a <app>` / `flyctl releases rollback <version>` or redeploy the previous pinned image tag) and you can redeploy the previous web image. **Migrations are forward-only:** rolling back app code is safe only while the previous version is compatible with the migrated schema. If a migration is incompatible, fix forward with a new migration or restore the pre-upgrade backup (data loss window = backup/PITR point). Record the decision and verify `/readyz` after rollback.
- **Disaster recovery:** document your RPO/RTO, region, DNS/TLS recovery, secret escrow, and bootstrap/admin recovery (`pnpm admin reset-password --identifier <username-or-email>` via an operator shell); test restoring into a clean environment before relying on it.

## Optional providers and compliance notes

- **No mandatory cloud or vendor account:** local/log mail, local storage, and sandbox POS/payments/SMS are the defaults; configure SMTP/Postmark/Twilio/Lightspeed/Moneris/S3 only if you have accounts and signed terms. Live payments/card data and legal billing remain outside Vif's boundary — the certified POS/SRS issues legal bills and handles card data (see [`docs/compliance.md`](./compliance.md) and [`docs/runbooks/certified-pos-fallback.md`](./runbooks/certified-pos-fallback.md)).
- **Quebec data residency/DPA:** the reference region is Toronto (`yyz`, Canada); if you change region/subprocessors, update your PIA/DPA/subprocessor register ([`docs/dpa.md`](./dpa.md), [`docs/pia.md`](./pia.md)) and privacy notice before real guest data. The fictional pilot pack's assumptions are not legal advice.
- **Security posture:** HTTPS-only public origins, secure HttpOnly cookies, strict CORS allow-list, `VIF_TRUST_PROXY` only behind the Fly/proxy, no secrets in git, no card data, redacted logs. See [`docs/security.md`](./security.md) and the launch checklist in [`docs/launch-checklist.md`](./launch-checklist.md).

## Self-hosted vs optional cloud

| Need | Self-host Compose (default) | Optional Fly.io reference |
| --- | --- | --- |
| Cloud account | None | Fly.io account + `flyctl` |
| Domain/TLS | Optional (Caddy local/LAN HTTP or HTTPS domain mode) | Custom domain + Fly certs/proxy |
| Postgres/Redis | Containers + named volumes | Fly/managed Postgres 16 + Redis 7 |
| Storage/email/vendors | Local/sandbox defaults; optional S3/MinIO, Mailpit/SMTP | Optional S3/SMTP; never required |
| Operations | Self-host CLI doctor/backup/restore/upgrade | Fly releases/backups + your runbook |
| Required for v0.1 | **Yes, the supported path** | **No, optional reference only** |

For day-2 self-host operations and the full verification matrix, use `docs/selfhost/` once `STEP-048` docs are present; this page intentionally does not replace them.
