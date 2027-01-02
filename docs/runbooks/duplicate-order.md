# RB-08 - Duplicate order

**Owner:** Server / manager on duty (primary); Marc-Antoine Roy, chef (KDS/kitchen); Vif engineering on-call (systemic duplicates).
**Escalation:** P1 pilot lead & engineering on-call for repeated/systemic duplicate orders; P0 owner/engineering for double charge, guest impact, or data integrity risk.
**Last tested:** 2027-01-01 tabletop exercise; chaos drill AT-CHAOS-05 (`pnpm test:chaos -- duplicate-order`).

## Trigger

Staff see the same ticket/order/check twice in KDS or screens; a retry after a timeout/offline replay appears to resend; sync conflict/duplicate notice; guest receives duplicate dish or check; audit shows repeated `order.sent`.

## Symptoms

- Duplicate KDS tickets/items or repeated order sends; duplicate check/order for the same table session; same dishes fired twice; duplicate `order.sent`/`sync_outbox` rows; offline replay or network timeout occurred just before; sync conflict panel shows duplicate/conflict.
- Check/payment may later be duplicated if duplicate check/order is charged.

## Steps

1. **Stop retries and freeze:** do not tap Send again or create a new order; tell expo/kitchen to pause duplicate item preparation; note table/session/order/check IDs, idempotency keys, timestamps, trace ID, and what staff see on each device.
2. **Identify the authoritative record:** compare order/check/order_send/order_item/KDS tickets; normally the first committed order/send is authoritative and retries with the same idempotency key are duplicates. Check `sync_outbox`/conflicts and hub outbox if offline; determine whether duplicate is only a UI stale cache, a duplicate KDS ticket, or a separate order/check.
3. **Stop duplicate kitchen work:** if duplicate ticket/items were fired, tell kitchen not to prepare the duplicate; bump/void duplicate KDS ticket/items with manager approval/reason per check workflow; never delete audit/history; if duplicate order/check exists, merge/void with manager approval and record reason/audit.
4. **Check payments:** if the duplicate order/check has a payment/intent, verify via readback ([RB-09](./payment-stuck-unknown.md)); refund/void duplicate with manager approval/reason through Moneris/certified POS if double charged; do not charge both checks.
5. **Resolve sync conflict/queue:** retry only using the same idempotency key; manager resolves conflict in sync panel with note (`keep_remote`/`dismissed` per policy); avoid generating new keys for the same logical action; preserve local/remote values.
6. **Reconcile and verify:** confirm final state is one authoritative order/check/KDS ticket/items (no duplicate tickets/items), kitchen knows what to prepare, guest communication handled if delay/extra dish.
7. **Escalate if systemic:** if multiple duplicates appeared spontaneously without retries, offline replay produced duplicates, or cloud/KDS/check data disagree, preserve logs/bundle/hub data and escalate P1/P0.
8. **Document:** record root cause (retry/offline/UI/race), affected tables/orders/checks, corrective actions, manager approval IDs, and add regression/evidence.

## Owner

- **Server:** stops retry, informs manager/expo, preserves check/ticket IDs.
- **Manager on duty:** identifies authoritative order, approves voids/refunds/conflict resolution, guest communication.
- **Chef/kitchen lead:** prevents duplicate prep, confirms tickets/items.
- **Vif engineering on-call:** investigates systemic duplicates/atomicity/idempotency bugs.

## Escalation

- **P1** for repeated or systemic duplicate orders, sync/queue duplication, or multiple tables affected: pilot lead `514-555-0101`, engineering on-call `514-555-0102`; include order/send/KDS/trace IDs and timestamps.
- **P0** for double charge/guest impact, lost/duplicate payment or check with financial risk, or data integrity uncertainty across venues: call engineering backup `514-555-0103` after 5 min, owner `514-555-0110`; use [RB-17](./certified-pos-fallback.md) if needed.
- Never delete audit/order rows to hide a duplicate; preserve evidence.

## Rollback

If duplicate/order state cannot be reconciled with confidence, stop using the affected table in Vif and complete the check in the certified POS ([RB-17](./certified-pos-fallback.md)), preserving Vif data; reconcile payments and legal bills. If duplicate items already prepared/served, manager decides guest remedy and records it; kitchen/void adjustments follow approval policy. After fix, verify one order/check/ticket/payment and document.

## Evidence and review

- Incident log with order/check/send/ticket IDs, idempotency keys, trace ID, before/after screenshots, manager approvals/voids/refunds, sync conflict resolution, final reconciliation.
- Verify with `pnpm test:chaos -- duplicate-order`; add a regression test for any new duplication cause; review at post-incident.
- Related: [RB-09 payment stuck/unknown](./payment-stuck-unknown.md), [RB-02 close](./close-service.md), [RB-03 WAN outage](./wan-outage.md).
