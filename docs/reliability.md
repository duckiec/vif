# Reliability and chaos (STEP-032)

**Step:** `STEP-032 - Reliability and chaos tests` - **Status:** **PASS** (2027-01-01)

**Verification:** `pnpm test:chaos` and `pnpm test:restore` (plus `pnpm test -- reliability` for the shared SLO helpers).

**Objective:** Prove the system survives the failures a restaurant actually has: WAN loss, hub restart, printer/terminal outages, duplicate retries, database restore, and error-budget discipline.

## Technical SLOs and error budget policy

Targets live in [`packages/domain/src/reliability.ts`](../packages/domain/src/reliability.ts) (`@vif/domain/reliability`, browser-safe) and match PLAN.md 1.5.

| SLI / guarantee | Target | Measurement / enforcement |
| --- | --- | --- |
| API uptime / availability | 99.9% | 30-day rolling window; `evaluateErrorBudget` counts failed events vs allowed failures; 43,200-minute month gives **43.2 minutes** of downtime budget |
| Sync success | > 99.9% | Same error-budget function with `target: 0.999` over replay events; chaos replay of 14 offline writes must have 0 duplicate/lost orders |
| API p95 | < 300 ms | `pnpm test:perf` (`scripts/perf-audit.mjs api`) |
| Order-to-KDS p95 | < 2 s on LAN | `pnpm test:perf` (`order`) and chaos order/KDS invariants |
| Lost orders / duplicate charges | 0 | chaos duplicate-order/duplicate-payment and WAN replay assertions |
| Reconciliation variance | <= $0.01 per service | Moneris/Reports/close integration suites |
| Offline recovery | 30-minute WAN outage, no duplicates | `pnpm test:chaos` `wan-outage` |
| Backup RPO / RTO | RPO <= 5 min, RTO <= 60 min | `pnpm test:restore` drill + production PITR policy |

### Error-budget states and release policy

`evaluateErrorBudget` returns `availability`, `errorRate`, `allowedFailureEvents`, `consumedFraction`, `remainingFraction`, `burnRate`, `allowedDowntimeMinutes`, `status`, and `meetsSlo`.

| Status | Rule | Action |
| --- | --- | --- |
| `healthy` | remaining budget > 25% and availability >= target | Normal delivery |
| `warning` | remaining budget <= 25% | Review recent failures, add regression coverage before expanding scope |
| `critical` | remaining budget <= 10% | Freeze non-essential changes in the affected surface, prioritize reliability fixes |
| `exhausted` | 100% of budget consumed (still at/above target) | Incident review; only reliability fixes and approved exceptions ship until recovery |
| `breached` | availability below target or > 100% consumed | Incident review, rollback/restore if needed, block non-essential pilot releases |

Policy constants: `ERROR_BUDGET_POLICY` (30-day window, 43,200 minutes, 99.9% target, 25% warning, 10% critical) and `BACKUP_POLICY` (35-day PITR, 12 monthly archives, RPO 5 min, RTO 60 min, monthly drill cadence).

The `error-budget` chaos scenario verifies the policy numerically: 400 failures/1,000,000 requests = healthy (40% consumed, 0.4 burn), 800 = warning (20% remaining), 950 = critical (5% remaining), 1,000 = exhausted (meets target but 0 remaining), 1,001 = breached. Sync SLO, restore pass (RPO 4 min / RTO 26 min), and restore fail (RPO 6 min / RTO 84 min) samples are asserted too.

## Chaos scenarios (`pnpm test:chaos`)

`scripts/chaos-suite.mjs` runs each scenario in an isolated child process and fails on the first non-zero exit. Select a subset with `pnpm test:chaos -- hub-restart printer-failure`.

