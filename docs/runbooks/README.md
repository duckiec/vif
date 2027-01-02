# Vif pilot runbooks (STEP-034)

**Status:** **READY FOR PILOT** (approved by the **2027-01-01 tabletop exercise**; see [`docs/tabletop-exercise.md`](../tabletop-exercise.md)).

These are the exact procedures for the Maison Orme pilot team and Vif support. Use them during service, during shadow services, and before go-live. Print [`quick-reference.md`](./quick-reference.md) for the host stand, pass, and manager office.

- **Escalation contacts and hours:** [`on-call.md`](./on-call.md)
- **Certified POS fallback:** [`certified-pos-fallback.md`](./certified-pos-fallback.md)
- **Observability/support tooling:** [`docs/support-runbook.md`](../support-runbook.md)
- **Tabletop exercise sign-off:** [`docs/tabletop-exercise.md`](../tabletop-exercise.md)
- **One-page printable card:** [`quick-reference.md`](./quick-reference.md)
- **Pilot readiness closure:** [`shadow-services.md`](../shadow-services.md), [`go-live.md`](../go-live.md), [`pilot-review.md`](../pilot-review.md), [`scale-decision.md`](../scale-decision.md), [`post-mvp-backlog.md`](../post-mvp-backlog.md)

## Ground rules

1. **Guest and staff safety first.** For an allergen/medical emergency call emergency services before any paperwork or system step.
2. **The certified POS issues the legal bill.** Vif produces non-fiscal receipts only. Never present a Vif receipt, bill, or invoice as a legal Quebec bill; use Lightspeed Restaurant K-Series (or the secondary certified POS fallback) for legal bills and WEB-SRM transmission.
3. **Never store card data.** Use Moneris terminals or certified POS; Vif stores references only. Do not write card numbers on paper or in tickets.
4. **No secrets or PII in escalation messages.** Attach the redacted `/observability` log bundle + diagnostics instead; use check/intent/ticket/trace IDs, not guest names/emails/cards.
5. **When in doubt, fall back to the certified POS** (RB-17) and preserve Vif/hub data for reconciliation. Do not delete queues, tickets, audit rows, or local hub data.
6. **Record times and IDs.** Each runbook ends with evidence to capture; P0/P1 incidents require an incident log and post-mortem within 24 h.

## Runbook index

Every runbook has the required sections **Trigger, Symptoms, Steps, Owner, Escalation, Rollback** and is reviewed after every P0/P1 incident and before each shadow service.

