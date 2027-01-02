# Day-2 operations: backups, restores, upgrades, and troubleshooting

**Scope:** operating the self-host stack through `pnpm selfhost:*` (implemented by `STEP-046`; see `scripts/selfhost/`) and `deploy/selfhost/compose.yml` (`STEP-045`). Commands are cross-platform Node scripts: run them from the repository root on Linux/macOS or inside WSL 2 on Windows. Run `pnpm selfhost:<command> --help` for the current flags of your installed release.

## Command reference

| Command | Purpose | Safety notes |
| --- | --- | --- |
| `pnpm selfhost:init` (alias `pnpm selfhost:setup`) | First-run setup: writes `deploy/selfhost/.env` with strong secrets, public URLs, Caddy site addresses, and driver defaults. Add `--bootstrap` to start the stack and create the first tenant/venue/owner (prints the one-time password once). Supports local/LAN HTTP and HTTPS domain modes. | Refuses to overwrite an existing `.env` without `--force`. Never commit `.env`. Save the printed password immediately. |
| `pnpm selfhost:up` | Start/update the default stack (pull pinned images if needed). Migrations run in the one-shot `migrate` job before the API starts. | Starts optional profiles only if `COMPOSE_PROFILES`/profile flags are set. |
| `pnpm selfhost:down` | Stop the stack. | Named data volumes are retained. Do **not** add volume deletion flags (`-v`) unless you intend to destroy data. |
| `pnpm selfhost:ps` | Show service state and health. | Use `pnpm selfhost:logs` for details. |
| `pnpm selfhost:logs` | Show/follow service logs. | Logs are redacted; still treat logs as sensitive. |
| `pnpm selfhost:doctor` | Validate secrets, public URLs, cookies/proxy settings, Postgres, Redis, SMTP/storage connectivity, and hub token consistency. | Run before go-live, after config edits, after upgrades, and when something fails. Non-zero exit means at least one check failed. |
| `pnpm selfhost:backup` | Create a timestamped backup archive of Postgres (logical dump) plus persistent volumes (local storage, hub data when present) with a manifest/checksum. | Store off-host and encrypted. Verify checksum and test restore regularly. |
| `pnpm selfhost:restore` | Restore a backup archive into the stack. | **Destructive.** Requires explicit confirmation and a fresh/confirmed target; pre-restore writes are lost. Take a safety backup first if the old data is still accessible. |
| `pnpm selfhost:upgrade` | Pull images pinned by `VIF_VERSION`, run migrations before traffic, restart, and verify health/readiness. | Take a fresh backup first. Migrations are forward-only. |
| `pnpm selfhost:hub-token` | Issue or rotate the optional Venue Hub pairing/sync token (`HUB_SYNC_TOKEN`). | Rotating invalidates the previous token; update/restart the hub. Not needed for LAN-only hub use. |
| `pnpm selfhost:version` | Print CLI/stack version and pinned image version information. | Useful for support/evidence. |

Supporting bootstrap/recovery commands (from the repository checkout):

```bash
pnpm bootstrap --tenant "Mon Bistro" --venue "Salle Principale" \
  --owner "Propriétaire" --username proprietaire   # email optional, no SMTP needed
pnpm admin reset-password --identifier <username-or-email>            # offline recovery
pnpm admin reset-password --identifier <username-or-email> --reset-mfa
```

The self-host stack's database runs inside the Compose network; point `DATABASE_URL` at the stack database when using the repository CLI against a self-hosted instance (for example by running the command in a one-shot container on the Compose network or from an operator environment with database access). Never expose Postgres publicly just to run recovery. See [bootstrap.md](../bootstrap.md) for bootstrap/recovery details and `--help` for flags.

## First-run and sign-in recovery

