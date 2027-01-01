# Observability and support tooling (STEP-033)

**Step:** `STEP-033 - Observability and support tooling` - **Status:** **PASS** (2027-01-01)

**Verification:** `pnpm test:observability` (unit + integration + manual alert drill), `pnpm test:alerts` (manual alert test only), `tests/e2e/observability.spec.ts`, and the accessibility routes.

**Objective:** See problems before the restaurant calls.

## Acceptance map

| Acceptance criterion | Evidence |
| --- | --- |
| AT-OBS-01 Dashboard shows API, sync, KDS, payments, hub health | `GET /v1/venues/:venueId/observability/overview` aggregates five component cards from live Postgres/Redis pings, recent request logs, `sync_outbox`/`sync_conflict`, `kds_ticket` + KDS realtime presence, `payment_terminal`/`payment_intent`, and `ops_hub_heartbeat`; manager web `/observability` renders all five with states/metrics/links. |
| AT-OBS-02 Alerts fire on thresholds | Shared `@vif/domain/observability` `evaluateAlerts` rules evaluate API down/error rate, sync lag > 60 s (+ critical > 180 s), sync DLQ, payment failure spike, KDS offline with active tickets, and stale hub heartbeat > 120 s; `POST /v1/venues/:venueId/observability/alerts/evaluate` persists fired/resolved rows in `ops_alert` with `observability.alert.fired`/`resolved` audits. `pnpm test:alerts` runs the manual drill. |
| AT-OBS-03 Log bundle exports without secrets/PII | `GET /v1/venues/:venueId/observability/log-bundle` (manager/owner) exports tenant/venue-scoped recent logs + diagnostics through `sanitizeLogBundle`: sensitive keys replaced, query strings stripped, emails/phones/card-like numbers/bearer/JWT tokens redacted, `LOG_BUNDLE_POLICY = "vif-log-bundle-v1"`; integration test asserts no password/token/email/phone/card/cross-tenant data. |
| AT-OBS-04 Status page exists | Public `/status` route (`apps/web/src/app/(public)/status/page.tsx`) with French-first/EN toggle, five component states, active incidents, refresh; backed by unauthenticated `GET /v1/public/status` (sanitized, no tenant/venue identifiers or metrics). |
| AT-OBS-05 Support runbook linked | [`docs/support-runbook.md`](./support-runbook.md) is linked from `/observability`, public `/status`, and `/support` (public runbook summary) with component/alert escalation steps. |
| AT-OBS-07 RBAC/tenant isolation | `view_observability` / `manage_observability` plus venue access/RLS; host and cross-tenant requests return 403 + `rbac.denied`; accountant read can view overview/diagnostics but cannot evaluate alerts or export bundles; log bundle excludes other tenants/venues. |

## Component health model

`@vif/domain/observability` (browser-safe `./observability` export) owns health states (`ok | degraded | down | unknown`), component helpers, alert rules, thresholds, and log redaction so API, web, hub, docs, and tests agree.

| Component | Health inputs | States |
| --- | --- | --- |
| **API** | Postgres + Redis ping latency/status; last-5-min `request.completed` log stats (request count, 5xx rate, p95) from the API ring buffer | `down` if DB down; `degraded` if Redis down; `ok` otherwise |
| **Sync** | `sync_outbox` (`origin in ('client','worker')`) pending/failed/DLQ counts, oldest pending age, last `synced_at`; open `sync_conflict` rows | `down` on DLQ or lag > 180 s; `degraded` on lag > 60 s, failures, or open conflicts; `ok` otherwise |
| **KDS** | Open `kds_ticket` fired count, tickets older than 8 min (`kdsLateMinutes`), oldest ticket age; KDS viewers from realtime presence (`surface = kds`) | `down` when offline with active tickets; `degraded` when online with late tickets; `unknown` offline with no active tickets |
| **Payments** | `payment_terminal` count/offline/unhealthy; `payment_intent` failures (declined/timeout/failed) vs intents in last 15 min | `degraded` on failure spike; `down` if all terminals offline; `unknown` with no terminals or intents |
| **Hub** | Latest `ops_hub_heartbeat` row per venue (`status`, `sync_lag_ms`, checks, `last_seen_at`) | `down` when stale > 120 s or offline; `degraded` if hub reported degraded; `unknown` without heartbeat |

Overall health aggregates components with `down > degraded > unknown > ok`.

## API endpoints

All venue endpoints require an authenticated session and venue access. RBAC adds `view_observability` (owner/manager allow; kitchen_manager/accountant read; others deny) and `manage_observability` (owner/manager allow).

