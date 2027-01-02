# Vif — Acceptance Tests & RBAC Matrix

> **Status:** Plan complete. Tests are implemented progressively from `STEP-005` onward; this file is the source of truth for expected behavior.
> **Fixtures:** deterministic Maison Orme seed (`docs/maison-orme.md` §9; RNG `MAISON-ORME-2026`).
> **Conventions:** IDs are stable. A step is `DONE` only when its referenced tests pass. Tests never hit real Lightspeed, Moneris, Twilio, Postmark, or Stripe endpoints; sandbox or contract fakes only.

**Levels:** `U` unit · `I` integration (DB/queue) · `E` E2E (Playwright/Maestro) · `C` contract · `M` manual · `P` performance.

---

## 1. RBAC matrix

**Legend:** ✓ allowed · △ allowed with manager approval (PIN + reason + audit) · `own` allowed only for own orders/checks · `R` read-only · `bar` only bar-category items · ✗ denied (UI hides or locks with explanation; API returns 403).

**Roles:** `owner` · `manager` (GM) · `host` · `server` · `bartender` · `kitchen_manager` · `kitchen` · `accountant`.

| Action                                 | owner | manager |  host   | server | bartender | kitchen_mgr | kitchen | accountant |
| -------------------------------------- | :---: | :-----: | :-----: | :----: | :-------: | :---------: | :-----: | :--------: |
| View host board                        |   ✓   |    ✓    |    ✓    |   R    |     R     |      R      |    ✗    |     ✗      |
| Seat / transfer / merge tables         |   ✓   |    ✓    |    ✓    |   ✗    |     ✗     |      ✗      |    ✗    |     ✗      |
| Edit / publish floor plan              |   ✓   |    ✓    |    ✗    |   ✗    |     ✗     |      ✗      |    ✗    |     ✗      |
| Create / edit reservation              |   ✓   |    ✓    |    ✓    |   ✗    |     ✗     |      ✗      |    ✗    |     ✗      |
| Cancel reservation                     |   ✓   |    ✓    |    ✓    |   ✗    |     ✗     |      ✗      |    ✗    |     ✗      |
| Mark no-show                           |   ✓   |    ✓    |    ✓    |   ✗    |     ✗     |      ✗      |    ✗    |     ✗      |
| Manage waitlist                        |   ✓   |    ✓    |    ✓    |   ✗    |     ✗     |      ✗      |    ✗    |     ✗      |
| View guest profile                     |   ✓   |    ✓    |    ✓    |   ✓    |     ✓     |      ✗      |    ✗    |     ✗      |
| Edit guest notes / tags                |   ✓   |    ✓    |    ✓    |   ✓    |     ✓     |      ✗      |    ✗    |     ✗      |
| Edit allergies / VIP / merge guests    |   ✓   |    ✓    |    ✓    |   ✗    |     ✗     |      ✗      |    ✗    |     ✗      |
| Export / anonymize guest data          |   ✓   |    ✓    |    ✗    |   ✗    |     ✗     |      ✗      |    ✗    |     ✗      |
| View menu                              |   ✓   |    ✓    |    ✓    |   ✓    |     ✓     |      ✓      |    ✓    |     R      |
| Edit / publish menu                    |   ✓   |    ✓    |    ✗    |   ✗    |     ✗     |      ✓      |    ✗    |     ✗      |
| Mark / restore 86                      |   ✓   |    ✓    |    ✗    |   ✗    |    bar    |      ✓      |    ✓    |     ✗      |
| Take order / send to kitchen           |   ✓   |    ✓    |    ✗    |   ✓    |     ✓     |      ✗      |    ✗    |     ✗      |
| Void item before fire                  |   ✓   |    ✓    |    ✗    |  own   |    own    |      ✗      |    ✗    |     ✗      |
| Void item after fire                   |   ✓   |    ✓    |    ✗    |   △    |     △     |      ✗      |    ✗    |     ✗      |
| Apply discount                         |   ✓   |    ✓    |    ✗    |   △    |     △     |      ✗      |    ✗    |     ✗      |
| Apply comp                             |   ✓   |    ✓    |    ✗    |   △    |     △     |      ✗      |    ✗    |     ✗      |
| Split check                            |   ✓   |    ✓    |    ✗    |   ✓    |     ✓     |      ✗      |    ✗    |     ✗      |
| Take payment                           |   ✓   |    ✓    |    ✗    |   ✓    |     ✓     |      ✗      |    ✗    |     ✗      |
| Refund / void payment                  |   ✓   |    ✓    |    ✗    |   ✗    |     ✗     |      ✗      |    ✗    |     ✗      |
| Close check (zero balance)             |   ✓   |    ✓    |    ✗    |   ✓    |     ✓     |      ✗      |    ✗    |     ✗      |
| Re-open closed check                   |   ✓   |    ✓    |    ✗    |   ✗    |     ✗     |      ✗      |    ✗    |     ✗      |
| Close service day (EOD)                |   ✓   |    ✓    |    ✗    |   ✗    |     ✗     |      ✗      |    ✗    |     R      |
| Re-open service day                    |   ✓   |    ✗    |    ✗    |   ✗    |     ✗     |      ✗      |    ✗    |     ✗      |
| View reports                           |   ✓   |    ✓    | R (ops) |   ✗    |     ✗     | R (menu/86) |    ✗    |     R      |
| Export reports                         |   ✓   |    ✓    |    ✗    |   ✗    |     ✗     |      ✗      |    ✗    |     ✓      |
| View audit log                         |   ✓   |    ✓    |    ✗    |   ✗    |     ✗     |      ✗      |    ✗    |     R      |
| Invite / edit staff (non-owner)        |   ✓   |    ✓    |    ✗    |   ✗    |     ✗     |      ✗      |    ✗    |     ✗      |
| Grant / revoke owner role              |   ✓   |    ✗    |    ✗    |   ✗    |     ✗     |      ✗      |    ✗    |     ✗      |
| Edit venue settings                    |   ✓   |    ✓    |    ✗    |   ✗    |     ✗     |      ✗      |    ✗    |     ✗      |
| Edit tax / tip / service-charge config |   ✓   |    ✓    |    ✗    |   ✗    |     ✗     |      ✗      |    ✗    |     ✗      |
| Manage integrations                    |   ✓   |    ✓    |    ✗    |   ✗    |     ✗     |      ✗      |    ✗    |     ✗      |
| Manage billing                         |   ✓   |    ✗    |    ✗    |   ✗    |     ✗     |      ✗      |    ✗    |     R      |
| View observability                     |   ✓   |    ✓    |    ✗    |   ✗    |     ✗     |      R      |    ✗    |     R      |
| Manage observability (alerts, bundle)  |   ✓   |    ✓    |    ✗    |   ✗    |     ✗     |      ✗      |    ✗    |     ✗      |
| Reset training venue                   |   ✓   |    ✓    |    ✓    |   ✗    |     ✗     |      ✗      |    ✗    |     ✗      |

