# Self-host verification matrix

This matrix defines **what must be proven** for the v0.1 self-host contract, the exact commands to run, the evidence to record, and the honest current status. It is the release/acceptance checklist for `STEP-045` (Compose kit), `STEP-046` (setup/backup/restore/upgrade CLI), `STEP-047` (GHCR release pipeline), `STEP-048` (docs), and `STEP-049` (v0.1.0 launch).

## Status legend

| Status | Meaning |
| --- | --- |
| `PASS` | Executed on the stated platform/build and evidence is recorded here or in the linked test output. |
| `PASS (automated)` | Covered by an existing automated test in the repository; command and scope are recorded. |
| `PENDING` | The contract exists in docs/plan, but the command/artifact is implemented by another M7 step and has **not yet been executed** in this docs-only worktree. Must be run by CI/self-host verification before release sign-off. |
| `MANUAL` | Requires a human on the venue/OS/domain (e.g. real LAN device, ACME DNS, physical hub) and cannot be fully proven in CI. |

**Honesty rule:** do not invent timings, pass results, image digests, or host outputs. Record only commands you actually ran and observed values (including failures). Timings are **measurements**, not estimates; leave them blank until measured.

## Current verification snapshot (v0.1.0 repository integration)

- **Repository integration:** `STEP-044`..`STEP-049` are integrated on `main`; Compose kit, self-host CLI, provider adapters, release workflows, docs, and launch artifacts are present.
- **Live local/LAN HTTP verification (Windows 11 + WSL 2 + Docker Desktop, localhost):** `PASS` on 2027-01-02 (see "v0.1.0 live verification evidence" below): image builds for API/web/KDS/hub; fresh-volume `migrate` before API; `/readyz`, `/login`, KDS, `/book/maison-orme`, `/qr/maison-orme`, `/v1/meta`; username bootstrap/login; copyable username invite preview; `doctor --live`; backup + restore (migrations/rows/hashes + storage volume); optional hub profile `/health`, hub-token issue/rotate; upgrade `--dry-run`.
- **Release published (2027-01-02):** the `v0.1.0` tag was pushed; the Release workflow (run `53249276411`) passed all gates, published multi-arch `api`/`web`/`kds`/`hub` images to GHCR, and created the GitHub release with SBOM, provenance, and checksum assets. Anonymous manifest access for `ghcr.io/duckiec/vif-api:0.1.0` returned both `linux/amd64` and `linux/arm64`.
- **Not yet verified live:** booting the published GHCR images through Compose on a clean machine (the local stack used images built from source); live upgrade/rollback from a previously published image tag; native Linux/macOS hosts; real HTTPS/ACME domain/DNS and second-device LAN firewall checks. These remain `PENDING`/`MANUAL` honestly below.
- **Automated evidence:** all unit/integration/security/compliance/docs/static workflow tests pass as recorded in `PLAN.md`/`CHANGELOG.md`; no live vendor calls or card data were used.

## Scenario matrix (functional)

Commands assume the repository root on Linux/macOS or WSL 2, a working `docker compose`, and `pnpm install --frozen-lockfile` complete.

### V-01 Fresh install (default no-vendor stack)

**Applies to:** Linux/macOS Docker, Windows/WSL Docker; local/LAN HTTP default and HTTPS domain mode.

```bash
pnpm selfhost:init --bootstrap   # write env/secrets, start stack, create owner (optional email), save printed one-time password
pnpm selfhost:ps
pnpm selfhost:doctor
curl -fsS http://localhost:8080/readyz
curl -fsS http://localhost:8080/v1/meta
curl -fsS -o /dev/null -w '%{http_code}\n' http://localhost:8080/login
curl -fsS -o /dev/null -w '%{http_code}\n' http://localhost:8082/
```

**Expected result:**

