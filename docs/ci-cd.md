# Vif — CI/CD, Environments, Observability, and Seed Runner

> **Status:** Implemented in `STEP-006`; `STEP-007` registers the deterministic Maison Orme dataset on the seed runner. Local verification uses Docker-in-WSL for infrastructure, mock Sentry/OTLP backends, and a local staging rehearsal; real cloud deploys and Sentry/OTLP ingestion require the repository remote, GitHub/Fly.io credentials, and project DSNs/endpoints listed below.

---

## 1. Continuous integration

`.github/workflows/ci.yml` runs on every pull request and on pushes to `main`. Jobs run on Node 22 with pnpm 9.15.9 and npm caching (`pnpm install --frozen-lockfile`).

| Check | Job | Command | What it proves |
| --- | --- | --- | --- |
| Required | `lint` | `pnpm lint` | Biome formatting and lint across apps, packages, workflows, and tests |
| Required | `typecheck` | `pnpm typecheck` | All workspaces + root configs typecheck with strict TypeScript |
| Required | `unit` | `pnpm test` | Vitest unit/invariant suites (domain, tokens, UI, shells/i18n, observability helpers, STEP-007 schema/repository/seed contracts, floor-plan and host-board models) |
| Required | `integration` | `pnpm test:db` | Postgres 16.16 + Redis 7.4.12 service containers; migrations, schema/RLS/repository invariants, Maison Orme dataset, seed runner, health, auth, feature flags, floor plan API, host board API, observability pipeline and STEP-033 support tooling |
| Required | `e2e` | `pnpm test:e2e` | Playwright against the running API + web + Expo tablet web dev servers (Chromium in CI; installed Edge locally): auth/RBAC, floor plan editor, and host board flows |
| Required | `visual` | `pnpm test:visual` | 116 Storybook visual baselines across light/dark at 1×/2× (Chromium in CI; Edge locally) |
| Required | `build` | `pnpm build` | Turborepo build of all 14 workspaces |

Playwright browser selection: `VIF_E2E_BROWSER` and `VIF_VISUAL_BROWSER` default to installed `msedge` locally; CI installs Playwright Chromium (`pnpm exec playwright install --with-deps chromium`) and sets both to `default` so no channel override is used. The root Playwright config starts the API (`:3001`), Next.js manager web (`:3000`), and Expo tablet web host board (`:8081`, `EXPO_PUBLIC_API_URL=http://127.0.0.1:3001`) and runs `host-board` against the tablet at 1194x834 alongside the web flows.

**Branch protection:** mark `lint`, `typecheck`, `unit`, `integration`, `e2e`, `visual`, and `build` as required status checks on `main`. The same list lives in `deploy/environments.mjs` (`requiredStatusChecks`). `deploy-staging` is a CD job, not a PR check.

**Repository hygiene (STEP-041):** `pnpm test:docs` (`scripts/docs-link-check.mjs`) verifies relative Markdown links across the public docs set, and `pnpm test:history` (`scripts/history-secret-scan.mjs`) scans all git commits/paths with `SECRET_SCAN_RULES` for leaked credentials or forbidden `.env`/key files. Run both before making the repository public or cutting a release; STEP-047 wires the full-history scan and Docker/Compose smoke checks into CI.

---

## 2. Environments and deployment

Hosting target: **Fly.io, Toronto (`yyz`)** (Canadian region; recorded in the `STEP-006` decision log). Configs live under `infra/fly/*.toml`, Dockerfiles under `infra/docker/`, and environment metadata in `deploy/environments.mjs`.

| Environment | API app / URL | Web app / URL | Trigger | Data |
| --- | --- | --- | --- | --- |
| Preview | `vif-api-pr-<PR>` · `https://vif-api-pr-<PR>.fly.dev` | `vif-web-pr-<PR>` · `https://vif-web-pr-<PR>.fly.dev` | `.github/workflows/preview.yml` on PR open/sync/reopen (same-repo PRs) | Ephemeral database branch URL stored as Fly secrets on the preview app |
| Staging | `vif-api-staging` · `https://staging.api.vif.app/health` | `vif-web-staging` · `https://staging.app.vif.app` | `deploy-staging` job in `ci.yml` after all required checks pass on push to `main`; GitHub `staging` environment | Synthetic Maison Orme data |
| Production | `vif-api-production` · `https://api.vif.app/health` | `vif-web-production` · `https://app.vif.app` | `.github/workflows/deploy-production.yml` on tag `v*`; GitHub `production` environment requires manual approval | Real venue data, Canadian region |

**Deploy flow** (`scripts/deploy.mjs`):

