# Pilot review and evaluation (STEP-037 and STEP-038)

**Status:** **READY (rehearsal scorecard)** - live week 1, live week 2, and the real evaluation report are **pending** real Maison Orme services.
**Steps:** `STEP-037 - Live week 1 and mid-pilot review` and `STEP-038 - Live week 2 and evaluation`.
**Verification:** `pnpm test:pilot` (rehearsal scorecard/Gate evaluation), `pnpm test:e2e -- pilot-smoke`, and real Gate B evidence at evaluation.

> **Rehearsal vs production:** The rehearsal scorecard replays the six-week fictional Maison Orme seed to prove the evaluation pipeline. It is a baseline replay, not evidence of live pilot outcomes. Real Gate B metrics must come from real live services with owner/pilot-lead sign-off.

## Cadence

| When                        | Ritual                          | Owner                       | Output / exit                                                                 |
| --------------------------- | ------------------------------- | --------------------------- | ----------------------------------------------------------------------------- |
| Every service day           | 15-minute daily standup         | Manager on duty + Vif Pilot Lead | Yesterday's incidents, open alerts, P2 owners/dates, staff feedback, today's plan |
| Every service               | Live service log & reconciliation | Manager on duty + accountant | Covers, turns, lost orders, payment/KDS/sync issues, close variance <= $0.01 |
| End of week 1 (5 services)  | Mid-pilot review                | Vif Pilot Lead + owner      | Mid-pilot report + go/no-go for live week 2                                   |
| End of week 2 (10 services) | Pilot evaluation                | Vif Pilot Lead + owner      | Evaluation report, Gate B checklist, scale recommendation draft              |
| After any P0/P1             | Incident review                 | Vif Pilot Lead              | Timeline, root cause, action owner/date, regression test or runbook update    |

## Scorecard

Baseline and targets come from [`docs/maison-orme.md`](./maison-orme.md) section 6.1 and `PILOT_SCORECARD_METRICS` in `@vif/domain/pilot`. **Rehearsal value** is the seeded baseline replay from `pnpm test:pilot` (not a live pilot result). Real value is filled in during live weeks 1-2.

| Metric                  | Baseline | Pilot target | Rehearsal value (seed) | Rehearsal status | Real value (live) | Measurement                                  |
| ----------------------- | -------: | -----------: | ---------------------: | ---------------- | ----------------- | -------------------------------------------- |
| Covers per night        |      180 |            - |                    210 | recorded         |                   | Closed sessions (seed uses 36 service days)  |
| Check average           |   $68.00 |       $70.00 |                 $67.78 | missed           |                   | Net sales / covers                           |
| Turn time               |  105 min |       95 min |               95.2 min | missed           |                   | Session close - open                         |
| Turns per night         |      2.2 |          2.4 |                      - | not measured     |                   | Sessions / tables in service                 |
| RevPASH                 |   $26.60 |       $29.00 |                      - | not measured     |                   | Net revenue / (seats x open hours)           |
| No-show rate            |      12% |           7% |                 12.4% | missed           |                   | No-shows / expected reservations             |
| Wait quote error        |  +/-20 min |    +/-10 min |                      - | not measured     |                   | Actual - quoted midpoint                    |
| Waitlist conversion     |      18% |          24% |                 18.0% | missed           |                   | Seated / waitlist entries                    |
| Check close time        |   11 min |        8 min |                      - | not measured     |                   | Bill requested to paid                       |
| 86 propagation          |   15 min |        2 min |                      - | not measured     |                   | 86 entered to all channels                   |
| Split bill time         |    6 min |        3 min |                      - | not measured     |                   | Split start to all paid                      |
| Online booking share    |       0% |          40% |                 16.9% | missed           |                   | Web reservations / all                       |
| Guest profiles          |        0 |        1,200 |                  1,200 | met              |                   | Guest table                                  |
| Food cost               |      31% |        29.5% |                      - | not measured     |                   | Cost / net food sales                        |
| Prime cost              |      65% |          62% |                      - | not measured     |                   | (Labor + food) / net sales                   |
| Staff adoption          |        - |          80% |                      - | not measured     |                   | Weekly active staff / scheduled              |
| Guest rating            |        - |        4.5/5 |                      - | not measured     |                   | Post-visit 2-question survey                 |

**Rehearsal scorecard notes:** The seeded six-week baseline is pre-Vif data, so missed targets are expected and do not block software readiness; they prove the evaluator flags gaps. Reports v2 integration separately verifies the seed's six-week report values (including turn 95.2 min, no-show 12.4%, waitlist 18.0%, and RevPASH over 22,800 seat-hours). Real values must be measured from live services; metrics without seed instrumentation (`not measured` above) are collected from live reports, logs, and staff/guest surveys.

## Week 1 mid-pilot review

**Exit criteria (STEP-037):** 5 services completed, zero lost orders, P0/P1 triaged within SLA, staff adoption tracked, mid-pilot report written.

| Check                                                      | Evidence source                          | Rehearsal status | Real status |
| ---------------------------------------------------------- | ---------------------------------------- | ---------------- | ----------- |
| 5 live services completed                                  | Service log                              | PENDING real     | [ ]         |
| Zero lost orders                                           | Order/KDS reconciliation + incidents     | PENDING real     | [ ]         |
| P0/P1 triaged within SLA (P0 5 min, P1 15 min)             | Incident log + on-call timestamps        | PENDING real     | [ ]         |
| Staff adoption tracked (weekly active / scheduled)         | Scheduling + login/usage report          | PENDING real     | [ ]         |
| Mid-pilot report written                                   | Template below                           | PENDING real     | [ ]         |