- `init --bootstrap` generates `.env`/secrets/site addresses with no manual editing, starts the stack, and prints the owner one-time password once; no SMTP/S3/hub/vendor account is requested or required.
- `migrate` one-shot job completes successfully **before** API starts (API healthy after migration); Postgres/Redis/API/web/KDS healthy; optional profile containers absent.
- `/readyz` returns HTTP 200 with healthy Postgres + Redis; `/login` and KDS `/` return 200; `/v1/meta` reports version `0.1.0` (or pinned `VIF_VERSION`), adapter modes `MAIL_DRIVER=log`, `SMS_DRIVER=log`, `PAYMENT_DRIVER=sandbox`, `POS_DRIVER=sandbox`, `STORAGE_DRIVER=local`, public URLs, and no secrets.
- Admin can sign in with username (email optional); no fictional Maison Orme demo tenant/users exist; no `VIF_SEED_DEMO` in production env.
- `pnpm selfhost:doctor` exits 0.

**Evidence fields:** date/time, operator, commit/tag, `VIF_VERSION`, OS + Docker/Compose versions, mode (LAN/HTTPS), `init` exit + note that password printed once (never record the password), `ps` states, `migrate` exit + migration count, `/readyz` body/status, `/v1/meta` modes/version, `/login`/KDS HTTP codes, `doctor` exit + summary, measured elapsed time from `init` to working login (optional, measured only).

**Status:** `PASS` (P-03 Windows/WSL local/LAN HTTP, localhost, 2027-01-02) - images built from source; fresh volumes migrated before API; all endpoints checked; `doctor --live` PASS. Native Linux/macOS and LAN second-device/firewall runs remain in the platform matrix.

### V-02 Backup and restore

**Applies to:** Linux/macOS Docker, Windows/WSL Docker; run in both modes where practical.

```bash
# Seed/identify a known marker: owner login, a test reservation/order or settings change, and a local storage file/export
pnpm selfhost:backup                     # note backup directory + manifest checksum
pnpm selfhost:down
pnpm selfhost:restore --from backups/selfhost/<UTC-timestamp> --yes   # destructive
pnpm selfhost:up
pnpm selfhost:doctor
curl -fsS http://localhost:8080/readyz
```

Alternative fresh-target proof: restore the archive into a fresh stack/volume pair and compare before cutover.

**Expected result:**

- Backup exits 0 and writes an archive + manifest/checksum covering Postgres (logical dump) and persistent volumes (local storage; hub volume when profile used).
- Restore exits 0 into a fresh/confirmed target; reports migrations count, table/row counts, and data integrity hashes matching the source backup (`STEP-046` acceptance).
- Post-restore health is healthy; owner signs in with pre-backup credentials; previously created records and storage file are present; unrelated pre-restore writes after backup are absent/known per RPO; checksum mismatch aborts without overwriting.
- Redis/derived state rebuilds cleanly; no demo data appears.

**Evidence fields:** backup archive path/size/SHA-256, backup start/end timestamps (measured), migration count, table count/row counts, per-table hash comparison result, storage/hub file check, restore start/end timestamps (measured), post-restore `/readyz` + `/v1/meta`, operator/date, any deviations.

**Status:** `PASS` (P-03 Windows/WSL, 2027-01-02) - original dump omitted ACL grants and was fixed to preserve `vif_app` grants + ensure runtime role on restore; final backup (68 tables / 5 rows / 1 volume) restored into fresh DB/volume with verified migrations, row counts, per-table hashes, storage marker restoration, removal of post-backup invite, and successful owner login after restore. `pnpm selfhost:restore --dry-run` and checksum tamper tests pass. Existing `pnpm test:restore` remains the separate seeded-DB drill.

### V-03 Upgrade and rollback

**Applies to:** Linux/macOS Docker, Windows/WSL Docker. Requires a previous published image tag and a target tag; for the very first `v0.1.0` release, use the last pre-release/RC tag or STEP-046 upgrade fixture and record the exact tags.

