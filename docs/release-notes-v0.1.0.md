# Vif v0.1.0 release notes

**Release:** `v0.1.0`, first public release
**Date:** 2027-01-02

Vif is restaurant software for full-service dining rooms in Quebec: floor plan and host stand, reservations and waitlist, guest profiles, menus and allergens, tablet ordering, kitchen display, checks, payments, daily close, reports, and a local Venue Hub for offline service. This release packages the software MVP as a self-hosted Docker Compose kit, published container images, and an optional cloud deployment reference.

> **Fictional data notice:** Maison Orme, its staff, menu, prices, reservations, metrics, addresses, and vendor assumptions are fictional and exist for requirements, demos, and tests. The fictional demo dataset is strictly opt-in. A default install starts with an empty baseline and no demo users or tenants. Nothing in this repository is real customer, vendor, or fiscal evidence.

## What is included

- **Service workflow:** French-first UI (`fr-CA` default, `en-CA` parity), floor plan editor, host board, reservations, waitlist, guest profiles with Law 25 consent and retention, menu versions and a 14-allergen matrix, seat and course ordering, split checks, KDS, 86 propagation, pre-tax neutral tipping, daily close, signed reports, and the Venue Hub with a durable outbox.
- **Self-host stack:** Docker Compose with Caddy, Postgres 16, Redis 7, a one-shot migration job that runs before API traffic, the API, web app, static KDS, persistent volumes, and optional profiles for MinIO, Mailpit, the Venue Hub, and local observability. See [docs/selfhost/README.md](./selfhost/README.md).
- **Container images:** multi-arch images for `linux/amd64` and `linux/arm64` on GHCR with semver tags, SBOM, and provenance. Examples use the placeholder owner: `ghcr.io/<owner>/vif-api:v0.1.0`, `ghcr.io/<owner>/vif-web:v0.1.0`, `ghcr.io/<owner>/vif-kds:v0.1.0`, and `ghcr.io/<owner>/vif-hub:v0.1.0`. This repository publishes under `ghcr.io/duckiec/`.
- **Setup and recovery without email:** `pnpm bootstrap` creates the first tenant, venue, and owner with a username and prints one-time credentials once. Email is optional for login, profiles, and invites, and invites are copyable links. `pnpm admin reset-password --identifier <username-or-email> [--reset-mfa]` resets a password offline. See [docs/bootstrap.md](./bootstrap.md).
- **Optional providers:** log mail, local filesystem storage, and deterministic sandbox POS, payments, and SMS adapters work with no vendor account. Generic SMTP, Postmark, Twilio, Lightspeed, Moneris, and S3/MinIO are optional and chosen through environment variables. `GET /v1/meta` reports the active adapter modes without secrets. See [docs/providers.md](./providers.md).
- **API contracts:** `GET /healthz` for liveness, `GET /readyz` for Postgres and Redis readiness, `GET /v1/meta`, `GET /openapi.json`, and a self-contained API reference at `/docs`. `@vif/api-client` is generated with `pnpm api:generate`. Public URLs, CORS, cookies, and proxy trust use environment variables with production HTTPS and secret validation. See [docs/runtime-config.md](./runtime-config.md).
- **Operations tooling:** `pnpm selfhost:init`, `up`, `down`, `logs`, `ps`, `doctor`, `backup`, `restore`, `upgrade`, `hub-token`, and `version`. See [docs/selfhost/operations.md](./selfhost/operations.md).
- **Demo seed is opt-in:** `pnpm db:reset` and `pnpm db:seed` apply only the safe `local.baseline` marker. `pnpm db:reset:demo` and `pnpm db:seed:demo` load the fictional Maison Orme data explicitly. Production Compose never runs the demo seed.

## Try it

For local development, follow the [README quick start](../README.md#quick-start-local-development). For a self-hosted install, run:

```bash
git clone https://github.com/duckiec/vif.git
cd vif
pnpm install --frozen-lockfile
pnpm selfhost:init --bootstrap
pnpm selfhost:doctor
```

The [optional cloud reference](./cloud-reference.md) describes Fly.io as one hosting option. Self-hosting does not require Fly.io, a public domain, or any cloud account.

## Limits and boundaries

- **License:** Vif uses the [MIT NON-AI License](../LICENSE) from `non-ai-licenses/non-ai-licenses`. It keeps MIT-style permissions and adds restrictions against using the software or derivatives to train or improve machine learning models or include them in AI datasets. It is source-available, not OSI-approved open source, and plain MIT is not offered as an alternative. Licensing questions go through [SUPPORT.md](../SUPPORT.md). Legal counsel review of the license and contribution terms is still listed as an open checklist item.
- **Fictional pilot data:** Maison Orme and its people, menu, prices, metrics, and vendor assumptions are invented. The demo seed is local and opt-in. Do not load it into a production venue.
- **Certified POS and legal bill:** during the pilot Vif does not print the legal Quebec bill and does not store card data. A certified POS/SRS issues legal bills and handles card data. Vif prints kitchen tickets and non-fiscal receipts and stores payment references and reconciliation data. See [docs/compliance.md](./compliance.md) and the [certified POS fallback runbook](./runbooks/certified-pos-fallback.md).
- **Sandbox vendors by default:** Lightspeed, Moneris, Twilio, Postmark, and QuickBooks run as deterministic sandbox adapters with no live calls. Live use needs explicit configuration, provider agreements, and a separate security and privacy review.
- **Pilot status:** `STEP-035` through `STEP-039` are recorded as `REHEARSAL` because the evidence comes from the fictional dataset and still needs real Maison Orme sign-off. See [shadow services](./shadow-services.md), [go-live](./go-live.md), [pilot review](./pilot-review.md), and [scale decision](./scale-decision.md).
- **Pre-1.0:** minor releases may include breaking changes, noted in [CHANGELOG.md](../CHANGELOG.md). Rate-limit buckets are per API process. The manager web CSP allows Next.js inline hydration scripts. No external penetration test has been completed, and the accessibility and performance checks cover the tested routes rather than every possible deployment. The live verification matrix lists what has been run; items marked pending or manual have not been verified.

## Feedback and security

Use the [issue templates](https://github.com/duckiec/vif/issues/new/choose) for bugs and feature requests, and read [SUPPORT.md](../SUPPORT.md) for questions and licensing requests. Report security issues privately through [SECURITY.md](../SECURITY.md), never in a public issue. The post-release plan is in [docs/roadmap.md](./roadmap.md).