**Matrix tests (`AT-RBAC-01…12`)**

- Every cell is parameterized against API endpoints and UI visibility: `✓` → 2xx, `△` → 403 without approval token, 2xx with manager approval, `own` → 2xx for own resource / 403 for another server's, `R` → GET 2xx / mutations 403, `bar` → 2xx for bar category / 403 otherwise, `✗` → 403 and no state change.
- Manager approval token is single-use, expires in 5 minutes, bound to action + entity + actor.
- Role changes take effect on the next request (no stale permission cache > 30 s).
- Denied UI actions are hidden or locked with _Demander à un gérant_; never silently fail.

---

## 2. Auth, tenancy, security

| ID         | Given                            | When                                    | Then                                                                   | Level |
| ---------- | -------------------------------- | --------------------------------------- | ---------------------------------------------------------------------- | ----- |
| AT-AUTH-01 | Valid owner credentials          | Login                                   | Session issued; audit `auth.login`; redirect to venue picker/dashboard | I, E  |
| AT-AUTH-02 | Owner with MFA                   | Login                                   | MFA challenge required; no session before TOTP                         | I, E  |
| AT-AUTH-03 | Wrong password ×5 in 15 min      | Login attempts                          | 423 locked for 15 min; generic message; no account enumeration         | I     |
| AT-AUTH-04 | Expired/invalid JWT              | API request                             | 401 RFC 7807; no data leakage                                          | I     |
| AT-AUTH-05 | Server session                   | Call manager endpoint (void after fire) | 403 `forbidden`; no state change                                       | I     |
| AT-AUTH-06 | User A in tenant A               | Read/write any tenant B resource by ID  | 404/403; RLS blocks at DB layer; test also without `WHERE tenant_id`   | I     |
| AT-AUTH-07 | User with venues A and B         | Request venue C                         | 403                                                                    | I     |
| AT-AUTH-08 | Client sends `tenant_id` in body | Create resource                         | Body field ignored; server derives tenant from session                 | I     |
| AT-AUTH-09 | Invite link                      | Accept invite with matching email       | Account created; role applied; invite single-use                       | I, E  |
| AT-AUTH-10 | Manager                          | Attempt to grant owner role             | 403; audit `rbac.denied`                                               | I     |
| AT-AUTH-11 | Any authenticated user           | Logout                                  | Session revoked; refresh token invalid                                 | I     |
| AT-AUTH-12 | Replayed/expired reset token     | Reset password                          | 400; no change                                                         | I     |
| AT-AUTH-13 | Request with 1,000 req/min burst | Rate limit                              | 429 with `Retry-After`; public booking more restrictive                | P     |
| AT-AUTH-14 | Password storage                 | Inspect DB                              | Argon2id hash only; no plaintext in logs                               | I     |
| AT-AUTH-15 | Integration credentials at rest  | Inspect DB                              | Ciphertext only; never returned by API                                 | I     |
| AT-AUTH-16 | Fresh DB, no SMTP configured     | `pnpm bootstrap`                        | First tenant/venue/owner created; one-time credentials printed; demo seed absent | I     |
| AT-AUTH-17 | Account with username, no email  | Login by username or email              | Username-first login works; email nullable; legacy email login/migration compatible | I     |
| AT-AUTH-18 | Staff invite without email       | Create/copy `/invite/<token>`; accept   | Copyable link works with no email sent; username invite creates account and login works | I     |
| AT-AUTH-19 | Locked owner / lost MFA          | `pnpm admin reset-password`             | Password reset; lockout cleared; sessions revoked; optional MFA reset; audited | I     |
| AT-AUTH-20 | Default seed or production seed  | `pnpm db:seed` / `pnpm db:reset`        | Only safe baseline runs; Maison Orme demo data requires explicit `--demo`/`VIF_SEED_DEMO` | I     |

**Security tests (`AT-SEC-01…10`)** — OWASP API Top 10: broken object-level authorization on every `/v1/venues/{venueId}/...` route; mass assignment blocked by Zod whitelists; injection attempts on search/notes (parameterized queries); SSRF on integration URLs; webhook signature verification; CSP/CORS checks; secrets scan; dependency audit no high/critical; audit log append-only (no UPDATE/DELETE grant); PII absent from logs.

---

## 3. Floor and tables

| ID          | Given                                  | When                                     | Then                                                                              | Level |
| ----------- | -------------------------------------- | ---------------------------------------- | --------------------------------------------------------------------------------- | ----- |
| AT-FLOOR-01 | Seed venue                             | GET floors                               | 4 floors, 23 seatable objects, sections A–D, coordinates match seed               | I     |
| AT-FLOOR-02 | Manager in editor                      | Create table, move, resize, rotate, join | Draft saved; validation passes                                                    | U, E  |
| AT-FLOOR-03 | Overlapping tables                     | Publish                                  | Blocked; error lists both labels                                                  | U, E  |
| AT-FLOOR-04 | Duplicate label on same floor          | Publish                                  | Blocked                                                                           | U     |
| AT-FLOOR-05 | Published floor v1                     | Edit and save                            | Draft v2 only; v1 immutable; host still sees v1                                   | I, E  |
| AT-FLOOR-06 | Draft v2                               | Publish                                  | New version; devices update < 5 s; audit `floor.published`                        | I, E  |
| AT-FLOOR-07 | Table free                             | Seat party of 4                          | Session created; state `seated`; tile updates < 2 s; audit `table.session.opened` | I, E  |
| AT-FLOOR-08 | Table with open session                | Seat again (double-tap or second host)   | Only one open session (DB partial unique index + 409 on second)                   | I, E  |
| AT-FLOOR-09 | Table `dirty` / `cleaning` / `blocked` | Attempt seat                             | 409 with state reason; UI explains                                                | I, E  |
| AT-FLOOR-10 | Two tables/checks                      | Transfer                                 | Session + check move atomically; old table dirty; audit                           | I, E  |
| AT-FLOOR-11 | Two open sessions, no payments         | Merge                                    | One session/check; items preserved; audit; seats summed                           | I, E  |
| AT-FLOOR-12 | Session with split/paid check          | Merge                                    | Blocked with explanation                                                          | I, E  |
| AT-FLOOR-13 | Blocked table                          | Block without reason / as server         | Rejected; reason + manager/host required                                          | I     |
| AT-FLOOR-14 | Live service, host edits nothing       | Tap table by id                          | Selected; rail shows party, timer, actions                                        | E     |
| AT-FLOOR-15 | Second device                          | First device seats                       | Other device reflects change < 1 s LAN                                            | E, P  |
| AT-FLOOR-16 | Offline tablet                         | Seat twice, sync                         | One session after sync; conflict logged if contested                              | I     |
| AT-FLOOR-17 | Timer thresholds                       | Session passes 80% / 100% of target      | Amber then red; label/icon accompanies color                                      | U, E  |
| AT-FLOOR-18 | Editor keyboard                        | Arrows / Shift+arrow / Delete            | Nudge 1 / 8 px; delete confirms                                                   | E     |
| AT-FLOOR-19 | Editor                                 | Undo ×50                                 | All steps restored; redo available                                                | E     |
| AT-FLOOR-20 | Host board                             | 1194×834 render                          | All 16 Salle tiles visible without scroll; labels ≥ 13 px                         | M, P  |