1. API deploys first with `flyctl deploy --remote-only --config infra/fly/api.<env>.toml --app <api-app> --build-arg VIF_RELEASE=<release>`. The Fly `release_command` runs `node packages/db/dist/migrate-cli.js`, so migrations finish before the new release receives traffic.
2. The script polls `GET <api-url>/health` until it returns `200` with `{"status":"ok"}`.
3. Web deploys next with `NEXT_PUBLIC_VIF_ENV`, `NEXT_PUBLIC_VIF_RELEASE`, and optional `NEXT_PUBLIC_SENTRY_DSN` build args. Preview deploys stage `VIF_API_URL=https://vif-api-pr-<PR>.fly.dev` as a Fly secret on the preview web app; staging/production set `VIF_API_URL` in their TOML.
4. The script polls `<web-url>/login` for `200` with the French login page.

**Commands:**

```bash
node scripts/deploy.mjs staging --dry-run    # print flyctl commands + health checks
pnpm deploy:staging                          # cloud staging (needs FLY_API_TOKEN + flyctl)
pnpm deploy:staging:local                    # local staging rehearsal (see below)
pnpm deploy:preview --pr 42                  # per-PR preview apps
pnpm deploy:production                       # tag + approval path
```

**Local staging rehearsal** (`pnpm deploy:staging:local [-- --skip-build]`): builds production artifacts, runs migrations, starts the compiled API (`apps/api/dist/main.js`) and production Next server (`next start`) on loopback ports `3101`/`3100` with `NODE_ENV=production`, `VIF_ENV=staging`, and a local-only staging secret, verifies `/health` and `/login`, then shuts both down. Override ports with `STAGING_API_PORT`/`STAGING_WEB_PORT`. This proves the deploy/health path without cloud credentials; it does not replace a real Fly deploy.

**Required GitHub secrets and variables:**

- Secret `FLY_API_TOKEN` — Fly.io deploy token with access to `vif-api-*` and `vif-web-*` apps.
- Variable `NEXT_PUBLIC_SENTRY_DSN` — browser Sentry DSN baked into the web build (optional; blank disables client reporting).
- GitHub environments `staging`, `preview`, and `production`; add required reviewers to `production` for tag approval.

**Required Fly secrets per API app** (`flyctl secrets set -a <api-app> ...`): `DATABASE_URL`, `REDIS_URL`, `AUTH_JWT_SECRET`, `INTEGRATION_ENCRYPTION_KEY`, `LIGHTSPEED_WEBHOOK_SECRET`, `MONERIS_WEBHOOK_SECRET`, `TWILIO_WEBHOOK_SECRET`, `POSTMARK_WEBHOOK_SECRET` (all ≥ 32 characters with character variety and no development placeholders; `NODE_ENV=production` rejects missing/short/placeholder secrets at startup - see `docs/security.md`), `SENTRY_DSN`, and `OTEL_EXPORTER_OTLP_ENDPOINT` (or `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`). Browser/tablet-web API origins must also be listed in `VIF_CORS_ORIGINS` as comma-separated `https://` origins (wildcards, paths, credentials, and `http://` origins are rejected in production; local development allows `localhost`/`127.0.0.1` automatically when `NODE_ENV != production`). The API TOMLs already set `NODE_ENV=production`, `VIF_ENV`, `API_HOST=0.0.0.0`, `API_PORT=3001`, `LOG_LEVEL`, and `OTEL_SERVICE_NAME`. Preview apps additionally need `OBSERVABILITY_TEST_ROUTE=1` only while verifying a staging/preview test error (never production). The STEP-029 verification command `pnpm test:security` (security unit/integration tests, `scripts/security-scan.mjs`, and `pnpm audit --audit-level=high`) is the release gate for security changes; wire it as an extra CI job when the branch-protection list is next updated. The local staging rehearsal supplies rehearsal-only strong secrets for all required API secrets.

---

## 3. Observability

### Structured logs (`pino`)

`apps/api/src/observability/logger.ts` creates a pino JSON logger (`service`, `environment`, `release`, ISO timestamp, `level` label). Fastify hooks in `observability/request-observability.ts` emit one `request.completed` line per request with:

`trace_id`, `tenant_id`, `venue_id`, `user_id`, `method`, `route`, `path`, `status_code`, `duration_ms`.

- `trace_id` equals the OpenTelemetry span trace id and the `x-trace-id` response header.
- `tenant_id`/`user_id` come from the authenticated actor when a route is guarded.
- `request.failed` is logged by the problem filter for 5xx errors with `trace_id`, `code`, `status`, and `err`.
- Credentials, cookies, authorization headers, MFA secrets, password hashes, and card-like fields are redacted (`[redacted]`) via pino `redact` paths and are never written to logs.