```bash
pnpm selfhost:backup
# set target version in deploy/selfhost/.env (VIF_VERSION=<target>) or pass the flag shown by --help
pnpm selfhost:upgrade
pnpm selfhost:ps
pnpm selfhost:doctor
curl -fsS http://localhost:8080/readyz
curl -fsS http://localhost:8080/v1/meta
# Rollback test:
#   restore the pre-upgrade backup, set VIF_VERSION back to <previous>, pnpm selfhost:up, verify health/login/data
```

**Expected result:**

- `upgrade` pulls images pinned to the target tag, runs pending migrations in the one-shot job before API traffic, restarts services, and verifies health/readiness.
- `/v1/meta` reports target version; migration count increased as expected; existing data/login work.
- Rollback test restores the pre-upgrade backup + previous `VIF_VERSION`, returns to healthy, and data matches pre-upgrade; no rollback migration is assumed (migrations are forward-only).
- Any upgrade health failure is detected and documented with rollback steps executed.

**Evidence fields:** previous/target versions + image digests, backup archive/checksum, migration count before/after, upgrade start/end (measured), post-upgrade health/meta, rollback start/end (measured) + restore verification, operator/date, deviations.

**Status:** `PARTIAL` (P-03 Windows/WSL, 2027-01-02) - `pnpm selfhost:upgrade --to 0.1.0 --dry-run` PASS and prints pull/migrate/up/rollback steps; unit tests cover orchestration/failure/env preservation; live upgrade from a previously published GHCR image tag and full rollback remain `PENDING` until the first release images exist (CI migration/upgrade smoke and `docs/launch-checklist.md` cover it).

### V-04 No-SMTP operation

**Applies to:** all platforms/modes; default stack.

```bash
# Ensure no mail profile and default mail driver
grep -E '^(MAIL_DRIVER|COMPOSE_PROFILES)=' deploy/selfhost/.env || true
pnpm selfhost:doctor
# Fresh init without email: accept blank email at prompt
# Sign in with username, create a staff invite, copy the invite link and accept it in another browser/profile
curl -fsS http://localhost:8080/v1/meta
```

**Expected result:**

- `MAIL_DRIVER=log`; Mailpit container not running; no SMTP server configured or contacted.
- Bootstrap succeeds with username only (email blank); login by username works; copyable invite link previews/accepts without any email delivery; offline admin recovery (`pnpm admin reset-password --identifier ...`) works.
- `/v1/meta` reports mail mode `log`; core notifications show not-configured/log state instead of failing; `doctor` passes.

**Evidence fields:** `.env` mail driver/profile (secrets redacted), init transcript (no password), meta mail mode, invite link acceptance result, admin recovery result, `doctor` exit, confirmation no SMTP network traffic/account, platform/mode.

**Status:** `PASS` (P-03 live 2027-01-02, default `MAIL_DRIVER=log`; no Mailpit container started; username-only bootstrap/login and copyable username invite preview on live stack) + `PASS (automated)` for full identity/recovery/demo-opt-in coverage in `tests/integration/bootstrap.test.mjs` (`pnpm test:db`, STEP-043).

### V-05 No-S3 operation (local storage persistence)

**Applies to:** all platforms/modes; default stack.

```bash
# Ensure default storage driver and no s3 profile
grep -E '^(STORAGE_DRIVER|STORAGE_LOCAL_DIR|COMPOSE_PROFILES)=' deploy/selfhost/.env || true
pnpm selfhost:up
# Create a file/export that uses storage (or inspect/create test data per app flow)
pnpm selfhost:down
pnpm selfhost:up
pnpm selfhost:doctor
curl -fsS http://localhost:8080/v1/meta
```

**Expected result:**

- `STORAGE_DRIVER=local`; MinIO container not running; no bucket/S3 credentials needed.
- `STORAGE_LOCAL_DIR` is on a persistent named volume; a file/export written before `down`/`up` remains present/readable after restart; non-root API can write/read the volume.
- `/v1/meta` reports local storage capability; `doctor` passes; backup archive includes the storage volume.

**Evidence fields:** storage driver/profile (secrets redacted), storage path/volume mount, test file/export before+after restart, meta storage mode, `doctor` exit, backup inclusion check, platform/mode.