---

## 4. Reservations and waitlist

| ID        | Given                                          | When                                | Then                                                                                        | Level |
| --------- | ---------------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------- | ----- |
| AT-RES-01 | Empty slot                                     | Create reservation (host)           | Confirmed; guest upserted/matched; source `phone`; audit                                    | I, E  |
| AT-RES-02 | Available tables for 4 at 19:00                | Availability query                  | Returns slots honoring party size, turn duration, pacing, section load                      | U, I  |
| AT-RES-03 | Party of 2                                     | Availability                        | Only 2-tops/high-tops/counter considered; joinable pairs for larger parties                 | U     |
| AT-RES-04 | Slot with no table                             | Availability                        | Slot omitted; waitlist option offered                                                       | U, E  |
| AT-RES-05 | Two concurrent requests for last table         | Both POST                           | Exactly one 201; other 409 `conflict`                                                       | I     |
| AT-RES-06 | Public booking FR                              | Complete flow at 390 px             | Confirmation < 2 s; email/SMS in French; policy shown before confirm                        | E     |
| AT-RES-07 | Public booking EN toggle                       | Switch mid-flow                     | Locale switches, inputs preserved                                                           | E     |
| AT-RES-08 | Email already used with different phone format | Create guest/reservation            | Duplicate detected via normalized phone/email; merge offered                                | I     |
| AT-RES-09 | Reservation within grace period                | Mark no-show                        | Blocked until 15 min after start (unless manager override)                                  | U, E  |
| AT-RES-10 | Reservation after grace                        | Mark no-show                        | Confirmation; status `no_show`; undo 5 min; metrics update                                  | I, E  |
| AT-RES-11 | Late guest after grace                         | Release table                       | Host confirms; table offered to waitlist; audit                                             | E     |
| AT-RES-12 | Reservation                                    | Seat                                | Session + table assignment atomic; `seated_at`; source preserved                            | I, E  |
| AT-RES-13 | Party of 8                                     | Create reservation                  | Manager approval required; deposit flagged V1; service charge disclosed                     | U, E  |
| AT-RES-14 | Overbooked slot                                | Manager override                    | Reason required; audit; host sees warning                                                   | U     |
| AT-RES-15 | Reminder 24 h before                           | Scheduler runs                      | SMS/email in guest locale; consent checked; delivery status stored                          | I     |
| AT-RES-16 | Guest consent withdrawn                        | Reminder due                        | Transactional still sends if reservation exists (legitimate purpose); marketing never sends | U     |
| AT-RES-17 | DST night (2027-03-14)                         | Create/list reservations            | 02:00–03:00 nonexistent times rejected; others render correctly                             | U     |
| AT-RES-18 | Waitlist add                                   | Party of 3                          | Quote is range (p50–p80); appears in rail; elapsed updates                                  | U, E  |
| AT-RES-19 | Waitlist                                       | Seat                                | Entry converts; actual wait recorded; conversion metric                                     | I, E  |
| AT-RES-20 | Waitlist overdue                               | Elapsed > quoted max                | Amber state + label; no auto-removal                                                        | U, E  |
| AT-RES-21 | Waitlist                                       | Call via SMS                        | Uses consent + locale; status recorded                                                      | I     |
| AT-RES-22 | No tables                                      | Smart suggestion                    | No suggestion; empty state with honest message                                              | U, E  |
| AT-RES-23 | Floor closed (patio in winter)                 | Public availability                 | Patio slots not offered                                                                     | U     |
| AT-RES-24 | Drag reservation (web manager)                 | Move 19:00 → 19:30                  | 15-min snap; conflict check; audit; hosts notified                                          | E     |
| AT-RES-25 | Availability load                              | 50 concurrent queries, 6 weeks data | p95 < 500 ms                                                                                | P     |

---

## 5. Guest CRM

| ID          | Given                                              | When                       | Then                                                                                        | Level |
| ----------- | -------------------------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------- | ----- |
| AT-GUEST-01 | 10k guests                                         | Search by name/phone/email | Results < 300 ms; ranked; accents/case insensitive                                          | P, I  |
| AT-GUEST-02 | Guest with shellfish allergy                       | Open order at any table    | Allergy chip on header; warning on matching item                                            | I, E  |
| AT-GUEST-03 | Duplicate guests                                   | Merge (primary chosen)     | Visits, reservations, notes, tags, consent, allergies combined; duplicate anonymized; audit | I, E  |
| AT-GUEST-04 | Guest with marketing consent                       | Withdraw SMS consent       | Marketing SMS blocked immediately; consent log entry                                        | I     |
| AT-GUEST-05 | Guest                                              | Export data                | JSON + CSV structured export generated; signed URL 15 min; completes < 24 h target          | I     |
| AT-GUEST-06 | Guest with closed checks                           | Anonymize                  | Profile PII replaced; aggregate financial records preserved; audit                          | I     |
| AT-GUEST-07 | Same phone formats `(514) 555-0101` / `5145550101` | Normalize                  | Same normalized value `+15145550101`                                                        | U     |
| AT-GUEST-08 | Server                                             | Edit allergy               | Denied (server can add order-level note only)                                               | I     |
| AT-GUEST-09 | Allergy added mid-order                            | Save                       | Order header + KDS ticket updated/warned before next send                                   | I, E  |
| AT-GUEST-10 | Guest with open reservation                        | Request deletion           | Flagged; anonymized after service completion; audit                                         | I     |

---

## 6. Menu and allergens

