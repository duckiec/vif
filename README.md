# Vif — Restaurant OS

**A calm, French-first operating layer for full-service restaurants.** Floor, reservations, guests, ordering, kitchen, payments, and profit signals — built for Quebec, piloted at the fictional Maison Orme.

> **Status:** In progress - `STEP-001` through `STEP-020` complete (2026-12-28).
> **Next step:** `STEP-021 - Printing`.
> **Pilot target:** Maison Orme live Tue 2027-03-23; MVP accepted 2027-04-16.
>
> **Schedule note:** kickoff was re-anchored on 2026-12-15 from 2027-01-04 to the week of 2026-12-14 at the user's request. All dates shifted −3 weeks.

---

## What this repository is

This is a **plan-first repository**. The documents are the product contract; code is generated step by step against them. The monorepo, quality gates, GitHub Actions CI/CD, local Docker stack, Drizzle migrations/versioned seed runner, the API health endpoint, structured pino logs, OpenTelemetry traces, Sentry error reporting, tenant/venue feature flags, the Service Clair design system, the manager web, tablet, and KDS shells with shared FR/EN catalogs, secure auth, tenancy, and RBAC, the full MVP domain schema with forced RLS and repository helpers, the deterministic Maison Orme dataset, the Konva floor plan editor with draft/publish/history/preview, the live iPad host board with seating, transfer, merge, blocking, waitlist, and reservation timeline, the reservation engine with public FR/EN booking, availability/pacing, waitlist quotes, notifications, and no-show metrics, the guest CRM with ranked search, consent log, duplicate merge, privacy export/erasure, and manager profile UI, the menu builder with allergen matrix, immutable published versions, public QR menu, and printable allergen sheets, and the manager dashboard v1 with service KPIs, charts with table views, deterministic insights, and per-card CSV exports, and the Socket.IO real-time layer with Redis fan-out, authenticated venue rooms, durable event replay, presence, and optimistic helpers, and the tablet Server ordering app with open-table/seat selection, menu search/categories/favorites/recents, modifier enforcement, course/hold/fire, allergen warnings with manager PIN approvals, idempotent sends to orders/checks/KDS tickets with `order.sent` events, cart persistence, and offline queueing, and the check management sheet with split by seat/item/amount/equal, shared-item weights, item moves with undo, manager-approved voids/comps/discounts, and audited close/reopen, and the full-screen KDS with station/course tickets, expo view, bump/recall, timers, all-day counts, persistent allergen banners, per-device sound/station prefs, and hub/offline queueing, the 86 board with two-tap item/ingredient marking, dependent-item preview, seeded reason presets, per-channel propagation status, POS sandbox retry queue, audited restore, permission-aware actions, and offline hub sync, and offline-first sync with a PowerSync/SQLite local outbox, idempotent replay, conflict log and review sheet, exponential retry/DLQ, server-authoritative guards, and an online/syncing/offline/conflict SyncPill, and the Venue Hub appliance with Fastify, local SQLite, LAN WebSocket replay, mDNS/HTTP discovery, health checks, a durable print spooler, a WAN-safe sync agent, structured logs, and launchd/systemd installer exist now.

| File                                                     | What it is                                                                                                           |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| [`PLAN.md`](./PLAN.md)                                   | Master plan: product, architecture, data model, API, 40 implementation steps, milestones, schedule, risks, decisions |
| [`DESIGN.md`](./DESIGN.md)                               | Locked visual system: Impeccable-compatible frontmatter + canonical summary, then the detailed token/component/screen contract |
| [`.impeccable/design.json`](./.impeccable/design.json)   | Machine-readable design sidecar (tonal ramps, shadows, motion, breakpoints, component snippets, narrative)            |
| [`docs/maison-orme.md`](./docs/maison-orme.md)           | Fictional pilot venue: floor plan, 40-item menu, staff, baseline data, demo script, seed spec                        |
| [`docs/acceptance-tests.md`](./docs/acceptance-tests.md) | RBAC matrix and testable acceptance criteria for every area                                                          |
| [`docs/ci-cd.md`](./docs/ci-cd.md)                       | CI required checks, preview/staging/production environments, observability, feature flags, and seed runner contract  |
| [`docs/venue-hub.md`](./docs/venue-hub.md)               | Venue Hub appliance: Mac mini launchd/systemd installer, mDNS discovery, LAN API/WS, WAN sync, print spooler, logs, backup, security |

**Maison Orme is entirely fictional.** Every person, price, metric, address, and integration assumption is invented for requirements and testing. Verify all vendor and fiscal assumptions in reality before launch.

---

## How to run the plan

Say **“start next step”**. The agent will:

1. Read `PLAN.md`, `DESIGN.md`, and the relevant `docs/` file.
2. Find the first `TODO` step whose dependencies are `DONE`.
3. Mark it `IN_PROGRESS` and date it.
4. Implement only that step's scope.
5. Run the step's verification commands.
6. Mark it `DONE` only if every acceptance criterion passes.
7. Update the tracker and the `NEXT STEP` line.
8. Report step ID, changes, evidence, and the next step.

**Other commands you can use**

| You say                    | Agent does                                                                 |
| -------------------------- | -------------------------------------------------------------------------- |
| “start next step”          | Executes the next eligible step exactly as scoped                          |
| “status”                   | Summarizes milestone, completed steps, blockers, next step                 |
| “start STEP-014”           | Runs that step only if dependencies are `DONE`; otherwise explains the gap |
| “why is STEP-0xx blocked?” | Reads the step, dependency, and blocker and explains                       |
| “amend the plan: …”        | Adds a decision-log entry, updates affected steps, does not implement      |
| “demo Maison Orme”         | Runs the 15-minute demo script in training mode once built                 |

**Rules the agent must follow**

- No step skipping. No feature outside MVP scope without approval.
- No stack substitution without a decision-log entry.
- No UI outside `DESIGN.md` tokens/components.
- No card data in our systems. No legal Quebec bill from our app during the pilot.
- No AI in the critical order path.
- No cross-tenant data access. No English-only critical UI in Quebec.
- No deployment without tests. No schema change without a migration.
- Performance budgets are release gates.

---

## Schedule at a glance

Kickoff week of **Monday 2026-12-14** (implementation began 2026-12-15) · 18 weeks · MVP accepted **2027-04-16**.

| Milestone                      | Weeks | Exit                                                                         |
| ------------------------------ | ----- | ---------------------------------------------------------------------------- |
| **M0 Foundation**              | 1–2   | Repo, CI, design system, auth/tenancy, schema, seed                          |
| **M1 Core Domain**             | 3–5   | Floor, host board, reservations, guests, menu, dashboard, real-time          |
| **M2 Service Flow**            | 6–8   | Ordering, checks/splits, KDS, 86, offline sync, venue hub                    |
| **M3 Integrations & Payments** | 9–11  | Printing, Lightspeed, Moneris, reports, accounting, notifications            |
| **M4 Pilot Hardening**         | 12–14 | Training, security, compliance, accessibility, reliability, runbooks, shadow |
| **M5 Pilot Live**              | 15–17 | Go-live, two weeks of service, acceptance metrics                            |
| **M6 Scale Decision**          | 18    | Evaluation, go/no-go, post-MVP backlog                                       |

Full step list, estimates, dependencies, and verification commands: `PLAN.md` §8.

---

## Stack at a glance

| Layer          | Choice                                                      |
| -------------- | ----------------------------------------------------------- |
| Monorepo       | pnpm 9 + Turborepo · Node 22 · TypeScript strict            |
| Web            | Next.js 15 + React 19 + Tailwind 4 + Radix                  |
| Tablet         | React Native + Expo (iPad/iPhone)                           |
| KDS            | Vite + React                                                |
| Venue hub      | Node + Fastify + SQLite/Postgres + `ws`                     |
| API            | NestJS + Fastify + Drizzle + Postgres 16 (RLS)              |
| Realtime       | Socket.IO + Redis adapter                                   |
| Sync           | PowerSync + custom outbox                                   |
| Testing        | Vitest · Testing Library · Playwright · Maestro · k6        |
| Payments       | Moneris Core Restaurant (in-person) · Stripe Billing (SaaS) |
| Fiscal (pilot) | Certified Quebec POS/SRS (Lightspeed K-Series assumed)      |
| Hosting        | Canadian region preferred (`yyz` / `ca-central-1`)          |

Architecture, data model, API, and events: `PLAN.md` §3–§5.

---

## Repository layout

