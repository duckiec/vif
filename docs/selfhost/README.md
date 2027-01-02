# Self-hosting Vif

Vif's supported v0.1 self-host path is **Docker Compose + Caddy**: one stack with Postgres, Redis, a one-shot migration job, the API, the web app, the static KDS, and a reverse proxy. It runs on a laptop, a LAN server, or a VPS **without a domain, SMTP server, S3 bucket, Venue Hub, or any vendor account**.

> **Status (v0.1.0):** these documents define the frozen v0.1 self-host contract. The Compose kit (`deploy/selfhost/compose.yml`), setup/operations CLI (`pnpm selfhost:*` via `scripts/selfhost/`), and GHCR release workflow (`ghcr.io/duckiec/vif-{api,web,kds,hub}`) are implemented in `STEP-045`..`STEP-047`; the current status of every verification scenario is tracked honestly in the [verification matrix](./verification-matrix.md).

## Quickstart (under 10 minutes)

**What you need:**

- Docker Engine or Docker Desktop with Compose v2 (`docker compose version`).
- Node.js `>=22` and pnpm `9.15.9` (`corepack enable && corepack prepare pnpm@9.15.9 --activate`).
- Git, and about 4 GB free disk for images and data.
- On Windows: Docker Desktop with the **WSL 2 backend** and WSL integration enabled. Run the commands inside your WSL 2 distro (recommended); Linux/macOS shells work natively.

**Steps:**

```bash
# 1. Get the repository (no source edits needed)
git clone https://github.com/duckiec/vif.git
cd vif
pnpm install --frozen-lockfile

# 2. First-run setup + first owner: writes deploy/selfhost/.env with strong
#    secrets and public URLs, starts the stack (HTTP local/LAN by default),
#    runs migrations, creates the owner (username required, email optional),
#    and prints the generated one-time password ONCE - save it in a password manager.
pnpm selfhost:init --bootstrap

# 3. Verify configuration, secrets, database, Redis, and health
pnpm selfhost:doctor
```

**Open Vif:**

- Manager web + API: `http://localhost:8080/login` (from other devices on the LAN use `http://<server-lan-ip>:8080/login`).
- KDS: `http://localhost:8082` (or `http://<server-lan-ip>:8082`).
- API health/readiness: `http://localhost:8080/readyz` and `http://localhost:8080/v1/meta`.
- Optional Venue Hub (only with the `hub` profile): `http://localhost:4000/health`.
- Optional Mailpit UI (only with the `mail` profile): `http://localhost:8025`.
- Optional MinIO console (only with the `s3` profile): `http://localhost:9001`.

Sign in with the username and one-time password printed by `pnpm selfhost:init --bootstrap`. Enable MFA for the owner, then add staff through **copyable invite links** - Vif does not send email automatically by default.

**HTTPS with a domain:** choose domain mode during `pnpm selfhost:init --domain <your-domain> --acme-email <ops@example.com> --bootstrap` (or switch an existing install by editing `deploy/selfhost/.env`; see [reverse-proxy.md](./reverse-proxy.md)), point your DNS records for the web and KDS hosts at the server, open ports `80`/`443`, and start with the HTTPS override (`docker compose -f deploy/selfhost/compose.yml -f deploy/selfhost/compose.https.yml up -d`). See [reverse-proxy.md](./reverse-proxy.md) for the exact mode checklist.

**Default ports (published by the stack):**

| Service | Port(s) | Required? |
| --- | --- | --- |
| Web + API via Caddy (HTTP local/LAN; HTTPS uses 80/443) | `8080` | Yes |
| KDS (static) | `8082` | Yes |
| Venue Hub (profile `hub`) | `4000` | No |
| MinIO S3 API / console (profile `s3`) | `9000` / `9001` | No |
| Mailpit SMTP / web UI (profile `mail`) | `1025` / `8025` | No |

**Defaults that need nothing else:**

| Setting | Default | Meaning |
| --- | --- | --- |
| `MAIL_DRIVER` | `log` | No SMTP account needed; email delivery is logged and no external mail is sent. |
| `SMS_DRIVER` | `log` | No Twilio account needed. |
| `PAYMENT_DRIVER` | `sandbox` | Deterministic Moneris sandbox contract; no live charges or card data. |
| `POS_DRIVER` | `sandbox` | Deterministic Lightspeed sandbox contract; no live POS calls. |
| `STORAGE_DRIVER` | `local` | Files live on a persistent volume (`STORAGE_LOCAL_DIR`); no S3 bucket needed. |
| `VIF_VERSION` | `0.1.0` | Pinned image tag for `ghcr.io/duckiec/vif-{api,web,kds,hub}`. |