| ID         | Given                               | When                             | Then                                                                                                   | Level |
| ---------- | ----------------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------ | ----- |
| AT-MENU-01 | Draft Dîner v2                      | Publish                          | Blocked if any item lacks FR or EN name, price ≤ 0, no tax class, or no station; errors link to fields | U, E  |
| AT-MENU-02 | Valid draft                         | Publish                          | Version immutable; event `menu.published`; POS/QR update < 60 s (sandbox)                              | I, E  |
| AT-MENU-03 | Item in sent order                  | Change price and publish         | Sent order keeps original price; new orders use new price                                              | I     |
| AT-MENU-04 | Item referenced by orders           | Delete                           | Archived, not deleted; history renders                                                                 | I     |
| AT-MENU-05 | Modifier group required min 1 max 2 | Add item with 0 / 3 options      | 422; add blocked                                                                                       | U, E  |
| AT-MENU-06 | Item with milk, wheat               | Guest with wheat allergy adds it | Warning sheet; confirmation required                                                                   | U, E  |
| AT-MENU-07 | 40 food items                       | Allergen matrix                  | All 14 allergen columns; 2 _varies_ items render _Demander à votre serveur_; export/print              | I, E  |
| AT-MENU-08 | QR menu                             | Load on 4G, 390 px               | < 2 s; FR default; allergen filter; disclaimer visible                                                 | P, E  |
| AT-MENU-09 | Item 86                             | QR menu                          | Shows _Épuisé_ within 2 min; cannot be added                                                           | I, E  |
| AT-MENU-10 | Price formatting                    | All surfaces                     | `24,00 $` in FR, `$24.00` in EN; no floats in DB                                                       | U     |
| AT-MENU-11 | Wine list                           | Menu rendering                   | 80 labels, 5 default by-the-glass; sulphites note                                                      | I     |
| AT-MENU-12 | Draft autosave                      | Wait 10 s after edit             | Saved; reload restores draft                                                                           | I, E  |

---

## 7. Ordering and checks

| ID        | Given                                      | When                                      | Then                                                                                    | Level |
| --------- | ------------------------------------------ | ----------------------------------------- | --------------------------------------------------------------------------------------- | ----- |
| AT-ORD-01 | Open session                               | Server adds default item to seat 2, sends | Item persisted with seat 2, course, price snapshot; status `sent`; `order.sent` emitted | I, E  |
| AT-ORD-02 | Session                                    | Add + send                                | Three taps from table to sent default item (measured)                                   | E, M  |
| AT-ORD-03 | Cart with 86 item                          | Send                                      | Blocked; item flagged; substitutes offered                                              | U, E  |
| AT-ORD-04 | Duplicate send with same `Idempotency-Key` | Retry                                     | Same order; no duplicate items                                                          | I     |
| AT-ORD-05 | Different body, same key                   | Retry                                     | 409 `conflict`                                                                          | I     |
| AT-ORD-06 | Cart                                       | Switch seat 1 → 2 → add                   | Item assigned to seat 2; previous items unchanged                                       | E     |
| AT-ORD-07 | Fired item                                 | Server void                               | 403 without approval; with manager PIN + reason → voided; KDS notified; audit           | I, E  |
| AT-ORD-08 | Pre-fire item                              | Server voids own                          | Allowed; audit                                                                          | I     |
| AT-ORD-09 | Item sent                                  | Add modifier after send                   | Opens void/replace flow; audit                                                          | I, E  |
| AT-ORD-10 | Check with 100,00 $ subtotal               | Apply 10% discount                        | Subtotal 90,00 $; GST 4,50 $; QST 8,98 $ (8,9775 → 8,98); total 103,48 $                | U     |
| AT-ORD-11 | Discount > 20% or comp                     | Server applies                            | Approval required; reason ≥ 3 chars                                                     | I, E  |
| AT-ORD-12 | Check                                      | Split by seat (2 seats)                   | Sum of splits = check total to the cent                                                 | U, I  |
| AT-ORD-13 | Shared appetizer, 3 seats                  | Split by seat                             | Allocated by seat count or custom weights; totals balance                               | U, E  |
| AT-ORD-14 | Split by amount 30/30/40 on 100 + tax      | Compute                                   | Each split gets proportional tax via largest remainder; sum exact                       | U     |
| AT-ORD-15 | Split by seat                              | Move item between seats                   | Totals recompute < 100 ms; undo available                                               | E     |
| AT-ORD-16 | Check with paid split                      | Merge checks                              | Blocked with explanation                                                                | I     |
| AT-ORD-17 | Check balance > 0                          | Close                                     | 409 `balance_outstanding`                                                               | I     |
| AT-ORD-18 | Closed check                               | Re-open                                   | Manager only; audit; payment references preserved                                       | I, E  |
| AT-ORD-19 | Check total                                | Tip presets                               | Percentages applied to pre-tax subtotal, not total                                      | U     |
| AT-ORD-20 | Any check                                  | Close                                     | Audit `check.closed`; session state `paid`; table `dirty`                               | I, E  |
| AT-ORD-21 | Void/comp/discount                         | List audit                                | Actor, approver, reason, before/after totals                                            | I     |
| AT-ORD-22 | 8-top split                                | Timed usability test                      | Completed < 3 min by trained server                                                     | M     |

---

## 8. KDS

| ID        | Given                 | When                 | Then                                                                                                         | Level |
| --------- | --------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------ | ----- |
| AT-KDS-01 | Order sent            | Station routing      | One ticket per station + course; cold → garde-manger, hot → chaud/grill, drinks → bar, desserts → pâtisserie | U, I  |
| AT-KDS-02 | Order sent on LAN     | KDS receives         | < 1 s p95; new ticket animates 180 ms + chime                                                                | E, P  |
| AT-KDS-03 | Ticket                | Bump                 | < 300 ms; undo toast 5 s; audit `order.item.bumped`                                                          | I, E  |
| AT-KDS-04 | Bumped ticket         | Recall               | Reopens; audit; timer continues                                                                              | I, E  |
| AT-KDS-05 | Guest allergy         | Ticket render        | Allergen banner visible and non-dismissable until bump                                                       | U, E  |
| AT-KDS-06 | Ticket age 8 / 15 min | Render               | Full amber / red ticket border + age label + icon (no one-sided rail); one chime at critical                 | U, E  |
| AT-KDS-07 | Station filter        | Cook selects `chaud` | Only chaud tickets; persisted per device                                                                     | E     |
| AT-KDS-08 | Sound muted           | New ticket           | No chime; visual entry still animates                                                                        | E     |
| AT-KDS-09 | WAN down              | New order via hub    | KDS still receives; hub badge; sync later                                                                    | I, E  |
| AT-KDS-10 | Expo view             | Open                 | Table-grouped, all stations, course status, _Tout prêt_ fires course                                         | E     |
| AT-KDS-11 | KDS disconnect 2 min  | Reconnect            | Missed tickets replayed; no duplicates                                                                       | I     |
| AT-KDS-12 | KDS render            | 1194×834             | Newest 6 tickets visible without scroll; items ≥ 22 px; readable at 2 m                                      | M     |

---

## 9. 86ing

