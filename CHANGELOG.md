# Changelog

All notable changes to Vif are documented in this file. The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project aims to follow semantic versioning once releases begin.

## [Unreleased]

### Added

- Open-source repository baseline: `LICENSE` (MIT NON-AI License), community/security/support/governance docs, issue/PR templates, docs link checker, and full-history secret scan (`STEP-041`).
- Runtime configuration and API contracts (`STEP-042`): env-driven public URLs/CORS/trust-proxy/cookie settings with production validation, `/healthz` + `/readyz` probes (keeping `/health`), `/v1/meta` capabilities/adapters/public URLs, `/openapi.json` + self-contained `/docs`, generated `@vif/api-client` and OpenAPI export (`pnpm api:generate`), proxy/WebSocket/cookie integration tests, and `docs/runtime-config.md`.
- Planned M7 packaging track in `PLAN.md` (`STEP-041`..`STEP-049`): env-driven URLs/API contracts, username-first bootstrap with optional email/SMTP, pluggable local/sandbox adapters, self-host Compose/Caddy kit, ops CLI, GHCR multi-arch releases, self-host docs, and `v0.1.0` launch.
- First-run bootstrap and optional email identity (`STEP-043`): migration `0018_auth_bootstrap.sql` makes `app_user.email` / `invite.email` nullable and adds unique `username` login handles; `pnpm bootstrap` creates the first tenant/venue/owner and prints one-time credentials with no SMTP; username-first login and copyable username-only/optional-email invites keep existing email flows compatible; `pnpm admin reset-password` recovers locked accounts/revokes sessions/optionally resets MFA offline with an audit event; `/v1/me`, staff, invite, and login contracts include optional `username`/`email`; web/KDS/tablet login uses a username-or-email field; `docs/bootstrap.md`.

### Changed

- Demo/fictional Maison Orme seed is strictly opt-in: plain `pnpm db:reset` / `pnpm db:seed` now apply only the safe `local.baseline` seed marker; use `pnpm db:reset:demo` / `pnpm db:seed:demo` (or `--demo` / `VIF_SEED_DEMO=1`) for the fictional demo dataset, which never runs automatically in production.
- Rewrote `README.md` as a product/quickstart/contributing entry point instead of an implementation wall-of-text.
- Adopted the established `MIT NON-AI License` (`NON-AI-MIT` from `non-ai-licenses/non-ai-licenses`) for the repository; package manifests now point to the repository license.

### Documentation

- Added `docs/README.md` with the public documentation boundary and full docs index.
- Added pilot readiness docs (`docs/shadow-services.md`, `docs/go-live.md`, `docs/pilot-review.md`, `docs/scale-decision.md`, `docs/post-mvp-backlog.md`) and the `STEP-035`..`STEP-040` rehearsal evidence.

### Verification

- `STEP-001`..`STEP-040` completed/rehearsed per `PLAN.md` and `docs/acceptance-tests.md`; final full run before M7: `pnpm test` 499/499, lint 858 files, typecheck 21/21 + root, build 14/14, pilot rehearsal PASS, `pilot-smoke` 3/3.
- `STEP-043`: `pnpm test` 512/512 (77 files), `pnpm test:db` 173/173 (32 files), `pnpm test:security` PASS (0 secrets across 1004 files, 0 vulns), `pnpm test:compliance` PASS (French 2876 keys), `pnpm build` 14/14, `pnpm lint` 890 files (0 errors), `pnpm typecheck` 21/21 + root, `pnpm test:docs` 114 files/499 links, `pnpm api:generate` 148 paths/165 ops; fresh `pnpm db:reset` + `pnpm bootstrap` + `pnpm admin reset-password` + `pnpm db:reset:demo` verified manually.

## [0.0.0] - 2026-12-15

### Added

- Initial Vif monorepo skeleton: pnpm workspace + Turborepo, 5 apps, 9 packages, Biome, TypeScript strict config, CI, local Docker stack, and Service Clair design system foundation.
- Deterministic fictional Maison Orme pilot dataset and 40-step implementation plan (`STEP-001`..`STEP-040`).
