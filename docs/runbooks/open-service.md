# RB-01 - Open service

**Owner:** Manager on duty (primary); Camille Tremblay, host / pilot champion (backup); Marc-Antoine Roy, chef (kitchen/printers).
**Escalation:** P1 to Vif pilot lead; P0 to engineering on-call/owner for payment, data, or total outage.
**Last tested:** 2027-01-01 tabletop exercise.

## Trigger

Use 60-90 minutes before dinner service (Tue-Sun) or brunch (Sat-Sun), and again after any WAN outage, hub restart, KDS/printer repair, or incident recovery.

## Symptoms

- Pre-service check or staff report: cloud API or `/status` degraded, hub unreachable, sync backlog/conflicts, KDS/printer not ready, terminal unhealthy, Lightspeed not synced, menu/floor/reservations stale, iPad not charged, or training banner visible on a live venue.
- Staff unable to sign in or missing role permissions before service.

## Steps

1. **Cloud and observability:** check `GET /health` returns 200 `{"status":"ok"}`, `/status` shows no active incidents, and manager `/observability` shows API/sync/KDS/payments/hub states and zero firing alerts. Open `/status` on the host iPad or manager phone.
2. **LAN hub and network:** confirm Mac mini power/network and `curl http://hub.local:4000/health` shows `status: ok`, database up, disk not low, printer ok, sync configured/online, and pending/DLQ 0. Confirm venue Wi-Fi/AP coverage, wired KDS/hub, LTE backup router powered, and spare cables/chargers.
3. **Certified POS/Lightspeed:** open `/settings` and confirm Lightspeed is connected with last sync current, no unmatched critical items, no failed/DLQ jobs, and pending/error queue empty. Confirm **Lightspeed Restaurant K-Series** (certified POS/SRS) is logged in and can open a test check/issue a legal bill; know the secondary Auphan/Maitre'D path if primary is down.
4. **Payments:** in `/settings` confirm Moneris connected, paired terminals show healthy, and mobile terminals are charged/on Wi-Fi. Run a terminal health check if available. If a terminal failed before open, mark it out of service and use another paired terminal or standalone/certified POS fallback ([RB-06](./payment-terminal-failure.md), [RB-17](./certified-pos-fallback.md)).
5. **Printers and KDS:** load paper/spare rolls, check network/power, print a test ticket from hub/KDS; confirm printer status/alerts clear on KDS strip. On KDS sign in, verify station/course filters, volume on, allergen banner visible, active tickets acknowledged, no offline/conflict banner; confirm KDS and host board show the **live** venue, not `ven_maison_orme_training`.
6. **Floor, menu, reservations, 86:** host confirms published floor/table states and reservation book for the service; check waitlist; chefs confirm active 86 list matches kitchen reality and QR/KDS/ordering/POS propagation is green; confirm menu published version, patio weather decision, and no stale offline data on iPads.
7. **Staff and paper backup:** confirm tablets/iPads charged and mounted, staff signed in with correct roles (no shared owner account), printed [`quick-reference.md`](./quick-reference.md) and full runbook index accessible at host stand/pass/office, and incident log/contact list available.
8. **Record opening:** log time, manager on duty, checklist result, any exceptions/ATC/incident numbers. If a critical prerequisite fails with less than 15 minutes to service, escalate and start on the certified POS fallback.
9. **Confirm readiness:** announce "systems ready" to host, kitchen, and servers; note who has the runbook card and who calls P0.

## Owner

- **Manager on duty:** owns the opening checklist, sign-off, and decision to delay/fallback.
- **Camille Tremblay (host / pilot champion):** backup, reservations/waitlist/floor check, staff sign-in verification.
- **Marc-Antoine Roy (chef / kitchen lead):** KDS, printers, 86 list, kitchen readiness.

## Escalation

- Prerequisite failing with **<15 min to service** or any P1 condition (sync backlog/DLQ, hub offline, KDS offline, terminal spike, POS sync failure): contact Vif pilot lead at P1 via WhatsApp/Slack/phone (`514-555-0101`); see [`on-call.md`](./on-call.md).
- **P0** (cloud + hub down, payments unusable, no KDS/printer fallback, data breach, allergen emergency): call engineering on-call `514-555-0102` (backup `514-555-0103` after 5 min) and owner `514-555-0110`; use [RB-17](./certified-pos-fallback.md) if service starts before recovery.
- Document all calls/times in the opening log; attach `/observability` diagnostics/log bundle if available.

## Rollback

If any critical system is not ready at service time, **open service on the certified POS** ([RB-17](./certified-pos-fallback.md)): use Lightspeed K-Series for orders/checks/legal bills and Moneris for payments, keep Vif read-only for reservations/floor if available, and log the decision. Do not mix live orders/payments between Vif and the certified POS without reconciliation. Return to Vif only after pre-service checks pass and totals reconcile; resolve sync conflicts/duplicates first.

## Evidence and review

- Opening checklist with timestamp, manager initials, `/health` + hub `/health` output/status page check, Lightspeed/Moneris status, printer test ticket, KDS screenshot/check, incident/ATC log entry.
- Review at daily standup; update if a missing prerequisite caused a late open.
