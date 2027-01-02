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

## Current verification snapshot (STEP-048)

- **Docs link check (`pnpm test:docs`):** `PASS` — result recorded at the end of STEP-048 (see "STEP-048 verification evidence" below).
- **What exists in this worktree:** repository baseline through `STEP-043` (runtime config, bootstrap/optional email, existing tests). The Compose kit (`deploy/selfhost/compose.yml`), self-host CLI (`scripts/selfhost/`, `pnpm selfhost:*`), and GHCR images are implemented in `STEP-045`/`STEP-046`/`STEP-047` and are **not present in this STEP-048 docs worktree**. Accordingly, all Compose/CLI/image scenarios below are marked `PENDING` until those steps land and CI/self-host runs execute them.
- **Not run here (by scope):** no Docker, database, E2E, or live vendor commands were run in STEP-048; no run timings are recorded or fabricated.

## Scenario matrix (functional)

Commands assume the repository root on Linux/macOS or WSL 2, a working `docker compose`, and `pnpm install --frozen-lockfile` complete.

### V-01 Fresh install (default no-vendor stack)

**Applies to:** Linux/macOS Docker, Windows/WSL Docker; local/LAN HTTP default and HTTPS domain mode.

```bash
pnpm selfhost:init          # choose tenant/venue/owner username (+ optional email), save printed one-time password
pnpm selfhost:up
pnpm selfhost:ps
pnpm selfhost:doctor
curl -fsS http://localhost:8080/readyz
curl -fsS http://localhost:8080/v1/meta
curl -fsS -o /dev/null -w '%{http_code}\n' http://localhost:8080/login
curl -fsS -o /dev/null -w '%{http_code}\n' http://localhost:8082/
```

**Expected result:**

- `init` generates `.env`/secrets/Caddy config with no manual editing and prints the owner one-time password once; no SMTP/S3/hub/vendor account is requested or required.
- `migrate` one-shot job completes successfully **before** API starts (API healthy after migration); Postgres/Redis/API/web/KDS healthy; optional profile containers absent.
- `/readyz` returns HTTP 200 with healthy Postgres + Redis; `/login` and KDS `/` return 200; `/v1/meta` reports version `0.1.0` (or pinned `VIF_VERSION`), adapter modes `MAIL_DRIVER=log`, `SMS_DRIVER=log`, `PAYMENT_DRIVER=sandbox`, `POS_DRIVER=sandbox`, `STORAGE_DRIVER=local`, public URLs, and no secrets.
- Admin can sign in with username (email optional); no fictional Maison Orme demo tenant/users exist; no `VIF_SEED_DEMO` in production env.
- `pnpm selfhost:doctor` exits 0.

**Evidence fields:** date/time, operator, commit/tag, `VIF_VERSION`, OS + Docker/Compose versions, mode (LAN/HTTPS), `init` exit + note that password printed once (never record the password), `ps` states, `migrate` exit + migration count, `/readyz` body/status, `/v1/meta` modes/version, `/login`/KDS HTTP codes, `doctor` exit + summary, measured elapsed time from `init` to working login (optional, measured only).

**Status:** `PENDING` (STEP-045/046). Existing automation: `pnpm test:e2e -- pilot-smoke` covers pre-service smoke against the app; not a substitute for fresh-stack verification.

### V-02 Backup and restore

**Applies to:** Linux/macOS Docker, Windows/WSL Docker; run in both modes where practical.