**Status:** `PASS` (P-03 live 2027-01-02) - default `STORAGE_DRIVER=local` with `storage_data` volume and no MinIO container; marker persisted through backup/restore and was restored while post-backup files were removed; `/v1/meta` reported `storage: local`. S3 adapter is covered by fake-server unit tests (optional MinIO profile config valid; live MinIO optional exercise remains optional/manual).

### V-06 Hub-disabled operation (default) and optional hub-enabled

**Applies to:** all platforms/modes; default stack must work without hub.

```bash
# Hub-disabled: ensure no hub profile
grep -E '^COMPOSE_PROFILES=' deploy/selfhost/.env || true
pnpm selfhost:ps
pnpm selfhost:doctor
curl -fsS http://localhost:8080/readyz
curl -fsS -o /dev/null -w '%{http_code}\n' http://localhost:8080/login
# Optional hub-enabled check:
#   set COMPOSE_PROFILES=hub (or --profile hub), pnpm selfhost:up
#   curl -fsS http://localhost:4000/health
#   pnpm selfhost:hub-token   # only if enabling cloud sync; then set HUB_SYNC_TOKEN and restart hub
```

**Expected result:**

- Default stack has no hub container and nothing listening on `4000`; web/API/KDS/login/public booking work; `doctor` passes without `HUB_SYNC_TOKEN`; `/v1/meta` reflects optional hub/LAN mode.
- Optional hub profile: `/health` returns 200 (`ok` or expected `degraded` only for intentional offline printer/LAN conditions); LAN-only works with blank `HUB_SYNC_TOKEN`; `hub-token` issues/rotates a token and old token is rejected after rotation; port `4000` is never public.

**Evidence fields:** profile list before/after, listening port check (`4000` absent/present), `doctor` result, login/readyz/KDS codes, hub `/health` summary (if enabled), token rotation check (without printing token), platform/mode.

**Status:** `PASS` (P-03 live 2027-01-02) - default stack starts no hub container and works without `HUB_SYNC_TOKEN`; optional `--profile hub` built `ghcr.io/duckiec/vif-hub:0.1.0`, started healthy, `http://localhost:4000/health` returned 200 `ok` (LAN-only/unconfigured sync), and `pnpm selfhost:doctor --live --profile hub` PASS. `pnpm selfhost:hub-token` issue and `--rotate` were verified on a temp env copy; token printed once. Existing hub tests remain covered by `pnpm test:db`.

### V-07 Offline admin recovery and copyable invites

```bash
pnpm admin reset-password --identifier <username-or-email>
# verify old password rejected, new printed password works, old sessions revoked
pnpm admin reset-password --identifier <username-or-email> --reset-mfa
# verify MFA reset + new password works
```

**Expected result:** reset exits 0, prints a generated 24-char password once; old sessions are revoked; audit `auth.password_reset` written; `--reset-mfa` clears TOTP; no email/SMTP involved.

**Evidence fields:** command exit, session revocation check, login check, audit row presence (no password), operator/date. Never record passwords.

**Status:** `PASS (automated)`, `tests/integration/bootstrap.test.mjs` (via `pnpm test:db`, STEP-043). `MANUAL` confirmation on the target self-host stack via V-04.

### V-08 `doctor` negative checks and misconfiguration handling

```bash
# On a disposable/test stack only: introduce one fault at a time (weak secret, bad public URL, DB/Redis down, unreachable SMTP/S3, hub token mismatch)
pnpm selfhost:doctor
# expected non-zero exit with a clear finding for that fault; restore config and re-run to PASS
```

**Expected result:** `doctor` catches missing DB/Redis, invalid/mismatched public URLs, weak/placeholder secrets, unreachable configured SMTP/storage, and hub-token issues; exits non-zero on failure and zero when clean.

**Evidence fields:** fault injected, doctor finding text/exit code, restored pass, operator/date (use disposable stack only).

