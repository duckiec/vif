# RB-16 - Support escalation

**Owner:** Manager on duty (first responder); Vif pilot lead (incident commander); Vif engineering on-call (technical owner).
**Escalation:** P0 phone immediately (5 min target, 24/7); P1 chat/phone during service (15 min); P2 next business day email; backup after 5 min unanswered.
**Last tested:** 2027-01-01 tabletop exercise.

## Trigger

Any alert or staff report not resolved by the first-response steps in the applicable runbook; unsure which runbook applies; P0/P1/P2 classification needed; repeat incident; vendor/hardware escalation; guest/accountant/owner needs status; after-hours P0.

## Symptoms

- Active alert on `/observability`, degraded `/status`, staff reports issue on host/server/KDS/printer/terminal/POS/hub; runbook step blocked; incident lasting beyond service tolerance; suspected security/privacy breach; multiple tables/guests affected.
- Staff uncertain who owns or how urgent the issue is.

## Steps

1. **Triage and gather facts:** check `/status`, manager `/observability` (five components/alerts), and relevant runbook(s); record time, venue/device/surface, guest/business impact, check/order/intent/ticket IDs, trace ID, alert rule IDs, steps already tried. Never include passwords/tokens/card data or unnecessary guest PII in chat/tickets.
2. **Classify severity:** P0 (service down, payments unusable, lost/double-charged order, breach, allergen emergency) -> phone page immediately; P1 (sync backlog/DLQ, KDS offline during service, hub offline, payment failure spike, POS sync failure) -> chat/phone during service, 15 min response; P2 (single decline, non-service degradation, question) -> email next business day. Follow [`on-call.md`](./on-call.md).
3. **Escalate chain:** manager on duty -> Vif pilot lead `514-555-0101` / `pilot-lead@vif.example` (incident commander) -> engineering on-call `514-555-0102` / `oncall@vif.example`; if no answer in **5 min** call backup `514-555-0103` / `oncall-backup@vif.example`; notify owner Élise Bouchard `514-555-0110` for guest/payment/legal impact and Privacy Officer `confidentialite@maison-orme.example` for PII/security; accountant for settlement.
4. **Prepare evidence:** if system reachable, `/observability` **Exporter le paquet de journaux** + **Télécharger le diagnostic** (owner/manager), attach to incident/ticket; redaction policy `vif-log-bundle-v1` removes secrets/PII. Include time range, surfaces, IDs, screenshots if needed (no PII/secrets). If system unreachable, note outage and device state; do not paste `.env`/secrets.
5. **Apply interim fallback:** keep service safe using runbook fallback (certified POS [RB-17](./certified-pos-fallback.md), printers/KDS/paper, standalone terminal) and tell guests/staff; document fallback period/tables/checks.
6. **Handoff and communication:** confirm receipt/owner/ETA; provide concise status updates (impact, actions, next update time) to manager/owner; stay on channel until handoff/recovery. Do not promise root cause before verified.
7. **Close incident:** verify recovery (health/status, sync drained, no duplicates/payments reconciled), record timeline/root cause/actions, confirm P0/P1 post-mortem within 24 h, and update runbooks/tests if a gap.
8. **Review and improve:** daily 15-minute standup covers open incidents/P2 actions; follow up with guest/owner as needed.

## Owner

- **Manager on duty:** first responder, severity recommendation, on-site coordination, evidence/fallback execution.
- **Vif pilot lead:** incident commander for P0/P1, escalation/vendor/owner communication, decision to fallback/extend support.
- **Vif engineering on-call:** technical diagnosis/recovery, hub/API/sync/integrations/logs.
- **Owner/Privacy Officer:** guest/legal/privacy decisions; accountant: reconciliation.

## Escalation

- **P0:** phone engineering on-call `514-555-0102` and pilot lead `514-555-0101` immediately; backup `514-555-0103` after 5 min; owner `514-555-0110`; 911 first for medical/emergency.
- **P1:** WhatsApp/Slack/phone during service hours; pilot lead/engineering 15 min target; if unresolved beyond service or escalating to P0 use phone/backup.
- **P2:** email `soutien@vif.example` (Mon-Fri 09:00-17:00 ET, next business day).
- Privacy/security immediately loops in Privacy Officer; don't send secrets/PII. See [`on-call.md`](./on-call.md) for full hours/contacts.

## Rollback

If interim fallback is active, return to Vif only when health/status is healthy, sync pending/failed/DLQ = 0, no duplicates/double charges, and reconciliation is within **$0.01**. If recovery fails or uncertainty remains, stay on certified POS ([RB-17](./certified-pos-fallback.md)) and keep Vif data preserved; reopen incident if symptoms recur. Remove temporary access/fallback notes after closure.

## Evidence and review

- Incident record: severity, times (detect/response/escalation/recovery), contacts reached, trace/IDs, log bundle/diagnostics if available, fallback/actions, guest/reconciliation outcome, post-mortem link/actions.
- Review escalation times/contacts at daily standup and every post-mortem; keep private contact sheet/laminated quick card current; verify `pnpm test:runbooks` includes this runbook and on-call/tabletop sign-off.
- Related: [`on-call.md`](./on-call.md), [`quick-reference.md`](./quick-reference.md), [RB-17 certified POS fallback](./certified-pos-fallback.md), [`docs/support-runbook.md`](../support-runbook.md).