```text
apps/
  web/          Next.js manager, public booking, QR menu, floor editor, dashboard, 86 board, sync UI (STEP-004, STEP-008, STEP-010, STEP-011, STEP-012, STEP-013, STEP-014, STEP-018, STEP-019 DONE)
  tablet/       Expo host + server app for iPad/iPhone     (STEP-004, STEP-009, STEP-010, STEP-014, STEP-015, STEP-016, STEP-019 DONE)
  kds/          Vite kitchen display                       (STEP-004, STEP-017, STEP-019 DONE)
  hub/          Venue hub appliance: Fastify, SQLite, LAN WebSocket, mDNS, print spooler, sync agent, launchd/systemd installer, logs (STEP-020 DONE)
  api/          NestJS + Fastify cloud API, /health, /v1/auth, observability, feature flags, floors, host board, reservations, guests, menus, reports, realtime, ordering, approvals, checks, KDS, 86 board, sync (STEP-002, STEP-005, STEP-006, STEP-008, STEP-009, STEP-010, STEP-011, STEP-012, STEP-013, STEP-014, STEP-015, STEP-016, STEP-017, STEP-018, STEP-019 DONE)
packages/
  db/           Drizzle schema, migrations, PowerSync/SQLite local store, repositories, seed runner, pool (STEP-002, STEP-005, STEP-006, STEP-007, STEP-008, STEP-010, STEP-011, STEP-014, STEP-015, STEP-016, STEP-018, STEP-019 DONE)
  domain/       RBAC matrix, auth crypto, reservation engine, guest helpers, menu/allergen rules, reporting formulas, realtime contracts, ordering contracts, check/split rules, KDS rules, 86 board rules, sync/outbox rules, Zod schemas (STEP-005, STEP-010, STEP-011, STEP-012, STEP-013, STEP-014, STEP-015, STEP-016, STEP-017, STEP-018, STEP-019 DONE)
  api-client/   Generated OpenAPI client                   (STEP-028)
  ui/           27 @vif/ui components + Storybook       (STEP-003 DONE)
  tokens/       DESIGN.md tokens, themes, self-hosted fonts (STEP-003 DONE)
  i18n/         FR/EN catalogs and formatters              (STEP-004 DONE)
  integrations/ Lightspeed, Moneris, Twilio, Postmark, QBO (STEP-022+)
  fiscal/       FiscalAdapter interface + adapters         (STEP-022)
  config/       Shared TypeScript/Biome/Tailwind presets   (STEP-003 DONE)
tests/
  smoke.test.ts Workspace + STEP-002-020 invariants (Vitest)
  integration/  DB, schema/RLS/repository invariants, Maison Orme dataset, seed runner, health, auth, feature flags, floor plan API, host board API, reservation API, guest CRM API, menu/allergen API, dashboard/reports API, realtime layer, ordering API, check management API, KDS API, 86 board API, offline sync API, venue hub appliance, observability checks (Vitest)
  e2e/          Browser E2E (Playwright; auth flow STEP-005, floor plan editor STEP-008, iPad host board STEP-009, public booking + manager book STEP-010, guest CRM + merge STEP-011, menu builder + QR menu STEP-012, manager dashboard STEP-013, server ordering STEP-015, check management/splits STEP-016, kitchen display STEP-017, 86 board + propagation STEP-018, offline-first sync UI + tablet offline seating STEP-019)
  visual/       Playwright visual baselines for Storybook   (STEP-003)
scripts/
  infra.mjs     Local Docker launcher (delegates to Docker in WSL on Windows)
  deploy.mjs    Fly.io staging/preview/production deploy + local staging rehearsal (STEP-006)
  load.mjs      Socket.IO load check (`pnpm test:load -- sockets`, AT-PERF-06)
  chaos.mjs     Offline sync chaos drills (`pnpm test:chaos -- wan-outage`, STEP-019)
  serve-storybook.mjs Static Storybook server for visual tests (STEP-003)
deploy/         Environment metadata (preview/staging/production, required status checks)
infra/          Fly.io TOMLs and API/web Dockerfiles
.github/        GitHub Actions CI, deploy-production, and preview workflows
docker-compose.yml  Postgres 16, Redis 7, MinIO, Mailpit (loopback-only ports)
docs/           Pilot pack, CI/CD contract, acceptance tests, and venue-hub runbook
```

Other workspace placeholders compile but contain **no business logic**. `packages/ui`, `packages/tokens`, `packages/config`, `packages/i18n`, and `packages/domain` are implemented packages; `apps/hub` runs the Venue Hub appliance (Fastify + SQLite + WS + mDNS + print spooler + sync agent + launchd/systemd installer); `apps/web`, `apps/tablet`, and `apps/kds` host the working manager web (sign-in, invite acceptance, staff/roles, full-screen STEP-008 floor plan editor with Sentry error hooks and Socket.IO live preview, STEP-010 reservation book and public `/book/[slug]` flow, STEP-011 guest CRM at `/guests`, STEP-012 menu builder at `/menu` and public QR menu at `/qr/[slug]`, STEP-013 manager dashboard at `/dashboard`, STEP-018 86 board at `/86`, STEP-019 global SyncPill/conflict review), the live iPad host board (STEP-009/STEP-010) now synced over Socket.IO with presence (STEP-014), the Server tab ordering app with the check management/split sheet (STEP-015/STEP-016), the full-screen KDS pass (STEP-017: sign-in, station/course filters, line/expo views, bump/recall, timers, all-day counts, allergen banners, items86 strip, device sound mute, hub offline queue), and STEP-019 offline seating outbox/snapshot cache and conflict-aware Topbar. `apps/api` exposes `GET /health` plus STEP-005 auth/tenancy/staff/venue/audit endpoints, STEP-006 feature flags (`GET /v1/venues/{venueId}/feature-flags`), STEP-008 floor plan CRUD/draft/publish/SSE endpoints, STEP-009 host board snapshot/seat/transfer/merge/block/SSE endpoints, STEP-010 reservation/waitlist/availability/public booking/manage/reminder/metrics endpoints, STEP-011 guest search/profile/duplicates/consent/merge/export/anonymize endpoints plus public signed export downloads, STEP-012 menu draft/publish/allergen-sheet/CRUD/SSE endpoints plus public venue menu, STEP-013 reports summary JSON/CSV endpoints, STEP-014 Socket.IO gateway (`/socket.io`), realtime ticket minting, event replay/presence REST endpoints, STEP-015 ordering snapshot/send/undo endpoints plus manager PIN approvals, STEP-016 check detail/void/discount/comp/split preview+save+clear/close/reopen endpoints, STEP-017 KDS tickets/bump/recall/course-ready endpoints, STEP-018 86 board list/mark/restore/retry endpoints (`/v1/venues/:venueId/86`) with POS sandbox propagation, STEP-019 sync status/conflicts/resolve/push/retry/process/outbox endpoints, structured logs, OpenTelemetry spans, and Sentry error reporting; `packages/db` holds the full MVP domain schema across migrations `0000`-`0011` (55 tables, forced tenant RLS, repository helpers, floor object overlay, reservation engine fields + `reservation_pacing_rule`, guest normalized search columns + privacy lifecycle + `guest_export`, append-only `realtime_event` log, ordering idempotency `order_send` + single-use `approval` + `approval_pin_hash`, `check_split` kind/label/breakdown/metadata columns + status index + nonnegative breakdown check, 86 batch/scope/ingredient/restore fields + `item_86_propagation` + `ingredient` + `menu_item_ingredient`, sync outbox origin/device/response/retry/DLQ columns + conflict entity/resolution audit columns + `powersync.ts` local SQLite store), `feature_flag`, and the versioned seed runner with the deterministic Maison Orme dataset (v3 includes ingredient recipes). Remaining domain endpoints arrive in their owning steps.

## Local development

Node 22 is the target (`.nvmrc`); the current local machine runs Node 24.21.0, which satisfies `engines: >=22`. pnpm is pinned to `9.15.9`. Copy `.env.example` to `.env` only if you need overrides — every script falls back to the same local-only defaults.

```bash
pnpm install
pnpm lint          # Biome
pnpm typecheck     # all workspaces + root configs
pnpm test          # Vitest: workspace, tokens, components, shells/i18n, domain RBAC/auth, observability, schema/repository/seed contracts, floor-plan and host-board models
pnpm test:db       # build + integration tests: DB, schema/RLS/repository invariants, Maison Orme dataset, seed runner, health, auth, feature flags, floor plan API, host board API, reservation API, guest CRM API, menu API, dashboard/reports API, observability
pnpm test -- reservations # STEP-010 reservation engine unit tests (DST, availability, pacing, waits, no-show rules)
pnpm test -- guests # STEP-011 guest normalization, consent withdrawal, merge combiners, and CSV/export unit tests
pnpm test -- menu # STEP-012 menu/allergen domain rules + web builder validation/price model unit tests
pnpm test -- dashboard # STEP-013 dashboard web formatting, URL filters, verdict, axis and insight model tests
pnpm test -- reports # STEP-013 report formulas, service windows, histograms, sales mix, funnel, and insights unit tests
pnpm test -- realtime # STEP-014 realtime contracts: rooms, envelopes, replay, backoff, presence, optimistic helpers
pnpm test -- ordering # STEP-015 ordering rules: courses, modifiers, allergen conflicts/approvals, price snapshots, idempotency hashing
pnpm test -- checks # STEP-016 check split/discount/comp/tip rules + tablet split draft math
pnpm test -- kds # STEP-017 KDS rules + browser pass model, offline outbox, preferences, and chime
pnpm test -- 86 # STEP-018 86 board rules + web board model: filtering, access, offline queue, hub overlay
pnpm test -- sync # STEP-019 sync domain rules, PowerSync SQLite outbox, web + tablet sync models
pnpm --filter web test -- floor-plan # STEP-008 floor-plan geometry/validation/history unit tests
pnpm --filter tablet test -- host # STEP-009 host-board timers, optimistic helpers, waitlist and slot grouping
pnpm --filter tablet test -- ordering # STEP-015 ordering model: modifiers, allergens, substitutes, favorites/recents, offline queue/storage
pnpm --filter tablet test -- checks # STEP-016 tablet check split model: seat/item/amount/equal, shared weights, amount parsing, undo
pnpm --filter kds test # STEP-017 KDS app model/offline/preferences/chime unit tests
pnpm test:auth     # build + STEP-005 auth, invite, role, and audit integration tests
pnpm test:rls      # build + STEP-005 Postgres RLS and cross-tenant isolation tests
pnpm test:observability # build + mock Sentry/OTLP pipeline verification
pnpm test:realtime # build + STEP-014 Socket.IO auth/fan-out/replay/presence/Redis fallback integration tests
pnpm test:load -- sockets # STEP-014 AT-PERF-06: 200 sockets in one venue, event p95 < 300 ms
pnpm test:e2e      # Playwright against installed Edge; starts API + web + tablet web automatically
pnpm test:e2e -- floor-plan # STEP-008 editor, publish, immutability, history, and device preview updates
pnpm test:e2e -- host-board # STEP-009 live host board: 1194x834 room, seat/transfer/merge/block, optimistic rollback, <1 s second device
pnpm test:e2e -- booking # STEP-010 public FR/EN booking, double-booking guard, manager seat/drag-move/cancel/no-show/metrics
pnpm test:e2e -- guest-merge # STEP-011 VIP/allergy card, consent withdrawal + log, JSON/CSV export, duplicate detection, side-by-side merge
pnpm test:e2e -- menu-publish # STEP-012 builder autosave/validation/allergen matrix/publish + 390 px QR menu, allergens, 86
pnpm test:e2e -- dashboard # STEP-013 dashboard KPIs/charts/insights/CSV, roles, skeleton/error/offline, 390/1024 reflow, <2 s
pnpm test:e2e -- order-send # STEP-015 server ordering: 3-tap send, modifiers/seats/allergen PIN/hold, 86 substitutes, offline queue
pnpm test:e2e -- split-check # STEP-016 check management: seat/amount/equal splits, weights/undo, discount/void/comp PIN, close/reopen
pnpm test:e2e -- kds # STEP-017 kitchen display: station tickets, allergens, aging, chime/mute, expo, hub offline sync
pnpm test:e2e -- 86-propagation # STEP-018 86 board: 2-tap mark, ingredient dependents, KDS/QR/POS, POS retry, RBAC, offline hub sync
pnpm test:sync        # STEP-019 build + domain/SQLite/web/tablet sync tests + sync API integration suite
pnpm test:chaos -- wan-outage # STEP-019 30-minute WAN outage, duplicate replay, conflict, 60 s budget
pnpm test:e2e -- sync # STEP-019 SyncPill states/banner/conflict sheet + tablet offline seating replay
pnpm --filter hub build   # STEP-020 compile the Venue Hub service (tsc)
pnpm --filter hub start   # run the hub on http://0.0.0.0:4000 (curl http://127.0.0.1:4000/health)
pnpm --filter hub test    # STEP-020 hub unit tests: config, discovery, installer, SQLite, spooler, sync agent, routes, WS
pnpm --filter hub install:dry-run # print launchd/systemd unit + env template without writing
pnpm test -- hub           # STEP-020 hub + tablet hub-discovery unit tests
pnpm build         # Turborepo, 14 workspaces
pnpm storybook     # Storybook dev on http://127.0.0.1:6006
pnpm test:visual       # build Storybook + 116 Playwright image comparisons
pnpm test:visual:update # regenerate baselines after an approved design change
pnpm deploy:staging:local # local production build + migrate + API/web health rehearsal on :3101/:3100
pnpm deploy:staging --dry-run # print Fly.io staging deploy commands and health checks
```

