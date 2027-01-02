# Scale decision and 90-day roadmap (STEP-039)

**Status:** **CONDITIONAL_HOLD** (2027-01-01) - real Gate B evidence is required before scaling to 3-5 venues or approving SRS certification spend.
**Step:** `STEP-039 - Scale decision and roadmap`.
**Decision ID:** `PILOT_SCALE_DECISION.id = "CONDITIONAL_HOLD"` (`@vif/domain/pilot`).

> **Rehearsal vs production:** This memo is a readiness recommendation based on completed software gates, the 2027-01-01 tabletop exercise, and rehearsal evidence. The real Gate B pilot at Maison Orme has not run yet, so expansion and certification spend remain on hold until real evidence is attached and signed.

## Decision

**Conditional hold on scale and SRS certification spend.**

> Software readiness and rehearsal evidence pass; expansion to 3-5 venues and SRS certification spend remain on hold until real Gate B live-pilot evidence passes.

Conditions that must be true before revisiting scale:

- Real Gate A shadow services signed at Maison Orme.
- 10 live services with zero lost orders and reconciliation within **$0.01**.
- Gate B targets measured: no-show **<= 7%**, turn **<= 95 min**, wait quote error **<= 10 min**, staff adoption **>= 80%**, guest rating **>= 4.5/5**.
- PIA/security review complete with no unresolved high findings.
- Pricing and support cost validated against real pilot data.

**Not a go decision:** no expansion budget is released and no SRS certification contract is signed under this decision. The 90-day roadmap below prepares evidence for a real Gate C decision.

## Evidence

| Area                  | Evidence (2027-01-01)                                                                                                                                   | Status                    |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| Software MVP          | `STEP-001` through `STEP-034` complete; tests/lint/typecheck/build/security/accessibility/performance/reliability/runbook gates pass                    | Verified                  |
| Pilot runbooks        | 17 runbooks (RB-01..RB-17), on-call contacts/hours, printable quick card, tabletop **PASS** 2027-01-01                                                  | Verified (rehearsal)      |
| Shadow services       | 3 rehearsal services SH-01/02/03: 675 checks, `$51,902.95` matched Vif/payments/fiscal, `$0.00` variance; Gate A rehearsal 5/5                              | **Rehearsal** - real pending |
| Go-live readiness     | `docs/go-live.md` checklist GL-01..GL-12, deploy/health path, `pilot-smoke`, rollback plan RB-17                                                          | Ready - real execution pending |
| Evaluation pipeline   | `docs/pilot-review.md` scorecard baseline/target evaluator, Gate B table, report templates                                                               | Ready - real live data pending |
| Rehearsal scorecard   | Seed baseline replay (check avg `$67.78` vs `$70`, turn `95.2` vs `95`, no-show `12.4%` vs `7%`); baseline replay only, not live outcome                    | Rehearsal only            |
| Real Gate B           | 10 live services, production WAN drill, wait estimate, 86 timing, split bill, adoption, guest rating, native French review, production security review   | **PENDING real pilot**    |

The rehearsal scorecard intentionally shows misses because it replays the pre-Vif baseline seed; this proves the scorecard detects gaps rather than claiming pilot success.

## 90-day roadmap

| ID  | Window    | Milestone                                              | Owner                                | Exit criteria                                                               |
| --- | --------- | ------------------------------------------------------ | ------------------------------------ | --------------------------------------------------------------------------- |
| R1  | Days 1-14 | Run real shadow services and Gate A sign-off           | Vif Pilot Lead + Élise Bouchard      | 3 real shadow services reconciled within $0.01; signed go/no-go             |
| R2  | Days 15-28 | Run 10 live services and collect Gate B evidence      | Vif Pilot Lead + Camille Tremblay    | 10 live services, zero lost orders, metrics measured, evaluation report    |
| R3  | Days 29-45 | Pilot evaluation and pricing validation              | Vif Pilot Lead + Diane Pelletier     | Unit economics validated; support cost per service measured                  |
| R4  | Days 46-60 | SRS certification scope and Quebec counsel review    | Vif Engineering On-Call + Vif Pilot Lead | Certification plan and budget approved; security review closed          |
| R5  | Days 61-90 | Scale decision, hiring plan, and 3-5 venue rollout readiness | Vif Pilot Lead + Élise Bouchard      | Gate C decision memo; budget and owners assigned                             |

