<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/banner-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/banner.svg">
    <img alt="Vif banner: wordmark and restaurant floor plan illustration" src="./docs/assets/banner.svg">
  </picture>
</p>

<h1 align="center">Vif</h1>

<p align="center">Restaurant software for full-service dining rooms in Quebec.</p>

<p align="center">
  <a href="https://github.com/duckiec/vif/releases/tag/v0.1.0"><img alt="Version 0.1.0" src="https://img.shields.io/badge/version-0.1.0-c9431b"></a>
  <a href="./LICENSE"><img alt="License: MIT NON-AI, source-available" src="https://img.shields.io/badge/license-MIT%20NON--AI%20(source--available)-2e6b4f"></a>
</p>

Vif covers the floor, reservations, guests, menus, tablet ordering, kitchen display, checks, payments, daily close, and reports in one French-first app (`fr-CA`, `en-CA`).

> [!NOTE]
> Vif stores no card data and does not print the legal Quebec bill; those stay with the certified POS/SRS. Vendor adapters default to sandboxes. Maison Orme, the pilot venue, is fictional.

## Why Vif

Service runs on a reservation book, paper tickets, a separate POS, and spreadsheets. Vif puts those workflows on the host stand iPad, the server tablet, and the pass, with an optional Venue Hub for WAN outages.

## Features

- Floor plan, host board, reservations, waitlist, guest profiles, and consent history.
- Menu versions, a 14-allergen matrix, public QR menu, and printable allergen sheets.
- Tablet ordering, split checks, KDS, and 86 propagation.
- [Lightspeed](./docs/lightspeed.md), [Moneris](./docs/moneris.md), [payments](./docs/payments.md), [daily close](./docs/close.md), and [reports](./docs/reports.md).
- [Notifications](./docs/notifications.md), [training mode](./docs/training.md), [printing](./docs/printing.md), [Venue Hub](./docs/venue-hub.md), and [observability](./docs/observability.md).
- [Security](./docs/security.md), [compliance](./docs/compliance.md), [accessibility](./docs/accessibility.md), [performance](./docs/performance.md), and [reliability](./docs/reliability.md).

## Architecture

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/architecture-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/architecture.svg">
    <img alt="Architecture diagram: web, tablet, KDS, and Venue Hub connect to the Vif API, backed by Postgres, Redis, storage, and optional providers" src="./docs/assets/architecture.svg">
  </picture>
</p>

Contracts live in [PRODUCT.md](./PRODUCT.md), [DESIGN.md](./DESIGN.md), and [PLAN.md](./PLAN.md).

## Quick start (local development)

Needs Node `>=22`, pnpm `9.15.9`, and Docker (WSL 2 on Windows).

```bash
pnpm install
pnpm dev:infra
pnpm db:reset:demo   # opt-in fictional Maison Orme data; prints local credentials once
```

Start apps in separate terminals with `pnpm --filter api dev`, `web dev`, `tablet web`, and `kds dev` (optional `hub start`). For a clean install without demo data, run `pnpm db:reset` and `pnpm bootstrap`; see [bootstrap.md](./docs/bootstrap.md).

## Self-hosting

Docker Compose with Postgres, Redis, a migration job, API, web, KDS, and Caddy. No domain, SMTP, S3, hub, or vendor account is required.

```bash
pnpm install --frozen-lockfile
pnpm selfhost:init --bootstrap
pnpm selfhost:doctor
```

Images are published at `ghcr.io/duckiec/vif-{api,web,kds,hub}:0.1.0`. Start with the [self-hosting quickstart](./docs/selfhost/README.md), [configuration](./docs/selfhost/configuration.md), [operations](./docs/selfhost/operations.md), and [verification matrix](./docs/selfhost/verification-matrix.md).

## Documentation

| Goal | Guides |
| --- | --- |
| Run and configure | [Bootstrap](./docs/bootstrap.md) · [Runtime config](./docs/runtime-config.md) · [Providers](./docs/providers.md) · [CI/CD](./docs/ci-cd.md) |
| Build and operate | [Venue Hub](./docs/venue-hub.md) · [Printing](./docs/printing.md) · [Close](./docs/close.md) · [Reports](./docs/reports.md) · [Notifications](./docs/notifications.md) · [Training](./docs/training.md) · [Observability](./docs/observability.md) · [Support runbook](./docs/support-runbook.md) · [Reliability](./docs/reliability.md) |
| Product and quality | [Acceptance tests](./docs/acceptance-tests.md) · [Security](./docs/security.md) · [Compliance](./docs/compliance.md) · [Accessibility](./docs/accessibility.md) · [Performance](./docs/performance.md) · [Maison Orme](./docs/maison-orme.md) |
| Index | [docs/README.md](./docs/README.md) · [PLAN.md](./PLAN.md) · [PRODUCT.md](./PRODUCT.md) · [DESIGN.md](./DESIGN.md) · [CHANGELOG.md](./CHANGELOG.md) |

## Project status

`STEP-033` added observability and support tooling; `STEP-034` added the pilot runbooks and tabletop exercise. The Pilot readiness and closure bundle (STEP-035..STEP-040) is `REHEARSAL`: `STEP-035` through `STEP-039` wait on real Maison Orme Gate A/B/C sign-off, and `STEP-040` is complete. See [shadow services](./docs/shadow-services.md), [go-live](./docs/go-live.md), [pilot review](./docs/pilot-review.md), [scale decision](./docs/scale-decision.md), [post-MVP backlog](./docs/post-mvp-backlog.md), [runbooks](./docs/runbooks/README.md), and [tabletop exercise](./docs/tabletop-exercise.md). `pnpm test:pilot` runs `scripts/pilot-audit.mjs` and `scripts/pilot-rehearsal.mjs`; `pnpm test:e2e -- pilot-smoke` covers the browser smoke path.

Version `0.1.0` is released. See the [release](https://github.com/duckiec/vif/releases/tag/v0.1.0), [release notes](./docs/release-notes-v0.1.0.md), and [launch checklist](./docs/launch-checklist.md).

## Community

Read [CONTRIBUTING.md](./CONTRIBUTING.md) before a pull request. Participation follows [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md) and [GOVERNANCE.md](./GOVERNANCE.md). Changes are listed in [CHANGELOG.md](./CHANGELOG.md). Use [SUPPORT.md](./SUPPORT.md) for questions and licensing requests, and report vulnerabilities privately per [SECURITY.md](./SECURITY.md), never in a public issue. Before opening a PR, run `pnpm test`, `pnpm lint`, `pnpm test:docs`, and `pnpm prelaunch:check`.

## License

Source-available under the [MIT NON-AI License](./LICENSE), not OSI-approved open source. General use follows MIT-style terms; training or improving machine learning models and inclusion in AI datasets are restricted. See [LICENSE](./LICENSE) for the full terms.
