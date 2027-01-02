# Go-live runbook and checklist (STEP-036)

**Status:** **READY (rehearsal)** - real go-live is scheduled for **Tuesday 2027-03-23** (W15) after real Gate A sign-off; production execution and sign-off **pending**.
**Step:** `STEP-036 - Go-live`.
**Verification:** `pnpm deploy:staging:local -- --skip-build`, `pnpm test:pilot`, `pnpm test:e2e -- pilot-smoke`, plus `curl https://api.vif.app/health`.

> **Rehearsal vs production:** The local staging rehearsal proves the build/migrate/health path without cloud credentials. Real cloud deploy, venue hardware, vendor connections, staff briefing, and production signatures remain human, on-site gate items.

## Go-live sequence

| When            | Action                                                                                         | Owner                  | Evidence / exit                                                   |
| --------------- | ---------------------------------------------------------------------------------------------- | ---------------------- | ----------------------------------------------------------------- |
| T-7 days        | Confirm real Gate A signed; freeze non-critical changes; prepare hardware and contacts         | Vif Pilot Lead         | Gate A sign-off + go/no-go checklist complete                     |
| T-2 days        | Cloud staging rehearsal; verify production secrets; test LTE failover and backups              | Vif Engineering On-Call | `pnpm deploy:staging:local -- --skip-build`; staging `/health` ok |
| T-1 day         | Production deploy; verify `/health`, `/login`, `/status`, `/support`; seed real venue data     | Vif Engineering On-Call | GL-01, GL-02, GL-09..GL-12 checked                                 |
| T-1 day         | Hardware check: hub, iPads, printers, terminals, Lightspeed mapping, Wi-Fi/VLAN                | Camille Tremblay + Vif Pilot Lead | GL-03..GL-08 checked; spare paper staged                  |
| T-0 morning     | Staff briefing, role confirmation, French scripts, runbooks printed, on-call contacts shared   | Camille Tremblay + Vif Pilot Lead | Attendance + briefing checklist signed                    |
| T-0 service     | On-site support first 3 live services; monitor `/observability`, `/status`, alerts, hub heartbeat | Vif Pilot Lead + Engineering On-Call | No P0; incidents triaged; daily standup held             |
| T+1 morning     | Daily standup and metrics review; hotfix triage if needed                                       | Vif Pilot Lead         | Standup notes, owners/dates for P2+                               |

Go-live day: **Tuesday 2027-03-23**. On-site support covers the first 3 live services: dinner 15:30-23:30 ET and brunch 09:30-14:30 ET, per [`docs/runbooks/on-call.md`](./runbooks/on-call.md).

## Deployment and production health

1. Run `pnpm deploy:staging:local -- --skip-build` and verify the API `/health` returns `{"status":"ok"}` and `/login` renders the French login page. This local rehearsal uses production builds, migrations, and a local-only staging secret.
2. Real production deploy uses `scripts/deploy.mjs` (Fly.io `yyz`): API deploys first with the `release_command` running migrations, then poll `curl https://api.vif.app/health`; web deploys next and `/login` is polled. Real deploy requires `FLY_API_TOKEN` and production secrets from [`docs/ci-cd.md`](./ci-cd.md).
3. After deploy, sign in as owner/manager and confirm:
   - `/observability` shows API, sync, KDS, payments, and hub cards (no red/down states at open);
   - `/status` is public, French-first, and shows component states;
   - `/support` links the runbook summary and on-call guidance;
   - `/settings` shows Lightspeed and Moneris connected; printers and terminals online.
4. Run `pnpm test:e2e -- pilot-smoke` against the local/rehearsal stack before every release; it checks API health, public status/support, owner dashboard/observability, and tablet/KDS reachability.
5. Do not deploy without passing tests: `pnpm lint`, `pnpm typecheck`, `pnpm test`, relevant integration/E2E suites, `pnpm test:security`, `pnpm test:compliance`, `pnpm test:a11y`, `pnpm test:perf`.

**Go/no-go before service opens:** production health green, real Gate A signed, hardware checklist complete, staff briefing complete, runbooks printed, on-call contacts shared, rollback plan agreed.

## Hardware and venue checklist

