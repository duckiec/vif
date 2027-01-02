# RB-11 - No-show and waitlist promotion

**Owner:** Host on duty (Camille Tremblay, primary); manager on duty (overrides/conflicts).
**Escalation:** P1 pilot lead for reservation/floor system failure or double-seating/conflict; P2 for single guest/policy question; manager for override.
**Last tested:** 2027-01-01 tabletop exercise.

## Trigger

A reservation party has not arrived by the 15-minute grace period, cancels late, or cannot be reached; a waitlist party is due/overdue or a table frees early; host wants to promote waitlist or mark no-show.

## Symptoms

- Reservation status confirmed past `startAt + 15 min` with no arrival/contact; phone/SMS attempt logged but no response; waitlist entry waiting past quoted max or table available matching party; host board/reservations show stale state; guest claims they called/cancelled; table auto-blocked or double-seated conflict.

## Steps

1. **Wait for grace and attempt contact:** use the **15-minute grace period** from reservation start (`GRACE_PERIOD_MINUTES = 15`, unless manager overrides). Call/message the guest using the reservation/guest contact, check the manage/cancel link/status, and note attempt/time. Do not mark no-show before grace unless manager override with reason.
2. **Mark no-show in Vif:** in `/reservations` or host board choose **Marquer non-présent / no-show** after grace; record reason if prompted; confirm table is released/cleaned/assignable and notify servers/host as needed. If the guest arrives within 5 minutes after marking, use undo/no-show correction immediately (allowed for 5 minutes); otherwise manager handles re-seat if possible.
3. **Promote waitlist:** review waitlist by arrival/quote/party size/table fit; use waitlist **Appeler**/SMS/call and record contact; seat the best-fit party when table ready, using suggestions/table assignment; record actual wait time and mark waitlist seated. If guest declines/doesn't answer per policy, update status/notes so queue stays accurate.
4. **Manage overrides fairly:** manager approves seating beyond pacing/party size/table joins or no-show override; record reason/source; never double-seat or create a second open session on the same table; first write wins; if conflict appears, resolve via manager sync conflict panel ([RB-08](./duplicate-order.md)).
5. **Handle offline/fallback:** if Vif/floor unavailable, use cached host snapshot or paper reservation/waitlist sheet; track arrivals/cancellations/seating manually; when back online update Vif (mark no-show/cancel/seat/waitlist actual wait) and avoid duplicates; use certified POS/paper for service ([RB-17](./certified-pos-fallback.md)) if needed.
6. **Guest communication:** confirm cancellation/no-show outcome politely, inform waitlist quote/seat promptly, update patio/weather re-seat decisions if table unavailable (rain/<10°C patio close).
7. **Close-loop metrics:** review no-show/waitlist entries and actual waits at service close; note repeat no-shows/cancellations or system errors; manager/pilot reviews trends at standup.
8. **Escalate anomalies:** if reservations are being double-seated, waitlist quotes/notifications fail, or system status unclear, preserve trace/screenshots and escalate.

## Owner

- **Camille Tremblay (host on duty / pilot champion):** primary execution of grace/no-show/waitlist flow and guest communication.
- **Manager on duty:** overrides, pacing exceptions, conflict resolution, guest recovery.
- **Servers/floor lead:** table readiness and seating confirmation.
- **Vif engineering on-call:** reservation/waitlist/realtime defects.

## Escalation

- **P1** if reservation/waitlist/host board is unavailable or conflicts/double-seating occur during service, or SMS/notification failures block promotion: pilot lead `514-555-0101`, engineering on-call `514-555-0102`; include reservation/waitlist IDs, table label, timestamps/trace.
- **P2** single no-show/waitlist quote concern or policy question: support email `soutien@vif.example` next business day; pilot lead for policy clarification.
- **P0** if data loss/overbooking/guest safety concern or suspected access/security issue: escalate per [RB-15](./security-incident.md)/[RB-16](./support-escalation.md).
- Emergency or guest medical issue: [RB-13](./allergen-incident.md).

## Rollback

No-show can be undone within **5 minutes** in Vif; correct mistaken status/table release and notify servers. If a table was double-seated/incorrect reservation state, manager resolves conflict via first-write-wins policy and documents; use manual/paper host log and certified POS fallback if Vif floor is unavailable. Restore patio/table availability if weather/blocking change was wrong; no deleting reservations/audit; use status transitions/audit notes.

## Evidence and review

- Host log: reservation/waitlist IDs, contact attempts/times, grace/no-show/undo, table/seat, actual wait vs quote, overrides/reason, escalation trace.
- Review no-show/waitlist conversion at daily/periodic pilot review; check `docs/maison-orme.md` host no-show script and training mode before service.
- Related: [RB-01 open](./open-service.md), [RB-02 close](./close-service.md), [RB-08 duplicate order](./duplicate-order.md), [RB-17 fallback](./certified-pos-fallback.md).