### Design system (STEP-003)

`@vif/tokens` is the source of visual truth: light, dark, and Pass CSS themes, typed token constants, and self-hosted Geist/Geist Mono variable fonts. `@vif/config` maps those tokens into a Tailwind 4 preset, including token-bound browser surfaces (selection, caret, scrollbars, focus fallback, balanced headings) and the reduced-motion opacity crossfade. `@vif/ui` exports 27 French-first components, with Radix handling focus, overlays, and keyboard interaction.

`DESIGN.md` starts with the Impeccable-compatible YAML frontmatter and the eight canonical sections (`Overview`, `Colors`, `Typography`, `Layout`, `Elevation & Depth`, `Shapes`, `Components`, `Do's and Don'ts`), followed by the original detailed contract with stable section numbers. `.impeccable/design.json` is the sidecar for live panel rendering and machine consumers. The 2026-12-19 craft-floor amendment bans one-sided state rails on rounded tiles and banners, requires `ink-2` placeholders/group labels/metadata, removes decorative sparklines and fake KDS load bars, binds browser chrome to the theme, and replaces reduced-motion movement with a 120 ms opacity crossfade. Global manager search now opens the shared `CommandPalette` for page navigation instead of a placeholder dialog.

Storybook stories cover every component. The 29 stories tagged `visual` are snapshotted in both light and dark themes at 1× and 2× device scale (1280×900) through `playwright.visual.config.ts`; baselines live in `tests/visual/__screenshots__/`. Visual tests use installed Edge by default (`VIF_VISUAL_BROWSER=chrome` to switch) and serve the static Storybook locally, so no browser download or external visual service is required. `VIF_STORYBOOK_PORT` overrides port 6007.

### App shells and i18n (STEP-004)

```bash
pnpm --filter web dev      # Next.js manager shell on http://localhost:3000
pnpm --filter tablet start # Expo dev server (Metro) for host/server tabs on :8081
pnpm --filter tablet web   # Expo web host board on http://localhost:8081 (API on :3001)
pnpm --filter kds dev      # Vite KDS full-screen pass on http://localhost:5174
```

`@vif/i18n` is the single source of copy: nested `fr-CA` (default) and `en-CA` catalogs, locale helpers, and Intl formatters (venue timezone `America/Toronto`). Web consumes them through next-intl, KDS through `createTranslator`, and tablet through `i18n-js`. Locale and theme preferences persist per device — `vif_locale`/`vif_theme` cookies on web, AsyncStorage (`vif.tablet.*`) on tablet, `localStorage` (`vif.kds.*`) on KDS — and switching updates in place without reloading. Manager web ships `ManagerShell` (sidebar/topbar, icon rail at 1024 px, drawer below), the working `/floor` editor, `/reservations` book, `/book/[slug]` public booking, `/guests` CRM, `/menu` builder, `/qr/[slug]` public QR menu, `/dashboard` service account, and `/86` 86 board, placeholder routes (`/reports`, `/settings`), `/login`, loading skeletons, and error/not-found boundaries. KDS stays locked to `data-theme="pass"`; tablet exposes Hôte and Serveur tabs, with the Hôte tab running the live STEP-009 host board over the STEP-014 Socket.IO client and the Serveur tab running the STEP-015 ordering app (open tables, seats, menu search/categories/favorites/recents, modifier sheet, allergen warnings with manager PIN, cart/offline queue, and async send/undo). `tests/smoke.test.ts` resolves every translation key against the catalog and rejects hard-coded JSX copy in shell source.

### Auth, tenancy, and RBAC (STEP-005)

```bash
pnpm --filter api dev      # API on http://127.0.0.1:3001
pnpm --filter web dev      # manager web on http://localhost:3000 (sign in at /login)
pnpm db:seed               # seeds Groupe Orme / Bistro Test fixtures; prints local-only credentials once
```

**Passwords and sessions.** Passwords are hashed with Argon2id (`hash-wasm` 4.13.0, standard `$argon2id$` PHC strings). Login issues an HS256 JWT stored in the HTTP-only `vif_session` cookie (SameSite=Lax, Secure in production) and backed by a revocable `auth_session` row; `/v1/me` and every protected route re-read the session, user, memberships, venues, and roles from Postgres on each request, so logout and role changes take effect on the next request. Five failed logins lock the account for 15 minutes with a generic 401/423 response and no account enumeration (unknown emails get the same timing-equalized handling and lockout).

**MFA.** TOTP (RFC 6238, SHA-1, 30 s, 6 digits, ±1 step window) is verified through `POST /v1/auth/mfa/verify` only after a short-lived signed challenge; no session exists until the code is valid. `POST /v1/auth/mfa/setup` and `/enable` enroll a secret with audit `auth.mfa_enabled`. Seed owner Élise has MFA enabled; her local-only TOTP secret and otpauth URI are printed once by `pnpm db:seed` / `db:reset`.

**Invites and roles.** Owners and managers manage staff at `/settings/staff`. Invite creation returns a single-use `/invite/{token}` link (only its SHA-256 hash is stored; 7-day expiry); acceptance creates the account, applies the role membership, signs the user in, and audits `staff.invite_accepted`. Role changes audit `staff.role_changed`; managers can never grant or modify the owner role (403 + `rbac.denied` audit), and the last owner cannot be demoted. Email delivery of invite links arrives with the notification integrations.

**Tenancy and RLS.** Migration `0001_auth_tenancy_rbac.sql` creates `tenant`, `venue`, `app_user`, `membership`, `invite`, `auth_session`, and `audit_event`, enables and forces RLS on every tenant table, and adds the non-login `vif_app` role. API queries run inside transactions that `SET LOCAL ROLE vif_app` and set `app.tenant_id`, `app.user_id`, or `app.invite_token_hash` via `set_config(..., true)`; unfiltered queries return only the active tenant, cross-tenant writes fail the policy check, and `audit_event` grants SELECT + INSERT only (append-only). `@vif/domain` encodes the RBAC matrix from `docs/acceptance-tests.md` §1 (8 roles × 36 actions) and the API enforces it server-side through `PolicyService`.

API surface added: `POST /v1/auth/login`, `POST /v1/auth/mfa/verify`, `POST /v1/auth/mfa/setup`, `POST /v1/auth/mfa/enable`, `POST /v1/auth/logout`, `GET /v1/auth/invites/{token}`, `POST /v1/auth/invites/accept`, `GET /v1/me`, `GET /v1/tenants/{tenantId}/venues`, `GET /v1/tenants/{tenantId}/staff`, `POST /v1/tenants/{tenantId}/invites`, `PATCH /v1/tenants/{tenantId}/memberships/{membershipId}`, `GET/PATCH /v1/venues/{venueId}`, `GET /v1/venues/{venueId}/audit`. Errors use RFC 7807 `application/problem+json` with a trace id. Auth endpoints audit `auth.login`, `auth.logout`, `auth.mfa_enabled`, `staff.invited`, `staff.invite_accepted`, `staff.role_changed`, `venue.updated`, and `rbac.denied`.

Web login follows DESIGN 9.1: split-screen lockup, French-first copy with reload-free FR/EN switch, generic announced errors, 6-cell TOTP entry, venue picker for multi-venue actors, and a 390 px-friendly form. Tests: `tests/integration/auth.test.mjs`, `tests/integration/rls.test.mjs`, `tests/e2e/auth.spec.ts`. Not yet covered here: password reset and invite email delivery (notification/integration steps), rate-limit burst and credential-encryption tests (AT-AUTH-13/15, hardening/integrations steps), and an invite-acceptance MFA enrollment UI.

### Core schema, repositories, and Maison Orme seed (STEP-007)

`packages/db/migrations/0003_core_schema.sql` (generated from `packages/db/src/schema.ts`) adds the 38 core domain tables for legal entities, floor versions/sections/tables/joins, guests/consents/tags/allergies, menus/categories/items/modifier groups/options, stations, table sessions/state events, reservations/waitlist, orders/items/modifiers, checks/splits/payments/discounts/voids, KDS tickets/items, 86 events, shifts/section assignments, integrations/external orders/sync outbox/conflicts, fiscal documents, and notifications (47 tables total with baseline/auth/feature flags). Every tenant table enables and forces RLS scoped by transaction-local `app.tenant_id`, money is stored as integer cents, timestamps as `timestamptz` UTC, and `fiscal_document` is append-only for `vif_app` (SELECT + INSERT only). Database-level invariants: partial unique index `table_session_one_open_per_table_idx` on `table_session(table_id) WHERE status = 'open'`, CHECK constraints `check_total_formula` / `check_tax_split` / nonnegative amounts, and self-FK `fiscal_document.original_document_id`. Repository helpers in `packages/db/src/repositories/` cover check totals (GST 5% + QST 9.975% on discounted subtotal), largest-remainder splits, order/check creation, recalculation, payment recording, payment-sum-gated check closing, table sessions, published floor layouts, and guest search.

