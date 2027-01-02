# RB-15 - Security incident

**Owner:** Vif engineering on-call + Privacy Officer Élise Bouchard (primary); owner/manager on site support; Vif pilot lead incident commander.
**Escalation:** P0 immediately. Notify engineering on-call primary/backup, pilot lead, and owner/Privacy Officer; call emergency services for a physical threat.
**Last tested:** 2027-01-01 tabletop exercise.

## Trigger

Suspected or confirmed compromise: suspicious login/MFA/password attack, unauthorized access or cross-tenant data, lost/stolen/misplaced iPad/KDS/hub, exposed token/webhook secret/integration credential, unexpected role/owner/staff change, malicious/abnormal API or webhook activity, malware/ransomware, or any personal-data breach.

## Symptoms

- Unusual `auth.login`/`rbac.denied`/privileged audit entries, alert/Sentry/OTLP anomaly, user reports strange session/device, lost device or password shared insecurely, webhook signature failures/spoofing, integration token revoked/reauth storm, unexpected menu/price/check/payment changes, data appearing outside venue/tenant, or suspicious network traffic.
- Physical security: missing/stolen device, unlocked session on unattended terminal, unknown person in back office.

## Steps

1. **Contain immediately:** if physical threat call 911. For suspected account/device compromise: sign out/revoke sessions on the device, remove/lock the device, have owner/manager change affected roles/credentials via staff console where possible, disconnect suspicious device/network; for credential/token leak rotate the affected secret via Fly secrets/provider settings with engineering (never paste secret values into chat/tickets). Preserve evidence; do not wipe/reboot compromised devices unless required for safety.
2. **Preserve logs and evidence:** export redacted `/observability` log bundle/diagnostics if available (or ask engineering), capture screenshots/time/device/user/action IDs/trace IDs, note what data/actions may be affected. Do not delete audit rows, sessions, DB tables, or logs; do not run destructive DB commands.
3. **Notify and assemble incident team:** P0 call engineering on-call (`514-555-0102`, backup `514-555-0103` after 5 min), pilot lead (`514-555-0101`), owner/Privacy Officer (`514-555-0110` / `confidentialite@maison-orme.example`). Incident commander = pilot lead; technical lead = engineering on-call; privacy lead = Privacy Officer.
4. **Scope and assess:** engineering/Privacy Officer determine affected tenants/venues/guests/staff, data categories (guest/contact/allergy/payment refs/fiscal/staff/auth), cause, duration, exposure, and whether breach notification/legal holds apply. Check RLS/tenant isolation, audit trail, backups, and any suspicious integrations/webhooks.
5. **Eradicate and recover:** fix vulnerability, rotate/revoke credentials and sessions/tokens, remove unauthorized access/roles, restore corrupted data from backups per warden/restore runbook if needed (`../reliability.md` PITR RTO/RPO), verify RLS/audit integrity and services healthy (`/health`, `/status`, `/observability`). Keep Vif read-only or use certified POS fallback ([RB-17](./certified-pos-fallback.md)) if service integrity uncertain.
6. **Notify:** Privacy Officer/owner decide Law 25/CAI/individual notification and DPA processor notification **within 24 hours** where required; notify payment/terminal/POS vendors if their scope could be affected (never share card data/secrets); document decision rationale even if no notice required. Only authorized spokesperson (owner/pilot lead) communicates externally.
7. **Guest/staff care and continuity:** manager handles immediate guest/staff safety and communicates only verified facts; preserve service via certified POS/paper during remediation ([RB-17](./certified-pos-fallback.md)); avoid speculation in chat.
8. **Post-incident:** P0/P1 post-mortem within 24 h; update threat model/runbook/tests, close temporary access/changes, confirm credential rotation and monitor for recurrence; record incident register entry.

## Owner

- **Vif engineering on-call:** technical containment, investigation, secret rotation, recovery, evidence preservation.
- **Privacy Officer (Élise Bouchard):** breach assessment, notification decisions, guest/regulator communication, privacy register.
- **Vif pilot lead:** incident commander, coordination with owner/vendors, status updates.
- **Owner/manager on site:** physical/account access containment, staff/guest safety, fallback decision.

## Escalation

- **P0 immediate 24/7:** engineering on-call `514-555-0102`; backup `514-555-0103` if no answer within 5 min; pilot lead `514-555-0101`; owner/Privacy Officer `514-555-0110` / `confidentialite@maison-orme.example`.
- Law enforcement/emergency: 911 for immediate danger/physical crime; owner/pilot lead coordinate legal counsel/insurer/CAI notifications.
- Do not discuss confidential details in public channels/group chat; use private call/incident bridge and minimal facts.

## Rollback

Contain and restore safely: revoke/rotate compromised credentials/tokens, revert unauthorized changes via audit/rollback, restore affected database from verified backup/PITR (**RPO ≤ 5 min, RTO ≤ 60 min**) with engineering/owner approval, then validate RLS/audit/fiscal/payment integrity and health. If Vif integrity cannot be trusted, keep certified POS ([RB-17](./certified-pos-fallback.md)) as the active system until engineering/owner clear it; do not restore over live data without confirming backup point and preventing double writes. Remove temporary access/test credentials after recovery.

## Evidence and review

- Incident log: detection time, reporter, affected systems/data/users/guests, containment/revocation actions, secret rotation confirmation (no secret values), backup/restore refs, notifications/decisions, recovery validation.
- Preserve audit/log bundle/Sentry/OTLP refs and device evidence; post-mortem/actions within 24 h; update [`docs/security.md`](../security.md)/[`docs/pia.md`](../pia.md) and add regression tests.
- References: [`docs/security.md`](../security.md), [`docs/pia.md`](../pia.md), [`docs/dpa.md`](../dpa.md), [`docs/reliability.md`](../reliability.md), [RB-14 guest data](./guest-data-request.md).