## Budget and owners

Planning envelope only (**hypothesis, pending approval**): **CAD 65,500** for the 90-day conditional plan. Amounts are fictional pilot planning estimates, not committed spend, and SRS/venue work stays on hold until real Gate B passes.

| ID  | Item                                                   | Amount (CAD) | Owner            | Status           |
| --- | ------------------------------------------------------ | -----------: | ---------------- | ---------------- |
| B1  | SRS certification readiness and external assessment    |       35,000 | Vif Pilot Lead   | pending approval |
| B2  | On-site pilot support (shadow + first 3 live services) |       12,000 | Vif Pilot Lead   | pending approval |
| B3  | Hardware spares, mounts, and LTE backup                |        3,500 | Élise Bouchard   | pending approval |
| B4  | Second-venue onboarding readiness (contingent on Gate C) |     15,000 | Vif Pilot Lead   | contingent       |
|     | **Total planning envelope**                            |   **65,500** |                  | **pending approval** |

**Owners:** Vif Pilot Lead (pilot execution, scale memo), Élise Bouchard (owner/Privacy Officer, budget approval and guest/legal impact), Camille Tremblay (host champion, staff adoption), Marc-Antoine Roy (chef, kitchen/allergen readiness), Diane Pelletier (bookkeeper, unit economics/reconciliation), Vif Engineering On-Call (technical readiness, SRS/security).

## Risks

| ID    | Risk                                                                   | Mitigation                                                                     | Owner            |
| ----- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ---------------- |
| SR-01 | Real Gate B evidence does not pass (no-show, adoption, wait estimate)  | Run the full live pilot; hold scale and fix before expansion                   | Vif Pilot Lead   |
| SR-02 | SRS certification scope or cost grows                                  | Hybrid certified-POS path remains available; approval gated at Gate C          | Vif Pilot Lead   |
| SR-03 | Support cost per venue exceeds the pricing hypothesis                  | Measure support hours per service and validate pricing before 3-5 venues       | Élise Bouchard   |
| SR-04 | Staff adoption below 80%                                               | Champion program, French UI, on-site support, and weekly feedback loop        | Camille Tremblay |
| SR-05 | Data residency, privacy, or security finding blocks scale              | Close PIA/security review findings before Gate B                               | Élise Bouchard   |

## Approval

**Rehearsal recommendation (2027-01-01):** recorded for planning only; not a real Gate C approval.

- [x] Decision documented with evidence and explicit rehearsal/production boundary.
- [x] Next 90-day plan drafted with owners and exit criteria.
- [x] Budget hypothesis and owners assigned (pending approval).
- [x] Risks updated.
- [ ] Real Gate B passed and real approval signed by Élise Bouchard, Camille Tremblay, Marc-Antoine Roy, Diane Pelletier, and Vif Pilot Lead (pending live pilot).

**Real Gate C sign-off (pending):**

| Role                    | Name             | Decision (GO / CONDITIONAL / HOLD) | Signature | Date |
| ----------------------- | ---------------- | ---------------------------------- | --------- | ---- |
| Owner / Privacy Officer | Élise Bouchard   | PENDING                            |           |      |
| Host / pilot champion   | Camille Tremblay | PENDING                            |           |      |
| Chef                    | Marc-Antoine Roy | PENDING                            |           |      |
| Bookkeeper              | Diane Pelletier  | PENDING                            |           |      |
| Vif Pilot Lead          | Vif Pilot Lead   | PENDING                            |           |      |

## Related

- [Shadow services and Gate A rehearsal](./shadow-services.md)
- [Go-live runbook and checklist](./go-live.md)
- [Pilot review and evaluation](./pilot-review.md)
- [Post-MVP backlog](./post-mvp-backlog.md)
- [Acceptance tests](./acceptance-tests.md)