**Status:** `PASS (automated + live positive)` (2027-01-02) - unit tests cover weak secrets, bad URLs, missing DB/Redis, SMTP/S3/hub/profile misconfiguration and exit codes; live `pnpm selfhost:doctor --offline`, `--live` (6 containers + `/readyz`), and `--live --profile hub` (7 containers) all PASS with 0 warnings. Destructive fault injection on the live stack was not left in place; covered by tests.

### V-09 Optional profiles: mail, s3, observability

```bash
docker compose -f deploy/selfhost/compose.yml --profile mail up -d
#   set MAIL_DRIVER=smtp, SMTP_HOST=mailpit, SMTP_PORT=1025, SMTP_SECURE=false, SMTP_FROM=...
#   trigger a notification; verify capture at http://localhost:8025
docker compose -f deploy/selfhost/compose.yml --profile s3 up -d
#   set STORAGE_DRIVER=s3, S3_ENDPOINT=http://minio:9000, bucket/keys from deploy/selfhost/.env
#   write/read a storage object; verify MinIO :9000 API and private bucket; console :9001 restricted
#   profile observability: starts optional local telemetry only when intentionally enabled
```

**Expected result:** optional containers run only when profiles are enabled; Mailpit captures mail over SMTP without external account; S3 storage works against MinIO (and a local emulator/fake in tests); no live vendor calls; all optional ports remain local/LAN-restricted; disabling profiles returns to default stack.

**Evidence fields:** profiles enabled, driver settings (secrets redacted), capture/object checks, meta modes, doctor result, profile ports/firewall notes, platform/mode.

**Status:** `PASS (automated + partial live)` (2027-01-02) - SMTP adapter delivered to live local Mailpit (`smtp_a70685fb1797cd4484b97be5`, accepted `temp.guest@example.test`); local storage and S3 fake-MinIO tests pass; hub profile live healthy; Compose config for all profiles (`s3`, `mail`, `hub`, `observability`) validates. Full live MinIO/Mailpit/observability profile data-flow exercise against containers remains optional operator/CI verification (CI Compose smoke covers default stack).

### V-10 Security and legal-boundary checks (self-host)

```bash
pnpm selfhost:doctor
pnpm test:security      # if building from source; includes secret scan + pnpm audit
pnpm test:compliance    # if building from source; compliance/PIA/DPA/French audits
curl -fsS http://localhost:8080/v1/meta
# Verify: no seed demo data, no card fields accepted, legal/fiscal print kinds rejected (422 legal_bill_not_supported),
# /privacy notice visible FR-first, non-fiscal receipt copy, owner MFA available, security headers present, HTTPS HSTS in domain mode
```

**Expected result:** checks pass; no card data/PAN accepted or stored; legal bill printing rejected; certified POS boundary documented and followed; privacy notice/consent/retention configured; French-first UI intact; strong secrets and non-root containers; no demo data in production.

**Evidence fields:** command exits, header/cookie checks, negative test results (card payload rejected, legal bill rejected), compliance docs reviewed/signed by operator, operator/date.

**Status:** `PASS (automated)` for repository controls via `pnpm test:security` / `pnpm test:compliance`; live `/v1/meta` confirmed defaults/no secrets; `doctor` live passed. `MANUAL` operator sign-off items remain in [security-checklist.md](./security-checklist.md).

## Platform and mode matrix

Every platform/mode combination must pass the scenarios above according to its column. Fill with the measured result/evidence reference when run; do not copy another platform's result.