| Method/path | Permission | Purpose |
| --- | --- | --- |
| `GET /v1/venues/:venueId/observability/overview` | `view_observability` (read) | Dashboard payload: overall, five components, live active alerts, environment/release/uptime |
| `GET /v1/venues/:venueId/observability/diagnostics` | `view_observability` (read) | Remote diagnostics summary (no logs; service/node/release/uptime/checks/component metrics/thresholds/redaction policy) |
| `GET /v1/venues/:venueId/observability/log-bundle` | `manage_observability` | Attachment JSON bundle (`content-disposition: attachment`, `no-store`) with sanitized tenant/venue logs + diagnostics |
| `POST /v1/venues/:venueId/observability/alerts/evaluate` | `manage_observability` | Evaluates rules, upserts `ops_alert`, resolves cleared alerts, writes transition audits |
| `POST /v1/venues/:venueId/hub/heartbeat` | venue access | Hub reports `instanceId`, name, version, reported status, sync lag, and flat health checks; upserts `ops_hub_heartbeat` |
| `GET /v1/public/status` | public | Status-page feed: overall/component states + active alert rule ids/severities; no tenant, venue, or metric details |

The API scheduler (`ObservabilityService`, `OBSERVABILITY_ALERT_INTERVAL_SECONDS` default 60 s, disabled when 0 or `NODE_ENV=test`) evaluates every venue in the background so alerts persist without a dashboard open. Reviewing the overview or calling evaluation computes live alerts; only evaluation/scheduler persists `ops_alert` transitions.

## Alert thresholds

Thresholds live in `OBSERVABILITY_THRESHOLDS` and are shared by API, docs, support page, and tests.

| Rule | Threshold / condition | Severity |
| --- | --- | --- |
| `api_down` | API health check fails (DB or Redis unavailable) | critical |
| `api_error_rate` | > 5% 5xx over the last 5 min with at least 5 requests | critical |
| `sync_lag` | Oldest pending client/worker outbox item > **60 s** | warning (> 180 s becomes critical) |
| `sync_dlq` | At least 1 outbox item in DLQ | critical |
| `payment_failure_spike` | >= 3 failed intents in 15 min, or >= 20% failure rate with >= 5 intents | warning (>= 6 failures becomes critical) |
| `kds_offline` | No KDS socket online while fired tickets exist or oldest fired ticket > 5 min | warning |
| `hub_offline` | Hub status offline or heartbeat older than **120 s** | warning |

Manual alert test:

```bash
pnpm test:observability
pnpm test:alerts
```

`scripts/alert-drill.mjs` boots the real API against test fixtures, inserts a 2-minute pending outbox item + DLQ item, three failed payment intents, and a 10-minute fired KDS ticket, calls the evaluation endpoint as owner, and asserts `sync_lag`, `sync_dlq`, `payment_failure_spike`, and `kds_offline` fire and persist in `ops_alert`. It cleans up the fixture tenant afterward. No live vendor calls occur.

## Hub heartbeat (cloud visibility)

The hub `sendHeartbeat()` (`apps/hub/src/server.ts`) posts its health snapshot to the cloud API. When `startWorkers()` runs with `HUB_SYNC_TOKEN` configured, the hub sends an initial heartbeat and repeats every `max(HUB_SYNC_INTERVAL_MS, 15 s)`. The payload contains only instance identity, version, reported status, sync lag, and flat check statuses (`database`, `disk`, `printer`, `sync`, `realtime` connections); the bearer token stays in the `Authorization` header and is never logged. If the WAN is down, heartbeats fail silently and the cloud dashboard shows the hub as stale/offline.

## Remote diagnostics and log bundle

- The pino JSON logger in `apps/api/src/app.ts` tees redacted log lines to a bounded 500-entry `LogRingBuffer`; all existing redaction paths still apply.
- `getLogBundle` selects only entries where `tenant_id` matches the authenticated actor and `venue_id` is the requested venue or null (tenant-level requests such as `/v1/me`). Other tenants' and other venues' logs are excluded.
- `sanitizeLogBundle` re-scrubs every entry: sensitive key names (`password`, tokens, authorization/cookie, card fields, email/phone/name/notes/address, user/guest/session/actor ids, IP) become `[redacted]`, query strings become `?[redacted]`, and free-text values are scanned for emails, North American phone numbers, 13-19 digit card-like sequences, `Bearer` tokens, and JWTs. Correlation fields (`trace_id`, route, method, status, duration, tenant/venue ids) are preserved.
- The bundle includes `bundleVersion`, `policy`, `generatedAt`, environment/release, `redaction: { secrets: true, pii: true }`, sanitized diagnostics, and `logs` with `logCount`. Diagnostics have no raw logs.
- Support uses the bundle to correlate `x-trace-id` / Sentry / OTLP trace ids without receiving credentials or personal data.

## Web surfaces

- `/observability` (manager nav **Supervision**, `view_observability`): overall status, five health cards with metrics and non-color-only labels, active alerts with severity/value/threshold, refresh/poll (15 s), **Évaluer les alertes** (manager/owner), **Exporter le paquet de journaux** (manager/owner download link), **Télécharger le diagnostic**, links to `/status` and `/support`, diagnostic summary. Locked state for roles without access; FR/EN catalog keys.
- `/status`: public status page (FR-first, EN toggle, 390 px reflow), five component statuses, active incidents, auto-refresh (30 s), links to support/login.
- `/support`: public support runbook summary (FR/EN) with thresholds, triage steps, log bundle/privacy notes, escalation, and links to `/status`, `/observability`, `/privacy`.

## Data model