| ID       | Given                            | When                     | Then                                                                 | Level |
| -------- | -------------------------------- | ------------------------ | -------------------------------------------------------------------- | ----- |
| AT-86-01 | Chef on 86 board                 | Mark item 86 with reason | 2 taps; state active; audit `item.86ed`                              | E     |
| AT-86-02 | Item 86                          | Server opens ordering    | Disabled with _Épuisé_ + substitutes                                 | I, E  |
| AT-86-03 | Item 86                          | QR menu                  | _Épuisé_ < 2 min                                                     | I, E  |
| AT-86-04 | Item 86                          | POS sync (sandbox)       | Availability pushed/acknowledged < 2 min; status per channel visible | I     |
| AT-86-05 | Item 86                          | Existing sent order      | Unaffected; can still bump                                           | I     |
| AT-86-06 | Ingredient (e.g. bœuf braisé) 86 | Mark ingredient          | All dependent items disabled; dependents listed before confirm       | U, E  |
| AT-86-07 | POS propagation fails            | Mark 86                  | Vif channels still disabled; POS shows red + retry queue             | I, E  |
| AT-86-08 | Item 86                          | Restore                  | Confirm; audit; channels re-enabled                                  | I, E  |
| AT-86-09 | Offline hub                      | Mark 86                  | Local + hub channels disabled; cloud sync on reconnect               | I, E  |
| AT-86-10 | Server                           | Attempt 86               | 403; UI instructs to ask kitchen                                     | I, E  |
| AT-86-11 | Bartender                        | 86 food item             | 403 (bar category only)                                              | I     |

---

## 10. Payments and Moneris

| ID        | Given                          | When                | Then                                                                                                         | Level |
| --------- | ------------------------------ | ------------------- | ------------------------------------------------------------------------------------------------------------ | ----- |
| AT-PAY-01 | Check 84,00 $ + taxes          | Open payment        | TipSelector shows 15/18/20/Autre; **none selected**; _Calculé avant taxes_ visible                           | U, E  |
| AT-PAY-02 | Tip 18%                        | Compute             | Tip = 18% × pre-tax subtotal; not on tax; displayed separately                                               | U     |
| AT-PAY-03 | Custom tip                     | Enter 12,50 $       | Accepted; percentage shown live; total updates                                                               | E     |
| AT-PAY-04 | Terminal paired                | Send payment        | Status transitions idle→sent→waiting→approved; result < 5 s LAN (sandbox)                                    | I, E  |
| AT-PAY-05 | Same idempotency key           | Retry send          | Same payment; no second charge                                                                               | I     |
| AT-PAY-06 | Payment timeout                | UI waits            | No auto-retry; _Vérifier le terminal_ + _Vérifier le statut_ path                                            | I, E  |
| AT-PAY-07 | Approved webhook after timeout | Reconcile           | Payment marked approved; check balance updated; no duplicate                                                 | I     |
| AT-PAY-08 | Declined                       | Render              | Plain-language reason; _Réessayer_ / _Autre méthode_                                                         | E     |
| AT-PAY-09 | Split tender 2 cards + cash    | Pay all             | Remaining balance tracks; check closes only at 0,00 $; totals exact                                          | I, E  |
| AT-PAY-10 | Terminal offline               | Pay                 | Explains offline; standalone fallback + manual reference field; no card data                                 | E     |
| AT-PAY-11 | Any screen / DB / log          | Inspect             | No PAN, expiry, CVV, track data; only provider ref + last4 + auth code                                       | I, M  |
| AT-PAY-12 | Refund                         | Manager + reason    | Moneris refund flow; audit; check/settlement adjusted                                                        | I, E  |
| AT-PAY-13 | Server                         | Attempt refund      | 403                                                                                                          | I     |
| AT-PAY-14 | Payment approved               | Confirmation screen | Clearly non-fiscal: _Paiement enregistré. La facture officielle est émise par [POS]._ No invoice-like layout | E, M  |
| AT-PAY-15 | Daily batch                    | Reconcile           | Moneris batch vs Vif payments vs POS sales; variance report; ± $0.01 per service                             | I     |
| AT-PAY-16 | Service charge 18% on 8-top    | Pay                 | Shown as separate line; treated as tip; not taxed                                                            | U     |
| AT-PAY-17 | Payment in progress            | Kill app            | On reopen, status resolved from server/readback; no duplicate                                                | I     |

---

## 11. Reports

| ID        | Given             | When             | Then                                                                                                | Level |
| --------- | ----------------- | ---------------- | --------------------------------------------------------------------------------------------------- | ----- |
| AT-REP-01 | Seed 6 weeks      | Daily summary    | Covers, check average, net sales, tax, tips match summed checks ± $0.01                             | I     |
| AT-REP-02 | Seed | Turn report | Average matches session close - open (seed actual 95.2 min; docs baseline 105 min +/- 2); distribution by party size (2-top 80, 3-4 105, 5+ 130) | I |
| AT-REP-03 | Seed              | RevPASH          | Matches `net revenue ÷ (available seats × open hours)`; closed sections excluded                    | U, I  |
| AT-REP-04 | Seed              | Menu engineering | Saumon/Poulet/Bœuf braisé = Star; Burger = Plowhorse; Tarte au sucre = Dog; per-category thresholds | U, I  |
| AT-REP-05 | < 4 weeks data    | Menu engineering | Small-sample warning; no recommendations                                                            | U     |
| AT-REP-06 | Seed              | No-show report   | 12.0% ± 0.5 pp; waitlist conversion 18.0% ± 0.5 pp                                                  | I     |
| AT-REP-07 | Void/comp         | Report           | Totals by actor, reason, approver; 380 seeded                                                       | I     |
| AT-REP-08 | Any report        | Export CSV       | Signed URL 15 min; columns and totals match screen                                                  | I, E  |
| AT-REP-09 | 6 weeks data      | Report query p95 | < 1 s single venue                                                                                  | P     |
| AT-REP-10 | DST week          | Daily boundaries | Service day 04:00 local; DST handled; no lost/duplicated hour                                       | U, I  |
| AT-REP-11 | Every KPI         | Tooltip          | Definition visible and matches §6.9 of PLAN                                                         | E     |
| AT-REP-12 | Charts            | Accessibility    | Table view toggle + aria summary; color-blind safe                                                  | E, M  |
| AT-REP-13 | Stripe rebate/tax | Tax summary      | GST/QST separated; tips excluded from taxable base                                                  | I     |

---

## 12. Offline, sync, hub, reliability

