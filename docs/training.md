# Training mode and demo data (STEP-028)

**Step:** `STEP-028 - Training mode and demo data` · **Scope:** Training venue, reset demo, guided tour, role-based onboarding, training banner, Maison Orme seed.

STEP-028 makes the seeded **Maison Orme - Formation** venue (`ven_maison_orme_training`) a safe place for staff to practice host, seating, ordering, KDS, and payment flows without touching live venue data. It adds a resettable mid-service demo state, role-aware five-step onboarding (`host`, `seat`, `order`, `kds`, `pay`, 22 minutes total under the 30-minute target), persistent training banners and venue switches across web, tablet, and KDS, and explicit simulated notifications/payments for training.

**No new database migration is required**: STEP-028 uses existing venue/feature-flag/config/operational tables and the seeded `training_mode` flag (`67 tables through 0015`). Append-only history (`audit_event`, `notification_delivery_event`, `fiscal_document`, `daily_close`) is retained across demo resets.

## Training venue and isolation

- `venue.ven_maison_orme_training` was seeded in STEP-007 as **Maison Orme - Formation** (`slug: maison-orme-formation`) with cloned published floors, 3 published menus/138 items, stations, ingredients, and recipes, and no operational history until reset.
- The `training_mode` feature flag defaults off and overrides `{ venues: { ven_maison_orme_training: true } }` for the pilot tenant. `isTrainingEnabledForVenue` evaluates venue override precedence and `SessionService` exposes `training: boolean` on every `/v1/me`/login venue.
- `auth.fixtures` v3 (`step-028-auth-fixtures-v3`) grants Maison Orme staff membership in both `ven_maison_orme` and `ven_maison_orme_training` so hosts, servers, and kitchen staff can switch to the training venue; owners/accountants already have tenant-wide access.
- **Isolation:** all training operational rows carry the training `venue_id`; the reset endpoint only accepts a venue whose `training_mode` evaluates true (live reset returns `409 not_training_venue` and never deletes live rows), and it requires `reset_training_venue` (owner/manager/host, matching the existing RBAC matrix; server/kitchen/accountant receive audited 403s). Cross-tenant calls are denied by venue access + RLS.
- **Simulated communications:** `NotificationsService` checks `isVenueTraining`; in training, consent/opt-out remains enforced, but no Twilio/Postmark connection, token, rate-limit row, or provider call is created. The message is stored as delivered with `provider_ref = training_sim_<channel>_*`, `payload.simulated = true`, and a `training_simulated` delivery event. No real SMS/email can leave the training venue.
- **Simulated payments:** training resets seed a `moneris` sandbox connection (`vault://local-sandbox/moneris`) and one paired `training-1` terminal (`approved`). Payment practice uses the existing Moneris sandbox contract fake only (no live terminal, no card data, no real charge); the rest of the app is also sandbox-mode only in this repo.

## Demo reset (`POST /v1/venues/:venueId/training/reset`)

Resets are serialized with a venue advisory lock and produce deterministic IDs so the demo state is repeatable across sessions.

1. Mutable training operational rows are deleted for the training venue only: notifications, approvals, payments/intents/terminals/refunds/settlements, KDS tickets/items, check splits/discounts/voids/payments/checks/orders/order items/sends, table state events/sessions, reservations, waitlist, 86 rows/propagation, guest exports, integration jobs/maps/connections/tokens, sync outbox/conflicts, and realtime events. Append-only audit/fiscal/delivery/close history is retained.
2. All training table statuses reset to `available`.
3. The deterministic mid-service demo state is seeded from the training venue's published floor and menu config:
   - **Today's book:** 4 reservations (`res_tr_demo_1..4`) at 18:30, 19:00, 19:30 (confirmed) and 20:00 (pending) on available tables.
   - **Live waitlist:** 3 entries (`wait_tr_demo_1..3`): 2 `waiting`, 1 `called`.
   - **Five open tables:** `D04` (seated, 4 covers), `D07` (seated, 2), `D13` (seated, 6), `PAT02` (`bill`, 4), and `B01` (seated, 2) - each with an open session, open order, `sent` order items, an open check with recalculated GST/QST/totals, table-state events, and fired KDS tickets grouped by station/course. `D01` stays available for a fresh booking.
   - **Sandbox terminal:** `int_tr_demo_moneris` connected connection + `training-1` healthy paired terminal.
4. A `training.reset` audit event records the actor, service date, and summary (no PII). Response includes `summary`/`demo` counts and the role-based tour steps.

`GET /v1/venues/:venueId/training` returns `{ venueId, venueName, timezone, isTraining, canReset, steps, totalMinutes, budgetMinutes, demo, serverTime }`; non-training venues return `isTraining: false`, `demo: null`, `canReset: false`. The reset response extends this status with `resetAt`, `serviceDate`, and `summary`.

## Guided tour and role-based onboarding

`@vif/domain/training` (browser-safe subpath `@vif/domain/training`) owns:

- `TRAINING_TOUR_STEPS`: `host` (3 min, host iPad), `seat` (4 min, host iPad), `order` (6 min, server iPad), `kds` (5 min, kitchen screen), `pay` (4 min, server iPad) - **22 minutes total**, `TRAINING_ONBOARDING_BUDGET_MINUTES = 30`.
- Role filtering: owner/manager see all 5; host sees `host, seat` (7 min); server sees `seat, order, pay` (14 min); kitchen sees `kds` (5 min); bartender maps to server quick-reference; accountant sees manager quick-reference.
- Progress: `{ completed, skipped, currentStepId, updatedAt }` stored per venue+user (`vif.training.progress.<venueId>.<userId>`) in localStorage (web/KDS) or AsyncStorage (tablet). `startTrainingStep`, `completeTrainingStep`, `skipTrainingProgress`, `resumeTrainingProgress`, `resumeTrainingStep`, `trainingProgressPercent`, and tolerant `parseTrainingProgress` make the tour skippable at any time, resumable on reload, and restartable after completion.

UI coverage:

- **Manager web (`/training`, `Training`/`Formation` nav item):** role path card with `Parcours complet : 22 min (moins de 30 min)`, current step title/body/surface/minutes, step list with completion states, next/complete, skip/resume/restart controls, progress badge, quick-reference cards per role group, demo state counts, and persisted progress (`data-hydrated` marker). Non-training venues show an honest "choose a training venue" note.
- **Web `/settings` (`TrainingSettingsPanel`):** training status, demo counts, and **Réinitialiser la démo** button (owner/manager/host) with destructive confirmation dialog, success/error notices, and `training-reset`/`training-reset-confirm` hooks; non-training venues show the safe no-reset message.
- **Persistent banner:** `TrainingBanner` renders `Mode formation - aucune donnée réelle` / `Training mode - no real data` on `amber-soft` across all manager pages including the full-screen floor editor; tablet topbar and KDS render the same 40 px amber-soft banner.
- **Tablet host + server:** topbar venue switcher lists accessible venues with a `Formation` badge and persists the selected venue; host surface shows host/seat tour cards, server surface shows order/pay steps. Tour card supports next/skip/resume/restart and survives reloads.
- **KDS:** venue switcher, training banner, KDS tour card (`Suivre le pass`), skip/resume/restart and persisted completion; the reset demo provides fired tickets to practice bump/recall.
- **All copy** is in `@vif/i18n` `training.*`, `nav.training`, and `web.trainingTitle`/`trainingSubtitle` with FR/EN parity; no JSX hard-coded copy.

## Acceptance mapping

| Criterion | Evidence |
| --- | --- |
| Training mode is isolated from production data | `training.test.mjs` proves training-flag venue metadata, live reset `409 not_training_venue` leaves live counts unchanged, training reset only affects training rows, cross-tenant 403, and training notifications produce `training_sim_*` rows with zero Twilio/Postmark connections while live integrations remain untouched; training payment uses Moneris sandbox (`mon_sbx_*`) with no live rows. E2E asserts live reservation marker survives training reset. |
| Reset restores demo state | Integration + e2e reset verify 4 reservations, 3 waitlist entries (2 waiting), 5 open tables D04/D07/D13/PAT02/B01, 5 open checks with positive totals, >= 5 fired KDS tickets, PAT02 bill state, D01 available, `training-1` terminal, deterministic counts after mutation + second reset; settings UI confirmation restores demo and updates panel counts. |
| Guided tour covers host/server/KDS | Domain tests cover 5-step order and role filtering; web owner e2e walks host -> seat -> order -> KDS -> pay; tablet host e2e sees host/seat cards (persisted across reload, skip/resume); tablet server e2e sees order -> pay; KDS e2e sees KDS step, demo tickets, skip/resume/completion persistence. |
| Onboarding under 30 minutes | Domain `TRAINING_TOUR_STEPS` sums to 22 minutes and `isTrainingOnboardingWithinBudget` for <=30; web e2e asserts `Parcours complet : 22 min (moins de 30 min)`; role paths are 7/14/5/22 min; progress + quick-reference cards guide each role. |
| Banner clearly marks training | Manager shell, tablet topbar, and KDS render `Mode formation - aucune donnée réelle` on `amber-soft`; web e2e asserts visible text and >=40 px height on dashboard/settings/training; tablet and KDS e2e assert the banner after venue switch. |

## Verification

```bash
pnpm test -- training
pnpm test:integration -- training
pnpm test:e2e -- training
```

- Unit: `packages/domain/src/training.test.ts` (4), `apps/web/src/features/training/model.test.ts` (2).
- Integration: `tests/integration/training.test.mjs` (2 API tests).
- E2E: `tests/e2e/training.spec.ts` (2 Playwright tests covering web onboarding/reset/390 px and tablet host/server + KDS training modes).
- Full gates: `pnpm test`, `pnpm test:db`, `pnpm lint`, `pnpm typecheck`, `pnpm build`; `pnpm db:migrate`/`pnpm db:seed` remain idempotent (no new migration; auth.fixtures v3 adds training-venue staff memberships).

Smoke contracts in `tests/smoke.test.ts`. No live vendor calls; training mode never sends real SMS/email or takes real payments.
