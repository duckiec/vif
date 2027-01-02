# Vif self-host Docker Compose kit (STEP-045)

Run Vif on one machine with Docker Compose, no cloud account and no domain
required. The default stack is Postgres, Redis, a one-shot migration job, the
API, the manager web app, the static KDS, and Caddy as the single entrypoint.
Optional profiles add MinIO, Mailpit, the Venue Hub, and local Grafana LGTM
observability. No vendor account (S3, SMTP, payments, POS, hub cloud sync) is
required by default.

## Files

| Path | Purpose |
| --- | --- |
| [`compose.yml`](./compose.yml) | Default stack + optional profiles `s3`, `mail`, `hub`, `observability`. |
| [`compose.https.yml`](./compose.https.yml) | Optional override publishing ports `80`/`443` for Caddy HTTPS. |
| [`.env.example`](./.env.example) | Compose environment template. Copy to `deploy/selfhost/.env`. |
| [`Caddyfile`](./Caddyfile) | Same-origin reverse proxy for web+API and KDS, WebSocket/SSE, security headers. |
| [`kds.nginx.conf`](./kds.nginx.conf) | Static SPA server baked into the KDS image. |

Production images are built from repo-root build contexts:

- `apps/api/Dockerfile` → `ghcr.io/duckiec/vif-api:${VIF_VERSION:-0.1.0}` (also runs `migrate`)
- `apps/web/Dockerfile` → `ghcr.io/duckiec/vif-web:${VIF_VERSION:-0.1.0}` (Next.js standalone)
- `apps/kds/Dockerfile` → `ghcr.io/duckiec/vif-kds:${VIF_VERSION:-0.1.0}` (static nginx-unprivileged)
- `apps/hub/Dockerfile` → `ghcr.io/duckiec/vif-hub:${VIF_VERSION:-0.1.0}` (optional profile)

All images are multi-stage, slim, non-root, healthchecked, and built from the
frozen pnpm lockfile with production dependencies only. Override the tag with
`VIF_VERSION` and add `--pull` / `--no-build` to run published images.

## Quick start (local/LAN HTTP)

1. Copy and edit the environment file:

   ```bash
   cp deploy/selfhost/.env.example deploy/selfhost/.env
   # Replace every CHANGE_ME value, e.g.:
   #   openssl rand -hex 32
   ```

   Set `VIF_PUBLIC_WEB_URL`, `VIF_PUBLIC_API_URL` and `VIF_PUBLIC_KDS_URL` to
   the hostname/IP clients will use (for example `http://192.168.1.20:8080`
   and `http://192.168.1.20:8082` on a LAN). The defaults are `localhost`.

2. Start the stack (builds local images on first run):

   ```bash
   docker compose -f deploy/selfhost/compose.yml up -d --build
   docker compose -f deploy/selfhost/compose.yml ps
   ```

3. Verify health and entrypoints:

   ```bash
   curl http://localhost:8080/readyz      # API readiness (Postgres + Redis)
   curl http://localhost:8080/healthz     # API liveness
   curl http://localhost:8080/v1/meta     # version, URLs, adapter modes
   curl http://localhost:8082/            # KDS static shell
   open http://localhost:8080/login       # manager web
   open http://localhost:8082             # KDS
   ```

4. Create the first owner (no SMTP, no demo fixtures):

   ```bash
   docker compose -f deploy/selfhost/compose.yml run --rm api \
     node node_modules/@vif/db/dist/bootstrap-cli.js \
     --tenant "Mon Restaurant" --venue "Salle principale" \
     --owner "Propriétaire" --username proprietaire
   ```

   The command runs pending migrations if needed, refuses an already
   initialized database, and prints a one-time password. The default stack
   never runs the demo data seed.

## Ports and routing (frozen contract)