| ID         | Given                                    | When                    | Then                                                                                  | Level   |
| ---------- | ---------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------- | ------- |
| AT-SYNC-01 | Tablets + hub online                     | WAN disconnected 30 min | Tablets stay on LAN; seat/order/KDS/86/print continue; SyncPill offline               | I, E, M |
| AT-SYNC-02 | During outage, 10 orders + 3 seats       | WAN restored            | Sync completes < 60 s; no duplicates; no lost items                                   | I, E    |
| AT-SYNC-03 | Same order sent twice offline            | Reconnect               | Idempotency dedupes; one KDS ticket                                                   | I       |
| AT-SYNC-04 | Two devices seat same table offline      | Reconnect               | First write wins; second logged in `sync_conflict`; manager sheet visible             | I, E    |
| AT-SYNC-05 | Payment/reservation/fiscal while offline | Attempt                 | Disabled with explanation for payments/fiscal; reservation queued or blocked per rule | E       |
| AT-SYNC-06 | Hub killed mid-service                   | Restart                 | Local Postgres/SQLite recovers; tablets reconnect < 30 s; queue intact                | I, M    |
| AT-SYNC-07 | Mac mini reboot                          | Power cycle             | Hub auto-starts (launchd); health green; devices reconnect                            | M       |
| AT-SYNC-08 | Outbox row                               | Inspect                 | Has idempotency key, aggregate, payload hash, status, attempts                        | I       |
| AT-SYNC-09 | Failed job                               | Worker retries          | Exponential backoff; after max attempts → DLQ; alert                                  | I       |
| AT-SYNC-10 | Hub health                               | GET /health             | Reports DB, disk, printer, sync lag, version                                          | I       |
| AT-SYNC-11 | LTE backup                               | WAN down                | Hub fails over < 60 s; sync resumes automatically                                     | M       |
| AT-SYNC-12 | Restore drill                            | Restore Postgres PITR   | RPO ≤ 5 min, RTO ≤ 60 min; verified data                                              | M       |

---

## 13. Integrations

| ID        | Given                  | When                  | Then                                                                | Level |
| --------- | ---------------------- | --------------------- | ------------------------------------------------------------------- | ----- |
| AT-INT-01 | Lightspeed sandbox     | Connect OAuth         | Tokens encrypted; status connected; last sync set                   | I, C  |
| AT-INT-02 | Menu publish           | Sync                  | Items/categories/modifiers mapped; unmatched items listed           | I     |
| AT-INT-03 | Order sent             | Inject to Lightspeed  | Check created/updated with external ref; idempotent on retry        | I     |
| AT-INT-04 | Lightspeed webhook     | Invalid signature     | 401; ignored; audit                                                 | I     |
| AT-INT-05 | Payment/sales readback | Nightly + manual sync | Totals reconcile within 1%; discrepancies listed                    | I     |
| AT-INT-06 | Lightspeed API down    | Order injected        | Retry queue; UI warning; no data loss                               | I, E  |
| AT-INT-07 | Moneris sandbox        | Pair terminal         | Terminal listed; health check passes                                | I     |
| AT-INT-08 | Moneris webhook        | Valid signature       | Processed once; duplicate ignored                                   | I     |
| AT-INT-09 | Twilio                 | Send SMS              | Status callback stored; opt-out honored (`STOP`)                    | I     |
| AT-INT-10 | Postmark               | Send email            | Bounce/complaint recorded; no marketing on complaint                | I     |
| AT-INT-11 | QuickBooks             | Daily close export    | Sales, tax, tips, payments match close report                       | I     |
| AT-INT-12 | Any integration        | Token expired         | Refresh silently; if revoked → status `reauth_required` + UI action | I     |

---

## 14. Compliance (Quebec)

| ID         | Given               | When                                     | Then                                                                                    | Level |
| ---------- | ------------------- | ---------------------------------------- | --------------------------------------------------------------------------------------- | ----- |
| AT-COMP-01 | Pilot app           | Any screen/print path                    | No output styled or labeled as a legal Quebec bill; no fiscal invoice numbers generated | M, E  |
| AT-COMP-02 | Closed check        | Check payload to POS                     | Reference + payload hash stored in `fiscal_document`; immutable                         | I     |
| AT-COMP-03 | French default      | Fresh device, no locale                  | All critical UI in French; `lang="fr-CA"`                                               | E     |
| AT-COMP-04 | FR + EN             | Longest French strings (+30%)            | No truncation of critical labels at 390, 1024, 1194                                     | M, E  |
| AT-COMP-05 | Public menu         | French/English toggle                    | Both complete; French primary; no missing FR                                            | E     |
| AT-COMP-06 | Tip UI              | Any payment                              | Presets equal, none preselected, pre-tax, custom visible                                | U, E  |
| AT-COMP-07 | Service charge      | Mandatory 18%                            | Disclosed before booking and on check; treated as tip; not taxed                        | U, E  |
| AT-COMP-08 | Marketing message   | No express consent                       | Blocked; test with consent log                                                          | I     |
| AT-COMP-09 | Marketing email/SMS | Sent                                     | Sender identified; unsubscribe/STOP present; honored within 24 h (SMS immediate)        | I     |
| AT-COMP-10 | Allergen UI         | Item/QR/guest/KDS                        | Disclaimer visible; 14 allergens + custom; _varies_ items say ask server                | E, M  |
| AT-COMP-11 | Privacy             | Request export                           | Completes < 24 h target; structured JSON/CSV                                            | I     |
| AT-COMP-12 | Privacy             | Withdraw consent / request anonymization | Processed; audit; retention job honors                                                  | I     |
| AT-COMP-13 | Retention job       | Guest inactive 24 months                 | Anonymized unless legal hold; fiscal refs retained 6 years                              | I     |
| AT-COMP-14 | PIA                 | Before go-live                           | Checklist in PLAN §7.12 complete and signed                                             | M     |
| AT-COMP-15 | Tax display         | Menu / booking                           | Prices pre-tax with _plus taxes_; no misleading all-in price                            | M, E  |

---

## 15. Accessibility and performance

