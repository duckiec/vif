# RB-14 - Guest data request

**Owner:** Privacy Officer Élise Bouchard (primary); manager/owner performing authorized Guest CRM actions; all staff route requests.
**Escalation:** Privacy Officer immediately for ambiguous/legal-hold/breach; P0 security breach -> [RB-15](./security-incident.md); P1/P2 support as needed.
**Last tested:** 2027-01-01 tabletop exercise.

## Trigger

A guest or their authorized representative requests access/portability (copy/export), correction, deletion/anonymization, or consent withdrawal; a privacy complaint/opt-out arrives; staff discover an export link/request issue; suspected unauthorized access or data breach.

## Symptoms

- Request received by email (`confidentialite@maison-orme.example`), phone, in person, or web/reservation channel; guest asks what data is held or wants marketing stopped; request to delete guest profile; expired export link; legal hold conflict; or complaint to Privacy Officer/CAI.
- Possible breach signal: export link shared insecurely, wrong guest profile sent, unauthorized staff access, lost device with guest data.

## Steps

1. **Intake and verify identity:** record request date, channel, requester, and scope in the privacy request log (minimal personal data). Verify identity by matching at least two reservation/guest contact details (name + reservation code/phone/email); if ambiguous, refuse disclosure and escalate to Privacy Officer (`confidentialite@maison-orme.example`).
2. **Route to Privacy Officer/owner:** forward to Privacy Officer and assign owner/manager for Guest CRM action. Do not disclose profile/data until verified; do not use normal group chat for personal data.
3. **Access/portability:** authorized owner/manager opens `/guests`, finds verified profile, triggers **Export** (`POST /v1/venues/:venueId/guests/:id/export`) to produce structured JSON/CSV signed links (valid **15 minutes**); deliver securely to verified contact/channel, target **< 24 hours**; log delivery and expire/remove temporary files/links.
4. **Correction:** authorized staff edit profile fields, notes, tags, allergies per guest request; confirm accurate changes and audit `guest.updated`/consent events; notify Privacy Officer; do not rewrite historical audit/fiscal records.
5. **Consent withdrawal:** toggle consent switches in Guest CRM or process STOP/unsubscribe; confirm marketing blocked immediately and transactional remains on legitimate-purpose basis unless explicitly denied; log consent change.
6. **Deletion/anonymization:** owner/manager uses **Anonymize** (`POST .../guests/:id/anonymize`) with confirm; if guest has open reservations/sessions/waitlist, profile is flagged and retention job anonymizes after activity ends; **legal hold** blocks deletion until released; preserve fiscal (6 years)/payment refs (7 years)/audit (24 months+). Confirm completion/status to requester per policy.
7. **Breach/incident path:** if personal information was disclosed/accessed/lost, or request indicates breach, do not delete evidence; follow [RB-15](./security-incident.md) immediately, notify Privacy Officer/owner (within 24 h processor DPA; Law 25/CAI/individual notice per `docs/pia.md` §10).
8. **Record and follow up:** update privacy request register/audit trail with decision/actions/completion; target response within 24 business hours (access target) and deletion ≤30 days; report recurring issues or system defects to pilot lead/engineering.

## Owner

- **Privacy Officer (Élise Bouchard):** owns legal/privacy assessment, identity/ambiguity decisions, breach/notification, final response.
- **Owner/manager:** executes authorized Guest CRM export/correction/anonymize/consent changes; confirms identity and delivery.
- **All staff:** immediately route requests; never sell/export guest data outside approved tools.
- **Vif engineering on-call:** export/retention/access defects or security incident.

## Escalation

- **Privacy Officer immediately** for unverified/ambiguous requests, legal hold, suspected breach, media/CAI/legal escalation. Use `confidentialite@maison-orme.example` (514-555-0110) and owner `elise@maison-orme.example`.
- **P0 security incident/breach:** follow [RB-15](./security-incident.md): call engineering on-call (`514-555-0102`; backup `514-555-0103` after 5 min) and pilot lead (`514-555-0101`).
- **P1/P2 system issues** (export/share link/retention job failure): pilot lead/support per [RB-16](./support-escalation.md); preserve logs (redacted) and trace ID.
- Regulatory/legal notifications are made only by Privacy Officer/owner/counsel, not staff.

## Rollback

Withdrawal: guest may re-consent later through verified channel; restore consent switch/log accordingly. Mistaken correction: correct profile and audit; do not alter historic audit. Mistaken anonymization is irreversible; preserve audit/evidence, notify Privacy Officer immediately, follow incident/breach procedure if data loss/disclosure; do not recreate PII from memory/paper. Legal hold prevents deletion; release only via owner/manager with reason and audit. Never delete audit/fiscal/payment records.

## Evidence and review

- Request register: date/channel/identity verification/scope/decision/actions/completion; audit rows (`guest.exported`/`guest.updated`/`guest.anonymized`/`guest.consent_updated`/`guest.legal_hold_changed`); export metadata (not raw PII); breach report if applicable.
- Review access target (<24 h) and deletion target (≤30 days) with Privacy Officer; check `docs/pia.md` §6/§10 and `docs/compliance.md`.
- Related: [`docs/pia.md`](../pia.md), [`docs/compliance.md`](../compliance.md), [RB-15 security incident](./security-incident.md).