| Host port | Default | Service | Notes |
| --- | --- | --- | --- |
| `VIF_HTTP_PORT` | `8080` | Caddy | Web + API same origin: `/v1/*`, `/health`, `/healthz`, `/readyz`, `/openapi.json`, `/docs`, `/socket.io/*` → API; everything else → web. |
| `VIF_KDS_PORT` | `8082` | Caddy | KDS static app + same-origin `/v1/*`, health/docs, `/socket.io/*` → API. |
| `HUB_PORT` | `4000` | Hub (`--profile hub`) | LAN hub HTTP + WebSocket. |
| `S3_PORT` / `S3_CONSOLE_PORT` | `9000` / `9001` | MinIO (`--profile s3`) | Bound to `127.0.0.1`; API reaches `http://minio:9000`. |
| `SMTP_PORT` / `MAILPIT_UI_PORT` | `1025` / `8025` | Mailpit (`--profile mail`) | Bound to `127.0.0.1`; API reaches `mailpit:1025`. |
| `OBSERVABILITY_UI_PORT` | `3000` | Grafana LGTM (`--profile observability`) | UI bound to `127.0.0.1`; OTLP gRPC `4317`, HTTP `4318`. |

Postgres and Redis have no host port mappings; they are only reachable on the
Compose network. Named volumes persist `postgres_data`, `redis_data`,
`storage_data` (`/data/storage`), `caddy_data`/`caddy_config`, plus
`minio_data`, `hub_data`, and `observability_data` when those profiles run.

`migrate` is a one-shot service that runs
`node node_modules/@vif/db/dist/migrate-cli.js` after Postgres is healthy. The
API waits on `depends_on: condition: service_completed_successfully`, so schema
migrations always finish before the API starts.

## Optional profiles

Enable any combination by adding flags to every Compose command, for example
`docker compose -f deploy/selfhost/compose.yml --profile mail --profile hub up -d`.

### `--profile mail` (Mailpit)

Mailpit captures SMTP locally and shows messages at
`http://localhost:8025`. To route application mail to it, set in
`deploy/selfhost/.env`:

```dotenv
MAIL_DRIVER=smtp
SMTP_HOST=mailpit
SMTP_PORT=1025
SMTP_SECURE=false
```

The default `MAIL_DRIVER=log` needs no SMTP server at all.

### `--profile s3` (MinIO)

MinIO provides S3-compatible storage and a console at
`http://localhost:9001`. To use it, set:

```dotenv
STORAGE_DRIVER=s3
S3_ENDPOINT=http://minio:9000
S3_ACCESS_KEY=vif-minio
S3_SECRET_KEY=<strong secret>
S3_BUCKET=vif-selfhost
S3_REGION=us-east-1
```

Create the bucket in the MinIO console (or with `mc`) before switching
`STORAGE_DRIVER=s3`. The default `STORAGE_DRIVER=local` persists files in the
`storage_data` volume and needs no S3 service.

### `--profile hub` (Venue Hub)

The hub listens on `http://localhost:4000` (health at `/health`) and stores
SQLite/spool data in `hub_data`. It runs LAN-only when `HUB_SYNC_TOKEN` is
blank and reaches the API at `http://api:3001`. Set `HUB_VENUE_ID`,
`HUB_VENUE_NAME`, printer settings, and (only if cloud sync is wanted)
`HUB_SYNC_TOKEN`. mDNS is disabled inside the bridge network by default; use
port mapping/DNS or a host network deployment for discovery.

### `--profile observability` (Grafana LGTM)

`grafana/otel-lgtm` bundles an OTLP collector with Grafana, Prometheus, Loki,
and Tempo; no external account is needed. Set
`OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-lgtm:4318` and restart the API to
export traces. Open `http://localhost:3000` and sign in with
`GRAFANA_ADMIN_USER` / `GRAFANA_ADMIN_PASSWORD` from `.env` (change the
default).

## Optional HTTPS / domain mode

