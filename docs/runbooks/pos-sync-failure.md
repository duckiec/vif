# RB-07 - Lightspeed POS sync failure

**Owner:** Manager on duty (primary); accountant (reconciliation); Vif engineering on-call (integration).
**Escalation:** P1 pilot lead & engineering on-call for sync failure/outage; P0 owner/engineering for legal-bill/fiscal risk or certified POS unavailability.
**Last tested:** 2027-01-01 tabletop exercise.

## Trigger

Lightspeed connection status disconnected/warning/reauth required, failed or DLQ integration jobs, menu/table/order/check/sales sync errors, unmatched item/mapping failures, sales reconciliation variance > $0.01, or webhook/API failure between Vif and the certified POS.

## Symptoms

- Manager `/settings` Lightspeed panel shows state warning/reauth/disconnected, error rows, pending/failed/DLQ jobs, missing table/menu mappings, stale last sync, or reconciliation discrepancies.
- Orders/checks in Vif are not visible in Lightspeed; legal bills are not produced for closed checks; menu availability/POS pricing differs from Vif; certification/fiscal boundary at risk if staff rely on Vif instead of certified POS.

## Steps

1. **Confirm certified POS remains usable:** verify Lightspeed Restaurant K-Series (or secondary Auphan/Maitre'D) is logged in and can open checks/issue legal bills directly. Tell staff that **the certified POS/SRS issues legal bills**; Vif receipts are non-fiscal only.
2. **Inspect integration status:** open `/settings` Lightspeed panel; check connection state, token expiry/reauth, last sync, pending/processing/failed/dlq counts, error rows, mappings and sales reconciliation. Check `/observability` API/sync/hub health for broader outage.
3. **Recover connection safely:** if reauth required, manager reconnects with the provisioned credential (sandbox during pilot; live credential process at go-live); if transient, use **Sync/Retry** for failed/DLQ jobs and confirm one retry only; verify webhooks/network if cloud or WAN issue ([RB-03](./wan-outage.md)).
4. **Fix mapping/data errors:** resolve unmatched menu items/tables/mappings; for invalid/rejected payloads inspect error code, correct mapping/menu data and retry; do not mass-delete jobs or duplicate entities. If menu sync cannot be restored before service, use certified POS menu/availability for legal-bill/order flow.
5. **Preserve legal-bill flow during outage:** keep Vif for floor/ordering/KDS where useful, but open/close checks that need a legal bill in the certified POS and take payment through Moneris/certified POS ([RB-06](./payment-terminal-failure.md), [RB-17](./certified-pos-fallback.md)). Log affected tables/checks/time; avoid duplicate orders between systems.
6. **Reconcile after recovery:** confirm last sync, completed jobs, and no remaining DLQ; run sales reconciliation and compare Vif vs Lightspeed vs Moneris within $0.01; record unmatched items/discrepancies and manual check numbers; correct via manager/accountant with audit trail.
7. **Verify webhooks/security:** confirm valid webhook processing/dedupe and no signature errors; if webhook secret/credential rotation is needed, coordinate with engineering (never post secrets).
8. **Escalate/document:** record failure start, affected jobs/tables/checks, fallback period, recovery time, reconciliation outcome and any manual legal bills.

## Owner

- **Manager on duty:** first response, reconnect/retry/mapping decisions, staff communication, fallback execution.
- **Accountant:** sales/check reconciliation and variance review.
- **Vif engineering on-call:** integration tokens, webhooks, DLQ/payload failures, sandbox/contract fake vs live readiness.
- **Owner Élise Bouchard:** approves any legal/accounting decision or extended POS fallback.

## Escalation

- **P1** during service for Lightspeed disconnected/warning/reauth, failed/DLQ sync, menu/table mapping outage, or reconciliation failure: pilot lead `514-555-0101`, engineering on-call `514-555-0102`; attach job IDs/error codes/timestamps/trace.
- **P0** if certified POS itself is unavailable, legal bills/WEB-SRM cannot be issued, checks/payments may be lost or duplicated, or sync failure affects data integrity: call engineering backup `514-555-0103` after 5 min, owner `514-555-0110`; switch to certified POS/paper flow and preserve evidence.
- Do not contact vendor support directly with credentials; pilot lead/engineering coordinates vendor escalation.

## Rollback

If Lightspeed sync cannot be restored safely during service, roll the affected flow to the **certified POS fallback** ([RB-17](./certified-pos-fallback.md)): certified POS issues legal bills and handles WEB-SRM; Vif stays read-only or non-fiscal for affected checks. After fix, drain/retry idempotently, resolve discrepancies and duplicates, reconcile within $0.01, and only then return to Vif/Lightspeed integrated flow. Never present a Vif receipt as a legal bill.

## Evidence and review

- Integration status before/after, job IDs/errors, reauth/retry actions, legal-bill/check fallback log, reconciliation totals/variance, webhook/audit evidence.
- Review Lightspeed connection/token/mappings at open checklist; update runbook after incidents; verify integration tests (`pnpm test:db -- lightspeed`, chaos/reconciliation as applicable).
- Related: [`docs/lightspeed.md`](../lightspeed.md), [RB-02 close](./close-service.md), [RB-17 certified POS fallback](./certified-pos-fallback.md).