Each item maps to `PILOT_GO_LIVE_CHECKLIST` (`GL-01`..`GL-12`) in `@vif/domain/pilot`. Check in the private pilot checklist and attach evidence (photo or command output) before service.

| ID    | Area         | Check                                                                                                  | Verify                                                             | Done |
| ----- | ------------ | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ | ---- |
| GL-01 | Deploy       | Production deploy healthy: API `/health` returns status ok and web `/login` returns 200                 | `curl https://api.vif.app/health`                                  | [ ]  |
| GL-02 | Data         | Migrations applied; production seeded with real menu, floor, staff, and roles (no historical demo data) | `pnpm deploy:staging:local -- --skip-build`; check venue rows      | [ ]  |
| GL-03 | Integrations | Lightspeed connected, menu/tables mapped, certified SRS bill printing confirmed                        | `GET /v1/venues/:venueId/integrations/lightspeed/status`           | [ ]  |
| GL-04 | Payments     | Moneris terminals paired and tested; standalone fallback trained                                       | `GET /v1/venues/:venueId/integrations/moneris/status`              | [ ]  |
| GL-05 | Hardware     | Hub Mac mini wired to router with UPS and LTE backup; hub heartbeat visible in `/observability`         | `GET /v1/venues/:venueId/observability/overview`                   | [ ]  |
| GL-06 | Hardware     | 3 iPads plus 4th backup charged and mounted; KDS hot line and expo ready                               | host/server/KDS device check                                       | [ ]  |
| GL-07 | Hardware     | Printers tested with spare paper (Epson at pass, Star at hot line as fallback)                         | KDS print test + spare paper check                                 | [ ]  |
| GL-08 | Network      | Wi-Fi/VLAN and LTE backup tested; back-corner AP online                                                | Wi-Fi survey + unplug WAN test                                     | [ ]  |
| GL-09 | Training     | Staff briefing and training completed; French service scripts and roles confirmed                      | training completion check                                          | [ ]  |
| GL-10 | Runbooks     | Runbooks printed and quick-reference cards posted; support contacts and hours shared                   | `docs/runbooks/quick-reference.md` printed at host, pass, office   | [ ]  |
| GL-11 | Compliance   | PIA signed, French audit passed, no card data or secrets in logs                                       | `pnpm test:compliance && pnpm test:security`                       | [ ]  |
| GL-12 | Rollback     | Certified POS fallback RB-17 and rollback plan agreed; on-site support scheduled for first 3 services   | `docs/runbooks/certified-pos-fallback.md` + on-call schedule       | [ ]  |

Additional venue items from `docs/maison-orme.md` section 10: mounts/chargers/cables, spare receipt paper, 2x Moneris V400m + 1x Desk/5000 paired, spare terminal battery, Epson TM-m30III at pass, Star TSP143 at hot line, additional AP near back corner, POS/payments VLAN, and training mode reset before loading real data.

## Staff briefing

- Confirm every staff account uses the correct role (owner, manager, host, server, bartender, kitchen, kitchen_manager, accountant) and the training venue is separate from live venue.
- Walk every role through the **French-first** critical flow: host seat/waitlist/reservation, server order by seat/course and allergy confirmation, KDS bump/recall, payment/split, 86 mark/restore, close/reconcile.
- Share the printed [`quick-reference.md`](./runbooks/quick-reference.md) and explain when to stop and use certified POS fallback [RB-17](./runbooks/certified-pos-fallback.md): Vif never prints a legal Quebec bill.
- Confirm on-call roles and escalation: P0 phone page (5 min, 24/7), P1 chat/phone (15 min), P2 next business day, per [`docs/runbooks/on-call.md`](./runbooks/on-call.md).
- Record attendance and any role-specific questions in the private pilot feedback log; assign owner/date before service.

## On-site support and monitoring

- On-site Vif pilot lead and engineering on-call present for go-live service and the first 3 live services; shadow-service standby during Gate A.
- During service, watch `/observability` (API, sync, KDS, payments, hub), `/status`, active alerts, hub heartbeat, sync DLQ, failed payment intents, and KDS ticket age.
- Manager on duty monitors guest/staff feedback and starts the applicable runbook in [`docs/runbooks/README.md`](./runbooks/README.md). Escalate with severity P0/P1/P2.
- Export a redacted log bundle/diagnostics from `/observability` only when needed; never include secrets, card data, or guest PII in chat/email.
- Daily metrics reviewed at standup: covers, turns, wait accuracy, order-to-KDS, 86 propagation, payment failures, sync lag (per PLAN 10.6).

