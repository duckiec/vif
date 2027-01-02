# Vif - Restaurant OS

**A calm, French-first operating layer for full-service restaurants.** Floor, reservations, guests, ordering, kitchen, payments, and profit signals - built for Quebec and piloted at the fictional Maison Orme.

> **Status:** Software MVP and pilot readiness package are complete through `STEP-040`; open-source, self-hosting, and v0.1.0 release packaging is complete through `STEP-049` (`STEP-041`..`STEP-046` and `STEP-048` `DONE`; `STEP-047` and `STEP-049` `REHEARSAL` pending live GHCR publish/tag, GitHub-admin settings/labels/discussions, and legal counsel review) - see [`PLAN.md`](./PLAN.md) and [`docs/release-notes-v0.1.0.md`](./docs/release-notes-v0.1.0.md).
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

Run Vif on your own machine or LAN server with Docker Compose + Caddy — no domain, SMTP server, S3 bucket, Venue Hub, or vendor account required. See the [self-host quickstart & docs](./docs/selfhost/README.md), [configuration reference](./docs/selfhost/configuration.md), and [verification matrix](./docs/selfhost/verification-matrix.md).

```bash
pnpm install --frozen-lockfile
pnpm selfhost:init --bootstrap   # generate .env/secrets, start stack, create first owner (prints one-time credentials)
pnpm selfhost:doctor             # validate secrets, URLs, DB/Redis, providers, and stack health
```

- **Stack:** Postgres 16, Redis 7, a one-shot migration job (never demo seed), API, Next.js web, static KDS, and Caddy in `deploy/selfhost/compose.yml`. Optional profiles: `s3` (MinIO), `mail` (Mailpit/SMTP), `hub` (Venue Hub), `observability` (Grafana LGTM).
- **Operations:** `pnpm selfhost:up|down|logs|ps|backup|restore|upgrade|hub-token|version` with secrets/URL validation (`doctor`), Postgres + volume backup/restore, pinned image upgrades, and offline owner recovery via `pnpm admin reset-password`.
- **No mandatory vendor or email account:** local log mail, local filesystem storage, and sandbox POS/payments/SMS are defaults; SMTP/Postmark, Twilio, Lightspeed, Moneris, S3/MinIO, and the Venue Hub are optional. `/v1/meta` reports configured adapter modes without secrets.
- **Username-first bootstrap:** `pnpm bootstrap` creates the first tenant/venue/owner with username + password (email optional, no verification gate); staff log in by username or email and invites are copyable links.
- **Demo seed is opt-in:** `pnpm db:reset` / `pnpm db:seed` apply only the safe baseline; use `pnpm db:reset:demo` / `pnpm db:seed:demo` explicitly for fictional Maison Orme data. Production Compose never auto-seeds demo data.
- **Images and releases:** multi-stage non-root Dockerfiles and GHCR multi-arch release workflow for `ghcr.io/duckiec/vif-{api,web,kds,hub}` (see [`docs/release.md`](./docs/release.md)); optional Fly.io reference in [`docs/cloud-reference.md`](./docs/cloud-reference.md) is not required for self-hosting.
- **v0.1.0 launch:** [`docs/release-notes-v0.1.0.md`](./docs/release-notes-v0.1.0.md), [`docs/launch-checklist.md`](./docs/launch-checklist.md), [`docs/roadmap.md`](./docs/roadmap.md). Legal counsel review of the MIT NON-AI License and GitHub-admin launch steps remain pending human sign-off before the public tag.

## Documentation

- [Docs index and public/internal boundary](./docs/README.md)
- [Master plan and roadmap](./PLAN.md)
- [Product truth](./PRODUCT.md) and [design system contract](./DESIGN.md)
- [Fictional pilot venue pack (Maison Orme)](./docs/maison-orme.md)
- [Acceptance tests](./docs/acceptance-tests.md)
- [CI/CD, environments, observability, and seed runner](./docs/ci-cd.md)
- [Self-hosting quickstart & docs](./docs/selfhost/README.md)
- [First-run bootstrap, username login, and optional email](./docs/bootstrap.md)
- [Provider adapters (SMTP, SMS, payments, POS, storage)](./docs/providers.md)
- [v0.1.0 release notes](./docs/release-notes-v0.1.0.md) and [launch checklist](./docs/launch-checklist.md)
- [Optional Fly.io/cloud deployment reference](./docs/cloud-reference.md) and [roadmap](./docs/roadmap.md)