| ID | Host / Docker | Mode | Fresh install (V-01) | No-SMTP (V-04) | No-S3 (V-05) | Hub-disabled (V-06) | Backup/restore (V-02) | Upgrade/rollback (V-03) | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `P-01` | Linux x86_64/arm64 (Docker Engine + Compose v2) | Local/LAN HTTP `:8080`/`:8082` | pending | pending | pending | pending | pending | pending | `PENDING` |
| `P-02` | Linux x86_64/arm64 (Docker Engine + Compose v2) | HTTPS domain `:80`/`:443` + ACME | pending | pending | pending | pending | pending | pending | `PENDING` / `MANUAL` (DNS + ACME) |
| `P-03` | Windows 11 + WSL 2 + Docker Desktop (commands in WSL 2) | Local/LAN HTTP `:8080`/`:8082` | PASS | PASS | PASS | PASS | PASS | PARTIAL (dry-run; published-image upgrade pending) | `PASS (localhost live) / PARTIAL (upgrade image)` |
| `P-04` | Windows 11 + WSL 2 + Docker Desktop (commands in WSL 2) | HTTPS domain `:80`/`:443` + ACME | pending | pending | pending | pending | pending | pending | `PENDING` / `MANUAL` (DNS + ACME) |
| `P-05` | macOS (Apple silicon/Intel) + Docker Desktop/Colima | Local/LAN HTTP `:8080`/`:8082` | pending | pending | pending | pending | pending | pending | `PENDING` |
| `P-06` | macOS (Apple silicon/Intel) + Docker Desktop/Colima | HTTPS domain `:80`/`:443` + ACME | pending | pending | pending | pending | pending | pending | `PENDING` / `MANUAL` (DNS + ACME) |

**Mode-specific command deltas:**

- **Local/LAN HTTP (P-01, P-03, P-05):** `VIF_ENV=local`, `VIF_ALLOW_INSECURE_HTTP=true`, HTTP public URLs using the LAN IP (`http://<lan-ip>:8080`, KDS `http://<lan-ip>:8082`), `VIF_COOKIE_SECURE=false`, `VIF_TRUST_PROXY=1`; verify from a second LAN device (KDS/tablet) and Windows firewall/WSL port publishing as applicable. Never use this mode for internet exposure.
- **HTTPS domain (P-02, P-04, P-06):** `VIF_ENV=production`, `VIF_ALLOW_INSECURE_HTTP=false`, `https://` public web/API/KDS origins (valid DNS + ports `80`/`443`), `VIF_COOKIE_SECURE=true`, `VIF_TRUST_PROXY=1`; verify valid certificate/HTTP→HTTPS redirect/HSTS/Secure cookies, WebSocket/SSE through the proxy, and ACME issuance. For an internal-only domain, use a trusted internal CA and record that choice; public acceptance requires a publicly trusted certificate (or trusted CA on managed devices). DNS/ACME issuance is `MANUAL`.

## What CI and self-host verification runs

Status of automation on this branch/release:

