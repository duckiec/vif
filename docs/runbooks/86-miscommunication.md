# RB-12 - 86 miscommunication

**Owner:** Marc-Antoine Roy, chef / kitchen lead (primary); manager on duty (POS/manual cross-check); servers/host (communication).
**Escalation:** P1 pilot lead & engineering on-call for propagation failure >2 min/multi-channel mismatch; P0 for allergen/safety incident.
**Last tested:** 2027-01-01 tabletop exercise.

## Trigger

Kitchen runs out of an item/ingredient, or staff/guest find a mismatch between kitchen availability and Vif board, QR menu, ordering, KDS, and certified POS; an 86 mark/restore failed to propagate or was applied to the wrong item/scope.

## Symptoms

- Server/host offers an unavailable dish or guest orders an item kitchen cannot make; `/86` board propagation shows POS pending/failed/red; KDS/ordering/QR still shows item; POS still sells 86 item or vice versa; ingredient-level 86 not reflected on dependent items; item restored too early.

## Steps

1. **Confirm kitchen truth:** chef/kitchen lead confirms item/ingredient status and whether the issue is item-level (`Article`) or ingredient-level (`Ingrédient`), reason preset (`ingrédient manquant`, `rupture`, `qualité`, `autre`), and affected menu items.
2. **Mark 86 immediately:** authorized staff/manager opens `/86` board, searches item, opens mark sheet, selects correct scope/reason, reviews affected items, adds optional note, confirms. Verify active 86 strip on KDS and blocked ordering/QR/menu immediately.
3. **Check propagation:** inspect active propagation panel for Cuisine/Commandes/Menu QR/POS/Livraison; if POS pending/failed, use **Réessayer** and check Lightspeed connection; if POS still failed, update availability manually in certified POS and notify servers/QR host to prevent orders. Do not re-enable Vif channels until resolved.
4. **Correct mistakes:** if wrong item/scope marked, restore it on `/86` with note, confirm QR/KDS/ordering/Pos; if an order was attempted/fired for 86 item, stop/prevent preparation, substitute/void before fire or manager-approved void with reason (see check workflow); no duplicate/partial orders.
5. **Communicate floor:** host/servers announce active 86 list at line-up/pre-shift and update when changed; note specials/patio/brunch differences; confirm allergen-sensitive items handled per [RB-13](./allergen-incident.md) if guest safety involved.
6. **Ingredient-level check:** for ingredient 86 confirm all dependent menu items are hidden/blocked and POS reflects it; if recipe/ingredient mapping looks wrong escalate; do not guess with allergen/recipe data.
7. **Recover/restore:** when item available, chef confirms and authorized role restores on `/86` (note optional); verify QR/KDS/ordering/POS re-enabled and propagation done; document time/reason.
8. **Escalate and log:** if propagation failed >2 min during service, POS sync unavailable, or channels disagree after retry, gather screenshot/time/item IDs and escalate.

## Owner

- **Chef / kitchen lead:** authoritative availability, ingredient/quality decision, kitchen confirmation.
- **Manager on duty:** POS/manual updates, retries, override/guest recovery, escalation.
- **Servers/host:** communicate 86s, block orders, handle guest alternatives.
- **Vif engineering on-call:** propagation/POS sync/ingredient mapping defects.

## Escalation

- **P1** for 86 propagation failure >2 min, POS channel mismatch, or multiple channels disagreeing during service: pilot lead `514-555-0101`, engineering on-call `514-555-0102`; include item/ingredient, scope, time, propagation status, trace/log bundle.
- **P0** if an allergen/ingredient safety issue or guest exposure occurred -> [RB-13](./allergen-incident.md) immediately (emergency services first if symptoms); also owner `514-555-0110`.
- If POS sync failure broader than 86 -> [RB-07](./pos-sync-failure.md).

## Rollback

Restore incorrect 86s only after kitchen confirmation; verify all channels re-enable and offer item again without stale blocks. If POS propagation cannot be verified, keep the certified POS as authoritative for availability and update it manually; Vif channels should reflect kitchen truth. If an item was wrongly served/ordered during mismatch, manager/chef handle guest recovery and record incident. If the broader system cannot be trusted, fall back per [RB-17](./certified-pos-fallback.md). Never delete 86 history/audit rows; use restore with note.

## Evidence and review

- 86 batch/item/ingredient IDs, times/reasons, propagation status/retry, POS state, affected orders/guests, screenshots (no PII), incident log.
- Review 86 propagation target <2 min at service close; update recipe/ingredient mapping tests if defect; verify `pnpm test -- 86`/board86 integration as appropriate.
- Related: [RB-07 POS sync failure](./pos-sync-failure.md), [RB-13 allergen incident](./allergen-incident.md), [`docs/lightspeed.md`](../lightspeed.md).