**Mid-pilot report template:**

```text
Week 1 mid-pilot report (Maison Orme)
Period: 2027-03-23 .. 2027-03-28
Services completed: __ / 5
Lost orders: __ (target 0)
Incidents: P0 __ | P1 __ | P2 __ (all triaged with owner/date? yes/no)
Reconciliation variance per service: $__ (target <= $0.01)
Staff adoption: __% (target >= 80% by week 2)
Feedback themes (host/servers/kitchen/owner):
Fixes shipped this week:
Open blockers / go-no-go for week 2:
Owner sign-off: Élise Bouchard ____  Vif Pilot Lead ____  Date ____
```

## Week 2 evaluation

**Exit criteria (STEP-038):** 10 services completed, acceptance metrics measured, reconciliation within tolerance, evaluation report delivered, scale recommendation drafted.

**Evaluation report template:**

```text
Pilot evaluation report (Maison Orme)
Period: 2027-03-23 .. 2027-04-04 (10 services)
Acceptance scorecard: attach completed Scorecard table (baseline / target / real / delta / evidence)
Gate B checklist: attach completed Gate B table (all items with evidence links)
Reconciliation: services within $0.01 __ / 10; variances explained:
Incidents: total __, P0 __, P1 __, P2 __; unresolved P0/P1: __
Staff adoption: __% | Guest rating: __ / 5 | Staff NPS: __ | Guest NPS: __
Cost per service / support cost:
What worked / what failed / top 5 fixes:
Scale recommendation draft: GO / CONDITIONAL / HOLD (see docs/scale-decision.md)
Sign-off: Élise Bouchard ____  Camille Tremblay ____  Vif Pilot Lead ____  Date ____
```

## Gate B

Gate B item definitions live in `PILOT_GATES` (`@vif/domain/pilot`) and match [`docs/acceptance-tests.md`](./acceptance-tests.md) section 18. Real evidence is **pending live services**; software-side rehearsals already exist for several items.

| Item ID                 | Gate B criterion                                             | Evidence source / rehearsal status                                          | Real status |
| ----------------------- | ------------------------------------------------------------ | --------------------------------------------------------------------------- | ----------- |
| live_services           | 10 live services (5 consecutive with zero lost orders)      | Service log; chaos duplicate-order/idempotency tests passed                  | [ ] PENDING |
| order_to_kds            | Order-to-KDS p95 < 2 s on LAN                                | `pnpm test:perf` (order) passes; production measurement pending              | [ ] PENDING |
| wan_outage              | 30-minute WAN outage passed in production                    | Chaos `wan-outage` passes locally; production drill pending                  | [ ] PENDING |
| reconciliation          | Reconciliation within $0.01 per service                      | Rehearsal seed `$0.00` variance; real service reconciliation pending         | [ ] PENDING |
| wait_estimate           | Wait estimate within +/-10 min for >=80% of parties          | Reports waitlist metrics exist; live sample pending                          | [ ] PENDING |
| propagation_86          | 86 propagation < 2 min                                       | Board86 propagation/realtime tests pass; live 86 measurement pending         | [ ] PENDING |
| split_bill              | Split bill < 3 min for 8-top (usability)                     | Split checks tests pass; live usability measurement pending                  | [ ] PENDING |
| staff_adoption          | Staff adoption >= 80%                                        | Usage/scheduling report; live survey pending                                 | [ ] PENDING |
| guest_rating            | Guest rating >= 4.5/5                                        | Post-visit survey; pending                                                   | [ ] PENDING |
| no_show_double_seating  | Zero no-show-related double-seating incidents                | Reservation/floor tests; live service log pending                            | [ ] PENDING |
| french_ui               | French UI critical paths complete; native review passed     | `docs/french-audit.md` PASS; native review sign-off pending real pilot       | [ ] PENDING |
| privacy_security        | PIA signed; security review complete; no unresolved high findings | `docs/pia.md` signed; security tests/scans pass; production review pending | [ ] PENDING |
| p0_incidents            | No P0 incidents unresolved                                   | Incident log; pending live services                                          | [ ] PENDING |

**Gate B status:** **PENDING real live services**. Gate B passes only when all 13 items are evidenced and signed; the scale recommendation remains conditional until then.

## Templates

- **Daily standup:** date, services/covers, lost orders, P0/P1/P2 open, sync/payment/KDS/hub health, P2 owners/dates, staff feedback, today's 86/menu notes, decisions.
- **Staff feedback capture:** role, surface, observation, disposition (`addressed` / `accepted` / `open` with owner+date), linked runbook/backlog item.
- **Guest survey (2 questions):** overall experience 1-5; would you recommend Vif-assisted service? Add optional comment; do not collect card data or unnecessary PII.
- **Incident review (within 24 h for P0/P1):** timeline in ET, severity, guest/legal impact, root cause, detection, response, action items with owner/date, regression test or runbook update.

## Related

- [Shadow services and Gate A rehearsal](./shadow-services.md)
- [Go-live runbook and checklist](./go-live.md)
- [Scale decision and 90-day roadmap](./scale-decision.md)
- [Post-MVP backlog](./post-mvp-backlog.md)
- [Observability and support tooling](./observability.md)
- [Reliability and chaos](./reliability.md)
- [Acceptance tests](./acceptance-tests.md)
- [Maison Orme baseline and targets](./maison-orme.md)
