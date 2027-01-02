# RB-13 - Allergen incident

**Owner:** Manager on duty + chef Marc-Antoine Roy (primary); Privacy Officer Élise Bouchard for records/notification; server/host support.
**Escalation:** P0 — call emergency services first for medical symptoms, then owner + pilot lead + engineering on-call; preserve evidence.
**Last tested:** 2027-01-01 tabletop exercise.

## Trigger

A guest reports an allergic reaction or suspected exposure; staff discover a dish/ticket/order contained an unlisted or wrong allergen; a guest's allergy flag was missed/miscommunicated; recipe/allergen matrix or modifier data is suspected wrong.

## Symptoms

- Guest symptoms (rash, swelling, breathing difficulty, nausea, etc.) after eating/drinking; wrong dish/modifier served; KDS/order ticket missing guest allergy banner or item allergen line; server/kitchen uncertainty about ingredients; recipe/modifier mismatch; cross-contact concern.

## Steps

1. **Safety first — medical emergency:** if any breathing difficulty, facial/throat swelling, widespread reaction, or severe symptoms, **call 911/emergency services immediately** and follow first aid/venue emergency protocol (e.g., assist with prescribed epinephrine auto-injector if trained and appropriate). Do not delay medical care for documentation or system steps.
2. **Stop and isolate:** stop service of the suspected dish/beverage; remove/keep remaining food/drink and packaging; alert chef/manager; do not let others consume suspect batch; mark item 86 if ongoing risk per [RB-12](./86-miscommunication.md) once safety handled.
3. **Identify and record facts:** table/check/order/ticket/guest profile, dish/menu item/modifiers, allergen(s) declared/listed, preparation/station/staff/time, guest symptoms/reported action and medical help called. Use guest/check IDs; record only necessary health details in a restricted incident report (not broad chat/social; no card data/secrets).
4. **Preserve evidence:** keep KDS tickets/order/check/printouts (or screenshots), recipe/modifier/allergen matrix version, kitchen prep notes; do not alter/delete tickets, menu versions, audit rows, or system logs. Export `/observability` bundle if system data involved (no PII/secrets).
5. **Notify and care:** manager speaks with guest/companion calmly, provides water/comfort within safety, documents follow-up; owner/Privacy Officer notified without undue delay (privacy incident/legal review if personal info/health info mishandled); insurance/regulator as required by owner/counsel.
6. **Kitchen/menu containment:** chef verifies recipe and all affected menu items/modifiers; correct allergen data/matrix if wrong, retrain affected staff, update 86/availability until safe; keep dish off menu until verified; test ordering/KDS/QR warnings after data fix.
7. **Escalate technical defect:** if software missed guest allergy flag/ticket warning or displayed wrong allergen data, escalate P0 to Vif pilot lead/engineering on-call; preserve trace/version; engineering will investigate and add regression test.
8. **Follow-up:** manager/owner follows up with guest per policy; complete incident report within 24 h; review at post-incident; update runbook/training if procedure gap.

## Owner

- **Manager on duty:** incident lead, guest communication/care, escalation, evidence/incident report.
- **Chef / kitchen lead:** kitchen containment, recipe/allergen verification, staff retraining, menu/86 decision.
- **Server/host:** immediate guest support, calling manager/emergency services, accurate facts.
- **Privacy Officer (Élise Bouchard):** privacy/health-information handling, notification decisions if personal information affected.
- **Vif engineering on-call:** software/allergen data/ticket defect investigation.

## Escalation

- **P0 immediately:** medical emergency -> **911/emergency services first**, then call owner Élise Bouchard (`514-555-0110`), Vif pilot lead (`514-555-0101`), engineering on-call (`514-555-0102`) if software involved; notify Privacy Officer (`confidentialite@maison-orme.example`) for personal/health information handling.
- Do not wait for business hours or chat for medical emergency. Do not include unnecessary health details/PII in group chat or tickets; keep incident report restricted.
- Regulatory/insurer notification handled by owner/counsel/Privacy Officer per `docs/pia.md`/`docs/compliance.md`.

## Rollback

Do not "roll back" medical care or evidence. After chef/owner confirmation that recipe/allergen data and kitchen process are safe, restore the item/availability on `/86` with note and verify QR/KDS/ordering/modifier warnings; if software/data defect, roll back to previous verified menu version/known-good data under manager/engineering guidance and document. If Vif allergen flags cannot be trusted during service, use certified POS/paper/verbal allergen controls ([RB-17](./certified-pos-fallback.md)) until verified; never serve an item with uncertain allergen status.

## Evidence and review

- Incident report (restricted): time, guest/table/check IDs, dish/modifiers, declared/listed allergens, symptoms/actions/911 call time, staff/station, follow-up; ticket/recipe/menu version evidence; witness notes.
- Preserve KDS/order/print/audit records; export log bundle only if needed (redacted); post-incident review within 24 h; update menu/allergen matrix/training/runbook and add regression test for any software fix.
- References: [`docs/compliance.md`](../compliance.md), [`docs/pia.md`](../pia.md), allergen disclaimers in booking/QR/menu/KDS/tablet.