The `maison-orme.dataset` batch (registered last in `defaultSeedBatches`) inserts the deterministic Maison Orme dataset (`mulberry32(hash("MAISON-ORME-2026"))`, `America/Toronto` local times stored UTC, DST-safe, idempotent `on conflict do nothing`): published Salle/Bar/Privé/Terrasse floors with 29 live tables plus Salle v2 draft (D16 x=890) and a training-venue config clone; 3 published menus plus Dîner v2 draft, 40 food items, 10 cocktails, 80 wines (32 by glass, 5 defaults), 8 beer/NA, 10 modifier groups (29 options), 6 stations, 6 joins; 1,200 guests (80 VIP, 540 repeat, 240 allergies, 60 marketing consents, 12 denied); 2,138 reservations (2,100 six-week history with 252 no-shows/68 cancellations + 38 live-day reservations covering 142); 1,266 waitlist entries (227 seated history + 6 live); 2,523 sessions covering 7,560 covers with 7,560 orders, checks, and payments (1,100 split checks, 18,000 items, 247 voids + 95 comps + 38 discounts), 7,560 sandbox fiscal placeholders, 144 86 events, retained KDS tickets, 20 notifications, a shift with 9 section assignments, connected sandbox integration refs, and 47 audit events. The seed batch is at version 3 (`step-018-maison-orme-v3`): v2 room-scoped section IDs fixed the STEP-007 Bar/Terrasse section C collision so Terrasse owns its section and tables never reference another room's section, and v3 adds 31 ingredients plus recipe dependencies per venue (for example Bœuf braisé → Bouf braisé and Pâtes fraîches, Fromage → multiple items). Tests: `tests/integration/schema.test.mjs`, `tests/integration/seed-dataset.test.mjs`.

### Floor plan editor (STEP-008)

`/floor` is a full-screen manager editor (no manager chrome) backed by `floor.objects` (migration `0004_floor_plan_objects.sql`) and the `FloorsModule` API: `GET/POST /v1/venues/{venueId}/floors`, `GET/PUT/DELETE /v1/venues/{venueId}/floors/{floorId}`, `POST .../publish`, and the SSE stream `.../floors/events`. `GET /floors` serves the latest published version per room; managers pass `?includeDrafts=1` to load drafts/history. `PUT` on a published version is immutable and edits/creates the room's draft (next version) instead, while `POST /publish` validates, publishes, audits `floor.published`, and emits a `floor.published` event; only drafts can be deleted. Validation blocks overlapping tables (rotated AABB), duplicate labels, zero seats, outside-floor tables, and invalid/non-adjacent joins (64 px threshold) with French-localized field errors listing both labels.

The editor uses a Konva canvas (`konva` 10.14.0 + `react-konva` 19.2.7) with token-derived light/dark colors, 8 px dot grid/snap, chairs, shapes, dashed section boundaries, wall/label objects, join connectors, Transformer resize/rotate handles, marquee multi-select, pan, zoom 50–200% + fit, keyboard nudge (1 px / Shift 8 px), Ctrl/Cmd+Z undo/redo (50 steps), Ctrl/Cmd+S save, and Delete confirmation. A 280 px palette (rectangle, round, booth, bar seat, wall, section, label, join + section/table/join lists), 320 px inspector (floor/section/table/object fields, align/distribute, join, delete, notes/switches), and 56 px topbar (`Brouillon`/unsaved dot/`Publié`, version, Enregistrer, Publier) follow DESIGN 9.5 without raw colors or hard-coded copy. Drafts auto-save after a 1.1 s debounce; the publish dialog summarizes sections/tables/seats, shows the live-service warning, blocks on validation errors, saves dirty edits first, and refreshes history/status; version history restores any version as a draft. `Aperçu` opens the host-board preview of the published layout (floor tabs + table list) and refreshes via 2 s polling + SSE within 5 s. Tests: `apps/web/src/features/floor-plan/model.test.ts` (`pnpm --filter web test -- floor-plan`), `tests/integration/floor-plan.test.mjs`, `tests/e2e/floor-plan.spec.ts` (`pnpm test:e2e -- floor-plan`).

### Host board (STEP-009)

The iPad host board (`apps/tablet`, Expo Router, Hôte tab) signs in with the existing staff credentials (password + TOTP challenge, device token persisted in AsyncStorage) and renders the published rooms from `GET /v1/venues/{venueId}/host-board`: a 64 px topbar with venue/service/date clock and sync pill, a 72 px collapsible reservation timeline + pacing strip, side-by-side reservation and waitlist rails (tabbed below 1194 px), the fit-to-viewport room canvas with floor tabs, section balance chips (server initials + open covers/capacity), dashed section boundaries, walls/labels, every table tile (state border/tint + icon + French label, 13 px table label, cover dots, server + covers, tabular elapsed timer; amber `Bientôt` at 80%, red `Dépassé` at 100%), a right context rail, and a selection bottom action bar. Tiles remain ≥56 px tall / ≥44 px wide with 44 px controls and use FR/EN catalog copy; state is never color-only. Seat, transfer, merge, and block/unblock sheets apply optimistic helper updates (tablet pure model), call the API (`POST .../host-board/{seat,transfer,merge,block}`), reconcile with the authoritative snapshot, roll back and explain conflicts (dirty/cleaning/blocked/second seat/payment/split/closed), and refresh other devices through an authenticated fetch SSE stream (`.../host-board/events`) plus 1 s polling. API mutations run under RLS + RBAC in one transaction: seating creates `table_session` + `order` + `check`, converts a reservation or waitlist entry atomically, and logs `table_state_event` + `table.session.opened`; transfer moves the session/check, marks the old table dirty, and audits `table.session.transferred`; merge preserves target items/check, recalculates totals, sums covers, marks the source session `merged`/table dirty, and audits `table.session.merged` (blocking payments/splits/closed checks with field error codes); block requires a reason and host/manager/owner role, audits `table.blocked`/`table.unblocked`, and rejects open sessions. Live table state derives from the existing schema with no new migration; the built-in `Salle`/`Terrasse`/`Bar`/`Privé` floors and assigns come from the published layouts, shifts, and section assignments. Tests: `apps/tablet/src/features/host/model.test.ts` (11 tests: timer thresholds, server-clock elapsed, waitlist sorting/overdue, 30-min slot grouping, optimistic seat/transfer/merge/block, derived counts), `tests/integration/host-board.test.mjs` (5 API tests: auth/venue/RBAC/CORS/snapshot, AT-FLOOR-07/08/09/10/11/12/13/17, transfer/merge/block atomicity, audit, timer tones), `tests/e2e/host-board.spec.ts` (4 tests against API + Expo web: 1194x834 no-scroll 16-tile Salle layout with labels ≥13 px and 44/56 px targets, side-by-side reservations/waitlist, optimistic seat → transfer → merge → block/unblock + audit, mocked conflict rollback + retry reconciliation, second device update over the event stream <1 s), and STEP-009 smoke contracts.

### Reservation engine (STEP-010)

Migration `0005_reservation_engine.sql` extends `venue` (`slug`/`address`) and `reservation` (public code, hashed manage token, `table_ids`, approval/override reasons, V1 deposit flag, 18% service charge bps, no-show/cancel/confirmation/reminder timestamps), adds `waitlist_entry.called_at`/`actual_wait_min`, and creates the tenant-scoped, forced-RLS `reservation_pacing_rule` table with `vif_app` grants. `auth.fixtures` is now v2 (`step-005-auth-fixtures-v2`) and the migration backfills Maison Orme/Bistro Test public slugs + addresses so existing databases keep working without re-seeding credentials.

`@vif/domain` holds the pure booking engine (`packages/domain/src/reservations.ts`): venue-timezone/DST rejection, Tue-Sun dinner and weekend brunch windows, closed Mondays, 2-top 80 / 3-4 top 105 / 5+ top 130 minute turn forecasts, May 1-Oct 15 patio filtering, party-of-2 table eligibility, joinable combos, pacing ceilings (60% seat default or manager day/service/window rules), section-load ordering, p50-p80 wait quotes, smart suggestions, E.164 phone/email normalization, 15-minute no-show grace + manager override + 5-minute undo, and rate helpers. `ReservationsModule` exposes authenticated venue availability/reservations CRUD/move/seat/approve/cancel/no-show/metrics/reminders and waitlist list/add/seat/SMS-call endpoints plus unauthenticated `/v1/public/venues/{slug}` profile/availability/booking/manage/cancel with per-IP rate limiting, honeypot rejection, and 422 validation for policy, DST, and input errors. Every write runs in an RLS/RBAC transaction with a venue advisory lock: concurrent last-table requests produce exactly one 201 and one 409; seating reuses the atomic host-board session/order/check transaction, preserves source, updates `table_ids`, and audits `reservation.seated`; waitlist seating records actual wait minutes; moves/cancels/approvals/no-shows/overrides append audit rows and emit `host_board.updated`; parties of 8+ start `pending` with manager approval + 18% service charge + V1 deposit flag (no card/payment stored); overbooking/pacing conflicts require a manager reason; no-show requires explicit confirmation, grace or manager override with reason, and allows 5-minute undo with guest count/metrics rollback. Host/public creates match existing guests by normalized email/phone and return duplicate-match metadata. Public availability has a 1.5 s single-flight cache invalidated on writes, keeping 50 concurrent queries under the 500 ms p95 budget. Notifications use a sandbox adapter storing FR/EN delivered `notification` rows with provider ref, locale, rendered subject/body, and consent basis: transactional confirmations/pending/cancellations/reminders/waitlist-ready send on the reservation legitimate-purpose basis, explicit transactional consent denials are respected, withdrawn marketing consent never blocks reminders, marketing never sends here, and a 24 h scheduler + manager reminders endpoint sends once per confirmed reservation. Web adds `/book/[slug]` (French default, state-preserving EN toggle, 3-step flow, 7-day strip + date input, 3-column 48 px time grid with unavailable slots and waitlist notice, 390 px layout, policy acknowledgment before confirm, localized confirmation with code/address/map/add-to-calendar/manage link) plus `/book/[slug]/manage/[code]` cancel and the manager `/reservations` book (date/service/section/search toolbar, 15-minute timeline grid, pointer-drag move with 15-minute snap + confirm/conflict errors, new-reservation dialog, detail seat/approve/move/cancel/no-show/undo actions, metrics strip, waitlist tab with add/call/seat suggestions and honest empty state). Tablet host context adds move/cancel/no-show/SMS dialogs, pending status, overbooked warning, and smart seat suggestion banners. Tests: `packages/domain/src/reservations.test.ts` (13 unit tests), `tests/integration/reservations.test.mjs` (7 API tests covering AT-RES-01..25), `tests/e2e/booking.spec.ts` (3 tests against fresh API + web + tablet web: FR 390 px booking + slot removal, EN mid-flow toggle + error preservation, manager seat/drag-move/cancel/no-show/metrics), and STEP-010 smoke contracts.