| Area | Documents |
| --- | --- |
| **Pilot readiness** | [Shadow services](./docs/shadow-services.md) · [Go-live](./docs/go-live.md) · [Pilot review/evaluation](./docs/pilot-review.md) · [Scale decision](./docs/scale-decision.md) · [Post-MVP backlog](./docs/post-mvp-backlog.md) · [Tabletop exercise](./docs/tabletop-exercise.md) |
| **Runbooks** | [Runbook index](./docs/runbooks/README.md) · [On-call contacts/hours](./docs/runbooks/on-call.md) · [Quick reference](./docs/runbooks/quick-reference.md) · [Certified POS fallback](./docs/runbooks/certified-pos-fallback.md) |
| **Self-hosting** | [Quickstart & docs index](./docs/selfhost/README.md) · [Architecture](./docs/selfhost/architecture.md) · [Configuration](./docs/selfhost/configuration.md) · [Reverse proxy/TLS](./docs/selfhost/reverse-proxy.md) · [Providers](./docs/selfhost/providers.md) · [Operations](./docs/selfhost/operations.md) · [Security checklist](./docs/selfhost/security-checklist.md) · [Hardware](./docs/selfhost/hardware.md) · [Verification matrix](./docs/selfhost/verification-matrix.md) |
| **Operations & support** | [Runtime config & API contracts](./docs/runtime-config.md) · [Provider adapters](./docs/providers.md) · [First-run bootstrap & auth](./docs/bootstrap.md) · [Release pipeline](./docs/release.md) · [Observability](./docs/observability.md) · [Support runbook](./docs/support-runbook.md) · [Reliability/chaos/restore](./docs/reliability.md) · [Venue Hub](./docs/venue-hub.md) · [Printing](./docs/printing.md) |
| **Release & launch** | [v0.1.0 release notes](./docs/release-notes-v0.1.0.md) · [Launch checklist](./docs/launch-checklist.md) · [Optional cloud reference](./docs/cloud-reference.md) · [Roadmap](./docs/roadmap.md) |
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
| M7 (STEP-041..STEP-049) | `DONE` / `REHEARSAL` | Open-source baseline, env-driven APIs, first-run bootstrap + optional email, pluggable providers, self-host Compose kit/CLI, self-host docs, and v0.1.0 launch artifacts complete (`STEP-041`..`STEP-046` and `STEP-048` `DONE`; `STEP-047` GHCR release pipeline and `STEP-049` public launch are `REHEARSAL` pending live GitHub Actions/GHCR publish/tag, GitHub admin settings/labels/discussions, and legal counsel sign-off) |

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
pnpm prelaunch:check  # offline v0.1.0 preflight (license/community/docs/demo-opt-in/links)
pnpm test:history     # full git-history secret scan
pnpm api:generate     # build + regenerate docs/openapi.json and packages/api-client from routes
pnpm selfhost:init    # generate self-host Compose .env/secrets (add --bootstrap for first owner)
pnpm selfhost:doctor  # validate self-host config and optionally live health
```

Key docs and runbooks are checked by `scripts/pilot-audit.mjs`, `scripts/pilot-rehearsal.mjs`, `scripts/docs-link-check.mjs`, and `scripts/history-secret-scan.mjs`. The pilot package is `pnpm test:pilot`; the service smoke is `pnpm test:e2e -- pilot-smoke`.

## Community

- Read [`CONTRIBUTING.md`](./CONTRIBUTING.md) before opening a PR.
- Report vulnerabilities privately through [`SECURITY.md`](./SECURITY.md) - never in a public issue.
- Use [`SUPPORT.md`](./SUPPORT.md) for questions, bug reports, feature requests, and licensing/AI-permission requests.
- Participation is governed by [`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md) and [`GOVERNANCE.md`](./GOVERNANCE.md).

## License

Vif uses the **[MIT NON-AI License](./LICENSE)** from [`non-ai-licenses/non-ai-licenses`](https://github.com/non-ai-licenses/non-ai-licenses): MIT-style permissions for general use, with restrictions prohibiting use of the Software or derivatives to train or improve machine learning algorithms or inclusion in AI-training datasets. This is source-available and **not OSI-approved open source**; plain MIT is intentionally not offered as an alternative because it would permit AI training use. Contact the maintainers through the repository for licensing questions or separate permission.