```bash
# Seed/identify a known marker: owner login, a test reservation/order or settings change, and a local storage file/export
pnpm selfhost:backup                     # note archive path + checksum
sha256sum <backup-archive>               # macOS: shasum -a 256 <backup-archive>
pnpm selfhost:down
pnpm selfhost:restore <backup-archive>   # destructive; confirm target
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

**Status:** `PENDING` (STEP-046 backup/restore implementation + integration tests). Existing related automation: `pnpm test:restore` (STEP-032 logical Postgres restore drill with hash/migration/RLS verification, local seeded DB); `pnpm test:chaos` (reliability/restore gates). These do not replace the self-host command test.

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

**Status:** `PENDING` (STEP-046 `upgrade` + STEP-047 release images). Existing automation: STEP-047 PR gate adds Compose migration/upgrade test and release workflow pulls/boots published images; not yet present in this worktree.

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

**Status:** `PENDING` for self-host stack (STEP-045 compose smoke) + `PASS (automated)` for identity without email: `tests/integration/bootstrap.test.mjs` via `pnpm test:db` (STEP-043) covers fresh-DB bootstrap/login without email/copyable username invite/admin recovery/demo-seed opt-in.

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

**Status:** `PENDING` (STEP-044 local storage adapter + STEP-045 compose volume/smoke).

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

**Status:** `PENDING` (STEP-045/046 hub profile + token CLI). Existing hub functionality is covered by `pnpm --filter hub test` / `pnpm test:db` (STEP-020/021) but not through the self-host profile.

### V-07 Offline admin recovery and copyable invites

```bash
pnpm admin reset-password --identifier <username-or-email>
# verify old password rejected, new printed password works, old sessions revoked
pnpm admin reset-password --identifier <username-or-email> --reset-mfa
# verify MFA reset + new password works
```

**Expected result:** reset exits 0, prints a generated 24-char password once; old sessions are revoked; audit `auth.password_reset` written; `--reset-mfa` clears TOTP; no email/SMTP involved.

**Evidence fields:** command exit, session revocation check, login check, audit row presence (no password), operator/date. Never record passwords.

**Status:** `PASS (automated)` — `tests/integration/bootstrap.test.mjs` (via `pnpm test:db`, STEP-043). `MANUAL` confirmation on the target self-host stack via V-04.

### V-08 `doctor` negative checks and misconfiguration handling

```bash
# On a disposable/test stack only: introduce one fault at a time (weak secret, bad public URL, DB/Redis down, unreachable SMTP/S3, hub token mismatch)
pnpm selfhost:doctor
# expected non-zero exit with a clear finding for that fault; restore config and re-run to PASS
```

**Expected result:** `doctor` catches missing DB/Redis, invalid/mismatched public URLs, weak/placeholder secrets, unreachable configured SMTP/storage, and hub-token issues; exits non-zero on failure and zero when clean.

**Evidence fields:** fault injected, doctor finding text/exit code, restored pass, operator/date (use disposable stack only).

**Status:** `PENDING` (STEP-046 doctor acceptance).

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

**Status:** `PENDING` (STEP-044 SMTP/S3 tests + STEP-045 profiles). Existing automation: `pnpm test:notifications` (sandbox notifications/config/consent); STEP-044 adds SMTP capture/local storage/S3 fake tests per plan.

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

**Status:** `PASS (automated)` for repository controls via `pnpm test:security` / `pnpm test:compliance` (existing STEP-029/030); `PENDING`/`MANUAL` for the deployed self-host stack checklist in [security-checklist.md](./security-checklist.md).

## Platform and mode matrix

Every platform/mode combination must pass the scenarios above according to its column. Fill with the measured result/evidence reference when run; do not copy another platform's result.

| ID | Host / Docker | Mode | Fresh install (V-01) | No-SMTP (V-04) | No-S3 (V-05) | Hub-disabled (V-06) | Backup/restore (V-02) | Upgrade/rollback (V-03) | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `P-01` | Linux x86_64/arm64 (Docker Engine + Compose v2) | Local/LAN HTTP `:8080`/`:8082` | pending | pending | pending | pending | pending | pending | `PENDING` |
| `P-02` | Linux x86_64/arm64 (Docker Engine + Compose v2) | HTTPS domain `:80`/`:443` + ACME | pending | pending | pending | pending | pending | pending | `PENDING` / `MANUAL` (DNS + ACME) |
| `P-03` | Windows 11 + WSL 2 + Docker Desktop (commands in WSL 2) | Local/LAN HTTP `:8080`/`:8082` | pending | pending | pending | pending | pending | pending | `PENDING` |
| `P-04` | Windows 11 + WSL 2 + Docker Desktop (commands in WSL 2) | HTTPS domain `:80`/`:443` + ACME | pending | pending | pending | pending | pending | pending | `PENDING` / `MANUAL` (DNS + ACME) |
| `P-05` | macOS (Apple silicon/Intel) + Docker Desktop/Colima | Local/LAN HTTP `:8080`/`:8082` | pending | pending | pending | pending | pending | pending | `PENDING` |
| `P-06` | macOS (Apple silicon/Intel) + Docker Desktop/Colima | HTTPS domain `:80`/`:443` + ACME | pending | pending | pending | pending | pending | pending | `PENDING` / `MANUAL` (DNS + ACME) |

**Mode-specific command deltas:**

- **Local/LAN HTTP (P-01, P-03, P-05):** `VIF_ENV=local`, HTTP public URLs using the LAN IP (`http://<lan-ip>:8080`, KDS `http://<lan-ip>:8082`), `VIF_COOKIE_SECURE=false`, `VIF_TRUST_PROXY=1`; verify from a second LAN device (KDS/tablet) and Windows firewall/WSL port publishing as applicable. Never use this mode for internet exposure.
- **HTTPS domain (P-02, P-04, P-06):** `VIF_ENV=production`, `https://` public web/API/KDS origins (valid DNS + ports `80`/`443`), `VIF_COOKIE_SECURE=true`, `VIF_TRUST_PROXY=1`; verify valid certificate/HTTP→HTTPS redirect/HSTS/Secure cookies, WebSocket/SSE through the proxy, and ACME issuance. For an internal-only domain, use a trusted internal CA and record that choice; public acceptance requires a publicly trusted certificate (or trusted CA on managed devices). DNS/ACME issuance is `MANUAL`.

