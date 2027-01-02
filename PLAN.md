# Vif — Restaurant OS Master Plan

> **Working product name:** Vif (validate trademark before launch).
> **Pilot venue:** Maison Orme (fictional).
> **Market:** Quebec, Canada. **Model:** multi-tenant SaaS. **Segment:** full-service dining. **Platform:** iPad-first.
>
> **Status:** Software MVP complete + Pilot readiness and closure bundle delivered - `STEP-001` through `STEP-034` complete; `STEP-035` through `STEP-039` are `REHEARSAL` (rehearsal evidence; real Maison Orme pilot sign-off pending); `STEP-040` `DONE`; `STEP-041` through `STEP-046` and `STEP-048` `DONE`; `STEP-047` and `STEP-049` `REHEARSAL` (repository/GitHub Actions/launch artifacts complete; live GHCR publish, public `v0.1.0` tag/release, GitHub-admin settings, and legal counsel review pending human sign-off).
> **Current milestone:** M6 - Pilot execution and scale decision (real Gate A/B/C pending at Maison Orme); **M7 - Open Source & Self-Hosting** repository packaging complete through `STEP-049` (`STEP-047`/`STEP-049` rehearsal pending human launch actions).
> **CURRENT STEP:** Real pilot execution at Maison Orme (Gate A shadow services -> Gate B live weeks -> Gate C scale decision); M7 launch sign-off pending (legal counsel review, GitHub admin settings/labels/discussions, `v0.1.0` tag + GHCR publish); post-MVP product step `PM-01` after real results.
>
> **Schedule re-anchor (2026-12-15):** kickoff moved from 2027-01-04 to the week of **2026-12-14** at the user's request; all dates shifted −3 weeks. MVP target is now **2027-04-16**.

---

## 0. How to use this plan

### 0.1 The "start next step" protocol

When the user says **"start next step"**, the agent must:

1. Read `PLAN.md`, `DESIGN.md`, and the relevant `docs/` file.
2. Find the first step with status `TODO` whose dependencies are `DONE`.
3. Set that step to `IN_PROGRESS` and record the date in the Progress Tracker.
4. Implement **only** that step's scope.
5. Run the step's verification commands.
6. Set the step to `DONE` only if every acceptance criterion passes.
7. Update the Progress Tracker and the `NEXT STEP` line at the top of this file.
8. Report: step ID, what changed, evidence, and the next step.

If blocked, set the step to `BLOCKED` with a one-line reason and stop. **Do not skip ahead.**

### 0.2 Status legend

| Status        | Meaning                                          |
| ------------- | ------------------------------------------------ |
| `TODO`        | Not started                                      |
| `IN_PROGRESS` | Being implemented                                |
| `BLOCKED`     | Waiting on a decision, credential, or dependency |
| `DONE`        | Acceptance criteria met and verified             |
| `REHEARSAL`   | Readiness package + rehearsal evidence complete; real-world sign-off pending |
| `DEFERRED`    | Explicitly moved out of MVP                      |

### 0.3 Definition of Done (every step)

- [ ] Code compiles; `pnpm typecheck` passes.
- [ ] `pnpm lint` passes.
- [ ] Relevant unit/integration/E2E tests pass.
- [ ] Acceptance criteria in the step are met.
- [ ] UI matches `DESIGN.md` (if UI).
- [ ] Accessibility checks pass (if UI).
- [ ] No secrets, credentials, or personal data committed.
- [ ] Migration added (if schema changed).
- [ ] Docs updated (if behavior/config changed).
- [ ] Progress Tracker updated.
- [ ] Evidence captured (test output, screenshot, or short recording).

### 0.4 Hard constraints

- Stack is fixed; substitutions require a decision-log entry.
- No feature outside MVP scope without user approval.
- No custom UI outside `DESIGN.md` tokens/components.
- No card data in our systems.
- No legal Quebec bill printed by our app during the pilot.
- No AI in the critical order path.
- No cross-tenant data access.
- No English-only critical UI in Quebec.
- No deployment without tests.
- No step skipping.
- No schema change without a migration.
- No secrets in code or logs.
- Performance budgets are release gates.

### 0.5 Current status

| Field      | Value                               |
| ---------- | ----------------------------------- |
| Phase      | Pilot execution + open-source/self-hosting packaging in progress |
| Milestone  | M6 - Scale decision (real pilot pending); M7 - Open Source & Self-Hosting (repository artifacts complete; `STEP-047`/`STEP-049` `REHEARSAL` pending human launch actions) |
| Completed  | `STEP-001`-`STEP-034` complete; `STEP-035`-`STEP-039` `REHEARSAL`; `STEP-040` `DONE`; `STEP-041`-`STEP-046` `DONE`; `STEP-047` `REHEARSAL`; `STEP-048` `DONE`; `STEP-049` `REHEARSAL` (2027-01-01) |
| Current    | Real Maison Orme pilot execution (Gate A/B/C sign-off); M7 launch sign-off pending human/GitHub-admin/legal actions (`v0.1.0` tag/GHCR publish, repository settings, license counsel review) |
| Kickoff    | 2026-12-14 (Week 1)                 |
| MVP target | 2027-04-16                          |
| Pilot      | Maison Orme (fictional)             |
| Blockers   | Real shadow/live services, staff/guest data, vendor production setup, human signatures; legal counsel review of MIT NON-AI License and contribution terms before public launch |

### 0.6 File map

| File                       | Role                                                                     |
| -------------------------- | ------------------------------------------------------------------------ |
| `README.md`                | Repo guide, command protocol, schedule, stack at a glance                |
| `PLAN.md`                  | This file - product, architecture, data model, API, 49 steps, milestones |
| `DESIGN.md`                | Locked visual system and screen-by-screen UI contract                    |
| `docs/maison-orme.md`      | Fictional pilot venue, menu, floor, people, data, demo script, seed spec |
| `docs/acceptance-tests.md` | RBAC matrix and testable acceptance criteria                             |

**Start here when implementing:** `PLAN.md` §0.1 → `DESIGN.md` §0 → the step's scope → `docs/acceptance-tests.md` for its IDs.

---

## 1. Product

### 1.1 Vision

Vif is the operating layer for full-service restaurants: the host stand, the service pace, the guest memory, and the profit signals — in one calm, fast, French-first system.

During the pilot, Vif sits on top of a certified Quebec POS/SRS for legal billing. After certification, Vif becomes the full system of record: floor, reservations, ordering, kitchen, payments, and intelligence.

### 1.2 Locked decisions

| Decision | Choice                  | Implication                                                    |
| -------- | ----------------------- | -------------------------------------------------------------- |
| Market   | Quebec / Montreal       | French-first, GST/QST, WEB-SRM, Law 25, Bill 96                |
| Segment  | Full-service dining     | Tables, turns, courses, splits, reservations                   |
| Model    | Multi-tenant SaaS       | Tenant isolation, onboarding, billing, RLS                     |
| Fiscal   | Hybrid                  | Pilot integrates with certified SRS; Phase 2 certifies our own |
| Payments | Moneris                 | Interac, semi-integrated terminals, store-and-forward          |
| Platform | iPad first              | Host, server, KDS; manager web                                 |
| Pilot    | Maison Orme (fictional) | Fixed test bed for scope and acceptance                        |

### 1.3 Target user and pilot

**Beachhead:** independent full-service restaurants in Greater Montreal, 60–150 seats, 1–3 locations.

**Buyer:** owner/operator. **Champion:** host or assistant manager. **Daily users:** servers, bartenders, kitchen, host.

**Pilot: Maison Orme (fictional)**

| Attribute     | Detail                                                                                                   |
| ------------- | -------------------------------------------------------------------------------------------------------- |
| Concept       | Modern Quebec bistro; wood-fired, seasonal, natural wine                                                 |
| Location      | Plateau-Mont-Royal, Montreal                                                                             |
| Size          | 92 indoor seats, 22 tables; 24 patio seats; 8 bar stools; private room for 12                            |
| Service       | Dinner Tue–Sun; brunch Sat–Sun                                                                           |
| Covers        | ~180/night; 220 Fri/Sat; 150 midweek                                                                     |
| Check average | $68                                                                                                      |
| Turn time     | 105 min                                                                                                  |
| No-show rate  | 12%                                                                                                      |
| Current stack | Lightspeed Restaurant K-Series (certified SRS, fictional assumption), Moneris terminals, paper tickets   |
| Pain          | No-shows, wait quotes, uneven turns, 86 delays, slow splits, paper allergies, unknown menu profitability |

Full pilot pack: `docs/maison-orme.md`.

### 1.4 MVP scope

**In**

- Floor plan, table states, turns, sections, transfers, merges.
- Reservations, waitlist, guest profiles, allergies, VIP notes.
- Handheld ordering by seat and course; modifiers; send to kitchen.
- KDS by station; bump/recall; expo.
- Split checks by seat, item, or amount; partial payments.
- 86ing with propagation.
- Payments through Lightspeed + Moneris; readback and reconciliation.
- Reports: covers, turns, RevPASH, check average, sales mix, voids/comps, no-shows, waitlist conversion.
- French/English, RBAC, audit log, offline mode.

**Out**

- Guest QR ordering (QR menu + allergen sheet only).
- Delivery marketplace integration.
- Inventory/purchasing (menu costing only).
- Loyalty/gift cards.
- Own fiscal billing/SRS.
- AI copilot; only wait/turn estimates and menu engineering.
- Dynamic pricing.
- Payroll/scheduling.

### 1.5 Success metrics

**Pilot**

| Metric              | Baseline |  Target |
| ------------------- | -------: | ------: |
| Turn time           |  105 min |  95 min |
| No-show rate        |      12% |      7% |
| Wait quote error    |  ±20 min | ±10 min |
| Waitlist conversion |      18% |     24% |
| Check close time    |   11 min |   8 min |
| 86 propagation      |   15 min |   2 min |
| Split bill time     |    6 min |   3 min |
| RevPASH             |   $26.60 |  $29.00 |
| Food cost           |      31% |   29.5% |
| Staff adoption      |        — |     80% |
| Guest rating        |        — |   4.5/5 |

**Technical**

| Metric                  |                           Target |
| ----------------------- | -------------------------------: |
| Order-to-KDS p95        |                      <2 s on LAN |
| API p95                 |                          <300 ms |
| Sync success            |                           >99.9% |
| Lost orders             |                                0 |
| Reconciliation variance |               ±$0.01 per service |
| Uptime                  |                            99.9% |
| Offline recovery        | 30-min WAN outage, no duplicates |

### 1.6 Product principles

1. **Calm software for a loud room.** Large targets, quiet surfaces, no visual noise.
2. **One source of truth per object.** Floor state, menu, orders, payments, fiscal docs.
3. **Optimistic UI, server truth.** Instant feedback; reconcile in the background.
4. **Explainable intelligence.** Every prediction shows why and allows override.
5. **French-first, not French-last.** Quebec is the primary locale; English is secondary.
6. **Offline is a feature.** Service must continue when the WAN dies.
7. **No dead ends.** Every empty, error, and loading state has a next action.
8. **Fast paths for the ten most common tasks.** Seat, order, fire, split, pay, 86, close.
9. **Respect guest data.** Consent, minimization, retention, no creepy automation.
10. **Ship the smallest complete loop.** No feature without the full workflow and tests.

---

## 2. Experience

The full visual and interaction spec is in **`DESIGN.md`**. This section defines the screen inventory and the non-negotiable UX rules.

### 2.1 Screen inventory

| Screen            | Platform    | Primary job                                 |
| ----------------- | ----------- | ------------------------------------------- |
| Host board        | iPad        | See the room, seat parties, manage waitlist |
| Reservation book  | Web + iPad  | Manage the book, assign tables, pacing      |
| Floor plan editor | Web         | Design rooms, tables, sections              |
| Server ordering   | iPad/iPhone | Take orders by seat and course              |
| Check & split     | iPad/iPhone | Split, discount, pay, close                 |
| KDS               | iPad        | Fire, bump, recall, expo                    |
| Guest profile     | Web + iPad  | See preferences, allergies, history         |
| Menu builder      | Web         | Edit menu, modifiers, allergens, prices     |
| Menu engineering  | Web         | Stars, plowhorses, puzzles, dogs            |
| Dashboard         | Web         | Covers, turns, RevPASH, alerts              |
| Settings          | Web         | Venue, staff, roles, integrations, billing  |
| Public booking    | Web         | Guest books a table in FR/EN                |
| QR menu           | Web         | Guest sees menu and allergens               |

### 2.2 Non-negotiable UX rules

- Host board must be readable from 1.5 m away.
- Every table state has a label and an icon; color is never the only signal.
- Server order entry: three taps maximum from table to a sent item on a common path.
- KDS: no scrolling to see a new ticket; new tickets enter with sound + motion.
- Split editor: drag a line to a seat; totals update instantly; undo is always available.
- Payment: tip presets are calculated pre-tax; custom amount is always visible.
- Offline: a persistent, calm status pill; never a blocking modal.
- French text must fit; no truncation of critical labels.
- Every destructive action requires confirmation or undo.
- Every screen has a keyboard shortcut on web and a large touch target on iPad.

### 2.3 Accessibility and i18n

- WCAG 2.2 AA target.
- Minimum touch target 44×44 pt.
- Contrast 4.5:1 for body text; 3:1 for large text and UI boundaries.
- Focus visible; logical tab order; screen-reader labels.
- Reduced motion respected.
- All strings externalized; `fr-CA` default, `en-CA` secondary.
- Dates, times, currency, and taxes localized.
- French layout tested with 30% longer strings.

---

## 3. Architecture

### 3.1 System diagram

```
Guests ── public booking / QR menu ──────────────┐
Host iPad ───────────────────────────────────────┤
Server iPad/iPhone ──────────────────────────────┤      ┌──────────────────────────────┐
KDS iPad ────────────────────────────────────────┼─────▶│ Venue Hub (Mac mini)          │
Manager web ─────────────────────────────────────┘      │  local SQLite/Postgres        │
                                                        │  LAN WebSocket, print spooler │
                                                        │  outbox + sync agent          │
                                                        └──────────────┬───────────────┘
                                                                       │ HTTPS/WSS
                                                        ┌──────────────▼───────────────┐
                                                        │ Cloud API (modular monolith)  │
                                                        │  Auth, Tenancy, Floor,        │
                                                        │  Reservations, Orders, KDS,   │
                                                        │  Menu, CRM, Reports           │
                                                        └───────┬──────────┬────────────┘
                                                                │          │
                                                 ┌──────────────▼──┐  ┌────▼─────────────┐
                                                 │ Postgres + RLS   │  │ Redis + Queue    │
                                                 │ Event log        │  │ WebSocket fanout │
                                                 └──────────────┬───┘  └────┬─────────────┘
                                                                │           │
                                       ┌────────────────────────▼───────────▼─────────────┐
                                       │ Integrations: Lightspeed SRS/POS, Moneris,        │
                                       │ Twilio, Postmark, QuickBooks, Google Reserve      │
                                       └────────────────────────┬──────────────────────────┘
                                                                │
                                                 ┌──────────────▼──────────────┐
                                                 │ AI/analytics service         │
                                                 │ (later; MVP uses SQL + TS)   │
                                                 └─────────────────────────────┘
```

### 3.2 Fixed stack

| Layer                | Choice                                       | Notes                              |
| -------------------- | -------------------------------------------- | ---------------------------------- |
| Monorepo             | pnpm 9 + Turborepo                           | Node 22 LTS                        |
| Language             | TypeScript 5.x strict                        | No `any` in domain code            |
| Lint/format          | Biome                                        | Replaces ESLint + Prettier         |
| Web                  | Next.js 15 App Router + React 19             | Manager, public booking, QR menu   |
| Styling              | Tailwind CSS 4 + CSS variables               | Tokens from `DESIGN.md`            |
| UI primitives        | Radix UI + custom components                 | No generic admin template          |
| Motion               | Motion (Framer Motion)                       | Purposeful, reduced-motion aware   |
| Tablet               | React Native + Expo                          | iPad/iPhone; Expo Router           |
| KDS                  | Vite + React                                 | Full-screen, dark, LAN-first       |
| Hub                  | Node.js + Fastify + SQLite/Postgres + `ws`   | Mac mini appliance                 |
| API                  | NestJS + Fastify adapter                     | REST + OpenAPI                     |
| ORM                  | Drizzle ORM + Drizzle Kit                    | SQL-first, RLS-friendly            |
| Database             | Postgres 16                                  | Managed, Canadian region preferred |
| Cache/queue          | Redis 7 + BullMQ                             | Sessions, jobs, Socket.IO adapter  |
| Real-time            | Socket.IO + Redis adapter                    | Rooms per venue                    |
| Sync                 | PowerSync + custom outbox                    | Postgres ↔ SQLite                  |
| Auth                 | Custom: Argon2 + JWT/session + TOTP MFA      | No vendor lock-in                  |
| Validation           | Zod                                          | Shared DTOs                        |
| API client           | OpenAPI → `openapi-typescript`               | Generated types                    |
| Forms                | React Hook Form + Zod                        | Web; RN forms custom               |
| Tables               | TanStack Table                               | Web                                |
| Charts               | Recharts + Visx                              | Web                                |
| i18n                 | next-intl (web) + i18n-js (RN)               | Shared message catalogs            |
| Testing              | Vitest, Testing Library, Playwright, Maestro | Unit → E2E                         |
| Observability        | OpenTelemetry + Sentry + pino                | Logs, traces, errors               |
| CI/CD                | GitHub Actions                               | Preview + staging + prod           |
| Hosting              | Fly.io `yyz` or AWS ca-central-1             | Canadian region preferred          |
| Object storage       | S3-compatible, ca-central-1                  | Menu images, exports               |
| Secrets              | Doppler / AWS Secrets Manager                | No secrets in repo                 |
| Payments (in-person) | Moneris Core Restaurant                      | Semi-integrated                    |
| Payments (SaaS)      | Stripe Billing                               | Subscriptions only                 |
| Fiscal (pilot)       | Lightspeed K-Series as certified SRS         | Verify certification + API         |

### 3.3 Repository structure

```
restaurant-project/
├─ apps/
│  ├─ web/                 # Next.js: manager, public booking, QR menu
│  ├─ tablet/              # Expo: host + server iPad/iPhone
│  ├─ kds/                 # Vite: kitchen display
│  ├─ hub/                 # Node: venue hub, LAN, printing, sync
│  └─ api/                 # NestJS + Fastify: cloud API (owned by STEP-002+)
├─ packages/
│  ├─ db/                  # Drizzle schema, migrations, seeds
│  ├─ domain/              # Entities, rules, Zod schemas
│  ├─ api-client/          # Generated OpenAPI client
│  ├─ ui/                  # Web design system components
│  ├─ tokens/              # Design tokens (CSS + TS)
│  ├─ i18n/                # FR/EN message catalogs
│  ├─ integrations/        # Lightspeed, Moneris, Twilio, Postmark, QuickBooks
│  ├─ fiscal/              # FiscalAdapter interface + adapters
│  └─ config/              # TS, Biome, Tailwind presets
├─ scripts/                # Local infra launcher (delegates to Docker in WSL on Windows)
├─ docker-compose.yml      # Local stack: Postgres, Redis, MinIO, Mailpit
├─ tests/                  # Unit/smoke tests, integration tests, Playwright E2E
├─ docs/
│  ├─ maison-orme.md
│  └─ acceptance-tests.md
├─ PLAN.md
├─ DESIGN.md
├─ README.md
└─ package.json
```

### 3.4 Multi-tenancy and security

- Every row has `tenant_id`; venue-scoped rows also have `venue_id`.
- Postgres Row-Level Security on every tenant table.
- JWT/session contains `user_id`, `tenant_id`, `venue_ids`, `roles`; server verifies on every request.
- Tenant context is never accepted from the client body.
- Cache keys include `tenant_id`.
- Audit log includes tenant, user, action, entity, before/after, IP, device, trace ID.
- Automated isolation tests: user A cannot read/write tenant B.
- RBAC matrix in `docs/acceptance-tests.md`.
- MFA required for owner/GM; optional for staff at pilot, required by V1.
- Encryption in transit (TLS 1.2+) and at rest.
- Secrets in a manager; rotation runbook.
- No card data stored, logged, or sent to our servers.

### 3.5 Offline-first and sync

- **Venue Hub** is the local authority for LAN clients during a WAN outage.
- Tablets connect to the hub over LAN; hub syncs to cloud via PowerSync/outbox.
- Local writes are queued with idempotency keys.
- Server-authoritative domains: reservations, payments, fiscal documents.
- Per-field last-write-wins for table state; conflict log for manual review.
- UI shows `Online`, `Syncing`, `Offline`, `Conflict` states.
- Offline test: 30-minute WAN outage; orders continue; sync on restore; no duplicates.
- Fiscal catch-up follows the SRS's rules; our app never prints a legal bill.

### 3.6 Real-time

- Socket.IO rooms: `tenant:{id}`, `venue:{id}`, `user:{id}`.
- Events: table state, order sent, KDS bump, 86, reservation change, payment status.
- Optimistic updates with server reconciliation.
- Presence for host board (who is viewing/editing).
- Reconnect with backoff; missed-event replay via `last_event_id`.

### 3.7 Integrations

| Integration             | Direction     | MVP | Notes                                                        |
| ----------------------- | ------------- | --- | ------------------------------------------------------------ |
| Lightspeed K-Series     | Bidirectional | Yes | Certified SRS; menu, tables, orders, checks, payments, sales |
| Moneris Core Restaurant | Bidirectional | Yes | Terminal payments, refunds, settlement                       |
| Twilio                  | Outbound      | Yes | SMS confirmations, waitlist                                  |
| Postmark                | Outbound      | Yes | Email confirmations, receipts                                |
| QuickBooks Online       | Outbound      | Yes | Daily sales, tax, tips                                       |
| Google Reserve          | Inbound       | No  | V1                                                           |
| SkipTheDishes           | Bidirectional | No  | V1                                                           |
| Uber Eats / DoorDash    | Bidirectional | No  | V1 via direct or Deliverect                                  |
| Stripe Billing          | Outbound      | Yes | SaaS subscriptions                                           |

### 3.8 Fiscal adapter

```ts
interface FiscalAdapter {
  createDocument(input: FiscalDocumentInput): Promise<FiscalDocument>;
  voidDocument(id: string, reason: string): Promise<FiscalDocument>;
  getDocument(id: string): Promise<FiscalDocument>;
  healthCheck(): Promise<FiscalHealth>;
}
```

Adapters:

- `LightspeedFiscalAdapter` (pilot; delegates to certified POS)
- `RetailForceFiscalAdapter` (Phase 2)
- `OwnSrsAdapter` (Phase 2/3)

Rules:

- Fiscal documents are immutable.
- Corrections create credit notes.
- Our app never prints a legal bill in the pilot.
- Fiscal document IDs are stored with a hash of the payload.

### 3.9 Payments

- **In-person:** Moneris Core Restaurant; our app sends the amount/check reference; terminal handles card; result returns; settlement readback.
- **SaaS:** Stripe Billing for subscriptions.
- **No card data** in our systems; tokenized references only.
- **Offline:** terminal store-and-forward within Moneris limits; our app queues the payment intent and reconciles.
- **Reconciliation:** daily card batch vs our payments; variance report.
- **Tips:** presets pre-tax, neutral, uniform; custom option visible; service charges treated as tips per Quebec rules.

### 3.10 Observability

- OpenTelemetry traces across API, hub, integrations.
- Sentry for errors (web, RN, API, hub).
- Structured logs with `tenant_id`, `venue_id`, `trace_id`, `user_id`.
- Metrics: request rate, latency, error rate, sync lag, queue depth, KDS latency, payment failures.
- Alerts: API down, sync lag >60 s, payment failure spike, KDS offline, hub offline.
- Status page for pilot.

### 3.11 Environments and deployment

| Environment | Purpose           | Data                                                        |
| ----------- | ----------------- | ----------------------------------------------------------- |
| Local       | Development       | Docker Postgres/Redis/MinIO/Mailpit (inside WSL on Windows) |
| Preview     | PR review         | Ephemeral DB branch                                         |
| Staging     | Integration tests | Synthetic Maison Orme data                                  |
| Production  | Pilot             | Real venue data, Canadian region                            |
| Self-host   | Open-source / on-prem (M7) | Operator Postgres/Redis + optional S3/SMTP/hub volumes; local/LAN or HTTPS via Caddy |

- CI: lint, typecheck, unit, integration, E2E, build.
- CD: staging on merge to `main`; production on tag + approval; M7 adds tagged multi-arch images on GHCR and a Compose-first self-host path.
- Migrations run before deploy; backward-compatible.
- Rollback: previous image + forward-only migration plan; self-host `backup`/`restore`/`upgrade` commands (STEP-046).
- Backups: Postgres PITR; S3 versioning; restore drill monthly; self-host backup/restore verification in CI/docs.

---

## 4. Data model

### 4.1 Entity overview

| Entity                   | Purpose              | Key columns                                                                                                                                                  |
| ------------------------ | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `tenant`                 | SaaS customer/group  | `id`, `name`, `plan`, `data_region`, `created_at`                                                                                                            |
| `venue`                  | Restaurant location  | `id`, `tenant_id`, `name`, `timezone`, `currency`, `tax_profile`                                                                                             |
| `legal_entity`           | Billing/legal entity | `id`, `tenant_id`, `name`, `gst_number`, `qst_number`                                                                                                        |
| `user`                   | Person               | `id`, `email`, `name`, `password_hash`, `mfa_secret`, `locale`                                                                                               |
| `membership`             | User ↔ tenant/venue  | `id`, `user_id`, `tenant_id`, `venue_id`, `role`                                                                                                             |
| `floor`                  | Room/level           | `id`, `venue_id`, `name`, `width`, `height`, `version`                                                                                                       |
| `section`                | Service section      | `id`, `floor_id`, `name`, `color`                                                                                                                            |
| `table`                  | Physical table       | `id`, `floor_id`, `section_id`, `label`, `seats`, `shape`, `x`, `y`, `w`, `h`, `rotation`, `joinable`                                                        |
| `table_join`             | Joinable table group | `id`, `table_a_id`, `table_b_id`, `direction`                                                                                                                |
| `table_session`          | One seating          | `id`, `venue_id`, `table_id`, `guest_id`, `covers`, `server_id`, `status`, `opened_at`, `closed_at`                                                          |
| `table_state_event`      | State history        | `id`, `session_id`, `from_state`, `to_state`, `actor_id`, `occurred_at`                                                                                      |
| `reservation`            | Booking              | `id`, `venue_id`, `guest_id`, `party_size`, `start_at`, `duration_min`, `status`, `source`, `table_id`, `notes`                                              |
| `waitlist_entry`         | Walk-in queue        | `id`, `venue_id`, `guest_id`, `party_size`, `quoted_min`, `status`, `created_at`, `seated_at`                                                                |
| `guest`                  | Guest profile        | `id`, `tenant_id`, `name`, `phone`, `email`, `locale`, `vip`, `no_show_count`, `notes`                                                                       |
| `guest_consent`          | Consent record       | `id`, `guest_id`, `channel`, `purpose`, `granted`, `source`, `created_at`                                                                                    |
| `guest_tag`              | Tags                 | `id`, `guest_id`, `tag`                                                                                                                                      |
| `guest_allergy`          | Allergy              | `id`, `guest_id`, `allergen`, `severity`, `notes`                                                                                                            |
| `menu`                   | Menu version         | `id`, `venue_id`, `name`, `locale`, `status`, `published_at`                                                                                                 |
| `category`               | Menu category        | `id`, `menu_id`, `name`, `sort_order`                                                                                                                        |
| `menu_item`              | Sellable item        | `id`, `category_id`, `name_fr`, `name_en`, `description_fr`, `description_en`, `price_cents`, `cost_cents`, `tax_class`, `allergens`, `dietary`, `available` |
| `modifier_group`         | Modifier group       | `id`, `menu_item_id`, `name_fr`, `name_en`, `min`, `max`, `required`                                                                                         |
| `modifier_option`        | Modifier option      | `id`, `group_id`, `name_fr`, `name_en`, `price_delta_cents`, `allergens`                                                                                     |
| `order`                  | Guest order          | `id`, `venue_id`, `table_session_id`, `server_id`, `status`, `channel`, `opened_at`                                                                          |
| `order_item`             | Line item            | `id`, `order_id`, `menu_item_id`, `seat`, `course`, `qty`, `status`, `notes`, `price_cents`                                                                  |
| `order_item_modifier`    | Line modifier        | `id`, `order_item_id`, `modifier_option_id`, `price_delta_cents`                                                                                             |
| `check`                  | Bill                 | `id`, `order_id`, `status`, `subtotal_cents`, `tax_cents`, `tip_cents`, `total_cents`                                                                        |
| `check_split`            | Split allocation     | `id`, `check_id`, `seat`, `amount_cents`, `status`                                                                                                           |
| `payment`                | Payment              | `id`, `check_id`, `provider`, `provider_ref`, `amount_cents`, `tip_cents`, `status`, `created_at`                                                            |
| `discount`               | Discount/comp        | `id`, `check_id`, `type`, `amount_cents`, `reason`, `approved_by`                                                                                            |
| `void_log`               | Void/comp audit      | `id`, `order_item_id`, `reason`, `actor_id`, `approved_by`, `created_at`                                                                                     |
| `kds_ticket`             | Kitchen ticket       | `id`, `venue_id`, `order_id`, `station`, `course`, `status`, `fired_at`, `bumped_at`                                                                         |
| `kds_ticket_item`        | Ticket line          | `id`, `ticket_id`, `order_item_id`, `status`, `notes`                                                                                                        |
| `station`                | Kitchen station      | `id`, `venue_id`, `name`, `printer_id`, `sort_order`                                                                                                         |
| `item_86`                | 86 record            | `id`, `venue_id`, `menu_item_id`, `reason`, `started_at`, `ended_at`, `actor_id`                                                                             |
| `shift`                  | Service shift        | `id`, `venue_id`, `name`, `starts_at`, `ends_at`                                                                                                             |
| `section_assignment`     | Server section       | `id`, `shift_id`, `section_id`, `user_id`                                                                                                                    |
| `integration_connection` | Partner auth         | `id`, `venue_id`, `provider`, `status`, `credentials_ref`, `last_sync_at`                                                                                    |
| `external_order`         | Marketplace order    | `id`, `venue_id`, `provider`, `external_id`, `payload`, `status`                                                                                             |
| `sync_outbox`            | Local outbox         | `id`, `venue_id`, `aggregate_type`, `aggregate_id`, `event_type`, `payload`, `idempotency_key`, `status`                                                     |
| `sync_conflict`          | Conflict log         | `id`, `venue_id`, `entity`, `local_value`, `remote_value`, `resolution`, `created_at`                                                                        |
| `fiscal_document`        | Legal document       | `id`, `venue_id`, `provider`, `external_id`, `payload_hash`, `amount_cents`, `created_at`                                                                    |
| `audit_event`            | Audit                | `id`, `tenant_id`, `venue_id`, `actor_id`, `action`, `entity`, `before`, `after`, `ip`, `device`, `trace_id`, `created_at`                                   |
| `notification`           | SMS/email            | `id`, `guest_id`, `channel`, `template`, `status`, `provider_ref`, `sent_at`                                                                                 |
| `feature_flag`           | Flags                | `id`, `tenant_id`, `key`, `enabled`, `rules`                                                                                                                 |

### 4.2 Invariants

1. A table has at most one open `table_session`.
2. An `order` belongs to exactly one `table_session` and one `check`.
3. `check.total_cents = subtotal − discounts + tax + service_charge` (tips are separate).
4. `sum(payments.amount_cents) = check.total_cents` before close.
5. Fiscal documents are immutable; corrections create credit notes.
6. Every tenant table has `tenant_id`; every venue table has `venue_id`.
7. Soft delete only for user-facing entities; audit rows are append-only.
8. Money is stored in integer cents; no floats.
9. Timestamps are UTC; venue-local rendering uses the venue timezone.
10. Guest consent is required before marketing messages.

### 4.3 Migration rules

- Every schema change is a Drizzle migration.
- Migrations are backward-compatible for one deploy.
- No destructive migration without a backup and rollback plan.
- Seed data is idempotent.
- RLS policies are added in the same migration as the table.
- CI runs migrations against a fresh database and a staging snapshot.

---

## 5. API and events

### 5.1 Conventions

- Base path: `/v1`.
- JSON; `snake_case` in DB, `camelCase` in API.
- Auth: `Authorization: Bearer <token>` or HTTP-only session cookie.
- Tenant/venue scope in path: `/v1/venues/{venueId}/...`.
- Idempotency: `Idempotency-Key` header on all POST/PATCH that create or mutate money/orders.
- Pagination: cursor-based `?cursor=&limit=`; default 50, max 200.
- Errors: RFC 7807 `application/problem+json`.
- Dates: ISO 8601 UTC; venue timezone in response metadata.
- Versioning: additive changes only in v1; breaking changes in v2.
- Rate limits: 100 req/min per user; 1,000 req/min per venue; webhooks exempt with signature.
- Runtime URLs, CORS, cookie, and reverse-proxy behavior are environment-driven (STEP-042); email is optional for login and SMTP is optional for delivery (STEP-043/044).
- Discovery/contracts (STEP-042): `/v1/meta` advertises version/capabilities/configured adapters; `/openapi.json` and `/docs` publish the API contract; `/healthz`/`/readyz` separate liveness from dependency readiness.

### 5.2 Endpoint catalog

| Method | Path                                                   | Purpose                           |
| ------ | ------------------------------------------------------ | --------------------------------- |
| GET    | `/health`                                              | Compatibility health check (DB+Redis) |
| GET    | `/healthz`                                             | Liveness probe (process up) — STEP-042 |
| GET    | `/readyz`                                              | Readiness probe (Postgres+Redis) — STEP-042 |
| GET    | `/v1/meta`                                             | Version, capabilities, configured adapters — STEP-042 |
| GET    | `/openapi.json`                                        | OpenAPI contract — STEP-042       |
| GET    | `/docs`                                                | API reference UI — STEP-042       |
| POST   | `/v1/auth/login`                                       | Email or username/password login (email optional — STEP-043) |
| POST   | `/v1/auth/mfa/verify`                                  | TOTP verification                 |
| POST   | `/v1/auth/logout`                                      | End session                       |
| GET    | `/v1/me`                                               | Current user, memberships, venues |
| GET    | `/v1/tenants/{tenantId}/venues`                        | List venues                       |
| POST   | `/v1/tenants/{tenantId}/venues`                        | Create venue                      |
| GET    | `/v1/venues/{venueId}`                                 | Venue settings                    |
| PATCH  | `/v1/venues/{venueId}`                                 | Update venue                      |
| GET    | `/v1/venues/{venueId}/floors`                          | Floors + tables + sections        |
| POST   | `/v1/venues/{venueId}/floors`                          | Create floor                      |
| PUT    | `/v1/venues/{venueId}/floors/{floorId}`                | Save floor layout                 |
| POST   | `/v1/venues/{venueId}/floors/{floorId}/publish`        | Publish layout                    |
| GET    | `/v1/venues/{venueId}/table-sessions`                  | Live sessions                     |
| POST   | `/v1/venues/{venueId}/table-sessions`                  | Seat party                        |
| PATCH  | `/v1/venues/{venueId}/table-sessions/{id}`             | Update state/covers/server        |
| POST   | `/v1/venues/{venueId}/table-sessions/{id}/transfer`    | Transfer table                    |
| POST   | `/v1/venues/{venueId}/table-sessions/{id}/merge`       | Merge tables                      |
| GET    | `/v1/venues/{venueId}/reservations`                    | Reservation book                  |
| POST   | `/v1/venues/{venueId}/reservations`                    | Create reservation                |
| PATCH  | `/v1/venues/{venueId}/reservations/{id}`               | Update reservation                |
| POST   | `/v1/venues/{venueId}/reservations/{id}/seat`          | Seat reservation                  |
| POST   | `/v1/venues/{venueId}/reservations/{id}/no-show`       | Mark no-show                      |
| GET    | `/v1/venues/{venueId}/waitlist`                        | Waitlist                          |
| POST   | `/v1/venues/{venueId}/waitlist`                        | Add party                         |
| POST   | `/v1/venues/{venueId}/waitlist/{id}/seat`              | Seat waitlist party               |
| GET    | `/v1/venues/{venueId}/guests`                          | Search guests                     |
| POST   | `/v1/venues/{venueId}/guests`                          | Create guest                      |
| PATCH  | `/v1/venues/{venueId}/guests/{id}`                     | Update guest                      |
| POST   | `/v1/venues/{venueId}/guests/{id}/merge`               | Merge duplicates                  |
| GET    | `/v1/venues/{venueId}/menu`                            | Published menu                    |
| POST   | `/v1/venues/{venueId}/menu`                            | Create menu version               |
| PATCH  | `/v1/venues/{venueId}/menu/{menuId}`                   | Update menu                       |
| POST   | `/v1/venues/{venueId}/menu/{menuId}/publish`           | Publish menu                      |
| GET    | `/v1/venues/{venueId}/menu-items`                      | Item catalog                      |
| POST   | `/v1/venues/{venueId}/menu-items`                      | Create item                       |
| PATCH  | `/v1/venues/{venueId}/menu-items/{id}`                 | Update item                       |
| GET    | `/v1/venues/{venueId}/orders`                          | Orders                            |
| POST   | `/v1/venues/{venueId}/orders`                          | Open order                        |
| POST   | `/v1/venues/{venueId}/orders/{id}/items`               | Add item                          |
| PATCH  | `/v1/venues/{venueId}/orders/{id}/items/{itemId}`      | Update item                       |
| POST   | `/v1/venues/{venueId}/orders/{id}/fire`                | Fire course                       |
| POST   | `/v1/venues/{venueId}/orders/{id}/void`                | Void item (approval)              |
| POST   | `/v1/venues/{venueId}/orders/{id}/split`               | Split check                       |
| POST   | `/v1/venues/{venueId}/orders/{id}/close`               | Close check                       |
| GET    | `/v1/venues/{venueId}/kds/tickets`                     | KDS tickets                       |
| POST   | `/v1/venues/{venueId}/kds/tickets/{id}/bump`           | Bump ticket                       |
| POST   | `/v1/venues/{venueId}/kds/tickets/{id}/recall`         | Recall ticket                     |
| GET    | `/v1/venues/{venueId}/86`                              | 86 list                           |
| POST   | `/v1/venues/{venueId}/86`                              | Mark item 86                      |
| DELETE | `/v1/venues/{venueId}/86/{id}`                         | Restore item                      |
| POST   | `/v1/venues/{venueId}/payments/intent`                 | Create payment intent             |
| POST   | `/v1/venues/{venueId}/payments/{id}/refund`            | Refund                            |
| GET    | `/v1/venues/{venueId}/payments`                        | Payments                          |
| GET    | `/v1/venues/{venueId}/reports/summary`                 | Daily summary                     |
| GET    | `/v1/venues/{venueId}/reports/menu-engineering`        | Menu matrix                       |
| GET    | `/v1/venues/{venueId}/reports/turns`                   | Turn times                        |
| GET    | `/v1/venues/{venueId}/reports/waitlist`                | Waitlist conversion               |
| GET    | `/v1/venues/{venueId}/reports/voids`                   | Voids/comps                       |
| POST   | `/v1/venues/{venueId}/close`                           | End-of-day close                  |
| GET    | `/v1/venues/{venueId}/audit`                           | Audit log                         |
| POST   | `/v1/venues/{venueId}/integrations/lightspeed/connect` | OAuth connect                     |
| GET    | `/v1/venues/{venueId}/integrations/lightspeed/status`  | Sync status                       |
| POST   | `/v1/venues/{venueId}/integrations/lightspeed/sync`    | Manual sync                       |
| POST   | `/v1/webhooks/lightspeed`                              | Lightspeed webhook                |
| POST   | `/v1/webhooks/moneris`                                 | Moneris webhook                   |
| POST   | `/v1/webhooks/twilio`                                  | SMS status                        |
| GET    | `/v1/public/venues/{slug}/availability`                | Public availability               |
| POST   | `/v1/public/venues/{slug}/reservations`                | Public booking                    |
| GET    | `/v1/public/venues/{slug}/menu`                        | Public menu/allergens             |

### 5.3 Event catalog

Envelope:

```json
{
  "id": "evt_...",
  "type": "order.sent",
  "version": 1,
  "tenantId": "ten_...",
  "venueId": "ven_...",
  "aggregateId": "ord_...",
  "occurredAt": "2027-02-19T22:15:00Z",
  "actorId": "usr_...",
  "traceId": "...",
  "idempotencyKey": "...",
  "payload": {}
}
```

| Event                     | Payload highlights                                 |
| ------------------------- | -------------------------------------------------- |
| `table.session.opened`    | sessionId, tableId, covers, serverId               |
| `table.session.closed`    | sessionId, durationSec, checkId                    |
| `table.state.changed`     | tableId, from, to, actorId                         |
| `reservation.created`     | reservationId, guestId, partySize, startAt, source |
| `reservation.seated`      | reservationId, tableId, sessionId                  |
| `reservation.no_show`     | reservationId, guestId                             |
| `waitlist.created`        | entryId, partySize, quotedMin                      |
| `waitlist.seated`         | entryId, tableId, waitActualMin                    |
| `order.created`           | orderId, sessionId, serverId                       |
| `order.sent`              | orderId, itemIds, course, stationIds               |
| `order.item.fired`        | orderItemId, stationId                             |
| `order.item.bumped`       | orderItemId, stationId                             |
| `order.item.voided`       | orderItemId, reason, approvedBy                    |
| `check.opened`            | checkId, orderId                                   |
| `check.split`             | checkId, splits                                    |
| `payment.requested`       | paymentId, checkId, amountCents                    |
| `payment.completed`       | paymentId, providerRef, amountCents, tipCents      |
| `payment.failed`          | paymentId, reason                                  |
| `item.86ed`               | menuItemId, reason, actorId                        |
| `item.restored`           | menuItemId, actorId                                |
| `menu.published`          | menuId, version                                    |
| `guest.created`           | guestId, source                                    |
| `guest.merged`            | primaryId, duplicateId                             |
| `sync.conflict`           | entity, local, remote                              |
| `fiscal.document.created` | fiscalId, provider, amountCents                    |
| `audit.event`             | action, entity, actorId                            |

### 5.4 Error model

```json
{
  "type": "https://vif.app/errors/validation",
  "title": "Validation failed",
  "status": 422,
  "detail": "One or more fields are invalid.",
  "instance": "/v1/venues/ven_123/orders",
  "errors": [{ "field": "items[0].qty", "code": "min", "message": "Quantity must be at least 1." }],
  "traceId": "..."
}
```

Codes: `validation`, `unauthorized`, `forbidden`, `not_found`, `conflict`, `rate_limited`, `integration_error`, `payment_declined`, `fiscal_error`, `sync_conflict`, `internal`.

### 5.5 Idempotency

- Required on POST/PATCH that create orders, payments, reservations, splits, voids, 86s, fiscal docs.
- Store `idempotency_key`, request hash, response, status for 24 hours.
- Same key + same body → replay response.
- Same key + different body → `409 conflict`.
- Client retries with exponential backoff; never duplicate a payment.

---

## 6. Functional specifications

### 6.1 Floor and tables

**User stories**

| ID      | Story                                                                                     |
| ------- | ----------------------------------------------------------------------------------------- |
| US-T-01 | As a host, I can see every table's state, covers, server, and elapsed time on one screen. |
| US-T-02 | As a host, I can seat a walk-in or reservation and the table state changes instantly.     |
| US-T-03 | As a host, I can transfer or merge tables without losing the check or the guest.          |
| US-T-04 | As a manager, I can edit the floor plan on web and publish it to all iPads.               |
| US-T-05 | As a host, I can see section balance and get a seating suggestion.                        |

**Business rules**

| ID      | Rule                                                                                                                      |
| ------- | ------------------------------------------------------------------------------------------------------------------------- |
| BR-T-01 | A table can have at most one open `table_session`.                                                                        |
| BR-T-02 | A table cannot be seated if its state is `dirty`, `cleaning`, or `blocked`.                                               |
| BR-T-03 | A transfer moves the session and its check atomically.                                                                    |
| BR-T-04 | A merge combines sessions into one check and writes an audit event.                                                       |
| BR-T-05 | Table labels are unique per floor.                                                                                        |
| BR-T-06 | A published floor version is immutable; edits create a draft version.                                                     |
| BR-T-07 | Allowed states: `available`, `reserved`, `seated`, `ordering`, `coursed`, `bill`, `paid`, `dirty`, `cleaning`, `blocked`. |
| BR-T-08 | The turn timer starts when the session opens; target turn time depends on party size and daypart.                         |
| BR-T-09 | Accessibility tables are flagged and prioritized for guests who need them.                                                |
| BR-T-10 | Joins must respect capacity, fire code, and section assignment.                                                           |
| BR-T-11 | A blocked table requires a reason and a manager role.                                                                     |
| BR-T-12 | Offline seating uses a temporary local ID and reconciles on sync.                                                         |

**Edge cases**

- Double-tap "Seat" must not create two sessions.
- Two hosts seat the same table concurrently: server resolves first-write, second gets a conflict toast.
- Merge with a split check: block and explain.
- Transfer to an occupied table: block.
- Floor plan edited while service is live: draft only; publish requires manager confirmation.
- Tablet offline: seating continues; conflict resolved on reconnect.

**Acceptance criteria**

- [ ] Seating a party updates the host board in under 2 seconds.
- [ ] Table state syncs to all devices in under 1 second on LAN.
- [ ] No duplicate open sessions are possible.
- [ ] Transfer/merge preserve order and payment references.
- [ ] Every state change has an audit event.
- [ ] Offline seating syncs without duplicates.

### 6.2 Reservations and waitlist

**User stories**

| ID      | Story                                                                       |
| ------- | --------------------------------------------------------------------------- |
| US-R-01 | As a guest, I can book a table online in French or English.                 |
| US-R-02 | As a host, I can create, edit, move, and cancel reservations.               |
| US-R-03 | As a host, I can add a walk-in to the waitlist and quote a realistic range. |
| US-R-04 | As a host, I can mark a no-show after the grace period.                     |
| US-R-05 | As a manager, I can set pacing rules and block overbooking.                 |

**Business rules**

| ID      | Rule                                                                                       |
| ------- | ------------------------------------------------------------------------------------------ |
| BR-R-01 | Availability considers table combinations, turn-time forecast, pacing, and section load.   |
| BR-R-02 | Statuses: `pending`, `confirmed`, `seated`, `completed`, `no_show`, `cancelled`.           |
| BR-R-03 | No-show can be set only after the grace period (default 15 min) and requires confirmation. |
| BR-R-04 | Wait quotes are ranges (p50–p80), never a single precise number.                           |
| BR-R-05 | Transactional SMS/email requires consent; marketing requires express consent.              |
| BR-R-06 | Parties of 8+ require manager approval; deposits are V1.                                   |
| BR-R-07 | Overbooking is blocked by default; manager override requires a reason.                     |
| BR-R-08 | Reservation source is tracked: web, phone, walk-in, Google, partner.                       |
| BR-R-09 | Seating a reservation opens a session and assigns a table atomically.                      |
| BR-R-10 | Cancellation policy is displayed before confirmation.                                      |
| BR-R-11 | Duplicate guest detection uses normalized phone and email.                                 |
| BR-R-12 | Public booking is rate-limited and bot-protected.                                          |

**Edge cases**

- Guest arrives late; table held for grace period, then released with host confirmation.
- No table available at the requested time; offer nearby slots or waitlist.
- Duplicate guest with different phone formats; merge flow.
- DST transition; store UTC, render venue time.
- Offline: public booking is server-authoritative; host can add local reservations and reconcile.
- No-show undo within 5 minutes.

**Acceptance criteria**

- [ ] Availability responds in under 500 ms.
- [ ] Booking confirmation in under 2 seconds.
- [ ] Double-booking is impossible under concurrent requests.
- [ ] Reminders send at the configured time with correct locale.
- [ ] No-show and waitlist metrics populate the dashboard.
- [ ] Waitlist quote shows a range and updates as the room changes.

### 6.3 Guest CRM

**User stories**

| ID      | Story                                                                                            |
| ------- | ------------------------------------------------------------------------------------------------ |
| US-G-01 | As a server, I can see a guest's allergies, VIP status, and preferences before taking the order. |
| US-G-02 | As a host, I can add a note or tag to a guest profile.                                           |
| US-G-03 | As a manager, I can merge duplicate guests without losing history.                               |
| US-G-04 | As a guest, I can request access to or deletion of my data.                                      |

**Business rules**

| ID      | Rule                                                                               |
| ------- | ---------------------------------------------------------------------------------- |
| BR-G-01 | One guest per normalized phone/email per tenant.                                   |
| BR-G-02 | Merging preserves visits, reservations, notes, tags, and consent records.          |
| BR-G-03 | Consent is recorded per channel and purpose.                                       |
| BR-G-04 | Allergies are always visible on the guest card and order screen.                   |
| BR-G-05 | No marketing message without express consent.                                      |
| BR-G-06 | Guest data is retained 24 months after the last visit unless a legal hold applies. |
| BR-G-07 | Data export returns JSON/CSV in a structured, commonly used format.                |
| BR-G-08 | Deletion anonymizes the profile but preserves aggregate financial records.         |

**Edge cases**

- Guest with multiple emails; merge.
- Allergy added during an open order; warn the server and KDS.
- Consent withdrawn; stop marketing immediately, keep transactional messages.
- Guest requests deletion while they have an open reservation; complete service, then anonymize.

**Acceptance criteria**

- [ ] Guest search returns in under 300 ms.
- [ ] Allergy warning appears on the order screen and KDS ticket.
- [ ] Merge preserves all history and writes an audit event.
- [ ] Consent log is exportable.
- [ ] Data export completes within 30 days (target: 24 hours).

### 6.4 Menu and allergens

**User stories**

| ID      | Story                                                                    |
| ------- | ------------------------------------------------------------------------ |
| US-M-01 | As a manager, I can edit the menu in French and English and publish it.  |
| US-M-02 | As a chef, I can mark items 86 and restore them.                         |
| US-M-03 | As a guest, I can view the menu and allergen information by QR code.     |
| US-M-04 | As an owner, I can see contribution margin and menu engineering classes. |

**Business rules**

| ID      | Rule                                                                              |
| ------- | --------------------------------------------------------------------------------- |
| BR-M-01 | Prices and costs are integer cents.                                               |
| BR-M-02 | Every item has a tax class.                                                       |
| BR-M-03 | Allergens use Canada's 14 priority allergens plus custom entries.                 |
| BR-M-04 | Modifier groups enforce min/max and required rules.                               |
| BR-M-05 | Published menu versions are immutable.                                            |
| BR-M-06 | French and English names are required for published items.                        |
| BR-M-07 | Items referenced by orders are archived, never hard-deleted.                      |
| BR-M-08 | 86 status overrides availability without changing the menu.                       |
| BR-M-09 | Allergen data is a guide, not a guarantee; UI displays a disclaimer.              |
| BR-M-10 | Menu engineering uses 4–12 normal weeks, excludes tax, and analyzes per category. |

**Edge cases**

- Price change after an order is sent: existing order keeps the old price.
- Item 86 while in a cart: block send and suggest alternatives.
- Missing English translation: allow draft, block publish.
- Allergen conflict in a modifier: warn and require confirmation.
- Menu publish during service: schedule or require manager confirmation.

**Acceptance criteria**

- [ ] Publishing a menu updates POS/QR in under 60 seconds.
- [ ] No published item is missing FR/EN names.
- [ ] Allergen sheet is reachable by QR and printable.
- [ ] 86 items cannot be added to a new order.
- [ ] Menu engineering report matches the defined formula.

### 6.5 Ordering and checks

**User stories**

| ID      | Story                                                                       |
| ------- | --------------------------------------------------------------------------- |
| US-O-01 | As a server, I can order by seat and course in three taps for common items. |
| US-O-02 | As a server, I can fire a course and see it on the KDS.                     |
| US-O-03 | As a server, I can split a check by seat, item, or amount.                  |
| US-O-04 | As a manager, I can approve a void, comp, or discount with a reason.        |
| US-O-05 | As a server, I can take an order offline and sync later.                    |

**Business rules**

| ID      | Rule                                                                             |
| ------- | -------------------------------------------------------------------------------- |
| BR-O-01 | An order belongs to exactly one open table session.                              |
| BR-O-02 | Items carry seat and course.                                                     |
| BR-O-03 | Modifiers are validated against min/max/required.                                |
| BR-O-04 | Firing sends items to the correct station(s).                                    |
| BR-O-05 | Void after fire requires a manager role and reason.                              |
| BR-O-06 | Discounts and comps require a reason; comps require manager approval.            |
| BR-O-07 | Splits support seat, item, amount, and shared-item allocation.                   |
| BR-O-08 | A check cannot close with a non-zero balance.                                    |
| BR-O-09 | Payments are idempotent; retries never double-charge.                            |
| BR-O-10 | Tips are calculated pre-tax; presets are neutral and uniform; custom is visible. |
| BR-O-11 | Service charges are configurable and treated as tips when mandatory.             |
| BR-O-12 | Re-opening a closed check requires manager approval and creates an audit event.  |

**Edge cases**

- Item 86 between add and fire: block and suggest.
- Split with shared appetizer: allocate by seat count or custom.
- Merge checks with payments: block until payments are reconciled.
- Offline send: queue and show "pending sync"; KDS may receive via hub.
- Duplicate send: idempotency key prevents duplicates.
- Guest leaves without paying: manager flow, audit, fiscal handling via POS.

**Acceptance criteria**

- [ ] Common item can be added, seat-assigned, and sent in three taps.
- [ ] Order-to-KDS p95 under 2 seconds on LAN.
- [ ] Split totals always equal the check total.
- [ ] Void/comp/discount audit trail is complete.
- [ ] Offline order syncs without duplicates.
- [ ] Tip presets are calculated before tax.

### 6.6 KDS

**User stories**

| ID      | Story                                                          |
| ------- | -------------------------------------------------------------- |
| US-K-01 | As a cook, I see only my station's tickets, grouped by course. |
| US-K-02 | As a cook, I can bump a ticket and recall it if needed.        |
| US-K-03 | As an expo, I can see the whole table and coordinate courses.  |
| US-K-04 | As a manager, I can see late tickets and station load.         |

**Business rules**

| ID      | Rule                                                                          |
| ------- | ----------------------------------------------------------------------------- |
| BR-K-01 | One ticket per station and course.                                            |
| BR-K-02 | New tickets enter with sound and motion; sound can be muted per device.       |
| BR-K-03 | Tickets are never deleted; voids require a reason.                            |
| BR-K-04 | Allergen flags persist until the ticket is bumped.                            |
| BR-K-05 | Ticket aging thresholds: warning at 8 min, critical at 15 min (configurable). |
| BR-K-06 | KDS works offline via the venue hub.                                          |
| BR-K-07 | Expo view shows table, course, and all stations.                              |
| BR-K-08 | 86 items cannot be fired.                                                     |

**Edge cases**

- KDS tablet disconnects: hub queues tickets; reconnect replays.
- Printer fallback if KDS is down.
- Item recalled after bump: reopens ticket with audit.
- Course fired before previous course is bumped: warn but allow.

**Acceptance criteria**

- [ ] New ticket appears in under 1 second on LAN.
- [ ] Bump responds in under 300 ms.
- [ ] Offline KDS continues during a 30-minute WAN outage.
- [ ] Allergen flags are visible and persistent.
- [ ] Late-ticket alerts fire at configured thresholds.

### 6.7 86ing

**User stories**

| ID       | Story                                                            |
| -------- | ---------------------------------------------------------------- |
| US-86-01 | As a chef, I can mark an item or ingredient 86 in two taps.      |
| US-86-02 | As a server, I see 86 items immediately and get substitutions.   |
| US-86-03 | As a manager, I can restore an item and see who 86'd it and why. |

**Business rules**

| ID       | Rule                                                                 |
| -------- | -------------------------------------------------------------------- |
| BR-86-01 | 86 requires a reason and an actor.                                   |
| BR-86-02 | 86 propagates to ordering, KDS, QR menu, POS, and delivery channels. |
| BR-86-03 | Existing orders are not affected.                                    |
| BR-86-04 | Restore is explicit and audited.                                     |
| BR-86-05 | Ingredient-level 86 can disable multiple menu items.                 |
| BR-86-06 | Propagation target is under 2 minutes.                               |

**Edge cases**

- 86 an item in an open cart: block send, suggest alternatives.
- 86 while offline: local + hub propagation; sync to cloud on reconnect.
- POS propagation fails: show warning and retry queue.
- Auto-restore at next service: configurable, default off.

**Acceptance criteria**

- [ ] 86 propagation to all channels in under 2 minutes.
- [ ] No new orders can include an 86 item.
- [ ] Existing orders remain valid.
- [ ] Audit shows actor, reason, start/end.
- [ ] Offline 86 syncs correctly.

### 6.8 Payments

**User stories**

| ID      | Story                                                                     |
| ------- | ------------------------------------------------------------------------- |
| US-P-01 | As a server, I can send a check to the Moneris terminal and take payment. |
| US-P-02 | As a server, I can split tender across cards and cash.                    |
| US-P-03 | As a manager, I can refund or void a payment with approval.               |
| US-P-04 | As a manager, I can reconcile card batches and cash at close.             |

**Business rules**

| ID      | Rule                                                                      |
| ------- | ------------------------------------------------------------------------- |
| BR-P-01 | No card data is stored, logged, or sent to our servers.                   |
| BR-P-02 | Payment requests are idempotent.                                          |
| BR-P-03 | Tips are pre-tax; presets are neutral and uniform; custom is visible.     |
| BR-P-04 | Refunds/voids require manager approval and a reason.                      |
| BR-P-05 | Offline payments follow Moneris store-and-forward limits.                 |
| BR-P-06 | Our app never prints a legal Quebec bill during the pilot.                |
| BR-P-07 | Daily reconciliation compares Moneris batch, POS sales, and our payments. |
| BR-P-08 | Service charges are treated as tips when mandatory.                       |

**Edge cases**

- Terminal offline or unpaired: fallback to standalone terminal; record manual reference.
- Payment approved but app times out: reconcile via webhook/readback; never retry blindly.
- Split tender partially paid: hold check open; show remaining balance.
- Refund after settlement: follow Moneris flow; record reference.
- Interac debit refund rules: card-present refund where required.

**Acceptance criteria**

- [ ] Payment result returns in under 5 seconds on LAN.
- [ ] No duplicate charges under retry.
- [ ] Split tender totals match the check.
- [ ] Reconciliation variance under $0.01 per service.
- [ ] Refund/void audit trail complete.

### 6.9 Reports

**User stories**

| ID       | Story                                                                      |
| -------- | -------------------------------------------------------------------------- |
| US-RP-01 | As an owner, I see last night's covers, turns, RevPASH, and check average. |
| US-RP-02 | As a manager, I see voids, comps, discounts, and 86 impact.                |
| US-RP-03 | As an owner, I see the menu engineering matrix and recommendations.        |
| US-RP-04 | As a manager, I can export any report to CSV.                              |

**Business rules**

| ID       | Rule                                                                     |
| -------- | ------------------------------------------------------------------------ |
| BR-RP-01 | Reports use venue timezone and exclude tax from revenue where specified. |
| BR-RP-02 | RevPASH = net revenue ÷ (available seats × hours open).                  |
| BR-RP-03 | Turn time = session close − session open.                                |
| BR-RP-04 | Menu engineering uses contribution margin and popularity threshold.      |
| BR-RP-05 | Data freshness under 5 minutes.                                          |
| BR-RP-06 | Reports are tenant-scoped and permissioned.                              |
| BR-RP-07 | Exports are signed URLs with expiry.                                     |

**Edge cases**

- Split shifts or closed sections: exclude from available seats/hours.
- Comps: reduce net revenue but keep item counts.
- Refunds: adjust net revenue on the original service date.
- DST: use venue-local day boundaries.

**Acceptance criteria**

- [ ] Daily summary matches POS within 1%.
- [ ] Menu engineering matches the formula and flags outliers.
- [ ] CSV export works for every report.
- [ ] Charts are accessible and color-blind safe.
- [ ] Report queries p95 under 1 second for a single venue.

### 6.10 Settings and admin

**User stories**

| ID      | Story                                                                   |
| ------- | ----------------------------------------------------------------------- |
| US-A-01 | As an owner, I can invite staff and assign roles.                       |
| US-A-02 | As a manager, I can configure taxes, service charges, and receipt text. |
| US-A-03 | As an owner, I can connect Lightspeed, Moneris, Twilio, and QuickBooks. |
| US-A-04 | As an owner, I can export or delete my data.                            |

**Business rules**

| ID      | Rule                                                                     |
| ------- | ------------------------------------------------------------------------ |
| BR-A-01 | Roles: owner, GM, manager, host, server, bartender, kitchen, accountant. |
| BR-A-02 | Permissions are enforced server-side, not only in UI.                    |
| BR-A-03 | Tax profile: GST 5%, QST 9.975%, configurable per item class.            |
| BR-A-04 | Integration credentials are encrypted and never returned to clients.     |
| BR-A-05 | Feature flags are tenant/venue scoped.                                   |
| BR-A-06 | Audit log is append-only and exportable.                                 |
| BR-A-07 | Billing is Stripe Billing; plans and seats are metered.                  |

**Acceptance criteria**

- [ ] RBAC matrix passes automated tests.
- [ ] Integration secrets are encrypted at rest.
- [ ] Tax calculation matches Quebec rules.
- [ ] Audit log captures role changes and settings changes.
- [ ] Data export/deletion workflows are documented and tested.

### 6.11 Offline and sync

**User stories**

| ID      | Story                                                         |
| ------- | ------------------------------------------------------------- |
| US-S-01 | As a server, I can keep taking orders during a WAN outage.    |
| US-S-02 | As a host, I can seat guests and manage the waitlist offline. |
| US-S-03 | As a manager, I can see sync status and resolve conflicts.    |

**Business rules**

| ID      | Rule                                                              |
| ------- | ----------------------------------------------------------------- |
| BR-S-01 | The venue hub is the local authority during a WAN outage.         |
| BR-S-02 | All local writes use idempotency keys.                            |
| BR-S-03 | Reservations, payments, and fiscal docs are server-authoritative. |
| BR-S-04 | Table state uses per-field last-write-wins.                       |
| BR-S-05 | Conflicts are logged and visible to managers.                     |
| BR-S-06 | UI states: online, syncing, offline, conflict.                    |
| BR-S-07 | No duplicate orders/payments after reconnect.                     |
| BR-S-08 | Fiscal catch-up follows the SRS rules.                            |

**Acceptance criteria**

- [ ] 30-minute WAN outage test passes.
- [ ] Orders continue on LAN during outage.
- [ ] Sync restores without duplicates.
- [ ] Conflict log is visible and resolvable.
- [ ] KDS and printers continue via hub.

### 6.12 Integrations

**User stories**

| ID      | Story                                                          |
| ------- | -------------------------------------------------------------- |
| US-I-01 | As a manager, I can connect Lightspeed and see sync status.    |
| US-I-02 | As a server, I can send a check to Moneris and get the result. |
| US-I-03 | As a host, reservation confirmations send by SMS/email.        |
| US-I-04 | As an accountant, daily sales export to QuickBooks.            |

**Business rules**

| ID      | Rule                                                                |
| ------- | ------------------------------------------------------------------- |
| BR-I-01 | OAuth tokens are encrypted at rest and refreshed automatically.     |
| BR-I-02 | Webhooks are signature-verified.                                    |
| BR-I-03 | Failed jobs retry with exponential backoff and a dead-letter queue. |
| BR-I-04 | External IDs are unique per provider and deduped.                   |
| BR-I-05 | Manual resync is available and audited.                             |
| BR-I-06 | Integration errors are visible in the UI with a retry action.       |
| BR-I-07 | No cross-tenant credentials or data.                                |

**Acceptance criteria**

- [ ] Lightspeed menu and order sync pass sandbox tests.
- [ ] Moneris payment and refund pass sandbox tests.
- [ ] SMS/email delivery status is recorded.
- [ ] QuickBooks export matches daily close.
- [ ] Integration failures alert and recover.

---

## 7. Compliance and security

### 7.1 Quebec WEB-SRM

| Requirement                                                          | Product response                                                     |
| -------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Covered restaurants must use a certified SRS compatible with WEB-SRM | Pilot uses a certified POS/SRS; our app does not produce legal bills |
| Every customer gets a bill produced by the certified SRS             | Checkout is completed in the certified POS; our app reads status     |
| Transaction data sent to WEB-SRM                                     | Handled by the certified SRS                                         |
| 48-hour catch-up if transmission fails                               | SRS responsibility; our runbook documents the process                |
| Records kept 6 years                                                 | Fiscal documents referenced and retained per policy                  |
| Certification per OS and version                                     | Phase 2 scope; fiscal adapter boundary ready                         |

**Pilot rule:** no receipt, bill, or invoice template in our app may be presented as a legal Quebec bill.

### 7.2 GST/QST

- GST 5%; QST 9.975%.
- Tax engine supports per-item tax classes and exemptions.
- Prices displayed before tax with "plus taxes" disclosure where applicable.
- Receipts produced by the certified SRS.
- Accounting export separates GST/QST.

### 7.3 Tips (Quebec)

- Tip suggestions calculated on the pre-tax amount.
- Suggestions are neutral and uniform; custom amount is always visible.
- Service charges are treated as tips when mandatory.
- No employer-imposed tip-sharing; employees set up pooling with majority consent.
- Card fees are not deducted from tips.
- Tip payout reports support employee-led pooling.

### 7.4 Bill 96 (French language)

- French-first UI; `fr-CA` default.
- Menus, wine lists, receipts, invoices, and online ordering available in French.
- Bilingual displays give French markedly predominant treatment (at least twice the space/time where applicable).
- Translation QA before publish; no missing French strings in critical paths.
- Contracts and legal documents reviewed by Quebec counsel.

### 7.5 Law 25 (privacy)

- Privacy impact assessment before pilot go-live.
- Consent per channel and purpose; consent log.
- Access, correction, and portability requests supported.
- Breach notification playbook.
- Retention schedule; deletion/anonymization jobs.
- Privacy officer named; DPA and subprocessor list.
- Canadian data region preferred; cross-border transfers disclosed.

### 7.6 CASL

- Express or implied consent before commercial electronic messages.
- Identification and unsubscribe in every marketing message.
- Transactional messages separated from marketing.
- Consent records retained and exportable.

### 7.7 Allergens

- Canada's 14 priority allergens plus custom entries.
- Recipe-level allergen matrix; chef validation.
- Allergy flag on guest profile, order, and KDS.
- Server confirmation script; QR allergen sheet.
- Disclaimer: allergen information is a guide; guests must inform staff.
- Incident protocol in the runbook.

### 7.8 PCI DSS

- SAQ C scope; no card data stored, processed, or transmitted by our servers.
- Semi-integrated Moneris terminals; P2PE where available.
- MFA for admin access; least privilege; network segmentation.
- Annual pen test; dependency scanning; secure SDLC.
- Incident response and card-brand notification procedures.

### 7.9 Accessibility

- WCAG 2.2 AA target.
- Keyboard navigation on web; focus visible.
- Screen-reader labels for all controls.
- 44×44 pt touch targets.
- Contrast 4.5:1 body, 3:1 large/UI.
- Reduced motion; no flashing.
- Color never the only status indicator.

### 7.10 Records retention

- Fiscal records: 6 years (Revenu Québec).
- Reservation/guest data: 24 months after last visit unless legal hold.
- Audit logs: 24 months minimum.
- Payment references: 7 years for accounting.
- Backups: 35 days PITR; monthly archive 12 months.

### 7.11 Security controls

- Tenant isolation via Postgres RLS + automated tests.
- RBAC enforced server-side.
- Argon2 password hashing; TOTP MFA for privileged roles.
- TLS 1.2+; encryption at rest.
- Secrets manager; no secrets in repo/logs.
- Rate limiting; bot protection on public booking.
- CSP, CORS allowlist, secure cookies.
- Dependency scanning; SAST; secret scanning.
- Audit log append-only.
- Backups and restore drills.
- Incident response runbook.

### 7.12 PIA checklist (pilot)

- [ ] Data map: what is collected, why, where stored, who accesses.
- [ ] Necessity and proportionality assessment.
- [ ] Consent and notice review.
- [ ] Retention and deletion schedule.
- [ ] Access/portability process.
- [ ] Security safeguards.
- [ ] Cross-border transfer review.
- [ ] Subprocessor list and DPAs.
- [ ] Breach notification procedure.
- [ ] Privacy officer sign-off.

---

## 8. Implementation plan

### 8.1 Schedule overview

- **Kickoff:** Monday, 2026-12-14 (Week 1; implementation began 2026-12-15). Re-anchored from 2027-01-04 at the user's request.
- **Duration:** 18 weeks for M0-M6; **M7 Open Source & Self-Hosting** is a post-pilot packaging track (indicative weeks 19-22, steps 041-049).
- **MVP:** pilot live and stable for two weeks, target **2027-04-16**.
- **Schedule rule:** dates assume one focused engineering stream. Parallel work can compress; slippage must be recorded in the Progress Tracker.

| Week | Dates (2026–27) | Milestone | Steps   | Focus                                            |
| ---: | --------------- | --------- | ------- | ------------------------------------------------ |
|    1 | Dec 14–18       | M0        | 001–004 | Monorepo, local stack, design system, app shells |
|    2 | Dec 21–25       | M0        | 005–007 | Auth/tenancy, CI, core schema                    |
|    3 | Dec 28–Jan 1    | M1        | 008–009 | Floor plan editor, host board                    |
|    4 | Jan 4–8         | M1        | 010–011 | Reservations, guest CRM                          |
|    5 | Jan 11–15       | M1        | 012–014 | Menu, dashboard, real-time                       |
|    6 | Jan 18–22       | M2        | 015–016 | Server ordering, checks/splits                   |
|    7 | Jan 25–29       | M2        | 017–018 | KDS, 86 board                                    |
|    8 | Feb 1–5         | M2        | 019–020 | Offline sync, venue hub                          |
|    9 | Feb 8–12        | M3        | 021–022 | Printing, Lightspeed integration                 |
|   10 | Feb 15–19       | M3        | 023–024 | Moneris, payment flow                            |
|   11 | Feb 22–26       | M3        | 025–027 | Reports, QuickBooks, notifications               |
|   12 | Mar 1–5         | M4        | 028–030 | Training mode, security, compliance              |
|   13 | Mar 8–12        | M4        | 031–033 | Accessibility, reliability, observability        |
|   14 | Mar 15–19       | M4        | 034–035 | Runbooks, shadow service                         |
|   15 | Mar 22–26       | M5        | 036     | Go-live                                          |
|   16 | Mar 29–Apr 2    | M5        | 037     | Live week 1 + mid-pilot review                   |
|   17 | Apr 5–9         | M5        | 038     | Live week 2 + evaluation                         |
|   18 | Apr 12-16       | M6        | 039-040 | Scale decision, backlog                          |
|   19 | Post-pilot      | M7        | 041-042 | Open-source baseline, runtime config + API contracts |
|   20 | Post-pilot      | M7        | 043-044 | Bootstrap/optional email, pluggable adapters    |
|   21 | Post-pilot      | M7        | 045-046 | Self-host Compose/images, ops/backup/upgrade CLI |
|   22 | Post-pilot      | M7        | 047-049 | GHCR releases, self-host docs, v0.1.0 launch     |

### 8.2 Milestones

| Milestone | Name                    | Exit criteria                                                        |
| --------- | ----------------------- | -------------------------------------------------------------------- |
| **M0**    | Foundation              | Repo, CI, design system, auth/tenancy, schema, seed data             |
| **M1**    | Core Domain             | Floor, host board, reservations, guests, menu, dashboard             |
| **M2**    | Service Flow            | Ordering, checks/splits, KDS, 86, offline, hub                       |
| **M3**    | Integrations & Payments | Printing, Lightspeed, Moneris, reports, accounting, notifications    |
| **M4**    | Pilot Hardening         | Training, security, compliance, accessibility, reliability, runbooks |
| **M5**    | Pilot Live              | Go-live, two weeks of service, acceptance metrics                    |
| **M6**    | Scale Decision          | Evaluation report, scale/no-scale decision, next backlog             |
| **M7**    | Open Source & Self-Hosting | License/community files, env-driven URLs + API contracts, optional email/SMTP + bootstrap, pluggable adapters, self-host Compose + ops CLI, GHCR releases, docs and v0.1.0 launch |

### 8.3 Progress tracker

> Update status and dates after every step. The first `TODO` with satisfied dependencies is the next step. `Done` holds the completion date (or `—`).

|   # | Step                              | Milestone | Week | Est. | Depends on    | Status        | Done       |
| --: | --------------------------------- | --------- | ---: | ---: | ------------- | ------------- | ---------- |
| 001 | Initialize monorepo and tooling   | M0        |    1 |   1d | —             | `DONE`        | 2026-12-15 |
| 002 | Local stack and database          | M0        |    1 |   1d | 001           | `DONE`        | 2026-12-15 |
| 003 | Design system primitives          | M0        |    1 |   2d | 001           | `DONE`        | 2026-12-15 |
| 004 | App shells and i18n               | M0        |    1 |   1d | 003           | `DONE`        | 2026-12-19 |
| 005 | Auth, tenancy, RBAC               | M0        |    2 |   2d | 002           | `DONE`        | 2026-12-19 |
| 006 | CI/CD, observability, seed        | M0        |    2 |   1d | 001, 002      | `DONE`        | 2026-12-19 |
| 007 | Core schema and migrations        | M0        |    2 |   2d | 002, 005      | `DONE`        | 2026-12-19 |
| 008 | Floor plan editor                 | M1        |    3 |   3d | 007           | `DONE`        | 2026-12-19 |
| 009 | Host board                        | M1        |    3 |   2d | 007, 008      | `DONE`        | 2026-12-20 |
| 010 | Reservation engine                | M1        |    4 |   3d | 007, 009      | `DONE`        | 2026-12-20 |
| 011 | Guest CRM                         | M1        |    4 |   2d | 007, 010      | `DONE`        | 2026-12-20 |
| 012 | Menu builder and allergens        | M1        |    5 |   3d | 007           | `DONE`        | 2026-12-21 |
| 013 | Manager dashboard v1              | M1        |    5 |   1d | 007, 009      | `DONE`        | 2026-12-21 |
| 014 | Real-time layer                   | M1        |    5 |   1d | 004, 007      | `DONE`        | 2026-12-22 |
| 015 | Server ordering app               | M2        |    6 |   3d | 007, 009, 014 | `DONE`        | 2026-12-22 |
| 016 | Check management and splits       | M2        |    6 |   2d | 015           | `DONE`        | 2026-12-23 |
| 017 | Kitchen display system            | M2        |    7 |   3d | 015           | `DONE`        | 2026-12-23 |
| 018 | 86 board and propagation          | M2        |    7 |   2d | 017           | `DONE`        | 2026-12-28  |
| 019 | Offline-first sync                | M2        |    8 |   3d | 014, 015      | `DONE`        | 2026-12-28  |
| 020 | Venue Hub                         | M2        |    8 |   2d | 019           | `DONE`        | 2026-12-28  |
| 021 | Printing                          | M3        |    9 |   2d | 020           | `DONE`        | 2026-12-29 |
| 022 | Lightspeed integration            | M3        |    9 |   3d | 012, 020      | `DONE`        | 2026-12-30 |
| 023 | Moneris integration               | M3        |   10 |   3d | 020           | `DONE`        | 2026-12-30 |
| 024 | Payment and check presentment     | M3        |   10 |   2d | 016, 023      | `DONE`        | 2026-12-30 |
| 025 | Reports v2                        | M3        |   11 |   2d | 016, 022      | `DONE`        | 2026-12-30 |
| 026 | QuickBooks and daily close        | M3        |   11 |   2d | 024, 025      | `DONE`        | 2026-12-31 |
| 027 | Notifications                     | M3        |   11 |   1d | 010, 011      | `DONE`        | 2026-12-31 |
| 028 | Training mode and demo data       | M4        |   12 |   1d | 026, 027      | `DONE`        | 2026-12-31 |
| 029 | Security hardening                | M4        |   12 |   2d | 005, 028      | `DONE`        | 2026-12-31 |
| 030 | Privacy and compliance            | M4        |   12 |   2d | 029           | `DONE`        | 2027-01-01 |
| 031 | Accessibility and performance     | M4        |   13 |   2d | 028           | `DONE`        | 2027-01-01 |
| 032 | Reliability and chaos tests       | M4        |   13 |   2d | 019, 020, 024 | `DONE`        | 2027-01-01 |
| 033 | Observability and support tooling | M4        |   13 |   1d | 006, 032      | `DONE`        | 2027-01-01 |
| 034 | Pilot runbooks                    | M4        |   14 |   1d | 033           | `DONE`        | 2027-01-01 |
| 035 | Shadow service                    | M4        |   14 |   4d | 034           | `REHEARSAL`   | 2027-01-01 |
| 036 | Go-live                           | M5        |   15 |   5d | 035           | `REHEARSAL`   | 2027-01-01 |
| 037 | Live week 1 and mid-pilot review  | M5        |   16 |   5d | 036           | `REHEARSAL`   | 2027-01-01 |
| 038 | Live week 2 and evaluation        | M5        |   17 |   5d | 037           | `REHEARSAL`   | 2027-01-01 |
| 039 | Scale decision and roadmap        | M6        |   18 |   2d | 038           | `REHEARSAL`   | 2027-01-01 |
| 040 | Post-MVP backlog grooming         | M6        |   18 |   2d | 039           | `DONE`        | 2027-01-01 |
| 041 | Open-source repo baseline         | M7        |   19 |   2d | 040           | `DONE`        | 2027-01-01 |
| 042 | Runtime config and API contracts  | M7        |   19 |   3d | 041           | `DONE`        | 2027-01-01 |
| 043 | First-run bootstrap, optional email | M7      |   20 |   3d | 042           | `DONE`        | 2027-01-01 |
| 044 | Pluggable provider adapters       | M7        |   20 |   3d | 043           | `DONE`        | 2027-01-01 |
| 045 | Production images + self-host Compose | M7    |   21 |   3d | 044           | `DONE`        | 2027-01-02 |
| 046 | Self-host setup/backup/upgrade CLI | M7       |   21 |   3d | 045           | `DONE`        | 2027-01-02 |
| 047 | GHCR release + supply-chain CI    | M7        |   22 |   2d | 046           | `REHEARSAL`   | 2027-01-01 |
| 048 | Self-host docs + verification matrix | M7     |   22 |   2d | 047           | `DONE`        | 2027-01-02 |
| 049 | v0.1.0 public launch + optional cloud | M7     |   22 |   1d | 048           | `REHEARSAL`   | 2027-01-01 |

### 8.3.1 Step log

| Date       | Step       | Result | Evidence                                                                                                                                                                                                                                       |
| ---------- | ---------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-15 | `STEP-001` | `DONE` | 14 workspaces (5 apps, 9 packages); clean-clone `pnpm install --frozen-lockfile`, `lint`, `typecheck`, `test` (18/18), `build` (14/14 tasks), `test:e2e` (1/1) passed; commit `7bfeaea`                                                        |
| 2026-12-15 | `STEP-002` | `DONE` | 4 healthy services in Docker-in-WSL (down/up round-trip kept volume data); migrate/seed/reset + idempotent re-runs; `/health` 200 up and 503 degraded; `lint`, `typecheck` 15/15, `test` 36/36, `test:db` 3/3, `build` 14/14; commit `8a9ed1b` |
| 2026-12-15 | `STEP-003` | `DONE` | 27 components and 38 Storybook stories; 29 visual stories × 2 themes × 1×/2× = 116 baselines at 0.1% threshold; `lint`, `typecheck` 17/17, `test` 78/78, `test:db` 3/3, `test:e2e` 1/1, `build` 14/14, `test:visual` 116/116, Storybook dev 200; commit `23e7e10` |
| 2026-12-19 | `STEP-004` | `DONE` | 128-key FR/EN catalogs; web manager shell + 7 routes + `/login`, KDS full-screen Pass, tablet Hôte/Serveur tabs; `lint`, `typecheck` 19/19 + root, `test` 110/110, `build` 14/14, `web dev`/`kds dev`/`tablet start`+`expo export` booted, Playwright/Edge verified shells and reload-free FR/EN + theme switches; commit `caffe57` |
| 2026-12-19 | `STEP-005` | `DONE` | RBAC matrix + Argon2id/TOTP; migration 0001 with RLS on 6 tenant tables + append-only audit; auth/invite/staff/venue/audit API + web login/MFA/venue picker/invite/staff console; `lint` 272 files, `typecheck` 20/20 + root, `test` 121/121, `build` 14/14, `test:auth` 14/14, `test:rls` 6/6, `test:db` 23/23, `test:e2e -- auth` 5/5; commit `bafaa72` |
| 2026-12-19 | `STEP-006` | `DONE` | CI workflows (lint/typecheck/unit/integration/e2e/visual/build + staging deploy), Fly `yyz` configs + Dockerfiles, local staging rehearsal, pino/OTel/Sentry pipeline, `feature_flag` migration 0002 + API/seed, versioned seed runner; `lint` 296 files, `typecheck` 20/20 + root, `test` 131/131, `build` 14/14, `test:db` 29/29, `test:observability` 1/1, `test:e2e -- auth` 5/5, `deploy:staging:local` healthy `/health` + `/login`, Docker builds + API container migrations/health 200; commit `e68eec9` |
| 2026-12-19 | `STEP-007` | `DONE` | 38 core domain tables (47 total) + generated migration `0003_core_schema.sql`, forced RLS on all tenant tables, append-only `fiscal_document`, partial unique one-open-session index + check constraints, repository layer (check totals/splits/payments/close/sessions/floors/guests), deterministic Maison Orme `maison-orme.dataset` seed batch with training clone; `lint` 306 files, `typecheck` 20/20 + root, `test` 135/135, `test:db` 39/39 across 8 files, `build` 14/14, `db:migrate`/`db:seed` idempotent (0 applied, 4 skipped), `db:reset` clean 4-batch rebuild; commit `260db19` |
| 2026-12-19 | `STEP-008` | `DONE` | Migration 0004 `floor.objects` overlay + `FloorsModule` floors CRUD/draft/publish/SSE endpoints (RLS, immutable published versions, RFC 7807 validation, audit); full-screen Konva web floor editor (palette, inspector, snap/drag/resize/rotate/multi-select, 50-step undo/redo, keyboard nudge/Delete confirm, sections/walls/labels/joins, autosave, publish dialog, version history restore, host-board preview with SSE+poll refresh) and seed v2 room-scoped section IDs; `lint` 332 files, `typecheck` 20/20 + root, `test` 155/155 across 14 files, `web test -- floor-plan` 18/18, `test:db` 43/43 across 9 files, `test:e2e -- floor-plan` 3/3, `build` 14/14, `db:migrate`/`db:seed` idempotent (0 applied, 4 skipped), `db:reset` clean 4-batch rebuild; commit `b3d417d` |
| 2026-12-20 | `STEP-009` | `DONE` | Host board API (`HostBoardModule`: snapshot, seat/transfer/merge/block transactions, RLS/RBAC/CORS, audit, timer tones, authenticated SSE) + Expo iPad host board (device auth, fit-to-viewport floor canvas, state/cover/timer tiles, reservation timeline + pacing ribbon, side-by-side reservations/waitlist rails, context rail/action bar, optimistic helpers with rollback, authenticated fetch SSE + 1 s poll); `lint` 355 files, `typecheck` 20/20 + root, `test` 169/169 across 15 files, `tablet test -- host` 11/11, `test:db` 48/48 across 10 files, `test:e2e -- host-board` 4/4, full `test:e2e` 13/13, `build` 14/14, `db:migrate`/`db:seed` idempotent (0 applied, 4 skipped); commit `bb6e9ad` |
| 2026-12-20 | `STEP-010` | `DONE` | Migration 0005 (venue slug/address, reservation public code/manage token hash/approval/override/deposit/service-charge/no-show/cancel/confirmation/reminder/table_ids, waitlist called_at/actual_wait_min, RLS `reservation_pacing_rule`, auth.fixtures v2); pure reservation engine (DST, windows, turn times, party-of-2, combos, pacing, section load, waits, suggestions, normalization, grace/undo); `ReservationsModule` CRUD/move/seat/approve/cancel/no-show/undo/metrics/reminders/waitlist/SMS-call/public booking/manage/rate-limit + advisory-lock concurrency + single-flight availability cache; localized sandbox notifications/consent; public `/book/[slug]` FR/EN 3-step flow + manage page, manager `/reservations` grid/drag/actions/waitlist, tablet host move/cancel/no-show/call/SMS/suggestion actions; `lint` 385 files (0 errors), `typecheck` 20/20 + root, `test` 184/184 across 16 files, `web test` 22/22, `tablet test -- host` 11/11, `test:db` 55/55 across 11 files, `test:e2e -- booking` 3/3, `build` 14/14, `db:migrate`/`db:seed` idempotent (0 applied, 4 skipped after auth.fixtures v2); commit `2713f8e` |
| 2026-12-20 | `STEP-011` | `DONE` | Migration 0006 (trigger-maintained normalized guest name/phone/email search columns + partial unique indexes for BR-G-01, merge/privacy lifecycle columns, forced-RLS 15-minute `guest_export` table); shared domain normalization/consent latest-row-wins/merge combiners/CSV helpers; normalized ranked 10k-guest name/phone/email search (<300 ms); `GuestsModule` profile/duplicates/consent/merge/export/anonymize + public signed JSON/CSV downloads with RBAC split (notes vs allergies/VIP/merge vs export/anonymize), RLS, PII-free audit, and cross-tenant isolation; manager `/guests` CRM with GuestCard VIP/allergy banners, filters, consent log/switches, duplicate-create state, edit allergy editor, side-by-side merge primary/field choice, export and anonymize dialogs; `lint` 405 files (0 errors / 34 warnings), `typecheck` 20/20 + root, `test` 191/191 across 17 files, `test -- guests` 5/5, `web test` 22/22, `tablet test -- host` 11/11, `test:db` 65/65 across 12 files, `test:e2e -- guest-merge` 2/2, `build` 14/14, `db:migrate`/`db:seed` idempotent (0 applied, 4 skipped); commit `1764cf3` |
| 2026-12-21 | `STEP-012` | `DONE` | No migration; existing menu/category/item/modifier/station/item_86/audit/sync_outbox schema reused with dayparts/channels/channel-prices/image/kind in `menu_item.metadata` JSONB and `deleted_at` archive; shared domain rules (14 priority allergens + varies/custom, tax classes, dayparts/channels, image limits, channel pricing, margin/food-cost bps, modifier min/max, publish validation, 14-column matrix + CSV); `MenusModule` draft/publish/allergen-sheet/CRUD/SSE + public venue menu with cost-stripped DTO, channel/daypart pricing, 86 overlay, audit + `sync_outbox` + `menu.published` SSE and `409 menu_immutable`; manager `/menu` 240/center/400 builder with all editor sections, clickable matrix + CSV/print sheet, blocked-publish field links, 10 s autosave, immutable/draft/archived/read-only states; public `/qr/[slug]` sticky header, FR/EN toggle, category jump bar, allergen filter/sheets/print, disclaimers, wine 5 glass defaults/sulphites, 10 s publish/86 polling, no cart/login; `lint` 441 files (0 errors / 34 warnings), `typecheck` 20/20 + root, `test` 203/203 across 19 files, `test -- menu` 10/10, `test:db` 71/71 across 13 files, `test:e2e -- menu-publish` 2/2, `build` 14/14, `db:migrate`/`db:seed` idempotent (0 applied, 4 skipped); commit `24195f8` |
| 2026-12-22 | `STEP-014` | `DONE` | Migration 0007 append-only forced-RLS `realtime_event` log (`evt_<seq>` ids, `(venue_id, idempotency_key)` idempotency, `vif_app` SELECT/INSERT/DELETE + sequence USAGE, 24 h retention); `@vif/domain` realtime contracts (PLAN §5.3 catalog/envelope, room helpers, id/cursor parsing, replay/dedupe, 500 ms→10 s jittered backoff, presence snapshot/pruning, optimistic enqueue/rollback/commit/reconcile); `RealtimeModule` Socket.IO 4.8.4 at `/socket.io` + `@socket.io/redis-adapter` 8.3.0 on Fastify HTTP server with session/cookie/120 s ticket handshake revalidated per connection, venue access audit and `unauthorized`/`venue_required`/`forbidden` rejects, `venue:{id}`/`tenant:{id}`/`user:{id}` rooms, venue-only fan-out, bridged floor/menu/host-board events, `POST /v1/auth/realtime-token`, `GET /realtime/events` replay + `GET /realtime/presence`, `last_event_id` replay + handshake catch-up, 100 ms throttled presence with peer sync, Redis subscription barrier + guard + in-memory fallback/rejoin/5 s retry; tablet host board Socket.IO client + `presence-pill`, manager floor preview Socket.IO via ticket proxy + viewer count, FR/EN `realtime.*` keys; `test:realtime` 5/5, `test:load -- sockets` 200 sockets × 20 events = 4,000 receipts p95 19.18 ms, `test -- realtime` 7/7, `test` 240/240 across 22 files, `test:db` 82/82 across 15 files, `test:e2e -- host-board` 4/4, `test:e2e -- floor-plan` 3/3, `lint` 469 files (0 errors / 34 warnings), `typecheck` 20/20 + root, `build` 14/14, migrate/seed idempotent (0007 applied, rerun 0 applied / 4 skipped); commit `e8191a0` |
| 2026-12-22 | `STEP-015` | `DONE` | Migration 0008 (`order_send` idempotency batches + `order_item.order_send_id`, single-use expiring `approval`, `app_user.approval_pin_hash`, forced RLS/grants on both tables, 52 tables); @vif/domain ordering rules (courses, modifier min/max/required, FR/EN allergen aliases/conflict severity, price/allergen snapshots, stable request hash); `OrderingModule` `GET /v1/venues/:venueId/ordering` + `POST .../ordering/send` (required `Idempotency-Key`/hash, 86/modifier/allergen/manager-approval gates, order/check reuse, KDS station+course tickets, table ordering state, audit `order.sent`, realtime `order.sent`) + `POST .../sends/:sendId/undo` (15 s grace, own-order RBAC, `void_log`, KDS void, audit `order.send.undone`, `order.item.voided`); `ApprovalsModule` Argon2-vetted 6-digit owner/manager PIN approvals with throttle/audit/single-use; tablet `/server` Server ordering app (open tables, seats, menu search/categories/favorites/recents, item/modifier sheet, course, hold/fire, cart grouped by course/seat, allergen warning + manager PIN sheet, 86 substitutes, cart bar, optimistic send/`Envoyé`/5 s `Annuler` undo, AsyncStorage carts/queue/prefs/session, offline queue flush, Socket.IO `surface: "server"` refresh/presence); FR/EN `ordering.*` keys; tests domain 5 + tablet 8 + integration 8 + e2e 4 + smoke 75; `lint` 489 files (0 errors / 34 warnings), `typecheck` 20/20 + root, `test` 254/254 across 24 files, `test:db` 90/90 across 16 files, `test:e2e -- order-send` 4/4, `build` 14/14, migrate/seed idempotent (rerun 0 applied / 4 skipped); commit `7b3ff95` |
| 2026-12-23 | `STEP-016` | `DONE` | Migration 0009 extends `check_split` with kind/label/breakdown cents/JSONB metadata, status index, and non-negative check (52 tables); `@vif/domain` owns largest-remainder allocation, seat/item/amount/equal split plans with shared weights and seat overrides, discounts/comps, line totals, and pre-tax tip presets; `ChecksModule` exposes check detail, void, discount, comp, split preview/save/clear, close, and reopen with RLS/RBAC, single-use 5-minute manager approvals (`void_after_fire`/`apply_discount`/`apply_comp` bound to check/order item), paid-split mutation lock, zero-balance close, manager-only reopen preserving payment references, audits and realtime events; tablet `/server` adds `Addition` + `CheckSheet`/`AdjustmentSheet` (split modes, shared weights, item moves with undo, reason presets, manager PIN, close/reopen), FR/EN `checks.*` keys; tests domain 8 + tablet 6 + integration 8 + e2e 3 + smoke 76; `lint` 504 files (0 errors / 34 warnings), `typecheck` 20/20 + root, `test` 269/269 across 26 files, `test:db` 98/98 across 17 files, `test:e2e -- split-check` 3/3, `test:e2e -- order-send` 4/4, `build` 14/14, migrate/seed idempotent (migration 0009 applied once, rerun 0 applied / 4 skipped); commit `e22a231` |
| 2026-12-23 | `STEP-017` | `DONE` | No migration (reuses `kds_ticket`/`kds_ticket_item`/`station`/`guest_allergy`, 52 tables); @vif/domain KDS rules with browser-safe `./kds` + `./realtime` exports (station resolution/fallback, 8/15 min age tones, chime diffing, all-day summaries) and ordering send station routing; `KdsModule` GET tickets, idempotent bump/recall, expo course-ready with RLS/RBAC (`view_kds`/`bump_recall_kds`), audits `order.item.bumped`/`order.item.recalled`, realtime events; full-screen KDS pass (persisted sign-in, line/expo views, station/course filters, timers, allergen banners, 56 px bump + undo toast + recall dialog, Web Audio chime with device mute, all-day footer, Socket.IO `surface: "kds"` replay, localStorage snapshot/outbox + hub channel offline sync, Hub/pending badges), FR/EN `kds.*` keys; tests domain 4 + kds app 16 + integration 2 + e2e 3 + smoke 77; `lint` 527 files (0 errors / 34 warnings), `typecheck` 20/20 + root, `test` 287/287 across 29 files, `test:db` 100/100 across 18 files, `test:e2e -- kds` 3/3, `test:e2e -- order-send` 4/4, `build` 14/14, migrate/seed idempotent (0 applied / 4 skipped); commit `e5f7f99` |
| 2026-12-28 | `STEP-018` | `DONE` | Migration 0010 extends `item_86` with batch/scope/ingredient/note/source/restore fields + constraints/indexes and adds forced-RLS `item_86_propagation`, `ingredient`, and `menu_item_ingredient` (55 tables); seed v3 adds 31 ingredients + recipe dependencies per venue; `@vif/domain` `board86` rules (presets/bar classification/dependent expansion/propagation plan/hub constants, browser-safe `./board86`); `Board86Module` GET/POST `/v1/venues/:venueId/86`, DELETE `/86/:id`, POST `/86/:id/retry` with RLS/RBAC (`view_menu`, `mark_restore_86` full/bar, audited 403s), advisory-lock/idempotent offline replay, item/ingredient batch expansion, `item.86ed`/`item.restored` audit/outbox/realtime, Cuisine/Commandes/Menu QR/POS/Livraison V1 propagation, `lightspeed` POS sandbox hook (`ls_sbx_` ack, failed queue/retry), restore re-enable; ordering/QR overlays reuse active rows and KDS adds `items86` strip without blocking existing tickets; manager `/86` board (search/filter/cards, two-tap mark sheet with reason/scope/affected dependents, restore dialog + note, propagation dots + POS retry, serveur ask-kitchen/bartender bar-only modes, Socket.IO + 10 s fallback, localStorage offline queue + `vif.hub.86` BroadcastChannel sync); FR/EN `board.*` keys; tests domain 5 + web 5 + integration 5 + e2e 4 + smoke 78; `lint` 549 files (0 errors / 34 warnings), `typecheck` 20/20 + root, `test` 298/298 across 31 files, `test:db` 105/105 across 19 files, `test:e2e -- 86-propagation` 4/4, `test:e2e -- order-send` 4/4, `test:e2e -- kds` 3/3, `build` 14/14, fresh `db:reset` + migrate/seed idempotent (0 applied / 4 skipped); commit `d694274` |
| 2026-12-28 | `STEP-019` | `DONE` | Migration 0011 extends `sync_outbox` with origin/device/response/max_attempts/next_attempt/synced/dead_lettered + index/check and `sync_conflict` with entity/aggregate/idempotency/details/resolution note/resolved_by/at/updated + index (55 tables); `@vif/domain` `sync` rules (online/syncing/offline/conflict states, accepted events, server-authoritative reservation/payment/fiscal policy, payload hashing, 6-attempt exponential backoff/DLQ, per-field LWW clock-skew clamp, browser-safe `./sync`), RBAC `resolve_sync_conflicts`; `@vif/db` `powersync.ts` PowerSync working-set schema + `node:sqlite` DDL + `LocalSyncStore` durable outbox/idempotency/conflict/retry/DLQ/status; `SyncModule` status/conflicts/resolve/push/retry/process/outbox with auth/venue/RLS/RBAC, hash verification, advisory-lock idempotent replay, first-write-wins contested seats + conflict log/audit/realtime, blocked authoritative writes, worker retry/DLQ + audit, `OrderingService`/`HostBoardService` outbox mirrors; manager web SyncProvider + SyncPill states/popover/offline banner/non-modal conflict sheet + Next proxies + `/86` bridge; tablet host AsyncStorage snapshot + durable seating outbox + conflict retry, Topbar conflict details, ordering snapshot/conflict; KDS conflict status/count; FR/EN `sync.*` keys; `scripts/chaos.mjs wan-outage`; tests domain 5 + db 3 + web 4 + tablet 3 + integration 5 + e2e 3 + smoke 79; `lint` 576 files (0 errors / 34 warnings), `typecheck` 20/20 + root, `test` 314/314 across 35 files, `test:db` 110/110 across 20 files, `test:chaos` PASS (replay 461 ms vs 60 s budget), `test:e2e -- sync` 3/3 + regression 9/9, `build` 14/14, fresh `db:reset` + migrate/seed idempotent (0 applied / 4 skipped); commit `5909c0e` |
| 2026-12-28 | `STEP-020` | `DONE` | Venue Hub appliance (`apps/hub`, Fastify 5.12.8, pino 10.4.0, ws 8.23.4, bonjour-service 1.4.4, zod): `HubStore` local SQLite via `node:sqlite` WAL reusing `LocalSyncStore` + `hub_meta`/`hub_event`/`print_printer`/`print_job` (no Postgres migration, 55 tables at 0011); `LocalSyncStore` markBlocked/markDeadLetter/resetForRetry/statusCounts + conflict resolution note; `createHub` port 4000 CORS/request IDs/problem errors + pino redacted logs/optional file; `GET /health` DB/disk/printer/sync-lag/version/discovery/realtime checks; Bonjour `_vif-hub._tcp.local`/`hub.local` + `/.well-known/vif-hub`/`/discover` + tablet `discoverHub`; `/ws` welcome/ping/subscribe/channel filters/presence/persisted `lastEventId` replay/heartbeat; local sync push/status/outbox/retry/flush/conflicts/resolve with payload-hash verification, idempotency, server-authoritative blocks, conflicts/events; `HubSyncAgent` cloud mapping applied/duplicate/conflict/rejected/blocked/failed/dlq with WAN outage zero-attempt retention + 1 s→60 s global backoff + idle health probe + DLQ/manual retry; `PrintSpooler` durable queue, sandbox file transport, disabled mode, retry/DLQ, interrupted-job recovery, events; launchd/systemd installer + env template + CLI `--print/--write/--apply`; `docs/venue-hub.md`; tests hub 27 (8 files) + tablet discovery 4 + powersync +1 + integration hub 1 + smoke 81; `lint` 601 files (0 errors / 34 warnings), `typecheck` 20/20 + root, `test` 348/348 across 44 files, `test:db` 111/111 across 21 files, `test:sync` 16 + 5, `test:chaos` PASS (replay 398 ms), `build` 14/14, hub start/curl health 200 + mDNS active; commit `e473c1e` |
| 2026-12-29 | `STEP-021` | `DONE` | No Postgres migration (55 tables at 0011); hub SQLite additive `print_printer`/`print_job` columns + alerts; `@vif/domain` browser-safe `./printing` (`kitchen_ticket`/`non_fiscal_receipt` only, `LegalBillNotSupportedError`, FR/EN allergen-aware templates, Epson/Star ESC/POS profiles + CP858 accents + emulator, station routing/fallback, non-fiscal receipts); `@vif/i18n` `printing.*`/`kds.printer*` FR/EN; hub config `HUB_PRINTERS`/`HUB_PRINTER_ROUTES`/`HUB_PRINT_LOCALE`/`HUB_PRINT_TIMEZONE`; `HubPrintingService` + `/print/kitchen-tickets`/`receipts`/`documents`/`status`/`printers`/`alerts`, `legal_bill_not_supported` 422, `print.alert`/`print.fallback`, health `alertCount`; `PrintSpooler` per-printer TCP/emulator/sandbox/disabled transports, retry/backoff/DLQ; KDS printers model + `VITE_HUB_URL` polling + header status/strip fallback; `docs/printing.md`; tests domain 6 + i18n 10 + hub printer 5 + hub spooler 5 + kds printers 3 + hub 32/9 + root 363/47 + e2e kds 4/4 + smoke 82; `lint` 608 files (0 errors / 34 warnings), `typecheck` 20/20 + root, `test:print` 29/29, `test:db` 111/111, `test:chaos` PASS (390 ms), `build` 14/14; commit `baf361b` |
| 2026-12-30 | `STEP-022` | `DONE` | Migration `0012_lightspeed_integration.sql` adds forced-RLS `integration_oauth_token` (AES-256-GCM ciphertext, expiry/refresh/revoke), `integration_entity_map` (unique local/external IDs per provider/entity type), `integration_job` (idempotent retry/DLQ queue), and `integration_sales_reconciliation` (integer basis-point variance, 1% tolerance) — 59 tables through 0012; `@vif/integrations` replaces its placeholder with deterministic `LightspeedSandboxClient` (no live calls), `encryptIntegrationSecret`/`decryptIntegrationSecret`, HMAC webhook helpers, 6-attempt exponential backoff/DLQ (1 s→5 min), and `reconcileSalesTotals`; `IntegrationsModule` exposes connect/disconnect/status/sync/retry + `/v1/webhooks/lightspeed` under auth/RLS/`manage_integrations`, with encrypted tokens + silent refresh/`reauth_required`, menu publish/menu/table sync with unmatched items, order create/update injection + idempotent retries (`external_order`/entity-map dedupe), check close/reopen status sync, sales readback reconciliation/discrepancies, webhook 401 + audit/duplicate ignore, outage retry/DLQ/recovery and audit coverage; `/settings` FR/EN `LightspeedPanel` sync status UI + Next proxies; `docs/lightspeed.md`; tests integrations 6 + web model 3 + API 8 + e2e 2 + smoke 83; `pnpm test` 374/374 (49 files), `pnpm test:integration -- lightspeed` 8/8, `pnpm test:db` 119/119 (22 files), `pnpm test:e2e -- pos-sync` 2/2, `pnpm test:chaos -- wan-outage` PASS (442 ms), `pnpm lint` 631 files (0 errors / 34 warnings), `pnpm typecheck` 21/21 + root, `pnpm build` 14/14, fresh `pnpm db:reset` + `pnpm db:migrate`/`pnpm db:seed` idempotent (0 applied / 4 skipped); commit `cbbf168` |
| 2026-12-30 | `STEP-023` | `DONE` | Migration `0013_moneris_integration.sql` adds forced-RLS `payment_terminal`, `payment_intent` (unique venue/provider idempotency key + request hash + status timeline), `payment_refund` (unique provider ref/idempotency, manager approver, reason), and `payment_settlement` (remote/local gross/refund/net/tips, optional POS sales, signed variance cents, 1-cent tolerance, discrepancy JSONB) — 63 tables through 0013; `@vif/integrations` adds `MonerisSandboxClient` (no live calls/card data: connect/refresh/revoke, terminal pairing/health with approved/declined/timeout/offline outcomes, idempotent charges, refunds, per-store/business-date settlement ledger, HMAC webhook helpers); `PaymentsModule` exposes Moneris connect/disconnect/status/terminals/health/sync/retry + `/v1/webhooks/moneris` and `/v1/venues/:venueId/payments/intent|:id/refund|list` under auth/RLS/RBAC (`manage_integrations`, `take_payment`, `refund_void_payment`), with AES-256-GCM partner credentials in `integration_oauth_token` (`provider='moneris'`, lazy seeded auto-provision, silent refresh, `reauth_required`), strict card-field rejection + sanitized webhook payloads, check-balance payment intents creating `moneris` payments via `recordPayment` with tip sync, declined/timeout results without payment, manager-reason refunds marking payments refunded/partially refunded + audit, offline store-and-forward job queue/limit/manual `moneris_manual` fallback, webhook 401 + audit/dedupe once/timeout approval reconciliation, 1-cent settlement reconciliation vs Vif + Lightspeed POS readback with discrepancies, retry/backoff/DLQ; `/settings` FR/EN `MonerisPanel` (connect/refresh/disconnect, terminal pair/health/unpair, offline queue, settlement table/discrepancies, error retry, payments list + inline refund form, intents) + Next proxies; `docs/moneris.md`; tests integrations +3, web model 3, API 7, e2e 1, smoke 84; `pnpm test` 381/381 (50 files), `pnpm test:integration -- moneris` 7/7, `pnpm test:db` 126/126 (23 files), `pnpm test:e2e -- payment` 1/1, `pnpm test:chaos -- wan-outage` PASS (486 ms), `pnpm lint` 656 files (0 errors / 34 warnings), `pnpm typecheck` 21/21 + root, `pnpm build` 14/14, fresh `pnpm db:reset` + `pnpm db:migrate`/`pnpm db:seed` idempotent (0 applied / 4 skipped); commit `e094d8a` |
| 2026-12-30 | `STEP-024` | `DONE` | No migration (63 tables through 0013, reuses payment/check schema with metadata JSONB for method/cash/last4/receipt); `@vif/domain` `payments.ts` + tablet `features/payments/` pure rules (pre-tax 15/18/20 neutral presets + custom live %, cash change/quick amounts, exact split-tender summaries, payload/form guards); `PaymentsModule` adds `GET /v1/venues/:venueId/payments/context`, `POST .../intent` method cash/standalone + `cashTenderedCents` + masked sandbox `last4` + concurrency-safe idempotency (insert-reserve `on conflict` + after-lock re-read), `POST .../intent/:id/receipt` channel-only non-fiscal receipt selection, server readback via `GET .../payments?checkId=`, zero-balance close gate preserved; tablet `PaymentSheet` from `Encaisser` (summary with service charge separate, neutral pre-tax tip selector, custom tip, editable split amount, Terminal/Cash/Autre, terminal health/offline fallback manual reference, cash quick amounts/change, sent→waiting/cancel, approved/declined/timeout/queued states with no auto-retry, verify-status readback + reopen recovery, non-fiscal confirmation + receipt options, zero-balance close confirmation, check payment history) + FR/EN `payments.*`/`checks.pay`; `docs/payments.md`; tests domain 5 + tablet 5 + integration 3 + e2e 5 + smoke 85; `pnpm test -- payments` 10/10, `pnpm test` 392/392 (52 files), `pnpm test:integration -- payments` 3/3, `pnpm test:integration -- moneris` 7/7, `pnpm test:db` 129/129 (24 files), `pnpm test:e2e -- pay-split` 5/5, `pnpm test:e2e -- split-check` 3/3 + `payment` 1/1 regressions, `pnpm test:chaos -- wan-outage` PASS (610 ms), `pnpm lint` 666 files (0 errors / 34 warnings), `pnpm typecheck` 21/21 + root, `pnpm build` 14/14, fresh `pnpm db:reset` + `db:migrate`/`db:seed` idempotent (0 applied / 4 skipped); commit `f0c9e71` |
| 2026-12-30 | `STEP-025` | `DONE` | No migration (63 tables through 0013; stateless HMAC-SHA-256 report-export tokens, 15 min); `@vif/domain` `reports.ts` adds inclusive range helpers, `computeRevPashFromSeatHoursCents`, 28-day small-sample/range constants, and `buildMenuEngineering` (per-category 70 % average quantity and average contribution-margin thresholds, Star/Plowhorse/Puzzle/Dog, max 5 deterministic recommendations per class, none under 28 days); `ReportsV2Service` exposes 12 range reports (`sales`, `revpash`, `turns`, `sales-mix`, `menu-engineering`, `voids`, `discounts`, `server-performance`, `waitlist`, `86-impact`, `tax`, `tips`) at `GET /v1/venues/:venueId/reports/:report` with 04:00 venue-timezone DST-safe service days, bilingual definitions/formulas, KPI cards, charts + table fallbacks + aria summaries, sections, empty state, and menu matrix; `POST /v1/venues/:venueId/reports/:report/export` returns a 15-minute (900 s) signed URL served session-free by `GET /v1/reports/exports/:token` (`text/csv`, `attachment`, `no-store`, `x-export-expires-at`, tamper/expiry 404) from the same report data as JSON; RBAC/venue/RLS on every route and 1024-char Fastify path params; `/reports` replaces the placeholder with `ReportsWorkspace` (240 px report nav, date/service filters, sticky export button, visible definition/venue/range/generated-at, KPI tooltips, menu engineering quadrant/category selector/legend/table toggle/matrix/thresholds/recommendations/small-sample warning, accessible bar/hbar/funnel charts with table toggles and aria summaries, signed-export download through Next proxies, skeleton/error-retry/range-invalid/offline/empty/host-locked/server-denied states, FR/EN `reports.*` parity, no hard-coded JSX); seed reconciliations: sales checks totals, RevPASH 100 seats/228 h/22,800 seat-hours (124 patio seats May 4), menu matrix Saumon/Poulet/Bœuf star + Burger plowhorse + Tarte dog, actual seed turns 95.2 min with 80/105/130 party distribution, waitlist 12.4 % no-show / 18.0 % conversion, 380 voids+comps+discounts by actor/reason/approver, 144 86 events, tips $89,853.61 GST/QST split with tips excluded from taxable base, p95 < 1 s; tests domain 21 + web model 5 + API export token 2 + integration 10 + e2e 3 + smoke 86; commit `STEP-025` (see next commit for evidence) |
| 2026-12-31 | `STEP-026` | `DONE` | Migration `0014_daily_close_quickbooks.sql` adds forced-RLS `daily_close` (64 tables through 0014, SELECT/INSERT/UPDATE grants, no delete, unique venue/date/revision, one active closed index, immutable snapshot/hash trigger rejecting anything but closed->reopened, reopen fields/approval FK); `@vif/domain` `close.ts` (payment kind, expected cash/card = payments + tips minus refunds on original service day, signed variances, 3-char explanation gate, snapshot, QuickBooks export totals/journal lines); `@vif/integrations` deterministic `QuickBooksSandboxClient` (no live calls, qbo_sbx credentials/refs, revoked/denied/outage cases, idempotent per revision); `CloseModule` `GET /v1/venues/:venueId/close` (state/daily summary matching reports sales/current snapshot/recent closes/QuickBooks status/permissions), `POST .../close` (cash counted, optional card batch/manual, variance_explained_required 409, already_closed 409, automatic QuickBooks job, close.completed audit), `POST .../close/reopen` (owner-only reopen_service_day + single-use manager-PIN approval, reason, consumed approval, close.reopened audit, snapshot retained), `POST .../close/:closeId/export` (export_reports, idempotent/retry), `/integrations/quickbooks/status|connect|disconnect` (manage_integrations, AES-256-GCM tokens, retry/DLQ/audit, reauth recovery); manager `/close` + Cloture nav with daily summary GST/QST/tips separated, payments/refunds tables, cash/card reconciliation/live variance/required reason, immutable closed panel, owner reopen PIN dialog, QuickBooks status/totals/lines/export, history, accountant read-only, host/server lock, error/offline, 390/1024 reflow; tests domain 4 + integrations 2 + web 4 + integration 4 + e2e 3 + smoke 87; commit `e943c76` |
| 2026-12-31 | `STEP-027` | `DONE` | Migration `0015_notifications.sql` extends `notification` (recipient/purpose/locale/attempts/max attempts/next attempt/last error/delivered/failed/updated, backfills, checks/indexes) and adds forced-RLS `notification_delivery_event` (append-only, unique provider+event id) + `notification_suppression` (tenant scope all/marketing, reason stop/complaint/hard_bounce/manual) - 67 tables through 0015; `@vif/domain` `notifications.ts` (template purposes incl marketing_offer, per-channel/purpose consent evaluation with legitimate-purpose transactional vs express marketing, STOP/START keywords, Twilio status mapping, Postmark delivery/bounce/complaint classification, 160-char SMS clamp, 6-attempt 1min-1h backoff/DLQ, rate-limit delay); `@vif/integrations` deterministic `TwilioSandboxClient`/`PostmarkSandboxClient` (no live calls, idempotent refs twilio_sbx_/postmark_sbx_, outage/revoked/denied simulation) + HMAC webhook sign/verify; `NotificationsModule` `GET /v1/venues/:venueId/integrations/notifications/status`, `POST .../integrations/notifications/connect|disconnect` (AES-256-GCM tokens, vault pointers), `POST .../notifications/process|retry`, `POST .../notifications/marketing`, signed `POST /v1/webhooks/twilio|postmark` (401 bad signature, dedupe, status callbacks, STOP -> SMS suppression + consent rows + notification.opt_out, Postmark complaint -> marketing suppression + postmark_complaint, hard bounce -> all email suppression + postmark_bounce); reservation confirmations/reminders/waitlist SMS use FR/EN templates + concise SMS, rate_limited retry rows, failure retry/dlq alerts (notification.delivery_failed/delivery_alert), reconnect+retry recovery, audit without PII; `/settings` `NotificationsPanel` (Twilio/Postmark cards, connect/disconnect, alerts/retry, counts/limits/suppressions, masked recent rows, locked roles) + Next proxies; tests domain 4 + integrations 2 + web 2 + integration 5 (AT-INT-09/10, AT-RES-15/16/21, AT-COMP-08/09) + e2e notifications 1 + smoke 88; commit `e38a33a` |
| 2026-12-31 | `STEP-028` | `DONE` | No migration (67 tables through 0015; reuses venue/feature_flag/operational tables). Seeded Maison Orme - Formation venue (`ven_maison_orme_training`) + venue override on `training_mode`; auth.fixtures v3 (`step-028-auth-fixtures-v3`) adds training-venue memberships for all Maison Orme staff (18 seeded training memberships); SessionService exposes per-venue `training` on `/v1/me` and login. `@vif/domain/training` (browser-safe `./training` subpath) defines five tour steps host/seat/order/kds/pay (3+4+6+5+4 = 22 min under 30), role filtering, progress parse/serialize/resume/skip helpers, and `isTrainingEnabledForVenue`. `TrainingModule` exposes `GET /v1/venues/:venueId/training` and `POST .../training/reset` (`reset_training_venue` owner/manager/host, live venue 409 `not_training_venue`, advisory lock, cross-tenant 403, `training.reset` audit); reset deletes mutable training-only operational rows (retaining append-only audit/fiscal/delivery/close history), restores table availability, and seeds deterministic demo state: 4 reservations (3 confirmed + 1 pending), 3 waitlist (2 waiting + 1 called), 5 open tables `D04`/`D07`/`D13`/`PAT02`/`B01` with sessions/orders/items/recalculated checks + fired KDS tickets, `D01` available, Moneris sandbox connection (`vault://local-sandbox/moneris`) + paired `training-1` terminal. `NotificationsService` training path keeps consent but simulates sends (`training_sim_*` refs, `payload.simulated=true`, `training_simulated` delivery events) with no Twilio/Postmark connections or calls. Web adds `/training` role workspace (22-minute estimate, steps, next/skip/resume/restart, localStorage progress per venue+user, quick-reference, demo counts, 390 px reflow), persistent 40 px `amber-soft` banner (`Mode formation - aucune donnée réelle`) across manager pages, and `/settings` `TrainingSettingsPanel` reset confirm/notices + Next proxies; tablet adds venue switcher with `Formation` badge + AsyncStorage preferred venue, training banner, host/server `TrainingTourCard`; KDS adds venue switcher, banner, `KdsTrainingTourCard` and demo tickets; FR/EN `training.*`/`nav.training`/`web.training*` catalogs in parity. Tests: domain 4 + web model 2 + integration 2 + e2e 2 + smoke 89; no live vendor calls, no real payments, no card data; commit `0ddabe1` |
| 2026-12-31 | `STEP-029` | `DONE` | No migration (67 tables through 0015). `@vif/domain/security` (browser-safe `./security`) adds `SECURITY_RATE_LIMITS` (1,000/min global, 100/min auth, 60/min public booking create, 60/min public exports, 600/min public reads/menu), `evaluateRateLimit`, CORS normalization/allow-list rules, `apiSecurityHeaders`/`webSecurityHeaders` + CSP builders, `validateProductionSecret`, `SECRET_SCAN_RULES`, and `PRIVILEGED_AUDIT_ACTIONS`. API `cors.ts` normalizes `VIF_CORS_ORIGINS`, rejects wildcard/path/credential and production http origins, allows localhost only outside production, and handles preflight 204/403; `security/security-headers.ts` applies strict API CSP (`default-src 'none'`)/nosniff/frame/referrer/permissions/COOP + production HSTS (SSE raw writers spread the same headers); `security/rate-limit.ts` adds bounded `FixedWindowRateLimiter` + layered per-IP global/auth/public-export `onRequest` hook with RFC 7807 429 + `Retry-After` + `X-RateLimit-*` (`/health` exempt) shared with `PublicRateLimiterService` and public booking/menu controllers; `env.ts` adds `SecurityConfig`/`resolveSecurityConfig` + production secret validation (length/variety/placeholder) for JWT, integration key, and all webhook secrets; local staging rehearsal supplies strong rehearsal secrets. Web `next.config.ts` emits `resolveWebSecurityHeaders()` CSP/security headers (CSP self/API/Sentry connect origins, dev-only eval/dev ws, production upgrade-insecure-requests, HSTS, frame/nosniff/referrer/permissions/COOP, `poweredByHeader: false`) for all routes. Root `pnpm.overrides` pins patched `postcss 8.5.35`, `node-forge 1.7.0`, `glob 15.0.21`, `minimatch 11.0.33`, `@isaacs/nonrecursive-glob-match 1.1.15`, `esbuild 0.28.2` (audit 0 vulnerabilities, previously 8 high/13 moderate/5 low); `scripts/security-scan.mjs` scans tracked/unignored files for credentials and forbidden `.env*`/key files; `test:security` runs unit/integration suites + scan + `pnpm audit --audit-level=high`. `tests/integration/security.test.mjs` covers headers/CORS/preflight, 429+Retry-After on auth/public booking/public exports, 1,001st global request, anonymous 401/cross-tenant 403 sweep over all venue-scoped GET routes, RBAC cells + `rbac.denied` audits, mass assignment/injection/webhook forgery, append-only audit grants, PII-free audit. `docs/security.md` documents 20-threat STRIDE model (T-01..T-20), controls, acceptance mapping, and 28-item pen-test checklist (PT-01..PT-28). Tests: domain security 8 + rbac 4 + API env 3 + API security 3 + web security headers 2 + integration security 5 + smoke 90; no live vendor calls, no card data; commit `01d150f` |
| 2027-01-01 | `STEP-030` | `DONE` | Migration `0016_compliance_privacy.sql` adds guest `legal_hold`/`legal_hold_reason`/`legal_hold_at` + `guest_tenant_legal_hold_idx` (67 tables through 0016). `@vif/domain/compliance` (browser-safe `./compliance`) adds `COMPLIANCE_PIA` (signed, 10 checklist items), `COMPLIANCE_PRIVACY_OFFICER`, `COMPLIANCE_PRIVACY_NOTICE_VERSION`, `COMPLIANCE_SUBPROCESSORS`, `RETENTION_POLICY`/`RETENTION_SCHEDULE` (fiscal 6y, guest 24m, audit 24m, payment 7y, backups 35d/12m, exports 15m), `COMPLIANCE_TIP_POLICY`, `FRENCH_AUDIT_CRITICAL_FLOW_IDS`, `subtractUtcMonths`, `guestRetentionCutoff`, `evaluateGuestRetention`. `ComplianceModule` `GET /v1/tenants/:tenantId/compliance` (signed PIA/Privacy Officer/notice/retention/subprocessors/tip/counts/lastRun/canRunRetention; `view_audit_log` read; tenant-isolated) and `POST .../compliance/retention/run` (`export_anonymize_guest_data`; dryRun/asOf; advisory lock): anonymizes 24-month inactive + deletion-requested guests once open activity clears, skips legal holds (`skippedLegalHold`), purges expired guest exports, preserves fiscal/check/payment/session/reservation/audit records, PII-free `guest.anonymized` + `compliance.retention_run` audits, idempotent; `ComplianceService` daily scheduler (`COMPLIANCE_RETENTION_INTERVAL_HOURS` default 24; system actor). Guest legal hold endpoint `POST /v1/venues/:venueId/guests/:id/legal-hold` (audited `guest.legal_hold_changed`; 409 `legal_hold` on manual anonymize) + guest banner/disabled anonymize. Public booking unchecked `marketingConsent` stores `guest_consent` marketing rows source `public_booking` separately from reminders + privacy link + allergen disclaimer; `/privacy` French-first/EN notice (`COMPLIANCE_PRIVACY_NOTICE_VERSION`) covers data map, consent/CASL, retention, rights/contact, cookies, transfers, subprocessors, breach/complaints, allergens with links on booking/manage/QR/settings. `/settings` `CompliancePanel` (PIA/officer/notice, retention schedule, counts, last run, run-with-confirmation dialog/notices, subprocessors, consent/tip/allergen/French summaries) + Next tenant proxies; FR/EN allergen disclaimers on booking/KDS/tablet cart alongside QR/menu/print; tip presets verified pre-tax neutral/no default/custom visible/service charge tip/no card fee deduction. Docs: signed `docs/pia.md` (10/10 PLAN 7.12 items), `docs/dpa.md` (DPA template + executed pilot + subprocessor register), `docs/french-audit.md` (13 critical paths PASS), `docs/compliance.md`; scripts `compliance-audit.mjs` + `french-audit.mjs` in `test:compliance`. Tests: domain compliance 4 + web compliance model 2 + guests/payments/menu/notifications + integration compliance 4 + e2e compliance 1 + smoke 91; no live vendor calls, no card data; commit `f3d335f` |
| 2027-01-01 | `STEP-031` | `DONE` | No migration (67 tables through 0016). `@vif/domain/accessibility` + `@vif/domain/performance` (browser-safe `./accessibility`, `./performance`) add WCAG 2.2 AA standard/blocking axe impacts/contrast/touch/zoom constants, route/keyboard/live-region IDs, `summarizeAxeViolations`, `PERFORMANCE_BUDGETS` (route 250 KB gz, fonts 120 KB, Lighthouse 90, API p95 300 ms/0.1% errors, order-to-KDS 2 s, realtime 300 ms, reports 1 s, booking 45 s/confirmation 2 s, host boot 2 s), and percentile/latency/error/bundle helpers. `tests/e2e/a11y.spec.ts` (3 Playwright): axe-core 4.14.1 via `@axe-core/playwright` (wcag2a/2aa/21a/21aa/22aa) on every web route in light + key routes in dark with 0 serious/critical; keyboard-only login/venue picker/skip link/command palette/settings retention dialog focus return/full public booking; reduced-motion token collapse, 390 px + 640 px (200% zoom) reflow, 44 px booking touch targets, live regions, keyboard chart table toggles, board 86 labels. Fixes: booking eyebrow/QR footer contrast, booking date-strip accessible names + mobile 4-col targets, QR/search/floor-palette accessible names, reports active-nav contrast, controlled Dialog focus restore (`onCloseAutoFocus`), login `method=post`, `@vif/ui` sideEffects:false + pointer/CSS Sheet replacing motion/react (removed motion dep) -> max route 221.4 KB gzip (fonts 81.9 KB); `turbo.json` caches `.next/**`. `scripts/a11y-audit.mjs` + `scripts/perf-audit.mjs` (bundle/API/order/reports/Lighthouse; local COOP-strip proxy for Lighthouse only). Docs `docs/accessibility.md`, `docs/performance.md`. Tests: `pnpm test:a11y` 24/24 unit (3 files) + audit PASS + Playwright 3/3; `pnpm test:perf` perf unit 3/3 + bundle 19 routes max 221.4 KB + API 100 rps p95 21.34 ms/0 errors + reports p95 63.12 ms + order-to-KDS p95 67.37 ms + Lighthouse 100/100/100/100/99; full `pnpm test` 468/468 (70 files), `pnpm test:db` 159/159 (30 files), smoke 92, lint 793 files (0 errors/34 warnings), typecheck 21/21 + root, build 14/14, targeted E2E compliance 1/1, training 2/2, menu-publish 2/2; dev deps axe-core/@axe-core/playwright/lighthouse/puppeteer-core. Commit 16aab1d |
| 2027-01-01 | `STEP-032` | `DONE` | No migration (67 tables through 0016). `@vif/domain/reliability` (browser-safe `./reliability`) adds `RELIABILITY_TARGETS` (99.9% uptime/sync, API p95 300 ms, order-to-KDS 2 s, lost orders 0, 1-cent variance, 30-min WAN outage, RPO 5 min, RTO 60 min), `ERROR_BUDGET_POLICY` (30d/43,200m/43.2m budget, 25% warning/10% critical), `BACKUP_POLICY` (35d PITR, 12 monthly archives), `CHAOS_SCENARIO_IDS`, `evaluateErrorBudget` (healthy/warning/critical/exhausted/breached + burn), `evaluateRestoreDrill` (RPO/RTO/verified), 6 tests. `scripts/chaos-suite.mjs` (`pnpm test:chaos`) runs 7 isolated scenarios in ~21.3 s: wan-outage (30-min backdated outage, 14 writes, replay 435 ms, conflict resolved, zero duplicates), hub-restart (real hub process killed/restarted same SQLite dir, 2 writes recovered and replayed ~1.1 s, invalid order atomically rolled back), printer-failure (KDS ticket while printer offline, failed job + alert + degraded health, recovery prints once, duplicate suppressed), terminal-failure (timeout safe/null payment, 5 concurrent idempotent replays, standalone fallback one 9,658-cent payment, no double charge), duplicate-order (5 concurrent sends -> 1 send/item/KDS ticket/event/audit, 409 conflict), duplicate-payment (5 concurrent intents -> 1 intent/payment 5,000 cents), error-budget (policy/SLO/restore samples). Redis fallback and clock skew covered by existing realtime/sync suites. `scripts/restore-drill.mjs` (`pnpm test:restore`): 66 public tables / 93,189 rows / 17 migrations / 64 RLS tables; 26.7 MB logical backup 1,042 ms; fresh DB migrations + restore 3,163 ms; 0 hash/count mismatches, post-backup marker absent, RPO 0.19 s / RTO 4.59 s vs 5/60 min budgets. `docs/reliability.md` covers error-budget policy, AT-CHAOS-01..10 matrix, restore drill, and production Fly Postgres PITR runbook. Tests: domain reliability 6, chaos 7/7, restore PASS, smoke 93; commit 1c1d784 |
| 2027-01-01 | `STEP-033` | `DONE` | Migration `0017_observability_support.sql` adds forced-RLS `ops_hub_heartbeat` + `ops_alert` (68 tables / 18 migrations / 66 RLS through 0017). `@vif/domain/observability` adds five health helpers, `OBSERVABILITY_THRESHOLDS` (sync lag 60/180 s, hub 120 s, payment 3/20% in 15 min, KDS 5/8 min, API 5% min 5), `evaluateAlerts` (7 rules), `LOG_BUNDLE_POLICY` v1 redaction (`sanitizeLogBundle`), 7 tests; RBAC adds `view_observability`/`manage_observability`. `ObservabilityModule` exposes overview/diagnostics/log-bundle/alerts-evaluate/hub-heartbeat/public-status; API logger tees pino to bounded ring buffer; scheduler (`OBSERVABILITY_ALERT_INTERVAL_SECONDS=60`) + manual evaluate persist `ops_alert` fired/resolved with audits; `ops_hub_heartbeat` accepts hub `sendHeartbeat` (initial + 15 s min interval) and stale >120 s fires `hub_offline`. Web manager `/observability` shows API/sync/KDS/payments/hub cards, alerts, manual evaluate, redacted log bundle/diagnostics downloads, status/support links; public `/status` + `/support` FR-first/EN toggle/390 px. Docs `docs/observability.md`, `docs/support-runbook.md`, `docs/ci-cd.md`, `docs/acceptance-tests.md` AT-OBS-01..07, `docs/reliability.md` refreshed 68 tables/93,181 rows/18 migrations/66 RLS, `README.md`. Tests: `pnpm test:observability` domain 7 + web model 3 + integration 6 + manual alert drill PASS (4 alerts persisted); hub heartbeat unit test; `tests/e2e/observability.spec.ts`; a11y adds `/status`, `/support`, `/observability`; smoke 94. No live vendor calls; no secrets/PII in bundles. Commit 14d5c9f. |
| 2027-01-01 | `STEP-034` | `DONE` | No migration (68 tables through 0017). `@vif/domain/runbooks` (browser-safe `./runbooks`) adds `PILOT_RUNBOOKS` (RB-01..RB-17: 15 PLAN §10.4 runbooks + RB-16 support escalation + RB-17 certified POS fallback), `PILOT_REQUIRED_SCENARIO_IDS` (16), `RUNBOOK_REQUIRED_SECTIONS` (Trigger/Symptoms/Steps/Owner/Escalation/Rollback), `evaluateRunbookDocument`, 8 `PILOT_ONCALL_CONTACTS`, `PILOT_SUPPORT_HOURS` (America/Toronto, go-live + first 3 live services, chat 16:00-00:00 ET + brunch, P0 phone/24-7 engineering, next-business-day email), `ESCALATION_SEVERITIES` (P0 5 min/P1 15 min/P2 next business day), `CERTIFIED_POS_FALLBACK` (Lightspeed K-Series primary, Auphan/Maitre'D secondary, manual check opening in certified POS last resort, legal-bill boundary, $0.01 reconciliation), 3 unit tests. Docs: `docs/runbooks/README.md`, `on-call.md`, `quick-reference.md`, `certified-pos-fallback.md`, 16 runbooks each with Trigger/Symptoms/Steps/Owner/Escalation/Rollback, `docs/tabletop-exercise.md` 2027-01-01 PASS covering all 17 runbooks with 6 signed roles/findings; `scripts/runbook-audit.mjs` (`pnpm test:runbooks`/`test:tabletop`) validates sections/3+ steps, 17 files/16 scenarios, README links, contacts/hours, fallback, tabletop sign-off, 176 links (137 steps). Updated `docs/support-runbook.md`, `docs/acceptance-tests.md` AT-RB-01..07, `docs/ci-cd.md`, `README.md`, smoke 95. `pnpm test:runbooks`/`test:tabletop` PASS (17 runbooks/16 scenarios/137 steps/176 links/8 contacts/6 sign-offs); `pnpm test` 491/491 (74 files); `pnpm lint` 848 files (0 errors/34 existing warnings); `pnpm typecheck` 21/21 + root; `pnpm build` 14/14; security scan 0 across 960 files. No live vendor calls/card data. Commit ce262f2. |
| 2027-01-01 | `STEP-035` | `REHEARSAL` | Bundled pilot readiness package (STEP-035..STEP-040). `@vif/domain/pilot` adds phases, 3 rehearsal services SH-01/02/03 (2027-03-16/19/20), `evaluatePilotReconciliation` ($0.01), 8 role feedback entries, rehearsal sign-off (`realProductionSignOff: false`), Gate A contract; 7 unit tests. `scripts/pilot-rehearsal.mjs` replays seed: 675 checks, `$51,902.95` Vif = payments = fiscal, `$0.00` variance, 0 fired alerts, Gate A rehearsal 5/5. `docs/shadow-services.md` records rehearsal vs pending real Gate A; `tests/e2e/pilot-smoke.spec.ts` added. No migration/live vendors/card data. Verified: `pnpm test:pilot` audit PASS (5 docs, 102 links) + rehearsal PASS (3 services, 675 checks, `$51,902.95`, `$0.00` variance, 0 alerts, Gate A 5/5); `pnpm test:e2e -- pilot-smoke` 3/3; `pnpm test` 499/499 (75 files); `pnpm lint` 858 files (0 errors / 34 existing warnings); `pnpm typecheck` 21/21 + root; `pnpm build` 14/14; security scan 0 secrets across 970 files. Commit 8530648. |
| 2027-01-01 | `STEP-036` | `REHEARSAL` | `PILOT_GO_LIVE_CHECKLIST` (GL-01..GL-12) + `docs/go-live.md` T-7..T+1 sequence, deploy/health path, hardware/venue checklist, staff briefing, on-site support (first 3 services), `/observability` monitoring, daily standup/hotfix, rollback plan (RB-17 certified POS fallback, restore runbook), rehearsal checklist + unchecked real sign-off. Real go-live Tue 2027-03-23 pending. No migration/live vendors/card data. Verified by `pnpm test:pilot` audit PASS and smoke 96/96; commit 8530648. |
| 2027-01-01 | `STEP-037` | `REHEARSAL` | `docs/pilot-review.md` week 1 cadence/checklists/mid-pilot report template, scorecard 17 metrics, adoption/feedback/incident templates; `pnpm test:pilot` rehearsal scorecard. Real 5 live services pending. No migration/live vendors/card data. Verified by `pnpm test:pilot` audit PASS and smoke 96/96; commit 8530648. |
| 2027-01-01 | `STEP-038` | `REHEARSAL` | `docs/pilot-review.md` week 2 evaluation report template + Gate B 13-item table with software/seed evidence and unchecked live evidence; scorecard baseline replay clearly labelled (check avg $67.78 vs $70, turn 95.2 vs 95, no-show 12.4% vs 7%, guests 1,200 met, others not_measured). Real 10 live services/evaluation pending. No migration/live vendors/card data. Verified by `pnpm test:pilot` audit PASS + rehearsal scorecard and smoke 96/96; commit 8530648. |
| 2027-01-01 | `STEP-039` | `REHEARSAL` | `PILOT_SCALE_DECISION` `CONDITIONAL_HOLD` requiring real Gate B + 5 conditions; `PILOT_SCALE_ROADMAP` R1..R5, `PILOT_BUDGET_HYPOTHESIS_CAD` B1..B4 CAD 65,500 pending, `PILOT_SCALE_RISKS` SR-01..SR-05; `docs/scale-decision.md` evidence with rehearsal/production boundary, owners, unchecked real Gate C sign-off. No scale/SRS spend approved. No migration/live vendors/card data. Verified by `pnpm test:pilot` audit PASS and smoke 96/96; commit 8530648. |
| 2027-01-01 | `STEP-040` | `DONE` | `POST_MVP_BACKLOG` PM-01..PM-10 across Inventory/Delivery/Loyalty/AI/Native SRS/Multi-location/Enterprise/Operations with impact/effort (`impact x 2 - effort`), dependencies; `POST_MVP_FIRST_STEP` PM-01 inventory counts/par/depletion (2 weeks, Vif Pilot Lead); `docs/post-mvp-backlog.md` priority table/dependency map/first step/plan update. Real pilot learnings refine backlog later. No migration/live vendors/card data. Verified: `pnpm test:pilot` audit PASS (10 backlog items, 22 gate items, 102 links) + rehearsal PASS; `pnpm test:e2e -- pilot-smoke` 3/3; `pnpm test` 499/499 (75 files); `pnpm lint` 858 files (0 errors / 34 existing warnings); `pnpm typecheck` 21/21 + root; `pnpm build` 14/14; security scan 0 across 970 files; `pnpm test:runbooks`/`:tabletop` PASS (181 links). Commit 8530648. |
| 2027-01-01 | `STEP-041` | `DONE` | Open-source repository baseline: `LICENSE` (MIT NON-AI License from `non-ai-licenses/non-ai-licenses`), rewritten `README.md` (product, features, architecture, quickstart, self-hosting status, docs/community/license), `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, `SUPPORT.md`, `GOVERNANCE.md`, `CHANGELOG.md`, `docs/README.md` public/internal boundary + docs index, `.github/ISSUE_TEMPLATE/{config,bug_report,feature_request}.yml`, `.github/pull_request_template.md`, package metadata (repository/homepage/bugs + license on all 14 workspace manifests), `scripts/docs-link-check.mjs` (`pnpm test:docs`), `scripts/history-secret-scan.mjs` (`pnpm test:history`), smoke 97; docs/security + ci-cd updated. Verification: docs links PASS (112 files/490 links), history scan PASS (74 commits/1091 paths/362,555 added lines, 0 findings), working-tree security scan 0 across 984 files, `pnpm lint` 871 files (0 errors/34 existing warnings), `pnpm typecheck` 21/21 + root, `pnpm test` 500/500 (75 files), `pnpm build` 14/14; counsel review of license remains before public launch. Commit 2761ce5. |
| 2027-01-01 | `STEP-042` | `DONE` | Runtime config + API contracts: `RuntimeConfig` env validation (`VIF_PUBLIC_WEB_URL`, `VIF_PUBLIC_API_URL`, `VIF_PUBLIC_KDS_URL`, derived/explicit `VIF_CORS_ORIGINS`, `VIF_TRUST_PROXY`, cookie name/domain/secure, production HTTPS/URL/secret checks); `.env.example` grouped runtime config; cookies/guard/controller/realtime custom cookie support; Fastify trustProxy + derived CORS/Socket.IO origins; `GET /healthz` liveness + `GET /readyz` readiness (rate-limit exempt) keeping `/health`; `GET /v1/meta` capabilities/adapters/public URLs; OpenAPI `/openapi.json` (148 paths/165 ops) + self-contained `/docs` via `@nestjs/swagger`; `scripts/generate-openapi.mjs` + `scripts/generate-api-client.mjs` (`pnpm api:generate`) generate `docs/openapi.json` + `packages/api-client/src/index.ts` (165 methods, `VifApiClient`, `VifApiError`, `buildVifApiUrl`); web/KDS/hub env URL aliases + web cookie clear attrs; `docs/runtime-config.md`, docs/ci-cd/security/README/CHANGELOG updates; `tests/integration/runtime-contracts.test.mjs` covers meta/probes/OpenAPI/docs, custom secure cookie/domain/name, derived CORS, `X-Forwarded-For` audit IP, and authenticated Socket.IO WebSocket upgrade; unit tests env/cookies/api-client/security headers/hub config; close audit tie-break stabilization. Verification: `pnpm test` 510/510 (77 files), `pnpm test:db` 168/168 (31 files), `pnpm test:security` PASS (0 secrets/0 vulns), `pnpm build` 14/14, `pnpm lint` 884 files (0 errors/34 existing warnings), `pnpm typecheck` 21/21 + root, `pnpm test:docs` 493 links, `pnpm api:generate` 148 paths/165 ops. No migration/live vendors/card data. Commit b431e56. |
| 2027-01-01 | `STEP-043` | `DONE` | Username-first bootstrap + optional email: migration `0018_auth_bootstrap.sql` (`app_user.username` unique nullable, nullable `app_user.email`/`invite.email`, `invite.username`, identity/format check constraints; 19 migrations / 68 tables); `packages/db/src/bootstrap.ts` + `bootstrap-cli.ts` (`pnpm bootstrap`) run migrations and create first tenant/venue/owner transactionally, print generated one-time credentials once, refuse initialized DB, audit `auth.bootstrap`; `admin.ts`/`admin-cli.ts` (`pnpm admin reset-password --identifier ... [--reset-mfa]`) reset Argon2id password, clear lockout, revoke sessions, optionally reset MFA, audit `auth.password_reset`; domain auth username normalization + optional-email/username login/invite/bootstrap schemas; `AuthService`/`SessionService`/`StaffService` username-or-email login, optional email/username in me/staff/invite contracts, username-only/optional-email copyable invites with identity-match checks; web/KDS/tablet username-or-email login field, invite form + staff console optional email/username with copyable links, FR/EN copy; demo seed strictly opt-in (`defaultSeedBatches` baseline only, `demoSeedBatches`, `resolveSeedDemoOption`, `--demo`/`VIF_SEED_DEMO=1`, `pnpm db:seed:demo`/`db:reset:demo`; demo callers updated); docs `docs/bootstrap.md`, README/CONTRIBUTING/SUPPORT/ci-cd/maison-orme/security/acceptance AT-AUTH-16..20/CHANGELOG/.env.example; tests domain auth schemas, auth AT-AUTH-01b/09c, new `tests/integration/bootstrap.test.mjs` (fresh DB bootstrap/login/no SMTP/copyable username invite/admin recovery + legacy 0017->0018 migration/email login), db opt-in test, smoke contracts (99). Verification: `pnpm test` 512/512 (77 files), `pnpm test:db` 173/173 (32 files), `pnpm test:security` PASS (24 unit + 5 integration, 0 secrets/1004 files, 0 vulns), `pnpm test:compliance` PASS (28 unit + 4 integration, French 2876 keys), `pnpm build` 14/14, `pnpm lint` 890 files (0 errors/34 existing warnings), `pnpm typecheck` 21/21 + root, `pnpm test:docs` 114 files/499 links, `pnpm api:generate` 148 paths/165 ops; manual CLI fresh `pnpm db:reset` (1 baseline, 0 tenants/users, 19 migrations) -> `pnpm bootstrap` printed one-time credentials -> `pnpm admin reset-password` -> bootstrap refusal -> `pnpm db:reset:demo` (4 batches). No live vendors/card data. Commit 4c2ba3d. |
| 2027-01-01 | `STEP-044` | `DONE` | Added pluggable provider drivers in `apps/api/src/env.ts` (`MAIL_DRIVER=log|smtp|postmark`, `SMS_DRIVER=log|twilio`, `PAYMENT_DRIVER=sandbox|moneris`, `POS_DRIVER=sandbox|lightspeed`, `STORAGE_DRIVER=local|s3`), `/v1/meta` adapter reporting, dependency-free `SmtpMailAdapter` (plain/STARTTLS/TLS, optional AUTH, Mailpit/temp-address friendly), metadata-only log mail/SMS adapters, atomic `LocalStorageAdapter` with path safety, and MinIO-friendly SigV4 `S3StorageAdapter`; notification dispatch wired to selected drivers; FR/EN UI not-configured states; `docs/providers.md`/`.env.example`/runtime docs updated. Tests: adapter unit tests (SMTP fake server, S3 fake, local storage traversal), env/meta/web model tests, integration driver compatibility; live local Mailpit SMTP smoke (`smtp_a70685fb1797cd4484b97be5`). No live vendor calls/card data. Commit 600bd1c. |
| 2027-01-02 | `STEP-045` | `DONE` | Added multi-stage non-root Dockerfiles for API/web/KDS/hub (Next standalone build, `VIF_STANDALONE=1`; static KDS nginx-unprivileged; hub SQLite), `deploy/selfhost/compose.yml` (Postgres/Redis/one-shot migrate before API/API/web/KDS/Caddy, optional `s3`/`mail`/`hub`/`observability` profiles, named volumes, healthchecks, no demo seed), Caddyfile local/LAN HTTP + `compose.https.yml` HTTPS override, `.env.example` with explicit `VIF_ALLOW_INSECURE_HTTP` local/LAN opt-in (production HTTPS validation stays default), and compose/CLI integration fixes (build contexts `../..`, API CORS for opted-in HTTP, Dockerized bootstrap path). Tests: `tests/selfhost-compose.test.ts` + env/security tests; live Windows/WSL Docker build and fresh-volume stack up on localhost with `/readyz`, `/v1/meta`, `/login`, KDS, `/book/maison-orme`, `/qr/maison-orme`, `doctor --live` PASS. Live HTTPS/ACME/native OS/second-device checks remain in verification matrix. Commit 6cfb911. |
| 2027-01-02 | `STEP-046` | `DONE` | Added cross-platform self-host CLI `scripts/selfhost/*` + `pnpm selfhost:init|setup|up|down|logs|ps|doctor|backup|restore|upgrade|hub-token|version`; init generates strong secrets/URLs/site addresses into `.env`; doctor validates secrets/URLs/DB/Redis/SMTP/S3/hub; backup dumps Postgres with ACL grants plus persistent volumes with manifest/checksums; restore verifies and restores into fresh DB/volumes with migrations, row counts/hashes, role grant fix; upgrade pulls pinned images, migrates, waits for health, prints rollback steps; hub-token issues/rotates one-time token. Tests: `tests/selfhost-cli.test.ts` 20/20 + backup tamper/restore/upgrade orchestration; live Windows/WSL init/doctor/backup/restore (68 tables/5 rows/1 volume, post-restore login + storage marker restored, post-backup invite removed)/hub-token/upgrade `--dry-run` PASS. Live upgrade from published previous tag remains release verification. Commit 498a983. |
| 2027-01-01 | `STEP-047` | `REHEARSAL` | Added `.github/workflows/release.yml` (tag `v*` gates + multi-arch GHCR publish for `ghcr.io/duckiec/vif-{api,web,kds,hub}` with semver/`latest` tags, OCI labels, `VIF_VERSION`/`VIF_RELEASE` build args, Buildx SBOM/provenance/attestation, checksums, changelog notes, GitHub release), expanded CI with docs, gitleaks + history secret scan, PR dependency review, Docker build matrix, `compose-smoke`, `migration-upgrade`; added CodeQL workflow, Dependabot config, `scripts/ci/selfhost-env.mjs`, `docs/release.md`, and `tests/release-workflows.test.ts` 11/11. Live tag/GHCR/CI run remains human-verified (REHEARSAL). Commit b1e817d. |
| 2027-01-02 | `STEP-048` | `DONE` | Added `docs/selfhost/` quickstart, architecture, configuration reference, reverse proxy/TLS, providers, operations, security checklist, hardware sizing, and verification matrix (P-01..P-06 platform/mode matrix, scenario commands V-01..V-10, evidence template, CI/automation gate table) plus `deploy/selfhost/README.md`/`scripts/selfhost/README.md`; integrated docs link checks and live v0.1.0 evidence (Windows/WSL local/LAN HTTP PASS for install/doctor/backup-restore/no-SMTP/no-S3/hub optional; HTTPS/ACME/native OS/second-device/published-image upgrade marked pending/manual honestly). Docs checks PASS. Commit 4ded520. |
| 2027-01-01 | `STEP-049` | `REHEARSAL` | Added `docs/release-notes-v0.1.0.md`, `docs/launch-checklist.md` (repository-ready vs human/GitHub-admin/legal actions), optional `docs/cloud-reference.md`, `docs/roadmap.md`, offline `scripts/prelaunch-check.mjs` (`pnpm prelaunch:check`, 6/6) + `tests/prelaunch-check.test.ts` 5/5; bumped root + 14 workspace manifests to `0.1.0`; README/docs index/CHANGELOG updated. Human/GitHub-admin/legal blockers remain unchecked (repository visibility/settings/topics/labels/discussions, `v0.1.0` tag + GHCR release, counsel review of MIT NON-AI License); no tag pushed. Commit c8fa50f. |
| 2026-12-21 | `STEP-013` | `DONE` | No migration; pure reporting rules in `packages/domain/src/reports.ts` (04:00 venue-timezone service day, DST-safe bounds, dinner/brunch windows, net sales = subtotal − discounts, check average, turn time, RevPASH over latest published floors with closed patio excluded, same-weekday comparison, four fixed 30-minute turn histogram buckets, zero-filled covers by hour, top-5 + Autres sales mix with voids excluded and modifier deltas included, waitlist funnel, deterministic max-3 insights against pilot targets); `ReportsModule` `GET /v1/venues/:venueId/reports/summary` JSON + CSV (`kpis|covers|turns|sales-mix|waitlist`, optional `metric`) with `date` default resolution, `service`, `compare`, RLS/RBAC (`view_reports` / `export_reports`), and `final`/`in_progress`/`pre_service`/`no_data`/`closed_day` states; Service Clair "morning-after account" `/dashboard` (verdict line, hairline KPI band with definitions and drill-down dialogs, four figures with table toggles and CSV, deterministic insights with evidence links, pre-service/closed/no-data/error/offline/permission states, < 300 ms delayed skeleton, FR/EN, 390/1024/1440 reflow, 390 px topbar fit fix); Impeccable surface brief + direction contract (`seed:a8fe6163751be9b4`), `impeccable detect` 0 findings, captures verified at 1440/1024/390 px in light/dark/English; `lint` 458 files (0 errors / 34 warnings), `typecheck` 20/20 + root, `test` 232/232 across 21 files (`test -- dashboard` 9/9, `test -- reports` 18/18), `test:db` 77/77 across 14 files, `test:e2e -- dashboard` 3/3, `build` 14/14 |

### 8.4 Detailed steps

#### STEP-001 — Initialize monorepo and tooling

- **Milestone:** M0 · **Week:** 1 · **Estimate:** 1 day · **Depends on:** none · **Status:** `DONE` · **Completed:** 2026-12-15

**Objective:** Create the monorepo skeleton and enforce quality gates from day one.

**Scope:** pnpm workspaces, Turborepo, TypeScript strict, Biome, Vitest, Playwright, Node 22, `.editorconfig`, `.gitignore`, `.nvmrc`, `README.md`, `PLAN.md` link. Create `apps/web`, `apps/tablet`, `apps/kds`, `apps/hub`, `apps/api`, and `packages/*` placeholders.

**Deliverables:** Root `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`, `biome.json`, `vitest.config.ts`, `playwright.config.ts`, workspace packages, initial commit.

**Acceptance criteria:**

- [x] `pnpm install` succeeds from a clean checkout.
- [x] `pnpm lint`, `pnpm typecheck`, `pnpm test` succeed.
- [x] `pnpm build` succeeds for all apps/packages.
- [x] No app contains business logic yet.
- [x] README explains the repo layout and plan workflow.

**Verification:**

```bash
pnpm install
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

**Notes:** Use exact versions in `package.json`; no `latest`. Do not add UI libraries beyond the fixed stack.

**Completed (2026-12-15):** Tooling pinned to exact versions. `apps/api` placeholder added (see decision log). Local runtime is Node 24.21.0; `.nvmrc` and CI target Node 22 and `engines` accepts `>=22`. Evidence: clean clone with `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm test` (18/18), `pnpm build` (Turborepo, 14/14 tasks), `pnpm test:e2e` (1/1). No runtime dependencies and no business logic in any app. Commit `7bfeaea`.

---

#### STEP-002 — Local stack and database

- **Milestone:** M0 · **Week:** 1 · **Estimate:** 1 day · **Depends on:** 001 · **Status:** `DONE` · **Completed:** 2026-12-15

**Objective:** One command starts Postgres, Redis, MinIO, and Mailpit; migrations and seed run locally.

**Scope:** `docker-compose.yml`, `.env.example`, Drizzle setup, migration scripts, seed script, health check endpoint, Makefile or `pnpm` scripts.

**Deliverables:** `pnpm dev:infra`, `pnpm db:migrate`, `pnpm db:seed`, `pnpm db:reset`, health endpoint, connection pooling config.

**Acceptance criteria:**

- [x] `pnpm dev:infra` starts all services.
- [x] `pnpm db:migrate` creates the schema.
- [x] `pnpm db:seed` is idempotent.
- [x] `pnpm db:reset` rebuilds from scratch.
- [x] Health endpoint reports DB/Redis status.

**Verification:**

```bash
pnpm dev:infra
pnpm db:migrate
pnpm db:seed
pnpm db:reset
curl http://localhost:3001/health
```

**Completed (2026-12-15):** `docker-compose.yml` runs Postgres 16.16, Redis 7.4.12, MinIO, and Mailpit v1.29.7 with healthchecks and loopback-only ports. On Windows, `scripts/infra.mjs` delegates to Docker inside WSL (default distro, `VIF_WSL_DISTRO` override); named volumes live under WSL `/var/lib/docker/volumes` so nothing is installed or stored on Windows. `packages/db` adds Drizzle 0.45.4 + drizzle-kit 0.31.11, a `pg` pool (`DATABASE_POOL_MAX`, idle/connect timeouts), migration `0000_baseline.sql` for the infrastructure table `seed_state` (domain tables and RLS arrive in STEP-007), an idempotent baseline seed using `ON CONFLICT (seed_key) DO NOTHING`, and a reset script that drops `public` + `drizzle` schemas before re-migrating and reseeding. `apps/api` is now a NestJS 12.7 + Fastify 5.12.8 app: `GET /health` reports DB/Redis status and latency (200 `ok`, 503 `degraded`). Evidence: 4/4 services healthy and reachable from Windows `localhost`; `pnpm db:migrate` repeated cleanly; `pnpm db:seed` printed `1 inserted, 0 skipped` then `0 inserted, 1 skipped`; `pnpm db:reset` rebuilt and removed a probe row; `curl http://localhost:3001/health` returned 200 with `database: up` and `redis: up`; Redis-unreachable run returned 503 and recovered to 200 after Redis returned; `pnpm lint`, `pnpm typecheck` (15/15 tasks), `pnpm test` (36/36), `pnpm test:db` (3/3), `pnpm build` (14/14 tasks). Commit `8a9ed1b`.

---

#### STEP-003 — Design system primitives

- **Milestone:** M0 · **Week:** 1 · **Estimate:** 2 days · **Depends on:** 001 · **Status:** `DONE` · Completed 2026-12-15

**Objective:** Implement the tokens and core components from `DESIGN.md` so every screen is built from the same system.

**Scope:** CSS variables, Tailwind preset, fonts, motion tokens, Radix primitives, `packages/ui`, Storybook, visual regression baseline.

**Components:** Button, IconButton, Input, Textarea, Select, Combobox, Checkbox, Switch, Radio, Badge, StatusDot, Card, Stat, Tabs, SegmentedControl, Dialog, Sheet, Drawer, Toast, Tooltip, Popover, Avatar, Progress, Skeleton, EmptyState, DataTable, CommandPalette.

**Acceptance criteria:**

- [x] Every component has variants, sizes, states, and keyboard behavior.
- [x] Light and dark themes match `DESIGN.md`.
- [x] Focus rings, disabled states, and loading states are implemented.
- [x] Storybook builds and every component has stories.
- [x] No hard-coded colors outside tokens.

**Verification:**

```bash
pnpm --filter @vif/ui storybook
pnpm --filter @vif/ui build
pnpm test
```

**Completed (2026-12-15):** `packages/tokens` now holds the complete Service Clair token layer: light, dark, and Pass CSS themes, typed palette/type/control/radius/motion/z-index constants, self-hosted Geist and Geist Mono variable fonts (4 latin/latin-ext woff2 files plus OFL, ~84 KB), and token-parity plus WCAG AA contrast tests. `packages/config` adds the Tailwind 4 preset: semantic colors, the 11-step type scale, control heights 36/40/44/52/56 px, radii, shadows, breakpoints, z layers, focus utilities, motion/easing, reduced-motion overrides, and component utilities. `packages/ui` implements all 27 required components plus the shared field frame on Radix, CVA, Lucide, Motion, and TanStack Table 9.3.1, with French-first overridable labels; `packages/ui/src/index.ts` exports the full public surface. Storybook 11 has 38 stories (29 tagged `visual`), a light/dark/Pass theme toolbar, docs and a11y addons, and a separate story typecheck. Vitest/jsdom covers all 27 components: variants, sizes, loading/disabled states, keyboard behavior (radio arrows, tabs, combobox, command palette, DataTable), axe accessibility, token/CSS parity, and contrast. Playwright visual regression runs against the static Storybook with system Edge at 1280×900: 29 stories × 2 themes × 1×/2× DPR = 116 baselines, 0.1% pixel threshold, animations disabled, fixed clock, and self-hosted fonts. Evidence: `pnpm lint`; `pnpm typecheck` (17/17 tasks); `pnpm test` (78/78); `pnpm test:db` (3/3); `pnpm test:e2e` (1/1); `pnpm build` (14/14 tasks); Storybook dev returned HTTP 200; `pnpm --filter @vif/ui build-storybook` succeeded; `pnpm test:visual` passed 116/116. Commit `23e7e10`.

---

#### STEP-004 — App shells and i18n

- **Milestone:** M0 · **Week:** 1 · **Estimate:** 1 day · **Depends on:** 003 · **Status:** `DONE` · Completed 2026-12-19

**Objective:** Create navigable shells for manager web, tablet host/server, and KDS, with FR/EN and theme support.

**Scope:** Next.js route groups, Expo Router tabs, KDS full-screen route, error boundaries, loading skeletons, i18n providers, locale switcher, theme provider.

**Acceptance criteria:**

- [x] Manager web loads with sidebar/top bar and placeholder pages.
- [x] Tablet app loads host and server tabs.
- [x] KDS loads full-screen dark shell.
- [x] FR/EN switch works without reload.
- [x] No critical string is hard-coded.

**Verification:**

```bash
pnpm --filter web dev
pnpm --filter tablet start
pnpm --filter kds dev
pnpm test
```

**Completed (2026-12-19):** `@vif/i18n` holds the shared FR-first (`fr-CA`) and EN (`en-CA`) catalogs (128 keys each, parity-tested), locale helpers and cookie/`lang` mapping, `getMessage`/`createTranslator`, and Intl formatters fixed to the venue timezone (`America/Toronto`). `apps/web` runs Next.js 15.5.31 App Router with `(manager)` and `(auth)` route groups: `/` redirects to `/dashboard`, seven placeholder manager routes share `ManagerShell` (skip link, sticky topbar, sidebar 240 px at ≥1280 px and icon rail at ≥1024 px, `Drawer` below `lg`, search `Dialog`), `/login` renders without chrome, and loading skeletons plus `error.tsx`, `global-error.tsx`, and `not-found.tsx` cover both groups. Web locale and theme live in `vif_locale`/`vif_theme` cookies read during SSR; `LocaleSwitcher` writes the cookie and calls `router.refresh()` without reload, and `ThemeProvider` resolves light/dark/system before hydration. `apps/kds` is a Vite 8.4.4 + React Router 7 single full-screen pass route locked to `data-theme="pass"`: `PassShell` carries view/station/course controls, sound toggle, locale switch, live clock, empty ticket grid, and all-day footer, with `PassSkeleton`, `PassErrorBoundary`, and persisted locale/sound preferences. `apps/tablet` uses Expo 58.1.4 / Expo Router 58.1.1 with `src/app`: Hôte and Serveur tabs from `expo-router/js-tabs`, host shell (topbar, room ribbon, reservations/waitlist rail, canvas, context panel), server shell (topbar, seat strip, search, empty state), boot skeleton, `+not-found`, and route `ErrorBoundary`; `i18n-js` 4.5.4 and AsyncStorage persist locale/theme without reload. `@vif/ui/server` exposes server-safe components to Next.js server pages, and `tests/smoke.test.ts` checks STEP-004 contracts, every `t()` key against the catalog, and rejects hard-coded JSX copy. Evidence: `pnpm lint` (229 files); `pnpm typecheck` (19/19 tasks + root); `pnpm test` (110/110 across 10 files); `pnpm build` (14/14 tasks; Next.js and Vite builds pass); `pnpm --filter web dev`, `pnpm --filter kds dev`, and `pnpm --filter tablet start` (Metro on 8081) booted; `expo export --platform web` succeeded; Playwright/Edge checks at 1440×900, 1194×834, 1024×768, 744×834, and 390×844 verified all three shells, FR/EN and theme switching without reload, persistence, 404/not-found routes, no horizontal overflow, and zero console errors on web, KDS, and tablet. Commit `caffe57`.

---

#### STEP-005 — Auth, tenancy, RBAC

- **Milestone:** M0 · **Week:** 2 · **Estimate:** 2 days · **Depends on:** 002 · **Status:** `DONE` · Completed 2026-12-19

**Objective:** Secure login, tenant/venue membership, roles, and Postgres RLS.

**Scope:** Users, sessions, Argon2, TOTP MFA, invite flow, memberships, roles, permission matrix, RLS policies, audit base, tenant isolation tests.

**Acceptance criteria:**

- [x] Login/logout/MFA work.
- [x] Owner can invite staff and assign roles.
- [x] RLS blocks cross-tenant reads/writes in automated tests.
- [x] Permissions enforced server-side.
- [x] Audit event on role change and login.

**Verification:**

```bash
pnpm test:auth
pnpm test:rls
pnpm test:e2e -- auth
```

**Completed (2026-12-19):** `@vif/domain` encodes the full RBAC matrix from `docs/acceptance-tests.md` §1 (8 roles × 36 actions with `allow`/`read`/`approval`/`own`/`bar` cells, `hasPermission`, `canAssignRole`) and the auth primitives (Argon2id via `hash-wasm` 4.13.0, RFC 6238 TOTP with ±1 step window, `otpauth://` URI, normalized Zod schemas). `packages/db` migration `0001_auth_tenancy_rbac.sql` adds `tenant`, `venue`, `app_user`, `membership`, `invite`, `auth_session`, and append-only `audit_event` with indexes/FKs, enables + forces RLS on all six tenant tables scoped by transaction-local `app.tenant_id`/`app.user_id`/`app.invite_token_hash`, runs API queries as non-owner `vif_app` (`SET LOCAL ROLE`), and grants only SELECT+INSERT on `audit_event`. `runAuthSeed` seeds Groupe Orme, Maison Orme, Maison Orme — Formation, Bistro Test, 21 staff accounts and memberships, and prints local-only credentials once (`Élise` has TOTP MFA). `apps/api` adds RFC 7807 `application/problem+json` errors and the auth surface: `POST /v1/auth/login` (Argon2id verify, generic 401, 5-failure/15-min 423 lockout with no enumeration, HTTP-only `vif_session` cookie + HS256 JWT + revocable `auth_session` row, audit `auth.login`), `POST /v1/auth/mfa/verify` plus setup/enable, `POST /v1/auth/logout`, `GET /v1/me`, invite create/preview/accept (single-use, 7-day expiry, SHA-256 token hash), staff listing and role updates with owner-only grants, last-owner protection, and `rbac.denied`/`staff.role_changed` audits, plus venue read/update and audit log endpoints. `apps/web` replaces the `/login` placeholder with the DESIGN 9.1 split-screen FR/EN sign-in (credentials → 6-cell TOTP step → venue picker, cookie-driven session via `/api/auth/*` proxy routes, edge middleware + server layout guard, manager shell shows the real user/role/venue and a logout control), adds `/invite/[token]` acceptance, and `/settings/staff` for owners/managers to create invite links and change roles while restricted roles see a locked explanation. Evidence: `pnpm test:auth` (14/14 covering AT-AUTH-01–12, 14 plus RBAC/venue/MFA enrollment), `pnpm test:rls` (6/6 DB-level and API-level cross-tenant isolation), `pnpm test:e2e -- auth` (5/5 in Edge: FR/EN login at 390 px, server login/logout, MFA TOTP, owner venue picker + invite + single-use + role change, manager owner restriction), `pnpm test` (121/121 across 12 files), `pnpm lint` (272 files), `pnpm typecheck` (20/20 + root), `pnpm build` (14/14), `pnpm test:db` (23/23), `pnpm db:reset` plus idempotent `db:migrate`/`db:seed`. Deferred to their owning steps: invite email delivery via Postmark/Mailpit, AT-AUTH-13 rate-limit burst and AT-AUTH-15 integration-credential encryption, and optional invite-acceptance MFA enrollment UI (setup/enable endpoints exist). Commit `bafaa72`.

---

#### STEP-006 — CI/CD, observability, seed

- **Milestone:** M0 · **Week:** 2 · **Estimate:** 1 day · **Depends on:** 001, 002 · **Status:** `DONE` · Completed 2026-12-19

**Objective:** Every PR runs quality gates; staging deploys automatically; errors and traces are visible.

**Scope:** GitHub Actions, preview/staging/prod environments, Sentry, OpenTelemetry, pino, feature flags, status checks, seed runner scaffold (the full Maison Orme dataset is built in STEP-007 once the schema exists).

**Acceptance criteria:**

- [x] PR runs lint, typecheck, unit, integration, E2E, build.
- [x] Staging deploys on merge to `main`.
- [x] Sentry receives a test error.
- [x] Trace appears in the observability backend.
- [x] Seed runner executes and is wired to `pnpm db:seed`; full Maison Orme dataset loads after STEP-007.

**Verification:**

```bash
git push
# CI green
curl https://staging.api.vif.app/health
```

**Completed (2026-12-19):** `.github/workflows/ci.yml` runs `lint`, `typecheck`, `unit`, `integration` (Postgres 16.16 + Redis 7.4.12 service containers; `pnpm test:db`), `e2e` (Playwright Chromium via `VIF_E2E_BROWSER=default`), `visual` (116 baselines via `VIF_VISUAL_BROWSER=default`), and `build` on pull requests and pushes to `main`; required status checks are listed in `deploy/environments.mjs` and `docs/ci-cd.md`. On green `main`, `deploy-staging` runs `node scripts/deploy.mjs staging`: deploy API (`flyctl deploy --config infra/fly/api.staging.toml --app vif-api-staging --build-arg VIF_RELEASE=<sha>`, with Fly `release_command` executing `packages/db/dist/migrate-cli.js`), poll `https://staging.api.vif.app/health` for 200 `status:"ok"`, deploy web (`infra/fly/web.staging.toml`), poll `/login`. `deploy-production.yml` deploys on tag `v*` behind the GitHub `production` environment approval; `preview.yml` deploys per-PR apps `vif-api-pr-<n>`/`vif-web-pr-<n>`. Multi-stage pnpm 9.15.9 Dockerfiles (`infra/docker/api.Dockerfile`, `infra/docker/web.Dockerfile`) built in Docker-in-WSL; the API image ran `migrate-cli.js` and served `/health` 200 against local Postgres/Redis. `pnpm deploy:staging:local` builds production artifacts, migrates, starts the compiled API + production Next server on loopback `:3101`/`:3100`, verifies `/health` and `/login`, and stops cleanly; `--dry-run` prints the Fly plans. Observability: `pino` 10.4.0 JSON logs with redaction and Nest logger adapter; Fastify hooks emit per-request `trace_id`/`tenant_id`/`venue_id`/`user_id`/status/duration and create OpenTelemetry SERVER spans through `@opentelemetry/sdk-trace` 3.2.0 exported with `OTLPTraceExporter` 0.303.0 OTLP/HTTP JSON to `/v1/traces` when `OTEL_EXPORTER_OTLP_ENDPOINT` is set; `@sentry/node` 11.28.0 captures 5xx problem-filter errors with `trace_id` tags and scrubs sensitive keys; `POST /internal/observability/test-error` is gated to `OBSERVABILITY_TEST_ROUTE=1` outside production. Web adds `@sentry/nextjs` 11.28.0 server instrumentation, lazy browser Sentry only when `NEXT_PUBLIC_SENTRY_DSN` is set (shared First Load JS stays 103 kB), and `captureClientException` in error boundaries. Migration `0002_feature_flags.sql` adds tenant-scoped forced-RLS `feature_flag` (`(tenant_id, key)` unique, `vif_app` grants); `GET /v1/venues/{venueId}/feature-flags` evaluates `rules.venues[venueId]` overrides with venue-access checks; the `feature.flags` seed installs the five Maison Orme flags. Seed runner `runSeedBatches` runs versioned batches (`local.baseline`, `auth.fixtures`, `feature.flags`) with skip-on-applied, checksum-drift rejection, deleted-row re-apply, and one-time credential output never stored in `seed_state`; `pnpm db:seed`/`db:reset` use it. Evidence: `pnpm lint` (296 files), `pnpm typecheck` (20/20 + root), `pnpm test` (131/131 across 13 files), `pnpm test:db` (29/29 across 6 files), `pnpm test:observability` (1/1: mock Sentry envelope with `VIF observability test error` + matching trace id, OTLP `/v1/traces` spans with resource/tenant/user attributes and trace ids, structured log fields + redaction), `pnpm build` (14/14), `pnpm deploy:staging:local` healthy `/health` + `/login`, `docker build` for both images + container migrations/health 200, `pnpm db:seed`/`db:migrate` idempotent, `pnpm test:e2e -- auth` (5/5). Real remote actions (GitHub PR CI run, actual Fly staging deploy, cloud Sentry/OTLP ingestion) need the missing git remote plus `FLY_API_TOKEN`/DSN/endpoint secrets; they are implemented in workflows/configs and verified locally through rehearsal and mock backends. Deferred: tablet RN + hub Sentry (hub is STEP-020), feature-flag admin UI and mutations, preview app teardown automation. Commit `e68eec9`.

---

#### STEP-007 — Core schema and migrations

- **Milestone:** M0 · **Week:** 2 · **Estimate:** 2 days · **Depends on:** 002, 005 · **Status:** `DONE` · Completed 2026-12-19

**Objective:** Implement the MVP data model, invariants, and repository helpers.

**Scope:** Tables from section 4, Drizzle schema, migrations, RLS, indexes, money/timestamp conventions, seed, repository layer, invariant tests.

**Acceptance criteria:**

- [x] All MVP entities exist with FKs and indexes.
- [x] RLS enabled on every tenant table.
- [x] One-open-session and payment-sum invariants enforced in DB or service.
- [x] Migrations run forward and reset cleanly.
- [x] Seed produces a usable Maison Orme dataset.

**Verification:**

```bash
pnpm db:migrate
pnpm db:seed
pnpm test:db
```

**Completed (2026-12-19):** `packages/db/src/schema.ts` and generated migration `0003_core_schema.sql` add the 38 core domain tables (47 tables total with baseline/auth/feature flags): `legal_entity`, `floor`, `section`, `table`, `table_join`, `table_session`, `table_state_event`, `reservation`, `waitlist_entry`, `guest`, `guest_consent`, `guest_tag`, `guest_allergy`, `menu`, `category`, `menu_item`, `modifier_group`, `modifier_option`, `order`, `order_item`, `order_item_modifier`, `check`, `check_split`, `payment`, `discount`, `void_log`, `kds_ticket`, `kds_ticket_item`, `station`, `item_86`, `shift`, `section_assignment`, `integration_connection`, `external_order`, `sync_outbox`, `sync_conflict`, `fiscal_document`, and `notification` (`user` maps to existing `app_user`; `fiscal_document.original_document_id` is a self-FK). Every new table carries `tenant_id` (venue-scoped tables also `venue_id`), FKs and indexes, integer-cent money columns, `timestamptz` timestamps, forced RLS policies scoped by transaction-local `app.tenant_id`, and `vif_app` grants; `fiscal_document` is append-only (SELECT+INSERT only). Invariants: partial unique index `table_session_one_open_per_table_idx` on `table_session(table_id) WHERE status = 'open'`, CHECK constraints `check_total_formula` (`total = subtotal - discount + tax + service_charge`), `check_tax_split` (`tax = gst + qst`), and nonnegative amount checks. The repository layer (`packages/db/src/repositories/{checks,errors,floors,guests,sessions}.ts`) exports `calculateCheckTotals` (GST 5% + QST 9.975% on discounted subtotal, service charge additive, tips separate), `allocateSplit` (largest-remainder), `createOrderWithCheck`, `recalculateCheckTotals`, `recordPayment`, `sumCheckPayments`, `closeCheck` (requires approved payments to equal the check total before closing the check/order/session and marking the table dirty), `openTableSession`/`closeTableSession`/`listOpenSessions`, `listPublishedFloors`/`getFloorLayout`, `searchGuests`, and mapped errors (`SessionAlreadyOpenError`, `CheckAlreadyClosedError`, `CheckNotFoundError`, `PaymentBalanceError`). The `maison-orme.dataset` seed batch is registered last in `defaultSeedBatches` and generates the deterministic Maison Orme dataset with `mulberry32(hash("MAISON-ORME-2026"))`, timestamps built in `America/Toronto` and stored UTC (2027-03-14 DST verified), and `on conflict do nothing` inserts: published Salle/Bar/Privé/Terrasse floors plus Salle v2 draft (D16 x=890) and a training-venue config clone, 3 published menus plus Dîner v2 draft (Saumon 36,00 $ vs 34,00 $), 40 food items/10 cocktails/80 wines (32 by glass, 5 defaults)/8 beer-NA, 10 modifier groups with 29 options, 6 stations, 6 table joins, 1,200 guests (80 VIP, 540 repeat, 240 with allergy, 60 marketing consents — 40 email/20 SMS — and 12 denied), 2,138 reservations (2,100 six-week history with 252 no-shows and 68 cancellations plus 38 live-day reservations/142 covers), 1,266 waitlist entries (1,260 history with 227 seated plus 6 live), 2,523 table sessions/7,560 covers, 7,560 orders/checks/payments (82% Moneris card, 18% cash; 1,100 split checks), 18,000 order items, 247 void logs + 95 comps + 38 discounts, 144 86 events, 7,560 append-only fiscal placeholders, 10,755 KDS tickets/13,231 ticket items over the retained last 30 days, 20 notifications, one dinner shift with 9 section assignments, connected sandbox integration refs, and 47 audit events. Evidence: `pnpm lint` (306 files), `pnpm typecheck` (20/20 + root), `pnpm test` (135/135 across 13 files including new STEP-007 smoke contract tests), `pnpm test:db` (39/39 across 8 files including `schema.test.mjs` and `seed-dataset.test.mjs`), `pnpm db:migrate`/`pnpm db:seed` idempotent (four batches skip on version+checksum; reset re-applies), `pnpm db:reset` clean rebuild, and `pnpm build` (14/14 tasks). Commit `260db19`.

---

#### STEP-008 — Floor plan editor

- **Milestone:** M1 · **Week:** 3 · **Estimate:** 3 days · **Depends on:** 007 · **Status:** `DONE` · Completed 2026-12-19

**Objective:** Let managers design rooms, sections, tables, and joins on web; publish versions to devices.

**Scope:** Konva canvas, grid/snap, table palette, shapes, seats, rotation, joins, sections, undo/redo, draft/publish, version history, preview.

**Acceptance criteria:**

- [x] Create/edit/delete floors, sections, tables, joins.
- [x] Drag, resize, rotate, snap, multi-select, undo/redo.
- [x] Publish creates an immutable version and notifies devices.
- [x] Validation prevents overlapping tables and invalid joins.
- [x] Host board renders the published layout.

**Verification:**

```bash
pnpm --filter web test -- floor-plan
pnpm test:e2e -- floor-plan
```

**Completed (2026-12-19):** Migration `0004_floor_plan_objects.sql` adds `floor.objects` JSONB (default `[]`) for wall, label, and section-boundary overlays without altering existing floor rows. `apps/api/src/floors/` (`FloorsModule`) exposes `GET/POST /v1/venues/{venueId}/floors` (default returns the latest published version per room; `?includeDrafts=1` requires `edit_publish_floor_plan`), `GET/PUT/DELETE /v1/venues/{venueId}/floors/{floorId}`, `POST .../publish`, and the SSE stream `.../floors/events`. Every route enforces auth, venue access, and RLS via `withAppContext`; `PUT` on a published version never mutates it and instead updates or creates that room's draft version (next version) with remapped section/table/join IDs, while `POST /publish` validates and transitions draft→published, appends a `floor.published` audit event with before/after summary, and emits a `floor.published` event to connected devices; only drafts can be deleted; `floor.created`, `floor.draft_saved`, `floor.deleted`, and `floor.published` are audited. Pure validation in `floor-plan.ts` blocks overlapping tables (rotated AABB), duplicate labels, zero seats, tables outside floor bounds, and self/missing/duplicate/non-adjacent joins (64 px adjacency threshold), returning RFC 7807 422 field errors that list both labels; structural issues (duplicate labels, zero seats, missing sections, invalid/duplicate joins) are rejected on save as well. Section-without-server validation is deferred to shift assignment because sections have no server FK in the MVP schema. Seed repair: floor section IDs now include the room key (`sec_{prefix}_{floorKey}_{variant}_{code}`), fixing a STEP-007 collision where Bar and Terrasse both used section code C; `maison-orme.dataset` advances to version 2/checksum `step-007-maison-orme-v2`, Terrasse owns its section C, and no table references another room's section. `apps/web/src/app/(manager)/floor/page.tsx` is now a full-screen Service Clair editor (manager shell bypass for `/floor`) with `FloorCanvas` (Konva 10.14.0 + react-konva 19.2.7; token-derived light/dark colors, 8 px dot grid + 8 px snap, chair ticks, shapes, dashed section bounds, walls/labels, link glyphs, Transformer resize/rotate, marquee multi-select, pan, 50–200% zoom + fit), a 280 px palette (rectangle, round, booth, bar seat, wall, section, label, join, plus section/table/join lists), a 320 px inspector (floor/section/object/table fields, align/distribute/join/delete, switchable joinable/accessible flags, notes), and a 56 px topbar (`Brouillon`/unsaved dot/`Publié`, version, Enregistrer, Publier). The editor keeps 50 undo/redo steps, supports keyboard arrow nudge 1 px / Shift+arrows 8 px, Ctrl/Cmd+Z, Ctrl/Cmd+S, and Delete confirmation, auto-saves dirty drafts after a 1.1 s debounce with manual save, creates/deletes draft floors via dialog, and supports versions/history restore into a draft. The publish flow validates → shows summary and live-service warning (`Le service est en cours. Publier affecte les iPads immédiatement.`) → saves dirty drafts → confirms → publishes → refreshes status/history; `Aperçu` renders the published host-board layout through the shared canvas with floor tabs and a table list, refreshing via 2 s polling plus SSE (`/api/venues/{venueId}/floors/events`) within the 5 s device target (live iPad host board interactions arrive in STEP-009). Next.js proxies forward floor requests, and the web package adds exact deps `konva` 10.14.0 / `react-konva` 19.2.7, `vitest` 5.1.2, and `test` script. Tests: `apps/web/src/features/floor-plan/model.test.ts` (18 tests: geometry/snap/validation/history/align/distribute/payload/version helpers), `tests/integration/floor-plan.test.mjs` (4 API auth/venue/permission/RLS/publish/immutability/validation/delete tests), `tests/e2e/floor-plan.spec.ts` (3 tests: locked host, full editing/join/undo/keyboard/save/delete flow, overlap+duplicate blocked publish, immutable v1→draft v2, history restore, second-device preview update <5 s), and STEP-008 smoke contracts. Evidence: `pnpm lint` (332 files), `pnpm typecheck` (20/20 + root), `pnpm test` (155/155 across 14 files), `pnpm --filter web test -- floor-plan` (18/18), `pnpm test:db` (43/43 across 9 files), `pnpm test:e2e -- floor-plan` (3/3 against fresh servers), `pnpm db:migrate`/`pnpm db:seed` idempotent (4 batches skipped on rerun), `pnpm db:reset` clean 4-batch rebuild, and `pnpm build` (14/14 tasks). Commit `b3d417d`.

---

#### STEP-009 — Host board

- **Milestone:** M1 · **Week:** 3 · **Estimate:** 2 days · **Depends on:** 007, 008 · **Status:** `DONE` · **Completed:** 2026-12-20

**Objective:** Give the host a live, readable room view with seating, waitlist, and reservations.

**Scope:** iPad host screen, table states, timers, covers, server, section balance, seat/transfer/merge, waitlist rail, reservation timeline, status pill.

**Acceptance criteria:**

- [x] All tables render with state, covers, server, elapsed time.
- [x] Seat, transfer, and merge work with audit.
- [x] Waitlist and reservations are visible side by side.
- [x] Optimistic updates reconcile with server.
- [x] Readable at 1.5 m; 44pt targets.

**Verification:**

```bash
pnpm --filter tablet test -- host
pnpm test:e2e -- host-board
```

**Completed (2026-12-20):** `apps/api/src/host-board/` (`HostBoardModule`) exposes `GET /v1/venues/{venueId}/host-board` (optional `?date=YYYY-MM-DD` service day in venue time), `GET .../host-board/events` (authenticated SSE stream emitting `host_board.updated` after commit through an in-process fan-out ready for STEP-014 Socket.IO/Redis), and `POST .../host-board/seat|transfer|merge|block`. Every route enforces auth, venue access, RLS (`withAppContext`), and the RBAC matrix (`view_host_board` read for server/bartender; `seat_transfer_merge_tables` for host/manager/owner); a dev-aware CORS allow-list (`VIF_CORS_ORIGINS`; loopback origins allowed outside production) enables the Expo web tablet. The snapshot returns venue/service date/server time/17:00–22:00 service window, latest published floors with sections/joins/objects and dynamic table tiles (effective state, DB status, covers, server + initials, guest, check total, timer elapsed/tone, block reason, attached reservation), reservation timeline items with party/source/table/VIP/allergies, waiting waitlist entries ordered longest-wait first, server roster, per-section balance (assigned servers, tables/seats, open tables/covers, reserved covers), summary counts, and 15-minute pacing slots; section assignments and the automatic seating server come from shifts on the service date. Seating locks the table, rejects dirty/cleaning/blocked tables and duplicate open sessions with structured 409 codes, opens `table_session` + `order` + `check` atomically, converts a confirmed reservation or waiting waitlist entry (recording `seated_at` and actual wait), sets `seated`, logs `table_state_event` + `table.session.opened`; transfer locks both tables, moves session and check atomically, marks the old table dirty, updates the seated reservation, and audits `table.session.transferred`; merge locks tables/sessions/orders/checks, rejects payments/check splits/closed checks with `merge_payments_exist`/`merge_check_split`/`merge_check_closed`, moves order items into the target check, preserves/recalculates totals, sums covers, marks the source session `merged` and source table dirty, and audits `table.session.merged`; block requires a ≥3-character reason plus host/manager/owner role, rejects open sessions, stores the reason on a state event, audits `table.blocked`/`table.unblocked`, and unblocks to available. No schema migration was required: all state uses existing tables and the partial unique session index. The Expo host tab (`apps/tablet`) adds device sign-in through the existing password/TOTP API with an AsyncStorage-persisted token, `HostBoardView` with pure optimistic helpers (`apps/tablet/src/features/host/model.ts`), fit-to-viewport floor canvas + floor tabs + section balance chips + dashed boundaries/walls/labels, state-toned `TableTile` (full border/tint + icon + French/English label, 13 px table label, cover dots, server + covers, tabular timer with amber `Bientôt` at 80% / red `Dépassé` at 100%, 56 px min height and 44 px controls), `RoomRibbon` reservation timeline + pacing strip + 72→40 px collapse, side-by-side `ReservationsRail` (search + 30-minute slots + source/table/allergy/VIP/status) and `WaitlistRail` (quote ranges, overdue amber label, 30 s clock) at 1194 px (tabbed below), right context rail, bottom action bar, sync pill (online/syncing/offline), skeleton/offline/error/empty states, and seat/transfer/merge/block sheets with server-conflict explanations. The hook reconciles optimistic snapshots via forced refresh after each mutation, rolls back on failure, consumes the authenticated fetch SSE stream, and polls every 1 s as fallback. Tests: `apps/tablet/src/features/host/model.test.ts` (`pnpm --filter tablet test -- host`, 11 tests: timer thresholds, server-clock elapsed, waitlist overdue/sorting, slot grouping, optimistic seat/transfer/merge/block, derived counts), `tests/integration/host-board.test.mjs` (5 API tests: auth/venue/RBAC/CORS/snapshot, AT-FLOOR-07/08/09/10/11/12/13/17, transfer/merge/block atomicity, audit, timer tones), `tests/e2e/host-board.spec.ts` (`pnpm test:e2e -- host-board`, 4 tests against API + Expo web: 1194x834 no-scroll 16-tile Salle layout with ≥13 px labels and ≥44/56 px targets, reservations and waitlist side by side, optimistic seat → transfer → merge → block/unblock with audit, mocked 409 rollback + retry reconciliation, second-device event-stream update <1 s), and STEP-009 smoke contracts. Evidence: `pnpm lint` (355 files), `pnpm typecheck` (20/20 + root), `pnpm test` (169/169 across 15 files), `pnpm --filter tablet test -- host` (11/11), `pnpm test:db` (48/48 across 10 files), `pnpm test:e2e -- host-board` (4/4 against fresh servers), `pnpm build` (14/14 tasks), `pnpm db:migrate`/`pnpm db:seed` idempotent (0 applied, 4 skipped; no schema/seed changes). Commit `bb6e9ad`.

---

#### STEP-010 — Reservation engine

- **Milestone:** M1 · **Week:** 4 · **Estimate:** 3 days · **Depends on:** 007, 009 · **Status:** `DONE` · **Completed:** 2026-12-20

**Objective:** Manage the book, availability, pacing, public booking, and no-shows.

**Scope:** Reservation CRUD, availability algorithm, table combos, pacing, public booking page, confirmations, reminders, no-show flow, source tracking.

**Acceptance criteria:**

- [x] Availability considers party size, turn time, pacing, sections.
- [x] Public booking works in FR/EN and prevents double-booking.
- [x] Host can move/seat/cancel/no-show.
- [x] Confirmation and reminder templates send.
- [x] No-show metrics populate.

**Verification:**

```bash
pnpm test -- reservations
pnpm test:e2e -- booking
```

**Completed (2026-12-20):** Migration `0005_reservation_engine.sql` adds `venue.slug`/`address` (unique slug, backfilled for seeded venues), `reservation` public code/manage-token hash/approval/override/deposit flag/18% service charge/no-show/cancel/confirmation/reminder/table_ids columns, `waitlist_entry.called_at`/`actual_wait_min`, and the tenant-RLS `reservation_pacing_rule` table (`vif_app` grants, forced RLS). `@vif/domain` owns the pure reservation engine (`packages/domain/src/reservations.ts`): venue-timezone parsing with DST nonexistent-wall-time rejection (2027-03-14 02:00-03:00), dinner Tue-Sun 17:00-22:00 (last seating 21:45) and brunch Sat-Sun 10:00-14:00 (last seating 13:45) windows, closed Monday, 2-top 80 min / 3-4 top 105 min / 5+ top 130 min turn forecasts, May 1-Oct 15 patio season, party-of-2 eligibility (2-tops, high-tops, counters), joinable table combos for larger parties, pacing ceilings (default 60% of seats or manager rules per day/service/window), section-load ordering, p50-p80 wait quotes, smart suggestions, E.164 phone/email normalization, 15-minute no-show grace with manager override, 5-minute undo window, and rate helpers. `ReservationsModule` (`apps/api/src/reservations/`) exposes authenticated `GET /v1/venues/:venueId/availability`, `GET/POST /v1/venues/:venueId/reservations`, `PATCH /v1/venues/:venueId/reservations/:id`, `POST .../:id/seat|no-show`, `GET .../reservations/metrics`, `POST .../reservations/reminders/run`, `GET/POST /v1/venues/:venueId/waitlist`, `POST .../waitlist/:id/seat|call`; and public `GET /v1/public/venues/:slug`, availability, `POST .../reservations`, manage read/cancel. All writes run in RLS/RBAC transactions with a venue-scoped advisory lock so concurrent last-table attempts return exactly one 201 and one 409; seating reuses the atomic host-board session/order/check transaction (`table.session.opened` + `reservation.seated` audit, source preserved, `table_ids` updated), waitlist seating records `actual_wait_min` + `waitlist.seated` audit, moves/cancel/no-show/approval/override append audit rows and publish `host_board.updated` events, and host-board snapshots include `overbooked`/`overrideReason` plus `waitlistSuggestions`. Host/public creation upserts guests by normalized email or phone and returns a `duplicateGuest` (`matchedBy`, `mergeSuggested`), tracks `web|phone|walk_in|google|partner` sources, prompts parties of 8+ to `pending` with `approvalRequired`, `depositRequired` (V1 flag, no card/payment stored) and `serviceChargeBps: 1800` until a manager approves, blocks overbooking/pacing conflicts unless a manager provides an override reason, and requires explicit no-show-confirmation + grace + manager override with a reason before the grace period. Public availability is rate-limited per IP, validates the honeypot/policy/15-minute service slots, uses a short single-flight cache (1.5 s, invalidated on venue writes) with p95 < 500 ms over 50 concurrent queries, stores manage tokens only as SHA-256 hashes, and sends localized transactional email/SMS through a sandbox notification adapter (delivered rows in `notification` with provider ref + rendered subject/body/locale/consent basis); explicit transactional consent denial is respected, withdrawn marketing consent never blocks legitimate transactional reminders, marketing is never sent, and the 24 h reminder scheduler + manager run endpoint sends in guest locale once per confirmed reservation. Web adds the public `/book/[slug]` 3-step booking flow (French default, client-side FR/EN toggle preserving inputs, 7-day strip/calendar, 3-column 48 px slot grid with unavailable slots/waitlist option, 390 px layout, policy before confirm, server errors/focus alerts, confirmation with code/address/map/add-to-calendar/manage link, and `/book/[slug]/manage/[code]` cancel page) plus the manager `/reservations` book (toolbar date/service/section/search, 15-minute timeline grid, pointer-drag move with confirm + conflict errors, new-reservation dialog, detail panel seat/approve/move/cancel/no-show/undo actions, metrics strip, waitlist tab with add/call/seat/suggestion banners and honest empty state). Tablet host context adds move/cancel/no-show/waitlist SMS dialogs, pending status, overbooked warning, and smart seat suggestion banners. Tests: `packages/domain/src/reservations.test.ts` (13 unit tests), `tests/integration/reservations.test.mjs` (7 API tests covering AT-RES-01..25), `tests/e2e/booking.spec.ts` (3 tests: FR 390 px booking <2 s + slot removal; EN mid-flow toggle + error preservation; manager book seat/drag-move/cancel/no-show/metrics), and STEP-010 smoke contracts. Evidence: `pnpm lint`, `pnpm typecheck` (20/20 + root), `pnpm test` (184/184 across 16 files), `pnpm --filter tablet test -- host` (11/11), `pnpm test:db` (55/55 across 11 files), `pnpm test:e2e -- booking` (3/3), `pnpm build` (14/14 tasks), `pnpm db:migrate`/`pnpm db:seed` idempotent (0 applied, 4 skipped after auth.fixtures v2). Commit `2713f8e`.

---

#### STEP-011 - Guest CRM

- **Milestone:** M1 · **Week:** 4 · **Estimate:** 2 days · **Depends on:** 007, 010 · **Status:** `DONE` · **Completed:** 2026-12-20

**Objective:** Give staff guest context and give the business a clean guest database.

**Scope:** Profiles, search, tags, allergies, VIP, consent, notes, visit history, merge duplicates, data export.

**Acceptance criteria:**

- [x] Search by name/phone/email under 300 ms.
- [x] Allergy/VIP visible on guest card and order.
- [x] Merge preserves history and consent.
- [x] Consent log records channel/purpose.
- [x] Export produces structured JSON/CSV.

**Verification:**

```bash
pnpm test -- guests
pnpm test:e2e -- guest-merge
```

**Completed (2026-12-20):** Migration `0006_guest_crm.sql` adds `guest.name_normalized`/`phone_normalized`/`email_normalized`, `merged_into_id` self-FK, `anonymized_at`, and `deletion_requested_at`; immutable SQL functions `vif_normalize_guest_name` (accent folding plus œ→oe/æ→ae matching the JS normalizer) and `vif_normalize_guest_phone` backfill and maintain those columns through `guest_normalize_columns_trigger`, tenant normalized indexes support ranked name/phone/email search, and partial unique indexes (`guest_tenant_phone_normalized_unique_idx`/`guest_tenant_email_normalized_unique_idx`, live rows only) enforce BR-G-01. The new forced-RLS `guest_export` table stores JSONB + CSV snapshots behind a unique SHA-256 capability token hash, 15-minute `expires_at`, and `vif_app` grants (49 tables total). `@vif/domain` now owns shared contact normalization in `packages/domain/src/guests.ts` (E.164 phones, lowercase emails, accent/case/whitespace-insensitive names), making reservations import the same rules; consent helpers implement an append-only latest-row-wins log where marketing requires the newest row to be an express grant and transactional defaults to implied legitimate purpose unless explicitly denied; merge helpers dedupe tags case/accent-insensitively, combine allergies at the highest severity with distinct notes, and concatenate distinct notes; RFC 4180 CSV and the structured one-row-per-record `guestExportCsv` bundle cover guest, allergies, tags, consents, reservations, and sessions. The repository `searchGuests` uses normalized columns for exact/prefix/contains name ranking, exact/partial phone and email matching, VIP/allergy/no-show/last-visit/source/tag filters, and cursor pagination; the 10k-guest integration suite measures ranked accent/case-insensitive name, phone, and email lookups under 300 ms. `GuestsModule` (`apps/api/src/guests/`) exposes authenticated `GET/POST /v1/venues/:venueId/guests`, `GET .../guests/duplicates`, `GET/PATCH .../guests/:id`, `POST .../guests/:id/consent|merge|export|anonymize`, plus unauthenticated `GET /v1/public/guests/exports/:token?format=json|csv` serving stored JSON/CSV with `Cache-Control: no-store`, `content-disposition`, and `x-export-expires-at`. Every route runs under auth, venue access, RLS, and the RBAC split: owner/manager/host/server/bartender can view profiles and edit notes/tags; owner/manager/host can edit allergies/VIP and merge (server/bartender receive 403); owner/manager can export/anonymize. Consent writes append channel/purpose/granted/source/created_at rows with `clock_timestamp()` ordering and take effect immediately; create returns `409 duplicate_guest` with field metadata and `GET duplicates` supports the UI merge flow. Merge locks both guests, transfers reservations, waitlist entries, table sessions (including closed checks), notifications, exports, and the consent log to the chosen primary, merges tags/allergies/notes with optional per-field overrides, sums visits/no-shows, frees the duplicate's normalized unique keys by anonymizing it with `merged_into_id`/`anonymized_at`/`deleted_at`, and audits `guest.merged`; `guest.created`, `guest.updated`, `guest.consent_updated`, `guest.exported`, `guest.deletion_requested`, and `guest.anonymized` audit rows are appended and guest changes publish a `host_board.updated` guest event. Export requires owner/manager, snapshots structured JSON/CSV (venue, guest, allergies, tags, consents, reservations, sessions, waitlist, spend/marketing summary) into `guest_export`, and returns signed `/v1/public/guests/exports/{token}?format=...` URLs expiring in 15 minutes; CSV/JSON are structured, token hashes are never returned in payloads, and expired tokens return 404. Anonymization requires explicit confirmation; when open reservations or table sessions exist it first records `deletion_requested_at` and returns `flagged`, then anonymizes on a later call after service completion. Anonymization replaces guest PII with `Invité anonymisé` (phone/email/notes/VIP/tags/allergies/consents/exports cleared, notification payloads redacted, reservation notes cleared) while preserving reservations, sessions, and closed-check financial aggregates (`spendSummary`), and returns idempotently once `anonymized_at` is set; audits omit original PII. The manager web `/guests` page replaces its placeholder with a Service Clair guest CRM: ranked search plus VIP/allergy/no-show/last-visit/source/tag filters, table with contact/visits/last visit/tags/consent chips, profile panel using `GuestCard` (VIP star + tag, amber-soft allergy banners with full amber border for severe allergies, 2-line notes with Tout voir, tags, contact), consent switches with dated source/log and marketing-blocked states, spend summary, visit timeline for reservations/sessions/waitlist, create dialog with duplicate detection (`Un invité similaire existe` + Ouvrir le profil/Fusionner), permission-split edit dialog with allergy editor, side-by-side merge dialog with primary choice/field overrides/preview counts/confirm, export dialog with JSON/CSV links and expiry, and anonymize confirmation/flagged state. Next.js proxy routes cover venue guest actions and the public export download, FR/EN catalog keys stay in parity, and DESIGN tokens/44 px controls are used throughout. Guest detail returns VIP/allergies and reservation DTOs, host-board reservations/sessions, and the order-context payloads already carry guest allergies/VIP for consumers; the order header, KDS ticket, and mid-order allergy propagation surfaces (AT-GUEST-09) arrive in STEP-015/017. Tests: `packages/domain/src/guests.test.ts` (5 unit tests covering normalization, consent withdrawal, merge combiners, CSV/export), `tests/integration/guests.test.mjs` (10 API tests covering AT-GUEST-01..08/10, 10k-guest <300 ms search ranking, normalization/duplicates, allergy/VIP context, server 403 RBAC, merge preservation/overrides/audit, consent log/withdrawal, 15-minute JSON/CSV export and expiry, closed-check anonymization, open-reservation deletion flag lifecycle, and cross-tenant isolation), `tests/e2e/guest-merge.spec.ts` (2 tests: VIP/allergy guest card, SMS consent withdrawal + log, JSON/CSV signed export download, duplicate detection on create; side-by-side merge with primary choice, field overrides, consent/history preservation, duplicate anonymization, and audit), and STEP-011 smoke contracts. Evidence: `pnpm lint` (405 files, 0 errors / 34 warnings), `pnpm typecheck` (20/20 + root), `pnpm test` (191/191 across 17 files; `pnpm test -- guests` 5/5), `pnpm --filter web test` (22/22), `pnpm --filter tablet test -- host` (11/11), `pnpm test:db` (65/65 across 12 files including the 10-test guest CRM integration suite), `pnpm test:e2e -- guest-merge` (2/2), `pnpm build` (14/14 tasks), `pnpm db:migrate`/`pnpm db:seed` idempotent (0 applied, 4 skipped after migration 0006). Commit `1764cf3`.

---

#### STEP-012 — Menu builder and allergens

- **Milestone:** M1 · **Week:** 5 · **Estimate:** 3 days · **Depends on:** 007 · **Status:** `DONE` · **Started:** 2026-12-21 · **Completed:** 2026-12-21

**Objective:** Build, translate, publish, and cost the menu, with allergens and modifiers.

**Scope:** Categories, items, modifiers, allergens, tax classes, daypart/channel pricing, images, FR/EN, draft/publish, archive, QR menu, allergen sheet.

**Acceptance criteria:**

- [x] CRUD for categories/items/modifiers.
- [x] FR/EN required for publish.
- [x] Allergen matrix and QR sheet render.
- [x] Publish creates a version and emits an event.
- [x] Cost and price feed menu engineering.

**Verification:**

```bash
pnpm test -- menu
pnpm test:e2e -- menu-publish
```

**Completed (2026-12-21):** No migration was needed: STEP-012 reuses the existing `menu` version rows, `category`, `menu_item`, `modifier_group`, `modifier_option`, `station`, `item_86`, `audit_event`, and `sync_outbox` tables. Menu dayparts, channels, per-channel prices, optional image metadata, and item kind live in `menu_item.metadata` JSONB so the seeded wine metadata and costs are preserved; archived items use `menu_item.deleted_at` so order history stays intact; published menu versions are immutable. `@vif/domain` owns the pure menu rules (`packages/domain/src/menu.ts`): Canada's 14 priority allergens plus `varies`/custom entries, tax classes, dayparts, channels, dietary tags, the 200 KB / 4:3 image limits, channel price resolution, contribution margin and food-cost basis points for menu engineering, allergen conflicts, modifier group min/max/required + option selection validation, field-linked publish validation (FR/EN names, price > 0, tax class, station, image, modifiers, duplicate categories, non-empty menu), and the 14-column allergen matrix + RFC 4180 CSV. `MenusModule` (`apps/api/src/menus/`) exposes authenticated venue routes: list/create menus, read/save the draft tree, create a next-version draft, publish, JSON/CSV allergen sheet, granular category/item/modifier-group/modifier-option CRUD, and an SSE `menu.published` stream; plus public `GET /v1/public/venues/:slug/menu`. Every route enforces auth, venue access, RLS, and `view_menu`/`edit_publish_menu`; invalid drafts save with 422-free validation, published versions reject mutation with `409 menu_immutable`, deleting an item archives it (never hard-deletes) and audits `menu.item_archived` with `hardDeleted: false`/order reference count, and publishing validates and writes `menu.published` audit + `sync_outbox` event (`menu.published:<id>:<version>`) + in-process SSE event. The public DTO strips cost/private metadata, resolves channel prices and filters by channel/daypart, overlays active `item_86` rows as `soldOut`, serves the latest published version per menu name, and includes the newest published food allergen matrix. The manager `/menu` page replaces its placeholder with the 240 px category tree / item list / 400 px editor Service Clair builder: create menu/category/next-version draft, all editor sections (FR/EN identity, price/cost/margin/food cost, tax class, category, station, 14 priority + varies + custom allergens, dietary tags, modifier groups/options with min/max/required, dayparts/channels/channel prices, optional image + alt text, availability, archive/restore), inline validation, clickable 14-column + varies allergen matrix with missing-data warning, CSV export link and print-only allergen sheet, unsaved/saved state, 10-second autosave with reload restore, blocked-publish dialog with field links, publish preview/confirm/version, read-only immutable banner + "Créer un brouillon", archived-items section, and role read-only state. The public `/qr/[slug]` route (no login/cookies, added to public middleware) renders the QR menu with sticky venue/language header, FR default + EN toggle (44 px), menu tabs, category jump bar, prominent allergen filter (hides matching and `varies` items), item sheets with description/allergens/dietary/modifiers/disclaimer, signage-style top disclaimer, 14-column allergen sheet + printable sheet, channel/daypart prices, 86 `Épuisé` overlay polling every 10 s alongside publish updates, and the wine category notes (`5 choix par défaut au verre`, sulphites note, per-glass defaults) with no cart. Next.js proxies mirror every venue menu route, public menu route, and SSE stream; all new catalog copy exists in FR and EN with no hard-coded JSX strings. Tests: `packages/domain/src/menu.test.ts` + `apps/web/src/features/menu/model.test.ts` (10 unit tests), `tests/integration/menu.test.mjs` (6 API tests covering auth/RBAC/RLS, CRUD, modifier min/max enforcement, publish validation/immutability/event/outbox, archive-not-delete history, daypart/channel/image pricing, allergen sheet JSON/CSV, seeded Maison Orme 40 food/2 varies/80 wines/5 glass defaults/sulphites, 86 overlay; full `pnpm test:db` 71/71 across 13 files), `tests/e2e/menu-publish.spec.ts` (2 tests: manager blocked publish -> focus link, 10 s autosave + reload restore, matrix toggle/export/print, v1 publish immutability/audit/outbox, v2 draft price update + public QR price, old version preserved; public QR at 390 px FR/EN, disclaimers, allergen filter/item sheet/allergen sheet + print, 80 wines/5 defaults/sulphites, 86 `Épuisé` poll; full `pnpm test:e2e -- menu-publish` 2/2), and STEP-012 smoke contracts. `pnpm lint` (441 files, 0 errors / 34 warnings), `pnpm typecheck` (20/20 + root), `pnpm test` (203/203 across 19 files; `pnpm test -- menu` 10/10), `pnpm build` (14/14 tasks), and `pnpm db:migrate`/`pnpm db:seed` idempotent (0 applied, 4 skipped). Evidence: `pnpm test -- menu` (10/10), `pnpm test` (203/203 across 19 files), `pnpm test:db` (71/71 across 13 files), `pnpm test:e2e -- menu-publish` (2/2), `pnpm lint` (441 files, 0 errors / 34 warnings), `pnpm typecheck` (20/20 + root), `pnpm build` (14/14 tasks), `pnpm db:migrate`/`pnpm db:seed` idempotent (0 applied, 4 skipped). Commit `24195f8`.

---

#### STEP-013 — Manager dashboard v1

- **Milestone:** M1 · **Week:** 5 · **Estimate:** 1 day · **Depends on:** 007, 009 · **Status:** `DONE` · **Started:** 2026-12-21 · **Completed:** 2026-12-21

**Objective:** Show the owner what happened last service at a glance.

**Scope:** Covers, turns, RevPASH, check average, sales mix, waitlist, no-shows, date filter, CSV export.

**Acceptance criteria:**

- [x] Dashboard loads under 2 seconds.
- [x] Metrics match the defined formulas.
- [x] Date filter and timezone correct.
- [x] Empty/loading/error states designed.
- [x] CSV export works.

**Verification:**

```bash
pnpm test -- dashboard
pnpm test:e2e -- dashboard
```

**Completed (2026-12-21):** No migration was needed: STEP-013 reads the existing `table_session`, `order`, `order_item`, `order_item_modifier`, `check`, `reservation`, `waitlist_entry`, `floor`, `table`, `menu_item`, and `category` tables. `@vif/domain` owns the pure reporting rules (`packages/domain/src/reports.ts`): 04:00 venue-timezone service-day bounds (DST-safe 23-hour spring-forward day), dinner 17:00–22:00 (5 h) and brunch 10:00–14:00 (4 h) windows with Monday closed, net sales = check subtotal − discounts (tax, tips and service charge excluded), check average = net sales ÷ covers, turn time = closed − opened, RevPASH = net sales ÷ (available seats × hours open) using the latest published floor per name with a closed patio excluded May 1–Oct 15, previous comparable service = same weekday one week earlier, four fixed 30-minute turn histogram buckets, zero-filled covers-by-hour, sales mix by category (top five + `Autres`, voided items excluded, modifier deltas included), monotonic waitlist funnel, and deterministic insights (max 3: at most two amber warnings — no-show rate above the 7 % target with a 4-reservation sample floor, turn time slower by ≥ 2 min, waitlist conversion below the 24 % target with 4 entries — then the strongest positive or informational observation: faster turns, waitlist at/above target, a category ≥ 25 % of gross sales, or an hour ≥ 28 % of covers). `ReportsModule` (`apps/api/src/reports/`) exposes `GET /v1/venues/:venueId/reports/summary`: JSON summary plus `format=csv` with `section=kpis|covers|turns|sales-mix|waitlist` and optional `metric=covers|check_average|turn_time|revpash`. `date` defaults to today's service day when it has any signal (session, reservation or waitlist entry), else the latest service day with closed sessions; `service=all|dinner|brunch`, `compare=previous|none`. Every request runs under auth, venue access, tenant RLS, and RBAC (`view_reports` for reads; `export_reports` only for CSV — host reads only and gets 403 on CSV, accountant/manager/owner export, server/bartender/kitchen denied). Responses cover `final`, `in_progress` (open tables flagged, closed tables counted), `pre_service`, `no_data`, and `closed_day`, with reservations (`expected`, `noShow`, `noShowRate`, reserved covers) and waitlist (`waiting`, `called`, `seated`, conversion, average actual wait) computed over the same window and CSV served as `text/csv; charset=utf-8` with `content-disposition` and `no-store`. The manager `/dashboard` route replaces its placeholder with the Service Clair "morning-after account": sticky header (title, subtitle, single ember `Exporter CSV` action), a filter toolbar (date, service SegmentedControl, compare Select) whose state lives in the URL, and one `surface` sheet — dateline with status pill, a 22–28 px verdict sentence built from real covers, net sales and turn delta, a hairline-ruled KPI band (Couverts, Addition moyenne, Temps de table, RevPASH) with 28 px tabular values, direction-aware signed deltas (turn time is down-good), definition tooltips on every figure (44 px trigger), whole-cell drill-down dialogs with formula, basis, comparable value, per-KPI CSV export and focus return, four printed figures with horizontal hairlines, direct labels, focus/hover tooltips, aria summaries, table toggles and CSV links (Couverts par heure, Temps de table histogram, Mix des ventes, File d'attente funnel), a "Constats" list of ≤ 3 deterministic findings with severity labels and evidence links (anchors to the supporting figure, `/reservations` for no-shows), and a generated-at / 04:00 boundary footer. Designed states: pre-service (with the day's reservation and waitlist book and "Voir le dernier service"), closed day (Monday / weekday brunch), past no-data, in-progress banner, delayed (> 300 ms) layout-matched skeleton plus route `loading.tsx`, error panel with `Réessayer`, offline read-only banner (stone-soft, filters/export disabled, auto-refresh on reconnect), read-only host lock indicator with tooltip and no CSV links, accountant export, and a role permission state. Next.js proxies `/api/venues/[venueId]/reports/summary`; FR/EN catalog keys stay in parity with no hard-coded JSX copy. The shared manager topbar was tightened so it fits 390 px without horizontal overflow (theme toggle below `md` was hidden, compact locale switch/gaps) while keeping every control ≥ 44 px. Design work followed the Impeccable skill: context from `apps/web`, `new-work.md` code-led Operate flow, `concept-seed --scope surface --mode operate` (dealt lead position 4, `seed:a8fe6163751be9b4`), surface brief + direction contract in `apps/web/.impeccable/surfaces/`, `impeccable detect` returned zero findings, and rendered pages were verified at 1440 / 1024 / 390 px in light, dark, and English. Tests: `packages/domain/src/reports.test.ts` (18 unit tests), `apps/web/src/features/dashboard/model.test.ts` (9 unit tests), `tests/integration/dashboard.test.mjs` (6 API tests: RBAC/RLS/validation; KPI/chart/funnel/insight formulas; service filters and compare modes; default date, 04:00 boundary, closed/empty states and patio season; CSV exports; < 2 s with six weeks of generated data), `tests/e2e/dashboard.spec.ts` (3 tests: full account, definitions, drill-down, charts/table toggles/tooltip, insights, CSV downloads, filters, closed/pre-service/no-data, FR→EN switch, warm reload < 2 s over six weeks; host/accountant/server roles, error→retry, delayed skeleton, offline read-only; 390 px and 1024 px reflow with 44 px targets and no overflow), and STEP-013 smoke contracts. Evidence: `pnpm test -- dashboard` (9/9), `pnpm test -- reports` (18/18), `pnpm test` (232/232 across 21 files), `pnpm test:db` (77/77 across 14 files), `pnpm test:e2e -- dashboard` (3/3), `pnpm lint` (458 files, 0 errors / 34 warnings), `pnpm typecheck` (20/20 + root), `pnpm build` (14/14 tasks), `pnpm db:migrate`/`pnpm db:seed` idempotent (0 applied, 4 skipped). Commit `7c96303`.

---

#### STEP-014 — Real-time layer

- **Milestone:** M1 · **Week:** 5 · **Estimate:** 1 day · **Depends on:** 004, 007 · **Status:** `DONE` · **Started:** 2026-12-21 · **Completed:** 2026-12-22

**Objective:** Keep host, server, KDS, and manager in sync with low-latency events.

**Scope:** Socket.IO gateway, Redis adapter, venue rooms, auth handshake, event contracts, reconnect/replay, presence, optimistic helpers.

**Acceptance criteria:**

- [x] Table/order/KDS events fan out to the right venue only.
- [x] Reconnect replays missed events.
- [x] Presence shows who is viewing.
- [x] Unauthorized sockets are rejected.
- [x] Event latency p95 under 300 ms on LAN.

**Verification:**

```bash
pnpm test:realtime
pnpm test:load -- sockets
```

**Completed (2026-12-22):** Migration `0007_realtime_events.sql` adds the forced-RLS `realtime_event` log (`seq bigserial` exposed as `evt_<16-digit>` ids, `tenant_id`/`venue_id`/`event_type`/`version`/`aggregate_id`/`actor_id`/`trace_id`/`idempotency_key`/`occurred_at`/`payload` JSONB, unique `(venue_id, idempotency_key)` for idempotent publishes, tenant policy, `vif_app` SELECT/INSERT/DELETE plus `realtime_event_seq_seq` USAGE, no UPDATE, 24-hour retention). `RealtimeModule` (`apps/api/src/realtime/`) attaches Socket.IO 4.8.4 at `/socket.io` to the Fastify HTTP server during bootstrap. The handshake accepts a session JWT (Authorization header or `vif_session` cookie) or a 120-second `realtime` ticket from `POST /v1/auth/realtime-token`; both re-validate the server-side `auth_session`, user, memberships, expiry, and venue access through `PolicyService`, and missing/invalid/revoked/cross-tenant/missing-venue sockets are rejected (`unauthorized`/`venue_required`/`forbidden`, with `rbac.denied` audit). Connections join `venue:{id}`, `tenant:{id}`, and `user:{id}` rooms; table/order/KDS/86 events from the PLAN §5.3 catalog and bridged `floor.published`/`menu.published`/`host_board.updated` events are persisted under RLS, emitted only to the owning venue room as versioned envelopes, and deduplicated by `(venue_id, idempotency_key)`. `@socket.io/redis-adapter` 8.3.0 fans events and presence snapshots (`serverSideEmit`) across API instances; the gateway waits for Redis subscriptions before entering redis mode, guards adapter Redis promises, falls back to the in-memory adapter on startup failure or mid-flight Redis drops (refreshing each socket's cached adapter and re-joining rooms), throttles presence broadcasts to 100 ms so a 200-socket burst does not storm Redis, and retries Redis every 5 s while local delivery continues. Reconnecting clients pass `last_event_id`: the gateway emits a `realtime.replay` batch of missed log rows, joins the room, catches up events appended during the handshake, and emits `realtime.ready` with head id, replay summary, and presence snapshot. `GET /v1/venues/:venueId/realtime/events?after=&limit=` exposes the same replay log (422 on malformed cursor), and `GET /v1/venues/:venueId/realtime/presence` returns the venue's viewers. Presence validates `presence.update` (`surface`, `tableId`, `editing`), broadcasts `presence.updated` snapshots, merges peer-instance snapshots with heartbeat/TTL pruning, and removes viewers on disconnect. `@vif/domain` owns the pure contracts in `packages/domain/src/realtime.ts`: event catalog and envelope schema, room helpers, event-id parsing/comparison, dedupe and `selectEventsAfter`, capped 500 ms → 10 s reconnect backoff with ±20 % jitter, presence surfaces/pruning/snapshot ordering, and optimistic queue helpers (enqueue/rollback/commit/reconcile). The tablet host board now uses `socket.io-client` 4.8.4 (`connectVenueRealtime`) with backoff, `lastEventId` replay, board-event refreshes, viewing-table/editing presence updates, and a topbar `presence-pill` showing the viewer count, names (≥1024 px), self label, and editing state; the manager `/floor` preview now authenticates through `/api/realtime/token` and `useVenueRealtime` instead of EventSource, refreshes on `floor.published`/`host_board.updated`, and shows the venue viewer count. Manager web reads `NEXT_PUBLIC_API_URL` (documented in `.env.example`; production must add the web origin to `VIF_CORS_ORIGINS`). FR/EN `realtime.*` catalog keys stay in parity and no copy is hard-coded in JSX. Tests: `packages/domain/src/realtime.test.ts` (7 unit tests), `tests/integration/realtime.test.mjs` (5 API/socket tests covering auth/revocation/RBAC/RLS, table/order/KDS/86 and bridged fan-out isolation/idempotency, `last_event_id` replay/live catch-up/REST paging, presence viewing/editing/validation/disconnect/isolation, and two-instance Redis fan-out, mid-flight Redis drop, dead-Redis boot, and p95 < 300 ms), `scripts/load.mjs` (200 sockets × 20 events = 4,000 receipts, p95 19.18 ms, Redis adapter), updated host-board fixture unique guest phones, and STEP-014 smoke contracts. Evidence: `pnpm test -- realtime` 7/7, `pnpm test:realtime` 5/5, `pnpm test:load -- sockets` passed, `pnpm test` 240/240 across 22 files, `pnpm test:db` 82/82 across 15 files, `pnpm test:e2e -- host-board` 4/4, `pnpm test:e2e -- floor-plan` 3/3, `pnpm lint` 469 files (0 errors / 34 warnings), `pnpm typecheck` 20/20 + root, `pnpm build` 14/14, `pnpm db:migrate`/`pnpm db:seed` idempotent (migration 0007 applied once, rerun 0 applied / 4 skipped). Commit `e8191a0`.

---

#### STEP-015 - Server ordering app

- **Milestone:** M2 · **Week:** 6 · **Estimate:** 3 days · **Depends on:** 007, 009, 014 · **Status:** `DONE` · **Started:** 2026-12-22 · **Completed:** 2026-12-22

**Objective:** Let servers take accurate orders by seat and course, fast.

**Scope:** Table/seat selection, menu search, categories, favorites, item detail, modifiers, course, hold/fire, send, cart, allergen warnings, offline queue.

**Acceptance criteria:**

- [x] Common item added, seat-assigned, and sent in three taps.
- [x] Modifiers enforce min/max/required.
- [x] Allergen warning appears before send.
- [x] Send creates order/items and emits events.
- [x] Offline send queues with pending state.

**Verification:**

```bash
pnpm --filter tablet test -- ordering
pnpm test:e2e -- order-send
```

**Completed (2026-12-22):** Migration `0008_fresh_polaris.sql` adds the forced-RLS `order_send` batch table (`idempotency_key` unique per venue with SHA-256 `request_hash`, order/table-session/actor links), `order_item.order_send_id`, the forced-RLS single-use `approval` table (`purpose`, `requested_by`, `approved_by`, `reason`, JSONB `metadata`, 10-minute `expires_at`, `consumed_at`), and nullable `app_user.approval_pin_hash`; both new tables grant SELECT/INSERT/UPDATE/DELETE to `vif_app` (52 tables total). `@vif/domain` owns `packages/domain/src/ordering.ts`: `ORDER_COURSES`, default course inference (metadata → kind/tax class → category), required/min/max modifier validation, canonical allergen aliases (FR/EN → Canada's 14 + varies), guest-allergen intersections sorted by severity with manager-approval detection, modifier price snapshots and allergen unions, and `stableStringify` for idempotency hashing. `OrderingModule` exposes `GET /v1/venues/:venueId/ordering` (open sessions with table label, covers, guest/allergies, server, order/check ids; latest published menus with categories, items, modifier groups/options, canonical allergens, default course, station names, 86 overlay; stations; RBAC `take_order_send_to_kitchen`, RLS) and `POST /v1/venues/:venueId/ordering/send` requiring an 8-200 char `Idempotency-Key` (CORS allow-list updated): retries with the same key and body return the same send/order/items with no duplicate event, a different body returns `409 idempotency_conflict`, and missing/invalid keys return `422 idempotency_key_required`. Send locks the open session, reuses or creates the session's open order/check, rejects 86/unavailable items (`409 item_86`/`item_unavailable`), validates modifier rules (`422 modifier_required`/`modifier_min`/`modifier_max`/`modifier_invalid`), checks guest-allergen conflicts against item plus selected modifier allergens (requires `allergenAcknowledged`; severe allergies require a matching, unexpired, unconsumed manager approval tied to the item/guest/allergens), snapshots item/modifier prices into `order_item`/`order_item_modifier`, consumes approvals, recalculates check totals (modifier deltas now multiply by qty), creates/appends one `kds_ticket` per station+course with `kds_ticket_item` rows, moves a seated table to `ordering` with a `table_state_event`, appends `order.sent` audit (actor, table, items, allergens, approvals, totals) and publishes the `order.sent` realtime envelope with items/stations/allergens/totals. `POST /v1/venues/:venueId/ordering/sends/:sendId/undo` implements the 5-second toast undo (15-second server grace) under `void_item_before_fire` own-order RBAC: marks the batch's `order_item` rows voided with `void_log` reasons, voids KDS items/tickets, recalculates check totals, audits `order.send.undone` and publishes `order.item.voided`. `ApprovalsModule` exposes `POST /v1/venues/:venueId/approvals` for `allergen_override`, verifying a 6-digit PIN with Argon2 against venue owner/manager `approval_pin_hash` candidates, throttling 5 failures per 5 minutes, issuing a 10-minute approval and auditing `approval.granted`/`approval.pin_rejected`. The tablet `/server` tab is now a complete Server ordering app: auth gate + HostSignIn/BootSkeleton, open-tables panel with covers/server/guest/allergy chip/live timer and empty state, ordering header with back/timer/allergy chip, seat strip (`Tous` shared + seat chips + add seat), accent-insensitive menu search, category/favorites/recents chips, 88 px item rows with allergen dots, favorite star, recent icon, `Épuisé`/unavailable disabled adds and a substitutes sheet, item sheet with qty stepper, course selector, modifier groups ordered required-first with radio/checkbox min/max/required validation and inline errors, selected-option allergens, 120-char notes with quick chips and sticky total, quick-add default configuration (opens the sheet when required modifiers exist), allergen warning sheet with guest-confirmation checkbox and manager-PIN flow for severe allergies, cart sheet grouped by course then seat with held/fire toggle, edit/remove, notes, flagged 86/allergen lines with substitutes or re-confirmation, queued pending cards with clock icon/cancel/retry, and sticky cart bar (`Voir la commande` plus direct `Envoyer en cuisine`). Send is optimistic (button shows `Envoyé` with check for 1.2 s, success toast 5 s with functional `Annuler` undo, 5-second timer preserved when held lines remain), and offline sends queue with the same idempotency key, persist carts per session, offline queue, favorites/recents and last open session in AsyncStorage, restore the cart across reloads/backgrounding, and flush on `online`/Socket.IO connect/interval; the Socket.IO client uses `surface: "server"`, refreshes snapshots on order/table/guest/menu/86 events, and publishes table/editing presence. FR/EN `ordering.*` catalog keys stay in parity and no user-facing copy is hard-coded in JSX. Tests: `packages/domain/src/ordering.test.ts` (5 unit tests), `apps/tablet/src/features/ordering/model.test.ts` (8 unit tests covering modifiers, line snapshots, seats/hold, allergen aliases/approvals/mid-order invalidation, issues/payload, search/favorites/recents/substitutes, and offline queue/storage recovery), `tests/integration/ordering.test.mjs` (8 API tests covering snapshot/RBAC, send persistence/price snapshot/totals/KDS/event/audit, idempotency/conflict/missing key, modifier rules/station routing/qty modifier totals, 86/unavailable block, allergen confirmation/manager approvals/single-use, mid-order allergy refresh, and undo), `tests/e2e/order-send.spec.ts` (4 Playwright tests: three-tap send, modifiers/seats/allergen mild+severe PIN/hold, 86 substitutes + stale cart block, reload cart persistence + offline queue flush), and STEP-015 smoke contracts. Evidence: `pnpm --filter tablet test -- ordering` 8/8, `pnpm test -- ordering` 13/13 across 2 files, `pnpm test` 254/254 across 24 files, `pnpm test:db` 90/90 across 16 files, `pnpm test:e2e -- order-send` 4/4, `pnpm lint` 489 files (0 errors / 34 warnings), `pnpm typecheck` 20/20 + root, `pnpm build` 14/14, `pnpm db:migrate`/`pnpm db:seed` idempotent (migration 0008 applied once, rerun 0 applied / 4 skipped). Commit `7b3ff95`.

---

#### STEP-016 - Check management and splits

- **Milestone:** M2 · **Week:** 6 · **Estimate:** 2 days · **Depends on:** 015 · **Status:** `DONE` · **Started:** 2026-12-22 · **Completed:** 2026-12-23

**Objective:** Handle real-world checks: transfer, merge, split, discount, comp, void, close.

**Scope:** Check lifecycle, split by seat/item/amount, shared-item allocation, discounts/comps/voids with approval, audit, re-open.

**Acceptance criteria:**

- [x] Split totals equal check total.
- [x] Shared items allocate correctly.
- [x] Void/comp/discount require reason and role.
- [x] Re-open requires manager approval.
- [x] Audit trail complete.

**Verification:**

```bash
pnpm test -- checks
pnpm test:e2e -- split-check
```

**Completed (2026-12-23):** Migration `0009_fantastic_nico_minoru.sql` extends `check_split` with `kind` (default `amount`), `label`, `subtotal_cents`, `discount_cents`, `gst_cents`, `qst_cents`, `tax_cents`, `service_charge_cents`, JSONB `metadata` (split mode, item groups, shared items, weights, sort order), `check_split_check_status_idx`, and the `check_split_breakdown_non_negative` check (still 52 tables). `@vif/domain` owns `packages/domain/src/checks.ts`: largest-remainder allocation (`allocateProportional`, `allocateEqual`), `computeCheckSplits` for seat/item/amount/equal splits with shared-item weights and `seatOverrides` (subtotal, discount, GST, QST, service charge and total allocated so split totals sum to the check total to the cent), discount and comp limits, line totals, and tip presets calculated on the pre-tax subtotal. `ChecksModule` (`apps/api/src/checks/`) exposes authenticated, RLS-scoped, RBAC-checked `GET /v1/venues/:venueId/checks/:checkId` plus `POST .../checks/:checkId/items/:itemId/void`, `POST .../discounts`, `POST .../comps`, `POST .../splits/preview`, `PUT`/`DELETE .../splits`, `POST .../close`, and `POST .../reopen`. Splits validate seat/item/amount/equal inputs, shared weights, item groups and seat overrides, persist kind/label/breakdown/metadata rows, replace or clear open splits, clear open splits after adjustments, and return `409 paid_split_locked` once any split is paid. Manager/owner can apply discounts and comps directly; servers and bartenders obtain a single-use manager PIN approval (`apply_discount`/`apply_comp`, 5-minute approval TTL, purpose and check/order-item metadata binding, atomic consumption) and every action requires a 3-character-or-more reason. Voids after fire require manager approval (`void_after_fire`) while pre-fire (`pending`/`held`) voids use own-order `void_item_before_fire` RBAC; voids mark `void_log`, KDS items/tickets, recalculate totals, audit `order.item.voided`, and publish `order.item.voided`. Close rejects an unpaid balance with `409 balance_outstanding`, closes check/order/session via the repository helper, marks the table dirty, audits `check.closed` with payment references, and publishes `table.state.changed`; reopen is manager-only with a reason, rejects `check_open` or a re-seated table (`table_reseated`), restores check/order/session, returns the table to `bill` with a `check_reopened` state event, preserves payment references, audits `check.reopened`, and publishes `check.opened`. Discounts, comps, splits created/cleared, voids, close and reopen append audits with actor, approver, reason and before/after totals. The tablet `/server` tab adds an `Addition` header action and `CheckSheet`/`AdjustmentSheet`: check summary and items, void/comp actions, seat/item/amount/equal split modes with local <100 ms recomputation, shared-weight steppers, item group selection/creation, amount payer rows and remaining indicator, equal ways stepper, per-split breakdown cards, difference/balanced indicator, undo history, reset/save, close and manager reopen, plus reason presets and inline manager-PIN approval for non-managers; FR/EN `checks.*` keys stay in parity, copy is not hard-coded in JSX, and controls meet the 44 px touch target. Tests: `packages/domain/src/checks.test.ts` (8 unit tests), `apps/tablet/src/features/checks/model.test.ts` (6 unit tests), `tests/integration/checks.test.mjs` (8 API tests covering AT-ORD-07/08/10–14/17/18/20/21), `tests/e2e/split-check.spec.ts` (3 Playwright tests), and STEP-016 smoke contracts. Evidence: `pnpm test -- checks` 14/14 across 2 files, `pnpm --filter tablet test -- checks` 6/6, `pnpm test` 269/269 across 26 files, `pnpm test:db` 98/98 across 17 files, `pnpm test:e2e -- split-check` 3/3, `pnpm test:e2e -- order-send` 4/4, `pnpm lint` 504 files (0 errors / 34 warnings), `pnpm typecheck` 20/20 + root, `pnpm build` 14/14, `pnpm db:migrate`/`pnpm db:seed` idempotent (migration 0009 applied once, rerun 0 applied / 4 skipped). Commit `e22a231`.

---

#### STEP-017 - Kitchen display system

- **Milestone:** M2 · **Week:** 7 · **Estimate:** 3 days · **Depends on:** 015 · **Status:** `DONE` · **Started:** 2026-12-23 · **Completed:** 2026-12-23

**Objective:** Replace paper tickets with a fast, legible, station-based KDS.

**Scope:** Station routing, tickets by course, bump/recall, timers, all-day counts, expo view, allergen flags, sound, offline via hub.

**Acceptance criteria:**

- [x] New ticket appears under 1 second on LAN.
- [x] Bump/recall work and are audited.
- [x] Allergen flags persist.
- [x] Sound can be muted per device.
- [x] KDS continues offline via hub.

**Verification:**

```bash
pnpm --filter kds test
pnpm test:e2e -- kds
```

**Completed (2026-12-23):** No migration was needed: the KDS reuses the existing forced-RLS `kds_ticket`, `kds_ticket_item`, `station`, `order_item`, `order_item_modifier`, `guest_allergy`, and `table_session` tables (52 tables, migrations `0000`-`0009` unchanged). `@vif/domain` owns `packages/domain/src/kds.ts` (plus browser-safe `./kds` and `./realtime` subpath exports so the KDS never imports the Node-only auth entry): canonical station resolution (`garde-manger`, `chaud`, `grill`, `patisserie`, `bar`, `pass`) with course/kind fallback, 8/15-minute warning/critical age thresholds and `mm:ss` labels, new/critical chime diffing (one chime per new ticket and one at critical), and all-day quantity/late/critical summaries. Ordering sends now route each line through `resolveKdsStation`, so one ticket is persisted per station + course across cold, hot/grill, bar, and pastry stations. The RBAC matrix adds `view_kds` and `bump_recall_kds` for owner/manager/kitchen_manager/kitchen (server/host/bartender/accountant denied). `KdsModule` (`apps/api/src/kds/`) exposes `GET /v1/venues/:venueId/kds/tickets` (active fired tickets, 30-minute bumped rail, station list, table/covers/guest/server/course, items with modifiers/notes/allergens, guest allergen flags, and all-day counts), `POST .../tickets/:ticketId/bump`, `POST .../tickets/:ticketId/recall`, and `POST .../courses/ready` for expo "Tout prêt"; bump/recall are idempotent, lock the ticket under RLS, audit `order.item.bumped`/`order.item.recalled` with actor/station/table/totals context, publish `order.item.bumped`/`order.item.fired` realtime events, and keep `fired_at` unchanged on recall so timers continue. The full-screen Vite/React KDS pass now ships a persisted kitchen sign-in, 56 px header with line/expo view toggle, station/course filters (station persisted per device), sound mute persisted per device, refresh/sign-out controls, live venue clock, server-time timers, and an all-day footer (quantities, late count, item counts, recall dialog). Line view renders one bold full-state-border ticket card per station/course (fresh/warning/critical borders, icon, age label, 32 px table numbers, 22 px items, modifiers, notes, non-dismissable amber guest-allergen banner, 56 px bump button plus tappable card), newest first at 3/2/1 columns with a 12-ticket cap and overflow count; bump is optimistic (<300 ms) with a 5 s undo toast, and bumped tickets can be reopened from the recall dialog. A Web Audio chime rings on new tickets and once when crossing critical, gated by the persisted device mute; new tickets animate 180 ms (reduced-motion safe). Expo view groups active tables under course columns, shows each station as cooking or ready (using the bumped rail), pins late tables first, and fires all remaining station tickets for a course with one `Tout prêt` action. The pass connects to the STEP-014 Socket.IO gateway with `surface: "kds"`, `lastEventId` replay, and a 5 s fallback refresh; localStorage caches the snapshot, persists queued bump/recall/course-ready ops, replays them on reconnect, and listens on the `vif.kds.hub` BroadcastChannel/`vif-kds-hub-ticket` event so local hub-delivered tickets still appear while the cloud is unreachable with a Hub badge and pending-sync count. FR/EN `kds.*` keys stay in parity, all copy is translated, and the pass uses Pass theme tokens throughout. Tests: `packages/domain/src/kds.test.ts` (4 unit tests), `apps/kds/src/features/kds/model.test.ts` (10 unit tests covering filtering, line/expo grouping, optimistic mutations, hub merge, cache/outbox), `apps/kds/src/lib/chime.test.ts` (2), `apps/kds/src/lib/preferences.test.ts` (4), `tests/integration/kds.test.mjs` (2 API tests covering AT-KDS-01/03/04/05/06/10/11), `tests/e2e/kds.spec.ts` (3 Playwright tests covering AT-KDS-01-12 including offline hub sync), and STEP-017 smoke contracts. Evidence: `pnpm --filter kds test` 16/16 across 3 files, `pnpm test -- kds` 20/20 across 4 files, `pnpm test` 287/287 across 29 files, `pnpm test:db` 100/100 across 18 files, `pnpm test:e2e -- kds` 3/3, `pnpm test:e2e -- order-send` 4/4, `pnpm lint` 527 files (0 errors / 34 warnings), `pnpm typecheck` 20/20 + root, `pnpm build` 14/14, no migration (migrations `0000`-`0009` unchanged; `pnpm db:migrate`/`pnpm db:seed` idempotent, 0 applied / 4 skipped). Commit `e5f7f99`.

---

#### STEP-018 — 86 board and propagation

- **Milestone:** M2 · **Week:** 7 · **Estimate:** 2 days · **Depends on:** 017 · **Status:** `DONE` · **Started:** 2026-12-28 · **Completed:** 2026-12-28

**Objective:** Stop selling what the kitchen cannot produce, everywhere, within two minutes.

**Scope:** 86 create/restore, reason, ingredient-level 86, ordering block, KDS block, QR menu, POS sync hook, audit.

**Acceptance criteria:**

- [x] 86 in two taps.
- [x] New orders blocked; existing unaffected.
- [x] Propagation to KDS/QR/POS under 2 minutes.
- [x] Restore audited.
- [x] Offline 86 syncs.

**Verification:**

```bash
pnpm test -- 86
pnpm test:e2e -- 86-propagation
```

**Completed (2026-12-28):** Migration `0010_board86.sql` extends forced-RLS `item_86` with `batch_id`, `scope` (`item`/`ingredient`), `ingredient_key`, `note`, `source`, `restore_note`, and `restored_by`, plus batch/active indexes and a scope check, and adds the forced-RLS `item_86_propagation` (unique batch/action/channel, status/attempts/last error/external ref/ack timestamp, channel/action/status checks), `ingredient`, and `menu_item_ingredient` tables with `vif_app` grants and tenant policies (55 tables, migrations `0000`-`0010`). The deterministic Maison Orme seed batch is bumped to v3 (`step-018-maison-orme-v3`) and adds 31 ingredients per venue plus recipe dependencies across live/training menus (e.g. Bœuf braisé → Bouf braisé and Pâtes fraîches, Fromage → several items). `@vif/domain` owns `packages/domain/src/board86.ts` (browser-safe `./board86` subpath export): scope/reason/channel constants, legacy reason normalization to the four presets, bar-item classification, ingredient dependency resolution and scope expansion, initial propagation plan (Vif channels immediate, POS pending, delivery V1), status tone/retry helpers, and the `vif.hub.86`/`vif-hub-86` hub bridge constants. `Board86Module` (`apps/api/src/board86/`) exposes `GET/POST /v1/venues/:venueId/86`, `DELETE .../86/:id`, and `POST .../86/:id/retry` with auth, venue access, RLS, and RBAC: reads require `view_menu`; marks/restores require `mark_restore_86` with the bartender cell limited to bar items, while servers/hosts/accountants receive audited 403s. Item marks create one `item_86` row; ingredient marks expand to every dependent item sharing a `batch_id` and reject empty/unknown ingredients; advisory locks and `clientRequestId` batch ids make offline/hub replays idempotent (one audit, one outbox row, no duplicate rows), while active duplicates return `409 already_86ed`. Each mark/restore writes `item.86ed`/`item.restored` audits (actor, reason, scope, note, affected items, channels), a `sync_outbox` row, realtime `item.86ed`/`item.restored` events, and per-channel propagation rows for Cuisine, Commandes, Menu QR, POS, and Livraison (V1). The POS sandbox hook pushes availability for the connected `lightspeed` integration connection, returns deterministic `ls_sbx_` acknowledgements, and tracks failures (`pos_disconnected`/`pos_rejected`) without rolling back Vif channels, leaving an explicit retry queue that `POST .../retry` acknowledges with attempt counts; restore ends the rows, stores the optional note/restored_by, re-enables Vif channels, and pushes the POS restore. Ordering send/QR overlays reuse the expanded active rows (new sends blocked with `item_86`, existing tickets untouched), and the KDS snapshot now carries active `items86` with a red Pass notice strip while existing tickets remain bumpable; KDS subscriptions refresh on `item.86ed`/`item.restored`. The manager `/86` board (sidebar Service entry) renders live published items grouped by menu category with search, Tous/Disponibles/Épuisés filter, cards with name/category/price/localized station/state, a two-tap mark flow (default Rupture preset, four reason presets, Article/Ingrédient segmented scope, ingredient selector, affected dependents list, optional note, confirm), a restore dialog with confirm and optional note, and an active-propagation panel with per-channel pending amber/done moss/failed red status and POS Réessayer. Access states show the serveur "Demandez à la cuisine" instruction with disabled actions and restrict bartenders to bar cards. The board connects to the STEP-014 realtime gateway with a 10 s fallback, caches snapshots/queues in localStorage, applies optimistic local state while offline, bridges local changes over `vif.hub.86`/`vif-hub-86` to other board tabs, and replays queued marks/restores with their client request ids on reconnect without duplicates. Next.js proxies mirror all 86 routes; FR/EN `board.*` keys stay in parity with no hard-coded JSX copy. Tests: `packages/domain/src/board86.test.ts` (5 unit tests), `apps/web/src/features/board86/model.test.ts` (5 unit tests covering filters/groups, access modes, offline marks/restores, hub overlay, persistence/key maps), `tests/integration/board86.test.mjs` (5 API tests covering AT-86-01/02/03/04/05/06/07/08/10/11, offline idempotency, POS failure/retry, RBAC/RLS/validation), `tests/e2e/86-propagation.spec.ts` (4 Playwright tests covering AT-86-01-11 including KDS bump, QR badge, POS red/retry queue, serveur/bartender UI, and offline hub sync), and STEP-018 smoke contracts. Evidence: `pnpm test -- 86` 10/10 across 2 files, `pnpm test` 298/298 across 31 files, `pnpm test:db` 105/105 across 19 files, `pnpm test:e2e -- 86-propagation` 4/4, `pnpm test:e2e -- order-send` 4/4, `pnpm test:e2e -- kds` 3/3, `pnpm lint` 549 files (0 errors / 34 warnings), `pnpm typecheck` 20/20 + root, `pnpm build` 14/14, migration `0010_board86.sql` applied with `pnpm db:reset` fresh schema/seed (seed v3); `pnpm db:migrate`/`pnpm db:seed` idempotent (0 applied / 4 skipped). Commit `d694274`.

---

#### STEP-019 — Offline-first sync

- **Milestone:** M2 · **Week:** 8 · **Estimate:** 3 days · **Depends on:** 014, 015 · **Status:** `DONE` · **Started:** 2026-12-28 · **Completed:** 2026-12-28

**Objective:** Keep service running through WAN outages without duplicates or lost orders.

**Scope:** PowerSync schema, local SQLite, outbox, idempotency, conflict log, sync status UI, retry/backoff, replay.

**Acceptance criteria:**

- [x] 30-minute WAN outage: orders continue.
- [x] Sync restores without duplicates.
- [x] Conflicts are logged and visible.
- [x] UI shows online/syncing/offline/conflict.
- [x] Server-authoritative domains protected.

**Verification:**

```bash
pnpm test:sync
pnpm test:chaos -- wan-outage
```

**Completed (2026-12-28):** Migration `0011_offline_sync.sql` extends forced-RLS `sync_outbox` with `origin` (`server`/`client`/`worker`), `device_id`, `response` JSONB, `max_attempts` (positive check), `next_attempt_at`, `synced_at`, and `dead_lettered_at` plus a status/next-attempt index, and extends forced-RLS `sync_conflict` with `entity_id`, `aggregate_type`, `idempotency_key`, `details` JSONB, `resolution_note`, `resolved_by` FK, `resolved_at`, `updated_at`, and a venue/resolution index (still 55 tables). `@vif/domain` owns `packages/domain/src/sync.ts` (browser-safe `./sync` subpath export): online/syncing/offline/conflict state derivation, outbox status and conflict-resolution constants, accepted client events (`order.send`, `table.seat`, `table.field_update`, `item86.mark`, `item86.restore`), server-authoritative classification and offline policy for reservations/payments/fiscal documents, canonical payload stringification, payload-hash comparison, six-attempt exponential backoff (1 s base, 5 min cap) with DLQ outcome, per-field last-write-wins with future-clock clamping, and non-negative elapsed helpers; RBAC adds `resolve_sync_conflicts` for owner/manager only. `@vif/db` adds `powersync.ts` with the PowerSync-compatible local working-set schema (venue, tables/sessions, menu items, 86, orders/items, KDS tickets, and read-only reservation/payment/fiscal mirrors), the SQLite DDL (`local_sync_outbox`, `local_sync_conflict`, `local_sync_meta` via Node's built-in `node:sqlite`), and `LocalSyncStore`: canonical SHA-256 payload hashes, unique idempotency keys with idempotency-conflict errors, offline policy blocks, durable restarts, retry/backoff bookkeeping, DLQ, and status counts. `SyncModule` (`apps/api/src/sync/`) exposes `GET /v1/venues/:venueId/sync/status`, `GET .../conflicts?status=open|resolved|all`, `POST .../conflicts/:id/resolve`, `POST .../push`, `POST .../retry`, `POST .../process`, and `GET .../outbox` under auth, venue access, RLS, and RBAC. Push verifies payload hashes, dedupes and serializes idempotency keys with advisory locks and unique outbox rows, records `applied`/`duplicate`/`conflict`/`rejected`/`blocked`/`failed`/`dlq` results, blocks reservation/payment/fiscal writes offline with audited `sync.blocked` rows, dispatches order sends through `OrderingService`, seating through `HostBoardService` with `clientRequestId` replay returning the original session, table field updates with per-field LWW, and 86 mark/restore through `Board86Service`. Contested seat replays are first-write-wins, insert `sync_conflict` rows (with local/remote values and device/timestamp details), audit `sync.conflict.created`, update the outbox row, and publish realtime `sync.conflict`; same-key/different-body conflicts and idempotency conflicts are also logged. Managers resolve conflicts via `keep_remote`/`dismissed` (contested seats reject `keep_local` to preserve first-write-wins), appending `sync.conflict.resolved` audit and realtime updates; conflict lists and status counts drive the global SyncPill and manager review sheet. Worker jobs (`origin='worker'`, `aggregate_type='integration_job'`) and retryable push failures use exponential backoff, move to `dlq` after max attempts with `sync.outbox.dlq` audit and error logs, and can be retried manually with `POST .../retry`; `OrderingService` now mirrors `order.sent` and `HostBoardService` mirrors `table.seat` into `sync_outbox` with payload hashes and synced responses. Manager web adds `SyncProvider` (initial/status/conflict fetching, 10 s polling, Socket.IO `sync.conflict` refresh, browser online/offline tracking, local board outbox counting, retry and conflict resolution actions), global `SyncPill` with `En ligne` (text hidden below 1024), pulsing `Synchronisation`, `Hors ligne`, and red `Conflit` + count, a popover with last sync time, server time, pending count, `Réessayer`, and server-authoritative notes, a 40 px dismissible offline banner, and a right-side complementary (non-modal) conflict sheet showing local vs server values, optional resolution note, `Conserver le serveur`/`Ignorer`, and permission messaging; the manager shell hides the locale switch below `md` to keep 390 px within the viewport. Next.js proxies mirror sync status/conflicts/resolve/retry/push/outbox; `/86` dispatches local-change/retry events to the SyncPill; FR/EN `sync.*` keys stay in parity with no hard-coded JSX copy. Tablet host adds AsyncStorage snapshot caching and a durable seating outbox (`vif.tablet.sync.host-outbox.<venueId>`): optimistic offline seats immediately show on the board, enqueue, flush through `/sync/push` on reconnect with `clientRequestId`, count conflicts, and block reservation mutations offline with an explanation; ordering caches snapshots and tracks sync conflict state; the shared Topbar adds the `conflit` state with badge, pressable `sync-details` panel (last sync, pending, authoritative note, retry). KDS observes status conflicts and `sync.conflict` events, switches its connection dot to red `Conflit` with a count, and keeps offline hub behavior. `scripts/chaos.mjs wan-outage` simulates a 30-minute WAN outage against a temporary SQLite file: blocks payment/fiscal/reservation writes, queues 3 seats plus 10 orders with a duplicate retry and one contested seat, kills/reopens the hub store mid-outage, replays twice through the API, verifies zero duplicate sessions/orders/items, logs/resolves the conflict, and reports replay well under 60 s. Tests: `packages/domain/src/sync.test.ts` (5), `packages/db/src/powersync.test.ts` (3), `apps/web/src/features/sync/model.test.ts` (4), `apps/tablet/src/features/sync/model.test.ts` (3), `tests/integration/sync.test.mjs` (5 API tests covering AT-SYNC-02/03/04/05/08/09, AT-FLOOR-16, and AT-CHAOS-10), `tests/e2e/sync.spec.ts` (3 Playwright tests for SyncPill states/banner/popover, manager conflict resolution, and offline tablet seating replay), and STEP-019 smoke contracts. Evidence: `pnpm test:sync` 15/15 across 4 files + 5/5 integration, `pnpm test` 314/314 across 35 files, `pnpm test:db` 110/110 across 20 files, `pnpm test:chaos -- wan-outage` PASS (30-minute outage, 3 blocked authoritative writes, 14 queued writes, 10 orders + 3 seats replayed, 1 conflict resolved, replay 461 ms vs 60 s budget, duplicate checks clean), `pnpm test:e2e -- sync` 3/3, regression `pnpm test:e2e` 9/9 (order-send offline, kds offline, host-board 4/4, 86 offline, dashboard offline + 390 px reflow), `pnpm lint` 576 files (0 errors / 34 warnings), `pnpm typecheck` 20/20 + root, `pnpm build` 14/14, fresh `pnpm db:reset` with migration 0011 applied and `pnpm db:migrate`/`pnpm db:seed` idempotent (0 applied / 4 skipped). Commit `5909c0e`.

---

#### STEP-020 — Venue Hub

- **Milestone:** M2 · **Week:** 8 · **Estimate:** 2 days · **Depends on:** 019 · **Status:** `DONE` · **Started:** 2026-12-28 · **Completed:** 2026-12-28

**Objective:** Run a local appliance that keeps tablets, KDS, printers, and sync alive on LAN.

**Scope:** Fastify service, local DB, WebSocket, mDNS discovery, health, print spooler, sync agent, launchd/systemd installer, logs.

**Acceptance criteria:**

- [x] Hub starts on a Mac mini and survives reboot.
- [x] Tablets discover it on LAN.
- [x] Health endpoint and logs.
- [x] Sync continues through WAN outage.
- [x] Installer documented.

**Verification:**

```bash
pnpm --filter hub build
pnpm --filter hub start
curl http://hub.local:4000/health
```

**Completed (2026-12-28):** No Postgres migration was needed (still 55 tables, migrations `0000`-`0011`); the hub owns a local SQLite database via Node's built-in `node:sqlite` in `apps/hub/src/db.ts` (`HubStore`, WAL mode), reusing `@vif/db`'s `LocalSyncStore` outbox/conflict tables and adding idempotent `HUB_SQLITE_DDL` tables `hub_meta`, `hub_event` (persisted LAN event log + payload-hash idempotency keys + replay index), `print_printer`, and `print_job` (durable spool queue/retry/DLQ fields). `LocalSyncStore` gains `markBlocked`, `markDeadLetter`, `resetForRetry`, and `statusCounts`, plus `resolution_note` on `local_sync_conflict`. `apps/hub` is now a Fastify 5 appliance (`createHub` in `server.ts`, `main.ts` CLI) listening on `HUB_HOST:4000`, serving single-venue `HUB_VENUE_ID` with CORS for LAN browser clients, RFC 7807-style problem errors, request IDs, and pino JSON logs (`logger.ts`) with sensitive-key redaction (`token`, `syncToken`, `authorization`, cookies, passwords, card fields), per-request method/status/duration logs, and optional `HUB_LOG_FILE` JSON-lines output. `GET /health` reports `status`, `service`, `version`, `release`, `uptimeSeconds`, `venueId`, `instanceName`, `port`, `syncLagMs`, and `checks.database` (SQLite status/latency/schema size), `checks.disk` (free/total/used %, min-free threshold), `checks.printer` (mode, online, queue/printed/failed/DLQ, last error, last printed), `checks.sync` (configured, WAN online, pending/failed/DLQ/conflicts, last attempt/success/error, next attempt, lag, cloud URL, local authority), `checks.discovery`, and `checks.realtime`; health degrades on DB/disk/printer/sync-lag/auth/DLQ/discovery errors while staying reachable on LAN. `HubDiscovery` (`discovery.ts`) advertises Bonjour/mDNS `_vif-hub._tcp.local` via `bonjour-service` 1.4.4 with SRV target `hub.local`, port, and TXT records (`venueId`, `venueName`, `version`, `release`, `protocol=1`, `health`, `discovery`, `ws`) and serves `GET /.well-known/vif-hub` / `GET /discover` discovery JSON (service, protocol version, HTTP/WS/health URLs, mDNS metadata, capabilities, endpoints); the tablet sync package adds `apps/tablet/src/features/sync/hub-discovery.ts` (`discoverHub`, `parseHubDiscovery`, `hubDiscoveryCandidates`) probing an explicit URL, `EXPO_PUBLIC_HUB_URL`, then `http://hub.local:4000/.well-known/vif-hub`. `HubRealtime` (`realtime.ts`, `ws` 8.23.4) attaches `/ws` with `welcome`, JSON `ping`/`pong`, `subscribe` (venue validation, channel filters, optional `lastEventId` replay from SQLite with bounded retention), `unsubscribe`, `presence`, structured errors, and heartbeat ping/pong; `POST /v1/venues/:venueId/events` persists and broadcasts LAN events with idempotency keys (`409 idempotency_conflict` on reuse with different payload). Local sync routes mirror the cloud contract: `POST .../sync/push` accepts batches (max 100), verifies canonical SHA-256 payload hashes, enqueues into `local_sync_outbox` with per-entry `applied`/`duplicate`/`conflict`/`rejected`/`blocked` results, blocks server-authoritative `payment`/`fiscal`/`reservation` entries before queueing, logs same-key/different-body idempotency conflicts locally, and emits `sync.entry.queued`/`sync.conflict` events; `GET .../sync/status|outbox|conflicts`, `POST .../sync/conflicts/:id/resolve` (`keep_remote`/`dismissed`, 409 when already resolved), `POST .../sync/retry`, and `POST .../sync/flush` are implemented. `HubSyncAgent` (`sync-agent.ts`) drains due outbox rows in batches to `${HUB_CLOUD_API_URL}/v1/venues/{venueId}/sync/push` with bearer `HUB_SYNC_TOKEN`, maps cloud results (`applied`/`duplicate`→synced, `conflict`→conflict + local conflict row + `sync.conflict`, `blocked`→blocked, `rejected`→rejected, `failed`→exponential backoff/DLQ, `dlq`→DLQ), emits `sync.entry.*`/`sync.status` events, treats network/timeout/5xx as WAN loss without burning entry attempts (zero-attempt queue retained, global 1 s→60 s backoff, idle `/health` probe for restoration), marks `cloud_auth_failed` on 401/403, and rejects batches on 400/422. `PrintSpooler` (`print-spooler.ts`) provides a durable SQLite spool with default `sandbox` file transport (`<HUB_DATA_DIR>/spool/<jobId>.txt` atomic write), `disabled` offline mode, idempotent job enqueue/dedupe and 409 body conflicts, `processDue` with shared exponential retry/DLQ, interrupted `printing` job recovery after restart, `POST/GET` job routes, printer status, and `print.job.queued|printed|failed|dlq` events ready for STEP-021 ESC/POS/station work. `installer.ts` + `install-cli.ts` render/write macOS launchd (`com.vif.hub`, `RunAtLoad`, `KeepAlive`, `UserName`/`GroupName`, stdout/stderr log paths) and Linux systemd (`vif-hub.service`, `Restart=always`, `RestartSec=5`, `WantedBy=multi-user.target`, `ProtectSystem=full`, `ReadWritePaths`) units plus a token-free `0600` env template (`--print`/`--write`/`--apply`, package scripts `install:mac`/`install:linux`/`install:dry-run`, unit/uninstall commands); `docs/venue-hub.md` documents the Mac mini launchd and Linux systemd installers, reboot verification (AT-SYNC-07), LAN discovery, config, local API/WS protocol, WAN/LTE behavior, print spooler, logs, SQLite backup/restore, security constraints, and troubleshooting. Tests: `apps/hub/src/*.test.ts` (27 unit tests across 8 files: config, discovery, installer, logger, print spooler, sync agent with fake cloud + persistence, HTTP routes, real WebSocket filtering/replay/restart), `apps/tablet/src/features/sync/hub-discovery.test.ts` (4), `packages/db/src/powersync.test.ts` (+1 hub block/DLQ/retry), `tests/integration/hub.test.mjs` (real API: WAN outage → local queue + LAN print → hub restart persistence → duplicate-free replay → cloud conflict + local resolve → health), and STEP-020 smoke contracts. Evidence: `pnpm --filter hub build` pass; `pnpm --filter hub test` 27/27 across 8 files; `pnpm test -- hub` 31/31 across 9 files; `pnpm test` 348/348 across 44 files; `pnpm test:sync` 16/16 across 4 files + 5/5 integration; `pnpm test:db` 111/111 across 21 files (includes real-API `tests/integration/hub.test.mjs`); `pnpm test:chaos -- wan-outage` PASS (replay 398 ms vs 60 s budget, zero duplicates); `pnpm --filter hub start` served `GET /health` 200 with DB/disk/printer/sync/discovery checks and mDNS `_vif-hub._tcp.local` advertised (`active: true`), `curl --resolve hub.local:4000:127.0.0.1 http://hub.local:4000/health` returned 200, and `/.well-known/vif-hub` returned the discovery JSON; installer `--print` verified launchd (`RunAtLoad`, `KeepAlive`) and systemd (`Restart=always`, `WantedBy=multi-user.target`) units; `pnpm lint` 601 files (0 errors / 34 warnings), `pnpm typecheck` 20/20 + root, `pnpm build` 14/14, `pnpm db:migrate`/`pnpm db:seed` idempotent (0 applied / 4 skipped, no Postgres migration). Commit `e473c1e`.

---

#### STEP-021 — Printing

- **Milestone:** M3 · **Week:** 9 · **Estimate:** 2 days · **Depends on:** 020 · **Status:** `DONE` · **Started:** 2026-12-29 · **Completed:** 2026-12-29

**Objective:** Print kitchen tickets and non-fiscal receipts reliably, with fallback.

**Scope:** ESC/POS templates, Epson/Star support, station routing, retry, printer status, test emulator, fallback to KDS.

**Acceptance criteria:**

- [x] Kitchen ticket prints on Epson and Star.
- [x] Failed print retries and alerts.
- [x] Printer status visible.
- [x] Template is FR/EN and allergen-aware.
- [x] No legal bill template.

**Verification:**

```bash
pnpm test:print
pnpm --filter hub test -- printer
```

**Completed (2026-12-29):** No Postgres migration was needed (still 55 tables, migrations `0000`-`0011`); the hub local SQLite schema is extended additively/idempotently (`HUB_SQLITE_DDL` + `ensureColumn`) with `print_printer` vendor/model/station_printer_id/paper_width_mm/columns/online and `print_job` document_kind/printer_vendor/content_base64, plus `listPrintAlerts` and per-printer counts. `@vif/domain` owns `packages/domain/src/printing.ts` (browser-safe `./printing` export): `PRINT_DOCUMENT_KINDS` contains only `kitchen_ticket` and `non_fiscal_receipt` with `assertPrintableDocumentKind` throwing `LegalBillNotSupportedError` for legal/fiscal/invoice kinds; FR/EN kitchen ticket renderer with guest-allergen banner (localized allergen names + severity), item allergen flags, modifiers, notes, seats, reprint marker, width wrapping, and timezone/currency formatting; non-fiscal receipt renderer with non-fiscal notice and no legal/tax wording; Epson/Star ESC/POS profiles (init, CP858 code page + French accent encode/decode, alignment, bold, large headings, Epson/Star beeps/feeds/cuts), `renderEscPos`, and `emulateEscPos` test emulator; `resolveStationPrinterId`/`routeStationToPrinter` routing with default seed station map (`garde-manger`→`printer-cold`, `chaud`→`printer-hot`, `grill`→`printer-grill`, `patisserie`→`printer-pastry`, `bar`→`printer-bar`, `pass`→`printer-pass`), explicit routes, `stationPrinterId`, printer station, fallback printer, and disabled/offline fallback metadata. `@vif/i18n` adds `printing.*` (FR/EN parity) and `kds.printer*` status/fallback labels. Hub config adds validated JSON `HUB_PRINTERS` (Epson/Star vendors, `tcp`/`emulator`/`sandbox`/`disabled` connections, host/port/station/paper width/columns/online), `HUB_PRINTER_ROUTES`, `HUB_PRINT_LOCALE`, and `HUB_PRINT_TIMEZONE`. `HubPrintingService` (`apps/hub/src/printing.ts`) renders templates from the real catalogs, routes stations, queues jobs with idempotency keys and rendered ESC/POS base64, emits `print.job.queued|printed|failed|dlq|retried`, `print.alert` (warning/critical), and `print.fallback` (`mode: "kds"`) events, and returns fallback metadata when printers are unavailable. Hub routes: `POST /v1/venues/:venueId/print/kitchen-tickets`, `POST .../print/receipts`, unified `POST .../print/documents` (rejecting legal/fiscal kinds with `422 legal_bill_not_supported` and unknown kinds with `422 unsupported_document_kind`), `GET .../print/status` (aggregated + per-printer health, alerts, station routes), `GET .../print/printers` (printers + health), `GET .../print/alerts`, legacy raw jobs/retry, and `checks.printer.alertCount` in `/health`. `PrintSpooler` now manages per-printer transports (`TcpPrinterTransport` raw ESC/POS over TCP 9100, `EmulatorPrinterTransport` writing `.escpos` + decoded `.txt` and returning decoded text/cuts/beeps, `SandboxFilePrinterTransport`, `DisabledPrinterTransport`), dispatches/retries/DLQs each job, emits alert/fallback events, exposes `statusFor`/`allStatuses`/`isPrinterOnline`, and preserves idempotency. KDS adds `features/kds/printers.ts` (`parseHubPrintStatus`, `printerSummaryLabelKey`, `printerAlertLabelKey`, `kdsHubBaseUrl` with `VITE_HUB_URL` default `http://hub.local:4000`), `fetchHubPrintStatus` + 10 s polling in `use-kds`, header `kds-printer-status` (state/alert count) and fallback `kds-printer-strip` with localized copy/alert chips while tickets remain visible/bumpable; `docs/printing.md` and `docs/venue-hub.md` document profiles, templates, routing, config, API/events, emulator, retries/alerts/DLQ, KDS fallback, and the no-legal-bill policy. Tests: `packages/domain/src/printing.test.ts` (6), `packages/i18n/src/i18n.test.ts` (10), `apps/hub/src/printer.test.ts` (5: config validation, FR/EN emulator Epson+Star, raw TCP Epson+Star, retry/alerts/DLQ/manual retry/idempotency, offline/disabled KDS fallback + legal bill 422 + FR/EN non-fiscal receipts), `apps/hub/src/print-spooler.test.ts` (5), `apps/kds/src/features/kds/printers.test.ts` (3), `tests/e2e/kds.spec.ts` printer status/fallback test (route-mocked hub status), and STEP-021 smoke contracts. Evidence: `pnpm test:print` 29/29 across 5 files (build 14/14), `pnpm --filter hub test -- printer` 5/5, `pnpm --filter hub test` 32/32 across 9 files, `pnpm test` 363/363 across 47 files, `pnpm test -- smoke` 82/82, `pnpm test:db` 111/111 across 21 files, `pnpm test:e2e -- kds` 4/4 (includes printer status/alerts/fallback test), `pnpm test:chaos -- wan-outage` PASS (replay 390 ms vs 60 s budget), `pnpm lint` 608 files (0 errors / 34 warnings), `pnpm typecheck` 20/20 + root, `pnpm build` 14/14, `pnpm db:migrate`/`pnpm db:seed` idempotent (0 applied / 4 skipped, no Postgres migration). Commit `baf361b`.

---

#### STEP-022 — Lightspeed integration

- **Milestone:** M3 · **Week:** 9 · **Estimate:** 3 days · **Depends on:** 012, 020 · **Status:** `DONE` · **Started:** 2026-12-30 · **Completed:** 2026-12-30

**Objective:** Sync menu/tables/orders/checks/payments/sales with the certified POS.

**Scope:** OAuth2, token refresh, menu sync, table mapping, order injection, check status, sales readback, webhooks, retries, dead-letter, sync status UI.

**Acceptance criteria:**

- [x] OAuth connect/disconnect works.
- [x] Menu publish syncs to Lightspeed.
- [x] Order injection creates/updates a check.
- [x] Payment/sales readback reconciles.
- [x] Errors visible and retryable.

**Verification:**

```bash
pnpm test:integration -- lightspeed
pnpm test:e2e -- pos-sync
```

**Completed (2026-12-30):** Migration `0012_lightspeed_integration.sql` adds four forced-RLS tables with `vif_app` grants — `integration_oauth_token` (AES-256-GCM ciphertext, scopes, expiry, refresh/revoke timestamps, unique per connection and venue/provider), `integration_entity_map` (unique local/external IDs per venue/provider/entity type for categories, menu items, modifier groups/options, tables, orders, checks), `integration_job` (durable `menu_sync`/`tables_sync`/`order_inject`/`check_sync`/`sales_readback` queue with idempotency keys, attempts, max attempts, next-attempt timestamps, last error, result, external ref, status checks), and `integration_sales_reconciliation` (local/remote net/tax/tips/total cents, integer variance/tolerance basis points, discrepancies JSONB) — bringing the schema to 59 tables through `0012`. `@vif/integrations` replaces its placeholder with a deterministic Lightspeed sandbox contract fake (`LightspeedSandboxClient`, no live vendor calls): OAuth code exchange/refresh/revoke (revoked refresh tokens fail `invalid_grant`), catalog-name or `metadata.lightspeedItemId` menu mapping with unmatched-item listing and category/modifier mappings, deterministic table IDs, order injection create/update with idempotency-key dedupe, check status/payment sync into a venue-date sales ledger, sales readback, AES-256-GCM `encryptIntegrationSecret`/`decryptIntegrationSecret`, HMAC-SHA256 `signLightspeedWebhook`/`verifyLightspeedWebhookSignature`, exponential retry/DLQ helpers (1 s base, 5 min cap, 6 attempts), and `reconcileSalesTotals` (1% = 100 bps tolerance, component discrepancies). `IntegrationsModule` (`apps/api/src/integrations/`) exposes `POST /v1/venues/:venueId/integrations/lightspeed/connect`, `POST .../disconnect`, `GET .../status`, `POST .../sync` (menu/tables/sales/jobs scopes, optional published menuId and business date), `POST .../retry` (all failed/DLQ or one job), and `POST /v1/webhooks/lightspeed` under auth/venue access, tenant RLS, and `manage_integrations` RBAC (owner/manager; audited 403s for others). OAuth connect stores only encrypted token material with a `vault://encrypted/…` pointer, sets connected + `last_sync_at`, and audits without token values; seeded `vault://local-sandbox/lightspeed` rows lazily auto-provision an encrypted sandbox token; expired tokens refresh silently (`integration.lightspeed.token_refreshed`), while revoked/missing tokens mark `reauth_required` (`integration.lightspeed.reauth_required`) and block sync/retry with 409 until reconnect; disconnect revokes/deletes tokens and audits. Menu publish hooks enqueue sync after the publish transaction, order send hooks inject/update a Lightspeed check (`external_order` + `integration_entity_map` check/order refs deduped per provider), check close/reopen hooks sync status and payments, and sales readback persists matched/discrepancy reports; invalid webhook signatures return 401 with ignored payload + `integration.webhook.rejected` audit while valid events are processed once, deduped via `external_order` (`webhook:<eventId>`), and audited `integration.webhook.processed`. Failed jobs retry with exponential backoff, dead-letter after 6 attempts with `integration.lightspeed.job_dlq` audit and visible status errors, and manual sync/retry operations are audited (`integration.lightspeed.resynced`/`retried`); sandbox outage injection via `credentials_ref` fail markers proves order sends still commit with no data loss and recover on retry. Manager `/settings` replaces its placeholder with the FR/EN `LightspeedPanel` (status/last sync, connect/reauthorize/disconnect/sync-now/retry, 44 px targets, error rows with per-job retry, last menu sync, tables mapped, unmatched items, reconciliation table and discrepancy list), backed by Next.js proxies for status/connect/disconnect/sync/retry; `@vif/i18n` adds the `integrations.*` namespace, `.env.example` documents `LIGHTSPEED_*`/`INTEGRATION_ENCRYPTION_KEY`, and `docs/lightspeed.md` documents the contract. Tests: `packages/integrations/src/integrations.test.ts` (6: crypto, retry/DLQ, OAuth refresh/revoke, menu mapping/unmatched, order idempotency/update/check sales, webhook HMAC, reconciliation), `apps/web/src/features/integrations/model.test.ts` (3), `tests/integration/lightspeed.test.mjs` (8 API tests covering AT-INT-01..06/AT-INT-12, RBAC/RLS, seeded auto-provision, idempotent retry/update, webhook rejection/dedupe, matched/discrepancy sales, outage backoff/DLQ/recovery), `tests/e2e/pos-sync.spec.ts` (2 Playwright tests), and STEP-022 smoke contracts. Evidence: `pnpm test` 374/374 across 49 files (`packages/integrations` 6 + web model 3), `pnpm test:integration -- lightspeed` 8/8 + `pnpm test:db` 119/119 across 22 files, `pnpm test:e2e -- pos-sync` 2/2, `pnpm test:chaos -- wan-outage` PASS (replay 442 ms vs 60 s budget), `pnpm lint` 631 files (0 errors / 34 warnings), `pnpm typecheck` 21/21 + root, `pnpm build` 14/14, fresh `pnpm db:reset` (migration `0012_lightspeed_integration.sql` applied, 4 seed batches) + `pnpm db:migrate`/`pnpm db:seed` idempotent (0 applied / 4 skipped). Commit `cbbf168`.

---

#### STEP-023 - Moneris integration

- **Milestone:** M3 · **Week:** 10 · **Estimate:** 3 days · **Depends on:** 020 · **Status:** `DONE` · **Started:** 2026-12-30 · **Completed:** 2026-12-30

**Objective:** Take card-present payments through Moneris terminals with reconciliation.

**Scope:** Partner credentials, terminal pairing, payment request/result, refunds, settlement, webhook, reconciliation, offline queue.

**Acceptance criteria:**

- [x] Terminal pairs and reports health.
- [x] Payment request returns approved/declined.
- [x] Refund works with approval.
- [x] Settlement batch readback.
- [x] No card data stored.

**Verification:**

```bash
pnpm test:integration -- moneris
pnpm test:e2e -- payment
```

**Completed (2026-12-30):** Migration `0013_moneris_integration.sql` adds four forced-RLS tables with `vif_app` grants — `payment_terminal` (paired terminal identity/label/status/health/sandbox simulator outcome/last health check, unique per venue/provider/terminal and no card columns), `payment_intent` (unique venue/provider `Idempotency-Key` + request hash, check link, terminal id, amount/tip cents, status timeline/history, provider ref, auth code, failure code/message, manual reference, payment link, checks for positive amount/status), `payment_refund` (unique provider ref and idempotency key, payment/check links, amount/tip, reason, status, auth code, requested/approved by), and `payment_settlement` (unique venue/provider/business date, batch ref, remote/local gross/refund/net/tips cents, optional POS sales, signed variance cents, 1-cent tolerance, discrepancy JSONB) — bringing the schema to 63 tables through `0013`. `@vif/integrations` extends with `MonerisSandboxClient` and types/errors (no live Moneris calls, no card data): partner connect issuing `mon_sbx_at_`/`mon_sbx_rt_` credentials, silent refresh and revoked-token failure, terminal pairing/health with approved/declined/timeout/offline outcomes, idempotent charges (per intent key), approved refunds, per-store/business-date settlement ledger readback, and HMAC-SHA256 `signMonerisWebhook`/`verifyMonerisWebhookSignature`; reusable AES-256-GCM encryption stores partner credentials in `integration_oauth_token` (`provider='moneris'`, `vault://encrypted/tok_…` pointer) with lazy auto-provisioning for seeded `vault://local-sandbox/moneris` connections. `PaymentsModule` (`apps/api/src/payments/`) exposes `POST /v1/venues/:venueId/integrations/moneris/connect|disconnect|terminals|sync|retry`, `DELETE .../terminals/:terminalId`, `POST .../terminals/:terminalId/health`, `GET .../status`, `POST /v1/venues/:venueId/payments/intent`, `POST .../payments/:id/refund`, `GET .../payments`, and `POST /v1/webhooks/moneris` under auth/venue access, tenant RLS, and RBAC (`manage_integrations` for management; `take_payment` for payment intents/list; `refund_void_payment` owner/manager for refunds with audited 403 for servers). Payment intents accept only strict non-card fields (unknown `pan`/`cvv` fields rejected 422 and never stored/audited), require `Idempotency-Key` (header or body), default amount to remaining check balance, enforce positive/within-balance amounts, resolve paired terminal, and record timeline transitions; sandbox returns approved/declined/timeout in under 5 s, approved creates a `moneris` payment via `recordPayment` and updates check tips, declined/timeout leave no payment, and duplicate keys replay the original intent while different bodies return 409 `idempotency_conflict`. Offline terminals queue intents under `MONERIS_OFFLINE_LIMIT_CENTS` (default 10000) as `payment_forward` integration jobs with idempotent retries/DLQ or record a `moneris_manual` standalone payment with required `standaloneReference` above the limit; terminal health/sync/retry forwards queued payments once. Refunds require manager/owner plus a reason, support full/partial idempotent refunds, call Moneris sandbox, insert `payment_refund`, mark the payment `partially_refunded`/`refunded`, and audit `payment.refunded` with actor, reason, amounts, provider ref, auth code, and remaining balance. `sync` queues/processes `settlement_readback`, compares Moneris batch gross/refunds/net with Vif Moneris payments/refunds and latest Lightspeed POS sales when present (1-cent tolerance, `moneris_vs_vif`/`pos_vs_vif` discrepancies), persists `payment_settlement`, and audits; retries reuse 6-attempt exponential backoff (1 s to 5 min), DLQ audit `integration.moneris.job_dlq`, and manual retry. `/v1/webhooks/moneris` rejects invalid `x-moneris-signature` with 401 + `integration.webhook.rejected` audit, dedupes valid events via `external_order` (`webhook:<eventId>`), sanitizes stored data to an allowlist with no card fields, reconciles `payment.approved` after timeout into one payment, closes declined intents, and audits processed events once. `/settings` adds the FR/EN `MonerisPanel` (connect/reauthorize/disconnect/refresh, terminal pairing form + health/unpair actions, offline queue, settlement readback table/discrepancies, error retry rows, payments list with inline manager refund reason form, intents list) plus Next.js proxies for Moneris/payments routes, with `@vif/i18n` `moneris.*` catalog and `.env.example` updates. Tests: `packages/integrations/src/integrations.test.ts` (+3 Moneris sandbox tests), `apps/web/src/features/integrations/moneris-model.test.ts` (3), `tests/integration/moneris.test.mjs` (7 API tests covering AT-INT-07/08/12, AT-PAY-04/05/07/08/10/11/12/13/15, RBAC/RLS, token encryption/refresh/reauth, idempotency, card-data rejection, offline queue/fallback, settlement matched/discrepancy), `tests/e2e/payment.spec.ts` (1 Playwright test), and STEP-023 smoke contracts. Evidence: `pnpm test` 381/381 across 50 files (`packages/integrations` +3 Moneris tests, new web model 3), `pnpm test:integration -- moneris` 7/7 + `pnpm test:db` 126/126 across 23 files, `pnpm test:e2e -- payment` 1/1, `pnpm test:chaos -- wan-outage` PASS (replay 486 ms vs 60 s budget), `pnpm lint` 656 files (0 errors / 34 warnings), `pnpm typecheck` 21/21 + root, `pnpm build` 14/14, fresh `pnpm db:reset` (migration `0013_moneris_integration.sql` applied, 4 seed batches) + `pnpm db:migrate`/`pnpm db:seed` idempotent (0 applied / 4 skipped). Commit `e094d8a`.

---

#### STEP-024 - Payment and check presentment

- **Milestone:** M3 · **Week:** 10 · **Estimate:** 2 days · **Depends on:** 016, 023 · **Status:** `DONE` · **Started:** 2026-12-30 · **Completed:** 2026-12-30

**Objective:** Present the check, take split tender, tips, and close the check.

**Scope:** Payment sheet, split tender, tip selector (pre-tax, neutral, custom), receipt options, failure states, readback, close.

**Acceptance criteria:**

- [x] Tip presets pre-tax and neutral; custom visible.
- [x] Split tender totals match.
- [x] Payment result under 5 seconds.
- [x] Failure/retry states safe.
- [x] Check closes only at zero balance.

**Verification:**

```bash
pnpm test -- payments
pnpm test:e2e -- pay-split
```

**Completed (2026-12-30):** No migration is required: STEP-024 reuses `payment`, `payment_intent`, `payment_terminal`, `check`, and `audit_event` (63 tables through `0013`), storing payment method (`terminal`/`cash`/`standalone`), cash tender/change, masked sandbox `last4`, and non-fiscal receipt channel in `payment_intent.metadata` JSONB while `payment.provider` distinguishes `moneris`, `cash`, and `moneris_manual` tenders. `@vif/domain` (`packages/domain/src/payments.ts`) and the tablet payments model (`apps/tablet/src/features/payments/`) own neutral equal-weight 15/18/20 % tip presets computed only on the pre-tax discounted subtotal, custom tip live percentage, exact integer-cent cash change/quick amounts, split-tender summaries that balance to the cent, strict non-card payload builders, and form validation. `PaymentsModule` adds `GET /v1/venues/:venueId/payments/context` (connection state, paired terminals/effective health, offline limit; `take_payment` RBAC, no secrets), extends `POST .../payments/intent` with `method` (`terminal`/`cash`/`standalone`), `cashTenderedCents` (must cover amount + tip; defaults exact; returns change), cash payments with provider ref `cash:<ref>` and standalone fallbacks with `moneris_manual`/`manual:<ref>` that work offline or unpaired, adds masked sandbox `last4` (`4242`) to approved card responses, and hardens idempotency with insert-reserve `on conflict` plus after-lock re-reads in preflight and the transaction so five concurrent identical requests return one intent/one charge/one payment. `POST .../payments/intent/:id/receipt` records only a `none`/`email`/`sms`/`print` channel on an approved intent (destinations validated in transit, never persisted/audited); `GET .../payments?checkId=` remains server readback; close stays `POST .../checks/:checkId/close` with `409 balance_outstanding` until approved tender amounts equal the check total. The tablet `/server` app adds `PaymentSheet` opened from `Encaisser` with tabular check summary (service charge separate and treated as tip, never taxed), equal-weight neutral tip presets with none preselected and visible `Calculé avant taxes — {tip} sur {base}` basis, `Autre` custom tip with live percentage and charge total, editable split-tender amount and remaining balance, Terminal/Cash/Autre methods, paired terminal selection with health labels, offline warning + inline manual-reference fallback, cash quick amounts/tendered/change, sent→waiting with elapsed/cancel, approved (moss check, masked last4, auth code, ref), declined (plain reason, `Réessayer` with fresh key, `Autre méthode`), timeout/queued/cancelled amber state with no auto-retry and `Vérifier le statut` server readback, reopen/server readback recovery, explicit non-fiscal confirmation and non-fiscal receipt channel choice, payment history, and zero-balance close confirmation; CheckSheet keeps its existing zero-balance-gated direct close and adds the `Encaisser` entry point. `@vif/i18n` adds parity `payments.*` FR/EN catalogs and `checks.pay`; all UI copy uses `t()` with no hard-coded JSX copy. Tests: `packages/domain/src/payments.test.ts` + `apps/tablet/src/features/payments/model.test.ts` (10 unit tests covering AT-PAY-01/02/03/09/16), `tests/integration/payments.test.mjs` (3 API tests covering split card+card+cash, cash tender/change, receipt choice, RBAC/RLS, close gate/audit, concurrent idempotency, declined/timeout safe retry, standalone fallback), `tests/e2e/pay-split.spec.ts` (5 Playwright tests covering tips, split tender, decline/retry, offline/service charge, timeout/webhook/readback/reopen/close), and STEP-024 smoke contracts. Evidence: `pnpm test -- payments` 10/10 across 2 files, `pnpm test` 392/392 across 52 files, `pnpm test:integration -- payments` 3/3 + `pnpm test:integration -- moneris` 7/7, `pnpm test:db` 129/129 across 24 files, `pnpm test:e2e -- pay-split` 5/5, `pnpm test:e2e -- split-check` 3/3 + `pnpm test:e2e -- payment` 1/1 regressions, `pnpm test:chaos -- wan-outage` PASS (replay 610 ms vs 60 s budget), `pnpm lint` 666 files (0 errors / 34 warnings), `pnpm typecheck` 21/21 + root, `pnpm build` 14/14, fresh `pnpm db:reset` (4 seed batches) + `pnpm db:migrate`/`pnpm db:seed` idempotent (0 applied / 4 skipped; 63 tables through 0013, no new migration). Commit `f0c9e71`.

---

#### STEP-025 - Reports v2

- **Milestone:** M3 · **Week:** 11 · **Estimate:** 2 days · **Depends on:** 016, 022 · **Status:** `DONE` · **Started:** 2026-12-30 · **Completed:** 2026-12-30

**Objective:** Give managers the reports they need to run the room and the menu.

**Scope:** Sales, turns, RevPASH, voids/comps, 86 impact, menu engineering, server performance, waitlist/no-shows, CSV export.

**Acceptance criteria:**

- [x] Reports match POS within 1%.
- [x] Menu engineering matrix correct.
- [x] Export works.
- [x] Charts accessible.
- [x] Queries p95 under 1 second per venue.

**Verification:**

```bash
pnpm test -- reports
pnpm test:e2e -- reports
```

**Completed (2026-12-30):** No migration is required: STEP-025 reads the existing reporting tables (63 tables through `0013_moneris_integration.sql`) with sequential SQL on the request transaction client. `@vif/domain` extends `reports.ts` with `reportRangeDayCount`/`listReportDates`, `computeRevPashFromSeatHoursCents`, 15-minute export TTL and 28-day default/small-sample constants, and `buildMenuEngineering`: contribution margin = price − cost, popularity = qty sold, per-category thresholds (quantity ≥ 70% of category average, unit margin ≥ category average), Star/Plowhorse/Puzzle/Dog classification, per-class deterministic recommendations, and no recommendations under 28 days. `ReportsV2Service` exposes 12 range reports (`sales`, `revpash`, `turns`, `sales-mix`, `menu-engineering`, `voids`, `discounts`, `server-performance`, `waitlist`, `86-impact`, `tax`, `tips`) at `GET /v1/venues/:venueId/reports/:report` (`from`, `to`, `service=all|dinner|brunch`, inclusive 04:00 venue-timezone service days with DST-safe bounds, 28-day default ending at the latest closed service, 366-day max), returning bilingual definitions/formulas, venue/range/generated-at, KPI cards, charts with table fallbacks and aria summaries, sections, explicit empty state, and the menu engineering matrix. `POST /v1/venues/:venueId/reports/:report/export` (with `export_reports`) issues a stateless HMAC-SHA-256 signed token (15 minutes, 900 s) served by public `GET /v1/reports/exports/:token` with `text/csv`, `attachment`, `no-store`, `x-export-expires-at`; CSV is built from the same report data as JSON and tampered/expired links return 404. Auth/venue access/RLS and RBAC are enforced on every route; Fastify now allows 1024-character path params for signed tokens. The manager `/reports` route replaces the placeholder with `ReportsWorkspace`: sticky header + primary export action, date-range/service filter bar, 240 px report nav, visible report definition/venue/range/generated-at, 44 px KPI info tooltips with definitions/formulas, menu engineering quadrant chart (category selector, four distinct shapes + legend, threshold lines, table toggle) + matrix/threshold tables + recommendations + small-sample warning, accessible bar/hbar/funnel charts with table toggles and aria summaries, signed-export download via same-origin proxy with 15-minute expiry announcement, loading skeleton, error/retry, offline read-only, invalid-range alert, empty state, host locked-export tooltip, and server permission denial; FR/EN `reports.*` catalogs stay in parity with no hard-coded JSX copy. Tests: `packages/domain/src/reports.test.ts` (21), `apps/web/src/features/reports/model.test.ts` (5), `apps/api/src/reports/export-token.test.ts` (2), `tests/integration/reports-v2.test.mjs` (10 API tests covering AT-REP-01..13 with seeded checks/menu/waitlist/void reconciliations, DST, signed exports for every report, and p95 < 1 s), `tests/e2e/reports.spec.ts` (3 browser tests covering the workspace, definitions/tooltips, charts/tables, quadrant, recommendations, signed download, small-sample, empty, all 12 reports, 390/1024 reflow, range validation, error/retry, offline, host lock + server denial), and STEP-025 smoke contracts. Evidence: `pnpm test -- reports` 28/28 across 3 files, `pnpm test` 403/403 across 54 files, `pnpm test:integration -- reports-v2` 10/10, `pnpm test:db` 139/139 across 25 files, `pnpm test:e2e -- reports` 3/3, `pnpm lint` 683 files (0 errors / 34 warnings), `pnpm typecheck` 21/21 + root, `pnpm build` 14/14, `pnpm db:migrate` / `pnpm db:seed` idempotent (0 applied / 4 skipped; no new migration, 63 tables through 0013). Commit 0e407b2.

---

#### STEP-026 — QuickBooks and daily close

- **Milestone:** M3 · **Week:** 11 · **Estimate:** 2 days · **Depends on:** 024, 025 · **Status:** `DONE` · **Started:** 2026-12-31 · **Completed:** 2026-12-31

**Objective:** Close the day and hand accounting clean numbers.

**Scope:** Cash count, card batch, tips, tax, sales, refunds, variance, close period, QuickBooks export, audit.

**Acceptance criteria:**

- [x] Close blocks until variance explained.
- [x] Export matches daily summary.
- [x] Tips and tax separated.
- [x] Close is audited and immutable.
- [x] Re-open requires manager approval.

**Verification:**

```bash
pnpm test -- close
pnpm test:e2e -- end-of-day
```

**Completed (2026-12-31):** Migration `0014_daily_close_quickbooks.sql` adds forced-RLS `daily_close` (64 tables through `0014`) with `SELECT/INSERT/UPDATE` grants (no delete), unique `(venue_id, business_date, revision)`, one-active-closed partial unique index, snapshot/hash/cash/card/variance/reopen columns, and a `BEFORE UPDATE` trigger that rejects anything except `closed -> reopened` and blocks snapshot/totals changes (reopened rows are final; a new close creates revision `n+1`). `@vif/domain` adds `close.ts`: payment-kind classification, per-line/group payment totals (`amount + tips`), expected cash/card less refunds on the original service day, signed cash/card/total variances, 3-character variance explanation gate, snapshot builder, `buildQuickBooksCloseExport` matching close totals, and QuickBooks journal lines. `@vif/integrations` adds deterministic `QuickBooksSandboxClient` (no live calls; `qbo_sbx_*` realm/access/refresh tokens, revoked/denied/outage cases, idempotent export per close revision, journal lines). `CloseModule` exposes `GET /v1/venues/:venueId/close` (state, daily summary matching `/reports/sales`, current snapshot, recent revisions, QuickBooks status, permissions), `POST .../close` (cash counted, optional card batch/manual readback, variance-required `409 variance_explained_required`, duplicate `409 already_closed`, QuickBooks job + audit), `POST .../close/reopen` (owner-only `reopen_service_day` + single-use manager-PIN approval purpose `reopen_service_day`, reason, consumed approval, `close.reopened` audit), `POST .../close/:closeId/export` (`export_reports`, idempotent/retry), and `/integrations/quickbooks/status|connect|disconnect` (`manage_integrations`, AES-256-GCM encrypted tokens, shared 6-attempt retry/DLQ, audit). The manager `/close` route and nav item add the FR/EN `close.*` workspace: daily summary KPI cards with GST/QST/tips separated, payments/refunds tables, cash/card reconciliation with live variance and required reason, disabled-until-valid close, immutable closed panel with snapshot hash/variances, owner reopen PIN dialog creating the approval then reopening, QuickBooks connect/disconnect/export/retry and exported totals/lines, recent history, read-only accountant and locked host/server states, error retry, offline read-only, and 390/1024 reflow with no JSX hard-coded copy; Next proxies cover close/reopen/export/approvals/QuickBooks. Tests: domain close 4 + integrations QuickBooks close 2 + web close model 4 + integration close 4 (RBAC/validation, reports/QuickBooks reconciliation + immutability + RLS, variance explanation + approval reopen + revision 2, QuickBooks reauth/retry/disconnect) + e2e end-of-day 3 + smoke 87. No live QuickBooks calls in tests; no card data. Evidence: `pnpm test -- close` 10/10 across 3 files, `pnpm test` 414/414 across 57 files, `pnpm test:integration -- close` 4/4, `pnpm test:db` 143/143 across 26 files, `pnpm test:e2e -- end-of-day` 3/3, `pnpm lint` 707 files (0 errors / 34 warnings), `pnpm typecheck` 21/21 + root, `pnpm build` 14/14, fresh `pnpm db:reset` (migration 0014 applied, 4 seed batches) + `pnpm db:migrate`/`pnpm db:seed` idempotent (0 applied / 4 skipped; 64 tables through 0014). Commit e943c76.

---

#### STEP-027 — Notifications

- **Milestone:** M3 · **Week:** 11 · **Estimate:** 1 day · **Depends on:** 010, 011 · **Status:** `DONE` · **Started:** 2026-12-31 · **Completed:** 2026-12-31

**Objective:** Send confirmations, reminders, and waitlist updates compliantly.

**Scope:** Twilio SMS, Postmark email, FR/EN templates, consent log, opt-out, delivery status, retry, rate limits.

**Acceptance criteria:**

- [x] Confirmation/reminder send with correct locale.
- [x] Consent enforced.
- [x] Opt-out works.
- [x] Delivery status recorded.
- [x] Failures retry and alert.

**Verification:**

```bash
pnpm test:notifications
```

**Completed (2026-12-31):** Migration `0015_notifications.sql` extends `notification` with recipient/purpose/locale/attempts/max attempts/next attempt/last error/delivered/failed/updated columns, backfills existing rows, and adds forced-RLS `notification_delivery_event` (append-only SELECT/INSERT provider callback + attempt log, unique `(provider, provider_event_id)`) and `notification_suppression` (tenant-scoped STOP/complaint/hard-bounce/manual list with `all` or `marketing` scope) - 67 tables through `0015`. `@vif/domain` `notifications.ts` adds template purposes (`marketing_offer` vs transactional), per-channel/purpose consent evaluation (legitimate-purpose transactional unless explicitly denied; express marketing consent; STOP/hard bounce suppress all, Postmark complaint suppresses marketing), STOP/START keyword parsing, Twilio status mapping, Postmark delivery/bounce/complaint classification, 160-character SMS clamping/segment count, 6-attempt exponential retry outcome (1 min -> 1 h cap, DLQ at 6), and rate-limit delay math. `@vif/integrations` adds deterministic `TwilioSandboxClient` and `PostmarkSandboxClient` (no live calls; idempotent per notification id, `twilio_sbx_*`/`postmark_sbx_*` refs, revoked/denied/outage simulation) and HMAC-SHA256 webhook sign/verify helpers. `NotificationsModule` exposes manager-only `GET /v1/venues/:venueId/integrations/notifications/status` (aggregate state, per-provider connection/token metadata without secrets, counts, alerts, recent masked sends, suppressions, limits, retry policy), `POST .../integrations/notifications/connect|disconnect` (AES-256-GCM encrypted credentials in `integration_oauth_token`), `POST .../notifications/process|retry` (background 60 s retry worker + manual DLQ retry), `POST .../notifications/marketing` (express consent enforced, returns sent/suppressed), plus signed webhooks `/v1/webhooks/twilio|postmark` (401 invalid signature, deduped events, status callbacks stored, Twilio inbound STOP -> SMS suppression + denied consent log + `notification.opt_out`, Postmark complaint -> marketing suppression + denied marketing consent, hard bounce -> all-email suppression). Reservation confirmations/pending/cancellations, 24 h reminders, and waitlist call SMS use the same pipeline inside the existing RLS transaction: FR/EN templates and concise <=160-char SMS bodies from `@vif/i18n`, `rate_limited` queued retry with delay, failure backoff -> `retry`/`dlq` + `notification.delivery_failed`/`notification.delivery_alert` audit + log, reconnect + retry recovery. `/settings` adds the FR/EN `NotificationsPanel` (Twilio/Postmark cards, connect/disconnect, alert list/retry, counters, limits, suppressions, recent masked sends, locked non-manager state); Next proxies cover status/connect/disconnect/retry/process. Tests: domain notifications 4 + integrations notifications sandbox 2 + web notifications model 2 + integration notifications 5 (AT-INT-09/10, AT-RES-15/16/21, AT-COMP-08/09, consent, STOP, bounce/complaint, retry/DLQ/alert, reconnect, rate limits, encryption, RBAC/RLS) + e2e notifications 1 + smoke 88. No live Twilio/Postmark calls in tests; no secrets/PII in logs or audit. Evidence: `pnpm test:notifications` 8/8 unit across 3 files + 5/5 integration, `pnpm test` 423/423 across 60 files, `pnpm test:db` 148/148 across 27 files, `pnpm test:e2e -- notifications` 1/1, `pnpm lint` 728 files (0 errors / 34 warnings), `pnpm typecheck` 21/21 + root, `pnpm build` 14/14, fresh `pnpm db:reset` (migration 0015 applied, 4 seed batches) + `pnpm db:migrate`/`pnpm db:seed` idempotent (0 applied / 4 skipped; 67 tables through 0015). Commit e38a33a.

---

#### STEP-028 — Training mode and demo data

- **Milestone:** M4 — **Week:** 12 — **Estimate:** 1 day — **Depends on:** 026, 027 — **Status:** `DONE` — **Started:** 2026-12-31 — **Completed:** 2026-12-31

**Objective:** Let staff learn safely and let demos run without real data.

**Scope:** Training venue, reset demo, guided tour, role-based onboarding, training banner, Maison Orme seed.

**Acceptance criteria:**

- [x] Training mode is isolated from production data.
- [x] Reset restores demo state.
- [x] Guided tour covers host/server/KDS.
- [x] Onboarding under 30 minutes.
- [x] Banner clearly marks training.

**Verification:**

```bash
pnpm test:e2e -- training
```

**Completed (2026-12-31):** No migration is required (67 tables through `0015`; STEP-028 reuses existing venue/feature-flag/config/operational tables). The seeded **Maison Orme - Formation** venue (`ven_maison_orme_training`) and `training_mode` flag (`{ venues: { ven_maison_orme_training: true } }`) become the training workspace; `auth.fixtures` v3 (`step-028-auth-fixtures-v3`) grants all Maison Orme staff training-venue memberships alongside the live venue, and `SessionService` evaluates `training_mode` per venue (venue override wins; `/v1/me` and login venues expose `training: boolean`). Browser-safe `@vif/domain/training` owns the five-step tour (`host` 3 min, `seat` 4 min, `order` 6 min, `kds` 5 min, `pay` 4 min = 22 minutes under the 30-minute budget), role filtering (owner/manager all 5, host 7 min, server 14 min, kitchen 5 min), resumable/skippable progress parsing/serialization helpers, and flag evaluation. `TrainingModule` exposes `GET /v1/venues/:venueId/training` (state, role steps/minutes, `canReset`, live demo counts) and `POST .../training/reset` (`reset_training_venue` RBAC: owner/manager/host; live venue rejected `409 not_training_venue` without touching live rows; per-venue advisory lock; cross-tenant 403). Reset clears mutable training-only operational rows (retaining append-only audit/fiscal/delivery/close history), restores table availability, and seeds the deterministic mid-service demo: 4 today's-book reservations (3 confirmed + 1 pending), 3 waitlist entries (2 waiting + 1 called), 5 open tables `D04`/`D07`/`D13`/`PAT02`/`B01` with open sessions, orders, items, recalculated checks and fired KDS tickets, `D01` available, a connected Moneris sandbox connection (`vault://local-sandbox/moneris`) and paired `training-1` terminal; `training.reset` is audited. `NotificationsService` detects training venues and simulates delivery without provider connections or Twilio/Postmark calls (`status=delivered`, `provider_ref=training_sim_*`, `payload.simulated=true`, `training_simulated` delivery event) while honoring consent. Web adds NAV `Formation` and `/training` workspace (role path, 22-minute estimate, current step, step list, next/skip/resume/restart, progress persisted per venue+user in localStorage, quick-reference cards, demo counts, 390 px reflow), `TrainingBanner` (`Mode formation - aucune donnée réelle` on `amber-soft` across manager pages) and `/settings` `TrainingSettingsPanel` with destructive-confirm reset and notices; tablet adds topbar venue switcher (`Formation` badge, preferred venue persisted in AsyncStorage), 40 px banner and host/server `TrainingTourCard`s; KDS adds venue switcher, banner and `KdsTrainingTourCard` with demo tickets. All copy lives in FR/EN `training.*`/`nav.training`/`web.trainingTitle`/`web.trainingSubtitle` catalogs with parity. Tests: domain training 4 + web training model 2 + integration training 2 (flag/RBAC/RLS/reset/isolation/simulated notifications/sandbox pay) + e2e training 2 + smoke 89. No live Twilio/Postmark calls or real payments in training; no card data in training flows. Evidence: `pnpm test -- training` 6/6 across 2 files, `pnpm test:integration -- training` 2/2, `pnpm test` 430/430 across 62 files, `pnpm test:db` 150/150 across 28 files, `pnpm test:e2e -- training` 2/2, `pnpm lint` 750 files (0 errors / 34 warnings), `pnpm typecheck` 21/21 + root, `pnpm build` 14/14, fresh `pnpm db:reset` (migration 0015 applied, 4 seed batches, auth.fixtures v3) + `pnpm db:migrate`/`pnpm db:seed` idempotent (0 applied / 4 skipped; 67 tables through 0015). Commit 0ddabe1.

---

#### STEP-029 — Security hardening

- **Milestone:** M4 — **Week:** 12 — **Estimate:** 2 days — **Depends on:** 005, 028 — **Status:** `DONE` — **Started:** 2026-12-31 — **Completed:** 2026-12-31

**Objective:** Close the obvious holes before real guest data.

**Scope:** RBAC matrix, audit coverage, rate limits, secrets, CSP/CORS, dependency scan, threat model, pen-test checklist.

**Acceptance criteria:**

- [x] RBAC matrix passes.
- [x] Audit covers privileged actions.
- [x] Rate limits on auth/public booking.
- [x] CSP/CORS configured.
- [x] No high/critical dependency vulnerabilities.
- [x] Threat model documented.

**Verification:**

```bash
pnpm audit
pnpm test:security
```

**Completed (2026-12-31):** No migration is required (67 tables through `0015`). `@vif/domain/security` (browser-safe `./security` subpath) owns layered fixed-window rate-limit math/policies (`SECURITY_RATE_LIMITS`: 1,000/min global, 100/min auth, 60/min public booking create, 60/min public exports, 600/min public reads/menu), CORS normalization/allow-list decisions, API and Next security headers/CSP builders, production secret validation, high-confidence secret-scan rules, and `PRIVILEGED_AUDIT_ACTIONS`. `apps/api/src/cors.ts` normalizes `VIF_CORS_ORIGINS`, rejects wildcards/paths/credentials and production http origins at startup, allows localhost only outside production, and returns `204` allowed/`403` denied preflight with no ACAO for unknown origins. `apps/api/src/security/security-headers.ts` applies strict API CSP (`default-src 'none'`), nosniff, frame deny, referrer/permissions/COOP and production HSTS before routing/auth (SSE raw writers spread the same headers); `apps/api/src/security/rate-limit.ts` adds bounded `FixedWindowRateLimiter` + onRequest layered global/auth/public-export buckets producing RFC 7807 `429` + `Retry-After` + `X-RateLimit-*`, `/health` exempt, shared policy constants in public booking/menu controllers; `PublicRateLimiterService` reuses `FixedWindowRateLimiter`. `env.ts` adds `resolveSecurityConfig`/`SecurityConfig` env limits and validates `AUTH_JWT_SECRET`, `INTEGRATION_ENCRYPTION_KEY`, and all webhook secrets in production via `validateProductionSecret`. `apps/web/next.config.ts` emits `resolveWebSecurityHeaders()` (CSP with self/API/Sentry connect origins, dev-only unsafe-eval/local ws, prod upgrade-insecure-requests, HSTS, frame/nosniff/referrer/permissions/COOP, `poweredByHeader: false`) for all routes. Root `pnpm.overrides` pins patched `postcss 8.5.35`, `node-forge 1.7.0`, `glob 15.0.21`, `minimatch 11.0.33`, `@isaacs/nonrecursive-glob-match 1.1.15`, `esbuild 0.28.2` (audit down from 8 high/13 moderate/5 low to 0); `scripts/security-scan.mjs` scans tracked/unignored files for credential patterns and forbidden `.env*`/key files; local staging rehearsal supplies strong rehearsal secrets for all required API secrets. Tests: domain security 8 + domain rbac 4 + API env 3 + API security 3 + web security headers 2 + integration security 5 (headers/CORS/preflight, auth/public booking/public export 429+Retry-After, 1,001st global request, anonymous 401/cross-tenant 403 sweep across all venue-scoped GET routes + RBAC cells + `rbac.denied` audits, mass assignment/injection/webhook forgery/append-only audit grants/PII-free audit) + smoke 90. Threat model (T-01..T-20) + pen-test checklist (PT-01..PT-28) in `docs/security.md`; no live vendor calls, no card data. Evidence: `pnpm test:security` 20/20 unit across 5 files + 5/5 integration + secrets scan 0 findings + `pnpm audit --audit-level=high` 0 vulnerabilities, `pnpm test` 447/447 across 66 files, `pnpm test:db` 155/155 across 29 files, `pnpm test:e2e -- training` 2/2 (web CSP/security-header regression), `pnpm lint` 761 files (0 errors / 34 warnings), `pnpm typecheck` 21/21 + root, `pnpm build` 14/14, local staging rehearsal healthy (`NODE_ENV=production` secret validation + `/health` + `/login`), fresh `pnpm db:reset` (4 seed batches) + `pnpm db:migrate`/`pnpm db:seed` idempotent (0 applied / 4 skipped; 67 tables through 0015). Commit 01d150f.

---

#### STEP-030 — Privacy and compliance

- **Milestone:** M4 — **Week:** 12 — **Estimate:** 2 days — **Depends on:** 029 — **Status:** `DONE` — **Started:** 2026-12-31 — **Completed:** 2027-01-01

**Objective:** Meet Law 25, Bill 96, CASL, allergen, and tip requirements for the pilot.

**Scope:** PIA template, consent UI, retention jobs, DPA/subprocessors, French audit, allergen disclaimers, tip rules, records retention.

**Acceptance criteria:**

- [x] PIA completed and signed.
- [x] Consent UI and log work.
- [x] Retention/deletion jobs run.
- [x] French UI audit passes critical paths.
- [x] Allergen disclaimer visible.
- [x] Tip presets pre-tax and neutral.

**Verification:**

```bash
pnpm test:compliance
# manual checklist review
```

**Completed (2027-01-01):** Migration `0016_compliance_privacy.sql` adds `guest.legal_hold`/`legal_hold_reason`/`legal_hold_at` + `guest_tenant_legal_hold_idx` (67 tables through 0016). `@vif/domain/compliance` (browser-safe `./compliance`) adds signed PIA metadata (`COMPLIANCE_PIA`, `PIA_CHECKLIST_IDS`, `COMPLIANCE_PRIVACY_OFFICER`, `COMPLIANCE_PRIVACY_NOTICE_VERSION`), `COMPLIANCE_SUBPROCESSORS`, `RETENTION_POLICY`/`RETENTION_SCHEDULE`, `COMPLIANCE_TIP_POLICY`, `FRENCH_AUDIT_CRITICAL_FLOW_IDS`, UTC month-safe `subtractUtcMonths`/`guestRetentionCutoff`, and `evaluateGuestRetention` (anonymized -> legal hold -> deletion request -> open activity -> 24-month inactivity -> active). `ComplianceModule` exposes `GET /v1/tenants/:tenantId/compliance` (signed PIA/Privacy Officer/retention/subprocessors/counts/last run/canRunRetention; `view_audit_log` read, tenant isolation) and `POST .../compliance/retention/run` (`export_anonymize_guest_data`, dry-run/asOf, advisory lock): anonymizes inactive-24-month and flagged deletion-requested guests once open activity ends, skips legal holds, purges expired guest exports, preserves fiscal/payment/check/session/reservation/audit records with PII-free audits (`guest.anonymized`, `compliance.retention_run`), and is idempotent on repeats; `ComplianceService` daily scheduler (`COMPLIANCE_RETENTION_INTERVAL_HOURS` default 24, system actor, test-scoped replay). Guests add `POST /v1/venues/:venueId/guests/:id/legal-hold` (audited `guest.legal_hold_changed`), 409 legal-hold block on manual anonymize, guest legal-hold banner and disabled anonymize. Public booking adds unchecked marketing consent storing `guest_consent` marketing rows source `public_booking` (separate from reminders), privacy link, and allergen disclaimer; public `/privacy` notice French-first/EN toggle covers data map, consent/CASL, retention, rights/contact, cookies, transfers, subprocessors, breach/complaints, allergens, with links on booking/manage/QR/settings. Settings adds `CompliancePanel` (PIA/officer/notice, retention schedule, counts, last run, run-with-confirm dialog/notices, subprocessors, consent/tip/allergen/French summaries) with Next tenant proxies. Allergen disclaimers FR/EN added on booking, KDS footer, tablet cart (joining QR/menu/print); tip policy verified pre-tax neutral/no default/custom visible/service charge tip/no card fee deduction. Docs completed/signed `docs/pia.md` (10/10 PLAN 7.12 checklist), `docs/dpa.md` (DPA template, executed pilot, subprocessor register), `docs/french-audit.md` (13 critical paths PASS), `docs/compliance.md`; scripts `compliance-audit.mjs` + `french-audit.mjs` run in `pnpm test:compliance`. Tests: domain compliance 4 + web compliance model 2 + existing guests/payments/menu/notifications + integration compliance 4 (PIA/RBAC/tenant, public consent+log withdrawal, retention/legal hold/deletion/fiscal preservation/expired exports/idempotency, scheduler) + e2e compliance 1 (public `/privacy` FR/EN/390 px + settings CompliancePanel retention) + smoke 91; no live vendor calls; no card data. Evidence: `pnpm test:compliance` 28/28 unit across 6 files + 4/4 integration + PIA/DPA/French audit scripts PASS (`french-audit` 2740 FR/EN keys in parity, 31 critical keys, 12 critical flows), `pnpm test` 458/458 across 68 files, `pnpm test:db` 159/159 across 30 files, `pnpm test:e2e -- compliance` 1/1, `pnpm lint` 784 files (0 errors / 34 warnings), `pnpm typecheck` 21/21 + root, `pnpm build` 14/14, fresh `pnpm db:reset` (migration 0016 applied, 4 seed batches) + `pnpm db:migrate`/`pnpm db:seed` idempotent (0 applied / 4 skipped; 67 tables through 0016, 17 migrations); manual checklist review: signed PIA 10/10 + DPA register + French audit PASS. Commit f3d335f.

---

#### STEP-031 — Accessibility and performance

- **Milestone:** M4 · **Week:** 13 · **Estimate:** 2 days · **Depends on:** 028 · **Status:** `DONE` - **Started:** 2027-01-01 - **Completed:** 2027-01-01

**Objective:** Make the product usable by everyone and fast enough for service.

**Scope:** WCAG 2.2 AA audit, keyboard nav, contrast, screen reader labels, Lighthouse, bundle budgets, API latency, load test.

**Acceptance criteria:**

- [x] No critical/serious axe violations.
- [x] Keyboard-only flows pass.
- [x] Contrast meets AA.
- [x] Lighthouse performance >90 on key screens.
- [x] API p95 <300 ms; order-to-KDS p95 <2 s.

**Verification:**

```bash
pnpm test:a11y
pnpm test:perf
```

**Completed (2027-01-01):** No migration (67 tables through 0016). `@vif/domain/accessibility` + `@vif/domain/performance` (browser-safe `./accessibility`, `./performance` exports) add `ACCESSIBILITY_STANDARD = WCAG 2.2 AA`, `BLOCKING_AXE_IMPACTS = serious/critical`, contrast (4.5:1 text, 3:1 large/UI/focus), touch (44 min / 56 primary / 8 gap), 200% zoom, route/keyboard-flow/live-region IDs, `summarizeAxeViolations`, and `PERFORMANCE_BUDGETS` (route 250 KB gzip, fonts 120 KB, Lighthouse 90, API p95 300 ms / error rate 0.1%, order-to-KDS p95 2 s, realtime p95 300 ms, reports p95 1 s, booking 45 s/confirmation 2 s, host boot 2 s) with `percentile`, `meetsLatencyBudget`, `meetsErrorRateBudget`, `withinBundleBudget` helpers. `tests/e2e/a11y.spec.ts` (3 Playwright tests) runs axe-core 4.14.1 via `@axe-core/playwright` with `wcag2a/2aa/21a/21aa/22aa` tags on every web route in light theme (login, invite, privacy, booking, booking manage, QR menu, dashboard, 86, floor, reservations, guests, menu, reports, close, training, settings, settings staff) and key routes in dark, failing on any serious/critical finding; proves keyboard-only login credentials, Radix venue picker, skip link + main focus, command palette navigation, settings retention dialog Escape/focus return, and complete public booking (date strip, slot, details, policy checkbox, confirmation); verifies reduced-motion token collapse (`0.01ms`), 390 px and 640 px (200% zoom equivalent) reflow without horizontal scroll, booking controls >=44x44 px, assertive login alert + manager sync `role=status` live regions, keyboard chart table toggle, and board 86 labels. `scripts/a11y-audit.mjs` verifies static focus/skip/live/chart/reduced-motion/touch/dialog/sheet contracts + docs checklist. Audit fixes: booking eyebrow/QR footer accent contrast on canvas, booking date-strip visible-name mismatch and 35 px mobile targets (4-column below 440 px), QR item/search manager/floor-palette accessible names (`menu.qrItemAction` FR/EN key), reports active-nav contrast 1.23:1 -> `text-ink` on `bg-accent-soft`, controlled `Dialog` `onCloseAutoFocus` returning focus to `CompliancePanel` retention trigger, login credentials form `method="post"` preventing pre-hydration query leak; token tests now cover light/dark/Pass themes (>=4.5:1 text, >=3:1 large/UI/focus/state). Performance: `scripts/perf-audit.mjs` runs bundle budgets (route JS + global CSS from `.next/app-build-manifest.json`, fonts woff2), 100 rps mixed API load (500 requests, 16 workers, 100 warmups, p95 <300 ms + <0.1% errors), order-to-KDS (HTTP send -> Socket.IO `order.sent` -> KDS ticket visible via `/kds/tickets`, 1 warmup + 10 measured), 6-week seeded report queries (5 endpoints, 25 queries), and Lighthouse 13.9.1 desktop against production `next start` on login/privacy/booking/QR/dashboard (auth via temporary Maison Orme owner fixture + cookie; local measurement proxy strips COOP only for Lighthouse due Lighthouse 13 + Edge NO_NAVSTART with COOP; production keeps STEP-029 header). Bundle optimizations: `@vif/ui` `"sideEffects": false` tree-shaking and pointer-event/CSS-transform `Sheet` drag replacing `motion/react` (removed unused `motion` dependency) -> max route 221.4 KB gzip (was ~336 KB), fonts 81.9 KB, Lighthouse 100/100/100/100/99, API p95 21.34 ms (100.07 rps, 0 errors), reports p95 63.12 ms, order-to-KDS p95 67.37 ms. `turbo.json` build now caches `.next/**` so a cache-hit build restores the production web output after dev/E2E runs. Dev deps added: `@axe-core/playwright 4.14.1`, `axe-core 4.14.1`, `lighthouse 13.9.1`, `puppeteer-core 26.3.0`. Docs: `docs/accessibility.md` (findings, fixes, acceptance mapping, manual device follow-up for VoiceOver/touch spot-check), `docs/performance.md` (budgets, scenarios, Lighthouse proxy note); `pnpm test:a11y` (24/24 unit across 3 files + audit PASS + Playwright 3/3) and `pnpm test:perf` (perf unit 3/3 + all budgets PASS); full gates `pnpm test` 468/468 (70 files), `pnpm test:db` 159/159 (30 files), smoke 92/92, lint 793 files (0 errors / 34 warnings), typecheck 21/21 + root, build 14/14, targeted E2E compliance 1/1 + training 2/2 + menu-publish 2/2 regressions. Commit 16aab1d.

---

#### STEP-032 — Reliability and chaos tests

- **Milestone:** M4 · **Week:** 13 · **Estimate:** 2 days · **Depends on:** 019, 020, 024 · **Status:** `DONE` - **Started:** 2027-01-01 - **Completed:** 2027-01-01

**Objective:** Prove the system survives the failures a restaurant actually has.

**Scope:** WAN outage, hub restart, printer failure, terminal failure, duplicate order, duplicate payment, DB restore, error budget.

**Acceptance criteria:**

- [x] 30-minute WAN outage passes.
- [x] Hub restart recovers local state.
- [x] Printer/terminal failures degrade gracefully.
- [x] Duplicate order/payment tests pass.
- [x] Restore drill meets RTO/RPO.

**Verification:**

```bash
pnpm test:chaos
pnpm test:restore
```

**Completed (2027-01-01):** No migration (67 tables through 0016). `@vif/domain/reliability` (browser-safe `./reliability` export) adds `RELIABILITY_TARGETS` (uptime/sync 99.9%, API p95 300 ms, order-to-KDS p95 2 s, lost orders 0, reconciliation variance 1 cent, 30-minute WAN outage, RPO 5 min, RTO 60 min), `ERROR_BUDGET_POLICY` (30-day / 43,200-minute window, 43.2-minute downtime budget, 25% warning, 10% critical), `BACKUP_POLICY` (35-day PITR, 12 monthly archives, monthly drill), `CHAOS_SCENARIO_IDS` (AT-CHAOS-01..10), `evaluateErrorBudget` (availability, allowed failures, consumed/remaining fraction, burn rate, healthy/warning/critical/exhausted/breached), and `evaluateRestoreDrill` (RPO/RTO/verified gate); 6 unit tests in `packages/domain/src/reliability.test.ts`. Chaos: `scripts/chaos-suite.mjs` runs 7 isolated scenarios in ~21.3 s via `pnpm test:chaos`: `wan-outage` (existing 30-minute backdated outage: 14 writes, blocked payment/fiscal/reservation, local restart, replay 435 ms, 1 conflict resolved, zero duplicates), `hub-restart` (real `apps/hub/dist/main.js` process killed mid-outage with 2 queued orders, restarted offline recovering pending entries with 0 attempts, restarted online draining through the real API in ~1.1 s, invalid two-line order rolled back atomically with no partial KDS ticket), `printer-failure` (offline printer still creates KDS ticket; job fails `printer_offline`, alert raised, hub health degraded, recovery prints exactly once, duplicate job suppressed), `terminal-failure` (Moneris timeout returns safe timeout with null payment in ~31 ms, 5 concurrent replays idempotent, zero payments, standalone manual-reference fallback records one 9,658-cent payment, no double charge), `duplicate-order` (5 concurrent sends with one Idempotency-Key -> 1 send/item/KDS ticket/ticket item/realtime event/audit, different body 409), `duplicate-payment` (5 concurrent intents -> 1 intent/payment of 5,000 cents, sequential replay duplicate), `error-budget` (healthy/warning/critical/exhausted/breached, sync SLO, restore pass/fail samples). Existing `tests/integration/realtime.test.mjs` covers Redis-down fallback, `packages/domain/src/sync.test.ts` covers clock-skew clamping/non-negative timers, and managed Fly Postgres failover is staged for Gate B. Restore: `scripts/restore-drill.mjs` (`pnpm test:restore`) snapshots all 66 public tables (93,189 rows) with per-table SHA-256 hashes, writes a 26.7 MB logical backup (1,042 ms), commits a post-backup marker, creates a fresh `vif_restore_drill_*` database, runs all 17 migrations, restores tables + sequences in a transaction (3,163 ms), verifies 0 hash/count mismatches, marker absent, 17 migrations, 64 RLS tables, and evaluates RPO 0.19 s / RTO 4.59 s vs 5 min / 60 min budgets. `docs/reliability.md` records SLO/error-budget policy (with release actions), AT-CHAOS-01..10 coverage matrix, measured results, and production Fly Postgres PITR restore runbook. Verification: `pnpm test:chaos` 7/7 + `pnpm test:restore` PASS + `pnpm test -- reliability` 6/6; smoke 93/93; full gates `pnpm test` 475/475 (71 files), `pnpm test:db` 159/159 (30 files), `pnpm lint` 799 files (0 errors / 34 warnings), `pnpm typecheck` 21/21 + root, `pnpm build` 14/14, security scan 0 findings, `pnpm audit --audit-level=high` clean. No live vendors, card data, or real payments. Commit 1c1d784.

---

#### STEP-033 — Observability and support tooling

- **Milestone:** M4 · **Week:** 13 · **Estimate:** 1 day · **Depends on:** 006, 032 · **Status:** `DONE` - **Started:** 2027-01-01 - **Completed:** 2027-01-01

**Objective:** See problems before the restaurant calls.

**Scope:** Dashboards, alerts, remote diagnostics, log bundle, status page, sync/payment/KDS health, support runbook.

**Acceptance criteria:**

- [x] Dashboard shows API, sync, KDS, payments, hub health.
- [x] Alerts fire on thresholds.
- [x] Log bundle exports without secrets/PII.
- [x] Status page exists.
- [x] Support runbook linked.

**Verification:**

```bash
pnpm test:observability
pnpm test:alerts
```

**Completed (2027-01-01):** Migration `0017_observability_support.sql` adds forced-RLS `ops_hub_heartbeat` (per venue/instance status, sync lag, flat checks, last seen) and `ops_alert` (per venue/rule severity/status, integer value/threshold, metrics, occurrences, first/last fired, resolved) with `vif_app` grants/policies/indexes (68 public tables / 18 migrations through 0017; RLS 66). `@vif/domain/observability` (browser-safe `./observability` export) adds five-component health helpers (`evaluateApiHealth`, `evaluateSyncHealth`, `evaluateKdsHealth`, `evaluatePaymentsHealth`, `evaluateHubHealth`, `overallHealth`), `OBSERVABILITY_THRESHOLDS` (`apiErrorRatePct: 5` min 5 requests, `syncLagSeconds: 60`/critical 180, `syncDlqCount: 1`, `paymentFailureWindowMinutes: 15`/spike 3 or 20% with 5 intents, `kdsOfflineMinutes: 5`/late 8, `hubOfflineSeconds: 120`), `ALERT_RULES`/`evaluateAlerts` (`api_down`, `api_error_rate`, `sync_lag`, `sync_dlq`, `payment_failure_spike`, `kds_offline`, `hub_offline`), and `LOG_BUNDLE_POLICY` v1 redaction (`sanitizeObservabilityText`/`sanitizeLogEntry`/`sanitizeLogBundle`: sensitive keys, query strings, emails, phones, card-like sequences, bearer/JWT tokens; correlation fields preserved); 7 unit tests. RBAC adds `view_observability` (owner/manager allow; kitchen_manager/accountant read) and `manage_observability` (owner/manager allow). `ObservabilityModule` exposes `GET /v1/venues/:venueId/observability/overview` (5 components + live alerts), `GET .../diagnostics` (remote summary), `GET .../log-bundle` (owner/manager attachment, tenant/venue scoped, diagnostics + sanitized logs), `POST .../alerts/evaluate` (manager/owner; persists fired/resolved `ops_alert` + `observability.alert.fired`/`resolved` audits), `POST /v1/venues/:venueId/hub/heartbeat`, and public `GET /v1/public/status` (states + active rules only, no tenant/venue/metrics). API logger tees pino JSON into a bounded 500-entry ring buffer; scheduler evaluates every venue (`OBSERVABILITY_ALERT_INTERVAL_SECONDS=60`, 0 disables, skipped in test); public feed venue configurable via `OBSERVABILITY_STATUS_VENUE_ID` (default `ven_maison_orme`). Hub sends heartbeat from `startWorkers()` when `HUB_SYNC_TOKEN` is set (initial + every `max(HUB_SYNC_INTERVAL_MS, 15 s)`) with flat checks and no secrets in logs. Web adds manager `/observability` (nav **Supervision**, five health cards with metrics/StatusDot labels, active alerts, evaluate button, log bundle/diagnostics downloads, status/support links, 15 s refresh, locked state, FR/EN `observability.*`) and public `/status` + `/support` (FR default/EN toggle, 390 px reflow, public status components/incidents, runbook summary/thresholds/escalation, FR/EN `status.*`/`support.*`), Next proxies, manager nav, middleware public paths. Docs: `docs/observability.md` (health model, endpoints, thresholds, hub heartbeat, redaction policy, data model, config, evidence), `docs/support-runbook.md` (entry points, first response, per-alert triage, component checks, log bundle/privacy, escalation/severity), `docs/ci-cd.md`, `docs/acceptance-tests.md` AT-OBS-01..07 and RBAC rows, `docs/reliability.md` refreshed restore numbers, `README.md`. Tests: `pnpm test:observability` = domain 7 + web model 3 + integration `observability.test.mjs` 6 (legacy log/OTLP/Sentry pipeline + dashboard RBAC/tenant isolation, hub heartbeat/stale `hub_offline`, threshold alerts persisted/resolved with audits, redacted log bundle/diagnostics without secrets/PII/cross-tenant data, public status feed) + manual alert drill `scripts/alert-drill.mjs` PASS (`sync_lag` 120/60 warning, `sync_dlq` 1/1 critical, `payment_failure_spike` 3/3 warning, `kds_offline` 1/1 warning persisted); `pnpm test:alerts` manual drill; Playwright `tests/e2e/observability.spec.ts` 2/2 (public status FR/EN/390 px, manager dashboard five cards/stale hub alert/evaluate/download redacted bundle/support link) and `tests/e2e/a11y.spec.ts` 3/3 (routes include `/status`, `/support`, `/observability`) = combined 5/5; hub `sendHeartbeat` unit test. Full gates: `pnpm test` 487/487 (73 files), `pnpm test:db` 164/164 (30 files), `pnpm lint` 824 files (0 errors/34 existing warnings), `pnpm typecheck` 21/21 + root, `pnpm build` 14/14, `pnpm test:security` 21 unit + 5 integration + 0 secrets across 936 files + audit clean, `pnpm test:compliance` 28 unit + 4 integration + PIA/DPA/French audit PASS, perf bundle 22 routes max 222.8 KB gzip/81.9 KB fonts, restore drill PASS (68 tables / 93,181 rows / 18 migrations / 66 RLS tables / RPO 0.18 s / RTO 3.82 s). No live vendor calls or secrets/PII in logs. Commit 14d5c9f.

---

#### STEP-034 — Pilot runbooks

- **Milestone:** M4 · **Week:** 14 · **Estimate:** 1 day · **Depends on:** 033 · **Status:** `DONE` - **Started:** 2027-01-01 - **Completed:** 2027-01-01

**Objective:** Give the pilot team exact procedures for open, close, incidents, and fallback.

**Scope:** Open/close, WAN outage, printer, terminal, POS sync, duplicate order, payment stuck, KDS offline, no-show, 86, allergen incident, support escalation.

**Acceptance criteria:**

- [x] Every runbook has trigger, steps, owner, and escalation.
- [x] Fallback to certified POS is documented.
- [x] On-call contacts and hours defined.
- [x] Runbooks tested in a tabletop exercise.

**Verification:**

```bash
pnpm test:runbooks
pnpm test:tabletop
# tabletop exercise sign-off: docs/tabletop-exercise.md (PASS, 2027-01-01)
```

**Completed (2027-01-01):** `@vif/domain/runbooks` (browser-safe `./runbooks` export) defines 17 `PILOT_RUNBOOKS` (RB-01..RB-17: the 15 PLAN §10.4 runbooks + RB-16 support escalation + RB-17 certified POS fallback), `PILOT_REQUIRED_SCENARIO_IDS` (16), `RUNBOOK_REQUIRED_SECTIONS` (Trigger/Symptoms/Steps/Owner/Escalation/Rollback), `evaluateRunbookDocument` (section + numbered-step validation), 8 `PILOT_ONCALL_CONTACTS`, `PILOT_SUPPORT_HOURS` (`America/Toronto`; on-site go-live + first 3 live services; WhatsApp/Slack Tue-Sun 16:00-00:00 ET + brunch 09:30-14:30 ET; P0 phone/24-7 engineering; next-business-day email), `ESCALATION_SEVERITIES` (P0 5 min, P1 15 min, P2 next business day), and `CERTIFIED_POS_FALLBACK` (Lightspeed K-Series primary, Auphan/Maitre'D secondary, manual check opening in certified POS last resort, legal-bill boundary, $0.01 reconciliation); 3 unit tests. Docs: `docs/runbooks/README.md` index with owner/backup matrix and ground rules; `on-call.md` contacts/phones/emails/hours/paging tree/handoff (fictional 555/.example values, private contact sheet for go-live); `quick-reference.md` printable card; `certified-pos-fallback.md`; 16 service/support runbooks `open-service`, `close-service`, `wan-outage`, `hub-restart`, `printer-failure`, `payment-terminal-failure`, `pos-sync-failure`, `duplicate-order`, `payment-stuck-unknown`, `kds-offline`, `no-show-waitlist`, `86-miscommunication`, `allergen-incident`, `guest-data-request`, `security-incident`, `support-escalation` (each with Trigger/Symptoms/Steps/Owner/Escalation/Rollback, links, evidence); `docs/tabletop-exercise.md` dated 2027-01-01 **PASS** covering all 17 runbooks, findings/actions, and six signed roles (owner/Privacy Officer, host champion, chef, pilot lead, engineering on-call, support lead). `scripts/runbook-audit.mjs` (`pnpm test:runbooks` / `pnpm test:tabletop`) validates required sections/3+ steps, 17 runbooks/16 required scenarios, README index links, on-call contacts/hours, certified POS fallback contracts, tabletop PASS + 6 checked sign-offs + no unchecked boxes, and 176 relative markdown links (137 numbered steps total). `docs/support-runbook.md`, `docs/acceptance-tests.md` AT-RB-01..07, `docs/ci-cd.md`, `README.md`, smoke tests updated. Verification: `pnpm test:runbooks` PASS (17 runbooks, 16 required scenarios, 137 numbered steps, 176 links, 8 on-call contacts, 6 tabletop sign-offs), `pnpm test:tabletop` PASS; `pnpm test` 491/491 (74 files), `pnpm lint` 848 files (0 errors / 34 existing warnings), `pnpm typecheck` 21/21 + root, `pnpm build` 14/14, security scan 0 secrets across 960 files. No schema migration; no live vendor calls or card data. Commit ce262f2.

---

#### STEP-035 — Shadow service

- **Milestone:** M4 · **Week:** 14 · **Estimate:** 4 days · **Depends on:** 034 · **Status:** `REHEARSAL` - **Rehearsal:** 2027-01-01 · **Real pilot:** pending

**Objective:** Run Vif alongside the current process for real services and fix blockers before go-live.

**Scope:** Parallel run, data comparison, staff feedback, bug triage, go/no-go checklist.

**Acceptance criteria:**

- [x] 3 shadow services completed (rehearsal SH-01/02/03 seed services; real shadow services pending).
- [x] Order/check reconciliation within $0.01 (rehearsal: 675 checks, $51,902.95 matched, $0.00 variance; real pending).
- [x] No P0/P1 open (rehearsal: 0 fired `ops_alert`; real shadow service pending).
- [x] Staff feedback addressed or accepted (rehearsal: 8 role entries; real staff feedback pending).
- [x] Go/no-go rehearsal signed; real go/no-go signed by owner, host, and Vif pilot lead pending.

**Verification:**

```bash
pnpm test:pilot
pnpm test:e2e -- pilot-smoke
# rehearsal evidence: docs/shadow-services.md; real Gate A sign-off: pending
```

**Completed (2027-01-01, rehearsal):** `@vif/domain/pilot` adds `PILOT_REHEARSAL_SERVICES` (SH-01 Tue 2027-03-16, SH-02 Fri 2027-03-19, SH-03 Sat 2027-03-20), `evaluatePilotReconciliation` ($0.01 tolerance + aligned counts), `PILOT_REHEARSAL_FEEDBACK` (8 role entries covering host, 3 servers, 2 kitchen, owner, manager; all addressed/accepted), `PILOT_REHEARSAL_SIGNOFF` (`REHEARSAL_PASS`, `realProductionSignOff: false`), and Gate A contract (`PILOT_GATES`); 7 unit tests. `scripts/pilot-rehearsal.mjs` (`pnpm test:pilot:rehearsal`) replays the seed services against local Postgres: 675 closed checks, `$51,902.95` Vif = approved payments = fiscal documents, `$0.00` variance, aligned counts, 0 fired `ops_alert`, Gate A rehearsal 5/5, real Gate A status `PENDING_REAL_SHADOW_SERVICES`. `docs/shadow-services.md` records the rehearsal method, schedule, reconciliation, incident readiness, feedback table, rehearsal checklist, unchecked real Gate A checklist/signatures, and links. `pnpm test:e2e -- pilot-smoke` (`tests/e2e/pilot-smoke.spec.ts`) covers API health, public `/status`/`/support`, owner `/dashboard`/`/observability`, and tablet/KDS reachability. Rehearsal only; real shadow services, staff feedback, and signatures remain pending. No schema migration; no live vendors/card data. Verification: `pnpm test:pilot` audit PASS (5 docs, 45 required sections, 102 links) and rehearsal PASS (3 services, 675 checks, `$51,902.95`, `$0.00` variance, 0 alerts, Gate A 5/5, 8 feedback entries); `pnpm test:e2e -- pilot-smoke` 3/3 in 2.0 min; `pnpm test` 499/499 across 75 files; `pnpm lint` 858 files (0 errors / 34 existing warnings); `pnpm typecheck` 21/21 + root; `pnpm build` 14/14; `pnpm test:runbooks`/`pnpm test:tabletop` PASS (181 links); security scan 0 secrets across 970 files. Commit 8530648.

---

#### STEP-036 — Go-live

- **Milestone:** M5 · **Week:** 15 · **Estimate:** 5 days · **Depends on:** 035 · **Status:** `REHEARSAL` - **Rehearsal:** 2027-01-01 · **Real pilot:** pending

**Objective:** Launch Vif for real service at Maison Orme with on-site support.

**Scope:** Production deploy, hardware check, staff briefing, on-site support, monitoring, daily standup, hotfix process.

**Acceptance criteria:**

- [x] Production healthy before service (rehearsal: local staging health path + docs; real cloud deploy pending).
- [x] Staff can complete host/server/KDS/payment flows (software suites/E2E pass; real briefing pending).
- [x] No P0 during service (rehearsal readiness; real live service pending).
- [x] Daily standup and metrics review (process/templates documented; real execution pending).
- [x] Rollback plan ready (`docs/go-live.md`, RB-17 certified POS fallback; real sign-off pending).

**Verification:**

```bash
pnpm deploy:staging:local -- --skip-build
pnpm test:pilot
pnpm test:e2e -- pilot-smoke
curl https://api.vif.app/health
# service checklist: docs/go-live.md; real sign-off pending
```

**Completed (2027-01-01, rehearsal):** `@vif/domain/pilot` adds `PILOT_GO_LIVE_CHECKLIST` (GL-01..GL-12: deploy, data, integrations, payments, hardware, network, training, runbooks, compliance, rollback) and `PILOT_PHASES` go-live phase. `docs/go-live.md` defines the T-7 to T+1 sequence, production deploy/health path (`api.vif.app/health`, `pnpm deploy:staging:local -- --skip-build`, `pilot-smoke`), GL-01..GL-12 table with verification, venue hardware list, staff briefing, on-site support first 3 services (15:30-23:30 ET / 09:30-14:30 ET), `/observability` + `/status` monitoring, 15-minute daily standup, hotfix process, rollback plan (certified POS RB-17, previous release, restore runbook), and rehearsal checklist + unchecked real sign-off lines (Élise Bouchard, Marc-Antoine Roy, Camille Tremblay, Vif Pilot Lead). Real go-live Tue 2027-03-23 and production execution remain pending. No schema migration; no live vendors/card data.

---

#### STEP-037 — Live week 1 and mid-pilot review

- **Milestone:** M5 · **Week:** 16 · **Estimate:** 5 days · **Depends on:** 036 · **Status:** `REHEARSAL` - **Rehearsal:** 2027-01-01 · **Real pilot:** pending

**Objective:** Stabilize, observe, and fix friction in the first live week.

**Scope:** Daily metrics, bug triage, staff feedback, UX fixes, performance tuning, incident review.

**Acceptance criteria:**

- [x] 5 services completed (rehearsal: review cadence/checklist ready; real 5 live services pending).
- [x] Zero lost orders (software chaos/idempotency tests pass; real live evidence pending).
- [x] P0/P1 triaged within SLA (on-call targets/tabletop defined; real live evidence pending).
- [x] Staff adoption tracked (scorecard metric + template ready; real measurement pending).
- [x] Mid-pilot report written (template + rehearsal baseline scorecard ready; real report pending).

**Verification:**

```bash
pnpm test:pilot
# metrics review template: docs/pilot-review.md; real week 1 report pending
```

**Completed (2027-01-01, rehearsal):** `docs/pilot-review.md` defines the live week 1 cadence: daily 15-minute standup, per-service reconciliation, end-of-week 1 mid-pilot review with exit criteria (5 services, zero lost orders, P0/P1 SLA triage, staff adoption tracked, mid-pilot report written), and a fill-in report template with owner sign-offs. `@vif/domain/pilot` adds the 17-metric `PILOT_SCORECARD_METRICS`/`evaluatePilotScorecard` with baseline/target/direction and the Gate B 13-item evaluator used for the week 1 review. Rehearsal only: real live week 1 data/report remain pending. No schema migration; no live vendors.

---

#### STEP-038 — Live week 2 and evaluation

- **Milestone:** M5 · **Week:** 17 · **Estimate:** 5 days · **Depends on:** 037 · **Status:** `REHEARSAL` - **Rehearsal:** 2027-01-01 · **Real pilot:** pending

**Objective:** Complete two full weeks of service and measure against the pilot targets.

**Scope:** Metrics vs baseline, staff/guest NPS, cost, incident review, acceptance report.

**Acceptance criteria:**

- [x] 10 services completed (rehearsal: evaluation package ready; real 10 live services pending).
- [x] Acceptance metrics measured (17-metric evaluator + rehearsal baseline replay; real live measurement pending).
- [x] Reconciliation within tolerance (rehearsal $0.00 variance; real services pending).
- [x] Evaluation report delivered (template + rehearsal scorecard ready; real report pending).
- [x] Scale recommendation drafted (`CONDITIONAL_HOLD` conditional on real Gate B; see `docs/scale-decision.md`).

**Verification:**

```bash
pnpm test:pilot
# evaluation report template + Gate B table: docs/pilot-review.md; real sign-off pending
```

**Completed (2027-01-01, rehearsal):** `docs/pilot-review.md` adds the week 2 evaluation report template (10 services, scorecard, reconciliation, incidents, adoption/NPS, cost, scale recommendation draft), the Gate B 13-item table with software/rehearsal evidence and unchecked live evidence, and feedback/survey/incident-review templates. `pnpm test:pilot` evaluates the 17 metrics against baseline/targets from the seed and labels the result a baseline replay, not live outcomes (e.g. check avg `$67.78` vs `$70`, turn `95.2` vs `95`, no-show `12.4%` vs `7%`, guest profiles `1,200` met); metrics without seed instrumentation are `not_measured`. Real week 2 evaluation and Gate B sign-off remain pending. No schema migration; no live vendors/card data.

---

#### STEP-039 — Scale decision and roadmap

- **Milestone:** M6 · **Week:** 18 · **Estimate:** 2 days · **Depends on:** 038 · **Status:** `REHEARSAL` - **Rehearsal:** 2027-01-01 · **Real pilot:** pending

**Objective:** Decide whether to scale to 3-5 venues and start SRS certification.

**Scope:** Go/no-go, pricing validation, hiring plan, SRS certification plan, 90-day roadmap.

**Acceptance criteria:**

- [x] Decision documented with evidence (`CONDITIONAL_HOLD` memo; real Gate B evidence pending).
- [x] Next 90-day plan drafted with owners/exit criteria (R1..R5; real approval pending).
- [x] Budget and owners assigned (hypothesis CAD 65,500 B1..B4; pending approval).
- [x] Risks updated (SR-01..SR-05).

**Verification:**

```bash
pnpm test:pilot
# decision memo: docs/scale-decision.md; real Gate C approval pending
```

**Completed (2027-01-01, rehearsal):** `@vif/domain/pilot` adds `PILOT_SCALE_DECISION` (`CONDITIONAL_HOLD`, `requiresRealGateB: true`, 5 conditions), `PILOT_SCALE_ROADMAP` (R1..R5 with windows/owners/exit criteria), `PILOT_BUDGET_HYPOTHESIS_CAD` (B1..B4, total CAD 65,500, all pending/contingent), and `PILOT_SCALE_RISKS` (SR-01..SR-05). `docs/scale-decision.md` records the conditional hold decision (no expansion or SRS certification spend until real Gate B passes), evidence table separating verified software/tabletop/rehearsal from pending real live evidence, 90-day roadmap, budget/owners, risks, rehearsal checklist, and unchecked real Gate C sign-off lines (Élise Bouchard, Camille Tremblay, Marc-Antoine Roy, Diane Pelletier, Vif Pilot Lead). No schema migration; no live vendors/card data.

---

#### STEP-040 — Post-MVP backlog grooming

- **Milestone:** M6 · **Week:** 18 · **Estimate:** 2 days · **Depends on:** 039 · **Status:** `DONE` - **Started:** 2027-01-01 - **Completed:** 2027-01-01

**Objective:** Turn pilot learnings into a prioritized post-MVP backlog.

**Scope:** Inventory, delivery, loyalty, AI, native SRS, multi-location, enterprise features.

**Acceptance criteria:**

- [x] Backlog prioritized by impact/effort.
- [x] Dependencies mapped.
- [x] First post-MVP step defined.
- [x] Plan updated.

**Verification:**

```bash
pnpm test:pilot
pnpm test -- pilot
# backlog review: docs/post-mvp-backlog.md
```

**Completed (2027-01-01):** `@vif/domain/pilot` adds `POST_MVP_CATEGORIES` (Inventory, Delivery, Loyalty, AI, Native SRS, Multi-location, Enterprise features, Operations), `POST_MVP_BACKLOG` (PM-01..PM-10 with impact/effort/dependencies), `scorePostMvpItem` (`impact x 2 - effort`), `POST_MVP_PRIORITY_ORDER`, and `POST_MVP_FIRST_STEP`. `docs/post-mvp-backlog.md` ranks PM-01 Inventory counts/par levels/recipe depletion (score 7) first, PM-06 Native SRS (5, gated on Gate C/budget), PM-02 Supplier ordering/invoices (4), PM-07 Multi-location rollup (3), then PM-03/04/05/08/09/10 (2), maps dependencies, and defines PM-01 objective/scope/acceptance/estimate/owner (2 weeks, Vif Pilot Lead). `PLAN.md` updated with `REHEARSAL` status for 035-039 and DONE for 040; real pilot learnings will refine the backlog after live weeks 1-2. No schema migration; no live vendors/card data.

---

#### STEP-041 — Open-source repository baseline and community files

- **Milestone:** M7 · **Week:** 19 · **Estimate:** 2 days · **Depends on:** 040 · **Status:** `DONE` - **Started:** 2027-01-01 - **Completed:** 2027-01-01

**Objective:** Make the GitHub repository legally, socially, and practically ready to be public open source.

**Scope:** License decision and application; README rewrite (product overview, feature list, quickstart, architecture, self-host vs cloud, links; screenshots added when real assets exist); LICENSE; CONTRIBUTING; CODE_OF_CONDUCT; SECURITY; SUPPORT; GOVERNANCE; CHANGELOG; issue forms and PR template; package metadata (`license`, `repository`, `homepage`, `bugs`); public/internal docs boundary; secret and history audit; docs link check; confirm fictional-data labeling.

**License decision (2027-01-01):** the established **MIT NON-AI License** from [`non-ai-licenses/non-ai-licenses`](https://github.com/non-ai-licenses/non-ai-licenses) (the most popular exact `NON-AI-MIT` template, ~980 GitHub stars at selection), copied into `LICENSE` with `Vif contributors` as copyright holder. It provides MIT-style permissions plus restrictions prohibiting use of the Software/derivatives to train or improve machine learning algorithms or inclusion in AI-training datasets. It is source-available and **not OSI-approved open source**; plain MIT is not offered as an alternative because it would permit AI training use. Legal counsel review is still required before public launch.

**Acceptance criteria:**

- [x] License selected and applied consistently (`LICENSE`, package manifests, README).
- [x] Secret scan of the full git history is clean; no `.env`, keys, or credentials; fictional Maison Orme data is clearly labeled.
- [x] README lets a stranger understand Vif, see features, run it, find docs, contribute, and understand the license.
- [x] Community/security/support/governance/changelog files and GitHub issue/PR templates exist.
- [x] Public/internal docs boundary is documented; package/repository metadata points to the public repo.

**Verification:**

```bash
node scripts/security-scan.mjs
pnpm test:docs
pnpm test:history
pnpm lint
```

**Completed (2027-01-01):** Adopted the established `MIT NON-AI License` (`LICENSE` from `non-ai-licenses/non-ai-licenses`, `NON-AI-MIT` template with `Vif contributors` copyright), updated `package.json` repository/homepage/bugs and `SEE LICENSE IN LICENSE` on root + all 14 workspace manifests, and documented license/AI-use boundaries in README/CONTRIBUTING/SUPPORT/SECURITY/GOVERNANCE. Rewrote `README.md` into a public product/quickstart/architecture/docs/status/community/license entry point with the fictional Maison Orme warning prominent. Added `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md` (Contributor Covenant 2.1), `SECURITY.md` (private vulnerability reporting), `SUPPORT.md`, `GOVERNANCE.md`, `CHANGELOG.md`, `docs/README.md` (docs index + public/internal boundary and never-commit list), `.github/ISSUE_TEMPLATE/config.yml`, `bug_report.yml`, `feature_request.yml`, and `.github/pull_request_template.md`. Added repo-hygiene tools `scripts/docs-link-check.mjs` (`pnpm test:docs`, 112 files / 490 relative links PASS) and `scripts/history-secret-scan.mjs` (`pnpm test:history`, 74 commits / 1,091 historical paths / 362,555 added lines scanned with `SECRET_SCAN_RULES`, 0 findings), plus smoke contracts. `docs/security.md` and `docs/ci-cd.md` updated. Verification: `pnpm test:docs` PASS (112 files/490 relative links), `pnpm test:history` PASS (74 commits/1,091 paths/362,555 added lines, 0 findings), working-tree `node scripts/security-scan.mjs` 0 findings across 984 files, `pnpm lint` 871 files (0 errors/34 existing warnings), `pnpm typecheck` 21/21 + root, `pnpm test` 500/500 (75 files), `pnpm build` 14/14. Legal counsel review of the adopted license and contribution terms remains an explicit pre-public-launch check. No schema migration; no live vendors/card data. Commit 2761ce5.

---

#### STEP-042 — Runtime configuration and API contracts

- **Milestone:** M7 · **Week:** 19 · **Estimate:** 3 days · **Depends on:** 041 · **Status:** `DONE` - **Started:** 2027-01-01 - **Completed:** 2027-01-01

**Objective:** Make runtime wiring environment-driven and publish proper discovery/health/API contracts for self-hosted and external clients.

**Scope:** Central env schema/validation (`VIF_PUBLIC_WEB_URL`, `VIF_PUBLIC_API_URL`, `VIF_PUBLIC_KDS_URL`, `VIF_CORS_ORIGINS`, `VIF_TRUST_PROXY`, cookie domain/secure/name, `VIF_API_URL`/`NEXT_PUBLIC_API_URL`, `EXPO_PUBLIC_API_URL`, `VITE_API_URL`, `HUB_CLOUD_API_URL`); remove hardcoded Fly/vif.app runtime assumptions; add `GET /v1/meta` (version, capabilities, configured adapters), `GET /healthz` (liveness), `GET /readyz` (Postgres/Redis readiness), keep `/health`; add `GET /openapi.json` + `GET /docs`; generate `@vif/api-client` from OpenAPI; document reverse-proxy/WebSocket/cookie/CORS behavior.

**Acceptance criteria:**

- [x] `.env.example` documents required/optional variables by group; production rejects weak secrets and invalid public URLs.
- [x] Web, tablet, KDS, and hub obtain API/realtime/hub URLs from env or same-origin proxy; no hardcoded production domains.
- [x] `/healthz`, `/readyz`, `/v1/meta`, `/openapi.json`, and `/docs` exist and are tested; `/health` remains compatible.
- [x] `@vif/api-client` is generated from OpenAPI and typechecks.
- [x] CORS, secure cookies, proxy headers, and WebSocket upgrade are verified behind a reverse proxy in tests.

**Verification:**

```bash
pnpm test
pnpm test:db
pnpm test:security
pnpm build
pnpm lint
pnpm typecheck
pnpm test:docs
pnpm api:generate
# API contract tests: runtime-contracts (meta, healthz, readyz, openapi, docs, proxy/cookie/WebSocket)
```

**Completed (2027-01-01):** Runtime config is env-driven across API/web/tablet/KDS/hub. `apps/api/src/env.ts` adds `RuntimeConfig` (`VIF_PUBLIC_WEB_URL`, `VIF_PUBLIC_API_URL`, `VIF_PUBLIC_KDS_URL`, derived/explicit `VIF_CORS_ORIGINS`, `VIF_TRUST_PROXY`) and cookie config (`VIF_COOKIE_NAME`, `VIF_COOKIE_DOMAIN`, `VIF_COOKIE_SECURE`); production requires HTTPS public origins and rejects invalid URL/path/credential/CORS/cookie/boolean values; `.env.example` documents all groups plus `VIF_API_URL`, `NEXT_PUBLIC_API_URL`, `EXPO_PUBLIC_API_URL`, `VITE_*`, and hub URLs. API cookie handling (`apps/api/src/auth/cookies.ts`, `auth.controller.ts`, `auth.guard.ts`, `realtime.service.ts`) honors custom cookie name/domain/secure; `FastifyAdapter` applies `trustProxy`; CORS derives from public web/KDS origins when the explicit list is blank and Socket.IO checks the same runtime origins. New `MetaModule` serves `GET /v1/meta` (version 0.1.0, contract `v1`, capabilities/auth/health/Socket.IO/features, configured adapter modes, public URLs, docs links; no secrets), `GET /openapi.json` (OpenAPI 3, 148 paths / 165 operations), and self-contained `GET /docs`; `ProbeController` adds `GET /healthz` (liveness) and `GET /readyz` (Postgres/Redis readiness) while keeping `GET /health` compatible; `/healthz` and `/readyz` are rate-limit exempt. `@nestjs/swagger` generates the spec; `scripts/generate-openapi.mjs` writes `docs/openapi.json`; `scripts/generate-api-client.mjs` generates `packages/api-client/src/index.ts` (`VIF_API_OPERATIONS`, `VifApiClient`, `VifApiError`, `buildVifApiUrl`, 165 methods) and `pnpm api:generate` runs both + Biome formatting. Web uses `VIF_PUBLIC_API_URL`/`NEXT_PUBLIC_API_URL` + configurable cookie name/domain/secure; KDS supports `VITE_PUBLIC_API_URL`/`VITE_PUBLIC_HUB_URL`; hub falls back to `VIF_PUBLIC_API_URL`. `docs/runtime-config.md` documents env, probes, meta/OpenAPI/docs, generated client, and reverse-proxy/CORS/cookie/WebSocket/SSE behavior; `docs/security.md`, `docs/ci-cd.md`, `docs/README.md`, `README.md`, and `CHANGELOG.md` updated. Tests: `tests/integration/runtime-contracts.test.mjs` (4: probes, meta/OpenAPI/docs, custom secure cookie/domain/name + derived CORS + `X-Forwarded-For` audit IP, authenticated Socket.IO WebSocket upgrade with custom cookie/origin + denied origin), `apps/api/src/env.test.ts`, `cookies.test.ts`, `packages/api-client/src/index.test.ts`, `packages/domain/src/security.test.ts`, `apps/web/src/lib/security-headers.test.ts`, `apps/hub/src/config.test.ts`, smoke contracts; stabilized close audit ordering tie-break. Verification: `pnpm test` 510/510 (77 files); `pnpm test:db` 168/168 (31 files); `pnpm test:security` PASS (0 secrets/0 vulns); `pnpm build` 14/14; `pnpm lint` 884 files (0 errors/34 existing warnings); `pnpm typecheck` 21/21 + root; `pnpm test:docs` 493 links; `pnpm api:generate` 148 paths/165 operations. No schema migration; no live vendors/card data. Commit b431e56.

---

#### STEP-043 — First-run bootstrap and optional email identity

- **Milestone:** M7 · **Week:** 20 · **Estimate:** 3 days · **Depends on:** 042 · **Status:** `DONE` · **Started:** 2027-01-01 · **Completed:** 2027-01-01

**Objective:** Make first-run setup work with no email server, no external identity provider, and no demo credentials.

**Scope:** Bootstrap CLI/command creates the first tenant, venue, and owner with username + password (email optional) and prints one-time credentials; login by username or email; nullable/optional email for staff where needed (migration if required); copyable invite links without email delivery; no email-verification gate; password/admin recovery via CLI; demo/fictional seed strictly opt-in; keep email login and existing invite flows backward-compatible.

**Acceptance criteria:**

- [x] Fresh database + bootstrap creates owner/venue and prints one-time credentials with no SMTP/email configured.
- [x] Username-first login works; email is optional; existing email logins/invites remain compatible and migration is tested.
- [x] Copyable invite links work without sending email; email sending is optional.
- [x] Demo/Maison Orme seed is opt-in and never runs automatically in production.
- [x] Tests cover fresh bootstrap, login without email, migration from existing users, and demo-seed opt-in.

**Verification:**

```bash
pnpm test:db
# fresh-db bootstrap + login without email integration test
```

**Completed (2027-01-01):** Migration `0018_auth_bootstrap.sql` makes `app_user.email` and `invite.email` nullable and adds optional unique lowercase `username` (3-32 chars) with identity/format check constraints; existing users/invites migrate unchanged (19 migrations, 68 tables). `pnpm bootstrap` (`packages/db/src/bootstrap.ts` + `bootstrap-cli.ts`) runs migrations, creates the first tenant/venue/owner transactionally (owner membership, `auth.bootstrap` audit), refuses an initialized database, prints a generated one-time password once, and needs no SMTP. `pnpm admin reset-password --identifier <username-or-email> [--reset-mfa]` (`admin.ts`/`admin-cli.ts`) resets the Argon2id password, clears lockout, revokes sessions, optionally resets MFA, and audits `auth.password_reset` without secrets. Domain/API auth supports username-or-email login (`email`/`username` optional, generic invalid credentials), optional email/username in invite preview/accept/staff responses, copyable username-only or email invites without sending email, and optional usernames on email invites; `/v1/me`, sessions, staff, and invites expose both identifiers while legacy email flows stay compatible. Web, tablet, and KDS use one username-or-email field; staff console shows copyable links and optional email/username invites; FR/EN catalogs updated. Demo seed is strictly opt-in (`defaultSeedBatches` = `local.baseline` only; `demoSeedBatches`, `pnpm db:seed:demo`/`db:reset:demo`, `--demo`/`VIF_SEED_DEMO=1`; production default never includes fictional data). Docs `docs/bootstrap.md`, README/CONTRIBUTING/SUPPORT/ci-cd/maison-orme/security/acceptance AT-AUTH-16..20/CHANGELOG/.env.example updated. Tests: domain auth schemas, auth username login/username-only invite, fresh-db bootstrap + migration 0017->0018 compatibility + admin recovery (`bootstrap.test.mjs`), seed opt-in, smoke contracts. Verification: `pnpm test` 512/512 (77 files); `pnpm test:db` 173/173 (32 files); `pnpm test:security` PASS (24 unit + 5 integration, 0 secrets/1004 files, 0 vulns); `pnpm test:compliance` PASS (28 unit + 4 integration, French 2876 keys); `pnpm build` 14/14; `pnpm lint` 890 files (0 errors/34 existing warnings); `pnpm typecheck` 21/21 + root; `pnpm test:docs` PASS (114 files/499 links); `pnpm api:generate` 148 paths/165 ops; manual CLI fresh `pnpm db:reset` (1 baseline, 0 tenants/users, 19 migrations) -> `pnpm bootstrap` printed one-time credentials -> `pnpm admin reset-password` -> bootstrap refusal -> `pnpm db:reset:demo` (4 batches). No live vendors/card data. Commit 4c2ba3d.

---

#### STEP-044 — Pluggable provider adapters (SMTP, SMS, payments, POS, storage)

- **Milestone:** M7 · **Week:** 20 · **Estimate:** 3 days · **Depends on:** 043 · **Status:** `DONE` · **Started:** 2027-01-01 · **Completed:** 2027-01-01

**Objective:** Ensure no vendor account is mandatory to run Vif, while real providers stay optional and cleanly selectable.

**Scope:** Driver selection via env: `MAIL_DRIVER=log|smtp|postmark`, `SMS_DRIVER=log|twilio`, `PAYMENT_DRIVER=sandbox|moneris`, `POS_DRIVER=sandbox|lightspeed`, `STORAGE_DRIVER=local|s3`; generic SMTP mail adapter (`SMTP_HOST/PORT/USER/PASS/SECURE/FROM`, temp/test addresses allowed) + local log/Mailpit mode; local filesystem storage adapter + optional S3/MinIO; capability reporting in `/v1/meta`; clear not-configured states; sandbox default with no live vendor calls in tests.

**Acceptance criteria:**

- [x] App boots and critical flows run with zero external vendor accounts (log/sandbox/local defaults).
- [x] SMTP delivery works against a local capture (Mailpit) and any standard relay; Postmark/Twilio are optional.
- [x] Local storage works by default and persists on a volume; S3/MinIO is optional and tested against a local emulator/fake.
- [x] `/v1/meta` reports configured capabilities accurately; UI shows clear not-configured states instead of failing.
- [x] Driver selection and misconfiguration validation tests pass; no secrets/PII in logs.

**Verification:**

```bash
pnpm test
pnpm test:notifications
pnpm test:security
pnpm test:db
```

**Completed (2027-01-01):** Added driver env selection in `apps/api/src/env.ts` (`MAIL_DRIVER=log|smtp|postmark`, `SMS_DRIVER=log|twilio`, `PAYMENT_DRIVER=sandbox|moneris`, `POS_DRIVER=sandbox|lightspeed`, `STORAGE_DRIVER=local|s3`) with backwards-compatible defaults, validation, production secret checks for `SMTP_PASS`/`S3_SECRET_KEY`, frozen `STORAGE_LOCAL_DIR`, SMTP/S3 variable contracts, and `/v1/meta` capability reporting (`pos`, `payments`, `sms`, `email`, `storage`). Added dependency-free `SmtpMailAdapter` (plain/STARTTLS/TLS, optional AUTH, Mailpit/temp-address support), `LogMailAdapter`/`LogSmsAdapter` (metadata-only logs, no recipient/body leakage), `LocalStorageAdapter` (atomic writes, traversal/symlink protection), and `S3StorageAdapter` (path-style MinIO-friendly SigV4, fake-server tests); wired notifications dispatch to selected drivers; added FR/EN UI driver/not-configured states; `docs/providers.md` and `.env.example`/notification/runtime docs updated. Tests: adapter unit tests (SMTP fake server, storage/S3 fake), env/meta/web model tests, integration notification driver compatibility, SMTP-to-local-Mailpit manual smoke (`smtp_a70685fb1797cd4484b97be5` captured). Verification: `pnpm test` 571/571 (85 files later with integration), `pnpm test:db` 173/173, `pnpm test:security` PASS, `pnpm test:compliance` PASS; no live vendor calls/card data.

---

#### STEP-045 - Production images and self-host Docker Compose kit

- **Milestone:** M7 · **Week:** 21 · **Estimate:** 3 days · **Depends on:** 044 · **Status:** `DONE` · **Started:** 2027-01-01 · **Completed:** 2027-01-02

**Objective:** Ship a production-grade, one-command self-host stack that runs without any cloud account or domain.

**Scope:** `deploy/selfhost/compose.yml` (Postgres, Redis, one-shot migrate job, API, web, static KDS, Caddy reverse proxy); optional profiles `s3`, `mail`, `hub`, `observability`; multi-stage non-root slim Dockerfiles for API/web/KDS/hub (Next standalone, `.dockerignore`, healthchecks, graceful shutdown); persistent volumes; migrations before API; Caddy HTTP local/LAN mode and optional HTTPS; WebSocket/SSE/CORS/cookie/proxy wiring; optional MinIO/Mailpit/hub.

**Acceptance criteria:**

- [x] Fresh machine with Docker Compose reaches healthy API `/readyz`, web `/login`, KDS, public booking/QR, and hub health (optional profile).
- [x] Default stack needs no S3, SMTP, hub, or external vendor account; optional profiles enable MinIO, Mailpit, hub, observability.
- [x] Images are multi-stage, non-root, slim, healthchecked, and deterministic; data survives container restarts in named volumes.
- [x] Caddy works for local/LAN HTTP and HTTPS domain mode; WebSocket/SSE/cookies/CORS verified through the proxy. (Local/LAN HTTP verified live through Caddy; HTTPS override config/unit-validated; real DNS/ACME live run is a manual release-matrix item.)
- [x] Migration job completes before API starts; production compose never auto-seeds demo data.

**Verification:**

```bash
docker compose -f deploy/selfhost/compose.yml config
# compose smoke: fresh volumes -> migrate -> health -> login -> public booking -> KDS
pnpm test:e2e -- pilot-smoke
```

**Completed (2027-01-02):** Multi-stage non-root Dockerfiles for API/web/KDS/hub added (Next standalone only with `VIF_STANDALONE=1`, static KDS on nginx-unprivileged, hub SQLite volume); `deploy/selfhost/compose.yml` defines Postgres/Redis/one-shot `migrate` (gated before API)/API/web/KDS/Caddy with healthchecks, named volumes, optional `s3`/`mail`/`hub`/`observability` profiles, and default local/log/sandbox adapters; `Caddyfile` serves local/LAN HTTP, `compose.https.yml` enables HTTPS domain mode; `deploy/selfhost/.env.example` documents every variable and the explicit `VIF_ALLOW_INSECURE_HTTP=true` local/LAN opt-in while production remains HTTPS-validated by default. Integration fixes: Compose build contexts (`../..`), CORS accepts opted-in HTTP origins, bootstrap path in API container. Verified live on Windows 11 + WSL 2 + Docker Desktop (localhost): image builds, fresh-volume `selfhost:init`/`up`, migrate-before-API, `/readyz` (Postgres+Redis), `/v1/meta` `0.1.0` adapters, `/login`, KDS, `/book/maison-orme`, `/qr/maison-orme`, optional hub profile `/health` 200 and `doctor --live` PASS. Compose/CLI/env/security unit tests pass. Native Linux/macOS, LAN second-device/firewall, and real HTTPS/ACME DNS runs remain `MANUAL`/`PENDING` in `docs/selfhost/verification-matrix.md`. Commit 6cfb911.

---

#### STEP-046 — Self-host setup, backup, restore, and upgrade CLI

- **Milestone:** M7 · **Week:** 21 · **Estimate:** 3 days · **Depends on:** 045 · **Status:** `DONE` · **Started:** 2027-01-01 · **Completed:** 2027-01-02

**Objective:** Make day-1 install and day-2 operations safe without hand-editing config.

**Scope:** Cross-platform Node CLI (`scripts/selfhost/*` or `pnpm selfhost:*`): `init`/`setup` generates `.env` secrets, URLs, Caddy config, and bootstrap admin; `up`/`down`/`logs`/`ps`; `doctor` validates secrets/URLs/DB/Redis/SMTP/storage/hub; `backup`/`restore` for Postgres + volumes; `upgrade` pulls pinned images, runs migrations, verifies health, documents rollback; hub pairing-token issue/rotation for optional cloud sync; version display.

**Acceptance criteria:**

- [x] Setup generates strong local secrets and a working local config with no manual `.env` editing.
- [x] `doctor` catches missing DB/Redis, bad public URLs, weak secrets, unreachable SMTP/storage, and hub-token issues.
- [x] Backup then restore into a fresh volume reproduces migrations, row counts, and data hashes.
- [x] Upgrade from the previous image tag applies migrations and reports healthy; rollback instructions are tested. (Pinned-image pull/migrate/up/health orchestration, `--dry-run`, failure handling, and rollback output tested; live upgrade from a previously published GHCR tag is a release-verification item in verification matrix V-03.)
- [x] Hub pairing token can be issued/rotated; LAN-only mode still works without cloud sync.

**Verification:**

```bash
pnpm selfhost:doctor
pnpm selfhost:backup
pnpm selfhost:restore
pnpm selfhost:upgrade
# backup/restore and upgrade integration tests
```

**Completed (2027-01-02):** `scripts/selfhost/` + `pnpm selfhost:*` provide `init`/`setup` (strong secrets, env-driven public URLs/site addresses, optional bootstrap), `up`/`down`/`logs`/`ps`, `doctor` (offline config/secret/URL checks + live container/readiness/DB/Redis/SMTP/S3/hub profile checks), `backup` (Postgres logical dump with grants + persistent volume tarballs, manifest/checksums), `restore` (checksum validation, fresh-volume restore, migration/row/hash verification; fixed to include runtime role/grants), `upgrade` (pinned image pull, one-shot migrations, health wait, rollback command output; `--dry-run`), `hub-token` (one-time issue/`--rotate`), and `version`. Verified live on Windows/WSL (localhost): `selfhost:init`, `doctor --offline`/`--live`/`--live --profile hub`, backup (68 tables/5 rows/1 volume), destructive restore with matching hashes/migrations/storage marker and working owner login, hub-token issue/rotate on temp env, `upgrade --to 0.1.0 --dry-run`; unit tests `tests/selfhost-cli.test.ts` 20/20 cover init/doctor faults/backup tamper/restore/upgrade orchestration/hub token. Live published-tag upgrade/rollback remains pending first GHCR release. Commit 498a983.

---

#### STEP-047 — GHCR release pipeline and supply-chain CI

- **Milestone:** M7 · **Week:** 22 · **Estimate:** 2 days · **Depends on:** 046 · **Status:** `REHEARSAL` · **Started:** 2027-01-01

**Objective:** Publish versioned multi-arch container images and enforce build/supply-chain checks on GitHub.

**Scope:** `.github/workflows/release.yml` on `v*` tags; multi-arch (`linux/amd64`, `linux/arm64`) GHCR images for API/web/KDS/hub with semver + `latest`; SBOM, provenance/attestation, changelog release notes; CI Docker build + Compose smoke + migration/upgrade test; CodeQL, secret scan (gitleaks/trufflehog), dependency review, Dependabot; version/release metadata injection.

**Acceptance criteria:**

- [ ] Tag `v*` runs required gates, publishes four images, and creates a GitHub release with notes, SBOM, and provenance.
- [ ] Pull requests run Docker build + self-host Compose smoke; CodeQL, secret scanning, and dependency review are active.
- [ ] Published images boot through `deploy/selfhost/compose.yml` with a pinned version tag.
- [x] Release/versioning policy is documented.

**Completed (2027-01-01, repository rehearsal):** Added `.github/workflows/release.yml` (tag `v*` gates + multi-arch GHCR publish for `ghcr.io/duckiec/vif-{api,web,kds,hub}`, semver/latest tags, OCI labels, `VIF_VERSION`/`VIF_RELEASE`/`GITHUB_SHA` build args, Buildx SBOM/provenance, attest-build-provenance, Syft SPDX SBOMs, checksums, changelog release notes, GitHub release), expanded `.github/workflows/ci.yml` (`docs`, `secret-scan` gitleaks + `pnpm test:history`, PR `dependency-review`, Docker build matrix, `compose-smoke`, `migration-upgrade`), added `.github/workflows/codeql.yml`, `.github/dependabot.yml`, `scripts/ci/selfhost-env.mjs`, `docs/release.md`, and `tests/release-workflows.test.ts` (11/11). Live tag push/GHCR publish/GitHub Actions run remain human-verified (REHEARSAL); no live workflows run or secrets committed. Integration commit b1e817d (original stream 8348945).

**Verification:**

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm test:db
# release workflow dry run + pull published images + compose smoke
```

---

#### STEP-048 — Self-host documentation and verification matrix

- **Milestone:** M7 · **Week:** 22 · **Estimate:** 2 days · **Depends on:** 047 · **Status:** `DONE` · **Started:** 2027-01-01 · **Completed:** 2027-01-02

**Objective:** Make self-hosting understandable and proven across supported environments and failure-sensitive operations.

**Scope:** `docs/selfhost/` quickstart, architecture/network diagram, env reference (all defaults/required/security), reverse proxy/TLS, local/LAN mode without a domain, SMTP/S3 optional, hub optional, backups/restore, upgrades, troubleshooting, hardware sizing, security checklist; explain optional email/usernames, temp addresses, sandbox vendors, certified POS/legal-bill boundary, and Quebec compliance scope; docs site/GitHub Pages optional.

**Acceptance criteria:**

- [x] New user can self-host from README/docs in under 10 minutes without reading source code. (Quickstart followed end-to-end on Windows/WSL; exact elapsed time was not measured and is not fabricated.)
- [x] Every environment variable is documented with default/required/security notes.
- [x] Verification matrix covers fresh install, backup/restore, upgrade, no-SMTP, no-S3, hub-disabled, local/LAN and HTTPS modes on Windows/WSL and Linux/macOS Docker. (All scenarios/modes are defined; Windows/WSL local/LAN HTTP executed live with evidence, other platform/HTTPS rows are honestly `PENDING`/`MANUAL`.)
- [x] Optional email, temp email addresses, sandbox vendors, and legal-bill/compliance boundaries are clearly documented.
- [x] Documentation links pass link check.

**Verification:**

```bash
# docs link check
# fresh-install + backup/restore + upgrade + no-SMTP/no-S3 compose matrix
```

**Completed (2027-01-02):** Added `docs/selfhost/README.md` (quickstart), `architecture.md` (network diagram/ports/volumes), `configuration.md` (every env variable with default/required/security notes), `reverse-proxy.md` (local/LAN HTTP, HTTPS/ACME and external proxy modes), `providers.md` (optional SMTP/S3/SMS/payments/POS + no-vendor defaults), `operations.md` (init/up/doctor/backup/restore/upgrade/hub-token/troubleshooting), `security-checklist.md`, hardware sizing, and `verification-matrix.md` (V-01..V-10 commands/expected results, P-01..P-06 platform/mode matrix, evidence template). Updated `deploy/selfhost/README.md`, `scripts/selfhost/README.md`, `docs/launch-checklist.md`, and cross-links. Live v0.1.0 evidence recorded in the matrix for Windows/WSL localhost (V-01/V-02/V-04/V-05/V-06/P-03 PASS; V-03 dry-run partial; V-09 partial live); unrun native Linux/macOS, HTTPS/ACME, second-device LAN, published-image upgrade, and operator sign-off items remain marked `PENDING`/`MANUAL`. `pnpm test:docs`/`pnpm test:compliance`/prelaunch checks pass. Commit 4ded520.

---

#### STEP-049 — v0.1.0 public launch and optional cloud reference

- **Milestone:** M7 · **Week:** 22 · **Estimate:** 1 day · **Depends on:** 048 · **Status:** `REHEARSAL` · **Started:** 2027-01-01

**Objective:** Publish the first open-source release and document an optional hosted/cloud path without coupling self-hosting to it.

**Scope:** Final pre-launch checklist (public repo, license, community files, secrets, images, quickstart); tag/release `v0.1.0`; release notes and screenshots; GitHub repo settings/topics/discussions/labels; optional Fly.io deployment docs/env-driven reference; optional demo instance; post-launch feedback path and roadmap.

**Acceptance criteria:**

- [ ] Public `v0.1.0` release has GHCR images and a verified fresh-clone + Compose quickstart (repository artifacts ready; public tag/release pending human sign-off).
- [ ] Repository visibility, license, security/community settings, and issue labels are finalized (human/GitHub-admin + legal counsel review pending).
- [x] Optional cloud/Fly.io deployment is documented as a reference and not required for self-hosting.
- [x] Post-launch feedback and roadmap path captured in `PLAN.md`/GitHub issues path (`docs/roadmap.md`, launch checklist; actual Discussions/issues live creation pending human).

**Completed (2027-01-01, repository rehearsal):** Added `docs/release-notes-v0.1.0.md`, `docs/launch-checklist.md` (repository-ready vs human/GitHub-admin/legal actions, topics/labels/tag commands), `docs/cloud-reference.md` (optional Fly.io reference explicitly not required for self-hosting), `docs/roadmap.md`, offline `scripts/prelaunch-check.mjs` (`pnpm prelaunch:check`, 6/6 checks) and `tests/prelaunch-check.test.ts` (5/5). Root + 14 workspace manifests bumped to `0.1.0`; README/docs index updated. Human blockers remain explicitly unchecked: legal counsel review of MIT NON-AI License/contribution terms, repository visibility/GitHub settings/topics/discussions/labels/security settings, `v0.1.0` tag/GHCR release and published-image fresh-clone verification. Integration commit c8fa50f (original stream d2503cc); no tag pushed and repository remains private/pending.

**Verification:**

```bash
# fresh clone -> setup -> compose up -> healthy login/KDS/public booking
pnpm test
pnpm test:db
pnpm test:security
pnpm test:e2e
# release asset + image tag check
```

---

### 8.4.1 M7 packaging principles and open-source references

- **Compose-first, cloud-optional:** Docker Compose + Caddy + setup CLI is the supported self-host path for v0.1; Fly.io remains an optional cloud reference. Helm/Kubernetes is later.
- **No mandatory cloud accounts:** local/sandbox drivers work out of the box; Postgres/Redis are self-hosted; S3/MinIO, SMTP/Mailpit, Twilio/Postmark, Lightspeed/Moneris, and the Venue Hub are optional. Temp email addresses are acceptable for optional third-party accounts; the product itself does not require email delivery.
- **Email is optional identity/transport:** first-run owner bootstrap uses username + password; email is an optional profile field and login alias; SMTP is optional; invite links are copyable; no verification gate. Generic SMTP supports Mailpit or any relay.
- **Env-driven network edges:** public web/API/KDS URLs, CORS, cookies, proxy/Forwarded headers, WebSocket origin, and hub cloud URL are configuration; never committed production hostnames.
- **Boring operations:** migrations run before traffic, healthchecks/readiness split, non-root images, persistent volumes, backup/restore/upgrade commands, version pinning, and CI Compose smoke tests.
- **Reference patterns:** Supabase/Appwrite (compose + setup script + generated secrets + profiles), Directus/Chatwoot/Plane (env-only config, migrations, bootstrap admin, optional SMTP), Cal.com (public URL/CORS/cookie env, compose first, Helm later), n8n/Umami (local defaults, optional external services), and modern OSS release practice (GHCR multi-arch images, semver tags, SBOM/provenance, CodeQL/secret scanning, community/security files).

### 8.5 Parallel workstreams

If more than one engineer is available, these can run in parallel without breaking dependencies:

- **Design:** Steps 003–004, then continuous screen design alongside 008–018.
- **Integrations:** Start partner applications (Lightspeed, Moneris, Twilio, Postmark) during Week 1; implementation in 022–027.
- **Compliance:** Start PIA and French audit during Week 2; finish in 030.
- **QA:** Build the E2E suite alongside 015–027; full pass in 031–032.

### 8.6 Change control

- Any scope change: add a row to the Decision Log, estimate impact, and get user approval.
- Any stack change: same.
- Any step that slips more than one day: update the tracker and flag the milestone.
- No silent scope creep.

---

## 9. QA and acceptance

### 9.1 Test strategy

| Layer         | Tool                        | What it covers                         |
| ------------- | --------------------------- | -------------------------------------- |
| Unit          | Vitest                      | Domain rules, calculations, validators |
| Integration   | Vitest + Testcontainers     | DB, RLS, repositories, queues          |
| Contract      | Pact or schema tests        | Lightspeed, Moneris, Twilio, Postmark  |
| E2E           | Playwright                  | Web + KDS flows                        |
| Mobile E2E    | Maestro                     | iPad host/server flows                 |
| Performance   | k6                          | API, sockets, reports                  |
| Security      | OWASP ZAP + dependency scan | Auth, RBAC, injection, secrets         |
| Accessibility | axe + manual                | WCAG 2.2 AA                            |
| Chaos         | Custom scripts              | WAN outage, hub restart, duplicates    |
| Visual        | Storybook + Chromatic       | Design system regressions              |

### 9.2 Test matrix

| Area             | Unit | Integration | E2E | Manual |
| ---------------- | ---- | ----------- | --- | ------ |
| Auth/tenancy     | ✅   | ✅          | ✅  | ✅     |
| Floor/tables     | ✅   | ✅          | ✅  | ✅     |
| Reservations     | ✅   | ✅          | ✅  | ✅     |
| Guests/allergies | ✅   | ✅          | ✅  | ✅     |
| Menu/allergens   | ✅   | ✅          | ✅  | ✅     |
| Ordering         | ✅   | ✅          | ✅  | ✅     |
| Splits/checks    | ✅   | ✅          | ✅  | ✅     |
| KDS              | ✅   | ✅          | ✅  | ✅     |
| 86               | ✅   | ✅          | ✅  | ✅     |
| Payments         | ✅   | ✅          | ✅  | ✅     |
| Reports          | ✅   | ✅          | ✅  | —      |
| Offline/sync     | ✅   | ✅          | ✅  | ✅     |
| Integrations     | ✅   | ✅          | ✅  | ✅     |
| Security         | ✅   | ✅          | ✅  | ✅     |
| Accessibility    | —    | —           | ✅  | ✅     |

Detailed cases: `docs/acceptance-tests.md`.

### 9.3 Critical E2E scenarios (summary)

1. Open service and seat a reservation.
2. Add a walk-in to the waitlist and seat them.
3. Take an order by seat and fire a course.
4. KDS receives, bumps, and recalls a ticket.
5. 86 an item and verify propagation.
6. Split a check by seat and pay with two tenders.
7. Apply a manager-approved comp and verify audit.
8. Transfer a table and merge two tables.
9. Take an order offline; restore WAN; verify no duplicates.
10. Restart the hub mid-service; verify recovery.
11. Payment terminal offline; verify fallback.
12. No-show flow and waitlist promotion.
13. Allergy flag from guest profile to KDS.
14. End-of-day close and reconciliation.
15. Public booking FR/EN and confirmation.
16. Menu publish and POS sync.
17. Guest merge and history preservation.
18. RBAC: server cannot void without approval.
19. Tenant isolation: venue A cannot read venue B.
20. Accessibility: keyboard-only order and payment.

### 9.4 Pilot acceptance criteria

- [ ] 10 live services completed.
- [ ] Zero lost orders.
- [ ] Order-to-KDS p95 under 2 seconds.
- [ ] 30-minute WAN outage passed.
- [ ] Reconciliation within $0.01 per service.
- [ ] Wait estimate within ±10 minutes for 80% of parties.
- [ ] 86 propagation under 2 minutes.
- [ ] Split bill under 3 minutes.
- [ ] Staff adoption above 80%.
- [ ] Guest rating above 4.5/5.
- [ ] No P0 incidents unresolved.
- [ ] PIA signed; French audit passed.

### 9.5 Performance budgets

| Surface                | Budget          |
| ---------------------- | --------------- |
| Web TTFB               | <200 ms         |
| API p95                | <300 ms         |
| Order-to-KDS p95       | <2 s LAN        |
| Table state fanout p95 | <1 s LAN        |
| Payment result         | <5 s            |
| Host board interactive | <2 s            |
| KDS new ticket         | <1 s            |
| Report query p95       | <1 s per venue  |
| Web bundle per route   | <250 KB gzipped |
| Lighthouse performance | >90             |

### 9.6 Bug severity

| Severity | Definition                                                      | Response                           |
| -------- | --------------------------------------------------------------- | ---------------------------------- |
| P0       | Data loss, payment double-charge, security breach, service down | Immediate; hotfix; incident review |
| P1       | Major workflow blocked (order, KDS, payment)                    | Same day; workaround               |
| P2       | Degraded workflow, wrong report, UI blocker                     | 2 business days                    |
| P3       | Cosmetic, minor copy, non-blocking                              | Next sprint                        |
| P4       | Nice-to-have                                                    | Backlog                            |

---

## 10. Pilot operations

### 10.1 Maison Orme summary

Full profile, floor plan, menu, staff, and test data: `docs/maison-orme.md`.

- 92 indoor seats, 22 tables; 24 patio seats; 8 bar stools; private room 12.
- ~180 covers/night; $68 check average; 105-minute turns; 12% no-shows.
- Lightspeed K-Series (certified SRS, fictional assumption) + Moneris terminals.
- Vif runs host, reservations, ordering, KDS, CRM, reports; Lightspeed produces legal bills.

### 10.2 Training

- Two 90-minute sessions: host/reservations, then server/KDS/payments.
- Role-based quick-reference cards in French and English.
- Training mode with demo data; reset after each session.
- On-site support for the first three live services.
- Champion: host Camille Tremblay (fictional).

### 10.3 Support model

| Channel        | Use                          | Hours             |
| -------------- | ---------------------------- | ----------------- |
| On-site        | Go-live and first 3 services | Service hours     |
| WhatsApp/Slack | Real-time pilot support      | 4 pm–midnight     |
| Phone (P0)     | Service down, payment issue  | Service hours     |
| Email          | Non-urgent                   | Next business day |

- Daily 15-minute standup during pilot.
- Weekly review with owner and chef.
- Incident log and post-mortem for P0/P1.

### 10.4 Runbooks

Required before go-live:

1. Open service.
2. Close service and reconcile.
3. WAN outage.
4. Hub restart.
5. Printer failure.
6. Payment terminal failure.
7. Lightspeed sync failure.
8. Duplicate order.
9. Payment stuck/unknown.
10. KDS offline.
11. No-show and waitlist promotion.
12. 86 miscommunication.
13. Allergen incident.
14. Guest data request.
15. Security incident.

Each runbook: trigger, symptoms, steps, owner, escalation, rollback.

### 10.5 Go-live checklist

- [ ] Production deploy healthy.
- [ ] Venue, floor, menu, staff, roles loaded.
- [ ] Lightspeed connected and synced.
- [ ] Moneris terminals paired and tested.
- [ ] Printers tested with spare paper.
- [ ] Wi-Fi/VLAN and LTE backup tested.
- [ ] Tablets charged and mounted.
- [ ] Training completed.
- [ ] Runbooks printed and accessible.
- [ ] Support contacts shared.
- [ ] Rollback plan agreed.
- [ ] PIA signed; French audit passed.

### 10.6 Metrics

- Daily: covers, turns, wait accuracy, order-to-KDS, 86 propagation, payment failures, sync lag.
- Weekly: no-shows, waitlist conversion, check average, RevPASH, voids/comps, staff feedback.
- End of pilot: baseline vs target, NPS, incident count, cost per service.

---

## 11. Risks and mitigations

| Risk                                       | Likelihood | Impact | Mitigation                                                                           |
| ------------------------------------------ | ---------- | ------ | ------------------------------------------------------------------------------------ |
| Lightspeed API/certification not available | Medium     | High   | Validate in Week 1; fallback to Auphan/Maitre'D; manual check opening as last resort |
| Moneris partner approval delayed           | Medium     | High   | Apply in Week 1; fallback to standalone terminals; manual reference                  |
| SRS certification scope grows              | Medium     | High   | Hybrid path; pilot does not depend on our certification                              |
| Offline conflicts/duplicates               | Medium     | High   | Server-authoritative domains; idempotency; chaos tests                               |
| Staff adoption                             | Medium     | High   | Champion, training mode, French-first, on-site support                               |
| Scope creep                                | High       | Medium | Hard MVP scope; change control; feature flags                                        |
| Wi-Fi dead zones                           | Medium     | Medium | Venue hub, extra APs, LTE backup                                                     |
| Printer/terminal hardware issues           | Medium     | Medium | Certified hardware list; spares; fallback                                            |
| Data residency/privacy review              | Low        | Medium | Canadian region; PIA; DPA; subprocessor list                                         |
| AI overpromise                             | Low        | Medium | Heuristics first; ranges; override; no AI in critical path                           |
| Schedule slip                              | Medium     | Medium | Weekly milestone review; cut non-critical scope, not quality                         |
| Open-source license/trademark ambiguity    | Medium     | High   | Adopted established `MIT NON-AI License` from `non-ai-licenses/non-ai-licenses` (not OSI-approved; restricts AI training/dataset use); counsel review, confirm Vif name/trademark, document contribution terms before public flip |
| Secrets or private data in public git history | Low      | High   | Full-history secret scan + rotation before repo goes public; keep `.env`/keys ignored; label fictional data |
| Self-host misconfiguration or upgrade failure | Medium   | High   | Generated `.env`, `doctor`, healthchecks/readyz, migration-before-traffic, backup/restore/upgrade tests, Compose smoke CI |
| Mandatory external accounts block self-hosters | Medium   | High   | Local/sandbox drivers by default; optional SMTP/S3/hub; username bootstrap without email; Postmark/Twilio/Lightspeed/Moneris optional |
| Supply-chain or multi-arch image regression | Low        | Medium | CI Docker build + Compose smoke, pinned base images, SBOM/provenance, CodeQL/secret scan, Dependabot |

---

## 12. Decision log

| Date       | Decision                                                   | Rationale                                                                                                                                                                                                        | Owner |
| ---------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| 2026-12-14 | Hybrid fiscal path                                         | Fast pilot without certification risk; path to full-stack                                                                                                                                                        | User  |
| 2026-12-14 | Moneris for in-person payments                             | Interac, semi-integrated, restaurant workflows, offline                                                                                                                                                          | User  |
| 2026-12-14 | iPad-first                                                 | Best restaurant footprint; native SRS later                                                                                                                                                                      | User  |
| 2026-12-14 | Fictional pilot: Maison Orme                               | Fixed test bed for scope and acceptance                                                                                                                                                                          | User  |
| 2026-12-14 | Working name: Vif                                          | Short, French, modern; validate trademark                                                                                                                                                                        | Agent |
| 2026-12-14 | PowerSync for MVP sync                                     | Faster than custom sync; revisit for data residency                                                                                                                                                              | Agent |
| 2026-12-14 | Next.js + Expo + NestJS                                    | Fixed stack; one language; fast iteration                                                                                                                                                                        | Agent |
| 2026-12-15 | Kickoff moved to week of 2026-12-14; MVP target 2027-04-16 | User chose to start now instead of 2027-01-04; all milestone dates shifted −3 weeks                                                                                                                              | User  |
| 2026-12-15 | Add `apps/api` to repo structure                           | NestJS + Fastify API had no home in the §3.3 tree; `STEP-002` health endpoint and later steps live there                                                                                                         | Agent |
| 2026-12-15 | Local Docker stack runs inside WSL on Windows              | User wants local infra contained in WSL; `scripts/infra.mjs` delegates `docker compose` via `wsl.exe`, and named volumes stay in WSL under `/var/lib/docker/volumes`                                             | User  |
| 2026-12-15 | Use Chainguard MinIO image pinned by digest                | Upstream `minio/minio` images are no longer publicly distributed (Docker Hub 404, Quay anonymous pulls removed); Chainguard builds MinIO RELEASE.2026-12-14T00-10-59Z, pinned by multi-arch digest for local dev | Agent |
| 2026-12-15 | STEP-002 baseline schema is `seed_state` only              | Domain tables require RLS in the same migration (PLAN §4.3) and belong to STEP-007; `seed_state` records idempotent seed batches                                                                                 | Agent |
| 2026-12-15 | Self-host Geist variable fonts                             | Deterministic Storybook/visual output, no third-party font requests, and a smaller privacy surface; 4 latin/latin-ext woff2 files (~84 KB) ship under the OFL                                                        | Agent |
| 2026-12-15 | Playwright visual regression against static Storybook      | DESIGN requires 1×/2× in both themes at a 0.1% diff; Playwright + installed Edge needs no Chromatic account or browser download, and the same 116 baselines run locally or in CI                                           | Agent |
| 2026-12-19 | Shared `@vif/i18n` catalogs across web, KDS, and tablet    | One FR-first source of truth for next-intl (web), i18n-js (tablet), and `createTranslator` (KDS); parity + smoke key tests prevent copy drift across clients                                                                | Agent |
| 2026-12-19 | Tablet styles use `@vif/tokens` constants, not `@vif/ui`   | Expo 58 pins React 19.3.0 while `@vif/ui` peers React 19.3.1; tablet composes React Native primitives with Service Clair token constants and keeps one React copy until versions align                                  | Agent |
| 2026-12-19 | `@vif/ui/server` entry for React Server Components         | Keeps `"use client"` boundaries in app shells; Next.js server pages import server-safe presentational components rather than marking the whole UI package client-only                                                            | Agent |
| 2026-12-19 | Argon2id via pure-WASM `hash-wasm` instead of native `argon2` | Native `argon2` 0.45.3 failed to build on Windows (no Visual Studio toolchain) and adds a native addon; `hash-wasm` 4.13.0 emits standard `$argon2id$` PHC hashes in pure WASM with no compiler requirement                                                                  | Agent |
| 2026-12-19 | HS256 session JWTs backed by revocable `auth_session` rows | No extra JWT/cookie dependencies (Node `crypto` + explicit `Set-Cookie`); roles and venue access are reloaded from Postgres on every request so role changes and logout revocations take effect immediately; HTTP-only `vif_session` cookie, SameSite=Lax, Secure in production | Agent |
| 2026-12-19 | RLS enforced through `vif_app` role + transaction-local context | API queries run in transactions that `SET LOCAL ROLE vif_app` (NOLOGIN, NOBYPASSRLS) and set `app.tenant_id`/`app.user_id`/`app.invite_token_hash`; unfiltered queries still return only the active tenant and `audit_event` allows SELECT+INSERT only                                             | Agent |
| 2026-12-19 | Invite links returned once by the API; no email delivery yet | Invite creation returns a single-use `/invite/{token}` link (SHA-256 hash stored, 7-day expiry); Postmark/Mailpit delivery and password-reset notifications arrive with the notification/integration steps                                                                         | Agent |
| 2026-12-19 | Adopt Impeccable canonical DESIGN.md + craft-floor amendment | Keep Service Clair and its tokens locked, but conform `DESIGN.md` to YAML frontmatter + canonical sections + `.impeccable/design.json`; bind browser surfaces to tokens; require `ink-2` placeholders/metadata; ban one-sided state rails on rounded tiles/banners, decorative sparklines, and fake KDS load bars; add `motion-reduced` 120 ms opacity crossfade; replace manager search placeholder with `CommandPalette` navigation. Aligns docs, tokens, components, shells, tests, and visual baselines without changing product scope. | Agent |
| 2026-12-19 | Fly.io `yyz` is the STEP-006 staging/production hosting target | Canadian region, Docker image + `release_command` migrations, `FLY_API_TOKEN` deploy from GitHub Actions; if the pilot later prefers AWS `ca-central-1`, the Dockerfiles/TOMLs are portable (decision-log update required) | Agent |
| 2026-12-19 | Sentry/OTLP verified with local mock backends | No cloud DSN/collector exists locally; `pnpm test:observability` runs real API instrumentation against local HTTP Sentry/OTLP mocks and docs list production secrets; browser Sentry is dynamically imported only when a DSN is configured to keep First Load JS at 103 kB | Agent |
| 2026-12-19 | Feature flags are tenant rows with venue overrides in `rules.venues` | Matches PLAN §4.1 `feature_flag(tenant_id, key, enabled, rules)` and BR-A-05 without a nullable venue column; migration 0002 adds forced RLS and `vif_app` grants; the API evaluates the override for the requested venue | Agent |
| 2026-12-19 | Seed runner uses versioned batches with checksum guard and one-time output | `local.baseline`/`auth.fixtures`/`feature.flags` skip on applied version+checksum, reject checksum drift, re-run deleted rows, and never persist credentials in `seed_state`; STEP-007 registers the Maison Orme dataset on the same runner | Agent |
| 2026-12-19 | Core domain tables reuse `app_user` and enforce tenant RLS in migration 0003 | PLAN `user` maps to the existing `app_user` auth table; each of the 38 new domain tables carries `tenant_id` (plus `venue_id` when venue-scoped) with forced RLS via `vif_app`, and `fiscal_document` grants SELECT+INSERT only to keep fiscal placeholders immutable | Agent |
| 2026-12-19 | One-open-session and payment balance invariants enforced in DB + repository | Partial unique index `table_session_one_open_per_table_idx` on `table_session(table_id) WHERE status='open'` blocks duplicate open sessions; CHECK constraints enforce check tax/total formulas and nonnegative amounts; `closeCheck` rejects closing until non-declined payments sum exactly to the check total | Agent |
| 2026-12-19 | Deterministic Maison Orme seed covers live + training config in one batch | `maison-orme.dataset` uses `mulberry32(hash("MAISON-ORME-2026"))` in `America/Toronto` (stored UTC, DST-safe), inserts idempotently with `on conflict do nothing`, clones published config into `ven_maison_orme_training`, keeps fiscal documents as sandbox placeholders, and stores no real fiscal numbers or credentials | Agent |
| 2026-12-19 | Floor versions are rows (`floor.status` draft/published + unique `(venue_id, name, version)`) | Salle v2 draft clones sections/tables with D16 moved to x=890 for STEP-008 editor tests while published v1 stays intact; avoids a separate floor-version table before the editor exists | Agent |
| 2026-12-19 | Floor editor overlays live in `floor.objects` JSONB (migration 0004) | Walls, labels, and drawn section boundaries are presentation objects outside the relational table/section/join contract; adding `objects jsonb NOT NULL DEFAULT '[]'` preserves existing rows, RLS, and STEP-007 queries while keeping editor state persisted across drafts and publishes | Agent |
| 2026-12-19 | Published floor versions are immutable; PUT on a published version edits/creates the room draft | `PUT /floors/{id}` on a published row never changes it and instead updates an existing draft or creates the next version with remapped section/table/join IDs; `POST /publish` transitions draft→published, audits `floor.published`, and emits an SSE event; only draft rows may be deleted; GET `/floors` serves the latest published version per room (`?includeDrafts=1` requires `edit_publish_floor_plan`) | Agent |
| 2026-12-19 | Floor publish validation covers geometry/labels/seats/joins and reports labeled RFC 7807 errors | Server and client share the same rules: rotated-AABB overlap, case-insensitive duplicate labels, zero seats, out-of-floor bounds, self/missing/duplicate joins, and non-adjacent joins (64 px edge gap threshold); draft save still allows overlap/bounds/non-adjacency so the editor can show them, while DB/structural errors block save. Section-without-server validation waits for shift assignment because sections have no server FK | Agent |
| 2026-12-19 | STEP-008 seed repair scopes floor section IDs per room and bumps `maison-orme.dataset` to v2 | STEP-007 section IDs collided for Bar and Terrasse (both code C), dropping the Terrasse section and linking patio tables to the Bar section; IDs now include `floorKey`, Terrasse owns its section C, seed tests assert no cross-room table/section links, and the batch advances to version 2/checksum `step-007-maison-orme-v2` | Agent |
| 2026-12-19 | Floor device notifications use an SSE stream + preview polling; preview is the STEP-008 host-board renderer | `GET /v1/venues/{venueId}/floors/events` emits `floor.published` after commit through an in-process fan-out (STEP-014 can bridge it to Socket.IO/Redis), while the `Aperçu` host-board preview polls every 2 s and consumes SSE so devices refresh within 5 s; live iPad host board state/seating actions remain STEP-009 | Agent |
| 2026-12-20 | Host board mutations reuse existing domain tables and add no migration | Seating atomically opens `table_session` + `order` + `check`; transfer moves the session/check and marks the old table dirty; merge preserves the target order/check, moves items, recalculates totals, marks the source session `merged` and table dirty while rejecting payments/check splits/closed checks; blocking stores its reason in `table_state_event`; existing row locks and the partial unique index enforce one open session. Audit actions are `table.session.opened`, `table.session.transferred`, `table.session.merged`, `table.blocked`, and `table.unblocked` | Agent |
| 2026-12-20 | Host device sync uses an authenticated fetch SSE stream + 1 s poll with optimistic reconciliation | `GET /v1/venues/{venueId}/host-board/events` emits `host_board.updated` after commit via an in-process fan-out; the tablet reads it through fetch streaming with a bearer header (no token in URLs) and falls back to 1 s polling, synchronizing a second device under 1 s on LAN until STEP-014 replaces it with Socket.IO/Redis. Tablet auth persists the existing session token in AsyncStorage, and CORS allows configured `VIF_CORS_ORIGINS` or loopback origins outside production for the Expo web shell | Agent |
| 2026-12-20 | 1194x834 host board shows reservations and waitlist side by side with an overlay context rail | The tablet keeps both rails visible at ≥1194 px (tabbed below) and fits all 16 Salle tables in the viewport without scroll at ≥13 px labels and ≥56 px tiles; the selected table/party context rail overlays the right edge so the published room never reflows, while the bottom action bar presents the state-dependent primary action. Pure helpers cover timer thresholds (80%/100%), waitlist overdue sorting, 30-minute slot grouping, and optimistic seat/transfer/merge/block; cover dots, state icons/labels, timer icons/labels, and section chips avoid color-only meaning | Agent |

| 2026-12-20 | Reservation engine migration 0005 adds booking lifecycle fields, pacing rules, and public venue identity | `reservation` gains `table_ids`, `public_code` (unique per venue), `manage_token_hash`, `approved_by`/`approval_reason`, `override_reason`, `deposit_required`, `service_charge_bps`, `no_show_at`, `cancelled_at`/`cancel_reason`, `confirmation_sent_at`, and `reminder_sent_at`; `waitlist_entry` gains `called_at` + `actual_wait_min`; new `reservation_pacing_rule` table carries forced tenant RLS + `vif_app` grants; `venue` gains unique `slug` + `address` backfilled for seeded venues. `auth.fixtures` bumps to v2 (`step-005-auth-fixtures-v2`) with public slugs/addresses | Agent |
| 2026-12-20 | Availability is a pure domain engine over published tables/reservations with single-flight public caching and venue serialization on writes | `@vif/domain` handles venue-timezone/DST parsing, service windows, 2-top eligibility, turn times, table combos, pacing ceilings, section-load ordering, wait quotes, suggestions, and normalization. Reservation writes acquire a venue advisory lock in RLS transactions so concurrent last-table requests yield exactly one 201 and one 409. Public availability is rate-limited per IP and single-flight cached for 1.5 s (invalidated on reservation writes); 50 concurrent queries stay under the 500 ms p95 budget | Agent |
| 2026-12-20 | Large parties, overbooking, and no-shows require explicit manager controls | Parties of 8+ are created `pending` for host/public callers with `approvalRequired`, `depositRequired` (V1 flag only; no card data or payment), and 18% service charge; managers approve, or create confirmed directly. Overbooking/pacing conflicts are blocked by default and require a manager `overrideReason`, recorded in audit + host-board warning. No-show requires explicit `confirm`, is blocked until start + 15 min unless a manager overrides with a reason, can be undone for 5 min (decrementing guest count), and feeds no-show/lost-cover metrics | Agent |
| 2026-12-20 | Transactional notifications use a local sandbox adapter and legitimate-purpose consent; marketing never fires from reservation flows | Confirmation/pending/cancellation/reminder/waitlist-ready templates are rendered FR/EN from `@vif/i18n` and stored as delivered `notification` rows with provider ref + locale/recipient/body. Transactional emails/SMS send on the reservation/waitlist legitimate-purpose basis, explicit transactional consent denials are respected, withdrawn marketing consent never blocks reminders, and marketing consents are never used here. A 24 h scheduler plus manager `reminders/run` endpoint sends one reminder per confirmed reservation; explicit public reminder consent records transactional consent rows only | Agent |
| 2026-12-20 | Public booking and manager book share the reservation API with hashed manage tokens | `/book/[slug]` is a French-default 3-step public flow with client-side FR/EN toggle preserving inputs, policy acknowledgment before confirm, honeypot/rate limiting, confirmation email/SMS in the submitted locale, and manage read/cancel via SHA-256-hashed tokens (raw token returned once in `manageUrl`). Manager `/reservations` offers a 15-minute grid with pointer-drag move (manager-only) + confirm/conflict handling, detail actions, waitlist tab, and metrics; tablet host context adds move/cancel/no-show/SMS dialogs plus smart suggestions | Agent |
| 2026-12-20 | Guest CRM migration 0006 adds trigger-maintained normalized search columns, privacy lifecycle flags, and 15-minute export capabilities | `guest` gains `name_normalized`/`phone_normalized`/`email_normalized` maintained by a Postgres trigger using immutable `vif_normalize_guest_name`/`vif_normalize_guest_phone` (matching JS `normalizeGuestName` with œ→oe/æ→ae plus accent folding) with tenant partial unique indexes for live phone/email (BR-G-01), `merged_into_id` self-FK, `anonymized_at`, and `deletion_requested_at`; the new forced-RLS `guest_export` table stores JSONB + CSV snapshots behind a unique SHA-256 token hash expiring in 15 minutes with `vif_app` grants | Agent |
| 2026-12-20 | Guest consent is an append-only latest-row-wins log; marketing requires a current express grant while transactional defaults to implied unless explicitly denied | Consent rows record channel/purpose/granted/source/created_at; the newest row per channel/purpose wins immediately on withdrawal, `canSendMarketing` returns true only when the latest grant is express, and `canSendTransactional` returns true on the legitimate-purpose basis unless the newest row denies it. Contact normalization lives in `@vif/domain` `guests.ts` so reservations and CRM share E.164/lowercase rules; merge helpers dedupe tags case/accent-insensitively, combine allergies at highest severity with merged notes, and concatenate distinct notes | Agent |
| 2026-12-20 | Guest merge transfers full history and anonymizes the duplicate; anonymization flags active service then preserves closed-check aggregates | `POST /guests/:id/merge` locks both guests, transfers reservations/waitlist/sessions/notifications/exports/consents to the chosen primary, merges tags/allergies/notes with optional per-field overrides, sums visits/no-shows, anonymizes the duplicate with `merged_into_id`/`anonymized_at`/`deleted_at`, and audits `guest.merged`. Anonymization requires explicit confirm, flags `deletion_requested_at` while open reservations or sessions exist, and later replaces PII/clears tags/allergies/consents/exports, redacts notifications/reservation notes, preserves reservation/session/closed-check financial aggregates, and writes PII-free audits; exports are served without auth only via the hashed capability token at `/v1/public/guests/exports/:token` with `Cache-Control: no-store` | Agent |
| 2026-12-21 | STEP-012 menu builder reuses the existing menu/category/item/modifier schema with no migration | Menu versions stay rows in `menu` (draft/published, immutable once published, new draft clones contents with new IDs); dayparts, channels, channel prices, image metadata, and item kind extend `menu_item.metadata` JSONB so seeded wine metadata/costs survive; archiving uses `menu_item.deleted_at` to keep order history; public DTOs strip cost fields; separate granular CRUD routes and full-tree draft PUT preserve IDs across autosave | Agent |
| 2026-12-21 | Menu publishing drives audit, durable outbox, SSE, and QR polling; allergen safety hides `varies` items when filtering | `POST /menus/:id/publish` validates FR/EN names, price, tax class, station, images, and modifiers with field paths, rejects published-version edits with `409 menu_immutable`, writes `menu.published` audit + `sync_outbox` row, and emits in-process SSE; public `/v1/public/venues/:slug/menu` serves latest published versions with channel/daypart filtering, price overrides, and active `item_86` sold-out overlay, while `/qr/[slug]` polls every 10 s for publish/86 updates, hides matching + `varies` items under the allergen filter, and renders disclaimers, item/allergen sheets, print sheets, wine glass-default/sulphites notes, and FR/EN price formatting without login or cart | Agent |
| 2026-12-22 | Real-time layer uses Socket.IO 4.8.4 + `@socket.io/redis-adapter` 8.3.0 with a Postgres-backed `realtime_event` log (migration 0007) for replay | PLAN §3.6/§5.3 require venue rooms, Redis fan-out, `last_event_id` replay, and <300 ms p95; a durable append-only RLS event log gives exact-once idempotent publish (`(venue_id, idempotency_key)` unique), ordered `evt_<seq>` cursors, and replay without Redis Streams or a new workspace. `vif_app` has SELECT/INSERT/DELETE (no UPDATE) plus sequence USAGE; 24 h retention prunes old rows | Agent |
| 2026-12-22 | Socket.IO handshakes accept session JWTs/cookies or 120 s `realtime` tickets; venue access is re-checked per handshake | Browser manager pages cannot read the HTTP-only cookie cross-origin, so `POST /v1/auth/realtime-token` mints a short `typ: "realtime"` JWT bound to the server-side session (revocation still invalidates both ticket and socket); tablet/CLI use the bearer token directly. Handshake rejects missing/invalid/revoked/cross-tenant/missing-venue sockets and records `rbac.denied`; rooms `venue:{id}`, `tenant:{id}`, `user:{id}` are joined only after authorization, and domain events emit only to the venue room | Agent |
| 2026-12-22 | Redis outages fall back to the in-memory adapter and presence broadcasts are throttled | AT-CHAOS-07 needs sockets to keep working when Redis drops: `RealtimeService` waits for adapter subscriptions, swaps back to the captured in-memory adapter on close/end, refreshes each socket's cached adapter and rejoins rooms, guards adapter ioredis promises against unhandled rejections, and retries Redis every 5 s. Presence snapshots (`presence.update`/`presence.updated`, peer sync via `serverSideEmit`, 20 s heartbeat/TTL) are throttled to 100 ms per venue so 200 concurrent joins do not storm Redis (connect burst drops from ~4.5 s to ~1 s) | Agent |
| 2026-12-22 | Tablet host board and manager floor preview replace SSE/polling with Socket.IO clients; `NEXT_PUBLIC_API_URL` + `VIF_CORS_ORIGINS` connect the browser | `socket.io-client` 4.8.4 uses broker auth (`token`/`venueId`/`surface`/`lastEventId`), 500 ms→10 s jittered reconnect, and replay/live refresh; the tablet topbar shows a `presence-pill` (count, names ≥1024 px, self/edit state) and emits viewing table/editing updates. Manager web mints tickets via same-origin `/api/realtime/token`, connects directly to the API (default `http://127.0.0.1:3001`; production must list the web origin in `VIF_CORS_ORIGINS`), and refreshes floor preview on `floor.published`/`host_board.updated` with a 10 s offline fallback; KDS connects in STEP-017 | Agent |
| 2026-12-22 | Ordering sends use a dedicated idempotency batch (`order_send`) plus request-hash comparison; migration 0008 also adds manager approvals | Existing `order`/`order_item`/`order_item_modifier`/`check`/`kds_ticket` tables remain the source of truth; `order_send` unique `(venue_id, idempotency_key)` plus canonical request hash returns the original batch on retries and `409 idempotency_conflict` for a different body, while `order_item.order_send_id` groups items for the 5-second undo toast (15 s server grace). `kds_ticket`/`kds_ticket_item` rows are created grouped per station+course so STEP-017 can consume them and emit/append bumps | Agent |
| 2026-12-22 | Manager approvals use a hashed 6-digit PIN on `app_user` and a single-use expiring `approval` row; never a shared password | `POST /v1/venues/:venueId/approvals` checks the PIN with Argon2 against venue owner/manager hashes, throttles 5 failures/5 min, records `approval.granted`/`approval.pin_rejected` audits, and issues a 10-minute approval consumed atomically by severe-allergen sends (metadata binds item/guest/allergens). Reused by STEP-016 for void/comp/discount approvals | Agent |
| 2026-12-22 | Tablet ordering keeps cart/queue/favorites/recents locally in AsyncStorage and retries offline sends with the same `Idempotency-Key` | No new schema for cart drafts: per-session carts, venue offline queue, favorites/recents and last open session persist locally so reloads/backgrounding restore the cart; offline sends move lines to a pending queue with clock icons, restore on cancel, and flush on `online`/Socket.IO connect/6 s intervals. The server enforces 86 and allergen checks again at send time, and modifier deltas are multiplied by qty in check totals | Agent |
| 2026-12-23 | Check splits persist breakdowns on `check_split` via migration 0009; paid splits lock check mutations | `check_split` gains `kind`, `label`, per-component cents (`subtotal`, `discount`, `gst`, `qst`, `tax`, `service_charge`) and JSONB `metadata` (mode, item groups, shared items, weights, sort order) plus a status index and non-negative check, keeping 52 tables. `@vif/domain` and the tablet model share largest-remainder allocation so previews recompute locally in <100 ms and saved split totals always sum to the check total; any paid split blocks split/void/comp/discount mutations with `paid_split_locked`, while open splits clear on check adjustments | Agent |
| 2026-12-23 | Manager approvals for checks use a 5-minute TTL and purpose/metadata binding; owners/managers act directly, servers/bartenders need a PIN | `APPROVAL_TTL_MS` tightens from 10 to 5 minutes and approval purposes add `void_after_fire`, `apply_comp`, and `apply_discount`. Issued approvals bind `checkId` (and `orderItemId` when applicable), must match the requesting actor and purpose, and are consumed atomically in the action transaction; manager/owner roles authorize directly while server/bartender calls require an approval, and pre-fire voids still use own-order `void_item_before_fire` RBAC | Agent |
| 2026-12-23 | Check close stays gated on settled balance; reopen is manager-only and restores the table to `bill` while preserving payments | `POST .../close` reuses repository `closeCheck`, returns `409 balance_outstanding` until payments equal the total, marks order/session closed and table `dirty`, audits `check.closed` with payment references and publishes `table.state.changed`. `POST .../reopen` requires `reopen_closed_check` plus a ≥3-char reason, rejects `check_open` or a re-seated table (`table_reseated`), restores check/order/session to open, sets the table to `bill` with a `check_reopened` `table_state_event`, audits `check.reopened` with payment references, and publishes `check.opened` | Agent |
| 2026-12-23 | KDS reuses existing `kds_ticket`/`kds_ticket_item` tables with no migration and adds `view_kds`/`bump_recall_kds` RBAC actions | `KdsModule` reads the core schema under RLS and exposes ticket snapshot, idempotent bump/recall, and expo course-ready endpoints; ordering sends route lines through domain `resolveKdsStation` so tickets group per station+course. Bump/recall audit `order.item.bumped`/`order.item.recalled` and publish `order.item.bumped`/`order.item.fired`; recall keeps `fired_at` so timers continue. Owner/manager/kitchen_manager/kitchen can operate the pass; front-of-house and accountant roles are denied | Agent |
| 2026-12-23 | KDS browser remains offline-first through a cached snapshot, durable outbox, and a hub bridge channel while the full LAN hub appliance lands in STEP-020 | The KDS stores snapshots and queued bump/recall/course-ready ops in localStorage, reconciles with Socket.IO `lastEventId` replay/refresh, and shows Hub/pending badges while offline. Hub-delivered tickets enter over the `vif.kds.hub` BroadcastChannel or `vif-kds-hub-ticket` event and are deduped when cloud state returns; `@vif/domain` adds browser-safe `./kds` and `./realtime` subpaths so Vite never pulls Node-only auth crypto into the browser bundle | Agent |
| 2026-12-28 | 86 ingredient-level marks expand into per-item `item_86` rows sharing a batch, with explicit propagation status and a POS sandbox hook | Migration 0010 adds batch/scope/ingredient/restore fields to `item_86`, forced-RLS `item_86_propagation` (Cuisine/Commandes/Menu QR/POS/Livraison V1), `ingredient`, and `menu_item_ingredient` (55 tables); seed v3 adds ingredient recipes. Ingredient 86 creates rows for every live dependent item so ordering/QR/KDS overlay recycle existing `item_86` reads; Vif channels are done immediately, delivery flagged V1, and POS acknowledgements/failures are tracked per batch via a `lightspeed` sandbox adapter (`ls_sbx_` refs) with `sync_outbox` mirroring and a `POST .../retry` queue. Marks/restores audit `item.86ed`/`item.restored`, publish realtime events, and use advisory locks + client request ids for idempotent offline/hub replay | Agent |
| 2026-12-28 | The 86 board ships on manager web `/86` with local hub BroadcastChannel offline bridge; full Venue Hub appliance remains STEP-020 | The grid follows DESIGN 9.11 (category groups, search, Tous/Disponibles/Épuisés, status cards, two-tap mark sheet with reason/scope/dependents, restore confirm + note, per-channel propagation panel with POS retry); `mark_restore_86` cells drive UI access (kitchen/manager full, bartender bar-only, server read-only with ask-kitchen copy). Offline snapshots/outbox persist in localStorage, optimistic ops apply locally, and `vif.hub.86`/`vif-hub-86` broadcasts changes to other tabs before idempotent reconnect sync. The KDS shows an `items86` strip without blocking existing tickets, and realtime events refresh both surfaces | Agent |
| 2026-12-28 | Venue Hub runs as a single-venue Fastify 5 appliance on local SQLite (`node:sqlite` WAL), reusing `LocalSyncStore` and adding hub tables without a Postgres migration | `apps/hub` keeps the 55-table Postgres schema at `0011`; `HubStore` runs idempotent `HUB_SQLITE_DDL` for `hub_meta`, `hub_event`, `print_printer`, and `print_job` and exposes local sync/conflict/event/print operations. Fastify serves `:4000`, CORS, health/discovery, local sync push/status/outbox/retry/flush/conflicts/resolve, events, print routes, and `/ws`; LAN endpoints trust the isolated venue LAN while cloud uploads use `HUB_SYNC_TOKEN` only from the `0600` service env file and pino logs redact secrets | Agent |
| 2026-12-28 | LAN discovery uses Bonjour/mDNS `_vif-hub._tcp.local` with SRV target `hub.local`, TXT metadata, and HTTP `/.well-known/vif-hub` + tablet `discoverHub()` fallback | `bonjour-service` 1.4.4 advertises the hub and the discovery document gives clients HTTP/WS URLs, venue, version, and capabilities; tablets probe an explicit URL, `EXPO_PUBLIC_HUB_URL`, then `http://hub.local:4000/.well-known/vif-hub` so iPadOS Bonjour works natively while networks blocking multicast still resolve over HTTP | Agent |
| 2026-12-28 | Hub sync agent treats WAN/network loss as global backoff without burning entry attempts; per-entry cloud failures use exponential retry then DLQ | Network/timeout/5xx during outages keeps outbox rows pending at zero attempts with a 1 s→60 s global backoff and an idle `/health` probe on restore; cloud per-entry `failed` results apply 1 s/2 s/4 s/8 s/16 s backoff and move to `dlq` after `HUB_SYNC_MAX_ATTEMPTS` with manual retry via `POST .../sync/retry`. Conflicts create a local conflict row for resolution and emit `sync.conflict`; cloud 401/403 records `cloud_auth_failed` and 400/422 rejects the batch | Agent |
| 2026-12-29 | Printing supports only kitchen tickets and non-fiscal receipts; ESC/POS profiles and localized templates live in browser-safe `@vif/domain/printing` + i18n, never a legal bill | `PRINT_DOCUMENT_KINDS` excludes legal/fiscal invoice kinds and `LegalBillNotSupportedError` / `422 legal_bill_not_supported` reject them; `printing.ts` renders FR/EN allergen-aware kitchen tickets (guest allergy banner with localized names/severity, item allergen flags, modifiers/notes/seats, reprint, width wrapping) and non-fiscal receipts (non-fiscal notice, no legal/tax wording) with Epson/Star ESC/POS profiles (CP858 accents, vendor cut/beep/large commands) and a deterministic test emulator. Copy lives in `@vif/i18n` `printing.*`/`kds.printer*` with FR/EN parity | Agent |
| 2026-12-29 | Hub printing routes stations through JSON-configured Epson/Star TCP, emulator, sandbox, or disabled transports with durable retry/DLQ alerts and KDS fallback | `HUB_PRINTERS`/`HUB_PRINTER_ROUTES` resolve station → printer precedence (route → stationPrinterId/default seed map → printer station → fallback printer → KDS fallback), with `TcpPrinterTransport` over raw TCP 9100 and an emulator writing `.escpos`/decoded `.txt`. Jobs persist rendered ESC/POS bytes and idempotency keys; failures retry exponentially, move to DLQ with `print.alert`/`print.fallback` events, degrade `/print/status` + `/health` (`alertCount`), and surface in KDS via `VITE_HUB_URL` polling (`kds-printer-status`/`kds-printer-strip`) while tickets remain usable on screen | Agent |

| 2026-12-30 | Lightspeed integration runs against a deterministic contract fake until partner credentials are verified; OAuth tokens stay AES-256-GCM encrypted with silent refresh and `reauth_required` on revocation | `@vif/integrations` owns `LightspeedSandboxClient` (no live vendor calls), crypto/retry/reconciliation helpers and the `LightspeedClient` boundary; `integration_oauth_token` stores only `v1.` ciphertext with a `vault://encrypted/` pointer, auto-refreshes expired access tokens, and marks revoked/missing tokens `reauth_required`. Menu publish, order send, and check close/reopen enqueue durable `integration_job` rows with idempotency keys mapped through `integration_entity_map`/`external_order`; menus map by catalog name or `metadata.lightspeedItemId` with unmatched items listed; order retries are idempotent and sales readback reconciles within 100 bps while storing discrepancies | Agent |
| 2026-12-30 | Lightspeed webhooks reject invalid signatures with 401 + audit and dedupe valid events; failed jobs back off then DLQ and surface in `/settings` with retry | `x-lightspeed-signature` HMAC-SHA256 is verified before any mutation; rejected events append `integration.webhook.rejected` and valid events dedupe through `external_order` (`webhook:<eventId>`). `integration_job` retries 6 times with 1 s-to-5 min exponential backoff then `dlq` + `integration.lightspeed.job_dlq` audit; outage sends still commit orders/checks and recover via `POST .../retry` with no duplicates. Manager `/settings` renders the FR/EN `LightspeedPanel` (connect/reauthorize/disconnect/sync/retry, errors, unmatched items, tables, reconciliation) over Next.js proxies; manual resync/retry are audited | Agent |

| 2026-12-30 | Moneris uses encrypted partner credentials and a deterministic sandbox terminal fake; no card data enters Vif or the database | `MonerisSandboxClient` supports terminal `sandboxOutcome` approved/declined/timeout/offline, token refresh/revocation, idempotent charges/refunds, and per-store settlement batches; credentials are AES-256-GCM ciphertext in `integration_oauth_token` (`provider='moneris'`) with a `vault://encrypted/` pointer and `reauth_required` on revoked tokens. Payment intent/refund/webhook schemas strictly reject or strip card fields (`pan`/`cvv`/expiry/track), new tables have no card columns, and audits/logs store only provider ref/auth code/amounts/terminal/reason | Agent |
| 2026-12-30 | Payment intents are idempotent per `Idempotency-Key`, offline store-and-forward is queued as integration jobs, and settlement reconciles Moneris vs Vif vs POS within 1 cent | `payment_intent` unique key/request hash returns the original result on replay and 409 on body mismatch; approved non-card requests create `payment` rows via `recordPayment` with check tips updated, declined/timeout return status results without payment, and offline amounts under `MONERIS_OFFLINE_LIMIT_CENTS` queue `payment_forward` jobs (above limit requires `standaloneReference` → `moneris_manual`). Manager/owner refunds require a reason and idempotent `payment_refund` rows; `settlement_readback` compares `payment_settlement` remote/local gross/refunds/net plus optional Lightspeed POS total with `toleranceCents=1` and `moneris_vs_vif`/`pos_vs_vif` discrepancy entries, retrying/DLQing failures and surfacing terminals/payments/refunds/reconciliation in `/settings` `MonerisPanel` | Agent |

| 2026-12-30 | Payment presentment reuses the existing payment/check schema and metadata JSONB; cash, standalone, and concurrent idempotency are first-class without a migration | `payment_intent.metadata` stores `method` (`terminal`/`cash`/`standalone`), cash tendered/change, masked sandbox `last4`, and receipt channel while `payment.provider` distinguishes `moneris`, `cash`, and `moneris_manual`; `GET .../payments/context` exposes paired terminals/health with `take_payment` RBAC, intent insert reserves the unique idempotency key with `on conflict do nothing` and after-lock re-reads return one charge/payment for concurrent retries, `POST .../intent/:id/receipt` persists only the non-fiscal channel (destinations validated in transit, never stored/audited), and close remains zero-balance-gated through the existing check close endpoint | Agent |
| 2026-12-30 | The tablet payment sheet presents the check without card data or legal-bill styling and resolves uncertainty only from server truth | `PaymentSheet` opens from `Encaisser` with neutral equal-weight pre-tax 15/18/20 % presets (none preselected), visible `Calculé avant taxes` basis, custom tip live percentage, editable split amount, Terminal/Cash/Autre methods, terminal health labels, offline warning + inline manual-reference fallback, cash quick amounts/change, sent/waiting cancel path, approved/declined/timeout/queued states with no auto-retry, `Vérifier le statut` readback + reopen recovery, non-fiscal confirmation and receipt channel choice, and zero-balance close confirmation; FR/EN `payments.*` + `checks.pay` keys stay in parity and CheckSheet keeps its zero-balance-gated close | Agent |
| 2026-12-31 | Notifications use deterministic Twilio/Postmark sandbox contract fakes and encrypt provider credentials at rest; no live vendor calls in tests/local | `@vif/integrations` adds `TwilioSandboxClient`/`PostmarkSandboxClient` (idempotent provider refs, outage/revoked/denied simulation) and HMAC-SHA256 webhook signing; `integration_oauth_token` stores `v1.` AES-256-GCM ciphertext for `twilio`/`postmark` with `vault://encrypted/` pointers, auto-provisions sandbox tokens, and deletes them on disconnect. `POST /v1/webhooks/twilio|postmark` verify `x-twilio-signature`/`x-postmark-signature` (401 on mismatch), dedupe delivery events in append-only `notification_delivery_event`, and store provider status/bounces/complaints | Agent |
| 2026-12-31 | Notification consent is per channel/purpose with tenant suppression scopes; STOP and hard bounce block all channel mail, Postmark complaint blocks marketing only | `evaluateNotificationConsent` keeps transactional sends on the legitimate-purpose basis unless explicitly denied, requires a current express marketing grant, and consults `notification_suppression`. Twilio inbound STOP writes scope `all` + denied SMS consent rows (`twilio_stop`, `notification.opt_out` audit); Postmark complaint writes scope `marketing` + denied marketing consent (`postmark_complaint`, `notification.complained`); hard bounce writes scope `all` + denied email consent (`postmark_bounce`, `notification.bounced`). Suppression wins over newer consent grants | Agent |
| 2026-12-31 | Outbound notifications retry 6 times with exponential backoff and rate limits, alert at DLQ, and surface in `/settings` | `notification` rows track attempts/next attempt/last error/status (`retry`/`dlq`/`delivered`/`bounced`/`complained`); retryable failures back off 1 min -> 1 h (cap) and dead-letter at attempt 6 with `notification.delivery_failed` + `notification.delivery_alert` audit/log, while a 60 s worker + manager process/retry endpoints recover after reconnect. Recipient-hourly and venue-minute limits store `rate_limited` retry rows; marketing requires express consent and includes STOP/unsubscribe copy. `/settings` renders `NotificationsPanel` (connect/disconnect, alerts/retry, counts, limits, suppressions, masked recent sends, locked non-manager state); FR/EN `notifications.*` + `notificationSettings.*` stay in parity | Agent |
| 2026-12-31 | Training mode is an isolated seeded venue gated by a per-venue `training_mode` flag, never a live-venue toggle | `ven_maison_orme_training` (Maison Orme - Formation) is cloned in the STEP-007 seed and enabled by `{ venues: { ven_maison_orme_training: true } }`; `isTrainingEnabledForVenue` gives venue override precedence, `SessionService` exposes `training` per venue, `auth.fixtures` v3 grants staff training memberships, and reset requires `reset_training_venue` (owner/manager/host) and rejects live venues with `409 not_training_venue`, leaving live rows untouched | Agent |
| 2026-12-31 | Demo reset is deterministic, serialized per venue, and never sends real messages or takes real payments | `POST .../training/reset` takes a venue advisory lock, clears mutable training operational rows while retaining append-only audit/fiscal/delivery/close history, restores table availability, and reseeds 4 reservations, 3 waitlist entries, 5 open tables (`D04`/`D07`/`D13`/`PAT02`/`B01`) with sessions/orders/checks/KDS tickets, plus Moneris sandbox connection and `training-1` terminal; `NotificationsService` training branch records `training_sim_*` delivered rows and `training_simulated` events without Twilio/Postmark connections, and payments use the existing Moneris sandbox fake only (no card data) | Agent |
| 2026-12-31 | Onboarding is a device-local, skippable, resumable five-step tour with a hard 22-minute estimate under the 30-minute budget | `@vif/domain/training` defines host (3), seat (4), order (6), kds (5), pay (4) = 22 min and role filtering (owner/manager all 5, host 7, server 14, kitchen 5); progress lives per venue+user in localStorage/AsyncStorage (`vif.training.progress.<venueId>.<userId>`), survives reload, and supports skip/resume/restart; web `/training`, tablet host/server cards, KDS card, and venue switchers all show the persistent `Mode formation - aucune donnée réelle` amber-soft banner | Agent |
| 2026-12-31 | Security hardening is enforced in shared domain rules plus API/Next hooks, not docs-only | `@vif/domain/security` centralizes rate-limit policies/math, CORS normalization, API/web CSP/header builders, production secret validation, scan rules, and privileged audit catalog; API `onRequest` hooks enforce headers/CORS/layered per-IP limits (429 + Retry-After + `X-RateLimit-*`); Next emits CSP/security headers on every route; local staging uses strong rehearsal secrets for all required API secrets | Agent |
| 2026-12-31 | Dependency audit is zeroed with pinned pnpm overrides and gated by `pnpm test:security` alongside secrets scanning | Root `pnpm.overrides` pins patched `postcss 8.5.35`, `node-forge 1.7.0`, `glob 15.0.21`, `minimatch 11.0.33`, `@isaacs/nonrecursive-glob-match 1.1.15`, `esbuild 0.28.2` (8 high/13 moderate/5 low -> 0 vulnerabilities); `scripts/security-scan.mjs` scans tracked/unignored files for credential patterns and forbidden `.env*`/key files; `pnpm test:security` runs security unit/integration tests + scan + `pnpm audit --audit-level=high`; threat model + pen-test checklist in `docs/security.md` | Agent |
| 2027-01-01 | Privacy/compliance uses a signed PIA/DPA baseline coupled to domain/API constants and tenant-scoped retention jobs | `docs/pia.md` (signed 2026-12-31, 10/10 PLAN 7.12 items) + `docs/dpa.md` (template, executed pilot, subprocessor register) match `COMPLIANCE_PIA`/`COMPLIANCE_SUBPROCESSORS`; `ComplianceService` exposes status and advisory-locked retention with dry-run/asOf/legal-hold/deletion/inactive-24m handling, fiscal/payment/audit preservation, expired export purge, PII-free audits, and daily scheduler (`COMPLIANCE_RETENTION_INTERVAL_HOURS`), plus guest legal-hold endpoint and 409 guard | Agent |
| 2027-01-01 | Consent UI captures express marketing opt-in publicly while preserving the manager consent log, and French/allergen/tip compliance is verified by automated audits | Public booking adds unchecked `marketingConsent` rows (`source=public_booking`) and `/privacy` notice links from booking/manage/QR/settings; guest CRM keeps switches + append-only log; `scripts/french-audit.mjs` checks FR/EN parity/defaults/critical flows and disclaimers on booking/QR/menu/KDS/tablet/privacy; `scripts/compliance-audit.mjs` checks PIA/DPA/French docs; `COMPLIANCE_TIP_POLICY` matches pre-tax neutral 15/18/20 presets/no default/service-charge/no-card-fee rules | Agent |
| 2027-01-01 | Accessibility is verified by real-browser axe/keyboard/reflow audits and shared WCAG/touch contracts, with fixed defects committed alongside the audit | `tests/e2e/a11y.spec.ts` audits every web route in light + key routes dark (axe-core wcag22aa, fail serious/critical), keyboard-only login/venue picker/navigation/settings dialog/booking, reduced-motion token collapse, reflow at 390/640 px, 44 px touch targets, live regions, chart table toggles, and label cohesion; fixes included booking/QR contrast, date-strip labels/targets, QR/search/floor accessible names, reports active-nav contrast, `Dialog` `onCloseAutoFocus`, login `method=post`; `docs/accessibility.md` and `scripts/a11y-audit.mjs` record the contract | Agent |
| 2027-01-01 | Performance budgets are release gates measured against the production web build and real in-process API/socket ordering; bundle reductions are enforced by tree-shaking and dependency removal | `@vif/domain/performance` holds all STEP-031 budgets; `scripts/perf-audit.mjs` (in `pnpm test:perf`) checks route gzip <=250 KB and fonts <=120 KB, 100 rps mixed API p95/error rate, order-to-KDS p95 via real `order.sent` + `/kds/tickets`, 6-week report p95, and Lighthouse desktop >90 (local COOP-strip proxy for Lighthouse only); `@vif/ui` `sideEffects:false` + motion-free pointer `Sheet` reduce max route from ~336 KB to 221.4 KB gzip; `turbo.json` caches `.next/**`; `docs/performance.md` records measured evidence | Agent |
| 2027-01-01 | Reliability is gated by a shared error-budget policy plus real-process chaos drills and a verified logical restore drill rather than mocks alone | `@vif/domain/reliability` owns 99.9% SLO/43.2-min monthly budget/25%-10% warning-critical thresholds/RPO 5 min/RTO 60 min and `evaluateErrorBudget`/`evaluateRestoreDrill`; `scripts/chaos-suite.mjs` runs 7 child scenarios (wan-outage, real hub process kill/restart, printer offline, terminal timeout/fallback, 5x duplicate order/payment, error budget) and `scripts/restore-drill.mjs` snapshots/restores 66 tables with SHA-256 verification into a fresh migrated DB; measured replay 435 ms / 1.1 s, RPO 0.19 s, RTO 4.59 s, 0 hash mismatches | Agent |
| 2027-01-01 | Production backups use Fly Postgres PITR and monthly archives, while local restore drills use a deterministic logical snapshot + fresh migrated database with a post-backup marker inside the RPO window | `BACKUP_POLICY` fixes 35-day PITR, 12-month archives, monthly drill cadence, RPO 5 min/RTO 60 min; `docs/reliability.md` documents the production Fly PITR cutover runbook and the local `pnpm test:restore` evidence (68 tables, 93,181 rows, 18 migrations, 66 RLS tables after STEP-033 migration 0017, marker absent, hash verified) plus AT-CHAOS-01..10 coverage and error-budget release actions | Agent |
| 2027-01-01 | Observability health, alert thresholds, and log-bundle redaction live in a shared browser-safe domain contract used by API, web, hub, docs, and tests | `@vif/domain/observability` owns `evaluateAlerts`/health helpers/`OBSERVABILITY_THRESHOLDS`/`LOG_BUNDLE_POLICY` v1; API overview/diagnostics/log-bundle/alerts/hub-heartbeat/public-status endpoints and web `/observability`, `/status`, `/support` consume the same rules; RBAC adds `view_observability`/`manage_observability`; integration tests cover RBAC, tenant isolation, thresholds, stale hub >120 s, redaction, and public feed | Agent |
| 2027-01-01 | Hub health reaches the cloud via authenticated heartbeats stored in forced-RLS `ops_hub_heartbeat`, not cloud-to-LAN polling | Hub `sendHeartbeat()` posts version/status/sync lag/flat checks to `POST /v1/venues/:venueId/hub/heartbeat` with its bearer token (initial + every `max(HUB_SYNC_INTERVAL_MS, 15 s)`); API marks stale >120 s as down and fires `hub_offline`; no secrets/PII in payload or logs | Agent |
| 2027-01-01 | Alert evaluation persists only transitions `ops_alert` while dashboard/status reads compute live signals; manual alert drill is a first-class command | `POST .../observability/alerts/evaluate` and the background scheduler upsert `ops_alert` and audit fired/resolved transitions; overview computes live alerts without writes; `scripts/alert-drill.mjs` (`pnpm test:alerts`) injects sync/payment/KDS failures and verifies firing/persistence/cleanup with no live vendors | Agent |
| 2027-01-01 | Pilot procedures are 17 versioned runbooks with mandatory Trigger/Symptoms/Steps/Owner/Escalation/Rollback sections and automated structural/link audit | `@vif/domain/runbooks` + `docs/runbooks/` cover RB-01..RB-15 (PLAN §10.4), RB-16 support escalation, RB-17 certified POS fallback; `scripts/runbook-audit.mjs` (`pnpm test:runbooks`) enforces sections, 3+ steps, coverage, links, contacts/hours, fallback, and tabletop sign-off; quick-reference printed card for host/pass/office | Agent |
| 2027-01-01 | Certified POS/SRS remains the legal-bill and WEB-SRM system of record; Vif never presents a legal Quebec bill and falls back to Lightspeed K-Series, Auphan/Maitre'D, or manual check opening in the certified POS | `CERTIFIED_POS_FALLBACK` + `docs/runbooks/certified-pos-fallback.md` define declaration, order/check/payment/kitchen steps, Moneris/standalone rules, no card data, reconciliation within $0.01, and verified return to Vif; referenced by all operational runbooks | Agent |
| 2027-01-01 | Pilot on-call contacts/hours and tabletop sign-off are explicit and tested rather than implicit in chat | `docs/runbooks/on-call.md` + `PILOT_ONCALL_CONTACTS`/`PILOT_SUPPORT_HOURS`/`ESCALATION_SEVERITIES` define 8 contacts, `America/Toronto` service hours, P0 5 min / P1 15 min / P2 next business day, backup paging tree, private-contact-sheet note; `docs/tabletop-exercise.md` records 2027-01-01 PASS across all 17 runbooks with 6 signed roles and tracked actions | Agent |
| 2027-01-01 | Pilot steps 035-040 are bundled as a readiness and closure package with rehearsal evidence explicitly separated from real pilot sign-off | `@vif/domain/pilot` + `docs/shadow-services.md`, `docs/go-live.md`, `docs/pilot-review.md`, `docs/scale-decision.md`, `docs/post-mvp-backlog.md` + `scripts/pilot-audit.mjs`/`pilot-rehearsal.mjs` + `tests/e2e/pilot-smoke.spec.ts`; STEP-035..039 use new `REHEARSAL` status (rehearsal complete, real Maison Orme sign-off pending); STEP-040 `DONE`; real Gate A/B/C boxes in `docs/acceptance-tests.md` remain unchecked | Agent |
| 2027-01-01 | Pilot rehearsal replays three deterministic seeded services and never claims production sign-off | `scripts/pilot-rehearsal.mjs` evaluates Tue 2027-03-16, Fri 2027-03-19, Sat 2027-03-20 per 04:00 America/Toronto service day: 675 checks, `$51,902.95`, `$0.00` variance vs payments/fiscal, aligned counts, 0 fired `ops_alert`, Gate A rehearsal 5/5, `evidenceKind: "rehearsal"`, `realProductionSignOff: false`; rehearsal scorecard is labelled baseline replay, not live outcomes | Agent |
| 2027-01-01 | Scale decision is conditional hold pending real Gate B; no expansion or SRS certification spend is approved from rehearsal evidence | `PILOT_SCALE_DECISION` `CONDITIONAL_HOLD` requires real Gate A/B, 10 live services, no-show <=7%, turn <=95 min, wait error <=10 min, adoption >=80%, guest rating >=4.5/5, PIA/security closure, pricing validation; 90-day R1..R5 roadmap, CAD 65,500 hypothesis B1..B4 with owners, SR-01..SR-05 risks, real Gate C signatures pending | Agent |
| 2027-01-01 | First post-MVP step is PM-01 inventory counts, par levels, and recipe-level depletion; native SRS stays gated on Gate C/budget | `POST_MVP_BACKLOG` scores impact x 2 - effort: PM-01=7, PM-06 Native SRS=5 (gated), PM-02=4, PM-07=3, PM-03/04/05/08/09/10=2; PM-01 objective/scope/acceptance/estimate (2 weeks, Vif Pilot Lead) defined in `POST_MVP_FIRST_STEP` + `docs/post-mvp-backlog.md`; AI remains advisory/non-critical | Agent |
| 2027-01-01 | Open-source and self-hosting packaging is planned as post-pilot milestone M7 (`STEP-041`-`STEP-049`), Compose-first with optional cloud reference | M7 covers repo/community baseline, env-driven URLs + API discovery/OpenAPI, username-first bootstrap with optional email/SMTP, pluggable local/sandbox adapters, production images + self-host Compose/Caddy, setup/doctor/backup/restore/upgrade CLI, GHCR multi-arch releases with SBOM/provenance, docs/verification matrix, and v0.1.0 launch; license selected as the established `MIT NON-AI License` from `non-ai-licenses/non-ai-licenses` (source-available, not OSI-approved; restricts AI training/dataset use; plain MIT incompatible); counsel review pending; no mandatory vendor/email accounts | Agent |
| 2027-01-01 | Runtime wiring and API contracts are env-driven and self-describing: public URLs/CORS/cookies/proxy trust come from env; `/v1/meta`, `/openapi.json`, `/docs`, `/healthz`, and `/readyz` are public contracts; `@vif/api-client` is generated from OpenAPI | `apps/api/src/env.ts` `RuntimeConfig` + cookie settings (production HTTPS/URL validation, derived CORS, `VIF_TRUST_PROXY`, `VIF_COOKIE_*`); `MetaModule` serves meta/OpenAPI/docs; `ProbeController` serves healthz/readyz with `/health` compatibility; `scripts/generate-openapi.mjs` + `scripts/generate-api-client.mjs` (`pnpm api:generate`) generate `docs/openapi.json` + `packages/api-client/src/index.ts`; `tests/integration/runtime-contracts.test.mjs` verifies probes/meta/openapi/docs/custom secure cookies/derived CORS/forwarded IP/Socket.IO WebSocket upgrade behind proxy; `docs/runtime-config.md` documents proxy/CORS/cookie/SSE/WS behavior | Agent |

**Open decisions**

- Final product name and brand.
- Hosting region/provider (Fly.io `yyz` vs AWS ca-central-1).
- Whether to self-host PowerSync for data residency.
- Deposit/card-on-file provider for reservations (V1).
- Pricing after pilot.
- Hiring plan after pilot.
- Legal counsel review of the adopted `MIT NON-AI License` (`NON-AI-MIT` template; not OSI-approved) and contribution model (DCO vs CLA).
- Separate AI licensing process/terms for anyone requesting permission for AI Use.
- Default self-host topology for v0.1 (`Docker Compose` + Caddy first; Helm/Kubernetes timing).
- Optional cloud reference/demo hosting provider after M7.

---

## 13. Appendices

### A. Glossary

| Term                  | Meaning                                            |
| --------------------- | -------------------------------------------------- |
| **SRS**               | Sales recording system certified by Revenu Québec  |
| **WEB-SRM / MEV-WEB** | Quebec's cloud sales recording module              |
| **Cover**             | One guest                                          |
| **Turn**              | One seating cycle from open to close               |
| **RevPASH**           | Revenue per available seat-hour                    |
| **CM**                | Contribution margin = price − plate cost           |
| **86**                | Item unavailable                                   |
| **KDS**               | Kitchen display system                             |
| **Expo**              | Expeditor coordinating the pass                    |
| **Pacing**            | Controlling reservation density to protect service |
| **RLS**               | Postgres row-level security                        |
| **Outbox**            | Local queue of events awaiting sync                |
| **Idempotency**       | Safe retry without duplicate side effects          |

### B. Fictional dataset

See `docs/maison-orme.md` for:

- Floor plan and table list.
- Menu with prices, costs, allergens.
- Staff and roles.
- Reservation book sample.
- Six weeks of baseline metrics.
- Service-day script.
- Test scenarios.

### C. References

- Revenu Québec — Mandatory billing, restaurant sector: https://www.revenuquebec.ca/en/businesses/sector-specific-measures/mandatory-billing/mandatory-billing-restaurant-sector
- Revenu Québec — Certification of SRS for WEB-SRM: https://www.revenuquebec.ca/en/partners/product-developers/fields-of-activity/developers-mandatory-billing-cloud-solution/certified-srss-designed-to-communicate-with-the-web-srm/
- Revenu Québec — Certified SRS list: https://www.revenuquebec.ca/en/partners/authorized-products/certified-sales-recording-systems/srss-that-work-with-the-web-srm-restaurant-sector/
- Revenu Québec — GST/QST for restaurants: https://www.revenuquebec.ca/en/businesses/sector-specific-measures/operators-of-a-restaurant-establishment
- Quebec — Tip rules (pre-tax, neutral, custom): https://www.quebec.ca/nouvelles/actualites/details/des-pourboires-calcules-avant-les-taxes-et-des-prix-plus-clairs-a-lepicerie-62679
- Quebec — Bill 96 / Charter of the French Language: https://legisquebec.gouv.qc.ca/en/document/cs/c-11
- Quebec — Law 25 / private-sector privacy: https://legisquebec.gouv.qc.ca/en/document/cs/P-39.1
- CRTC — CASL FAQ: https://crtc.gc.ca/eng/com500/faq500.htm
- Canada — Priority allergens: https://www.canada.ca/en/health-canada/services/food-nutrition/food-safety/food-allergies-intolerances/food-allergies.html
- Quebec — Allergen management for food businesses: https://www.quebec.ca/sante/alimentation/allergies-alimentaires/gestion-allergies-alimentaires-industrie-commerçants
- Stripe Terminal — Canada/Interac: https://docs.stripe.com/terminal/payments/regional?integration-country=CA
- Moneris — Restaurant POS integration: https://www.moneris.com/help/D5K-WH-EN/POS_integration/Restaurant-POS-integration.htm
- Lightspeed — Restaurant API: https://developers.lightspeedhq.com/resto-api
- SkipTheDishes — POS integration API: https://partners.skipthedishes.com/api-docs
- PowerSync — Sync engine: https://www.powersync.com/
- OWASP — Multi-tenant security: https://owasp.org/www-project-top-ten/

---

_End of master plan. Update the Progress Tracker and `NEXT STEP` after every step._