### Guest CRM (STEP-011)

Migration `0006_guest_crm.sql` adds trigger-maintained normalized search columns to `guest` (`name_normalized`, `phone_normalized`, `email_normalized`) using immutable SQL normalizers (`vif_normalize_guest_name` with accent folding and œ→oe/æ→ae; `vif_normalize_guest_phone` to E.164) that mirror the JS helpers, partial tenant unique indexes for live phone/email (BR-G-01), merge (`merged_into_id`), and privacy lifecycle columns (`anonymized_at`, `deletion_requested_at`). The new tenant-scoped, forced-RLS `guest_export` table stores structured JSONB + CSV snapshots behind a unique SHA-256 capability-token hash expiring in 15 minutes with `vif_app` grants. `@vif/domain` owns the pure guest helpers (`packages/domain/src/guests.ts`): E.164 phone/lowercase email/name normalization shared with reservations, append-only latest-row-wins consent state (marketing requires the latest express grant; transactional defaults to the legitimate-purpose basis unless explicitly denied), case/accent-insensitive tag merging, allergy severity/notes merging, note concatenation, RFC 4180 CSV formatting, and one-row-per-record guest CSV export.

`GuestsModule` exposes authenticated `GET/POST /v1/venues/{venueId}/guests` (ranked accent/case-insensitive 10k-guest search by name/phone/email with VIP/allergy/no-show/last-visit/source/tag filters and cursor pagination), `GET .../guests/duplicates`, `GET/PATCH .../guests/{id}`, `POST .../guests/{id}/consent|merge|export|anonymize`, plus unauthenticated `GET /v1/public/guests/exports/{token}?format=json|csv` (stored payloads, `Cache-Control: no-store`, `content-disposition`, `x-export-expires-at`, 404 after expiry). Routes enforce auth, venue access, RLS, and the RBAC split: owner/manager/host/server/bartender view profiles and edit notes/tags; owner/manager/host edit allergies/VIP and merge (`403` for server/bartender); owner/manager export/anonymize. Create returns `409 duplicate_guest` with field metadata; consent writes append channel/purpose/granted/source/created_at rows and take effect immediately. Merge locks both guests, transfers reservations, waitlist entries, table sessions/closed checks, notifications, exports, and consent rows to the chosen primary, merges tags/allergies/notes with optional per-field overrides, sums visits/no-shows, anonymizes the duplicate (`merged_into_id`, `anonymized_at`, `deleted_at`, normalized keys cleared), and audits `guest.merged`. Export snapshots venue/guest/allergies/tags/consents/reservations/sessions/waitlist/spend and returns 15-minute signed URLs. Anonymization requires explicit confirmation, flags `deletion_requested_at` while open reservations or table sessions exist, then replaces PII with `Invité anonymisé`, clears tags/allergies/consents/exports, redacts notifications/reservation notes, preserves reservation/session/closed-check financial aggregates (`spendSummary`), and appends PII-free `guest.anonymized` audit rows. Audit actions `guest.created`/`guest.updated`/`guest.consent_updated`/`guest.merged`/`guest.exported`/`guest.deletion_requested`/`guest.anonymized` are written in the same RLS transactions, and guest changes emit `host_board.updated` guest events.

The manager `/guests` page replaces its placeholder with a Service Clair CRM: ranked search and filters, table with contact/visits/last visit/tags/consent chips, profile panel built on `GuestCard` (VIP star + tag, amber-soft allergy banners with a full amber border for severe allergies, 2-line notes with Tout voir, tags/contact), consent switches with dated source/status plus append-only log, spend summary, reservation/session/waitlist timeline, duplicate-detecting create dialog, permission-split edit dialog with allergy editor, side-by-side merge dialog (choose primary, per-field overrides, preview counts, confirm), export dialog with JSON/CSV links, and anonymize confirmation/flagged state. Next.js proxies cover venue guest routes and public export downloads; FR/EN catalog keys stay in parity and copy is not hard-coded in JSX. Guest detail and reservation/host-board DTOs carry VIP/allergies for order context; the order header, KDS ticket, and mid-order allergy propagation surfaces (AT-GUEST-09) arrive in STEP-015/017. Tests: `packages/domain/src/guests.test.ts` (5 unit tests), `tests/integration/guests.test.mjs` (10 API tests covering AT-GUEST-01..08/10, 10k-guest search ranking under 300 ms, normalization/duplicates, server 403 RBAC, merge preservation/overrides/audit, consent withdrawal/log, 15-minute JSON/CSV export + expiry, closed-check anonymization, open-reservation deletion flag lifecycle, and cross-tenant isolation), `tests/e2e/guest-merge.spec.ts` (2 tests: VIP/allergy card, SMS consent withdrawal + log, JSON/CSV export download, duplicate create state; side-by-side merge with primary choice, field overrides, history/consent preservation, duplicate anonymization, and audit), and STEP-011 smoke contracts.

### Menu builder and allergens (STEP-012)

STEP-012 reuses the core menu/category/item/modifier tables without a migration. Menu versions are `menu` rows (`draft`/`published` with `version`), dayparts, channels, per-channel prices, optional image metadata, and item kind live in `menu_item.metadata` JSONB (preserving seeded wine metadata and costs), archived items set `menu_item.deleted_at` so order history keeps the referenced item, and published versions are immutable. `@vif/domain` owns the pure rules in `packages/domain/src/menu.ts`: Canada's 14 priority allergens plus `varies`/custom entries, tax classes, dayparts, channels, dietary tags, 200 KB / 4:3 image limits, channel price resolution, contribution margin + food-cost basis points for menu engineering, allergen conflicts, modifier group min/max/required and option selection checks, field-linked publish validation (FR/EN names, price > 0, tax class, station, image, modifiers, duplicate categories, non-empty menu), and the 14-column allergen matrix + RFC 4180 CSV.

`MenusModule` (`apps/api/src/menus/`) exposes authenticated `GET/POST /v1/venues/:venueId/menus`, `GET/PUT /menus/:menuId`, `POST /menus/:menuId/draft|publish`, `GET /menus/allergen-sheet?format=json|csv&menuId=...`, `GET /menus/events` SSE, and granular category/item/modifier-group/modifier-option CRUD, plus public `GET /v1/public/venues/:slug/menu`. Every route enforces auth, venue access, RLS, and `view_menu`/`edit_publish_menu`; invalid drafts can be saved with validation issues, published versions reject mutation with `409 menu_immutable`, item deletion archives instead of hard-deleting (audit `menu.item_archived` with `hardDeleted: false` and order-reference count), and publish validates, writes `menu.published` audit + `sync_outbox` row, and fans out `menu.published` SSE. The public DTO strips costs/private metadata, resolves channel prices and filters by channel/daypart, overlays active `item_86` rows as `soldOut`, serves latest published versions per menu name, and includes the latest published food allergen matrix.

The manager `/menu` page replaces its placeholder with the Service Clair 240 px category tree / item list / 400 px editor: create menu/category/next-version draft, edit FR/EN identity, price/cost/margin/food cost, tax class, category, station, 14 priority + varies + custom allergens, dietary tags, modifier groups/options, dayparts/channels/channel prices, optional image/alt text, availability, archive/restore, inline errors, clickable 14-column + varies allergen matrix with missing-data warning, CSV export and print-only sheet, unsaved/saved state, 10-second autosave with reload restore, blocked-publish dialog with field links, publish preview/confirm/version, immutable read-only state + create draft, archived items, and role read-only state. The public `/qr/[slug]` route (no login/cookies, added to public middleware) renders a sticky venue/language header (FR default, EN toggle, 44 px targets), menu tabs, category jump bar, prominent allergen filter (hides matching and `varies` items), item sheets with description/allergens/dietary/modifiers/disclaimer, top disclaimer, 14-column allergen sheet + printable sheet, 10-second polling for publish and 86 `Épuisé`, wine category notes (`5 choix par défaut au verre`, sulphites note, per-glass badges), and no cart. Next.js proxies mirror all venue menu routes, public menu, and SSE; FR/EN catalog keys stay in parity with no hard-coded JSX copy. Tests: `packages/domain/src/menu.test.ts` + `apps/web/src/features/menu/model.test.ts` (10 unit tests), `tests/integration/menu.test.mjs` (6 API tests covering CRUD, RBAC/RLS, modifiers, validation/immutability/events, archive history, allergen sheets, seeded 40-food/2-varies/80-wine/5-glass-default/sulphites data, 86 overlay), `tests/e2e/menu-publish.spec.ts` (2 tests: autosave/reload, blocked publish field links, matrix toggle/export/print, v1/v2 publish + QR price update + old version preserved; 390 px QR FR/EN prices, filter, item/allergen sheets, print, 80 wines/5 defaults/sulphites, 86 `Épuisé` polling), and STEP-012 smoke contracts. Evidence: `pnpm test -- menu` 10/10, full `pnpm test` 203/203, full `pnpm test:db` 71/71, `pnpm test:e2e -- menu-publish` 2/2, `pnpm lint` 441 files (0 errors/34 warnings), `pnpm typecheck` 20/20 + root, `pnpm build` 14/14, migrate/seed idempotent (0 applied, 4 skipped).

### Manager dashboard v1 (STEP-013)

No migration was needed: STEP-013 reads the existing `table_session`, `order`, `order_item`, `order_item_modifier`, `check`, `reservation`, `waitlist_entry`, `floor`, `table`, `menu_item`, and `category` tables. `@vif/domain` owns the pure reporting rules (`packages/domain/src/reports.ts`): 04:00 service-day bounds in the venue timezone (DST-safe 23-hour spring-forward day), dinner 17:00–22:00 (5 h) / brunch 10:00–14:00 (4 h) windows with Monday closed, service-day covers/check average/turn time/RevPASH (net sales = check subtotal − discounts, tax/tips/service charge excluded; available seats from the latest published floor per name with a closed patio excluded May 1–Oct 15), same-weekday previous comparable service, four fixed 30-minute turn histogram buckets, zero-filled covers-by-hour, sales mix by category (top five + `Autres`, voided items excluded, modifier deltas included), monotonic waitlist funnel, and deterministic insights (max 3: at most two amber warnings — no-show rate above 7 % with a 4-reservation sample floor, turn slower by ≥ 2 min, waitlist below 24 % with 4 entries — then the strongest positive or informational observation: faster turns, waitlist at/above target, a category ≥ 25 % of gross sales, or an hour ≥ 28 % of covers).