## Daily standup and hotfix process

**Daily standup (15 min, each service day):** yesterday's covers/incidents, open alerts, sync/payment/KDS/hub status, P2 owners/dates, staff feedback, today's staffing and menu/86 plan. Record decisions in the private pilot log.

**Hotfix process:**

1. Reproduce and classify severity (P0/P1/P2); use runbook/fallback first if service is impacted.
2. Create a branch and minimal fix with a regression test; update acceptance/docs if behavior changes.
3. Run required gates: `pnpm lint`, `pnpm typecheck`, `pnpm test`, affected integration/E2E suites, and security/compliance/accessibility/performance gates when touched.
4. Deploy to staging/local rehearsal and verify `/health`, `/login`, and smoke checks; obtain Vif Pilot Lead approval.
5. Deploy to production, watch `/observability` and `/status` through the next transactions, and record release id in the incident/change log.
6. If the hotfix is not healthy or causes regression, roll back per the rollback plan below. No untested hotfix reaches production.

## Rollback plan

- **Service-impacting Vif failure:** declare incident, switch to **certified POS fallback** [RB-17](./runbooks/certified-pos-fallback.md) (Lightspeed K-Series primary, Auphan/Maitre'D secondary, manual check opening in certified POS last resort), keep Vif read-only/offline-safe, and reconcile within $0.01 before returning to Vif. Vif never presents a legal Quebec bill.
- **Bad application release:** stop the bleed, redeploy the last known-good release (versioned release IDs), verify `/health`/`/login`/`/status`, and run `pilot-smoke`. Preserve logs/diagnostics for review.
- **Data corruption or failed migration:** follow the production restore runbook in [`docs/reliability.md`](./reliability.md) (freeze writes, choose PITR/backup point with RPO <= 5 min, verify 18 migrations/68 tables/RLS, cut over, validate RTO <= 60 min).
- **Hardware/network failure:** use hub LAN/offline mode, spare terminal/printer, LTE backup, or POS fallback as appropriate; refer to RB-03..RB-11.
- **Rollback decision owner:** Manager on duty for service fallback; Vif Pilot Lead + Engineering On-Call for application/database rollback; Owner (Élise Bouchard) for legal/financial/guest impact. Record decision time and reconciliation result.

## Sign-off

### Rehearsal readiness (2027-01-01) - PASS

- [x] Local staging/deploy path and health checks documented and scripted.
- [x] Go-live checklist `GL-01`..`GL-12` defined in `@vif/domain/pilot` and this document.
- [x] Runbooks, quick-reference, on-call contacts/hours, tabletop sign-off, and certified POS fallback available.
- [x] Pilot smoke spec `tests/e2e/pilot-smoke.spec.ts` added; rehearsal evidence in [`docs/shadow-services.md`](./shadow-services.md).
- [x] **Real production execution and sign-off: PENDING.**

### Real go-live sign-off (pending)

| Role                   | Name               | Decision (GO / NO-GO) | Signature | Date |
| ---------------------- | ------------------ | --------------------- | --------- | ---- |
| Owner / Privacy Officer | Élise Bouchard     | PENDING               |           |      |
| Chef                   | Marc-Antoine Roy   | PENDING               |           |      |
| Host / pilot champion  | Camille Tremblay   | PENDING               |           |      |
| Vif Pilot Lead         | Vif Pilot Lead     | PENDING               |           |      |

## Related

- [Shadow services and Gate A rehearsal](./shadow-services.md)
- [Pilot review and evaluation](./pilot-review.md)
- [Scale decision and 90-day roadmap](./scale-decision.md)
- [Post-MVP backlog](./post-mvp-backlog.md)
- [Runbook index](./runbooks/README.md)
- [On-call contacts and hours](./runbooks/on-call.md)
- [Certified POS fallback](./runbooks/certified-pos-fallback.md)
- [CI/CD and deployment](./ci-cd.md)
- [Reliability and restore](./reliability.md)