Migration `0017_observability_support.sql` adds two forced-RLS tenant tables (68 public tables through 0017; `vif_app` grants, policies, indexes):

- `ops_hub_heartbeat`: one row per `(venue_id, instance_id)` with instance name/version, reported status, sync lag, flat checks JSONB, reported/last-seen/created/updated timestamps. Check constraints keep status in `ok|degraded|offline|unknown` and lag non-negative.
- `ops_alert`: one row per `(venue_id, rule_id)` with severity (`warning|critical`), status (`fired|resolved`), rounded integer value/threshold, metrics JSONB, occurrences, first/last fired, resolved, timestamps. Resolved alerts remain for support history; re-firing increments occurrences.

Both tables use `ENABLE` + `FORCE ROW LEVEL SECURITY` with `tenant_id = current_setting('app.tenant_id', true)` policies and are covered by RLS/tenant-isolation tests.

## Configuration

| Variable | Default | Notes |
| --- | --- | --- |
| `OBSERVABILITY_ALERT_INTERVAL_SECONDS` | `60` | Background alert evaluation interval; `0` disables the scheduler. Skipped in `NODE_ENV=test`. |
| `OBSERVABILITY_STATUS_VENUE_ID` | `ven_maison_orme` | Venue whose sanitized health backs the public `/status` feed. |
| `OBSERVABILITY_TEST_ROUTE` | `0` | Non-production test error route (existing STEP-006). |

## Files

- Domain: `packages/domain/src/observability.ts`, `observability.test.ts`, `rbac.ts` (`view_observability`, `manage_observability`), `package.json` (`./observability`).
- Database: `packages/db/migrations/0017_observability_support.sql`, `packages/db/src/schema.ts` (`opsHubHeartbeat`, `opsAlert`).
- API: `apps/api/src/observability/observability.service.ts`, `observability.ts` (Zod hub heartbeat + DTOs), `operations.controller.ts`, `observability.module.ts`, `log-buffer.ts`, `env.ts`; exports in `index.ts`; `app.ts` log tee.
- Hub: `apps/hub/src/server.ts` (`sendHeartbeat`, worker interval), `server.test.ts`.
- Web: `apps/web/src/features/observability/{model,client}.ts` + `model.test.ts`; `components/observability/observability-dashboard.tsx`; `components/status/public-status-page.tsx`; `components/support/support-runbook.tsx`; routes `/observability`, `/status`, `/support`; Next proxies under `/api/venues/[venueId]/observability/*` and `/api/public/status`; manager nav; middleware public paths.
- i18n: `observability.*`, `status.*`, `support.*`, `nav.observability` in both `fr-CA` and `en-CA` catalogs.
- Scripts/tests: `scripts/alert-drill.mjs`; `tests/integration/observability.test.mjs`; `tests/e2e/observability.spec.ts`; `tests/e2e/a11y.spec.ts` routes; smoke contracts.
- Docs: `docs/support-runbook.md`, `docs/ci-cd.md`, `docs/reliability.md`, `docs/acceptance-tests.md`, `README.md`, `PLAN.md`.

## Verification evidence

- `pnpm test:observability`: domain observability unit tests (7) + web model tests (3) + integration `observability.test.mjs` (6: legacy log/OTLP/Sentry pipeline + dashboard RBAC/tenant isolation, hub heartbeat/stale alert, threshold alerts/resolution, redacted log bundle/diagnostics, public status feed) + `scripts/alert-drill.mjs` PASS (4 alerts persisted).
- Manual alert drill prints: `sync_lag` warning 120/60, `sync_dlq` critical 1/1, `payment_failure_spike` warning 3/3, `kds_offline` warning 1/1, `persisted: true`.
- Web E2E `tests/e2e/observability.spec.ts` exercises `/status`, `/support`, and manager `/observability` (five cards, alert evaluation with an injected stale hub heartbeat, support/status links, redacted log-bundle download, support link navigation): **2/2 passed**. Accessibility `tests/e2e/a11y.spec.ts` includes `/status`, `/support`, and `/observability` (light axe route sweep + reflow) and passed **3/3** in the combined Playwright run (**5/5** total).
- Hub heartbeat unit test (`apps/hub/src/server.test.ts`, 6 tests) verifies token header, health payload, and no token in logs.
- Full gates: `pnpm test` **487/487** (73 files), `pnpm test:db` **164/164** (30 files), `pnpm lint` 824 files (0 errors / 34 existing warnings), `pnpm typecheck` 21/21 + root, `pnpm build` 14/14, `pnpm test:security` 21 unit + 5 integration + 0 secrets across 936 files + audit clean, `pnpm test:compliance` 28 unit + 4 integration + PIA/DPA/French audit PASS, `node scripts/perf-audit.mjs bundle` 22 routes max 222.8 KB gzip (budget 250 KB) and fonts 81.9 KB (budget 120 KB), `node scripts/restore-drill.mjs` PASS 68 tables / 93,181 rows / 18 migrations / 66 RLS tables / RPO 0.18 s / RTO 3.82 s.
- No live vendor calls or card data are used; log bundles exclude secrets/PII by policy and test.