| ID         | Given                                                | When                 | Then                                                  | Level |
| ---------- | ---------------------------------------------------- | -------------------- | ----------------------------------------------------- | ----- |
| AT-A11Y-01 | Every web route                                      | axe automated        | 0 critical/serious violations                         | E     |
| AT-A11Y-02 | Web flows (login, booking, order, payment, settings) | Keyboard only        | Complete without mouse; visible focus; logical order  | E, M  |
| AT-A11Y-03 | Both themes                                          | Contrast check       | Body ≥ 4.5:1; large/UI ≥ 3:1                          | U     |
| AT-A11Y-04 | Host/Server                                          | VoiceOver pass       | Seat, order, split, pay flows announced correctly     | M     |
| AT-A11Y-05 | Reduced motion                                       | Enable OS setting    | No movement animations; meaning preserved             | E     |
| AT-A11Y-06 | Text zoom 200%                                       | Web key screens      | No loss of function; reflow without horizontal scroll | E     |
| AT-A11Y-07 | Touch targets                                        | Audit iPad/iPhone    | All ≥ 44×44 pt; primary host/KDS ≥ 56; 8 px gap       | M     |
| AT-A11Y-08 | Toasts/sync/tickets                                  | Screen reader        | Live regions announce without stealing focus          | E     |
| AT-A11Y-09 | Charts                                               | Table toggle         | Available on every chart                              | E     |
| AT-A11Y-10 | Colour-blind simulation                              | Host board/KDS       | State distinguishable by icon + label without hue     | M     |
| AT-PERF-01 | Order send on LAN                                    | Measure              | Order-to-KDS p95 < 2 s                                | P, E  |
| AT-PERF-02 | API load                                             | 100 rps mixed        | p95 < 300 ms; error rate < 0.1%                       | P     |
| AT-PERF-03 | Host board boot                                      | iPad over LAN        | Interactive < 2 s                                     | M, P  |
| AT-PERF-04 | Web bundle                                           | Build                | Each route < 250 KB gz; fonts < 120 KB                | P     |
| AT-PERF-05 | Lighthouse                                           | Key routes           | Performance > 90                                      | P     |
| AT-PERF-06 | Realtime fanout                                      | 200 sockets, 1 venue | Event p95 < 300 ms                                    | P     |
| AT-PERF-07 | Report queries                                       | 6 weeks seed         | p95 < 1 s                                             | P     |
| AT-PERF-08 | Public booking 4G throttled                          | Completion           | < 45 s; confirmation < 2 s                            | E, P  |

---

## 16. Chaos scenarios

| ID          | Scenario             | Injects                       | Expected                                                                     |
| ----------- | -------------------- | ----------------------------- | ---------------------------------------------------------------------------- |
| AT-CHAOS-01 | WAN outage 30 min    | Block cloud egress at hub     | Service continues on LAN; sync on restore; zero duplicates                   |
| AT-CHAOS-02 | Hub restart          | Kill hub process mid-order    | Order either fully committed or absent; no partial KDS ticket; queue replays |
| AT-CHAOS-03 | Printer offline      | Power off printer, send order | KDS still gets ticket; print job retried; alert shown; no duplicate print    |
| AT-CHAOS-04 | Terminal offline     | Disable terminal network      | Payment intent times out safely; fallback path; no double charge             |
| AT-CHAOS-05 | Duplicate order send | Replay request 5×             | One order, one KDS ticket                                                    |
| AT-CHAOS-06 | Duplicate payment    | Replay intent 5×              | One charge; idempotent response                                              |
| AT-CHAOS-07 | Redis down           | Stop Redis                    | API degrades gracefully; sockets reconnect; queues recover; no data loss     |
| AT-CHAOS-08 | Postgres failover    | Trigger managed failover      | API 503 < 30 s; reconnect; transactions consistent                           |
| AT-CHAOS-09 | Clock skew           | Move tablet clock +10 min     | Timers use server/hub time; no negative elapsed                              |
| AT-CHAOS-10 | Sync conflict        | Two offline seats same table  | One session; conflict visible; resolver works                                |

---

## 17. Observability and support (STEP-033)

| ID         | Given                          | When                                  | Then                                                                                                                 | Level |
| ---------- | ------------------------------ | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ----- |
| AT-OBS-01  | Venue manager                  | Open `/observability` or overview API | Dashboard shows API, sync, KDS, payments, and hub health with states, metrics, and non-color labels                 | I, E  |
| AT-OBS-02  | Threshold exceeded             | Evaluate alerts / scheduler tick      | Expected alert fires with severity/value/threshold, persists in `ops_alert`, audits transition, resolves when cleared | I     |
| AT-OBS-03  | Manager exports log bundle     | `GET .../observability/log-bundle`    | Attachment JSON contains tenant/venue logs + diagnostics with no passwords, tokens, emails, phones, card data, or cross-tenant rows | I |
| AT-OBS-04  | Visitor opens `/status`        | Public status page loads              | Five component states + active incidents shown FR-first with EN toggle, 390 px reflow, backed by sanitized public feed | I, E  |
| AT-OBS-05  | Manager/visitor needs help     | Open `/observability` or `/status`    | Support runbook linked (`/support` + `docs/support-runbook.md`); alert triage/escalation steps available            | E, M  |
| AT-OBS-06  | Hub healthy/stale              | Heartbeat sent or stopped             | Hub heartbeat shows fresh/degraded state; stale >120 s marks hub down and fires `hub_offline`                         | I     |
| AT-OBS-07  | Unauthorized role/other tenant | Call observability endpoints          | 403 + `rbac.denied` audit; accountant read-only can view but cannot evaluate/export; host denied                      | I     |

**Manual alert test:** `pnpm test:alerts` (and `pnpm test:observability`) injects pending/DLQ sync rows, failed payment intents, and a stale KDS ticket, then verifies alerts fire and persist. See `docs/observability.md`.

---

## 18. Pilot acceptance (go/no-go)

> **Rehearsal vs production (STEP-035..STEP-039):** The checkboxes below are the **real** production gates and stay unchecked until real Maison Orme services and human sign-offs happen. The 2027-01-01 rehearsal evidence is recorded in `docs/shadow-services.md`, `docs/go-live.md`, `docs/pilot-review.md`, and `docs/scale-decision.md` and verified by `pnpm test:pilot`; rehearsal does **not** check the real Gate A/B/C boxes.

**Gate A - Shadow (STEP-035)**

- [ ] 3 shadow services (Tue, Fri, Sat) completed with Vif running alongside the current process.
- [ ] Order/check reconciliation within $0.01 per service.
- [ ] Zero P0/P1 open; all P2 triaged with owner and date.
- [ ] Staff feedback collected from host, ≥ 3 servers, kitchen; addressed or accepted.
- [ ] Go/no-go signed by Élise (owner), Camille (host), and Vif pilot lead.

**Gate B — Live (STEP-038, after 10 services)**

- [ ] 10 live services completed (5 consecutive with zero lost orders).
- [ ] Order-to-KDS p95 < 2 s on LAN.
- [ ] 30-minute WAN outage passed in production.
- [ ] Reconciliation within $0.01 per service.
- [ ] Wait estimate within ±10 min for ≥ 80% of parties.
- [ ] 86 propagation < 2 min.
- [ ] Split bill < 3 min for 8-top (usability).
- [ ] Staff adoption ≥ 80%.
- [ ] Guest rating ≥ 4.5/5.
- [ ] Zero no-show-related double-seating incidents.
- [ ] French UI critical paths complete; native review passed.
- [ ] PIA signed; security review complete; no unresolved high findings.
- [ ] No P0 incidents unresolved.