1. `pnpm selfhost:init --bootstrap` writes the generated `.env` (secrets, URLs, drivers), starts the stack, and runs the bootstrap CLI with tenant, venue, owner display name, username, and optional email from flags, `VIF_BOOTSTRAP_*`, or safe defaults. The bootstrap runs migrations, creates the first tenant/venue/owner transactionally, audits `auth.bootstrap` without secrets, and prints a generated one-time password **once**. Run `pnpm selfhost:init --bootstrap --no-up` to bootstrap an already-running stack, or pass the metadata with `--tenant`/`--venue`/`--owner`/`--username`.
2. Sign in at `http://<host>:8080/login` (or `https://<domain>/login`) with the username or email plus the printed password. Enable MFA for the owner account.
3. Add staff via the staff console's copyable invite links (`/invite/<token>`) — no SMTP is required. Invites can target a username, an email, or both.
4. Lost password / locked account / lost MFA: `pnpm admin reset-password --identifier <username-or-email>` generates a new password, clears lockout, revokes active sessions, and audits `auth.password_reset`. Add `--reset-mfa` to clear TOTP/MFA. No email is sent.
5. Production stack never auto-seeds demo data. For an evaluation/demo install, the fictional Maison Orme dataset is explicit opt-in (`--demo`/`VIF_SEED_DEMO=1` against a local/dev database); see [bootstrap.md](../bootstrap.md) and [maison-orme.md](../maison-orme.md).

## Backups

**What to back up:**

- **Postgres** - logical database dump (`postgres.sql`) is the primary backup and guarantees a consistent relational restore (all tenants/venues/guests/orders/payments/audit). `pnpm selfhost:backup` includes it plus migrations/row metadata in `manifest.json`.
- **Persistent volumes** - `STORAGE_LOCAL_DIR` files (`storage_data`), hub SQLite/spool when the `hub` profile is used (`hub_data`), and `minio_data` when present. `pnpm selfhost:backup` discovers them via Compose and writes `.tar.gz` archives with SHA-256 checksums into the timestamped backup directory. Exclude/retain or copy the directory off-host and encrypt it at rest.
- **Configuration/secrets** — store an encrypted copy of `deploy/selfhost/.env` **separately** from the data backup. Losing `INTEGRATION_ENCRYPTION_KEY` makes stored vendor tokens unrecoverable; losing `AUTH_JWT_SECRET` only signs users out; losing DB credentials breaks `DATABASE_URL`.
- **Do not rely on container images or Redis** for data durability; Redis state is reconstructible and images are pulled from GHCR by pinned tag/digest.

**Recommended policy (starting point; adapt in your PIA/DPA):**

- Automated `pnpm selfhost:backup` at least daily, plus before every upgrade or config change.
- Keep at least 30 daily backups and 12 monthly archives off-host, encrypted (for example age/GPG or encrypted storage), with access limited to operators.
- Keep at least one recent backup offline/immutable to survive ransomware or accidental deletion.
- Test a restore quarterly and after changing backup tooling/host. Record the evidence fields in the [verification matrix](./verification-matrix.md).

**Procedure:**

```bash
# 1. Run a backup (creates a timestamped archive/manifest; see command output for path)
pnpm selfhost:backup

# 2. Verify the archive/checksum and copy it off-host (encrypted)
#    Example: sha256sum <archive> (Linux) or shasum -a 256 <archive> (macOS)

# 3. Store an encrypted copy of deploy/selfhost/.env separately
```

Capture evidence: archive path, byte size, SHA-256 checksum, migration count, and that the archive was copied off-host.

## Restores

Restoring is **destructive**: the target database/volumes are replaced by the backup contents. Plan for downtime and stop writes during the restore.

**Procedure:**

```bash
# 1. Stop application writes
pnpm selfhost:down

# 2. (If any current data is worth keeping) take a safety backup first
pnpm selfhost:backup

# 3. Restore the chosen backup directory (contains manifest.json + postgres.sql + volumes/)
pnpm selfhost:restore --from backups/selfhost/<UTC-timestamp> --yes

# 4. Verify (restore starts the stack unless --no-start was passed)
pnpm selfhost:doctor
```

**Expected result / acceptance evidence:**

