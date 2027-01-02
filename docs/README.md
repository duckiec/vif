# Vif documentation

This directory contains the public documentation for Vif. Start with the [repository README](../README.md) if you are new to the project, then return here for the guide that matches what you are doing.

Version `0.1.0` covers the self-hosted application and its pilot tooling. Parts of the pilot package are still marked `REHEARSAL` because they wait on a real venue sign-off; the [launch checklist](./launch-checklist.md) and [PLAN.md](../PLAN.md) record the current state.

## Start here

- **Run Vif on your own machine:** [local quick start](../README.md#quick-start-local-development), [first-run bootstrap](./bootstrap.md), [runtime configuration](./runtime-config.md), and [provider adapters](./providers.md).
- **Self-host with Docker Compose:** [self-hosting quickstart](./selfhost/README.md), [configuration](./selfhost/configuration.md), [operations](./selfhost/operations.md), and [verification matrix](./selfhost/verification-matrix.md).
- **Work on the code:** [CONTRIBUTING.md](../CONTRIBUTING.md), [documentation style](./writing-style.md), [CI/CD](./ci-cd.md), and [acceptance tests](./acceptance-tests.md).
- **Prepare a pilot or review compliance:** [Maison Orme pilot pack](./maison-orme.md), [compliance](./compliance.md), [PIA](./pia.md), [DPA](./dpa.md), and [French UI audit](./french-audit.md).

## Public/internal boundary

**Public and safe to commit:**

- Product, architecture, and design contracts: [`PRODUCT.md`](../PRODUCT.md), [`DESIGN.md`](../DESIGN.md), and [`PLAN.md`](../PLAN.md).
- Documentation in this directory, the root [README](../README.md), community files ([CONTRIBUTING.md](../CONTRIBUTING.md), [CODE_OF_CONDUCT.md](../CODE_OF_CONDUCT.md), [SECURITY.md](../SECURITY.md), [SUPPORT.md](../SUPPORT.md), [GOVERNANCE.md](../GOVERNANCE.md), [CHANGELOG.md](../CHANGELOG.md)), and [LICENSE](../LICENSE).
- Fictional Maison Orme data and clearly labeled synthetic fixtures.
- Example or local defaults in `.env.example`. These are never real production secrets.

**Never public, never commit:**

- `.env` files, real credentials, API tokens, keys, certificates, or local `.hub-data` databases.
- Real guest, staff, or pilot contact data; private contact sheets; real incident logs.
- Card data and unredacted logs, bundles, or exports. Vif must never store card data.
- Runtime backups, dumps, `test-results/`, or local machine paths and secrets.

Maison Orme and everyone associated with it are fictional. Names, prices, addresses, metrics, and vendor assumptions exist for requirements and tests. Phone numbers and emails in [`docs/runbooks/on-call.md`](./runbooks/on-call.md) are training placeholders (`.example`, `555`); real contacts belong in a private sheet outside this repository. Report vulnerabilities through [SECURITY.md](../SECURITY.md), not a public issue.

## Documentation index

### Product, design, and acceptance

- [Master plan and step history](../PLAN.md)
- [Product truth](../PRODUCT.md) and [design system](../DESIGN.md)
- [Maison Orme fictional pilot pack](./maison-orme.md)
- [Acceptance tests and RBAC matrix](./acceptance-tests.md)

### Self-hosting

- [Self-hosting quickstart and index](./selfhost/README.md)
- [Architecture and network](./selfhost/architecture.md)
- [Configuration reference](./selfhost/configuration.md)
- [Reverse proxy and TLS](./selfhost/reverse-proxy.md)
- [Providers and optional services](./selfhost/providers.md)
- [Operations, backups, restores, and upgrades](./selfhost/operations.md)
- [Security checklist](./selfhost/security-checklist.md)
- [Hardware sizing](./selfhost/hardware.md)
- [Verification matrix](./selfhost/verification-matrix.md)

### Setup, operations, and release

- [First-run bootstrap and optional email](./bootstrap.md)
- [Runtime configuration and API contracts](./runtime-config.md)
- [Provider adapters](./providers.md)
- [CI/CD and environments](./ci-cd.md)
- [Release pipeline and versioning](./release.md)
- [Observability](./observability.md)
- [Support runbook](./support-runbook.md)
- [Reliability and restore drills](./reliability.md)
- [Venue Hub](./venue-hub.md)
- [Printing](./printing.md)
- [Notifications](./notifications.md)
- [Optional cloud reference](./cloud-reference.md)

### Integrations and features

- [Lightspeed](./lightspeed.md)
- [Moneris](./moneris.md)
- [Payments and check presentment](./payments.md)
- [Reports](./reports.md)
- [Daily close and QuickBooks](./close.md)
- [Training mode and demo data](./training.md)

### Security, compliance, and quality

- [Security](./security.md)
- [Privacy and compliance](./compliance.md)
- [Privacy impact assessment](./pia.md)
- [Data processing agreement and subprocessors](./dpa.md)
- [French UI audit](./french-audit.md)
- [Accessibility](./accessibility.md)
- [Performance](./performance.md)

### Pilot readiness and runbooks

- [Shadow services and Gate A rehearsal](./shadow-services.md)
- [Go-live runbook and checklist](./go-live.md)
- [Pilot review and evaluation](./pilot-review.md)
- [Scale decision and roadmap](./scale-decision.md)
- [Post-MVP backlog](./post-mvp-backlog.md)
- [Pilot runbooks](./runbooks/README.md)
- [On-call contacts and hours](./runbooks/on-call.md)
- [Quick reference](./runbooks/quick-reference.md)
- [Certified POS fallback](./runbooks/certified-pos-fallback.md)
- [Tabletop exercise and sign-off](./tabletop-exercise.md)

### Release and community

- [v0.1.0 release notes](./release-notes-v0.1.0.md)
- [Launch checklist](./launch-checklist.md)
- [Roadmap](./roadmap.md)
- [Documentation style guide](./writing-style.md)
- [Changelog](../CHANGELOG.md), [contributing](../CONTRIBUTING.md), [governance](../GOVERNANCE.md), and [support](../SUPPORT.md)

## Documentation checks

Most guides are plain Markdown with relative links. The repository checks links with `pnpm test:docs` and checks the launch set with `pnpm prelaunch:check`. The pilot, compliance, and runbook docs also have dedicated audits run by `pnpm test:pilot` and `pnpm test:compliance`. Keep commands, environment variable names, file paths, and safety warnings exact when editing.

For wording and formatting conventions, see the [documentation style guide](./writing-style.md).
