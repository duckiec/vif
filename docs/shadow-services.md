# Shadow services and Gate A rehearsal (STEP-035)

**Status:** **REHEARSAL PASS** (2027-01-01) - real Maison Orme shadow services and production Gate A sign-off **pending**.
**Step:** `STEP-035 - Shadow service` (bundled pilot readiness package with STEP-036..STEP-040).
**Verification:** `pnpm test:pilot` (reconciliation, alerts, feedback, Gate A rehearsal) and `pnpm test:e2e -- pilot-smoke` (service smoke).

> **Rehearsal vs production:** This document records a reproducible **rehearsal** against the deterministic fictional Maison Orme dataset (`maison-orme.dataset`, six-week baseline ending 2027-03-21). It proves the reconciliation, alert, feedback, and go/no-go tooling. It does **not** replace three real shadow services at Maison Orme or the real signatures in [Gate A](#real-pilot-gate-a-pending).

## Rehearsal method

- Three representative services are replayed from the seed: Tuesday **2027-03-16** (`SH-01`), Friday **2027-03-19** (`SH-02`), and Saturday **2027-03-20** (`SH-03`).
- `scripts/pilot-rehearsal.mjs` (`pnpm test:pilot`) compares, per service day (04:00-04:00 `America/Toronto`), the Vif closed-check total, approved payment total, and certified POS fiscal-document total. It also checks counts align, active `ops_alert` rows, the baseline/target scorecard, the role feedback register, and Gate A rehearsal items.
- The rehearsal uses no live vendors, no card data, and no real guest/staff data. Results are labelled `evidenceKind: "rehearsal"` and `realProductionSignOff: false`.
- `pnpm test:e2e -- pilot-smoke` verifies the production-like service smoke path: API health, public `/status` and `/support`, owner sign-in, manager `/observability`, and tablet/KDS reachability.

## Shadow service schedule

| Code  | Rehearsal date | Real pilot window       | Service | Rehearsal scope                                      | Exit criteria                                                        |
| ----- | -------------- | ----------------------- | ------- | ---------------------------------------------------- | -------------------------------------------------------------------- |
| SH-01 | 2027-03-16 Tue | Week of 2027-03-15 (Tue) | Dinner  | Vif runs alongside Lightspeed/paper; no guest dependency | 3 shadow services, reconciliation within $0.01, zero P0/P1 open      |
| SH-02 | 2027-03-19 Fri | Week of 2027-03-15 (Fri) | Dinner  | Host/server/KDS/payment flows exercised in parallel   | All P2 triaged with owner/date; staff feedback addressed or accepted |
| SH-03 | 2027-03-20 Sat | Week of 2027-03-15 (Sat) | Dinner  | Fallback, close, and reconciliation exercised          | Go/no-go signed by owner, host, and Vif pilot lead                   |

**Real pilot status:** pending real services and signatures. Use [`docs/runbooks/quick-reference.md`](./runbooks/quick-reference.md) and [`docs/runbooks/README.md`](./runbooks/README.md) during shadow service.

## Reconciliation

Tolerance: **$0.01 (1 cent)** per service, with aligned check/payment/fiscal counts. Rehearsal results from `pnpm test:pilot`:

| Code  | Service date | Vif checks | Vif total | Payments total | Fiscal documents total | Variance | Result |
| ----- | ------------ | ---------: | --------: | -------------: | ---------------------: | -------: | ------ |
| SH-01 | 2027-03-16   |        135 |  $10,400.14 |     $10,400.14 |           $10,400.14 |    $0.00 | PASS   |
| SH-02 | 2027-03-19   |        215 |  $16,761.96 |     $16,761.96 |           $16,761.96 |    $0.00 | PASS   |
| SH-03 | 2027-03-20   |        325 |  $24,740.85 |     $24,740.85 |           $24,740.85 |    $0.00 | PASS   |
| Total | 3 services   |        675 |  $51,902.95 |     $51,902.95 |           $51,902.95 |    $0.00 | PASS   |

Production procedure: during each real shadow service, compare Vif closed-check totals, approved payments, and certified POS (Lightspeed) daily sales/readback for the service day. If variance exceeds $0.01, follow [RB-02 close service](./runbooks/close-service.md), [RB-07 POS sync failure](./runbooks/pos-sync-failure.md), and [RB-17 certified POS fallback](./runbooks/certified-pos-fallback.md), and record the incident; do not sign Gate A until resolved.

## Incidents and operational readiness

- **Rehearsal alerts:** `ops_alert` has **0 fired** rows for `ven_maison_orme` (0 critical, 0 warning).
- **Software failure drills:** the STEP-032 chaos suite (`pnpm test:chaos`) and observability drill (`pnpm test:alerts`) cover WAN outage, hub restart, printer/terminal failures, duplicate order/payment idempotency, alerts, and restore (`pnpm test:restore`).
- **Runbooks:** all 17 procedures are indexed in [`docs/runbooks/README.md`](./runbooks/README.md), with contacts/hours in [`docs/runbooks/on-call.md`](./runbooks/on-call.md) and the 2027-01-01 tabletop sign-off in [`docs/tabletop-exercise.md`](./tabletop-exercise.md).
- **Real pilot incident register:** log every P0/P1/P2 in the private pilot incident sheet with time (ET), surface, impact, runbook code, trace/alert/intent ID, owner, and status. P0/P1 must be closed before Gate A sign-off; P2 must have an owner and date.

## Staff feedback

Role-based rehearsal walkthrough notes from `PILOT_REHEARSAL_FEEDBACK` (fictional role walkthroughs, not live staff quotes). Every item is **addressed** or **accepted**; live shadow services must collect real feedback from the host, at least 3 servers, kitchen, and owner/manager.

| ID    | Role    | Rehearsal note                                                          | Disposition | Action                                                                                    | Owner                  | Date       |
| ----- | ------- | ----------------------------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------- | ---------------------- | ---------- |
| FB-01 | Host    | Needs a printable quick card for open, close, and POS fallback.         | addressed   | Published `docs/runbooks/quick-reference.md`; printed at host stand (GL-10).              | Vif Support Lead       | 2027-01-01 |
| FB-02 | Server  | Allergy flags must remain visible from order entry through KDS bump.    | addressed   | Verified persistent allergy banner tests; linked RB-12 allergen runbook.                  | Vif Engineering On-Call | 2027-01-01 |
| FB-03 | Server  | 8-top split speed needs live-service measurement, not only unit tests.  | accepted    | Tracked as Gate B metric `splitBillMinutes` (<3 min) in `docs/pilot-review.md`.          | Vif Pilot Lead         | 2027-01-01 |
| FB-04 | Server  | Offline/sync status should be obvious without explaining it to guests.  | addressed   | Documented SyncPill behaviour in RB-03 WAN outage; chaos WAN test remains release gate.  | Vif Engineering On-Call | 2027-01-01 |
| FB-05 | Kitchen | KDS bump/recall and printer fallback must be usable during a rush.      | addressed   | Cross-linked RB-05 printer failure and RB-11 KDS offline; printer/KDS tests verified.    | Vif Support Lead       | 2027-01-01 |
| FB-06 | Kitchen | 86 propagation to servers, QR, and POS needs visual shadow verification. | accepted    | Added 86 propagation (<2 min) to the pilot review scorecard.                             | Vif Pilot Lead         | 2027-01-01 |
| FB-07 | Owner   | One place to see API, sync, KDS, payments, and hub health.              | addressed   | Linked `/observability`, `/status`, `/support`, and redacted log bundle in quick card.   | Vif Engineering On-Call | 2027-01-01 |
| FB-08 | Manager | Daily close should reconcile Vif, payments, and certified POS documents. | addressed   | Implemented `pnpm test:pilot` reconciliation evidence; referenced RB-02 close runbook.   | Vif Pilot Lead         | 2027-01-01 |

## Go/no-go checklist

### Rehearsal Gate A (2027-01-01)

- [x] 3 rehearsal services replayed (SH-01 Tue 2027-03-16, SH-02 Fri 2027-03-19, SH-03 Sat 2027-03-20) with Vif alongside the seeded certified-POS/payment records.
- [x] Order/check reconciliation within $0.01 per service (675 checks, $51,902.95 matched, $0.00 variance, counts aligned).
- [x] Zero P0/P1 open (0 fired `ops_alert` rows); feedback register has no pending items.
- [x] Role walkthrough feedback collected from host, 3 servers, kitchen (2), owner, manager; every item addressed or accepted.
- [x] Rehearsal go/no-go recorded by owner role (Élise Bouchard), host champion (Camille Tremblay), and Vif Pilot Lead; **`realProductionSignOff: false`**.

### Real pilot Gate A (PENDING)

- [ ] 3 real shadow services (Tue, Fri, Sat week of 2027-03-15) completed at Maison Orme with Vif running alongside Lightspeed/paper.
- [ ] Real order/check reconciliation within $0.01 per service with certified POS evidence attached.
- [ ] Zero P0/P1 open; all P2 triaged with owner and date.
- [ ] Real staff feedback collected from host, at least 3 servers, kitchen, and manager; addressed or accepted.
- [ ] Go/no-go signed by Élise Bouchard (owner), Camille Tremblay (host), and Vif Pilot Lead.

**Signature lines (real pilot, pending):**

| Role                 | Name             | Decision (GO / NO-GO) | Signature | Date |
| -------------------- | ---------------- | --------------------- | --------- | ---- |
| Owner / Privacy Officer | Élise Bouchard | PENDING               |           |      |
| Host / pilot champion | Camille Tremblay | PENDING               |           |      |
| Vif Pilot Lead        | Vif Pilot Lead   | PENDING               |           |      |

## Rehearsal evidence

```bash
pnpm test:pilot
pnpm test:e2e -- pilot-smoke
```

`pnpm test:pilot` runs `scripts/pilot-audit.mjs` (document/contract audit) and `scripts/pilot-rehearsal.mjs` (seed rehearsal). Expected highlights: `evidenceKind: "rehearsal"`, `realProductionSignOff: false`, 3 services, 675 checks, `$0.00` variance, Gate A rehearsal `passed: true` (5/5), 8 feedback entries, real Gate A status `PENDING_REAL_SHADOW_SERVICES`. See acceptance IDs `AT-PILOT-01`..`AT-PILOT-08` in [`docs/acceptance-tests.md`](./acceptance-tests.md).

## Related

- [Go-live runbook and checklist](./go-live.md)
- [Pilot review and evaluation](./pilot-review.md)
- [Scale decision and 90-day roadmap](./scale-decision.md)
- [Post-MVP backlog](./post-mvp-backlog.md)
- [Runbook index](./runbooks/README.md)
- [Tabletop exercise](./tabletop-exercise.md)
- [Acceptance tests](./acceptance-tests.md)
