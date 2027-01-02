# Vif self-host CLI (STEP-046)

Cross-platform Node CLI for day-1 setup and day-2 operations of the Vif
self-host Docker Compose kit. No cloud account, domain, SMTP server, S3 bucket,
or hub is required for a local install.

The CLI lives in `scripts/selfhost/` and is exposed through root scripts:

```bash
pnpm selfhost:init         # alias: pnpm selfhost:setup
pnpm selfhost:up
pnpm selfhost:down
pnpm selfhost:logs
pnpm selfhost:ps
pnpm selfhost:doctor
pnpm selfhost:backup
pnpm selfhost:restore
pnpm selfhost:upgrade
pnpm selfhost:hub-token
pnpm selfhost:version
```

All commands accept `--help`; `--help`/`version` perform no Docker, network, or
file side effects. On Windows the Docker runner delegates to Docker inside WSL
(like `scripts/infra.mjs`), using the default distro or `VIF_WSL_DISTRO=<name>`.

## Frozen contract and Compose/Caddy integration

The CLI targets these fixed paths and names (owned by the STEP-045 Compose kit):

| Item | Value |
| --- | --- |
| Compose file | `deploy/selfhost/compose.yml` |
| Env file | `deploy/selfhost/.env` |
| Compose project | `vif-selfhost` |
| Default web/API URL | `http://localhost:8080` |
| Default KDS URL | `http://localhost:8082` |
| Optional hub port | `4000` |
| Images | `ghcr.io/duckiec/vif-api`, `ghcr.io/duckiec/vif-web`, `ghcr.io/duckiec/vif-kds`, `ghcr.io/duckiec/vif-hub` |
| Image tag | `${VIF_VERSION:-0.1.0}` |

### Compose kit requirements assumed by the CLI

The Compose kit (`deploy/selfhost/compose.yml` + Caddyfile) should provide:

- Services named `postgres`, `redis`, `migrate`, `api` (plus `web`, `kds`,
  `caddy`, and optional profile services). `migrate` is a one-shot migration
  service runnable with `docker compose ... run --rm migrate`.
- `postgres` reachable on port 5432 using `POSTGRES_USER`, `POSTGRES_PASSWORD`,
  `POSTGRES_DB`; `redis` reachable at `REDIS_URL`.
- Caddy site addresses from `VIF_SITE_ADDRESS` (`:8080` for local/LAN HTTP or a
  bare domain for automatic HTTPS) and `VIF_KDS_SITE_ADDRESS` (`:8082` local or
  `kds.<domain>` HTTPS), optional ACME email from `VIF_ACME_EMAIL`.
- Port variables `VIF_HTTP_PORT` (8080), `VIF_KDS_PORT` (8082), `VIF_HUB_PORT`
  (4000) and `HUB_PORT` (4000).
- Optional profiles named `s3`, `mail`, `hub`, `observability`; `COMPOSE_PROFILES`
  in the env file is honored, and `--profile` flags are passed to Compose.
- `s3` profile: MinIO service and `STORAGE_DRIVER=s3`, `S3_*` settings. The
  generated `.env` uses `S3_ENDPOINT=http://minio:9000`; Compose may override the
  internal endpoint per service if needed. `minio_data` is a persistent volume.
- `mail` profile: Mailpit service and `MAIL_DRIVER=smtp` with
  `SMTP_HOST=mailpit`, `SMTP_PORT=1025`; `mailpit` is reachable by service name.
- `hub` profile: hub service on port 4000 with `HUB_DATA_DIR=/data/hub` mounted
  from a persistent hub volume; `HUB_CLOUD_API_URL=http://api:3001` (internal API).
- The API image contains the compiled DB bootstrap CLI at
  `node_modules/@vif/db/dist/bootstrap-cli.js` relative to the working
  directory, so `pnpm selfhost:init --bootstrap` can run:
  `docker compose ... exec -T api node node_modules/@vif/db/dist/bootstrap-cli.js --tenant ... --venue ... --owner ... --username ...`.
