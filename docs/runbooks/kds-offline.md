# RB-10 - KDS offline

**Owner:** Marc-Antoine Roy, chef / kitchen lead + manager on duty (primary); Vif engineering on-call (hub/realtime).
**Escalation:** P1 pilot lead & engineering on-call immediately with active service; P0 owner/engineering if no printer/fallback and kitchen cannot receive orders.
**Last tested:** 2027-01-01 tabletop exercise.

## Trigger

KDS screen is offline/blank/disconnected, fails to load tickets, loses Wi-Fi/LAN, session expires, or `/observability` shows zero KDS viewers / `kds_offline` alert with active fired tickets.

## Symptoms

- KDS shows red/offline/disconnected state, no new tickets, frozen timers, or cannot sign in; active tickets aging late; printers/KDS strip alerts; servers report tickets not appearing; `/observability` KDS card down/unknown, oldest ticket minutes climbing; hub health offline/realtime connections 0.

## Steps

1. **Check device and connectivity:** confirm KDS iPad power/charger, Wi-Fi/LAN access point, browser/app responsive; hard refresh/reopen KDS app; verify venue (`ven_maison_orme`, not training), station/course filters, and sign-in (session may expire; reauthenticate with role).
2. **Check hub/cloud:** on manager/phone check `/observability` KDS viewers/active tickets and hub `http://hub.local:4000/health`; if hub/network down follow [RB-04](./hub-restart.md)/[RB-03](./wan-outage.md); if only one KDS device affected, try another device/browser or wired network.
3. **Immediate kitchen fallback:** switch to printer tickets + expo/verbal pass; confirm hub printers/spooler are online and printing (or certified POS/paper tickets). Keep fired tickets visible; do not lose or silently bump tickets on an offline screen; record time and last ticket seen.
4. **Use certified POS if needed:** if KDS cannot reconnect in 5 min during service, route kitchen tickets/orders through the certified POS/printers ([RB-17](./certified-pos-fallback.md)); avoid preparing duplicate dishes from both systems; note affected tables.
5. **Recover KDS:** once hub/network/device fixed, sign in and verify all fired tickets appear in correct station/course with allergen banners and timers; check late/critical tickets; bump/recall carefully according to actual kitchen status; confirm new test ticket reaches KDS.
6. **Reconcile offline period:** compare KDS tickets vs printer tickets/paper/certified POS; ensure no missed or duplicated dishes; bump/void duplicate tickets with manager/chef; log incident.
7. **Escalate if not recovered:** follow support escalation with KDS observe/state/device IDs, hub health, trace/log bundle, tickets affected.
8. **Prevent recurrence:** check KDS iPad charging/network mount, uninterruptible power/Wi-Fi AP at open checklist; document any dead-zone/hardware issue for pilot lead.

## Owner

- **Chef / kitchen lead:** owns pass flow, ticket fallback, kitchen communication.
- **Manager on duty:** assists device/network triage, fallback decision, guest/service impact.
- **Vif engineering on-call:** hub realtime/KDS/hub connection, duplicate/replay issues.

## Escalation

- **P1 immediately** when KDS is offline with active service/tickets: pilot lead `514-555-0101` and engineering on-call `514-555-0102`; include time, device, active ticket count/last ticket, hub/KDS status.
- **P0** if KDS + printer/certified POS fallback cannot communicate orders, or tickets are lost/duplicated causing service/safety risk: call engineering backup `514-555-0103` after 5 min and owner `514-555-0110`; switch to certified POS/paper now.
- Alert `kds_offline` resolving requires KDS viewers online and fired tickets cleared/bumped; confirm before closing incident.

## Rollback

If KDS cannot be restored during service, run kitchen on printers/paper/certified POS ([RB-17](./certified-pos-fallback.md)) until service ends or recovery is verified. When returning to KDS, confirm replay shows all tickets without duplicates; otherwise reconcile manually and document. Preserve Vif/hub data and tickets; never delete tickets/events to hide offline period.

## Evidence and review

- KDS device/network checks, hub `/health`/observability KDS card, last ticket/time, fallback method, recovered tickets, duplicates/misses, incident log, photo/screenshot if helpful (no PII).
- Review at daily standup; verify tablet/KDS reconnect behavior in go-live rehearsal; update runbook after incidents.
- Related: [RB-04 hub restart](./hub-restart.md), [RB-05 printer failure](./printer-failure.md), [RB-17 certified POS fallback](./certified-pos-fallback.md).
