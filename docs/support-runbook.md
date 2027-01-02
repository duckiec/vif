# Vif support runbook (STEP-033)

**Scope:** First-response procedures for operational visibility, alert triage, remote diagnostics, log bundles, and escalation. The service-specific pilot runbooks (open/close, WAN outage, hub restart, printer/terminal/POS sync, duplicate order, payment stuck, KDS offline, no-show, 86, allergen incident, guest data, security, support escalation, certified POS fallback) are in [`docs/runbooks/README.md`](./runbooks/README.md), with contacts/hours in [`docs/runbooks/on-call.md`](./runbooks/on-call.md) and tabletop sign-off in [`docs/tabletop-exercise.md`](./tabletop-exercise.md). This document covers the observability and support tooling built in STEP-033.

**Canonical path:** `docs/support-runbook.md`. **Linked from:** manager `/observability` (**Guide de soutien**), public `/status` footer, public `/support`, `docs/observability.md`, and `README.md`.

## Entry points

| Surface | URL / command | Who |
| --- | --- | --- |
| Public status page | `/status` (FR default, EN toggle) | Restaurant staff, pilot team |
| Manager observability dashboard | `/observability` (nav **Supervision**) | Owner/manager; accountant/kitchen_manager read-only |
| Public support summary | `/support` | Restaurant staff, pilot team |
| API overview / diagnostics | `GET /v1/venues/:venueId/observability/overview`, `.../diagnostics` | Manager web, support tooling |
| Log bundle export | `/observability` **Exporter le paquet de journaux** or `GET /v1/venues/:venueId/observability/log-bundle` | Owner/manager (`manage_observability`) |
| Manual alert drill | `pnpm test:alerts` (or `pnpm test:observability`) | Engineer / support lead |
| Production logs/traces/errors | Sentry + OTLP backend + pino structured logs (see `docs/ci-cd.md`) | Engineering on-call |

## First response (restaurant team)

1. **Record the basics:** local time, device/surface (host tablet, server tablet, KDS, printer, terminal, hub), what the guest/staff saw, and the `x-trace-id` from any error toast/API response if available.
2. **Check `/status`:** confirm whether API, sync, KDS, payments, or hub is degraded/down and whether an active incident is listed. Do not expose the status page as a substitute for the staff's local fallback procedure (STEP-034).
3. **Open `/observability` (manager/owner):**
   - Review the overall state and the affected component card for concrete numbers (request error rate, sync lag/DLQ/conflicts, KDS active/late tickets, terminal/payment failures, hub last heartbeat).
   - If the hub card is stale/offline, check the hub appliance power/LAN and cloud connectivity.
   - Press **Évaluer les alertes** to run a live evaluation and persist active alerts.
4. **Export evidence:** press **Exporter le paquet de journaux** (owner/manager) and **Télécharger le diagnostic**. The bundle contains recent tenant/venue logs and a diagnostic summary with passwords, tokens, emails, phones, card-like numbers, and other personal data removed. Never paste raw credentials into a ticket.
5. **Escalate** using the table below. Attach the bundle, diagnostic JSON, time range, and trace ids.

## Alert triage

Thresholds are defined once in `@vif/domain/observability` (`OBSERVABILITY_THRESHOLDS`) and shown on `/support`.

| Alert | Threshold | First checks | Immediate action | Escalate |
| --- | --- | --- | --- | --- |
| `api_down` | API health fails (Postgres or Redis unavailable) | `/health`, Fly status, Postgres/Redis health, deploy history | Confirm impact scope on `/status`; if production, declare incident and follow `docs/reliability.md` restore/rollback runbook if data risk | Engineering on-call + pilot lead immediately (critical) |
| `api_error_rate` | > 5% 5xx in 5 min with >= 5 requests | Recent 5xx route in bundle, Sentry issue/trace, deploy/release | Stop non-essential deploys; capture trace ids; roll back if release-correlated | Engineering on-call |
| `sync_lag` | Oldest pending client/worker outbox > 60 s (critical > 180 s) | Sync card pending/failed/last sync; hub heartbeat; WAN status; `/v1/venues/:venueId/sync/status` | If WAN outage, keep LAN service running (offline-safe domains) and confirm hub queue; if cloud online, check auth token/backlog and retry `POST /sync/retry` via manager sync panel | Engineering on-call if > 180 s or no recovery |
| `sync_dlq` | >= 1 outbox item in DLQ | Failed event type/error in outbox; auth failures; schema/validation rejection | Inspect outbox error, fix cause, retry DLQ in sync UI/API; never delete items without recording the decision | Engineering on-call |
| `payment_failure_spike` | >= 3 failed intents/15 min or >= 20% failure rate (>= 5 intents) | Payments card terminals offline/degraded; Moneris sandbox/connection status; intent errors | Switch to standalone/manual fallback (`docs/moneris.md`/`docs/payments.md`); verify no double charge; do not retry blindly | Engineering on-call + pilot lead if guests affected |
| `kds_offline` | No KDS socket online with active fired tickets / oldest > 5 min | KDS card viewers/active tickets; power/Wi-Fi/browser on pass device; hub LAN | Restart/open KDS pass; use printer tickets/expediter fallback (STEP-034) if KDS unavailable; confirm tickets appear and bump normally | Engineering on-call if KDS still offline with active service |
| `hub_offline` | Hub status offline or last heartbeat > 120 s | Hub card last seen/version/checks; hub appliance power/LAN; WAN; `HUB_SYNC_TOKEN` session validity | Verify hub local `/health`; if only cloud heartbeat failed, check WAN and auth; LAN continues offline, but cloud sync/status is stale | Engineering on-call if LAN/hub itself is down |