Production Compose **never** auto-seeds the fictional Maison Orme/Bistro Test demo data. The demo seed is strictly opt-in for local development and evaluation (`--demo` / `VIF_SEED_DEMO=1`); see [bootstrap.md](../bootstrap.md) and [maison-orme.md](../maison-orme.md).

## Day-2 commands

```bash
pnpm selfhost:ps        # service status
pnpm selfhost:logs      # follow logs (supports service selection; see --help)
pnpm selfhost:doctor    # validate secrets, URLs, DB, Redis, SMTP/storage/hub configuration
pnpm selfhost:backup    # Postgres + persistent volumes archive
pnpm selfhost:restore   # restore a backup (destructive; targets fresh/confirmed volumes)
pnpm selfhost:upgrade   # pull pinned VIF_VERSION images, run migrations, verify health
pnpm selfhost:hub-token # issue or rotate the optional Venue Hub sync token
pnpm selfhost:version   # print CLI + stack version information
pnpm selfhost:down      # stop the stack (named data volumes are kept)
```

Lost the owner password? Recover offline, with no email server:

```bash
pnpm admin reset-password --identifier <username-or-email>
pnpm admin reset-password --identifier <username-or-email> --reset-mfa
```

Run `pnpm selfhost:<command> --help` for the current flags of the installed release. Keep `deploy/selfhost/.env` private (mode `0600`) and never commit it.

## Documentation map

| Document | What it covers |
| --- | --- |
| [architecture.md](./architecture.md) | Containers, network/data-flow diagram, volumes, migration ordering, trust boundaries. |
| [configuration.md](./configuration.md) | Every environment variable with default, required-in-production status, and security notes. |
| [reverse-proxy.md](./reverse-proxy.md) | Local/LAN HTTP mode without a domain, HTTPS domain mode, Caddy, bring-your-own proxy, WebSocket/SSE/cookies/CORS. |
| [providers.md](./providers.md) | Optional email/SMTP/Mailpit/temp addresses, local/S3 storage, optional Venue Hub, and sandbox vendors. |
| [operations.md](./operations.md) | Backups, restores, upgrades/rollback, admin recovery, optional profiles, and troubleshooting. |
| [security-checklist.md](./security-checklist.md) | Pre-exposure hardening checklist for hosts, secrets, network, backups, and compliance. |
| [hardware.md](./hardware.md) | Host sizing for evaluation, single-venue production, extra profiles, hub appliance, and backups. |
| [verification-matrix.md](./verification-matrix.md) | Fresh install, backup/restore, upgrade, no-SMTP, no-S3, hub-disabled, local/LAN and HTTPS modes on Windows/WSL and Linux/macOS, with commands, expected evidence, and honest status. |

## Boundaries you must know

- **No email account is required.** The first owner is created by username + password; email is an optional profile field and login alias. Invites are copyable links. SMTP, Postmark, and Mailpit are optional. See [bootstrap.md](../bootstrap.md) and [providers.md](./providers.md).
- **No vendor account is required.** Local/sandbox drivers work out of the box. Real SMTP, S3/MinIO, Twilio, Postmark, Lightspeed, and Moneris enablement is optional and requires provider-specific review; tests and local defaults make **no live vendor calls** and use **no card data**.
- **No card data in Vif.** Card-present payments remain semi-integrated through the certified terminal boundary; Vif stores provider references, masked metadata, and amounts only. See [payments.md](../payments.md) and [moneris.md](../moneris.md).
- **Vif does not print a legal Quebec bill.** The certified POS/SRS (for example Lightspeed K-Series, or the documented fallback) issues legal bills/fiscal documents. Vif prints kitchen tickets and non-fiscal receipts only; legal/fiscal document kinds are rejected (`422 legal_bill_not_supported`). See [printing.md](../printing.md) and the [certified POS fallback runbook](../runbooks/certified-pos-fallback.md).
- **Compliance is shared.** Self-hosting gives you control of data residency and backups, but you become the operator/controller for your deployment: maintain your PIA/DPA/subprocessor register, consent and retention settings, French-first UI, CASL controls, and Canadian data-residency decisions. See [compliance.md](../compliance.md), [pia.md](../pia.md), [dpa.md](../dpa.md), and [maison-orme.md](../maison-orme.md). This documentation is not legal advice.

## Related docs

- [Repository README](../../README.md) and [documentation index](../README.md)
- [First-run bootstrap, username login, and optional email](../bootstrap.md)
- [Runtime configuration, public URLs, cookies, and API contracts](../runtime-config.md)
- [Notifications, consent, and delivery](../notifications.md)
- [Security hardening and threat model](../security.md)
- [Reliability, chaos, and restore drill](../reliability.md)
- [Venue Hub](../venue-hub.md) and [Printing](../printing.md)
- [CI/CD and environments](../ci-cd.md)
- [PLAN.md](../../PLAN.md) (`STEP-044`..`STEP-049`)
