# RB-02 - Close service and reconcile

**Owner:** Manager on duty (primary); accountant (reconciliation backup); Marc-Antoine Roy (kitchen/86 close).
**Escalation:** P1 to Vif pilot lead for variance/readback/sync failure; P0 to engineering on-call/owner for double charge, settlement loss, or data-integrity risk.
**Last tested:** 2027-01-01 tabletop exercise.

## Trigger

After the last guest check of dinner or brunch service, before staff leave, and after any fallback/outage service requiring reconciliation.

## Symptoms

- Open checks or tables, non-zero balances, stuck/pending payment intents, unmatched cash/card batch, card/terminal settlement readback failure, QuickBooks export error, Lightspeed sales discrepancy, pending/failed/DLQ sync outbox, unresolved 86 items, or an open incident log.
- Manager/accountant cannot explain a variance or a payment shows approved at terminal but unpaid in Vif.

## Steps

1. **Finish floor/checks:** host/server confirm every table is closed or cleaned; settle split/cash/terminal payments; resolve open checks; check payment sheet for waiting/timeout/unknown intents and use **Vérifier le statut** server readback before any action (never re-charge blindly; see [RB-09](./payment-stuck-unknown.md)).
2. **Moneris settlement and readback:** open `/settings` Payments/Moneris panel, run sync/readback for the business date, compare terminal batch vs Vif card payments/tips/refunds; investigate any variance greater than **$0.01** or missing payment. Confirm certified POS has the legal bills and payment records; Vif is non-fiscal.
3. **Lightspeed/POS reconciliation:** in `/settings` Lightspeed panel confirm last sync current, review reconciliation status/discrepancies, retry failed/DLQ jobs if safe, and resolve unmatched checks/menu items before closing. If POS sync is failing, follow [RB-07](./pos-sync-failure.md) and reconcile from certified POS reports.
4. **Daily close:** open `/close`, confirm daily summary matches reports and payment totals, enter counted cash and card batch readback, enter required variance explanation (3+ chars) for non-zero variance, close service day, verify immutable snapshot/hash, and trigger/retry QuickBooks daily export. Accountant/owner reviews the snapshot; reopen only with owner + manager PIN approval if needed.
5. **Sync and hub health:** verify `/observability` and hub `/health` show sync online with pending/failed/DLQ 0 and no open conflicts; if cloud is reachable, flush/retry sync and resolve conflicts; if WAN/hub is down keep data intact and record the outage (follow [RB-03](./wan-outage.md)/[RB-04](./hub-restart.md)).
6. **Kitchen/KDS/86:** confirm KDS has no un-bumped fired tickets/late traps; review active 86 list for next service and restore items confirmed available; clear printer alerts and note any print retries/duplicates.
7. **Record and hand off:** save/export closing summary (daily close, settlement reconciliation, QuickBooks), record incidents/variance explanations/fallback period, complete daily incident/metrics note, and confirm tomorrow's open checklist items (supplies, terminals, printers, reservations).
8. **Post-close verification:** check no failed audit/payment jobs, no leftover test/duplicate orders, and that the closing snapshot/export is stored per retention policy.

## Owner

- **Manager on duty:** closes checks/service day, approves variance explanation, signs closing log.
- **Accountant:** backup for cash/card/settlement/QuickBooks reconciliation and daily close review.
- **Marc-Antoine Roy (chef / kitchen lead):** KDS/86 close and kitchen equipment/handoff.
- **Owner Élise Bouchard:** approves reopen, major variance, refund/void or fallback reconciliation.

## Escalation

- Settlement readback, QuickBooks/Daily close, or variance **> $0.01** unresolved: P1 to Vif pilot lead (`514-555-0101`) and engineering on-call (`514-555-0102`) during service/close window; attach trace/check/payment IDs (no card data/PII).
- Suspected **double charge/guest impact** or lost payment/settlement/fiscal record: P0 phone engineering on-call and owner (`514-555-0110`); do not close/reopen repeatedly or delete records.
- Hub/sync failure preventing close: follow [RB-04](./hub-restart.md), escalate P1; if unrecovered, close legal/accounting in certified POS ([RB-17](./certified-pos-fallback.md)) and reconcile manually next morning.

## Rollback

- A closed service day can be reopened only by the **owner** with a single-use manager PIN approval and reason via `/close/reopen`; snapshot history is preserved and audited. Use only for a verified close error, never to hide a variance.
- If Vif close/reconciliation is unreliable, finish the legal/accounting close in the certified POS ([RB-17](./certified-pos-fallback.md)), mark the Vif day for manual reconciliation, preserve records, and correct next business day with owner/accountant approval.
- After script/retry failures, fix the cause and retry the same operation; never delete `sync_outbox`, `integration_job`, `payment_intent`, or audit rows.

## Evidence and review

- Daily close record/snapshot hash, cash/card reconciliation and variance explanation, Moneris settlement/readback, Lightspeed reconciliation, QuickBooks export status, sync/hub health, incident/fallback log.
- Review variances > $0.01 and every fallback at daily standup; update runbook/tests after any gap.