- Restore completes into fresh volumes and reports migrations count, table/row counts, and data integrity hashes matching the source backup (see `STEP-046` acceptance: "Backup then restore into a fresh volume reproduces migrations, row counts, and data hashes"). Use `pnpm selfhost:restore --dry-run --from <backup-dir>` to verify checksums without changing anything.
- After `pnpm selfhost:up`, `/readyz` is healthy, `/login` loads, the owner can sign in with pre-backup credentials, and sample records (reservations/orders/settings) match.
- Restored storage files are present and readable (for example an export or uploaded file created before the backup), including hub data if the hub profile was backed up.
- If the restore archive is corrupt/checksum mismatch, the command aborts without overwriting current data.
- Record: backup archive/checksum, restore start/end timestamps, migration count, row counts/hash comparison, post-restore health, and operator/date. Do not fabricate timings; measure them.

Existing repository-level restore drill (`pnpm test:restore`) proves the logical Postgres restore and hash comparison against the local seeded database; the self-host `backup`/`restore` path is verified by `STEP-046` integration tests and the compose matrix. See [reliability.md](../reliability.md).

## Upgrades and rollback

**Images and versioning:** the stack pins `ghcr.io/duckiec/vif-{api,web,kds,hub}` at `${VIF_VERSION:-0.1.0}`. Release images are multi-arch (`linux/amd64`, `linux/arm64`) with semver tags, SBOM, and provenance (published by `STEP-047`). Pin an exact semver for production; avoid floating tags for unattended upgrades.

**Upgrade procedure:**

1. Read the release notes/CHANGELOG for breaking changes, required env vars, and migration notes.
2. Take a backup: `pnpm selfhost:backup`; confirm checksum and copy off-host.
3. Set the target version in `deploy/selfhost/.env` (`VIF_VERSION=<new-semver>`), or use the target flag shown by `pnpm selfhost:upgrade --help`.
4. Run `pnpm selfhost:upgrade`. It pulls the pinned images, runs the one-shot migration job **before** the API receives traffic, restarts services, and verifies health/readiness (`/readyz`).
5. Verify `/v1/meta` reports the new version, `/login` works, KDS loads, and a read/write smoke check succeeds (for example sign in, open a training/venue page).
6. Record: previous version, target version, migration count before/after, upgrade timestamps, health results, and backup archive/checksum. If health verification fails, follow rollback.

**Rollback procedure (forward-only migrations):**

- **Preferred:** restore the pre-upgrade backup into the stack, set `VIF_VERSION` back to the previous tag, and run `pnpm selfhost:up` (or `pnpm selfhost:upgrade` to apply/verify the old image + schema). Verify `/readyz`, `/login`, and data.
- **Image-only rollback:** if the release notes confirm no incompatible schema migration occurred, set `VIF_VERSION` back to the previous tag and run `pnpm selfhost:up`/`upgrade`. Do not run rollback migrations unless the release explicitly ships and documents them; Vif migrations are forward-only.
- Record: reason, versions, backup archive used, restore/rollback timestamps, verification health, and data spot-checks. Rollback instructions must be tested as part of the upgrade verification matrix.

## Optional profiles

```bash
# Default stack: no extras
pnpm selfhost:up

# Enable optional profiles (comma-separated) via COMPOSE_PROFILES in deploy/selfhost/.env,
# or via compose directly:
docker compose -f deploy/selfhost/compose.yml --profile mail up -d
docker compose -f deploy/selfhost/compose.yml --profile s3 up -d
docker compose -f deploy/selfhost/compose.yml --profile hub up -d
docker compose -f deploy/selfhost/compose.yml --profile observability up -d
```

- **`mail`** — Mailpit SMTP `1025`, UI `8025`; set `MAIL_DRIVER=smtp`, `SMTP_HOST=mailpit`, `SMTP_PORT=1025`, `SMTP_FROM=...`. Do not expose UI/SMTP publicly.
- **`s3`** — MinIO API `9000`, console `9001`; set `STORAGE_DRIVER=s3`, `S3_ENDPOINT=http://minio:9000`, bucket/keys from `deploy/selfhost/.env`.
- **`hub`** — Venue Hub on `4000`; LAN-only while `HUB_SYNC_TOKEN` is blank; use `pnpm selfhost:hub-token` to enable/rotate cloud sync. Never expose `4000` to the WAN.
- **`observability`** — optional local telemetry; leave Sentry/OTLP blank if unused.