`ReportsModule` (`apps/api/src/reports/`) exposes `GET /v1/venues/:venueId/reports/summary`: JSON summary plus `format=csv` with `section=kpis|covers|turns|sales-mix|waitlist` and optional `metric=covers|check_average|turn_time|revpash` for per-KPI drill-down exports. `date` defaults to today's service day when it has any signal, else the latest service day with closed sessions; `service=all|dinner|brunch`, `compare=previous|none`. Every request runs under auth, venue access, tenant RLS, and RBAC (`view_reports` for reads; `export_reports` for CSV — hosts read only, accountant/manager/owner export). Responses cover `final`, `in_progress` (open tables flagged, closed tables counted), `pre_service`, `no_data`, and `closed_day`, with reservations (`expected`, `noShow`, `noShowRate`, reserved covers) and waitlist (`waiting`, `called`, `seated`, conversion, average actual wait) computed over the same window and CSV served as `text/csv; charset=utf-8` with `content-disposition` and `no-store`.

The manager `/dashboard` route replaces its placeholder with the Service Clair "morning-after account": sticky header (title, subtitle, single ember `Exporter CSV` action), a filter toolbar (date, service SegmentedControl, compare Select) whose state lives in the URL, and one `surface` sheet — dateline with status pill, a 22–28 px verdict sentence built from real covers, net sales and turn delta, a hairline-ruled KPI band (Couverts, Addition moyenne, Temps de table, RevPASH) with 28 px tabular values, direction-aware signed deltas (turn time is down-good), definition tooltips on every figure (44 px trigger), whole-cell drill-down dialogs with formula, basis, comparable value, per-KPI CSV export and focus return, four printed figures with horizontal hairlines, direct labels, focus/hover tooltips, aria summaries, table toggles and CSV links (Couverts par heure, Temps de table histogram, Mix des ventes, File d'attente funnel), a "Constats" list of ≤ 3 deterministic findings with severity labels and evidence links, and a generated-at / 04:00 boundary footer. Designed states: pre-service (with the day's reservation and waitlist book and "Voir le dernier service"), closed day (Monday / weekday brunch), past no-data, in-progress banner, delayed (> 300 ms) layout-matched skeleton plus route `loading.tsx`, error panel with `Réessayer`, offline read-only banner (stone-soft, filters/export disabled, auto-refresh on reconnect), read-only host lock indicator with tooltip and no CSV links, accountant export, and a role permission state. Next.js proxies `/api/venues/[venueId]/reports/summary`; FR/EN catalog keys stay in parity with no hard-coded JSX copy. The shared manager topbar was tightened so it fits 390 px without horizontal overflow (theme toggle hidden below `md`, compact locale switch/gaps) while keeping every control ≥ 44 px. Design work followed the Impeccable skill: context from `apps/web`, `new-work.md` code-led Operate flow, `concept-seed --scope surface --mode operate` (dealt lead position 4, `seed:a8fe6163751be9b4`), surface brief + direction contract in `apps/web/.impeccable/surfaces/`, `impeccable detect` returned zero findings, and rendered pages were verified at 1440 / 1024 / 390 px in light, dark, and English.

Tests: `packages/domain/src/reports.test.ts` (18 unit tests), `apps/web/src/features/dashboard/model.test.ts` (9 unit tests), `tests/integration/dashboard.test.mjs` (6 API tests covering RBAC/RLS/validation, KPI/chart/funnel/insight formulas, service filters and compare modes, default date + 04:00 boundary + closed/empty states + patio season, CSV exports, and < 2 s with six weeks of generated data), `tests/e2e/dashboard.spec.ts` (3 tests: full account, tooltips, drill-downs, charts/table toggles/tooltip, insights, CSV downloads, filters, closed/pre-service/no-data, FR→EN switch and warm reload < 2 s over six weeks; host/accountant/server roles, error→retry, delayed skeleton, offline read-only; 390 px and 1024 px reflow with 44 px targets and no overflow), and STEP-013 smoke contracts. Evidence: `pnpm test -- dashboard` 9/9, `pnpm test -- reports` 18/18, `pnpm test` 232/232 across 21 files, `pnpm test:db` 77/77 across 14 files, `pnpm test:e2e -- dashboard` 3/3, `pnpm lint` 458 files (0 errors / 34 warnings), `pnpm typecheck` 20/20 + root, `pnpm build` 14/14, no migration (migrate/seed unchanged).

### Real-time layer (STEP-014)

Migration `0007_realtime_events.sql` adds the append-only, forced-RLS `realtime_event` log (`seq bigserial` → client id `evt_<16-digit seq>`, `tenant_id`, `venue_id`, `event_type`, `version`, `aggregate_id`, `actor_id`, `trace_id`, `idempotency_key`, `occurred_at`, `payload`), unique `(venue_id, idempotency_key)` for idempotent publishes, tenant policy plus `vif_app` SELECT/INSERT/DELETE and sequence USAGE (no UPDATE), and 24-hour retention. `@vif/domain` owns the pure contracts in `packages/domain/src/realtime.ts`: the PLAN §5.3 event catalog (table, reservation, waitlist, order, KDS, check, payment, 86, menu, guest, sync, fiscal, audit plus bridged floor/host-board events), versioned envelope schema, room helpers (`tenant:{id}`, `venue:{id}`, `user:{id}`), event-id parsing/comparison, dedupe/`selectEventsAfter` replay helpers, capped exponential reconnect backoff (±20 % jitter, 500 ms → 10 s), presence surfaces/pruning/snapshot ordering, and optimistic queue helpers (enqueue, rollback, commit, reconcile).

`RealtimeModule` (`apps/api/src/realtime/`) attaches a Socket.IO 4.8.4 server at `/socket.io` to the Fastify HTTP server. The handshake accepts a session JWT (Authorization header, `vif_session` cookie) or a short-lived `realtime` ticket minted by `POST /v1/auth/realtime-token` (both re-validate the server-side `auth_session`, user, memberships, and expiry against Postgres), requires a `venueId`, checks venue access through `PolicyService` (auditing denials), and rejects missing, invalid, revoked, or cross-tenant sockets with `unauthorized`/`venue_required`/`forbidden` errors. Connections join `venue:{id}`, `tenant:{id}`, and `user:{id}`; domain events emit only to the venue room. `@socket.io/redis-adapter` 8.3.0 fans events and peer presence snapshots (`serverSideEmit`) across API instances; when Redis is unavailable at startup or drops mid-flight the service swaps back to the in-memory adapter, refreshes each socket's adapter and room memberships, retries every 5 s, and guards adapter Redis promises so outages cause no unhandled rejections or data loss (AT-CHAOS-07). `RealtimeService.publish` validates the event type/timestamp, inserts under RLS (returning the existing event on idempotency-key replay), emits the envelope, and records delivery latency; existing floor/host-board/menu event services bridge their publishes into the same log (`floor.published`, `menu.published`, `host_board.updated`) without changing their SSE listeners. Reconnecting clients pass `last_event_id`; the gateway sends a `realtime.replay` batch for missed events, joins the room, catches up any events appended during the handshake, and emits `realtime.ready` with head id, replay summary, and presence snapshot. `GET /v1/venues/:venueId/realtime/events?after=evt_…&limit=` serves the same replay page over REST (422 for a malformed cursor), and `GET /v1/venues/:venueId/realtime/presence` returns the current viewers.

Presence tracks each authenticated connection's user, role, surface (`host_board`, `kds`, `dashboard`, `floor`, `menu`, `reservations`, `guests`, `server`, `other`), optional table id, and editing flag. Clients emit `presence.update`; the gateway validates it, broadcasts `presence.updated` snapshots to the venue, merges peer-instance snapshots via Redis (`realtime:presence:sync`/`request`) with heartbeats and TTL pruning, and removes viewers on disconnect. The tablet `/` host board now connects with `socket.io-client` 4.8.4 (`connectVenueRealtime`, backoff matching the shared constants, `lastEventId` cursor, replay/live event handlers for board/reservation/waitlist/guest/floor events), refreshes the snapshot per event with a 10 s offline-only fallback (replacing SSE + 1 s polling), publishes its viewing table/editing state, and shows a `presence-pill` in the topbar with viewer count, names (≥1024 px), self label, and an editing announcement. The manager `/floor` preview now authenticates through `/api/realtime/token` and `useVenueRealtime` instead of EventSource, refreshes on `floor.published`/`host_board.updated`, and shows the venue viewer count. Manager web loads the Socket.IO endpoint from `NEXT_PUBLIC_API_URL` (default `http://127.0.0.1:3001`); production must list the web origin in `VIF_CORS_ORIGINS`. FR/EN catalog keys (`realtime.*`) stay in parity and copy is not hard-coded in JSX. Tests: `packages/domain/src/realtime.test.ts` (7 unit tests), `tests/integration/realtime.test.mjs` (`pnpm test:realtime`, 5 tests: unauthorized/cross-venue/revoked/malformed sockets plus session, ticket, and cookie auth; table/order/KDS/86 and bridged floor/menu/board fan-out isolation with idempotency and REST replay endpoints; reconnect `last_event_id` replay with live catch-up and RESET handling; presence viewing/editing/validation/disconnect/venue isolation; two API instances over the Redis adapter, mid-flight Redis drop with memory fallback, boot against unreachable Redis, and publish→client p95 < 300 ms), `scripts/load.mjs` (`pnpm test:load -- sockets`, 200 sockets × 20 events = 4,000 receipts, p95 ≈ 19 ms with ~1 s connect burst, Redis adapter), and STEP-014 smoke contracts. Evidence: `pnpm test -- realtime` 7/7, `pnpm test:realtime` 5/5, `pnpm test:load -- sockets` passed (200 sockets, 4,000 receipts, p95 < 300 ms), `pnpm test` 240/240 across 22 files, `pnpm test:db` 82/82 across 15 files, `pnpm test:e2e -- host-board` 4/4, `pnpm test:e2e -- floor-plan` 3/3, `pnpm lint` 469 files (0 errors / 34 warnings), `pnpm typecheck` 20/20 + root, `pnpm build` 14/14, `pnpm db:migrate`/`pnpm db:seed` idempotent (migration 0007 applied once, 0 applied / 4 skipped on rerun).

