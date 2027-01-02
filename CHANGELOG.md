# Changelog

All notable changes to Vif are documented in this file. The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project aims to follow semantic versioning once releases begin.

## [Unreleased]

### Changed

- Rewrote the root `README.md` around light/dark SVG banners, an architecture diagram, a shorter overview, a working quickstart, self-hosting commands, and a compact documentation table.
- Added `docs/writing-style.md` with anti-slop rules, negative examples, source references, and a verify-don't-guess checklist. Applied a style pass across `docs/`: removed decorative rules and prose em dashes, tightened headings, and trimmed boilerplate.
- Updated `docs/launch-checklist.md`, `README.md`, and the self-host verification matrix with the 2027-01-02 public repository, `v0.1.0` release, GHCR image, and security-setting status.

## [0.1.0] - 2027-01-01

### Added

- Open-source repository baseline (`STEP-041`): `LICENSE` (MIT NON-AI License), community/security/support/governance docs, issue/PR templates, docs link checker, and full-history secret scan.
- Runtime configuration and API contracts (`STEP-042`): env-driven public URLs/CORS/trust-proxy/cookie settings with production validation, `/healthz` + `/readyz` probes (keeping `/health`), `/v1/meta` capabilities/adapters/public URLs, `/openapi.json` + self-contained `/docs`, generated `@vif/api-client` and OpenAPI export (`pnpm api:generate`), proxy/WebSocket/cookie integration tests, and `docs/runtime-config.md`.
- First-run bootstrap and optional email identity (`STEP-043`): migration `0018_auth_bootstrap.sql` makes `app_user.email` / `invite.email` nullable and adds unique `username` login handles; `pnpm bootstrap` creates the first tenant/venue/owner and prints one-time credentials with no SMTP; username-first login and copyable username-only/optional-email invites keep existing email flows compatible; `pnpm admin reset-password` recovers locked accounts/revokes sessions/optionally resets MFA offline with an audit event; `/v1/me`, staff, invite, and login contracts include optional `username`/`email`; web/KDS/tablet login uses a username-or-email field; `docs/bootstrap.md`.
- Pluggable provider adapters (`STEP-044`): `MAIL_DRIVER=log|smtp|postmark`, `SMS_DRIVER=log|twilio`, `PAYMENT_DRIVER=sandbox|moneris`, `POS_DRIVER=sandbox|lightspeed`, and `STORAGE_DRIVER=local|s3` with backwards-compatible local/sandbox defaults; dependency-free SMTP adapter (plain/STARTTLS/TLS, optional AUTH, Mailpit/temp-address support), local log drivers with no recipient/body leakage, atomic local filesystem storage with safe path handling, and optional S3/MinIO SigV4 adapter; `/v1/meta` reports selected drivers/configured capabilities; notifications UI shows driver/not-configured states; `docs/providers.md`.
- Self-host production images and Compose kit (`STEP-045`): multi-stage non-root Dockerfiles for API (prod `pnpm deploy`), Next.js web (standalone build), static KDS (nginx-unprivileged), and Venue Hub; `deploy/selfhost/compose.yml` with Postgres/Redis/one-shot migrate (never demo seed)/API/web/KDS/Caddy, optional `s3`/`mail`/`hub`/`observability` profiles, named persistent volumes, healthchecks, Caddyfile routing/WebSocket/SSE/security headers, `compose.https.yml`, `.env.example`, and `VIF_ALLOW_INSECURE_HTTP` explicit local/LAN HTTP opt-in (production HTTPS validation stays default).
- Self-host setup/operations CLI (`STEP-046`): `scripts/selfhost/` + `pnpm selfhost:init|setup|up|down|logs|ps|doctor|backup|restore|upgrade|hub-token|version`; generates strong secrets/URLs/site addresses into `deploy/selfhost/.env`, validates config/secrets/URLs/DB/Redis/SMTP/S3/hub in `doctor`, backs up Postgres `pg_dump` + persistent volumes with checksums/manifest, verifies/restores into fresh volumes with row/hash comparison, upgrades pinned images with migrations/health polling and rollback instructions, and issues/rotates hub sync tokens.
- GHCR release pipeline and supply-chain CI (`STEP-047`): `release.yml` on `v*` tags gates lint/typecheck/tests/security/docs and publishes multi-arch (`linux/amd64`, `linux/arm64`) `ghcr.io/duckiec/vif-{api,web,kds,hub}` images with semver/`latest` tags, OCI labels, SBOM, provenance/attestation, and changelog release notes; CI adds Docker build, Compose smoke, migration/upgrade smoke, CodeQL, dependency review, gitleaks/history secret scan; Dependabot config; `docs/release.md`.
- Self-host documentation and verification matrix (`STEP-048`): `docs/selfhost/` quickstart, architecture, full environment reference, reverse proxy/TLS, providers, operations, security checklist, hardware sizing, and verification matrix covering fresh install/backup/restore/upgrade/no-SMTP/no-S3/hub-disabled/local/LAN/HTTPS scenarios across Windows/WSL and Linux/macOS.
- v0.1.0 launch artifacts (`STEP-049`): `docs/release-notes-v0.1.0.md`, `docs/launch-checklist.md` (repository-ready vs human/GitHub-admin/legal actions), `docs/cloud-reference.md` optional Fly.io reference, `docs/roadmap.md`, `scripts/prelaunch-check.mjs` (`pnpm prelaunch:check`), and `tests/prelaunch-check.test.ts`.