`LOG_LEVEL` accepts `fatal|error|warn|info|debug|trace|silent` (default `info`, `silent` under `NODE_ENV=test`). Nest's framework logger is bridged into pino.

### Traces (OpenTelemetry)

`apps/api/src/observability/telemetry.ts` builds a `TracerProvider` with resource attributes `service.name` (`OTEL_SERVICE_NAME`, default `vif-api`), `service.version` (`VIF_RELEASE`/`GITHUB_SHA`), and `deployment.environment.name` (`VIF_ENV`). Each API request is a SERVER span named `<METHOD> <route>` with `http.request.method`, `url.path`, `http.route`, `http.response.status_code`, `http.server.request.duration`, and, when authenticated, `vif.tenant_id`, `vif.venue_id`, and `vif.user_id`.

When `OTEL_EXPORTER_OTLP_ENDPOINT` (or `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`) is set, spans export via OTLP/HTTP JSON (`/v1/traces`) with a batch span processor; without an endpoint spans are dropped but trace ids stay valid for correlation. Shutdown flushes pending spans.

### Errors (Sentry)

- **API:** `@sentry/node` is initialized only when `SENTRY_DSN` is set. 5xx problem-filter errors are captured with tags `trace_id`, `error_code`, `http.status_code`, `http.method`, `url.path`, `tenant_id`, and `user_id`; events are scrubbed by `sanitizeSentryEvent` before send, and PII/user info/cookies/headers/bodies/query params are disabled via `dataCollection`.
- **Web:** `@sentry/nextjs` server instrumentation initializes when `NEXT_PUBLIC_SENTRY_DSN` is set; browser Sentry is loaded dynamically only when that DSN exists (so it stays out of the default initial bundle). `error.tsx`, `global-error.tsx`, and `onRequestError` report to Sentry with the same no-PII collection settings.
- **Test error route:** `POST /internal/observability/test-error` throws `Error("VIF observability test error")` and returns the RFC 7807 500 problem with `traceId`. It is available only when `OBSERVABILITY_TEST_ROUTE=1` and `VIF_ENV` is not `production` (404 otherwise). Use it on staging/preview to confirm Sentry receives the error and the trace backend shows the same trace id.

### Support tooling (STEP-033)

- **Dashboard:** manager `/observability` (nav **Supervision**) shows API, sync, KDS, payments, and hub health from `GET /v1/venues/:venueId/observability/overview`; auto-refreshes every 15 s; shows active alerts, environment/release/uptime, and links to the public status page and support runbook.
- **Alerts:** shared thresholds in `@vif/domain/observability` (`sync_lag > 60 s`, `sync_dlq`, `payment_failure_spike`, `kds_offline`, `hub_offline > 120 s`, `api_down`, `api_error_rate`). `POST .../observability/alerts/evaluate` and a 60 s background scheduler persist `ops_alert` rows and audit `observability.alert.fired`/`resolved`; `OBSERVABILITY_ALERT_INTERVAL_SECONDS=0` disables the scheduler.
- **Hub heartbeat:** `/observability` reports hub health from `ops_hub_heartbeat`; the hub posts its checks to `POST /v1/venues/:venueId/hub/heartbeat` with its bearer token (initial + every `max(HUB_SYNC_INTERVAL_MS, 15 s)`), and stale heartbeats mark the hub down + fire `hub_offline`.
- **Remote diagnostics and log bundle:** `GET .../observability/diagnostics` (summary, no raw logs) and `GET .../observability/log-bundle` (owner/manager attachment) export tenant/venue-scoped diagnostics and bounded pino logs after a second redaction pass: sensitive keys, query strings, emails, phones, card-like numbers, bearer tokens, and JWTs are removed (`LOG_BUNDLE_POLICY = "vif-log-bundle-v1"`); logs from other tenants/venues are excluded.
- **Status page:** public `/status` (FR-first, EN toggle, 390 px) backed by `GET /v1/public/status` (component states + active alert rule ids, no tenant/venue identifiers or detailed metrics). `OBSERVABILITY_STATUS_VENUE_ID` defaults to `ven_maison_orme`.
- **Support runbook:** `docs/support-runbook.md` is linked from `/observability`, `/status`, and public `/support` with alert triage, component checks, log bundle/privacy steps, and escalation. The pilot service runbooks live in `docs/runbooks/README.md` (17 runbooks including the 15 required PLAN §10.4 scenarios, support escalation, and certified POS fallback), with contacts/hours in `docs/runbooks/on-call.md`, a printable `docs/runbooks/quick-reference.md`, and tabletop sign-off in `docs/tabletop-exercise.md`; `pnpm test:runbooks`/`pnpm test:tabletop` audit sections, coverage, links, on-call definitions, fallback, and sign-off.