| Gate | Command/workflow | What it proves | Current status |
| --- | --- | --- | --- |
| Docs links | `pnpm test:docs` (`scripts/docs-link-check.mjs`) | Every relative Markdown link resolves. | `PASS` (131 files / 791 links, final local gate run 2027-01-02). |
| Unit/integration/security/compliance | `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:db`, `pnpm test:security`, `pnpm test:compliance`, `pnpm test:restore`, `pnpm test:chaos` | Existing app/domain/DB/security/compliance/restore behavior; STEP-043 identity/bootstrap; STEP-044 driver selection/local storage/SMTP/S3 fakes; STEP-046 backup/restore/upgrade helpers. | `PASS (automated)` - lint 942 files (0 errors), typecheck 21/21 + root, unit 571/571 (85 files), DB 173/173 (32 files), security 28+5 (0 secrets/1065 files, 0 vulns), compliance 28+4 (French 2888 keys), build 14/14; see `PLAN.md`/`CHANGELOG.md` final run. |
| Compose config + smoke | `docker compose -f deploy/selfhost/compose.yml config`; fresh volumes -> migrate -> health -> login -> public booking -> KDS | STEP-045 Compose kit boots without accounts/domain; migration ordering; proxy wiring; default stack no demo seed. | `PASS` locally on Windows/WSL (2027-01-02) for config, fresh-volume build/up, migration-before-API, health/login/KDS/public pages/meta; GitHub-hosted Compose smoke workflow run pending. |
| Self-host CLI/ops tests | `pnpm selfhost:init`, `doctor`, `backup`, `restore`, `upgrade --dry-run`, `hub-token`, `version`; `tests/selfhost-cli.test.ts` | Setup generates secrets/config; doctor negative checks; backup/restore hashes/rows/migrations; upgrade/rollback plan; hub token issue/rotate. | `PASS` unit 45/45 across selfhost CLI/Compose/release/prelaunch test files + live init/doctor/backup/restore/hub-token/upgrade-dry-run on Windows/WSL; live upgrade from published GHCR image pending release. |
| CI Docker + release pipeline | PR workflow: Docker build + Compose smoke + migration/upgrade test; CodeQL/secret/dependency review. Tag `v*`: multi-arch GHCR images (`api/web/kds/hub`) with semver + `latest`, SBOM, provenance, changelog notes; boot published images through Compose pinned to the tag. | Published image bootability, reproducibility, supply-chain artifacts, upgrade path. | Workflows + static tests `PASS (automated)` (`tests/release-workflows.test.ts` 11/11). Tag Release workflow `53249276411` `PASS` on 2027-01-02 with all four multi-arch images and GitHub release assets. Main-branch CI `e2e`/`visual`/`compose-smoke`/`migration-upgrade` still failing; published-image boot through Compose remains pending. |
| Self-host operator verification | This matrix on the target host(s) and modes (P-01..P-06) | Real OS/Docker/LAN/domain behavior, firewall/WSL, backups, upgrades, evidence. | P-03 localhost Windows/WSL local/LAN HTTP `PASS` (see evidence below); P-01/P-05 native Linux/macOS, P-02/P-04/P-06 HTTPS/ACME, second-device LAN, and published-image upgrade remain `PENDING`/`MANUAL`. |
| Live vendors / legal / venue | N/A (out of scope for CI) | Real SMTP/Twilio/Postmark/Moneris/Lightspeed enablement, PCI/partner review, certified POS legal-bill workflow, real Quebec compliance sign-off. | Not claimed by this matrix; requires venue/counsel/provider sign-off. |

At `v0.1.0` release sign-off (`STEP-049`), replace every `PENDING` that has been run with `PASS`/observed evidence and leave anything unrun honestly marked with the reason. No fabricated timings, hashes, digests, or pass claims.

## Evidence record template (copy per run)

```text
Scenario / ID:            V-__ / P-__
Date/time (start/end):    ____  (measure; do not estimate)
Operator:                 ____
Commit / release tag:     ____
Image version/digests:    VIF_VERSION=____  api=sha256:____ web=____ kds=____ hub=____
Host OS + kernel:         ____
Docker / Compose versions: ____
Mode:                     local/LAN HTTP | HTTPS domain
Domain/cert issuer (HTTPS): ____
Commands run (exact):     ____
Exit codes:               ____
Migration count before/after: ____ / ____
/readyz, /login, KDS, /v1/meta result: ____
Profile/containers running: ____
Backup archive / SHA-256 / size: ____
Restore comparison (migrations, row counts, hashes, storage): ____
Measured timings (backup/restore/upgrade/rollback): ____
Deviations/failures + follow-up: ____
Evidence location (redacted): ____
```

Do not paste passwords, tokens, secrets, real guest/staff PII, or unredacted logs into this file or public issues.

## v0.1.0 live verification evidence (2027-01-02, Windows 11 + WSL 2 + Docker Desktop, local/LAN HTTP)