**Gate C — Scale (STEP-039)**

- [ ] Gate B passed.
- [ ] Targets met or gaps explained with evidence.
- [ ] Unit economics validated (pricing hypothesis vs support cost).
- [ ] SRS certification plan and budget approved.

---

## 19. Pilot runbooks and tabletop exercise (STEP-034)

| ID        | Given                          | When                                  | Then                                                                                                                 | Level |
| --------- | ------------------------------ | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ----- |
| AT-RB-01  | Every pilot runbook            | Structural audit (`pnpm test:runbooks`) | Has Trigger, Symptoms, Steps (3+ numbered steps), Owner, Escalation, and Rollback sections; links resolve             | U, M  |
| AT-RB-02  | PLAN §10.4 scenarios           | Runbook coverage check                | Open/close, WAN outage, hub restart, printer, terminal, POS sync, duplicate order, payment stuck, KDS offline, no-show/waitlist, 86, allergen, guest data, security, and support escalation covered | U     |
| AT-RB-03  | Vif unavailable/unsafe         | Fallback to certified POS             | Certified POS/SRS issues legal bill (Vif never does); Lightspeed K-Series primary, Auphan/Maitre'D secondary, manual check opening last resort; Moneris/standalone payment; reconcile within $0.01 | M     |
| AT-RB-04  | Staff needs escalation         | On-call contact/hours lookup          | Contacts, phone/email, America/Toronto hours, P0/P1/P2 response targets (5 min/15 min/next business day), backup, and paging tree defined in `docs/runbooks/on-call.md` | M     |
| AT-RB-05  | Pilot team                     | Tabletop exercise                     | All 17 runbooks tested; findings/actions recorded; sign-off by owner, host, chef, pilot lead, engineering on-call, support lead dated 2027-01-01 | M     |
| AT-RB-06  | Host stand/pass/office         | Need printed quick procedure          | `docs/runbooks/quick-reference.md` has open/close, first moves, P0 contacts/hours, and certified POS fallback printed | M     |
| AT-RB-07  | Specific incident in service   | Follow matching runbook              | Trigger/symptoms identified; owner/escalation contacted at correct severity; fallback/rollback steps prevent duplicate order/charge/legal-bill risk | I, M  |

**Tabletop sign-off:** `docs/tabletop-exercise.md` - **PASS** (2027-01-01). Verify with `pnpm test:runbooks` / `pnpm test:tabletop`.

---

## 20. Pilot readiness and closure (STEP-035..STEP-040)

**Rehearsal evidence (2027-01-01):** synthetic seed rehearsal only; real Gate A/B/C sign-offs remain pending. See `docs/shadow-services.md`, `docs/go-live.md`, `docs/pilot-review.md`, `docs/scale-decision.md`, `docs/post-mvp-backlog.md`.

| ID         | Given                          | When                                        | Then                                                                                                                                                                       | Level |
| ---------- | ------------------------------ | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| AT-PILOT-01 | Seeded Maison Orme dataset    | Run `pnpm test:pilot`                       | 3 rehearsal services SH-01/02/03 (2027-03-16/19/20) reconcile Vif checks = approved payments = fiscal documents within $0.01 with aligned counts (675 checks, $51,902.95, $0.00 variance) | I, M |
| AT-PILOT-02 | Rehearsal alert/feedback state | Run `pnpm test:pilot`                       | Zero fired `ops_alert` rows; 8 role feedback entries cover host, >=3 servers, kitchen, owner, manager and are addressed or accepted; Gate A rehearsal passes 5/5 with `realProductionSignOff: false` | I, U |
| AT-PILOT-03 | Go-live readiness             | Follow `docs/go-live.md` + `pnpm test:e2e -- pilot-smoke` | GL-01..GL-12 checklist covers deploy/data/integrations/payments/hardware/network/training/runbooks/compliance/rollback; pilot smoke covers API health, public `/status`/`/support`, owner dashboard/observability, tablet/KDS reachability | I, E |
| AT-PILOT-04 | Live week 1 / week 2          | Follow `docs/pilot-review.md` templates     | Daily standup, mid-pilot report (5 services, zero lost orders, SLA, adoption), evaluation report (10 services, metrics, reconciliation, Gate B, scale draft) defined | M     |
| AT-PILOT-05 | Scorecard evaluation          | Evaluate baseline/targets                   | All 17 metrics encode baseline/target/direction; seed rehearsal scorecard computes values and marks misses/not-measured; clearly labelled baseline replay, not live outcomes | U, M  |
| AT-PILOT-06 | Scale decision                | Review `docs/scale-decision.md`             | `CONDITIONAL_HOLD` requires real Gate B + 5 conditions; 90-day roadmap R1..R5, budget hypothesis B1..B4 (CAD 65,500) with owners, risks SR-01..SR-05, real approval pending | M     |
| AT-PILOT-07 | Post-MVP backlog              | Groom `docs/post-mvp-backlog.md`            | Impact/effort scoring covers 7 scope categories + operations; dependencies mapped; first post-MVP step PM-01 defined with objective/scope/acceptance/estimate/owner | U, M  |
| AT-PILOT-08 | Rehearsal/production boundary | Audit docs and links                        | `pnpm test:pilot` validates required sections, rehearsal labels, unchecked real gates, links resolve; smoke tests protect STEP-035..STEP-040 contracts | U     |

**Verify:** `pnpm test:pilot` (doc/contract audit + DB rehearsal) and `pnpm test:e2e -- pilot-smoke`. Real Gate A/B/C checkboxes in section 18 remain unchecked until the real pilot.

---

## 21. Test data and environments

| Environment      | Data                              | Integrations                                                                |
| ---------------- | --------------------------------- | --------------------------------------------------------------------------- |
| Local            | Deterministic seed, reset anytime | Fakes / emulators (Lightspeed fake, Moneris emulator, Mailpit, console SMS) |
| Preview (per PR) | Ephemeral DB branch, seed         | Fakes                                                                       |
| Staging          | Seed + synthetic live-like data   | Sandbox Lightspeed/Moneris, Twilio/Postmark test, Stripe test               |
| Production       | Real Maison Orme data             | Production Lightspeed/Moneris, Twilio, Postmark, Stripe live                |

**Fixture accounts (local only, printed by seed, never committed):** `elise@maison-orme.example` (owner, MFA), `camille@maison-orme.example` (host), `julien@maison-orme.example` (server), `awa@maison-orme.example` (kitchen), `diane@maison-orme.example` (accountant), `owner@bistro-demo.example` (other tenant).

**Test naming:** `AT-<AREA>-<NN>` in test titles, e.g. `AT-PAY-01`. CI fails if a referenced ID is missing for a completed step.

---

_End of acceptance tests. Behavior changes update this file first, then the code._