### Fixed

- Root `pnpm test` builds workspace packages before running Vitest so it passes from a clean checkout/CI runner; dashboard integration timing assertions keep the 2-second max budget while allowing 1-second median / 1.5-second p95 headroom on shared CI runners.

### Changed

- Demo/fictional Maison Orme seed is strictly opt-in: plain `pnpm db:reset` / `pnpm db:seed` apply only the safe `local.baseline` seed marker; use `pnpm db:reset:demo` / `pnpm db:seed:demo` (or `--demo` / `VIF_SEED_DEMO=1`) for the fictional demo dataset, which never runs automatically in production.
- Rewrote `README.md` as a product/quickstart/self-hosting/contributing entry point instead of an implementation wall-of-text.
- Adopted the established `MIT NON-AI License` (`NON-AI-MIT` from `non-ai-licenses/non-ai-licenses`) for the repository; package manifests point to the repository license.
- Bumped root and all 14 workspace manifests to `0.1.0`; `/v1/meta` and release/image defaults use `0.1.0`.

### Documentation

- Added `docs/README.md` with the public documentation boundary and full docs index.
- Added pilot readiness docs (`docs/shadow-services.md`, `docs/go-live.md`, `docs/pilot-review.md`, `docs/scale-decision.md`, `docs/post-mvp-backlog.md`) and the `STEP-035`..`STEP-040` rehearsal evidence.
- Added self-host docs (`docs/selfhost/`), provider/notifications/runtime docs, release/versioning policy, optional cloud reference, roadmap, and launch checklist; updated README/CONTRIBUTING/SUPPORT/security/acceptance docs.

### Verification

- `STEP-001`..`STEP-040` completed/rehearsed per `PLAN.md` and `docs/acceptance-tests.md`; final full run before M7: `pnpm test` 499/499, lint 858 files, typecheck 21/21 + root, build 14/14, pilot rehearsal PASS, `pilot-smoke` 3/3.
- `STEP-043`: `pnpm test` 512/512 (77 files), `pnpm test:db` 173/173 (32 files), `pnpm test:security` PASS (0 secrets across 1004 files, 0 vulns), `pnpm test:compliance` PASS (French 2876 keys), `pnpm build` 14/14, `pnpm lint` 890 files (0 errors), `pnpm typecheck` 21/21 + root, `pnpm test:docs` 114 files/499 links, `pnpm api:generate` 148 paths/165 ops; fresh `pnpm db:reset` + `pnpm bootstrap` + `pnpm admin reset-password` + `pnpm db:reset:demo` verified manually.
- Integrated v0.1.0 verification (2027-01-02, final local gate run): `pnpm lint` 942 files (0 errors / 34 existing warnings), `pnpm typecheck` 21/21 + root, `pnpm test` 571/571 (85 files), `pnpm test:db` 173/173 (32 files), `pnpm test:security` PASS (28 unit + 5 integration, 0 secrets across 1065 files, 0 vulnerabilities), `pnpm test:compliance` PASS (28 unit + 4 integration, French 2888 keys in parity), `pnpm build` 14/14, `pnpm test:docs` PASS (131 files / 791 links), `pnpm test:history` PASS (92 commits / 1182 historical paths / 0 findings), `pnpm prelaunch:check` 6/6, `pnpm api:generate` no unintended diff (148 paths / 165 operations), selfhost/Compose/release/prelaunch tests 45/45. Live Windows 11 + WSL 2 Docker localhost self-host verification (build/up, migrate-before-API, health/meta/login/KDS/public booking/QR, optional hub profile, username bootstrap/login/invite, backup/restore, doctor, hub-token, upgrade `--dry-run`) recorded in `docs/selfhost/verification-matrix.md`; published GHCR images, real `v0.1.0` tag/GitHub Actions run, published-image upgrade, native Linux/macOS, HTTPS/ACME/domain, and second-device LAN checks remain pending/manual human release steps.

## [0.0.0] - 2026-12-15

### Added

- Initial Vif monorepo skeleton: pnpm workspace + Turborepo, 5 apps, 9 packages, Biome, TypeScript strict config, CI, local Docker stack, and Service Clair design system foundation.
- Deterministic fictional Maison Orme pilot dataset and 40-step implementation plan (`STEP-001`..`STEP-040`).