- Persistent volumes declared in Compose under non-DB/Redis/Caddy keys (for
  example `storage_data`, `hub_data`, `minio_data`) are named
  `${COMPOSE_PROJECT}_${key}` and are discovered via
  `docker compose ... config --volumes`. Volumes for Postgres, Redis, Caddy,
  Mailpit, and observability tooling are intentionally excluded from file
  backups (Postgres is dumped logically with `pg_dump`).

### Generated env keys

`init` writes a complete, self-contained `deploy/selfhost/.env` (mode `0600`,
atomic temp-file + rename) with these key groups:

- Release/runtime: `VIF_VERSION`, `VIF_RELEASE`, `VIF_ENV`, `VIF_HTTPS`,
  `NODE_ENV=production`, `TZ`, `API_HOST=0.0.0.0`, `API_PORT=3001`.
- Compose/Caddy: `VIF_SITE_ADDRESS`, `VIF_KDS_SITE_ADDRESS`,
  `VIF_ACME_EMAIL`, `COMPOSE_PROFILES`, `VIF_HTTP_PORT`, `VIF_KDS_PORT`,
  `VIF_HUB_PORT`.
- Public runtime: `VIF_PUBLIC_WEB_URL`, `VIF_PUBLIC_API_URL`,
  `VIF_PUBLIC_KDS_URL`, `VIF_CORS_ORIGINS`, `VIF_ALLOW_INSECURE_HTTP`,
  `VIF_TRUST_PROXY=true`, `VIF_COOKIE_NAME`, `VIF_COOKIE_DOMAIN`,
  `VIF_COOKIE_SECURE`, `VIF_API_URL=http://api:3001`.
- Application secrets: `AUTH_JWT_SECRET`, `AUTH_SESSION_TTL_SECONDS`,
  `AUTH_MFA_CHALLENGE_TTL_SECONDS`, `AUTH_INVITE_TTL_HOURS`,
  `INTEGRATION_ENCRYPTION_KEY`, `LIGHTSPEED_MODE`/`LIGHTSPEED_WEBHOOK_SECRET`,
  `MONERIS_MODE`/`MONERIS_WEBHOOK_SECRET`, `TWILIO_MODE`/`TWILIO_WEBHOOK_SECRET`,
  `POSTMARK_MODE`/`POSTMARK_WEBHOOK_SECRET`.
- Database/cache: `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`,
  `DATABASE_URL` (internal host `postgres`), `DATABASE_POOL_MAX`, `REDIS_URL`
  (internal host `redis`).
- Storage: `STORAGE_DRIVER`, `S3_PORT`, `S3_CONSOLE_PORT`, `S3_REGION`,
  `S3_BUCKET`, `S3_ENDPOINT`, `S3_CONSOLE_URL`, `S3_ACCESS_KEY`,
  `S3_SECRET_KEY`.
- Mail: `MAIL_DRIVER`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`,
  `SMTP_PASS`, `SMTP_FROM`, `SMTP_FROM_EMAIL`.
- Hub: `HUB_HOST`, `HUB_PORT`, `HUB_DATA_DIR`, `HUB_VENUE_ID`,
  `HUB_VENUE_NAME`, `HUB_INSTANCE_NAME`, `HUB_CLOUD_API_URL`,
  `HUB_SYNC_TOKEN` (blank = LAN-only), `HUB_PRINTER_MODE`.
- Bootstrap metadata: `VIF_BOOTSTRAP_TENANT_NAME`, `VIF_BOOTSTRAP_VENUE_NAME`,
  `VIF_BOOTSTRAP_OWNER_NAME`, `VIF_BOOTSTRAP_USERNAME`,
  `VIF_BOOTSTRAP_EMAIL`, `VIF_BOOTSTRAP_LOCALE`, `VIF_BOOTSTRAP_TIMEZONE`.
  Passwords are never written to the env file.

Local/LAN mode uses `VIF_ENV=local`, `VIF_ALLOW_INSECURE_HTTP=true`, HTTP URLs
(the default is `http://localhost:8080` + `http://localhost:8082`), and Caddy
site addresses `:8080` / `:8082`. Domain mode uses `VIF_ENV=production`,
`VIF_ALLOW_INSECURE_HTTP=false`, `VIF_HTTPS=true`, HTTPS-only public URLs,
secure cookies, `VIF_SITE_ADDRESS=<domain>`, and
`VIF_KDS_SITE_ADDRESS=kds.<domain>` (DNS for the KDS subdomain) for Caddy
automatic HTTPS.
In production mode `docker-compose` should override `S3_ENDPOINT`/`SMTP_HOST`
to internal service names where the API container needs them; generated values
already use internal names (`minio`, `mailpit`, `api`, `postgres`, `redis`).
`doctor` falls back to `127.0.0.1:<published port>` when probing single-label
Compose service hosts so reachability can be checked from the host.

