# Maison Orme pilot quick reference (print and laminate)

**Keep at host stand, pass, bar, and manager office.** Full procedures are in [`README.md`](./README.md). In an emergency call emergency services first.

## Contacts and hours (`America/Toronto`)

| Need | Contact | Phone / email | Hours |
| --- | --- | --- | --- |
| P0 / incident command | Vif Pilot Lead | 514-555-0101 · `pilot-lead@vif.example` | Tue-Sun 16:00-00:00 ET + brunch 09:30-14:30 ET; on-site go-live + first 3 services |
| P0 24/7 technical | Vif Engineering On-Call | 514-555-0102 · `oncall@vif.example` | 24/7 for confirmed P0; P1 during service |
| Backup technical | Vif Engineering Back-Up | 514-555-0103 · `oncall-backup@vif.example` | Call if primary unanswered after 5 min |
| Non-urgent | Vif Support | `soutien@vif.example` | Mon-Fri 09:00-17:00 ET; next business day |
| Owner / Privacy Officer | Élise Bouchard | 514-555-0110 · `elise@maison-orme.example` | Service hours; P0/P1 |
| Host champion | Camille Tremblay | 514-555-0111 | Service hours |
| Chef / kitchen lead | Marc-Antoine Roy | 514-555-0112 | Service hours |
| Privacy requests | Élise Bouchard | `confidentialite@maison-orme.example` | Immediate for breach; otherwise next business day |

**Hours:** WhatsApp/Slack pilot support Tue-Sun 16:00-00:00 ET + brunch Sat-Sun 09:30-14:30 ET. **P0** = phone immediately (5 min target). **P1** = chat/phone during service (15 min). **P2** = next business day email. After hours P0: call on-call, then backup after 5 min, then pilot lead.

## Open service (RB-01)

- [ ] `/health` ok; `/status` and `/observability` API, sync, KDS, payments, hub healthy.
- [ ] Hub `http://hub.local:4000/health` ok; disk/printer/sync ok; no pending/DLQ.
- [ ] Lightspeed connected/synced; certified POS can open checks and issue legal bills.
- [ ] Moneris terminals paired/healthy (or standalone/certified POS ready); spare paper/terminal/LTE backup ready.
- [ ] Printers loaded, network ok, test ticket; KDS signed in, stations/volume/allergen banner, no training banner.
- [ ] Reservations/waitlist/floors published; 86 board current; iPads charged; staff know runbook location.
- If a critical prerequisite fails with <15 min to service: P1 pilot lead, open on certified POS fallback (RB-17).

## Close service (RB-02)

- [ ] Zero-balance all checks/tables; settle terminal/cash/split payments; no stuck payment intents.
- [ ] Moneris settlement/readback vs Vif payments/tips/refunds; variance > $0.01 escalated; certified POS closes legal bills.
- [ ] Lightspeed reconciliation, retry DLQ, record unmatched/discrepancy.
- [ ] `/close`: cash counted, card batch, variance reason if non-zero, immutable snapshot, QuickBooks export.
- [ ] Sync outbox 0 pending/DLQ; hub health ok; KDS tickets/86 reviewed; incident log/handoff complete.

## First moves for common incidents

| Situation | Do this first | Runbook |
| --- | --- | --- |
| Cloud unreachable / WAN down | Stay on LAN hub; orders/seating/86 queue locally; payments via standalone/certified POS; >30 min -> certified POS fallback | RB-03 |
| Hub down/restarting | Check `hub.local:4000/health`, restart launchd/systemd, keep hub data dir, verify tablets/KDS and sync | RB-04, `../venue-hub.md` |
| Printer offline | KDS still gets tickets; work from KDS/expo; check paper/network, retry after recovery; no duplicate reprints | RB-05 |
| Terminal offline / timeout | Verify status/readback before retry; use standalone/certified POS; never re-charge blindly | RB-06, RB-09 |
| Payment stuck or unknown | Freeze check; verify status on terminal + Vif; no new idempotency key; verify approval before manual record/refund | RB-09 |
| Lightspeed/POS sync failure | Use certified POS for legal bills/checkout; reconnect/retry/DLQ; reconcile within $0.01 after recovery | RB-07 |
| Duplicate order/ticket | Stop retries; identify authoritative order; manager-approved void/merge; reconcile payments | RB-08 |
| KDS offline | Check power/Wi-Fi/sign-in/hub; use printer/paper/certified POS; confirm tickets on recovery | RB-10 |
| No-show / waitlist | 15 min grace, attempt contact, mark no-show (undo 5 min), promote waitlist, record actual wait | RB-11 |
| 86 mismatch | Re-mark 86 item/ingredient immediately; retry POS propagation; verify QR/KDS/ordering; restore only when confirmed | RB-12 |
| Allergen incident | **Emergency services first if symptoms**; stop dish, isolate, alert chef/manager, preserve tickets, notify owner; no PII | RB-13 |
| Guest data request | Verify identity; Privacy Officer owns; export/correct/withdraw/anonymize via guest CRM; legal hold blocks deletion | RB-14, `../compliance.md` |
| Security incident | Contain device/sessions/secrets, preserve evidence, notify engineering on-call + Privacy Officer/owner | RB-15, `../security.md` |
| Need help / escalation | Gather `/observability` bundle/diagnostics + trace IDs, classify P0/P1/P2, call tree above | RB-16 |

## Certified POS fallback (RB-17)

**Use when** cloud + hub unavailable, KDS + printers unusable, payments/legal-bill or data integrity uncertain, or service cannot safely continue in Vif.

1. Manager declares fallback; notify host, kitchen, servers, pilot lead; record time and affected tables.
2. Switch orders/checks to **Lightspeed Restaurant K-Series** (secondary: **Auphan/Maitre'D**; last resort: manual check opening in certified POS).
3. Take payments on Moneris terminal/certified POS or standalone/manual reference; **never store card data**; certified POS issues the **legal bill** (Vif is non-fiscal only).
4. Kitchen uses certified POS/printers or paper tickets; keep allergen flags verbal + written; preserve Vif/hub data for recovery.
5. Before returning to Vif: confirm health/status, sync drained, no duplicates/double charge, reconcile Vif + certified POS + Moneris within **$0.01**, record decisions/audit, close incident.

**Never present a Vif receipt/bill as a legal Quebec bill. No secrets, tokens, card data, or guest PII in support tickets.**