### 86 board and propagation (STEP-018)

Migration `0010_board86.sql` extends forced-RLS `item_86` with `batch_id`, `scope` (`item`/`ingredient`), `ingredient_key`, `note`, `source`, `restore_note`, `restored_by`, batch/active indexes, and a scope check, and adds forced-RLS `item_86_propagation` (batch/action/channel unique status with attempts, last error, external ref, and acknowledgement time), `ingredient`, and `menu_item_ingredient` with `vif_app` grants (55 tables). The Maison Orme seed (v3) carries an ingredient catalog and recipe graph for live and training menus. `@vif/domain` owns `packages/domain/src/board86.ts` (browser-safe `./board86` export): reason presets and legacy normalization, bar-item classification, ingredient dependency expansion, propagation plan/tones, and hub bridge constants.

`Board86Module` exposes `GET/POST /v1/venues/:venueId/86`, `DELETE .../86/:id`, and `POST .../86/:id/retry`. Reads need `view_menu`; marks/restores need `mark_restore_86` (owner/manager/kitchen_manager/kitchen full, bartender bar items only, server/host/accountant 403 with `rbac.denied` audit). Item marks create one `item_86` row; ingredient marks expand to every dependent live item sharing a `batch_id`; advisory locks plus `clientRequestId` batch ids make offline/hub replays idempotent. Marks/restores audit `item.86ed`/`item.restored` (actor, reason, scope, note, affected items, channels), write `sync_outbox` rows, publish realtime `item.86ed`/`item.restored` events, and track Cuisine/Commandes/Menu QR/POS/Livraison (V1) status. Vif channels acknowledge immediately; the POS sandbox hook pushes availability to the connected `lightspeed` integration connection, returns deterministic `ls_sbx_` acknowledgements, and records failures (`pos_disconnected`/`pos_rejected`) without re-enabling Vif channels, leaving a retry queue. Restore ends the rows, stores the optional note/restoring actor, re-enables Vif channels, and pushes the POS restore. Ordering send/QR overlays reuse the active rows (new sends blocked, existing tickets unaffected), and the KDS snapshot carries an `items86` strip while tickets remain bumpable.

The manager `/86` board (Service nav) groups published items by menu category with search and Tous/Disponibles/Épuisés filters, status cards (name, category, price, localized station), a two-tap mark sheet (preset reasons with default Rupture, Article/Ingrédient scope, ingredient selector, affected-items list, optional note, confirm), a restore dialog (confirm + optional note), and an active-propagation panel with pending amber/done moss/failed red dots and POS `Réessayer`. Servers see the ask-kitchen notice with disabled actions; bartenders can only mark bar items. The board connects to Socket.IO realtime with a 10 s fallback, caches snapshots and queued ops in localStorage, applies optimistic changes offline, bridges changes over `vif.hub.86`/`vif-hub-86`, and replays queued marks/restores on reconnect without duplicates. FR/EN `board.*` keys stay in parity with no hard-coded JSX copy. Tests: `packages/domain/src/board86.test.ts` (5), `apps/web/src/features/board86/model.test.ts` (5), `tests/integration/board86.test.mjs` (5 API tests covering AT-86-01-11), `tests/e2e/86-propagation.spec.ts` (4 Playwright tests covering AT-86-01-11), and STEP-018 smoke contracts.

### Offline-first sync (STEP-019)

Migration `0011_offline_sync.sql` extends forced-RLS `sync_outbox` with `origin` (`server`/`client`/`worker`), `device_id`, JSONB `response`, `max_attempts` (positive check), `next_attempt_at`, `synced_at`, and `dead_lettered_at` plus a status/next-attempt index, and extends forced-RLS `sync_conflict` with `entity_id`, `aggregate_type`, `idempotency_key`, JSONB `details`, `resolution_note`, `resolved_by`, `resolved_at`, and `updated_at` plus a venue/resolution index (55 tables). `@vif/domain` owns `packages/domain/src/sync.ts` (browser-safe `./sync` export): UI state derivation (`online`/`syncing`/`offline`/`conflict`), accepted client events (`order.send`, `table.seat`, `table.field_update`, `item86.mark`, `item86.restore`), server-authoritative classification and offline policy for reservations/payments/fiscal documents, canonical payload hashing, six-attempt exponential backoff (1 s base, 5 min cap) and DLQ outcomes, per-field last-write-wins with clock-skew clamping, and non-negative elapsed helpers; RBAC adds `resolve_sync_conflicts` for owner/manager. `@vif/db` adds `powersync.ts`: a PowerSync-compatible working-set schema (venue, tables/sessions, menu, 86, orders, KDS, read-only reservation/payment/fiscal mirrors), SQLite DDL (`local_sync_outbox`, `local_sync_conflict`, `local_sync_meta`), and `LocalSyncStore` built on Node's `node:sqlite` with durable outboxes, payload hashes, idempotency conflicts, policy blocks, backoff/DLQ, and restart persistence.

`SyncModule` exposes `GET /v1/venues/:venueId/sync/status`, `GET .../conflicts`, `POST .../conflicts/:id/resolve`, `POST .../push`, `POST .../retry`, `POST .../process`, and `GET .../outbox` under auth, venue access, RLS, and RBAC. Push verifies payload hashes, serializes idempotency keys with advisory locks and unique outbox rows, blocks reservation/payment/fiscal writes offline with audited `sync.blocked` rows, and replays orders/seating/table-field/86 mutations through the owning services (seat `clientRequestId` replays return the original session and `order.sent`/`table.seat` mirror into `sync_outbox`). Contested seats are first-write-wins: the second attempt inserts a `sync_conflict` (local/remote values + details), audits `sync.conflict.created`, and publishes realtime `sync.conflict`; managers resolve with `keep_remote`/`dismissed` (contested `keep_local` rejected), auditing `sync.conflict.resolved`. Worker jobs and retryable push failures back off exponentially, move to `dlq` after max attempts with a `sync.outbox.dlq` audit + error log, and can be retried manually.

Manager web mounts a global `SyncProvider` and `SyncPill` in the shell with En ligne (label hidden below 1024)/Synchronisation (pulse)/Hors ligne/Conflit + count, a popover (last sync, server time, pending, `Réessayer`, authoritative notes), a 40 px dismissible offline banner, and a non-modal right-side conflict sheet with local vs server values, note, and manager resolution; Next.js proxies mirror the sync routes and the manager header hides the locale switch below `md` to fit 390 px. Tablet host adds AsyncStorage snapshot caching and a durable offline seating outbox (`vif.tablet.sync.host-outbox.<venueId>`) that flushes through `/sync/push` with `clientRequestId`, counts conflicts, and blocks reservation mutations offline; ordering caches snapshots and observes conflict status; the Topbar adds a conflict badge and pressable `sync-details` panel (last sync, pending, authoritative note, retry); KDS shows a red conflict status/count and listens for `sync.conflict`. FR/EN `sync.*` keys stay in parity with no hard-coded JSX copy. Tests: `packages/domain/src/sync.test.ts` (5), `packages/db/src/powersync.test.ts` (3), `apps/web/src/features/sync/model.test.ts` (4), `apps/tablet/src/features/sync/model.test.ts` (3), `tests/integration/sync.test.mjs` (5 API tests covering AT-SYNC-02/03/04/05/08/09, AT-FLOOR-16, AT-CHAOS-10), `tests/e2e/sync.spec.ts` (3 Playwright tests), `scripts/chaos.mjs wan-outage` (30-minute simulated outage with SQLite restart, duplicate replay, conflict resolution, and <60 s replay budget), and STEP-019 smoke contracts.

### Venue Hub (STEP-020)

Full runbook: [`docs/venue-hub.md`](./docs/venue-hub.md). `apps/hub` is a Fastify 5 service listening on LAN port `4000` (configurable `HUB_HOST`/`HUB_PORT`) with a durable SQLite database (`node:sqlite`, WAL) under `HUB_DATA_DIR`, shared `@vif/db` `LocalSyncStore` outbox/conflict tables plus hub tables for events, printers, and print jobs (`HUB_SQLITE_DDL`, idempotent init; no Postgres migration—55 tables remain at `0011`). `GET /health` reports `status`/`version`/`release`/`uptime`, `checks.database` (SQLite latency/schema/size), `checks.disk` (free space/used %), `checks.printer` (mode/queue/printed/failed/DLQ/last error), `checks.sync` (config, WAN state, pending/failed/DLQ, conflicts, last attempt/success/error, next attempt, lag), `checks.discovery`, `checks.realtime`, and top-level `syncLagMs`; it degrades (still HTTP 200) on disk/db/printer/sync-lag issues.

LAN clients discover the hub through Bonjour/mDNS (`_vif-hub._tcp.local`, SRV target `hub.local`, TXT venue/version/paths) using `bonjour-service`, or via `GET /.well-known/vif-hub` / `/discover` (service, protocol version, venue, HTTP/WS/health URLs, capabilities, endpoints). The tablet sync package adds `discoverHub()` (`apps/tablet/src/features/sync/hub-discovery.ts`) to probe an explicit URL, `EXPO_PUBLIC_HUB_URL`, or `http://hub.local:4000/.well-known/vif-hub` and resolve the WebSocket URL. `HubRealtime` serves `ws://hub.local:4000/ws` (`ws` 8.23.4): welcome/ping-pong/subscribe/unsubscribe/presence, channel filters, persisted `hub_event` replay after `lastEventId` (bounded retention), idempotency-keyed event publishing via `POST /v1/venues/:venueId/events`, and heartbeats.