| Acceptance | Scenario | Evidence / assertions |
| --- | --- | --- |
| AT-CHAOS-01, AT-CHAOS-10, AT-SYNC-01/02/04/06/10 | `wan-outage` (`scripts/chaos.mjs`) | 30-minute outage timeline (`OUTAGE_MINUTES = 30`, backdated 30 min), local SQLite outbox blocks server-authoritative payment/fiscal/reservation writes, queues 3 offline seats (plus contested second seat) and 10 offline orders, dedupes duplicate retry, closes/reopens store to simulate hub restart, replays to the real API in **435 ms** (budget 60 s) after WAN restore, resolves **1** contested-seat conflict, duplicate replay creates zero extra sessions/sends/items (6 sessions, 10 sends, 10 items), SyncPill returns online. |
| AT-CHAOS-02, AT-SYNC-06/07 | `hub-restart` (`scripts/reliability-chaos.mjs`) | Starts a **real hub process** (`apps/hub/dist/main.js`) on a temporary SQLite data dir with WAN cut (closed cloud port), pushes 2 offline order writes, **kills the process** (`SIGKILL`/taskkill), restarts the hub process on the same data dir while offline (both entries recovered as pending with 0 attempts, WAN offline), then restarts with the real cloud API and drains the queue in **~1.1 s**. Asserts exactly 2 order sends, 2 order items, 2 KDS ticket items, no orphan ticket items, duplicate replay adds nothing, and a deliberately invalid two-line order fails atomically with no partial send/item/KDS ticket. |
| AT-CHAOS-03 | `printer-failure` | Hub printer transport is initially offline while a real API order send still creates the KDS ticket (`GET /kds/tickets`). Enqueued print job fails with `printer_offline` without calling the transport; `GET /print/alerts` returns an alert and hub `/health` reports `degraded` (still HTTP 200). After the printer recovers, retry prints **exactly once**; a duplicate idempotency-key job returns `duplicate:true` and no second print occurs. |
| AT-CHAOS-04, AT-PAY-06/10/17 | `terminal-failure` | Moneris sandbox terminal paired with `timeout` outcome simulates a lost terminal network: `POST /payments/intent` resolves in **~31 ms** with `status: "timeout"` and `paymentId: null`; 5 concurrent replays return the same intent/status marked `duplicate:true`; zero payments recorded. Standalone manual-reference fallback records one manual payment (`manual:CHAOS-MAN-42`, 9,658 cents) and its replay is idempotent; no double charge. |
| AT-CHAOS-05 | `duplicate-order` | 5 concurrent `POST /ordering/send` requests with one `Idempotency-Key` return 1 original + 4 duplicates with identical `sendId`/`orderId`; a different body with the same key returns 409. Database has exactly 1 `order_send`, 1 `order_item`, 1 `kds_ticket`, 1 `kds_ticket_item`, 1 `order.sent` realtime event, and 1 `order.sent` audit row. |
| AT-CHAOS-06, AT-PAY-05 | `duplicate-payment` | 5 concurrent payment intents with one `Idempotency-Key` on an approved sandbox terminal return 1 intent + 4 duplicates and exactly 1 payment of 5,000 cents; a sequential replay is also idempotent. |
| error budget | `error-budget` | Domain evaluation of healthy/warning/critical/exhausted/breached budgets, sync SLO, and restore-drill gates; see policy section above. |
| AT-CHAOS-07 (existing coverage) | — | `tests/integration/realtime.test.mjs` drops Redis mid-connection and points a fresh API instance at an unreachable Redis; sockets stay local/in-memory and API health degrades gracefully without data loss. |
| AT-CHAOS-08 (managed failover) | — | Production/staging Fly Postgres managed failover is an operational rehearsal at Gate B (staging); the local restore drill below verifies the backup/restore path and data integrity. |
| AT-CHAOS-09 (existing coverage) | — | `packages/domain/src/sync.test.ts` verifies future clock skew is clamped (`skew_clamped`) and timers use non-negative elapsed time (`nonNegativeElapsedMs`); server/hub timestamps drive UI timers. |

**Full suite run (2027-01-01):** 7 scenarios passed in **21.3 s**. Existing `pnpm test:load -- sockets` remains the realtime fan-out gate (200 sockets p95 < 300 ms).

## Restore drill (`pnpm test:restore`)

`scripts/restore-drill.mjs` runs a self-contained logical backup and restore against the local seeded Postgres database with no cloud credentials or external `pg_dump` dependency:

1. Runs migrations on the source DB, reads all **68 public tables** (69 tables including `drizzle.__drizzle_migrations`), captures columns/rows, canonical SHA-256 hash per table, row counts, migration count (18), and RLS-enabled table count (66).
2. Writes a backup artifact (logical JSON snapshot; local run **26.7 MB**), recording `backupAt` and backup duration (**986 ms**).
3. Commits a post-backup `audit_event` marker to simulate a write inside the RPO window, records `incidentAt`, and starts the restore timer.
4. Creates a fresh temporary database `vif_restore_drill_*`, runs all migrations (`0000`-`0017`, 18 migrations), restores every table inside a transaction with referential triggers disabled for bulk load, restores serial sequences (`setval`), and verifies:
   - all **68 tables / 93,181 rows** restored with matching per-table SHA-256 hashes and row counts;
   - the post-backup marker is absent (bounded data loss inside RPO window);
   - target migration count and RLS table count match source (18 / 66);
   - sequences point at/after the restored max values.