### Runtime configuration and API contracts (STEP-042)

- **Env-driven URLs/origins:** `VIF_PUBLIC_WEB_URL`, `VIF_PUBLIC_API_URL`, `VIF_PUBLIC_KDS_URL`, `VIF_CORS_ORIGINS` (or derived from public URLs), `VIF_TRUST_PROXY`, `VIF_COOKIE_NAME`/`VIF_COOKIE_DOMAIN`/`VIF_COOKIE_SECURE`; production requires HTTPS public origins and rejects paths/credentials/weak secrets. See [`docs/runtime-config.md`](./runtime-config.md) and `.env.example`.
- **Health & discovery:** `GET /health` (compatibility) + `GET /healthz` (liveness) + `GET /readyz` (Postgres/Redis readiness), `GET /v1/meta` (version/capabilities/adapters/public URLs), `GET /openapi.json` (OpenAPI 3), and `GET /docs` (self-contained HTML reference). `/health`, `/healthz`, and `/readyz` are rate-limit exempt.
- **Generated client:** `scripts/generate-openapi.mjs` exports `docs/openapi.json` from the compiled Nest app; `scripts/generate-api-client.mjs` generates `packages/api-client/src/index.ts` (`pnpm api:generate`).
- **Verification:** `tests/integration/runtime-contracts.test.mjs` covers probes, meta/OpenAPI/docs, custom secure cookie/domain/name, derived CORS, `X-Forwarded-For` behind a trusted proxy, and an authenticated Socket.IO WebSocket upgrade with custom cookie/origin; `apps/api/src/env.test.ts`, `apps/api/src/auth/cookies.test.ts`, `packages/api-client/src/index.test.ts`, and `apps/web/src/lib/security-headers.test.ts` cover the units.

### Pilot runbooks and tabletop (STEP-034)

- **Runbooks:** `docs/runbooks/README.md` indexes 17 runbooks (RB-01..RB-17) with mandatory Trigger, Symptoms, Steps, Owner, Escalation, and Rollback sections; `quick-reference.md` is the printable host/pass/office card; `certified-pos-fallback.md` documents Lightspeed K-Series primary, Auphan/Maitre'D secondary, manual check opening in the certified POS, the legal-bill/WEB-SRM boundary, no-card-data rule, and $0.01 reconciliation.
- **On-call:** `docs/runbooks/on-call.md` defines contacts, fake `555`/`.example` training details vs private contact sheet, `America/Toronto` hours, P0 (5 min, 24/7), P1 (15 min), P2 (next business day), and backup paging.
- **Tabletop:** `docs/tabletop-exercise.md` records the 2027-01-01 **PASS** exercise covering all 17 runbooks with six signed roles and tracked actions. `pnpm test:runbooks` / `pnpm test:tabletop` run `scripts/runbook-audit.mjs` (sections/steps, 16 required scenarios, 17 files, index links, on-call contacts/hours, fallback, tabletop sign-off, and relative link resolution).
- **Access/RBAC:** `view_observability` (owner/manager allow, kitchen_manager/accountant read) and `manage_observability` (owner/manager allow) on top of venue access/RLS.

### Pilot readiness and closure (STEP-035..STEP-040)

- **Package:** `@vif/domain/pilot` (browser-safe `./pilot` export) defines `PILOT_PHASES`, `PILOT_REHEARSAL_SERVICES`, `evaluatePilotReconciliation` ($0.01 tolerance + count alignment), `PILOT_SCORECARD_METRICS`/`evaluatePilotScorecard` (baseline/target/direction), `PILOT_GATES`/`evaluatePilotGate` (Gate A/B/C), rehearsal feedback/sign-off constants, `PILOT_GO_LIVE_CHECKLIST`, `PILOT_SCALE_DECISION`/roadmap/budget/risks, and `POST_MVP_BACKLOG`/`scorePostMvpItem`/`POST_MVP_FIRST_STEP`.
- **Docs:** `docs/shadow-services.md` (STEP-035 rehearsal + real Gate A pending), `docs/go-live.md` (STEP-036 checklist/rollback), `docs/pilot-review.md` (STEP-037/038 cadence, scorecard, Gate B, templates), `docs/scale-decision.md` (STEP-039 `CONDITIONAL_HOLD`, 90-day roadmap, budget/risks), `docs/post-mvp-backlog.md` (STEP-040 prioritized backlog, dependencies, PM-01 first step).
- **Verification:** `pnpm test:pilot` builds and runs `scripts/pilot-audit.mjs` (required sections, rehearsal/production labels, feedback/checklists/scorecard/backlog, links) then `scripts/pilot-rehearsal.mjs` (replays seed services SH-01/02/03, asserts Vif = payments = fiscal documents within $0.01, zero fired alerts, Gate A rehearsal 5/5, `realProductionSignOff: false`). `pnpm test:pilot:audit` and `pnpm test:pilot:rehearsal` run the halves separately.
- **E2E:** `pnpm test:e2e -- pilot-smoke` runs `tests/e2e/pilot-smoke.spec.ts` (API `/health`, public `/status` and `/support`, owner sign-in to `/dashboard` and `/observability`, tablet/KDS reachability) as the pre-service smoke.
- **Honesty boundary:** rehearsal evidence uses the deterministic fictional seed and never checks the real Gate A/B/C boxes in `docs/acceptance-tests.md`; real pilot execution/sign-off remains on-site and human. No live vendor calls or card data.