## Component quick checks

- **API:** `GET /health` returns 200 `{"status":"ok"}` with database + Redis checks; `/observability` API card shows dependency latencies and 5-min request/error/p95. Debug with trace id in Sentry/OTLP.
- **Sync:** `/observability` sync card shows pending/failed/DLQ/conflicts/lag/last sync. Hub card shows hub-reported sync state/lag. Tenant status endpoint: `GET /v1/venues/:venueId/sync/status`.
- **KDS:** KDS card online when at least one realtime socket with surface `kds` is connected; active tickets are `kds_ticket.status = 'fired'`; late threshold is 8 min.
- **Payments:** Payments card counts paired terminals and offline/unhealthy terminals, plus declined/timeout/failed intents in a 15-min window. No card data or secrets are exposed.
- **Hub:** Hub sends heartbeats from `startWorkers()` with `HUB_SYNC_TOKEN` configured (initial + every `max(HUB_SYNC_INTERVAL_MS, 15 s)`) to `POST /v1/venues/:venueId/hub/heartbeat`. A stale heartbeat (>120 s) marks the hub down/offline and triggers `hub_offline`.

## Log bundle and remote diagnostics

- **Where:** manager `/observability` buttons; API `GET .../diagnostics` and `GET .../log-bundle`.
- **Contents:** bounded recent pino JSON log entries scoped to the actor's tenant and requested venue (or tenant-level routes), plus diagnostics (environment, release, uptime, service/node version, component metrics, thresholds, redaction policy). No raw log content in `/diagnostics`.
- **Redaction:** policy `vif-log-bundle-v1`. Sensitive keys are replaced with `[redacted]`; query strings become `?[redacted]`; emails, phone numbers, card-like numbers, bearer tokens, and JWTs are replaced in free text. User/guest/actor/session identifiers are redacted; trace id, route, method, status, duration, and tenant/venue ids remain for correlation.
- **Tenant safety:** the bundle filter requires `tenant_id === actor.tenantId` and excludes other tenants/venues. RLS still governs `ops_alert` and `ops_hub_heartbeat`.
- **Manual alert test:** `pnpm test:alerts` boots the API with the deterministic test tenant, injects pending/DLQ outbox rows, three failed payment intents, and a stale fired KDS ticket, calls the evaluation endpoint, prints PASS with the four fired rules and thresholds, then cleans up. `pnpm test:observability` runs the unit, web model, integration, and manual drill suites.

## Manual verification checklist

- [ ] `GET /v1/public/status` and `/status` show API/sync/KDS/payments/hub states and any active alerts.
- [ ] Manager `/observability` shows all five cards, accepts **Évaluer les alertes**, exports the log bundle, and links to `/status` and `/support`.
- [ ] Log bundle raw text contains no secrets, credentials, emails, phone numbers, card-like numbers, or other-tenant data.
- [ ] Stale hub heartbeat (> 120 s) shows hub `down` on overview and `hub_offline` after evaluation.
- [ ] `pnpm test:alerts` prints `result: "PASS"` with persisted alerts; `pnpm test:observability` passes.

## Escalation and contacts

- **Pilot service runbooks:** start with [`docs/runbooks/README.md`](./runbooks/README.md), the printable [`quick-reference.md`](./runbooks/quick-reference.md), and the certified POS fallback [`docs/runbooks/certified-pos-fallback.md`](./runbooks/certified-pos-fallback.md). Tabletop exercise sign-off is recorded in [`docs/tabletop-exercise.md`](./tabletop-exercise.md).
- **Hours and contacts:** see [`docs/runbooks/on-call.md`](./runbooks/on-call.md) for the complete contact list, service hours (`America/Toronto`), P0/P1/P2 targets, paging tree, and handoff. Pilot support hours are finalized and active for the pilot: WhatsApp/Slack Tue-Sun 16:00-00:00 ET + brunch 09:30-14:30 ET, P0 phone during service/24-7 engineering for confirmed P0, email next business day.
- **Pilot lead (business decision / guest impact):** Élise Bouchard, Maison Orme owner (fictional pilot fixture; real contact details live in the private pilot contact sheet, not this repository).
- **Engineering on-call:** Vif engineering on-call (private rotation/contact sheet; never commit phone numbers or paging credentials to the repository).
- **Severity guide:**
  - **P0:** service down, payments unusable, orders lost, data exposure suspected -> page engineering on-call immediately; freeze non-essential deploys; preserve evidence.
  - **P1:** sync backlog/DLQ, KDS offline during service, hub offline, payment failure spike -> notify engineering on-call within 15 minutes; apply local fallback.
  - **P2:** degraded non-critical component, stale hub outside service, single failed intent -> ticket with bundle/diagnostics; fix during business hours.
- **After resolution:** record cause, timeline (trace ids), actions, and add a regression test or runbook update. Security/privacy incidents additionally follow `docs/compliance.md` / `docs/security.md`.
