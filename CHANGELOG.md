# Changelog

All notable changes to Vif are documented in this file. The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project aims to follow semantic versioning once releases begin.

## [Unreleased]

### Added

- Open-source repository baseline: `LICENSE` (MIT NON-AI License), community/security/support/governance docs, issue/PR templates, docs link checker, and full-history secret scan (`STEP-041`).
- Runtime configuration and API contracts (`STEP-042`): env-driven public URLs/CORS/trust-proxy/cookie settings with production validation, `/healthz` + `/readyz` probes (keeping `/health`), `/v1/meta` capabilities/adapters/public URLs, `/openapi.json` + self-contained `/docs`, generated `@vif/api-client` and OpenAPI export (`pnpm api:generate`), proxy/WebSocket/cookie integration tests, and `docs/runtime-config.md`.
- Planned M7 packaging track in `PLAN.md` (`STEP-041`..`STEP-049`): env-driven URLs/API contracts, username-first bootstrap with optional email/SMTP, pluggable local/sandbox adapters, self-host Compose/Caddy kit, ops CLI, GHCR multi-arch releases, self-host docs, and `v0.1.0` launch.

### Changed

- Rewrote `README.md` as a product/quickstart/contributing entry point instead of an implementation wall-of-text.
- Adopted the established `MIT NON-AI License` (`NON-AI-MIT` from `non-ai-licenses/non-ai-licenses`) for the repository; package manifests now point to the repository license.

### Documentation

- Added `docs/README.md` with the public documentation boundary and full docs index.
- Added pilot readiness docs (`docs/shadow-services.md`, `docs/go-live.md`, `docs/pilot-review.md`, `docs/scale-decision.md`, `docs/post-mvp-backlog.md`) and the `STEP-035`..`STEP-040` rehearsal evidence.

### Verification

- `STEP-001`..`STEP-040` completed/rehearsed per `PLAN.md` and `docs/acceptance-tests.md`; final full run before M7: `pnpm test` 499/499, lint 858 files, typecheck 21/21 + root, build 14/14, pilot rehearsal PASS, `pilot-smoke` 3/3.

## [0.0.0] - 2026-12-15

### Added

- Initial Vif monorepo skeleton: pnpm workspace + Turborepo, 5 apps, 9 packages, Biome, TypeScript strict config, CI, local Docker stack, and Service Clair design system foundation.
- Deterministic fictional Maison Orme pilot dataset and 40-step implementation plan (`STEP-001`..`STEP-040`).
