# RB-17 - Certified POS fallback

**Owner:** Owner / manager on duty (decision) + Vif pilot lead / engineering on-call (Vif recovery) + accountant (reconciliation).
**Escalation:** P0 phone page to Vif pilot lead and engineering on-call immediately; notify owner/Privacy Officer for guest, payment, or data impact.
**Last tested:** 2027-01-01 tabletop exercise.

## Trigger

Use the certified POS fallback when any of these is true:

- Vif cloud API **and** LAN hub are unavailable/unreliable, or LAN/power failure prevents safe ordering/KDS/payments.
- KDS + printers cannot be recovered during active service and orders cannot be communicated safely.
- Payments are unusable, double-charge/unknown charge risk exists, or settlement cannot be verified.
- Lightspeed/certified POS sync failure creates legal-bill or fiscal risk (Vif is not a certified SRS and never produces a legal Quebec bill).
- Data integrity is uncertain after a security/duplicate/offline-conflict incident.
- The owner or manager on duty decides service safety requires the certified POS.

This procedure is the safety net for all pilot runbooks; it does not replace trying the specific recovery steps (RB-03 to RB-15) first when the failure is small and isolated.

## Symptoms

- Cloud `/health` fails and `hub.local:4000/health` is down or not trusted; tablets/KDS disconnected; orders not reaching kitchen.
- Moneris terminal/certified POS cannot complete or verify payments; guest payment status unknown; repeated payment failures.
- Lightspeed K-Series (or secondary certified POS) unavailable for legal bills/WEB-SRM, or Vif/Lightspeed data disagree materially.
- Staff are waiting on systems instead of serving guests; manager cannot safely verify orders/payments/checks.

## Steps

1. **Declare fallback.** Manager on duty announces "fallback to certified POS" to host, kitchen, and servers; call the pilot lead (`514-555-0101`) and engineering on-call (`514-555-0102`) at P0. Record time, reason, affected tables/checks, and staff roles in the incident log. Keep Vif devices powered and do **not** delete hub/outbox/audit data.
2. **Move orders and checks to the certified POS.** Primary is **Lightspeed Restaurant K-Series** (certified Quebec SRS/POS assumed for pilot). If K-Series is unavailable, use secondary **Auphan or Maitre'D** certified POS; if that is unavailable, use **manual check opening in the certified POS** once restored or paper chits with certified POS entry as soon as possible. Open new checks/tables in the certified POS; for existing Vif open checks/tables, re-enter only what is needed to finish service without duplicating dishes or charges.
3. **Move payments safely.** Use Moneris terminals through the certified POS/standalone mode per [`../moneris.md`](../moneris.md) and [`../payments.md`](../payments.md). If a terminal is offline, use another terminal or standalone Moneris flow; record manual reference/approval only after verifying the terminal did not approve. Never write card numbers/CVV/track data on paper or in Vif; Vif stores references only. Check for double charges before asking a guest to pay again.
4. **Switch kitchen flow.** Print kitchen tickets from the certified POS/printers or use paper tickets and expo calls. Keep allergy flags visible verbally and on written tickets; mark 86 items on the certified POS and on the paper/86 board. Stop using Vif order send/KDS as the source of truth for the affected period.
5. **Protect records and guest privacy.** The certified POS/SRS issues the **legal bill** and handles Revenu Québec WEB-SRM transmission/48-hour catch-up; Vif only produces non-fiscal receipts and cannot be presented as a legal bill. Keep Vif read-only or on reservation/floor view if available; do not mix new Vif orders/payments into the fallback period. Do not include guest PII or secrets in incident notes/tickets.
6. **Track manual work.** Keep a fallback log: table numbers, times, dishes/orders, checks/invoices, payments/refunds/voids, discounts, 86 items, and any guest allergy notes. Take photos of paper checks only if allowed by privacy policy; otherwise transcribe after service without card data.
7. **Recover and return to Vif.** Only after `/health` and hub `/health` are healthy, sync outbox has no pending/failed/DLQ, and duplicate/conflict checks are clear: re-enter missing records with manager approval/audit notes if required for reservations/reporting, reconcile Vif + certified POS + Moneris totals within **$0.01**, verify no duplicate orders/payments, and confirm staff are ready. If Vif data is still uncertain, stay on the certified POS for the rest of the service.
8. **Close the incident.** Complete daily close in the certified POS; record Vif reconciliation note, incident log, and P0/P1 post-mortem within 24 h; verify no open checks/payments/guest issues and update this runbook if any step failed.

## Owner

- **Decision and on-site execution:** Restaurant owner or manager on duty.
- **Vif recovery/technical validation:** Vif pilot lead + Vif engineering on-call.
- **Kitchen execution:** Chef / kitchen lead (Marc-Antoine Roy).
- **Reconciliation:** Manager on duty + accountant; owner sign-off for variances/refunds.

## Escalation

- **P0 immediately:** phone Vif pilot lead (`pilot-lead@vif.example`, 514-555-0101) and engineering on-call (`oncall@vif.example`, 514-555-0102); if primary does not answer within 5 min, call backup (`oncall-backup@vif.example`, 514-555-0103). Notify owner Élise Bouchard (`elise@maison-orme.example`, 514-555-0110).
- **Payments/card or privacy/security concern:** notify owner/Privacy Officer (`confidentialite@maison-orme.example`, 514-555-0110) and follow [RB-15](./security-incident.md) if a breach is suspected.
- **Certified POS itself down:** contact the certified POS vendor support through the pilot/engineering lead; use secondary certified POS or manual check opening in the certified POS as soon as available; keep paper records.
- **Guest safety/allergen:** call emergency services first if medical; follow [RB-13](./allergen-incident.md).

## Rollback

Returning to Vif is a rollback from fallback; only do it when **all** are true:

- Cloud `GET /health` is `ok`, hub `GET /health` is `ok`, and `/observability` shows API/sync/KDS/payments/hub healthy or explicitly understood.
- Offline queue is drained (`pending/failed/DLQ = 0`), sync conflicts reviewed, no duplicate orders/KDS tickets/checks, and no payment intent unknown/stuck.
- Certified POS and Vif totals reconcile within **$0.01**; legal bills/WEB-SRM remain in the certified POS; staff have verified open tables/checks state.
- If rollback cannot be verified, remain on the certified POS and finish service there; reconcile Vif as read-only reporting later. **Never** present a Vif receipt/bill as a legal Quebec bill.

## Evidence and review

- Incident log: time declared, reason, runbook code, fallback start/end, tables/checks affected, staff/guest impact, calls made.
- Redacted log bundle + diagnostics JSON from `/observability` (if reachable), trace IDs, alert rule IDs.
- Reconciliation: Vif vs certified POS vs Moneris totals, variance, refunds/voids/manual references; signed by manager/accountant.
- Review this runbook after every fallback and at the next daily standup; update training/tabletop scenarios in [`docs/tabletop-exercise.md`](../tabletop-exercise.md).
