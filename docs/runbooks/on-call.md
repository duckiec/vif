# Pilot on-call contacts and hours (STEP-034)

**Time zone:** `America/Toronto` (ET).
**Scope:** Maison Orme pilot (parent venue `ven_maison_orme`, training venue `ven_maison_orme_training`).
**Status:** **Active for pilot** — reviewed at the 2027-01-01 tabletop exercise.

The phone numbers and emails below are fictional pilot training contacts (`555` numbers and `.example` domains). Copy the real contacts into the private pilot contact sheet and laminate the printed contact card before go-live; never commit real phone numbers, paging credentials, or secrets to this repository.

## Contacts

| Role | Name | Organization | Email | Phone | Hours / coverage |
| --- | --- | --- | --- | --- | --- |
| Pilot lead / incident commander | Vif Pilot Lead | Vif | `pilot-lead@vif.example` | 514-555-0101 | Tue-Sun 16:00-00:00 ET + brunch Sat-Sun 09:30-14:30 ET; on-site go-live + first 3 live services |
| Engineering on-call (primary) | Vif Engineering On-Call | Vif | `oncall@vif.example` | 514-555-0102 | 24/7 paging for confirmed P0; P1 during service hours; P2 next business day |
| Engineering on-call (backup) | Vif Engineering On-Call Back-Up | Vif | `oncall-backup@vif.example` | 514-555-0103 | Escalate if primary does not answer within 5 minutes; 24/7 for P0 |
| Non-urgent support inbox | Vif Support | Vif | `soutien@vif.example` | 514-555-0104 | Mon-Fri 09:00-17:00 ET; response next business day |
| Owner / incident owner / Privacy Officer | Élise Bouchard | Maison Orme | `elise@maison-orme.example` | 514-555-0110 | Service hours Tue-Sun; on call for P0/P1 |
| Host / pilot champion | Camille Tremblay | Maison Orme | `camille@maison-orme.example` | 514-555-0111 | Service hours Tue-Sun (dinner + brunch) |
| Chef / kitchen lead | Marc-Antoine Roy | Maison Orme | `marc-antoine.roy@maison-orme.example` | 514-555-0112 | Service hours Tue-Sun (dinner + brunch) |
| Privacy Officer (privacy requests/breach) | Élise Bouchard | Maison Orme | `confidentialite@maison-orme.example` | 514-555-0110 | Immediate for suspected breach; otherwise next business day |

## Support channels and hours

| Channel | Use | Hours (`America/Toronto`) |
| --- | --- | --- |
| On-site | Go-live service + first 3 live services; shadow service standby | Dinner 15:30-23:30 ET; brunch 09:30-14:30 ET |
| WhatsApp/Slack pilot support | Real-time pilot support and incident coordination | Tue-Sun 16:00-00:00 ET + Sat-Sun 09:30-14:30 ET brunch |
| Phone (P0) | Service down, payments unusable, lost/double-charged order, breach, allergen emergency | Service hours Tue-Sun 16:00-00:00 ET + brunch 09:30-14:30 ET; engineering on-call 24/7 for confirmed P0 |
| Email | Non-urgent requests, P2 follow-ups, documentation/policy | Mon-Fri 09:00-17:00 ET; response next business day |
| Daily standup | Pilot review: incidents, metrics, actions | 15 minutes each service day during pilot |

After hours: for P0 call the on-call phone (`514-555-0102`), then the backup (`514-555-0103`) if no answer within 5 minutes; also call the pilot lead (`514-555-0101`). For P1/P2 outside service hours, open a ticket/incident note and wait for the next service window/business day unless guest safety or payment/legal-bill risk requires escalation.

## Severity and response targets

| Severity | Response target | Notify | Examples |
| --- | --- | --- | --- |
| **P0** | Phone page immediately, 24/7; engineering acknowledges within **5 min** | Manager on duty -> pilot lead + engineering on-call primary/backup + owner; Privacy Officer if PII/security; emergency services first for medical emergency | Service down, payments unusable, lost/double-charged order, data breach, allergen emergency |
| **P1** | Chat/phone during service; response within **15 min** | Manager on duty -> pilot lead + engineering on-call | Sync backlog/DLQ, KDS offline during service, hub offline, payment failure spike, POS sync failure |
| **P2** | **Next business day** email | Manager -> support inbox (`soutien@vif.example`) | Single declined payment, non-service degradation, documentation/policy question |

## Escalation tree

1. **Manager on duty** is first responder and incident owner on site. Triage in `/status`, `/observability` (log bundle + diagnostics), and the applicable runbook.
2. **Host/kitchen lead** keeps service moving with the local fallback (`docs/runbooks/certified-pos-fallback.md`) while the manager escalates.
3. **Vif pilot lead** (`pilot-lead@vif.example`, 514-555-0101) becomes incident commander for P0/P1, confirms severity, and coordinates the pilot team.
4. **Vif engineering on-call** (`oncall@vif.example`, 514-555-0102) owns technical recovery (hub, sync, API, integrations, logs). If no acknowledgment within **5 min** for P0/P1, call the **back-up** (`oncall-backup@vif.example`, 514-555-0103).
5. **Owner / Privacy Officer** (Élise Bouchard, `elise@maison-orme.example` / `confidentialite@maison-orme.example`, 514-555-0110) joins for guest impact, legal/billing decisions, privacy requests/breaches, and fallback authorization.
6. **Accountant** joins for settlement/reconciliation or daily close variances; **certified POS/POS vendor** support is contacted by engineering/pilot lead only if the certified POS itself is unavailable.

## Paging message template

Include only operational facts, never secrets/card data/PII:

```text
Severity: P0/P1/P2
Venue: Maison Orme
Time (ET):
Surface/device affected: API / hub / sync / KDS / payments / printer / POS / guest data
Impact: tables/checks/guests affected; service still running? fallback active?
Trace/alert/check/intent IDs:
Steps already taken / runbook code:
Log bundle + diagnostics exported: yes/no
Call-back number/role:
```

## Handoff and closure

- **Daily standup:** review open incidents, pending alerts, sync DLQ/conflicts, payment failures, and runbook action items; 15 minutes.
- **P0/P1 closure:** confirm recovery (health/status, sync drained, reconciliation within $0.01), record timeline/root cause/actions, complete post-mortem within **24 h**, add regression test or update runbook, revoke temporary access/fallback state.
- **On-call rotation changes:** update the private contact sheet and laminated cards; keep this repository's fictional training values in sync with the table above for tests.

## Related

- [Runbook index](./README.md)
- [Support escalation RB-16](./support-escalation.md)
- [Certified POS fallback RB-17](./certified-pos-fallback.md)
- [Support tooling guide](../support-runbook.md)
- [Tabletop exercise sign-off](../tabletop-exercise.md)
