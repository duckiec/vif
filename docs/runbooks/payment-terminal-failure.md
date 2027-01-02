# RB-06 - Payment terminal failure

**Owner:** Server handling the check + manager on duty (primary); accountant (reconciliation).
**Escalation:** P1 pilot lead for terminal outage/payment failures; P0 engineering on-call + owner for double charge/guest impact or all payments down.
**Last tested:** 2027-01-01 tabletop exercise; chaos drill AT-CHAOS-04 (`pnpm test:chaos -- terminal-failure`).

## Trigger

Moneris terminal offline/timeout/declined, payment sheet error or offline state, `payment_failure_spike` alert, terminal health failure, or guest cannot pay at the table. Terminal failure may be isolated to one device or affect all paired terminals.

## Symptoms

- Payment sheet shows `declined`/`timeout`/`queued_offline`/failure, terminal health in `/settings` Moneris panel shows offline/degraded, terminal screen shows no network/power, no payment recorded in Vif, repeated failures across checks.
- Guest has a terminal receipt/approval but Vif shows no payment (also follow [RB-09](./payment-stuck-unknown.md)).

## Steps

1. **Verify before retrying:** check payment sheet and `GET /v1/venues/ven_maison_orme/payments` (or **Vérifier le statut**/readback) for the intent; do **not** create a second intent with a new idempotency key for a timeout/unknown until verified. If the terminal shows approved, go to step 4/[RB-09](./payment-stuck-unknown.md).
2. **Check terminal:** power/battery/charger, network/Wi-Fi/Ethernet, paired status/health in manager `/settings` Moneris panel; run terminal health check; restart/re-pair only with manager; try another paired terminal if one is faulty.
3. **Fallback payment path:** if terminal still unavailable, use another paired terminal, standalone Moneris terminal, or certified POS payment. Where policy allows offline store-and-forward/manual reference within the configured limit (`MONERIS_OFFLINE_LIMIT_CENTS`, default $100), record a clear manual reference (e.g., `manual:...`) only after confirming no approval; never write card numbers/CVV/track data anywhere in Vif or on paper.
4. **Complete the check accurately:** if approved on terminal/standalone/certified POS, record the payment/manual reference in Vif or finish in the certified POS (legal bill from certified POS/SRS); mark check paid once, record tip correctly (pre-tax neutral/custom per portal), and give the approved non-fiscal receipt or certified POS legal bill.
5. **Record evidence:** note terminal ID/label, device ID, amount/tip, intent ID/idempotency key, error/failure code, timestamps, guest impact; no card data/PII in notes/tickets.
6. **Notify manager and monitor:** manager checks `/observability` payment card/alert; if a spike or all terminals down, escalate and announce fallback; keep other checks on working terminals/standalone.
7. **Reconcile at close:** verify intents/payments/refunds/settlement readback; retry webhook/readback when terminal recovers; confirm no double charge; refund/void with manager approval and reason if needed.
8. **Prevent recurrence:** test terminal before next service (open checklist), swap faulty terminal, log hardware issue with pilot lead.

## Owner

- **Server:** stops retry, calls manager, records details, serves guest.
- **Manager on duty:** terminal triage/swap/fallback decision, approval of manual reference/refund/void, guest communication.
- **Accountant:** settlement/reconciliation review at close.
- **Vif engineering on-call:** webhook/intent/settlement investigation.

## Escalation

- **P1** if terminal unavailable >5 min, multiple payment failures/`payment_failure_spike`, webhook/readback not reconciling, or guest waiting during service: pilot lead `514-555-0101` and engineering on-call `514-555-0102`; attach intent IDs/timestamps/trace ID (never card data).
- **P0** immediately for suspected double charge, approved terminal payment missing/at-risk, all payments unavailable, or guest/staff safety issue: call engineering on-call (backup `514-555-0103` after 5 min) and owner `514-555-0110`; follow [RB-09](./payment-stuck-unknown.md) and [RB-17](./certified-pos-fallback.md).
- Moneris/vendor terminal support is engaged by pilot lead/engineering; do not share credentials in chat.

## Rollback

When terminal recovers, verify health, run readback for stuck/approved transactions, confirm one payment per check, retry only idempotent/safe operations, and reconcile settlement within **$0.01**. If a duplicate charge occurred, manager initiates refund/void through the provider path with reason and records audit; if Vif/certified POS state is uncertain, keep the certified POS ([RB-17](./certified-pos-fallback.md)) as the system of record for payments/legal bills until reconciled. Never delete payment/intent/audit rows.

## Evidence and review

- Terminal ID/health, failure code/time, intent/check IDs, fallback method/manual reference, approvals, reconciliation outcome, guest resolution.
- Verify with `pnpm test:chaos -- terminal-failure`, `pnpm test:chaos -- duplicate-payment`; review terminal charging/spares at open checklist.
- Related: [RB-09 payment stuck/unknown](./payment-stuck-unknown.md), [RB-02 close](./close-service.md), [`docs/moneris.md`](../moneris.md), [`docs/payments.md`](../payments.md).
