# Vif — Restaurant OS

**A calm, French-first operating layer for full-service restaurants.** Floor, reservations, guests, ordering, kitchen, payments, and profit signals — built for Quebec, piloted at the fictional Maison Orme.

> **Status:** In progress — `STEP-001` complete (2026-12-15).
> **Next step:** `STEP-002 — Local stack and database`.
> **Pilot target:** Maison Orme live Tue 2027-03-23; MVP accepted 2027-04-16.
>
> **Schedule note:** kickoff was re-anchored on 2026-12-15 from 2027-01-04 to the week of 2026-12-14 at the user's request. All dates shifted −3 weeks.

---

## What this repository is

This is a **plan-first repository**. The documents are the product contract; code is generated step by step against them. The monorepo and quality gates exist now; app frameworks arrive in later steps (`STEP-003`–`STEP-004`).

| File                                                     | What it is                                                                                                           |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| [`PLAN.md`](./PLAN.md)                                   | Master plan: product, architecture, data model, API, 40 implementation steps, milestones, schedule, risks, decisions |
| [`DESIGN.md`](./DESIGN.md)                               | Locked visual system: tokens, typography, components, screen-by-screen specs, motion, accessibility, QA              |
| [`docs/maison-orme.md`](./docs/maison-orme.md)           | Fictional pilot venue: floor plan, 40-item menu, staff, baseline data, demo script, seed spec                        |
| [`docs/acceptance-tests.md`](./docs/acceptance-tests.md) | RBAC matrix and testable acceptance criteria for every area                                                          |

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
  web/          Next.js manager, public booking, QR menu   (shell: STEP-004)
  tablet/       Expo host + server app for iPad/iPhone     (shell: STEP-004)
  kds/          Vite kitchen display                       (shell: STEP-004)
  hub/          Venue hub: Fastify, local DB, printing     (STEP-020)
  api/          NestJS + Fastify cloud API                 (STEP-005+)
packages/
  db/           Drizzle schema, migrations, seeds          (STEP-002/007)
  domain/       Entities, rules, Zod schemas               (STEP-005+)
  api-client/   Generated OpenAPI client                   (STEP-005+)
  ui/           Web design system                          (STEP-003)
  tokens/       DESIGN.md tokens as CSS + TS               (STEP-003)
  i18n/         FR/EN catalogs and formatters              (STEP-004)
  integrations/ Lightspeed, Moneris, Twilio, Postmark, QBO (STEP-022+)
  fiscal/       FiscalAdapter interface + adapters         (STEP-022)
  config/       Shared TypeScript/Biome/Tailwind presets   (STEP-003)
tests/
  smoke.test.ts Monorepo invariants (Vitest)
  e2e/          Browser E2E (Playwright; grows from STEP-004)
docs/           Pilot pack and acceptance tests
```

All workspace placeholders compile but contain **no business logic**.

## Local development

`STEP-001` tooling is live. Node 22 is the target (`.nvmrc`); the current local machine runs Node 24.21.0, which satisfies `engines: >=22`. pnpm is pinned to `9.15.9`.

```bash
pnpm install
pnpm lint          # Biome
pnpm typecheck     # all workspaces + root configs
pnpm test          # Vitest workspace invariants
pnpm test:e2e      # Playwright runner smoke
pnpm build         # Turborepo, 14 workspaces
```

The local stack and app shells arrive next:

```bash
pnpm dev:infra     # Postgres, Redis, MinIO, Mailpit (STEP-002)
pnpm db:migrate    # (STEP-002)
pnpm db:seed       # deterministic Maison Orme data (STEP-007)
pnpm dev           # all apps (STEP-004)
```

Demo credentials are printed once by the seed script. They are local-only and never committed.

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
