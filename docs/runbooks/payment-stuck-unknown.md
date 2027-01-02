# RB-09 - Payment stuck or unknown

**Owner:** Server + manager on duty (primary); accountant (settlement reconciliation); Vif engineering on-call (intent/webhook investigation).
**Escalation:** P1 pilot lead for unresolved unknown payment; P0 engineering on-call + owner for double charge/guest charged or payment integrity risk.
**Last tested:** 2027-01-01 tabletop exercise; chaos drill AT-CHAOS-04 (`pnpm test:chaos -- terminal-failure`).

## Trigger

Payment sheet stays sent/waiting, returns timeout/unknown, or guest/terminal reports an approved payment while Vif shows no payment; webhook/readback delayed; check cannot close because balance remains; payment intent stuck.

## Symptoms

- Payment sheet `timeout`/`waiting`/`queued_offline`, `paymentId: null`, no approved `payment` row; intent status `sent`/`waiting`/`timeout`; terminal receipt shows approved/declined; Moneris/certified POS state differs; open check balance remains; guest waiting or asking if charged.
- Duplicate readback attempts or retries do not agree; `payment_failure_spike` alert may be firing.

## Steps

1. **Freeze the check:** do not create a second intent, do not retry with a new idempotency key, and do not ask the guest to tap/pay again until status is verified. Note check/table, amount/tip, terminal ID, intent ID/idempotency key, time, trace ID, and what the terminal/guest sees.
2. **Read back server/terminal status:** use payment sheet **Vérifier le statut** and inspect `/settings` Payments/Moneris panel (`payment_intent`, payments for check, terminal health); check terminal screen/printed slip and certified POS if used. Remember idempotent replays with the same key should return the original status.
3. **If terminal shows declined/failed/no approval:** cancel/reopen the payment sheet or start a fresh payment on another paired terminal/standalone/certified POS; record the original failed intent ID; never reuse card data or store it.
4. **If terminal shows approved but Vif has no payment:** wait briefly for webhook/readback and refresh; if still missing after timeout, manager verifies terminal approval/approval code and either records the standalone/manual payment reference once (within policy) or completes the payment/legal bill in the certified POS ([RB-17](./certified-pos-fallback.md)). Mark check paid exactly once; keep non-fiscal receipt wording in Vif; legal bill comes from certified POS/SRS.
5. **If duplicate charge is possible:** stop further attempts and escalate P0 immediately. Manager initiates refund/void through Moneris/certified POS provider path with reason and approval; record intent/payment/provider refs; inform guest and owner.
6. **If offline/WAN outage:** use standalone Moneris/certified POS per [RB-03](./wan-outage.md)/[RB-06](./payment-terminal-failure.md); record manual reference only after verifying no approval; keep data for reconciliation.
7. **Reconcile and close:** at service close compare Vif payments/intents vs Moneris settlement vs certified POS; resolve variance within $0.01; ensure no stuck intents/unmatched payments remain; retry webhook/readback if needed.
8. **Document:** incident log with check/intent/terminal/trace IDs, status before/after, manual/fallback action, guest resolution, manager approval; never include card data/PII.

## Owner

- **Server:** freezes check, calls manager, records IDs/status, communicates with guest.
- **Manager on duty:** verifies terminal/Vif state, decides fallback/manual/refund, guest resolution, approvals.
- **Accountant:** settlement/payment reconciliation at close.
- **Vif engineering on-call:** investigates intent/webhook/readback/API defects and provider integration.

## Escalation

- **P1** if payment unresolved >5 min during service, terminal/certified POS fallback required, or webhook/readback not reconciling: pilot lead `514-555-0101`, engineering on-call `514-555-0102`; provide IDs/times/trace (no card data).
- **P0** immediately for suspected/confirmed double charge, guest charged with no order/payment record, payments globally unusable, or data integrity risk: call engineering on-call (backup `514-555-0103` after 5 min) and owner `514-555-0110`; execute refund/guest remedy per manager/owner and preserve evidence.
- Vendor (Moneris/certified POS) escalation via pilot lead/engineering only.

## Rollback

Never auto-retry an uncertain payment or create a new key for the same logical charge. If Vif payment state cannot be reconciled safely, keep the certified POS ([RB-17](./certified-pos-fallback.md)) as the system of record for the check/legal bill, preserve Vif intent records, and reconcile/refund after service. If an accidental double charge occurred, refund/void duplicate with manager approval/reason and record audit; verify guest statement/receipt resolution. Do not delete intents/payments/audit.

## Evidence and review

- Intent/payment/provider refs, terminal/check IDs, timestamps, status history/readback, manual/fallback references, approvals/audit, reconciliation variance, guest resolution.
- Verify with `pnpm test:chaos -- terminal-failure` and `duplicate-payment`; add regression tests for any new stuck/timeout path.
- Related: [RB-06 terminal failure](./payment-terminal-failure.md), [RB-02 close](./close-service.md), [`docs/moneris.md`](../moneris.md), [`docs/payments.md`](../payments.md).