| Code | Runbook | Owner | Escalation | Fallback |
| --- | --- | --- | --- | --- |
| RB-01 | [Open service](./open-service.md) | Manager on duty | Pilot lead (P1) / engineering on-call (P0) | [RB-17](./certified-pos-fallback.md) |
| RB-02 | [Close service and reconcile](./close-service.md) | Manager on duty / accountant | Pilot lead / engineering on-call | [RB-17](./certified-pos-fallback.md) |
| RB-03 | [WAN outage](./wan-outage.md) | Manager on duty + Vif pilot lead | Pilot lead (P1) / engineering on-call & owner (P0) | [RB-17](./certified-pos-fallback.md) |
| RB-04 | [Hub restart](./hub-restart.md) | Vif engineering on-call / pilot lead | Pilot lead & engineering on-call (P1) / owner (P0) | [RB-17](./certified-pos-fallback.md) |
| RB-05 | [Printer failure](./printer-failure.md) | Kitchen lead / manager on duty | Pilot lead & engineering on-call (P1) | [RB-17](./certified-pos-fallback.md) |
| RB-06 | [Payment terminal failure](./payment-terminal-failure.md) | Server + manager on duty / accountant | Pilot lead (P1) / engineering on-call & owner (P0) | [RB-17](./certified-pos-fallback.md) |
| RB-07 | [Lightspeed POS sync failure](./pos-sync-failure.md) | Manager on duty / accountant | Pilot lead & engineering on-call (P1) / owner (P0) | [RB-17](./certified-pos-fallback.md) |
| RB-08 | [Duplicate order](./duplicate-order.md) | Server / manager on duty | Pilot lead & engineering on-call (P1) / owner (P0) | [RB-17](./certified-pos-fallback.md) |
| RB-09 | [Payment stuck or unknown](./payment-stuck-unknown.md) | Server + manager on duty / accountant | Pilot lead (P1) / engineering on-call & owner (P0) | [RB-17](./certified-pos-fallback.md) |
| RB-10 | [KDS offline](./kds-offline.md) | Kitchen lead + manager on duty | Pilot lead & engineering on-call (P1) / owner (P0) | [RB-17](./certified-pos-fallback.md) |
| RB-11 | [No-show and waitlist promotion](./no-show-waitlist.md) | Host on duty (Camille Tremblay) / manager | Pilot lead (P1 system failure) / manager overrides | [RB-17](./certified-pos-fallback.md) |
| RB-12 | [86 miscommunication](./86-miscommunication.md) | Kitchen lead / chef | Pilot lead & engineering on-call (P1) / P0 safety | [RB-17](./certified-pos-fallback.md) |
| RB-13 | [Allergen incident](./allergen-incident.md) | Manager on duty + chef | Emergency services + owner + pilot lead (P0) | - |
| RB-14 | [Guest data request](./guest-data-request.md) | Privacy Officer (Élise Bouchard) / manager | Privacy Officer immediately / engineering on-call & owner (P0 breach) | - |
| RB-15 | [Security incident](./security-incident.md) | Vif engineering on-call + Privacy Officer | Engineering on-call + pilot lead + owner / Privacy Officer (P0) | [RB-17](./certified-pos-fallback.md) |
| RB-16 | [Support escalation](./support-escalation.md) | Manager on duty / Vif pilot lead | Pilot lead -> engineering on-call -> backup; Privacy Officer for PII | [RB-17](./certified-pos-fallback.md) |
| RB-17 | [Certified POS fallback](./certified-pos-fallback.md) | Owner / manager on duty | Pilot lead + engineering on-call (P0) / accountant reconciliation | - |

The 15 required PLAN §10.4 runbooks are covered by RB-01 through RB-15; RB-16 adds the support escalation procedure and RB-17 documents the certified POS fallback required by the pilot.

## Quick severity guide

| Severity | Response | Examples |
| --- | --- | --- |
| **P0** | Phone page immediately (24/7); 5 min target | Service down, payments unusable, lost/double-charged order, data breach, allergen emergency |
| **P1** | Chat/phone during service hours; 15 min target | Sync backlog/DLQ, KDS offline during service, hub offline, payment failure spike, POS sync failure |
| **P2** | Next business day email | Single declined payment, non-service degradation, documentation/policy question |

See [`on-call.md`](./on-call.md) for contacts, hours, paging tree, and handoff.

## Certified POS fallback summary

If Vif or the LAN hub cannot safely run service (cloud + hub down, KDS + printers unusable, payment/legal-bill risk, or data integrity uncertain), switch to the **certified POS fallback** per [RB-17](./certified-pos-fallback.md):

- Primary: **Lightspeed Restaurant K-Series** (certified Quebec SRS/POS assumed for pilot).
- Secondary: **Auphan or Maitre'D** certified POS.
- Last resort: **manual check opening in the certified POS**.
- Legal bills are always issued by the certified POS/SRS, never by Vif.
- Reconcile Vif/certified POS/Moneris totals within **$0.01** before returning to Vif or closing the incident.

## Ownership and review

| Area | Primary owner | Backup |
| --- | --- | --- |
| Service open/close and floor | Manager on duty | Camille Tremblay (host / pilot champion) |
| Kitchen, KDS, 86, allergens | Marc-Antoine Roy (chef / kitchen lead) | Manager on duty |
| Payments and reconciliation | Manager on duty | Accountant |
| POS sync / certified POS | Manager on duty | Vif engineering on-call |
| Hub / network / observability | Vif engineering on-call | Vif pilot lead |
| Privacy and security incidents | Élise Bouchard (Privacy Officer / owner) | Vif engineering on-call |
| Pilot escalation and tabletop | Vif pilot lead | Restaurant owner |

Review cadence: before each shadow/live service, after every P0/P1 incident, and whenever a runbook step changes. The automated audit (`pnpm test:runbooks`) enforces required sections, coverage, links, on-call contacts/hours, fallback documentation, and tabletop sign-off.
