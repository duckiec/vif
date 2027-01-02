# Vif documentation

This directory is the public documentation set for Vif. The v0.1.0 self-hosting packaging (`STEP-041`..`STEP-049`) is complete at the repository level; public tag/release and GitHub-admin launch steps remain human sign-offs (see [`launch-checklist.md`](./launch-checklist.md)).

## Public/internal boundary

**Public and safe to commit:**

- Product/architecture/design contracts: [`PRODUCT.md`](../PRODUCT.md), [`DESIGN.md`](../DESIGN.md), [`PLAN.md`](../PLAN.md)
- Public docs in this directory, [`README.md`](../README.md), community files (`CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, `SUPPORT.md`, `GOVERNANCE.md`, `CHANGELOG.md`), and [`LICENSE`](../LICENSE)
- Fictional Maison Orme data and clearly labeled synthetic fixtures
- Example/local defaults in `.env.example` (never real production secrets)

**Never public / never commit:**

- `.env` files, real credentials, API tokens, keys, certificates, or `.hub-data`/local databases
- Real guest, staff, or pilot contact data; private pilot contact sheets; real incident logs
- Card data (Vif must never store card data) and unredacted logs/bundles or exports
- Runtime backups/dumps, `test-results/`, or local machine paths/secrets

**Fictional pilot note:** Maison Orme and all people, prices, addresses, metrics, and vendor assumptions are fictional. The phone numbers and emails in `docs/runbooks/on-call.md` are training placeholders (`.example`, `555`); real contacts live in the private pilot contact sheet outside this repository. Security reports go through [`SECURITY.md`](../SECURITY.md), never public issues.

## Index

| Topic | Documents |
| --- | --- |
| **Product & design** | [Master plan](../PLAN.md) · [Product truth](../PRODUCT.md) · [Design system](../DESIGN.md) · [Maison Orme pilot pack](./maison-orme.md) · [Acceptance tests](./acceptance-tests.md) |
| **Pilot readiness** | [Shadow services / Gate A](./shadow-services.md) · [Go-live](./go-live.md) · [Pilot review & evaluation](./pilot-review.md) · [Scale decision](./scale-decision.md) · [Post-MVP backlog](./post-mvp-backlog.md) · [Tabletop exercise](./tabletop-exercise.md) |
| **Runbooks** | [Runbook index](./runbooks/README.md) · [On-call contacts/hours](./runbooks/on-call.md) · [Quick reference](./runbooks/quick-reference.md) · [Certified POS fallback](./runbooks/certified-pos-fallback.md) |
| **Operations** | [CI/CD & environments](./ci-cd.md) · [Runtime configuration & API contracts](./runtime-config.md) · [Provider adapters](./providers.md) · [First-run bootstrap & optional email](./bootstrap.md) · [Release pipeline & versioning](./release.md) · [Observability](./observability.md) · [Support runbook](./support-runbook.md) · [Reliability/restore](./reliability.md) · [Venue Hub](./venue-hub.md) · [Printing](./printing.md) |
| **Integrations & payments** | [Lightspeed](./lightspeed.md) · [Moneris](./moneris.md) · [Payments](./payments.md) · [Notifications](./notifications.md) |
| **Features** | [Reports](./reports.md) · [Close/QuickBooks](./close.md) · [Training mode](./training.md) |
| **Security & compliance** | [Security](./security.md) · [Compliance](./compliance.md) · [PIA](./pia.md) · [DPA](./dpa.md) · [French audit](./french-audit.md) |
| **Quality** | [Accessibility](./accessibility.md) · [Performance](./performance.md) |
| **Self-hosting** | [Self-host quickstart & docs index](./selfhost/README.md) · [Architecture](./selfhost/architecture.md) · [Configuration](./selfhost/configuration.md) · [Reverse proxy/TLS](./selfhost/reverse-proxy.md) · [Providers](./selfhost/providers.md) · [Operations](./selfhost/operations.md) · [Security checklist](./selfhost/security-checklist.md) · [Hardware](./selfhost/hardware.md) · [Verification matrix](./selfhost/verification-matrix.md) |
| **Release & launch** | [v0.1.0 release notes](./release-notes-v0.1.0.md) · [Launch checklist](./launch-checklist.md) · [Optional cloud reference](./cloud-reference.md) · [Roadmap](./roadmap.md) |

## Self-hosting status

Self-hosting docs live in [`docs/selfhost/`](./selfhost/README.md): quickstart, architecture, environment reference, reverse proxy/TLS, providers, operations, security checklist, hardware sizing, and verification matrix. The default stack needs no domain, SMTP, S3, hub, or vendor account, and production Compose never auto-seeds the fictional demo data. For local development see [README Quick start](../README.md#quick-start-local-development); for release and post-release planning see [`docs/release-notes-v0.1.0.md`](./release-notes-v0.1.0.md), [`docs/launch-checklist.md`](./launch-checklist.md), [`docs/roadmap.md`](./roadmap.md), and [`PLAN.md`](../PLAN.md).