## What CI and self-host verification runs

Status of automation on this branch/release (planned by STEP-045..047; verify in CI results, do not assume):

| Gate | Command/workflow | What it proves | Current status in STEP-048 worktree |
| --- | --- | --- | --- |
| Docs links | `pnpm test:docs` (`scripts/docs-link-check.mjs`) | Every relative Markdown link resolves. | `PASS` (recorded below). |
| Unit/integration/security/compliance | `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:db`, `pnpm test:security`, `pnpm test:compliance`, `pnpm test:restore`, `pnpm test:chaos` | Existing app/domain/DB/security/compliance/restore behavior; STEP-043 identity/bootstrap; STEP-044 driver selection/local storage/SMTP/S3 fakes; STEP-046 backup/restore/upgrade helpers. | Existing STEP-043 suites present; STEP-044/046 additions pending in their steps. |
| Compose config + smoke | `docker compose -f deploy/selfhost/compose.yml config`; fresh volumes → migrate → health → login → public booking → KDS; `pnpm test:e2e -- pilot-smoke` | STEP-045 Compose kit boots without accounts/domain; migration ordering; proxy wiring; default stack no demo seed. | `PENDING` (STEP-045). |
| Self-host CLI/ops tests | `pnpm selfhost:doctor`, `pnpm selfhost:backup`, `pnpm selfhost:restore`, `pnpm selfhost:upgrade`; STEP-046 integration tests; `pnpm selfhost:version` | Setup generates secrets/config; doctor negative checks; backup/restore hashes/rows/migrations; upgrade + rollback; hub token issue/rotate. | `PENDING` (STEP-046). |
| CI Docker + release pipeline | PR workflow: Docker build + Compose smoke + migration/upgrade test; CodeQL/secret/dependency review. Tag `v*`: multi-arch GHCR images (`api/web/kds/hub`) with semver + `latest`, SBOM, provenance, changelog notes; boot published images through Compose pinned to the tag. | Published image bootability, reproducibility, supply-chain artifacts, upgrade path. | `PENDING` (STEP-047; verify workflow runs on GitHub). |
| Self-host operator verification | This matrix on the target host(s) and modes (P-01..P-06) | Real OS/Docker/LAN/domain behavior, firewall/WSL, backups, upgrades, evidence. | `PENDING` / `MANUAL` until run by CI/self-host operators at release. |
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

## STEP-048 verification evidence

- `pnpm test:docs` — `PASS` (2027-01-01): `{"scenario":"docs-link-check","result":"PASS","filesChecked":123,"linksChecked":638}` after the final doc edits.
- `pnpm lint` — `PASS` (2027-01-01): 899 files checked, 0 errors, 34 pre-existing warnings (no new warnings from `docs/selfhost/`); documentation-only change.
- `pnpm typecheck` — not required for Markdown-only docs; no TypeScript/package files changed.
- No Docker/DB/E2E commands were run in STEP-048; Compose/CLI/image scenarios remain `PENDING` for STEP-045..047 and release verification. No timings, image digests, or run results are fabricated.

Related: [README.md](./README.md), [operations.md](./operations.md), [security-checklist.md](./security-checklist.md), [architecture.md](./architecture.md), [configuration.md](./configuration.md), [reliability.md](../reliability.md), [ci-cd.md](../ci-cd.md).
