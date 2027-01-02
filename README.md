# Vif - Restaurant OS

**A calm, French-first operating layer for full-service restaurants.** Floor, reservations, guests, ordering, kitchen, payments, and profit signals - built for Quebec and piloted at the fictional Maison Orme.

> **Status:** Software MVP and pilot readiness package are complete through `STEP-040`; open-source and self-hosting packaging is in progress under milestone M7 (`STEP-041`..`STEP-049`) - see [`PLAN.md`](./PLAN.md).
>
> **License:** source-available [`MIT NON-AI License`](./LICENSE) (MIT-style terms with AI training/dataset restrictions). This is **not OSI-approved open source**; see [License](#license).
>
> **Pilot data is fictional:** Maison Orme, its staff, menu, prices, reservations, metrics, addresses, and vendor assumptions are invented for requirements and testing. Nothing here is real customer, vendor, or fiscal evidence.

---

## Why Vif

Full-service restaurants run on a loud, fast room and a pile of disconnected tools. Vif puts the host stand, the service pace, the guest memory, and the profit signals in one system that stays calm during service:

- **French-first (`fr-CA` default, `en-CA` secondary)** with Bill 96-friendly critical flows.
- **Offline-capable service** through a local Venue Hub, durable outbox, and calm sync states.
- **One source of truth per object**: floor state, menus, orders, checks, payments, and fiscal references.
- **Quebec-aware**: GST/QST, pre-tax neutral tipping, Law 25 consent/retention, and a certified POS/SRS boundary during the pilot.
- **No card data in Vif**, and **no legal Quebec bill printed by Vif** during the pilot - the certified POS issues legal bills.

## Features

- **Host stand and floor**: visual floor editor, table states, turns, sections, transfers, merges, blocking, waitlist, reservations, pacing, and day-of timeline.
- **Reservations and waitlist**: public FR/EN booking, availability, no-show rules, reminders, wait quotes, and conversion metrics.
- **Guest CRM**: profiles, allergies, VIP notes, consent log, duplicate merge, privacy export, anonymization, and legal hold.
- **Menu and allergens**: draft/publish versions, 14-allergen matrix, channel/daypart pricing, public QR menu, and printable allergen sheets.
- **Ordering and checks**: seat/course ordering, modifiers, 86 substitutes, split checks, shared items, voids/comps with manager PIN approvals, and close/reopen.
- **Kitchen**: full-screen KDS by station, bump/recall, expo, timers, allergen banners, 86 strip, and printer fallback.
- **86 board**: two-tap item/ingredient marking, dependent-item expansion, per-channel propagation, POS retry queue, and offline hub bridge.
- **Payments and close**: Moneris sandbox integration, pre-tax neutral tip presets, split card/cash tender, readback/uncertainty handling, daily close snapshots, cash/card variance, and QuickBooks sandbox export.
- **Reports**: covers, check average, turns, RevPASH, sales mix, menu engineering, voids/comps, waitlist/no-shows, tax, tips, and signed CSV exports.
- **Operations**: Venue Hub appliance, ESC/POS printing, Lightspeed and Moneris sandbox adapters, notifications/consent pipeline, training venue/tour, observability dashboard, alerts, redacted log bundles, and public status page.
- **Security and quality**: forced-RLS multi-tenancy, RBAC, append-only audit, layered rate limits, CSP/CORS, encrypted vendor tokens, PIA/DPA docs, WCAG 2.2 AA audits, performance budgets, chaos suite, and restore drill.

## Architecture

```text
Apps
  apps/api        NestJS + Fastify REST/Socket.IO API, Postgres RLS, Redis fan-out
  apps/web        Next.js manager web, public booking, QR menu, status/support
  apps/tablet     Expo host board + server ordering app (iPad/iPhone/web)
  apps/kds        Vite full-screen kitchen display
  apps/hub        Venue Hub appliance (SQLite outbox, LAN WS, printing, sync)

Packages
  packages/db          Drizzle schema, migrations, deterministic Maison Orme seed
  packages/domain      Browser-safe rules: RBAC, checks, menu, reservations, reports, sync, etc.
  packages/integrations  Sandbox contract adapters (Lightspeed, Moneris, Twilio, Postmark, QuickBooks)
  packages/ui          Service Clair design system components
  packages/tokens      Design tokens and themes (light/dark/pass)
  packages/i18n        Shared FR/EN catalogs and formatters
  packages/fiscal      Fiscal adapter boundary (certified POS during pilot)
  packages/api-client  API client package (OpenAPI generation lands in STEP-042)
```

Runtime services are Postgres 16, Redis 7, MinIO (S3-compatible storage), and Mailpit (local SMTP capture). The canonical product/architecture contracts are [`PRODUCT.md`](./PRODUCT.md), [`DESIGN.md`](./DESIGN.md), and [`PLAN.md`](./PLAN.md).

## Quick start (local development)

**Prerequisites:** Node `>=22` (Node 22 target; Node 24 works), pnpm `9.15.9`, and Docker (on Windows, Docker runs inside WSL). The stack defaults work without a `.env` file; copy `.env.example` to `.env` only for overrides.

```bash
pnpm install
pnpm dev:infra        # Postgres, Redis, MinIO, Mailpit (WSL Docker on Windows)
pnpm db:reset:demo    # migrate + opt-in fictional Maison Orme demo seed; prints local-only credentials once
# or a clean first-run setup with no demo data (username + password, email optional):
pnpm db:reset         # schema + safe baseline only (no fictional tenants/users)
pnpm bootstrap --tenant "Mon Bistro" --venue "Salle Principale" --owner "Propriétaire" --username proprietaire
```

Then start the apps in separate terminals:

```bash
pnpm --filter api dev      # http://127.0.0.1:3001/health
pnpm --filter web dev      # http://localhost:3000/login
pnpm --filter tablet web   # http://localhost:8081 (host/server)
pnpm --filter kds dev      # http://localhost:5174
# optional Venue Hub after build:
pnpm --filter hub start    # http://127.0.0.1:4000/health
```

`pnpm db:reset:demo` prints the generated local-only staff credentials **once**; `elise@maison-orme.example` (owner) requires the printed TOTP secret. The fictional demo seed is strictly opt-in: plain `pnpm db:reset`/`pnpm db:seed` only apply the safe baseline, and never run automatically in production. For a real first-run install use `pnpm bootstrap` (username required, email optional, no SMTP needed) and `pnpm admin reset-password --identifier <username-or-email>` for offline recovery; see [`docs/bootstrap.md`](./docs/bootstrap.md). Public pages include `/book/maison-orme`, `/qr/maison-orme`, `/status`, and `/support`. Manager pages include `/dashboard`, `/observability`, `/floor`, `/reservations`, `/guests`, `/menu`, `/86`, `/reports`, `/close`, `/settings`, and `/training`.

Stop apps with `Ctrl+C`; stop local infrastructure with `pnpm infra:down` (named volumes are kept).

## Self-hosting

Self-hosting is being packaged under M7: production images, `deploy/selfhost/` Docker Compose + Caddy, first-run bootstrap, optional email/SMTP, pluggable local/sandbox adapters, setup/backup/restore/upgrade CLI, and GHCR releases. The current repository already runs the local development stack above; the cloud Fly.io configs remain an optional reference deployment.

Design goals for self-hosting (tracked in [`PLAN.md`](./PLAN.md) `STEP-041`..`STEP-049`):

- **No mandatory vendor or email account**: local/sandbox adapters work out of the box; SMTP, S3/MinIO, Postmark/Twilio, Lightspeed/Moneris, and the Venue Hub are optional.
- **Username-first bootstrap**: first-run setup (`pnpm bootstrap`) needs no email server or verification link; staff can log in by username or email, invites are copyable links, and `pnpm admin` recovers accounts offline.
- **Compose-first**: Docker Compose + Caddy is the v0.1 self-host path; Helm can come later.
- **Honest status**: this packaging track is in progress; the commands and files land step by step.

## Documentation

- [Docs index and public/internal boundary](./docs/README.md)
- [Master plan and roadmap](./PLAN.md)
- [Product truth](./PRODUCT.md) and [design system contract](./DESIGN.md)
- [Fictional pilot venue pack (Maison Orme)](./docs/maison-orme.md)
- [Acceptance tests](./docs/acceptance-tests.md)
- [CI/CD, environments, observability, and seed runner](./docs/ci-cd.md)
- [First-run bootstrap, username login, and optional email](./docs/bootstrap.md)

| Area | Documents |
| --- | --- |
| **Pilot readiness** | [Shadow services](./docs/shadow-services.md) · [Go-live](./docs/go-live.md) · [Pilot review/evaluation](./docs/pilot-review.md) · [Scale decision](./docs/scale-decision.md) · [Post-MVP backlog](./docs/post-mvp-backlog.md) · [Tabletop exercise](./docs/tabletop-exercise.md) |
| **Runbooks** | [Runbook index](./docs/runbooks/README.md) · [On-call contacts/hours](./docs/runbooks/on-call.md) · [Quick reference](./docs/runbooks/quick-reference.md) · [Certified POS fallback](./docs/runbooks/certified-pos-fallback.md) |
| **Operations & support** | [Runtime config & API contracts](./docs/runtime-config.md) · [First-run bootstrap & auth](./docs/bootstrap.md) · [Observability](./docs/observability.md) · [Support runbook](./docs/support-runbook.md) · [Reliability/chaos/restore](./docs/reliability.md) · [Venue Hub](./docs/venue-hub.md) · [Printing](./docs/printing.md) |
| **Integrations** | [Lightspeed](./docs/lightspeed.md) · [Moneris](./docs/moneris.md) · [Payments](./docs/payments.md) · [Notifications](./docs/notifications.md) |
| **Product features** | [Reports](./docs/reports.md) · [Daily close/QuickBooks](./docs/close.md) · [Training mode](./docs/training.md) |
| **Security & compliance** | [Security](./docs/security.md) · [Compliance](./docs/compliance.md) · [PIA](./docs/pia.md) · [DPA](./docs/dpa.md) · [French audit](./docs/french-audit.md) |
| **Quality** | [Accessibility](./docs/accessibility.md) · [Performance](./docs/performance.md) |
| **Community** | [Contributing](./CONTRIBUTING.md) · [Code of Conduct](./CODE_OF_CONDUCT.md) · [Security policy](./SECURITY.md) · [Support](./SUPPORT.md) · [Governance](./GOVERNANCE.md) · [Changelog](./CHANGELOG.md) · [License](./LICENSE) |

## Project status

| Milestone | Status | Notes |
| --- | --- | --- |
| M0-M4 (STEP-001..STEP-034) | `DONE` | Foundation, core domain, service flow, integrations/payments, pilot hardening |
| M5-M6 (STEP-035..STEP-040) | `REHEARSAL` / `DONE` | **Pilot readiness and closure bundle (STEP-035..STEP-040)**: rehearsal evidence complete, real Maison Orme Gate A/B/C sign-off pending; STEP-040 backlog `DONE` |
| STEP-033 | `DONE` | Observability/support dashboard, alerts, redacted log bundles, status page |
| STEP-034 | `DONE` | 17 pilot runbooks, on-call plan, printable quick reference, tabletop sign-off |
| M7 (STEP-041..STEP-049) | In progress | Open-source baseline, env-driven APIs, first-run bootstrap + optional email, optional email/SMTP providers, self-host Compose, GHCR releases, docs, v0.1.0 |

## Commands and verification

```bash
pnpm test             # Vitest unit/invariant suites
pnpm test:db          # Postgres/Redis integration suites (build first)
pnpm test:e2e         # Playwright browser E2E (starts API/web/tablet/KDS)
pnpm lint             # Biome
pnpm typecheck        # all workspaces + root
pnpm build            # all 14 workspaces
pnpm test:security    # security suites + secrets scan + dependency audit
pnpm test:compliance  # compliance suites + PIA/DPA/French audits
pnpm test:a11y        # accessibility audits and Playwright axe/keyboard/reflow suite
pnpm test:perf        # bundle/font/API/order/KDS/report/Lighthouse budgets
pnpm test:chaos       # WAN, hub restart, printer/terminal, duplicate order/payment, error budget
pnpm test:restore     # logical Postgres restore drill (RPO/RTO + hashes)
pnpm test:observability # observability suites + manual alert drill
pnpm test:runbooks    # runbook sections/coverage/links/on-call/fallback/tabletop audit
pnpm test:tabletop    # tabletop sign-off verification
pnpm test:pilot       # STEP-035..040 audit (scripts/pilot-audit.mjs) + seed rehearsal (scripts/pilot-rehearsal.mjs)
pnpm test:e2e -- pilot-smoke # service smoke: API health, status/support, owner dashboard/observability, tablet/KDS
pnpm test:docs        # relative Markdown link check
pnpm test:history     # full git-history secret scan
pnpm api:generate     # build + regenerate docs/openapi.json and packages/api-client from routes
```

Key docs and runbooks are checked by `scripts/pilot-audit.mjs`, `scripts/pilot-rehearsal.mjs`, `scripts/docs-link-check.mjs`, and `scripts/history-secret-scan.mjs`. The pilot package is `pnpm test:pilot`; the service smoke is `pnpm test:e2e -- pilot-smoke`.

## Community

- Read [`CONTRIBUTING.md`](./CONTRIBUTING.md) before opening a PR.
- Report vulnerabilities privately through [`SECURITY.md`](./SECURITY.md) - never in a public issue.
- Use [`SUPPORT.md`](./SUPPORT.md) for questions, bug reports, feature requests, and licensing/AI-permission requests.
- Participation is governed by [`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md) and [`GOVERNANCE.md`](./GOVERNANCE.md).

## License

Vif uses the **[MIT NON-AI License](./LICENSE)** from [`non-ai-licenses/non-ai-licenses`](https://github.com/non-ai-licenses/non-ai-licenses): MIT-style permissions for general use, with restrictions prohibiting use of the Software or derivatives to train or improve machine learning algorithms or inclusion in AI-training datasets. This is source-available and **not OSI-approved open source**; plain MIT is intentionally not offered as an alternative because it would permit AI training use. Contact the maintainers through the repository for licensing questions or separate permission.