## Setup and first-run bootstrap

```bash
pnpm selfhost:init                         # local HTTP on localhost:8080
pnpm selfhost:init --lan --host 192.168.1.20
pnpm selfhost:init --domain vif.example.com --acme-email ops@example.com
pnpm selfhost:init --profile s3,mail,hub   # optional profiles
pnpm selfhost:init --force                 # replace existing .env (new secrets)
pnpm selfhost:init --bootstrap             # write env, start stack, create owner
pnpm selfhost:init --bootstrap --no-bootstrap   # not allowed together
```

- Existing env files are never overwritten without `--force`. Running
  `pnpm selfhost:init --bootstrap` (or `--up`) on an existing file keeps the
  existing secrets and uses the file as-is, so first-admin bootstrap can be run
  later without rotating secrets. `--no-bootstrap` explicitly skips bootstrap
  (the default when `--bootstrap` is not passed).
- `--bootstrap` starts the stack unless `--no-up` is given, then runs the
  bootstrap CLI inside the `api` container and prints the generated one-time
  owner credentials exactly once. They are not stored in the env file or
  re-printed later. If the database is already initialized, bootstrap reports
  that and does not fail.
- Bootstrap metadata can be passed with `--tenant`, `--venue`, `--owner`,
  `--username`, `--email`, `--locale`, `--timezone` (defaults: `Vif`,
  `Main Venue`, `Owner`, `owner`, `fr-CA`, `America/Toronto`). The post-bootstrap
  audit output is parsed to update `HUB_VENUE_ID` when available.
- `--release <tag>` pins `VIF_VERSION` (default `0.1.0`; `latest` is rejected).

## Doctor

`pnpm selfhost:doctor` validates offline:

- required env file and compose file, required keys;
- all production secret rules (>=32 chars, no placeholders, >=8 distinct chars)
  for auth, integration key, webhook secrets, Postgres password, S3 secret, and
  hub token;
- `DATABASE_URL` shape/password match and `REDIS_URL` shape;
- public URLs (origin-only, no credentials/path/query), HTTPS in
  production/domain mode, CORS origins, cookie name/domain/secure flags,
  `VIF_TRUST_PROXY`, and Caddy `VIF_SITE_ADDRESS`;
- `MAIL_DRIVER` (`log|smtp|postmark`), SMTP host/port/from/auth details,
  Postmark fields, and SMTP TCP reachability when SMTP is configured;
- `STORAGE_DRIVER` (`local|s3`), S3 endpoint/bucket/keys, and HTTP reachability
  when S3 is configured;
- hub profile requirements and `HUB_SYNC_TOKEN` sanity; blank token is valid
  LAN-only mode;
- required profile combinations (`s3` requires s3 storage, `mail` requires SMTP);
- `--live` additionally runs `compose ps --status running -q` and probes the
  readiness URL (`/readyz`, overridable with `--health-url`).
- `--offline` / `--no-network` skips SMTP/S3 reachability probes; `--json`
  prints the structured report.

Doctor never prints secret values. Exit code is `0` when there are no errors
(warnings allowed) and `1` on validation/reachability failure. You can point
at a different file with `--env-file` / `--compose-file`; extra profiles can be
checked with `--profile`.

## Backup and restore

```bash
pnpm selfhost:backup
pnpm selfhost:backup --out D:/vif-backups
pnpm selfhost:backup --volumes vif-selfhost_storage_data,vif-selfhost_hub_data
pnpm selfhost:restore --from backups/selfhost/20270101T220000Z --yes
pnpm selfhost:restore --dry-run           # verify checksums only
```

Backups are written atomically to `<backup-root>/<UTC timestamp>/` (default
`backups/selfhost/`) and contain:

- `postgres.sql` — plain SQL dump from `docker compose ... exec -T postgres
  pg_dump -U $POSTGRES_USER -d $POSTGRES_DB --format=plain --no-owner
  --no-privileges`;
- `volumes/<volume>.tar.gz` — persistent volumes archived through a root helper
  container using the pinned Postgres Alpine image (`tar -czf -`);
- `manifest.json` — format version, release/CLI version, UTC timestamp,
  project, SHA-256 checksums + byte sizes for every file, per-table row counts
  and content hashes (`md5` over canonical `row_to_json` rows), total rows,
  migration count/last migration hash, and volume metadata.

Restore verifies manifest shape, safe relative paths (no absolute paths,
`..`, or escapes), and every file's size/SHA-256 before touching anything. It
then requires `--yes` (or interactive confirmation), stops the stack, starts
Postgres/Redis, recreates a fresh database (`DROP DATABASE ... WITH (FORCE)` +
`CREATE DATABASE`), replaces each backed-up volume, loads the SQL dump, runs
the one-shot `migrate` service, recomputes per-table row counts/hashes and
migration metadata, compares them with the manifest, and restarts the stack
(unless `--no-start`). Restore fails with a non-zero exit if verification
mismatches. `--dry-run` verifies checksums and prints the plan without changing
anything. Without `--from`, the newest valid backup under `backups/selfhost/` is
used.

Limitations:

- Database dump and volume tar streams pass through the Node process and are
  buffered in memory (fine for typical restaurant installs; very large
  databases should use streaming `pg_dump` outside the CLI).
- Backups are not encrypted by the CLI; store them on encrypted media and
  restrict access.
- Volume archives include the directory contents of each discovered volume;
  files owned by non-root users are restored by a root helper container.
- The CLI does not back up Postgres/Redis/Caddy volumes directly (Postgres is
  logical; Redis/Caddy state is reproducible).

## Upgrade

```bash
pnpm selfhost:upgrade                       # target VIF_VERSION (or 0.1.0)
pnpm selfhost:upgrade --to 0.2.0
pnpm selfhost:upgrade --to 0.2.0 --dry-run
pnpm selfhost:upgrade --to 0.2.0 --health-url http://localhost:8080/readyz --timeout 180
```

Upgrade validates the target tag (rejects `latest` and shell-unsafe values),
passes `VIF_VERSION=<target>` to Compose, then:

1. `docker compose ... pull` (pinned images);
2. `docker compose ... run --rm migrate` (one-shot migrations before the API);
3. `docker compose ... up -d --wait --wait-timeout 180`;
4. polls the readiness endpoint (`--health-url`, `VIF_HEALTH_URL`, or
   `<VIF_PUBLIC_API_URL>/readyz`) until HTTP 2xx with `status: "ok"` or timeout;
5. atomically updates `VIF_VERSION` and `VIF_RELEASE` in the env file only
   after health succeeds.

`--dry-run` prints the commands and rollback instructions without invoking
Docker or modifying files. On any failure the env file keeps the old tag and
the CLI prints rollback instructions: set `VIF_VERSION=<old>` (or run
`selfhost:upgrade --to <old>`) and run `selfhost:up`; migrations are
forward-only, so if the newer schema is incompatible, restore the pre-upgrade
backup with `pnpm selfhost:restore --from <backup-dir> --yes`, then verify with
`pnpm selfhost:doctor --live`. Take a backup before upgrading as operational
practice.

## Hub token

```bash
pnpm selfhost:hub-token            # issue a new token (fails if one is already set)
pnpm selfhost:hub-token --rotate   # replace an existing token
```

The token is generated with 256 bits of randomness, written to
`HUB_SYNC_TOKEN` atomically (mode `0600`), and printed exactly once. Existing
tokens are never printed. Leave `HUB_SYNC_TOKEN` blank to run the hub in
LAN-only mode; `doctor` accepts a blank token and reports LAN-only mode.

## Version

```bash
pnpm selfhost:version
pnpm selfhost:version --json
```

Prints CLI version `0.1.0`, compatible release `0.1.0`, Compose project/file,
env file, image tag template, image repositories, and API contract `v1`.
