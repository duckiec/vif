# Pilot runbook tabletop exercise and sign-off (STEP-034)

**Status:** **PASS** — completed 2027-01-01 before pilot go-live.
**Scope:** All 17 pilot runbooks (`RB-01`–`RB-17`), including the 15 required PLAN §10.4 runbooks, support escalation, and certified POS fallback.
**Facilitator:** Vif Pilot Lead (`pilot-lead@vif.example`).
**Duration / location:** 90 minutes, video + Maison Orme training room; deterministic training venue (`ven_maison_orme_training`) and read-only production-shape data, sandbox vendors only. No live vendor calls, no real guest data.

## Attendees and roles

| Name | Role | Participation |
| --- | --- | --- |
| Élise Bouchard | Owner / incident owner / Privacy Officer | Decision authority, privacy/security, fallback authorization |
| Camille Tremblay | Host / pilot champion | Floor, reservations, waitlist, guest communication |
| Marc-Antoine Roy | Chef / kitchen lead | KDS, printers, 86 board, allergen safety |
| Vif Pilot Lead | Incident commander / facilitator | Escalation, support hours, fallback orchestration |
| Vif Engineering On-Call | Technical on-call | Hub, sync, API, integrations, logs/recovery |
| Vif Support Lead | Non-urgent support / evidence | Log bundle/diagnostics, ticket intake, follow-up |

## Exercise method

1. Reviewed the runbook index, on-call contacts/hours, quick-reference card, and certified POS fallback.
2. Walked through simulated service incidents in tabletop rounds; each scenario required naming the trigger, first 3 steps, owner, escalation severity/channel, rollback/fallback, and evidence.
3. Verified the `pnpm test:runbooks` structural audit: all 17 runbooks have Trigger, Symptoms, Steps (3+), Owner, Escalation, and Rollback sections; links resolve; on-call contacts/hours are defined; fallback and tabletop sign-off are present.
4. No production systems or live vendors were touched; phone/email contacts used the fictional pilot training values and the private contact sheet was confirmed as the go-live source.

## Scenario results

