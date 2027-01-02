<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/banner-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="./assets/banner.svg">
    <img alt="Vif banner: wordmark and restaurant floor plan illustration" src="./assets/banner.svg" width="760">
  </picture>
</p>

# Vif documentation

Guides for running, self-hosting, and working on Vif. New here? Start with the [README](../README.md).

## Choose a path

| I want to... | Start here |
| --- | --- |
| Run it locally | [Local quick start](../README.md#quick-start-local-development) · [Bootstrap](./bootstrap.md) · [Runtime config](./runtime-config.md) · [Providers](./providers.md) |
| Self-host it | [Self-host quickstart](./selfhost/README.md) · [Configuration](./selfhost/configuration.md) · [Operations](./selfhost/operations.md) · [Verification matrix](./selfhost/verification-matrix.md) |
| Work on the code | [CONTRIBUTING.md](../CONTRIBUTING.md) · [Writing style](./writing-style.md) · [CI/CD](./ci-cd.md) · [Acceptance tests](./acceptance-tests.md) |
| Run a pilot or review compliance | [Maison Orme](./maison-orme.md) · [Compliance](./compliance.md) · [PIA](./pia.md) · [DPA](./dpa.md) · [French UI audit](./french-audit.md) |

## All guides

**Self-hosting:** [Architecture](./selfhost/architecture.md) · [Reverse proxy and TLS](./selfhost/reverse-proxy.md) · [Providers](./selfhost/providers.md) · [Security checklist](./selfhost/security-checklist.md) · [Hardware sizing](./selfhost/hardware.md)

**Build and operate:** [Release pipeline](./release.md) · [Observability](./observability.md) · [Support runbook](./support-runbook.md) · [Reliability and restore drills](./reliability.md) · [Venue Hub](./venue-hub.md) · [Printing](./printing.md) · [Notifications](./notifications.md)

**Product and integrations:** [Lightspeed](./lightspeed.md) · [Moneris](./moneris.md) · [Payments](./payments.md) · [Reports](./reports.md) · [Daily close](./close.md) · [Training mode](./training.md)

**Security and quality:** [Security](./security.md) · [Accessibility](./accessibility.md) · [Performance](./performance.md)

**Pilot and runbooks:** [Shadow services](./shadow-services.md) · [Go-live](./go-live.md) · [Pilot review](./pilot-review.md) · [Scale decision](./scale-decision.md) · [Post-MVP backlog](./post-mvp-backlog.md) · [Runbook index](./runbooks/README.md) · [Tabletop exercise](./tabletop-exercise.md)

**Release and project:** [v0.1.0 release notes](./release-notes-v0.1.0.md) · [Launch checklist](./launch-checklist.md) · [Roadmap](./roadmap.md) · [Optional cloud reference](./cloud-reference.md) · [Changelog](../CHANGELOG.md)

## Public/internal boundary

**Public:** this documentation, the root [README](../README.md), [PRODUCT.md](../PRODUCT.md), [DESIGN.md](../DESIGN.md), [PLAN.md](../PLAN.md), community files, [LICENSE](../LICENSE), fictional Maison Orme data, and `.env.example` placeholders.

**Never public:** `.env` files, real credentials, tokens, keys, or certificates; real guest, staff, or pilot contact data; card data; unredacted logs, bundles, or exports; runtime backups, dumps, or local machine paths.

Maison Orme is fictional. Contacts in the runbooks use `.example` and `555` placeholders; real contacts stay in a private sheet outside this repository. Report vulnerabilities through [SECURITY.md](../SECURITY.md), not a public issue.

## Checks and style

Docs use plain Markdown, relative links, and tested commands. Follow the [documentation style guide](./writing-style.md). Checks are `pnpm test:docs`, `pnpm prelaunch:check`, `pnpm test:pilot` for pilot docs, and `pnpm test:compliance` for privacy and runbook docs.
