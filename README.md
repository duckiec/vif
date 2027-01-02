![Vif banner: warm cream card with the Vif wordmark and an illustrated restaurant floor plan](./docs/assets/banner.svg)

# Vif

Vif is restaurant software for full-service dining rooms in Quebec. It brings the floor plan, host stand, reservations, guest profiles, menus, tablet ordering, kitchen display, checks, payments, and reports into one French-first application.

[![Version](https://img.shields.io/badge/version-0.1.0-c9431b)](https://github.com/duckiec/vif/releases/tag/v0.1.0)
[![License](https://img.shields.io/badge/license-MIT%20NON--AI%20(source--available)-2e6b4f)](./LICENSE)

Version `0.1.0` is the first public release. See the [release notes](./docs/release-notes-v0.1.0.md) for what is included and what is still pilot-only. Vif is source-available under the [MIT NON-AI License](./LICENSE), not OSI-approved open source. Maison Orme, the pilot venue used throughout the docs and tests, is fictional.

## Why Vif

A full-service dining room runs on several disconnected tools: the reservation book, a floor plan whiteboard, paper tickets, a separate POS, spreadsheets for guests and staff notes, and a pile of reports nobody has time to read mid-service. Vif puts those workflows in one place that works on an iPad at the host stand and in the kitchen.

The product targets restaurants of roughly 60 to 150 seats in Quebec. The interface defaults to `fr-CA` with an `en-CA` toggle, and the rules follow local practice: GST/QST, pre-tax neutral tips, Law 25 consent and retention, and French-first critical flows. An optional local Venue Hub keeps LAN sockets, printing, and ordering alive during a WAN outage.

Two limits apply during the pilot. Vif does not store card data and does not print the legal Quebec bill; those stay with the certified POS/SRS. Lightspeed, Moneris, Twilio, Postmark, and QuickBooks flows run as deterministic sandboxes by default, with no live charges, SMS, or email.

## Features

- **Service floor:** [floor plan editor](./docs/acceptance-tests.md), host board, table states, reservations, waitlist, pacing, and the host timeline.
- **Guests:** profiles, allergies, VIP notes, consent history, duplicate merge, privacy export, anonymization, and legal hold, documented with the [Maison Orme pilot pack](./docs/maison-orme.md) and [acceptance tests](./docs/acceptance-tests.md).
- **Menu:** draft and published versions, a 14-allergen matrix, channel and daypart pricing, public QR menu, and printable allergen sheets.
- **Ordering and kitchen:** seat and course ordering on tablet, split checks, manager PIN approvals, full-screen KDS, and the 86 board with channel propagation.
- **Payments and accounting:** [Moneris sandbox integration](./docs/moneris.md), [Lightspeed sandbox integration](./docs/lightspeed.md), [payments and pre-tax tips](./docs/payments.md), [daily close and QuickBooks export](./docs/close.md), and [reports](./docs/reports.md).
- **Operations:** [notifications and consent](./docs/notifications.md), [training mode](./docs/training.md), [Venue Hub](./docs/venue-hub.md), [printing](./docs/printing.md), [observability](./docs/observability.md), [support runbook](./docs/support-runbook.md), and [reliability drills](./docs/reliability.md).
- **Security and compliance:** forced-RLS multi-tenancy, RBAC, append-only audit, rate limits, CSP/CORS, [security controls](./docs/security.md), [compliance tooling](./docs/compliance.md), [accessibility](./docs/accessibility.md), and [performance budgets](./docs/performance.md).

## Architecture

```text
Apps
  apps/api        NestJS + Fastify REST/Socket.IO API, Postgres RLS, Redis fan-out
  apps/web        Next.js manager app, public booking, QR menu, status and support pages
  apps/tablet     Expo host board and server ordering app
  apps/kds        Vite full-screen kitchen display
  apps/hub        Venue Hub appliance with SQLite outbox, LAN sockets, printing, sync

Packages
  packages/db            Drizzle schema, migrations, baseline and opt-in Maison Orme seed
  packages/domain        Shared rules: RBAC, checks, menu, reservations, reports, sync, printing
  packages/integrations  Sandbox adapters for Lightspeed, Moneris, Twilio, Postmark, QuickBooks
  packages/ui            Service Clair design system components
  packages/tokens        Design tokens, themes, and self-hosted Geist fonts
  packages/i18n          Shared FR/EN catalogs and formatters
  packages/fiscal        Fiscal adapter boundary for the certified POS/SRS
  packages/api-client    Generated API client and OpenAPI types
```

Runtime services in local development are Postgres 16, Redis 7, MinIO, and Mailpit. Product and architecture contracts live in [`PRODUCT.md`](./PRODUCT.md), [`DESIGN.md`](./DESIGN.md), and [`PLAN.md`](./PLAN.md).

## Quick start (local development)

You need Node `>=22`, pnpm `9.15.9`, and Docker. On Windows, run the commands inside WSL 2 with Docker Desktop integration enabled.

```bash
pnpm install
pnpm dev:infra
pnpm db:reset:demo
```

`pnpm db:reset:demo` validates migrations and loads the opt-in fictional Maison Orme dataset. It prints the local-only staff credentials once, including the owner TOTP secret. For an empty installation with no demo data, use `pnpm db:reset` followed by `pnpm bootstrap --tenant "Mon Bistro" --venue "Salle Principale" --owner "Propriétaire" --username proprietaire` instead.

Start the apps in separate terminals:

```bash
pnpm --filter api dev      # http://127.0.0.1:3001/health
pnpm --filter web dev      # http://localhost:3000/login
pnpm --filter tablet web   # http://localhost:8081
pnpm --filter kds dev      # http://localhost:5174
pnpm --filter hub start    # http://127.0.0.1:4000/health
```

Public routes include `/book/maison-orme`, `/qr/maison-orme`, `/status`, and `/support`. Manager routes include `/dashboard`, `/observability`, `/floor`, `/reservations`, `/guests`, `/menu`, `/86`, `/reports`, `/close`, `/settings`, and `/training`. The [first-run bootstrap guide](./docs/bootstrap.md) covers username login, optional email, copyable invites, and offline recovery with `pnpm admin reset-password --identifier <username-or-email>`.

Run `pnpm infra:down` to stop the local containers. Named volumes are kept.

## Self-hosting

Vif runs on a laptop, LAN server, or VPS with Docker Compose and Caddy. The default stack needs no domain, SMTP account, S3 bucket, Venue Hub, or vendor account.

```bash
pnpm install --frozen-lockfile
pnpm selfhost:init --bootstrap   # writes deploy/selfhost/.env, starts the stack, creates the first owner
pnpm selfhost:doctor             # checks secrets, URLs, database, Redis, providers, and health
```

The stack runs Postgres 16, Redis 7, a one-shot migration job, the API, the Next.js web app, a static KDS, and Caddy. Optional profiles add MinIO (`s3`), Mailpit (`mail`), the Venue Hub (`hub`), or local telemetry (`observability`). The migration job never seeds the demo dataset. Staff sign in with a username or optional email; invites are copyable links and do not require SMTP.

Day-2 commands are `pnpm selfhost:up`, `down`, `logs`, `ps`, `backup`, `restore`, `upgrade`, `hub-token`, and `version`. Backups cover Postgres and persistent volumes, restores verify counts and hashes, and upgrades pull pinned image tags, run migrations, and wait for health. See [runtime configuration and API contracts](./docs/runtime-config.md), [provider adapters](./docs/providers.md), the [self-hosting quickstart](./docs/selfhost/README.md), the [configuration reference](./docs/selfhost/configuration.md), and the [verification matrix](./docs/selfhost/verification-matrix.md).

Container images are published as `ghcr.io/duckiec/vif-{api,web,kds,hub}`. Release and versioning details are in [docs/release.md](./docs/release.md). Fly.io is documented as an optional reference in [docs/cloud-reference.md](./docs/cloud-reference.md) and is not required for self-hosting.

## Documentation

The [documentation index](./docs/README.md) lists every guide and explains what belongs in the public repository.

### Set up and run

- [Self-hosting quickstart](./docs/selfhost/README.md)
- [Self-host configuration](./docs/selfhost/configuration.md) and [operations](./docs/selfhost/operations.md)
- [Reverse proxy and TLS](./docs/selfhost/reverse-proxy.md)
- [First-run bootstrap and optional email](./docs/bootstrap.md)
- [Provider adapters](./docs/providers.md) and [runtime configuration](./docs/runtime-config.md)

### Build and operate

- [CI/CD and environments](./docs/ci-cd.md)
- [Release pipeline](./docs/release.md)
- [Observability](./docs/observability.md) and [support runbook](./docs/support-runbook.md)
- [Reliability and restore drills](./docs/reliability.md)
- [Printing](./docs/printing.md) and [Venue Hub](./docs/venue-hub.md)
- [Lightspeed](./docs/lightspeed.md), [Moneris](./docs/moneris.md), [payments](./docs/payments.md), and [notifications](./docs/notifications.md)
- [Reports](./docs/reports.md), [daily close](./docs/close.md), and [training mode](./docs/training.md)

### Product, security, and pilot

- [Master plan and step history](./PLAN.md), [product truth](./PRODUCT.md), and [design system](./DESIGN.md)
- [Acceptance tests](./docs/acceptance-tests.md)
- [Security](./docs/security.md), [compliance](./docs/compliance.md), [PIA](./docs/pia.md), [DPA](./docs/dpa.md), and [French UI audit](./docs/french-audit.md)
- [Accessibility](./docs/accessibility.md) and [performance](./docs/performance.md)
- [Maison Orme fictional pilot pack](./docs/maison-orme.md)
- [Runbook index](./docs/runbooks/README.md) and [tabletop exercise](./docs/tabletop-exercise.md)
- [v0.1.0 release notes](./docs/release-notes-v0.1.0.md), [launch checklist](./docs/launch-checklist.md), [roadmap](./docs/roadmap.md), and [optional cloud reference](./docs/cloud-reference.md)

## Project status

The software surface through `STEP-034` includes the pilot runbooks and tabletop exercise (`STEP-034`) and the observability and support tooling (`STEP-033`). The Pilot readiness and closure bundle (STEP-035..STEP-040) is tracked as a separate package: `STEP-035` through `STEP-039` are `REHEARSAL` because the rehearsal evidence is complete while real Maison Orme Gate A/B/C sign-off is still pending, and `STEP-040` is `DONE`. See [shadow services](./docs/shadow-services.md), [go-live](./docs/go-live.md), [pilot review and evaluation](./docs/pilot-review.md), [scale decision](./docs/scale-decision.md), and [post-MVP backlog](./docs/post-mvp-backlog.md). `pnpm test:pilot` runs `scripts/pilot-audit.mjs` and `scripts/pilot-rehearsal.mjs` against that package, and `pnpm test:e2e -- pilot-smoke` covers the browser smoke path.

The repository packaging through `STEP-049` is complete: open-source baseline, env-driven API contracts, username-first bootstrap, provider adapters, self-host Compose kit and CLI, release workflow, self-host docs, and launch notes. The `v0.1.0` tag was pushed on 2027-01-02, and the Release workflow published the multi-arch `ghcr.io/duckiec/vif-{api,web,kds,hub}` images and the GitHub release. Remaining launch items, including legal counsel review, GitHub metadata, and clean-machine verification, are tracked in the [launch checklist](./docs/launch-checklist.md).

## Commands and verification

`pnpm test` builds the workspace packages first and then runs Vitest, so it works from a clean checkout. Other common checks:

```bash
pnpm test             # unit and invariant tests
pnpm test:db          # Postgres and Redis integration tests
pnpm test:e2e         # Playwright browser flows
pnpm lint
pnpm typecheck
pnpm build
pnpm test:security    # security tests, secret scan, dependency audit
pnpm test:compliance  # compliance tests, PIA/DPA audit, French parity
pnpm test:docs        # relative Markdown link check
pnpm prelaunch:check  # license, community files, demo-seed opt-in, links
pnpm api:generate     # rebuild docs/openapi.json and the API client
```

More targeted suites are defined in `package.json` and described in [docs/ci-cd.md](./docs/ci-cd.md).

## Community

- Read [CONTRIBUTING.md](./CONTRIBUTING.md) before opening a pull request.
- Use [SUPPORT.md](./SUPPORT.md) for usage questions, bug reports, and licensing or AI-permission requests.
- Report security issues privately as described in [SECURITY.md](./SECURITY.md), never in a public issue.
- Participation follows [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md) and [GOVERNANCE.md](./GOVERNANCE.md). Changes are listed in [CHANGELOG.md](./CHANGELOG.md).

## License

Vif uses the [MIT NON-AI License](./LICENSE) from [`non-ai-licenses/non-ai-licenses`](https://github.com/non-ai-licenses/non-ai-licenses). It keeps MIT-style permissions for general use and adds restrictions against using the software or derivatives to train or improve machine learning models or include them in AI training datasets. This makes the project source-available, not OSI-approved open source. Plain MIT is not offered as an alternative because it would permit AI training use. Contact the maintainers through the repository for licensing questions or separate permission.
