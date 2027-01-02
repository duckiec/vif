# Post-MVP backlog grooming (STEP-040)

**Status:** **DONE** (2027-01-01) - prioritized backlog and first post-MVP step defined from pilot rehearsal learnings and the MVP scope boundaries.
**Step:** `STEP-040 - Post-MVP backlog grooming`.
**Verification:** `pnpm test:pilot` (contract + coverage audit), `pnpm test -- pilot`, and smoke contracts (`tests/smoke.test.ts`).

> **Note:** The pilot real-world learnings will be appended after live weeks 1-2. This backlog already honors the locked MVP "Out" list and the no-AI-in-critical-path constraint from [`PLAN.md`](../PLAN.md) section 1.4.

## Prioritization method

- **Impact** 1-5 (guest value, revenue/margin, retention, risk reduction).
- **Effort** 1-5 (design + build + test + rollout; 5 is multi-quarter/regulatory).
- **Priority score** = `impact x 2 - effort` (higher first; `@vif/domain/pilot` `scorePostMvpItem`).
- Ties sort by ID; eligibility also respects the Gate C scale decision and dependencies. Native SRS has high impact but is gated on real Gate B/C evidence and budget approval, so the first post-MVP step is **PM-01** (highest score and dependencies already exist).
- Categories cover the STEP-040 scope: Inventory, Delivery, Loyalty, AI, Native SRS, Multi-location, Enterprise features, plus Operations.

## Backlog

| Rank | ID    | Category           | Item                                                               | Impact | Effort | Score | Dependencies                                                                 | Notes                                                                                       |
| ---: | ----- | ------------------ | ------------------------------------------------------------------ | -----: | -----: | ----: | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
|    1 | PM-01 | Inventory          | Inventory counts, par levels, and recipe-level depletion           |      5 |      3 |     7 | Menu costing (`menu_item.cost_cents`), ingredient recipes (`menu_item_ingredient`) | **First post-MVP step.** Weekly count, theoretical vs actual variance, par alerts.          |
|    2 | PM-06 | Native SRS         | Native Quebec SRS certification and own fiscal billing            |      5 |      5 |     5 | Gate C approval, SRS certification budget B1, external certification partner | High impact but gated on real pilot scale decision and budget; hybrid POS fallback remains. |
|    3 | PM-02 | Inventory          | Supplier ordering and invoice capture                              |      4 |      4 |     4 | PM-01, supplier master data                                                   | Purchase orders from par levels, receiving, invoice variance.                               |
|    4 | PM-07 | Multi-location     | Multi-location rollup and central menu/86 controls                 |      4 |      5 |     3 | Gate C approval, Native SRS decision or certified POS abstraction             | Shared guest identity, central menu publishing, per-venue 86 and rollup reporting.          |
|    5 | PM-03 | Loyalty            | Loyalty tiers, guest points, and gift cards                        |      3 |      4 |     2 | Guest profiles (existing), fiscal review for gift-card liability, certified POS | Points/tiers first; gift cards require fiscal/legal review.                                |
|    6 | PM-04 | Delivery           | Delivery marketplace integration                                   |      3 |      4 |     2 | Delivery channel enablement, 86 propagation delivery channel, certified POS bridge | Marketplace orders, 86 propagation, and reconciliation via certified POS.                  |
|    7 | PM-05 | AI                 | AI copilot for prep lists and service insights (never critical path) |      3 |      4 |     2 | Post-pilot data volume, privacy review (no guest PII in prompts)              | Advisory only; no AI in ordering, payment, or fiscal critical path.                         |
|    8 | PM-08 | Enterprise features | Enterprise SSO/SAML, custom roles, webhooks, and audit export     |      3 |      4 |     2 | Security review, multi-location tenant model                                  | For multi-venue groups and franchisors.                                                    |
|    9 | PM-09 | Operations         | Payroll/scheduling and labor actuals                               |      3 |      4 |     2 | Labor data model, prime-cost reporting                                        | Schedule vs actual hours and labor cost feeding prime cost.                                 |
|   10 | PM-10 | Operations         | Two-way waitlist SMS and reservation deposits                      |      2 |      2 |     2 | Notification pipeline (existing), payment provider tokenization               | Low-effort guest-experience follow-on after pilot.                                          |

**Priority order:** `PM-01 (7) > PM-06 (5) > PM-02 (4) > PM-07 (3) > PM-03/04/05/08/09/10 (2)`.

## Dependencies

- **Menu costing + ingredient recipes (existing)** -> **PM-01** Inventory counts/depletion -> **PM-02** Supplier ordering/invoice capture.
- **Gate C / real Gate B evidence + budget B1** -> **PM-06** Native SRS certification -> (with certified POS abstraction) **PM-07** Multi-location rollup.
- **Guest profiles (existing) + fiscal review + certified POS** -> **PM-03** Loyalty/gift cards.
- **Delivery channel + 86 propagation delivery + certified POS bridge** -> **PM-04** Delivery marketplace.
- **Post-pilot data volume + privacy review** -> **PM-05** AI copilot (advisory, non-critical path).
- **Security review + multi-location tenant model** -> **PM-08** Enterprise features.
- **Labor data model + prime-cost reporting** -> **PM-09** Payroll/scheduling.
- **Notification pipeline (existing) + payment tokenization** -> **PM-10** Two-way waitlist SMS/deposits.

All items remain out of MVP until a post-pilot planning decision records approval in the `PLAN.md` decision log; the scale decision in [`docs/scale-decision.md`](./scale-decision.md) is currently **CONDITIONAL_HOLD** pending real Gate B.

## First post-MVP step

**PM-01 - Inventory counts, par levels, and recipe-level depletion** (`POST_MVP_FIRST_STEP` in `@vif/domain/pilot`)

- **Objective:** Give managers a weekly count and par-level view that subtracts theoretical usage from sales using existing ingredient recipes.
- **Scope:** count sheets by storage area; theoretical vs actual variance; par-level alerts; manager-approved count audit and RBAC.
- **Acceptance criteria:**
  - Counts reconcile to the cent against seeded recipes.
  - Variance report matches theoretical usage from sales.
  - Manager-only count approval with audit event.
  - Accessible 390 px manager UI and FR/EN copy parity.
- **Estimate:** 2 weeks.
- **Owner:** Vif Pilot Lead.
- **Dependencies:** Menu costing, ingredient recipes, post-pilot Gate C decision.

## Plan update

- `PLAN.md` now records `STEP-035`..`STEP-039` as `REHEARSAL` (readiness package + rehearsal evidence; real pilot sign-off pending) and `STEP-040` as `DONE` (backlog prioritized, dependencies mapped, first post-MVP step PM-01 defined).
- `PLAN.md` decision log records this bundle, the rehearsal-vs-production boundary, and PM-01 as the first post-MVP step to pick up after real pilot results are reviewed.
- Next action after the real pilot: update `docs/pilot-review.md` with live results, re-run Gate B/C, then refine scores with real feedback before starting PM-01.

## Related

- [Shadow services and Gate A rehearsal](./shadow-services.md)
- [Go-live runbook and checklist](./go-live.md)
- [Pilot review and evaluation](./pilot-review.md)
- [Scale decision and 90-day roadmap](./scale-decision.md)
- [Acceptance tests](./acceptance-tests.md)
- [PLAN.md](../PLAN.md)
