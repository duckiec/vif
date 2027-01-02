# RB-05 - Printer failure

**Owner:** Marc-Antoine Roy, chef / kitchen lead (primary); manager on duty (receipts/spares).
**Escalation:** P1 pilot lead & engineering on-call during service; P0/fallback if kitchen cannot receive orders.
**Last tested:** 2027-01-01 tabletop exercise; chaos drill AT-CHAOS-03 (`pnpm test:chaos -- printer-failure`).

## Trigger

Any station printer (pass, hot line, bar) or receipt printer stops printing, paper jams/out, loses network/power, or KDS/hub shows a printer alert/failed/DLQ job. Printers may fail alone while KDS remains up.

## Symptoms

- Hub `/health` `checks.printer` degraded/offline or alert count >0; KDS `kds-printer-status`/strip shows alert or offline; print jobs stuck `queued`/`failed`/`dlq` with `printer_offline`/timeout; kitchen/bar not receiving paper tickets while KDS tickets still appear; receipt printer not producing non-fiscal receipt.
- Paper roll empty, power light off, network link down, or wrong printer IP/route.

## Steps

1. **Keep service moving:** confirm KDS still receives tickets and can bump/recall; tell kitchen/expo to work from KDS/verbal until printer restored. Do not stop sending orders or block KDS tickets.
2. **Check hardware:** power cable/switch, paper roll orientation/feed, cover/latch, thermal print head/status LEDs, network cable/Wi-Fi, IP address/router port. Power-cycle printer, let it self-test, reload paper, clear jam.
3. **Check hub status/alerts:** `GET http://hub.local:4000/health` and `/v1/venues/ven_maison_orme/print/status|alerts`; confirm printer mode/online/routes; from KDS printer strip or manager/hub retry failed jobs (`POST .../print/jobs/:id/retry`) only after printer is back.
4. **Use spare/alternate route:** if a configured spare printer exists, reroute the station to the spare or print from another station/certified POS; confirm route/paper width and allergen/station copy.
5. **If printer cannot recover:** keep KDS as primary (tickets, timers, allergens); use handwritten/printed tickets from certified POS if needed; tell servers/expo; log affected station/time.
6. **Verify recovery:** send a test ticket, confirm it prints once, queue depth/alerts clear, no duplicate reprints (unless intentional reprint flag), KDS strip healthy, and hub `/health` ok.
7. **If duplicate/missing prints:** use print job/hub logs and KDS tickets to identify; mark reprint if needed; never delete print jobs/events/audit; follow [RB-08](./duplicate-order.md) if order duplication suspected.
8. **Escalate/document:** log station, printer ID, time, job IDs, retry/fallback actions, and outcome.

## Owner

- **Marc-Antoine Roy (chef / kitchen lead):** primary for kitchen/pass/bar printers and KDS fallback.
- **Manager on duty:** receipt printer, spares/consumables, escalation, guest/legal bill continuity (certified POS).
- **Vif engineering on-call:** hub print spooler, TCP printer routing, alerts/DLQ.

## Escalation

- **P1** if a station printer is down >10 min during peak service, all station printers offline, or hub print retry/DLQ not clearing: pilot lead `514-555-0101` and engineering on-call `514-555-0102`; include printer ID/station/job ID/error.
- **P0** if kitchen cannot receive orders (KDS + printers both unavailable) or legal-bill/receipt printer failure blocks certified POS: call engineering backup `514-555-0103` after 5 min and owner `514-555-0110`; switch to [RB-17](./certified-pos-fallback.md) if needed.
- Printer/hardware vendor support is arranged by pilot lead/manager (spare printer, cables, paper).

## Rollback

Once printer is online, retry only failed/DLQ jobs and verify one print per ticket; if routing was changed to a spare, restore original routing after testing and update labels. If the printer remains unreliable, leave routing on the spare/KDS fallback and repair/replace printer before next service. If KDS also fails, use the certified POS for kitchen tickets/legal bills and keep the Vif order/print data intact.

## Evidence and review

- Printer ID/station, error/alert code, hub `/health` and `/print/alerts`, KDS fallback actions, retry times, printed count/duplicates, incident log.
- Verify with `pnpm test:chaos -- printer-failure`; review printer consumables/spares at open checklist next service.
- Related: [RB-10 KDS offline](./kds-offline.md), [RB-17 certified POS fallback](./certified-pos-fallback.md), [`docs/printing.md`](../printing.md).