5. Evaluates `evaluateRestoreDrill` (RPO <= 5 min, RTO <= 60 min, verified data). Drops the temporary database and deletes the source marker in `finally`.

**Measured local drill (2027-01-01, after STEP-033 migration 0017):**

| Metric | Result | Budget |
| --- | --- | --- |
| RPO (backup age at incident) | **0.18 s (~0.003 min)** | <= 5 min |
| RTO (incident to restored + verified) | **3.82 s (~0.06 min)** | <= 60 min |
| Backup duration / size | 986 ms / 26,686,157 bytes | - |
| Restore duration | 2,509 ms | - |
| Verified data | 68 public tables, 93,181 rows, 0 hash mismatches, marker absent, 18 migrations, 66 RLS tables | PASS |

STEP-032 baseline (before migration 0017): 66 public tables, 93,189 rows, 17 migrations, 64 RLS tables, RPO 0.19 s / RTO 4.59 s. STEP-033 adds `ops_hub_heartbeat` and `ops_alert` (forced RLS); the latest rerun is recorded above.

The local drill intentionally exercises a logical snapshot restore (restore point = backup time, with a post-backup write excluded inside the RPO window). Production uses Fly Postgres **35-day PITR** + **12-month monthly archives** (`docs/pia.md`, `docs/dpa.md`) so WAL replay can move the restore point up to the incident within the same RPO/RTO policy.

### Production restore runbook (Fly Postgres, Toronto `yyz`)

1. **Declare incident and stop writes** — freeze deploys, scale API to 0 (`flyctl scale count 0 -a vif-api-production`), record incident time.
2. **Pick restore point** — latest backup/PITR target timestamp before the damaging event (RPO target <= 5 min); prefer PITR over monthly archive.
3. **Provision/restore** — create restore target with `flyctl postgres create` (same org/region `yyz`) or `flyctl postgres restore` from the chosen backup/PITR timestamp; attach a temporary app or use `flyctl postgres connect` for verification.
4. **Verify data before cutover** - run `select count(*)` on migration ledger (`drizzle.__drizzle_migrations` = 18) and key tables, check `vitest` read-only smoke invariants, compare order/check sums within $0.01, confirm audit/fiscal/payment rows and RLS grants (`vif_app`).
5. **Cut over** — set `DATABASE_URL` secret on API to restored cluster (`flyctl secrets set -a vif-api-production DATABASE_URL=...`), deploy/restart API, confirm `GET /health` returns `{"status":"ok"}`, run a read/write smoke (create/cancel test reservation in a non-production tenant or training venue).
6. **Validate RPO/RTO** — record backup timestamp, incident timestamp, restore finish and verification finish; `evaluateRestoreDrill` must pass RPO <= 5 min and RTO <= 60 min before declaring resolved.
7. **Post-incident** — keep the damaged instance until review, complete an incident review within 24 h, update this runbook and add a regression test for the failure.

## Reliability contracts (`@vif/domain/reliability`)

- `RELIABILITY_TARGETS` (uptime/sync 0.999, API p95 300 ms, order-to-KDS 2 s, lost orders 0, reconciliation 1 cent, 30-minute WAN outage, RPO 5 min, RTO 60 min).
- `ERROR_BUDGET_POLICY`, `BACKUP_POLICY`, `CHAOS_SCENARIO_IDS` (`AT-CHAOS-01`..`AT-CHAOS-10`).
- `evaluateErrorBudget`, `evaluateRestoreDrill` pure helpers; tests in `packages/domain/src/reliability.test.ts` (6 tests).

## Verification commands

```bash
pnpm test:chaos
pnpm test:restore
pnpm test -- reliability
pnpm test:chaos -- hub-restart printer-failure terminal-failure
```

`pnpm test:chaos` builds all workspaces and runs the seven-scenario suite. `pnpm test:restore` builds and runs the logical restore drill against local Postgres (requires `pnpm dev:infra`). No live vendor calls, no card data, and no real payments are used.