- **Build/config:** `docker compose -p vif-selfhost -f deploy/selfhost/compose.yml --env-file deploy/selfhost/.env build` built `ghcr.io/duckiec/vif-{api,web,kds}:0.1.0`; optional hub build built `ghcr.io/duckiec/vif-hub:0.1.0`. `docker compose ... config` validated default and profile combinations.
- **Init/config/doctor:** `pnpm selfhost:init` generated `deploy/selfhost/.env` with strong secrets, `VIF_ENV=local`, `VIF_ALLOW_INSECURE_HTTP=true`, site addresses `:8080`/`:8082`; `pnpm selfhost:doctor --offline` PASS (0 warnings).
- **Fresh stack/up:** `pnpm selfhost:up` started Postgres/Redis, one-shot `migrate` exited 0 before API, API/web/KDS/Caddy reached healthy; no optional profile services started by default. `GET /readyz` 200 (`database up`, `redis up`); `GET /v1/meta` 200 version `0.1.0`, adapters `pos=sandbox`, `payments=sandbox`, `sms=log`, `email=log`, `storage=local`, public URLs `localhost:8080`/`8082`; `/login` 200, KDS `/` 200, `/book/maison-orme` 200, `/qr/maison-orme` 200.
- **Bootstrap/login/invite:** `pnpm selfhost:init --bootstrap --no-up --tenant "Selfhost Test" --venue "Salle Test" --owner "Owner Test" --username selftest` ran migrations, created tenant/venue/owner, printed one-time password once; `POST /v1/auth/login` by username returned 200; created username-only copyable invite returned 201 (`invitePath`), public preview returned 200 with `email=null`, `username=invite.test`, venue/tenant names.
- **Backup/restore:** `pnpm selfhost:backup` produced backup directory with `postgres.sql`, `manifest.json`, `volumes/vif-selfhost_storage_data.tar.gz` (68 tables/5 rows/1 volume); after adding post-backup invite + storage files, `pnpm selfhost:restore --from backups/selfhost/20270102T041023Z --yes` recreated DB/volumes, restored, ran migrations, and verified 68 tables/5 rows/1 volume with matching hashes. Post-restore `/readyz` 200, username login 200, storage marker `marker-before-backup` restored and post-backup `after.txt` absent, post-backup invite absent (same username invited again successfully). Regression fix: backup now includes Postgres ACL grants (`vif_app`) and restore ensures the runtime role exists.
- **Doctor/hub/token/upgrade:** `pnpm selfhost:doctor --live` PASS (6 containers + `/readyz`); `--profile hub` started `ghcr.io/duckiec/vif-hub:0.1.0` healthy, `GET http://localhost:4000/health` 200 `status=ok` (LAN-only/unconfigured sync), `doctor --live --profile hub` PASS (7 containers); `pnpm selfhost:hub-token` issue + `--rotate` verified on temp env copy (printed once); `pnpm selfhost:upgrade --to 0.1.0 --dry-run` printed pull/migrate/up/rollback commands.
- **Not run live:** published GHCR multi-arch images (not pushed), real `v0.1.0` tag/release/GitHub Actions run, live upgrade from prior published tag, HTTPS/ACME domain mode, native Linux/macOS hosts, second LAN device/firewall check, live MinIO/Mailpit/observability profile end-to-end. Timings not recorded; no timings fabricated. All live stack, backup, `.env`, and temp files were cleaned up after evidence collection.

## STEP-048 original docs-worktree verification evidence

- `pnpm test:docs`: `PASS` (2027-01-01): `{"scenario":"docs-link-check","result":"PASS","filesChecked":123,"linksChecked":638}` after the original docs-only edits.
- `pnpm lint`: `PASS` (2027-01-01): 899 files checked, 0 errors, 34 pre-existing warnings (no new warnings from `docs/selfhost/`); documentation-only change.
- `pnpm typecheck`: not required for Markdown-only docs; no TypeScript/package files changed.
- The STEP-048 docs worktree had no Docker/DB/E2E runs; those scenarios were subsequently executed in the integrated v0.1.0 local verification recorded above (Windows/WSL localhost) and the remaining unrun rows stay honestly `PENDING`/`MANUAL`. No timings, image digests, or run results are fabricated.

Related: [README.md](./README.md), [operations.md](./operations.md), [security-checklist.md](./security-checklist.md), [architecture.md](./architecture.md), [configuration.md](./configuration.md), [reliability.md](../reliability.md), [ci-cd.md](../ci-cd.md).