See [providers.md](./providers.md) and [configuration.md](./configuration.md).

## Logs, status, and health checks

```bash
pnpm selfhost:ps
pnpm selfhost:logs
pnpm selfhost:doctor
curl -fsS http://localhost:8080/readyz     # Postgres + Redis readiness (or HTTPS domain)
curl -fsS http://localhost:8080/healthz    # process liveness
curl -fsS http://localhost:8080/v1/meta    # version, modes, public URLs (no secrets)
curl -fsS -o /dev/null -w '%{http_code}\n' http://localhost:8080/login
curl -fsS -o /dev/null -w '%{http_code}\n' http://localhost:8082/
```

- `/health` is the compatibility dependency check; `/healthz` is liveness; `/readyz` is dependency readiness. Health endpoints are rate-limit exempt.
- Logs are structured and redact secrets/PII/card fields, but treat raw logs as sensitive and restrict access.
- Log/backup bundles may contain guest/operational data; never post them in public issues. Use [SUPPORT.md](../../SUPPORT.md) and [SECURITY.md](../../SECURITY.md) for reporting paths.

## Troubleshooting

Start with `pnpm selfhost:doctor`, then `pnpm selfhost:ps`, then `pnpm selfhost:logs`.

| Symptom | Likely cause / check | Fix |
| --- | --- | --- |
| `pnpm selfhost:*` not found | Working tree is older than the STEP-046 CLI or dependencies not installed. | Update to the release with `scripts/selfhost/` and run `pnpm install --frozen-lockfile`; check `package.json` scripts. |
| Docker/Compose errors on Windows | Docker Desktop not running, WSL integration off, or command run in the wrong distro. | Start Docker Desktop, enable WSL integration for your distro, run from WSL 2 or a shell with `docker compose version` working. Keep files in the Linux filesystem. |
| Port already in use (`8080`, `8082`, `4000`, `9000`, `9001`, `1025`, `8025`) | Another local service or previous stack is bound. | Stop the conflicting service/old stack; or choose non-conflicting published ports in a compose override and update `VIF_PUBLIC_*` URLs to match. |
| API container exits at startup with a secret error | `NODE_ENV=production` rejects missing, short (<32), placeholder/local-only, or low-variety secrets. | Re-run `pnpm selfhost:init` or generate strong values for `AUTH_JWT_SECRET`, `INTEGRATION_ENCRYPTION_KEY`, and all webhook secrets; keep `deploy/selfhost/.env` mode `0600`. |
| API exits with a URL/CORS error | `VIF_ENV=production` requires `https://` public origins without paths/credentials unless `VIF_ALLOW_INSECURE_HTTP=true`; inconsistent public/KDS origins. | Set `VIF_ENV=production` + `VIF_ALLOW_INSECURE_HTTP=false` + `https://` URLs in HTTPS mode; `VIF_ENV=local` + `VIF_ALLOW_INSECURE_HTTP=true` + `http://` URLs in LAN mode. Fix `VIF_CORS_ORIGINS` or leave blank to derive. Run `pnpm selfhost:doctor`. |
| `/readyz` is 503 / API unhealthy | Postgres or Redis not ready; migrations failed; wrong `DATABASE_URL`/`REDIS_URL`. | `pnpm selfhost:logs` for `migrate`/Postgres/Redis/API; wait for healthchecks; check disk space; confirm credentials still match volumes. Do not change DB passwords after initialization without rotating them in Postgres too. |
| Migration job fails | Schema migration error, incompatible downgrade, or disk full. | Restore pre-upgrade backup and previous `VIF_VERSION`; inspect `pnpm selfhost:logs`; free disk space. Do not start API on an unmigrated DB. |
| Can sign in but immediately get logged out / login loop | Cookie `Secure` over HTTP, or public URL/cookie domain mismatch. | Local/LAN HTTP mode: `VIF_COOKIE_SECURE=false` and HTTP public URLs. HTTPS mode: `VIF_COOKIE_SECURE=true` and HTTPS URLs. Keep `VIF_COOKIE_DOMAIN` blank unless needed. |
| Browser CORS/preflight 403 or realtime fails | Browser origin not in allow-list, wrong `VIF_PUBLIC_API_URL`/build-time `NEXT_PUBLIC_API_URL`, or proxy not forwarding WebSocket/SSE. | Add the exact browser origin to `VIF_CORS_ORIGINS` (https in production), align public URLs, forward `/socket.io` upgrades and disable SSE buffering (see [reverse-proxy.md](./reverse-proxy.md)). |
| HTTPS certificate not issued | DNS does not point to host; ports 80/443 blocked; CGNAT; rate limit. | Check DNS A/AAAA, router port forwarding/firewall, Caddy logs; wait before retrying. Use DNS challenge or internal CA/VPN for internal-only names. |
| LAN devices cannot connect (Windows/WSL) | Using `localhost`/WSL internal IP, or firewall blocking. | Use the Windows host LAN IP and allow TCP `8080`/`8082` on the private profile in Windows Firewall; verify WSL/Docker Desktop port publishing. |
| Mail not delivered / no messages in Mailpit | Wrong `MAIL_DRIVER` or SMTP settings; `mail` profile not started; Mailpit auth/TLS mismatch. | Default `log` sends nothing externally. For Mailpit use `MAIL_DRIVER=smtp`, `SMTP_HOST=mailpit`, `SMTP_PORT=1025`, `SMTP_SECURE=false`, and `--profile mail`. For real relays check host/port/TLS/user/pass/sender domain and `pnpm selfhost:doctor`. |
| `doctor` cannot reach SMTP/S3 | Wrong container hostname (using `localhost` instead of `mailpit`/`minio`), profile not enabled, or credentials mismatch. | Use service names inside Compose (`mailpit`, `minio`), localhost only when testing from host; enable the profile; regenerate/align credentials. |
| Uploads/exports fail after restart | `STORAGE_LOCAL_DIR` not on a persistent volume or not writable by the non-root user. | Mount a named volume or fix ownership/permissions; verify with `doctor`; for S3 check endpoint/bucket/keys and bucket privacy. |
| Hub unreachable or `degraded` | Hub profile not running; port 4000 not reachable; `HUB_SYNC_TOKEN` blank/invalid; cloud API URL wrong. | With profile `hub`, check `http://<host>:4000/health`; LAN-only use leaves token blank; for sync set `HUB_CLOUD_API_URL` and issue/rotate token with `pnpm selfhost:hub-token`; see [venue-hub.md](../venue-hub.md). |
| Admin password lost / MFA lost | No email recovery needed. | `pnpm admin reset-password --identifier <username-or-email>` (add `--reset-mfa`); ensure `DATABASE_URL` points at the stack database. |
| `selfhost:init` refuses to run | Database or `.env` already initialized. | By design, to avoid overwriting data. Use `pnpm admin reset-password` for recovery, `pnpm selfhost:up` to start, or explicitly back up/remove a throwaway stack before re-initializing. |
| Backup/restore fails | Not enough disk, archive corrupt, wrong path/permissions, or target not empty/confirmed. | Check free space (at least 2× DB/volume size), verify checksum, run restore against a fresh stack/volume with confirmation; inspect logs. |
| Upgrade health check fails | New image cannot start (secret/env/migration) or dependency unhealthy. | Follow rollback: restore pre-upgrade backup, pin previous `VIF_VERSION`, `pnpm selfhost:up`, verify `/readyz`/`/login`; capture logs and report. |

For venue-hub and printer-specific troubleshooting see [venue-hub.md](../venue-hub.md) and [printing.md](../printing.md); for pilot support escalation see [support-runbook.md](../support-runbook.md) and [runbooks/README.md](../runbooks/README.md).