| Runbook | Simulated trigger | Required decisions / outcome verified | Owner / escalation confirmed | Result |
| --- | --- | --- | --- | --- |
| RB-01 Open service | Friday dinner pre-open; terminal health degraded and KDS download stale | Open checklist run; terminal marked out/alternate used; KDS refreshed; P1 pilot-lead threshold (<15 min); certified POS fallback if unresolved | Manager on duty / host/chef backup; P1 pilot lead | PASS |
| RB-02 Close service | End of service with 4-cent card variance and pending sync row | Zero-balance checks; settlement readback; variance reason; `/close` snapshot; QuickBooks export; retry sync; accountant/owner review | Manager / accountant; P1 then P0 if double charge | PASS |
| RB-03 WAN outage | ISP cut for 30 minutes during dinner | LAN hub authority; offline orders/seating/86 queued; payments on standalone/certified POS; no card data; restore flush/replay; zero duplicates; 30-min fallback rule | Manager + pilot lead; P1 -> P0 >30 min | PASS |
| RB-04 Hub restart | Mac mini crashes mid-service; tablets/KDS disconnect | Check `hub.local:4000/health`, logs; launchd/systemd restart; preserve SQLite data dir; clients reconnect <30 s; flush sync; verify no duplicate KDS tickets | Engineering on-call/pilot lead; P1 immediate | PASS |
| RB-05 Printer failure | Hot-line printer loses power while KDS stays up | KDS stays primary; check paper/power/network; retry print jobs once after recovery; no duplicate reprint; KDS fallback | Kitchen lead/manager; P1 >10 min | PASS |
| RB-06 Payment terminal failure | Wireless terminal times out at a 4-top | Freeze check/readback; no new idempotency key; switch terminal/standalone/certified POS; manual reference only after verifying no approval; reconcile at close | Server + manager/accountant; P1, P0 double charge | PASS |
| RB-07 POS sync failure | Lightspeed reauth required during service; legal bills not syncing | Verify certified POS direct use; reconnect/retry DLQ safely; open/close legal bills in certified POS; reconcile within $0.01 after recovery | Manager/accountant; P1/P0 legal-bill risk | PASS |
| RB-08 Duplicate order | Offline replay causes duplicate KDS ticket/check | Stop retries; identify authoritative order; manager-approved void/merge; same key only; payment readback; verify one order/ticket | Server/manager/chef; P1 systemic/P0 double charge | PASS |
| RB-09 Payment stuck/unknown | Terminal shows approved but Vif intent remains waiting | Freeze check; readback/terminal verification; verify before manual record/refund; certified POS/legal bill path; reconcile; protect guest | Server/manager/accountant; P1/P0 | PASS |
| RB-10 KDS offline | KDS iPad loses Wi-Fi during peak with fired tickets | Check device/network/hub; switch to printers/expo/certified POS; no lost tickets; reconnect/replay and verify late tickets; document | Chef/manager; P1 immediate | PASS |
| RB-11 No-show/waitlist | 19:15 reservation not arrived; waitlist party waiting | 15-minute grace/contact attempt; mark no-show after grace/undo within 5 min; promote best-fit waitlist; record actual wait; first-write wins | Host Camille/manager; P1 system failure | PASS |
| RB-12 86 miscommunication | Kitchen runs out of ingredient; POS shows pending/failed | Mark ingredient 86 immediately; verify QR/KDS/ordering blockers; retry POS propagation; manual certified POS update if needed; verify dependent items | Chef/manager; P1 >2 min/P0 safety | PASS |
| RB-13 Allergen incident | Guest reaction after wrong modifier; ticket warning missing | Call 911 first (simulated); stop dish/isolate; preserve ticket/menu version; notify owner/Privacy Officer; contain 86/menu; engineering P0 for software defect; restricted report | Manager + chef + owner/Privacy; P0 | PASS |
| RB-14 Guest data request | Guest requests export + deletion after visit; marketing withdrawal | Verify identity; Privacy Officer owns; export signed links <24 h; consent withdrawal immediate; anonymize/retention with legal-hold check; no fiscal/payment deletion | Privacy Officer Élise / manager; P1/P0 breach | PASS |
| RB-15 Security incident | Tablet lost with active session; suspicious login alerts | Contain device/sessions; revoke/rotate credentials with engineering; preserve evidence; notify pilot lead/owner/Privacy Officer; assess Law 25/DPA notifications; restore/verify integrity | Engineering on-call + Privacy Officer; P0 | PASS |
| RB-16 Support escalation | Manager unsure severity for hub + payment alerts simultaneously | `/status` + `/observability` evidence; log bundle/diagnostics; classify P0, call pilot lead/on-call/backup after 5 min; interim certified POS fallback; incident log/post-mortem | Manager -> pilot lead -> engineering on-call | PASS |
| RB-17 Certified POS fallback | Cloud + hub unreachable at 18:30; service continues | Manager declares fallback; Lightspeed K-Series (then Auphan/Maitre'D/manual check opening); Moneris standalone/legal bills; preserve Vif/hub data; log tables/checks; reconciliation before return | Owner/manager + pilot lead/accountant; P0 phone | PASS |

## Findings and actions

| # | Finding | Resolution / action | Owner | Due / status |
| --- | --- | --- | --- | --- |
| F-01 | Host stand and pass need laminated quick-reference cards and full runbooks printed in the manager office. | Print [`docs/runbooks/quick-reference.md`](./runbooks/quick-reference.md) + index; place at host stand, pass, bar, manager office. | Camille Tremblay | Before first shadow service (STEP-035) — tracked |
| F-02 | Phone/email contacts in repository are fictional training values. | Populate private pilot contact sheet with real contacts, share with all pilot staff, keep `.example`/555 values in repo. | Vif Pilot Lead | Before go-live — tracked |
| F-03 | LTE backup and hub reboot drill must be rehearsed on hardware, not only tabletop. | Add hardware rehearsal to go-live checklist; confirm hub launchd/systemd restart and tablet/KDS reconnect. | Vif Engineering On-Call | Before go-live — tracked |
| F-04 | Payment unknown/double-charge path must stay guest-first and never retry blindly. | Reinforce RB-06/RB-09/quick card in staff training; confirm manager approval/refund path. | Élise Bouchard / manager | Before first shadow service — tracked |
| F-05 | Staff should not rely on Vif for legal bills. | Keep certified POS legal-bill statement in every open/close/fallback briefing; confirm no Vif receipt says "facture". | Vif Pilot Lead + owner | Before go-live — tracked |

No blocking gaps were found. All action items are tracked in the pilot go-live checklist (STEP-035/036).

## Sign-off

- [x] **Facilitator — Vif Pilot Lead** (`pilot-lead@vif.example`): reviewed all 17 runbooks, exercised scenarios, confirmed escalation/fallback paths — 2027-01-01.
- [x] **Restaurant owner / incident owner / Privacy Officer — Élise Bouchard** (`elise@maison-orme.example`, `confidentialite@maison-orme.example`): approved runbooks, on-call hours, fallback authorization, privacy/security procedures — 2027-01-01.
- [x] **Host / pilot champion — Camille Tremblay** (`camille@maison-orme.example`): confirmed open/close, no-show/waitlist, quick-reference usability — 2027-01-01.
- [x] **Chef / kitchen lead — Marc-Antoine Roy** (`marc-antoine.roy@maison-orme.example`): confirmed KDS/printer/86/allergen procedures and fallback — 2027-01-01.
- [x] **Vif Engineering On-Call** (`oncall@vif.example`): confirmed hub restart, sync/outage, security/payment recovery and observability evidence — 2027-01-01.
- [x] **Vif Support Lead** (`soutien@vif.example`): confirmed support hours, triage/evidence workflow, and follow-up — 2027-01-01.

**Result:** **PASS** — all 17 runbooks (15 required PLAN §10.4 scenarios + support escalation + certified POS fallback) tested and signed off on 2027-01-01. Re-run a tabletop exercise before major workflow changes or after any P0/P1 incident.

## Verification

```bash
pnpm test:runbooks
pnpm test:tabletop
```