### Observability verification

`pnpm test:observability` builds and runs domain observability unit tests, manager-web model tests, the integration file `tests/integration/observability.test.mjs`, and the manual alert drill `scripts/alert-drill.mjs`. It asserts:
- structured log fields and redaction; OTLP `/v1/traces` payload with resource attributes, span attributes (`vif.tenant_id`, `vif.user_id`), status codes, and trace ids; Sentry envelope with `VIF observability test error` and the matching `trace_id` (real local mock Sentry/OTLP collectors);
- five-component overview with RBAC and tenant isolation; hub heartbeat freshness/degradation and stale `hub_offline` alert; threshold alerts (`sync_lag`, `sync_dlq`, `payment_failure_spike`, `kds_offline`) firing/persisting/resolving with audits; log bundle redaction and cross-tenant exclusion; public `/v1/public/status` feed.

`pnpm test:alerts` runs only the manual alert drill and prints the fired rules/thresholds. Real Sentry/OTLP backends require the DSN/endpoint secrets above; no live vendor calls are used. The tablet React Native Sentry SDK and hub Sentry wiring remain future work; the hub heartbeat and logs are implemented.

---

## 4. Feature flags

Migration `0002_feature_flags.sql` adds `feature_flag` (`id`, `tenant_id`, `key`, `enabled`, `rules`, timestamps; unique `(tenant_id, key)`) with forced RLS by `app.tenant_id` and `vif_app` grants, plus a resource-scoped API:

- `GET /v1/venues/{venueId}/feature-flags` (authenticated + venue access required) returns `{ venueId, flags: { [key]: boolean } }` for the actor's tenant.
- Evaluation: `enabled` is the default; `rules.venues[venueId]` (boolean) overrides it for that venue (BR-A-05). Missing keys are absent/false.
- Seeded Maison Orme flags (`feature.flags` batch): `training_mode` false except `ven_maison_orme_training: true`; `public_booking` true; `moneris_direct`, `google_reserve`, and `delivery` false.

---

## 5. Seed runner scaffold

`packages/db/src/seed.ts` provides a versioned batch runner wired to `pnpm db:seed` and `pnpm db:reset`:

- Each batch has `key`, `version`, `checksum`, `description`, and async `run({ db, pool })` returning `{ details?, output? }`.
- `seed_state` records applied batches. A matching version+checksum is skipped (no-op); a checksum change without bumping the version throws; a higher batch version re-runs and updates the row; a deleted row re-applies only that batch.
- `details` are persisted and must never contain credentials or PII; one-time `output` (e.g., generated staff passwords/TOTP secret) is returned only when a batch actually applied and printed once by the CLI.
- Registered batches: `local.baseline` (`STEP-002` marker), `auth.fixtures` (`STEP-005` tenants/venues/21 staff), `feature.flags` (`STEP-006` Maison Orme flags), and `maison-orme.dataset` (`STEP-007` deterministic Maison Orme floors, menus, 1,200 guests, reservations/waitlist, and six weeks of operations plus the training-venue config clone). `STEP-007` adds the dataset as one batch without changing the runner or CLI contract.
- **Demo seed is strictly opt-in (STEP-043):** `defaultSeedBatches` / plain `pnpm db:seed` and `pnpm db:reset` apply only `local.baseline` (safe baseline; no fictional tenants, users, menus, or credentials), regardless of `NODE_ENV`. `demoSeedBatches` — `auth.fixtures`, `feature.flags`, `maison-orme.dataset` — runs only with explicit `pnpm db:seed:demo`, `pnpm db:reset:demo`, `--demo`, or `VIF_SEED_DEMO=1`; it never runs automatically in production.