HTTPS mode uses Caddy automatic certificates (Let's Encrypt), so the host must
have DNS pointing at it and ports `80`/`443` reachable:

```dotenv
VIF_SITE_ADDRESS=vif.example.ca
VIF_KDS_SITE_ADDRESS=kds.vif.example.ca
VIF_PUBLIC_WEB_URL=https://vif.example.ca
VIF_PUBLIC_API_URL=https://vif.example.ca
VIF_PUBLIC_KDS_URL=https://kds.vif.example.ca
VIF_ENV=production
VIF_ALLOW_INSECURE_HTTP=false
VIF_COOKIE_SECURE=true
# Optional across subdomains:
VIF_COOKIE_DOMAIN=.example.ca
```

Then rebuild and start with the HTTPS override:

```bash
docker compose -f deploy/selfhost/compose.yml \
  -f deploy/selfhost/compose.https.yml up -d --build
```

Caddy redirects HTTP to HTTPS, terminates TLS, forwards `X-Forwarded-*`
(`VIF_TRUST_PROXY=true`), keeps WebSocket upgrades for `/socket.io/*`, and
disables buffering for SSE streams (`flush_interval -1`).

**Local/LAN HTTP mode:** the Compose template sets `VIF_ENV=local` and
`VIF_ALLOW_INSECURE_HTTP=true` explicitly for local/LAN HTTP deployments
(`http://localhost:8080` / `http://<lan-ip>:8080`). This keeps production
secret validation enabled but allows HTTP public URLs and disables the
browser's HTTPS-upgrade/HSTS directives so the stack works without a domain or
TLS. For any internet-facing deployment use HTTPS/domain mode above and set
`VIF_ENV=production` + `VIF_ALLOW_INSECURE_HTTP=false`; without the opt-in,
production startup rejects non-HTTPS public URLs and CORS origins. See
[`docs/runtime-config.md`](../../docs/runtime-config.md).

## Build-time vs runtime configuration

| Setting | Where it is read | Change requires |
| --- | --- | --- |
| `VIF_API_URL=http://api:3001` | Web server route handlers/proxies at runtime | Restart |
| `VIF_PUBLIC_API_URL` / `NEXT_PUBLIC_API_URL` | Web `next.config.ts` CSP + browser bundle at **build time** | `docker compose build web` |
| `VIF_COOKIE_NAME` / `_DOMAIN` / `_SECURE` | Web build + runtime and API env | Rebuild `web` if changed |
| `VITE_API_URL` (`/` = same-origin via Caddy) | KDS Vite bundle at **build time** | `docker compose build kds` |
| `VITE_HUB_URL` | KDS browser→LAN hub URL at **build time** | `docker compose build kds` |
| `VIF_SITE_ADDRESS` / `VIF_KDS_SITE_ADDRESS` | Caddyfile at container start | Restart `caddy` |

Because the browser reaches web and API through the same Caddy origin
(`VIF_PUBLIC_API_URL` == `VIF_PUBLIC_WEB_URL`), cookies stay first-party,
CORS is not needed for the web UI, and Socket.IO `/socket.io/*` shares that
origin. The KDS does the same through its own Caddy site on `VIF_KDS_PORT`.

## Operations

- Logs: `docker compose -f deploy/selfhost/compose.yml logs -f api web caddy`
- Stop: `docker compose -f deploy/selfhost/compose.yml down` (volumes persist)
- Upgrade: set `VIF_VERSION`, pull/build images, then
  `docker compose -f deploy/selfhost/compose.yml up -d` (the `migrate` one-shot
  job runs before the API is recreated).
- Reset (destructive): `docker compose -f deploy/selfhost/compose.yml down -v`
- Backups/restore and guided setup arrive in `STEP-046`; until then back up the
  `postgres_data` / `storage_data` volumes (or `pg_dump`) before upgrades.
- Never enable demo seeding in production. Use the bootstrap CLI above to
  create the first owner; sign-in works with username (email optional).
- Provider drivers default to local/log/sandbox (`MAIL_DRIVER=log`,
  `SMS_DRIVER=log`, `PAYMENT_DRIVER=sandbox`, `POS_DRIVER=sandbox`,
  `STORAGE_DRIVER=local`), so no external vendor account is required.