`SyncModule`-compatible local routes accept offline LAN writes at `POST /v1/venues/:venueId/sync/push` (payload-hash verification, per-entry `applied`/`duplicate`/`conflict`/`rejected`/`blocked` results, server-authoritative payment/fiscal/reservation blocked before queueing), inspect `GET .../sync/status|outbox|conflicts`, resolve conflicts (`keep_remote`/`dismissed`), `POST .../sync/retry`, and force `POST .../sync/flush`. `HubSyncAgent` drains the SQLite outbox to the cloud `/sync/push` with the hub bearer token: WAN/network failures keep entries pending with zero attempts burned and apply global backoff (1 s → 60 s), idle `/health` probes detect restoration, and cloud per-entry results map to synced/conflict (with local conflict row + `sync.conflict` event)/blocked/rejected/backoff → DLQ after six attempts. `PrintSpooler` provides a durable SQLite queue (`POST/GET /v1/venues/:venueId/print/jobs`, retry, printer status), sandbox file transport (`<HUB_DATA_DIR>/spool/<jobId>.txt`), idempotency dedupe/rejection, exponential retry/DLQ, interrupted-job recovery, and disabled-printer mode; ESC/POS Epson/Star transports and station routing arrive in STEP-021. Pino JSON logs (stdout + optional `HUB_LOG_FILE`) redact tokens/authorization/cookies/card fields and never log request bodies/headers. `install-cli.ts` + `installer.ts` render and write launchd (`RunAtLoad`, `KeepAlive`, stdout/stderr paths) or systemd (`Restart=always`, `WantedBy=multi-user.target`, `ReadWritePaths`) units plus a token-free env template, with `--print`/`--write`/`--apply` and unit/uninstall commands. Tests: `apps/hub/src/*.test.ts` (26 unit tests: config, discovery, installer, SQLite/outbox, spooler, sync agent, HTTP routes, real WebSocket replay/restart), `apps/tablet/src/features/sync/hub-discovery.test.ts` (4), `tests/integration/hub.test.mjs` (real API WAN outage → hub restart → duplicate-free replay → conflict resolve → health), and STEP-020 smoke contracts.

### CI/CD, observability, feature flags, and seed runner (STEP-006)

Full contract: [`docs/ci-cd.md`](./docs/ci-cd.md).

- **CI/CD:** `.github/workflows/ci.yml` runs `lint`, `typecheck`, `unit`, `integration` (Postgres 16.16 + Redis 7.4.12 services), `e2e`, `visual`, and `build` on every PR and push to `main`; mark all seven as required status checks. On green `main`, `deploy-staging` deploys the API then web to Fly.io (`yyz`) after the API `release_command` runs migrations, polling `https://staging.api.vif.app/health` and staging `/login`. `deploy-production.yml` deploys on tag `v*` behind the GitHub `production` environment approval; `preview.yml` deploys per-PR preview apps (`vif-api-pr-<n>`, `vif-web-pr-<n>`). Required GitHub/Fly secrets are listed in `docs/ci-cd.md`; without them only the local rehearsal runs.
- **Deploy rehearsal + images:** `scripts/deploy.mjs` supports Fly deploys (`pnpm deploy:staging`, `--dry-run`) and `pnpm deploy:staging:local`, which builds production artifacts, migrates, starts the compiled API + production Next server on loopback `:3101`/`:3100`, checks `/health` and `/login`, then stops them. `infra/docker/{api,web}.Dockerfile` build locally in Docker-in-WSL, and `infra/fly/*.toml` configure staging/production apps/health checks.
- **Logs (pino):** JSON logs carry `service`, `environment`, `release`, and per-request `trace_id`, `tenant_id`, `venue_id`, `user_id`, `method`, `route`, `status_code`, `duration_ms`; passwords, tokens, cookies, authorization headers, MFA secrets, password hashes, and card-like fields are redacted.
- **Traces (OpenTelemetry):** one SERVER span per request (`<METHOD> <route>`) with HTTP status/duration and `vif.tenant_id`/`vif.venue_id`/`vif.user_id` when authenticated; exported via OTLP/HTTP JSON to `OTEL_EXPORTER_OTLP_ENDPOINT`/`OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` when set. `x-trace-id` correlates spans, logs, RFC 7807 problems, and Sentry events.
- **Errors (Sentry):** API `@sentry/node` (enabled by `SENTRY_DSN`) captures 5xx problems with `trace_id` tags and scrubs sensitive fields; web `@sentry/nextjs` initializes server instrumentation and lazy-loads the browser SDK only when `NEXT_PUBLIC_SENTRY_DSN` is set. `POST /internal/observability/test-error` exists only when `OBSERVABILITY_TEST_ROUTE=1` and `VIF_ENV != production`. `pnpm test:observability` proves the full pipeline against local mock Sentry and OTLP collectors.
- **Feature flags:** migration `0002_feature_flags.sql` adds tenant-scoped, forced-RLS `feature_flag` rows; `GET /v1/venues/{venueId}/feature-flags` returns flags with `rules.venues[venueId]` overrides, and the seed runner installs the five Maison Orme flags (`training_mode` for the training venue only, `public_booking` on, `moneris_direct`/`google_reserve`/`delivery` off).
- **Seed runner:** `pnpm db:seed` and `pnpm db:reset` run versioned batches (`local.baseline`, `auth.fixtures`, `feature.flags`, `maison-orme.dataset`) recorded in `seed_state`; matching version+checksum is skipped, version bumps re-run, checksum drift errors, and one-time credentials are returned only for applied batches and printed once. `STEP-007` registers the full deterministic Maison Orme dataset on the same runner.
- **Still external:** real GitHub pushes/PR checks, actual Fly.io deploys, and cloud Sentry/OTLP ingestion require the remote and secrets above; tablet React Native Sentry and hub Sentry wiring are deferred to their steps. Feature-flag admin UI and per-tenant mutations arrive with later settings work.

### Local stack (Docker in WSL on Windows)

All containers, images, and named volumes stay inside WSL on Windows; nothing is installed or stored on Windows. `scripts/infra.mjs` detects `win32`, converts the repo path with `wslpath`, and runs `docker compose` in the default WSL distro (override with `VIF_WSL_DISTRO=<name>`). Ensure the Docker daemon is running inside WSL (`wsl -- sudo systemctl start docker`) before starting the stack. On Linux/macOS the script calls `docker compose` directly.

| Service  | Image / version                                 | Host endpoint(s)                   |
| -------- | ----------------------------------------------- | ---------------------------------- |
| Postgres | `postgres:16.16-alpine`                         | `localhost:5432` (db/user `vif`)   |
| Redis    | `redis:7.4.12-alpine`                           | `localhost:6379`                   |
| MinIO    | `chainguard/minio@sha256:f6ecf956…` (by digest) | `localhost:9000` API · `:9001` UI  |
| Mailpit  | `axllent/mailpit:v1.29.7`                       | `localhost:1025` SMTP · `:8025` UI |

```bash
pnpm dev:infra     # start Postgres, Redis, MinIO, Mailpit and wait for health
pnpm infra:ps      # container status
pnpm infra:logs    # last 100 log lines
pnpm infra:down    # stop containers (named volumes are kept)

pnpm db:migrate    # apply Drizzle migrations (0000 baseline through 0011 offline-first sync)
pnpm db:seed       # versioned seed runner: baseline + auth fixtures + feature flags + Maison Orme dataset; prints credentials once
pnpm db:reset      # drop public + drizzle schemas, re-migrate, run the seed runner, print credentials once
pnpm db:generate   # generate a new migration from packages/db/src/schema.ts

pnpm --filter api dev  # API with watch mode on http://127.0.0.1:3001
curl http://localhost:3001/health
```

`GET /health` returns `200` with `status: "ok"` when Postgres and Redis both respond, and `503` with `status: "degraded"` plus the failing check otherwise. `pnpm db:seed` runs the seed runner: `auth.fixtures` creates the Groupe Orme / Maison Orme / Bistro Test tenants and 21 staff fixtures, `feature.flags` installs the Maison Orme flags, `maison-orme.dataset` loads the deterministic floors, menus, guests, reservations, and six weeks of service (plus the training config clone), and generated local-only passwords (and Élise's TOTP secret) are printed once to the console only when the auth batch applies; nothing is committed.

---

## Definition of done

Every step requires:

- [ ] `pnpm typecheck` and `pnpm lint` pass.
- [ ] Relevant unit/integration/E2E tests pass.
- [ ] Step acceptance criteria met.
- [ ] UI matches `DESIGN.md` and passes accessibility checks.
- [ ] No secrets or personal data committed.
- [ ] Migration added if schema changed.
- [ ] Docs updated if behavior/config changed.
- [ ] Progress tracker updated with evidence.

Pilot go-live additionally requires the gates in `docs/acceptance-tests.md` §17.

---

## Product shape

- **Market:** Quebec / Greater Montreal.
- **Segment:** independent full-service dining, 60–150 seats, 1–3 locations.
- **Model:** multi-tenant SaaS; one pilot venue first.
- **Fiscal path:** hybrid — integrate with a certified SRS for the pilot; certify our own SRS in phase 2.
- **Payments:** Moneris semi-integrated terminals; no card data stored.
- **Platform:** iPad-first; manager web; KDS on iPad.
- **Languages:** French first (`fr-CA`), English second (`en-CA`).

**MVP in:** floor/tables, reservations/waitlist, guest CRM/allergies, ordering by seat/course, KDS, 86, splits, payments, reports, offline, RBAC, audit, FR/EN.

**MVP out:** guest QR ordering (menu only), delivery marketplaces, inventory/purchasing, loyalty, own fiscal billing, AI copilot, dynamic pricing, payroll.

---

## Reference

- Revenu Québec mandatory billing, restaurant sector — https://www.revenuquebec.ca/en/businesses/sector-specific-measures/mandatory-billing/mandatory-billing-restaurant-sector
- Revenu Québec certified SRS for WEB-SRM — https://www.revenuquebec.ca/en/partners/product-developers/fields-of-activity/developers-mandatory-billing-cloud-solution/certified-srss-designed-to-communicate-with-the-web-srm/
- Quebec tip rules — https://www.quebec.ca/nouvelles/actualites/details/des-pourboires-calcules-avant-les-taxes-et-des-prix-plus-clairs-a-lepicerie-62679
- Charter of the French Language (Bill 96) — https://legisquebec.gouv.qc.ca/en/document/cs/c-11
- Law 25 — https://legisquebec.gouv.qc.ca/en/document/cs/P-39.1
- CASL — https://crtc.gc.ca/eng/com500/faq500.htm
- Canada priority allergens — https://www.canada.ca/en/health-canada/services/food-nutrition/food-safety/food-allergies-intolerances/food-allergies.html
- Moneris restaurant POS integration — https://www.moneris.com/help/D5K-WH-EN/POS_integration/Restaurant-POS-integration.htm
- Lightspeed Restaurant API — https://developers.lightspeedhq.com/resto-api
- PowerSync — https://www.powersync.com/

---

_Service, made clear. Start with `STEP-001`._
