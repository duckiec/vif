# Self-hosting Vif

The supported way to run Vif on your own hardware is Docker Compose with Caddy. One stack brings up Postgres, Redis, a one-shot migration job, the API, the web app, a static KDS, and the reverse proxy. It works on a laptop, a LAN server, or a VPS without a public domain, SMTP server, S3 bucket, Venue Hub, or vendor account.

The [verification matrix](./verification-matrix.md) records which scenarios have been run on which platforms. Check it before relying on a configuration that has not been tested yet.

## Requirements

- Docker Engine or Docker Desktop with Compose v2 (`docker compose version`).
- Node.js `>=22` and pnpm `9.15.9` (`corepack enable && corepack prepare pnpm@9.15.9 --activate`).
- Git and about 4 GB of free disk for images and data.
- On Windows, Docker Desktop with the WSL 2 backend and WSL integration enabled. Run the commands inside your WSL 2 distribution. Linux and macOS shells work natively.

## Quickstart

```bash
git clone https://github.com/duckiec/vif.git
cd vif
pnpm install --frozen-lockfile

# Write deploy/selfhost/.env with strong secrets and URLs, start the stack,
# run migrations, create the first owner, and print a one-time password once.
pnpm selfhost:init --bootstrap

# Check configuration, secrets, database, Redis, and health.
pnpm selfhost:doctor
```

Save the printed owner password in a password manager before you close the terminal. Sign in at `http://localhost:8080/login` from the same machine, or at `http://<server-lan-ip>:8080/login` from another device on the LAN. Enable MFA for the owner, then add staff with the staff console's copyable invite links. Vif does not send email by default.

Useful endpoints:

- Manager web and API through Caddy: `http://localhost:8080/login` and `http://localhost:8080/readyz`
- KDS: `http://localhost:8082`
- API metadata: `http://localhost:8080/v1/meta`
- Optional Venue Hub, with the `hub` profile: `http://localhost:4000/health`
- Optional Mailpit UI, with the `mail` profile: `http://localhost:8025`
- Optional MinIO console, with the `s3` profile: `http://localhost:9001`

### HTTPS with a domain

Run `pnpm selfhost:init --domain <your-domain> --acme-email <ops@example.com> --bootstrap`, or switch an existing install by editing `deploy/selfhost/.env`. Point DNS for the web and KDS hosts at the server, open ports `80` and `443`, and start the HTTPS override:

```bash
docker compose -f deploy/selfhost/compose.yml -f deploy/selfhost/compose.https.yml up -d
```

See [reverse-proxy.md](./reverse-proxy.md) for both modes and for using your own TLS terminator.

## Ports and defaults

| Service | Port(s) | Required |
| --- | --- | --- |
| Web and API through Caddy (HTTP local/LAN, HTTPS uses 80/443) | `8080` | Yes |
| KDS | `8082` | Yes |
| Venue Hub (`hub` profile) | `4000` | No |
| MinIO API / console (`s3` profile) | `9000` / `9001` | No |
| Mailpit SMTP / UI (`mail` profile) | `1025` / `8025` | No |

The default environment needs no external account:

| Setting | Default | What it means |
| --- | --- | --- |
| `MAIL_DRIVER` | `log` | Mail is logged locally. No SMTP account is needed and nothing leaves the host. |
| `SMS_DRIVER` | `log` | SMS is logged locally. No Twilio account is needed. |
| `PAYMENT_DRIVER` | `sandbox` | Deterministic Moneris sandbox contract. No live charges or card data. |
| `POS_DRIVER` | `sandbox` | Deterministic Lightspeed sandbox contract. No live POS calls. |
| `STORAGE_DRIVER` | `local` | Files live on the `storage_data` volume under `STORAGE_LOCAL_DIR`. No S3 bucket is needed. |
| `VIF_VERSION` | `0.1.0` | Image tag for `ghcr.io/duckiec/vif-{api,web,kds,hub}`. |

The production Compose file never seeds the fictional Maison Orme demo data. The demo seed is explicit and local only (`--demo` or `VIF_SEED_DEMO=1`). See [bootstrap.md](../bootstrap.md) and [maison-orme.md](../maison-orme.md).

## Day-2 commands

```bash
pnpm selfhost:ps        # service state and health
pnpm selfhost:logs      # follow logs
pnpm selfhost:doctor    # secrets, URLs, Postgres, Redis, providers, hub token
pnpm selfhost:backup    # Postgres and persistent volume archive
pnpm selfhost:restore   # restore a backup into fresh or confirmed volumes
pnpm selfhost:upgrade   # pull pinned images, migrate, verify health
pnpm selfhost:hub-token # issue or rotate the optional Venue Hub sync token
pnpm selfhost:version   # CLI and stack version
pnpm selfhost:down      # stop the stack; named volumes stay
```

If the owner password is lost, recover offline without an email server:

```bash
pnpm admin reset-password --identifier <username-or-email>
pnpm admin reset-password --identifier <username-or-email> --reset-mfa
```

Run `pnpm selfhost:<command> --help` for flags in your installed version. Keep `deploy/selfhost/.env` private (mode `0600`). Never commit it.

## Guides

- [architecture.md](./architecture.md): containers, network and data flow, volumes, migration order, trust boundaries.
- [configuration.md](./configuration.md): every environment variable with default, production requirement, and security note.
- [reverse-proxy.md](./reverse-proxy.md): local/LAN HTTP without a domain, HTTPS domain mode, Caddy and bring-your-own proxy, WebSocket, SSE, cookies, CORS.
- [providers.md](./providers.md): optional email/SMTP/Mailpit, local and S3 storage, the Venue Hub, and sandbox vendors.
- [operations.md](./operations.md): backups, restores, upgrades, rollback, admin recovery, optional profiles, troubleshooting.
- [security-checklist.md](./security-checklist.md): pre-exposure checklist for hosts, secrets, network, backups, and compliance.
- [hardware.md](./hardware.md): host sizing for evaluation, single-venue production, extra profiles, the hub appliance, and backups.
- [verification-matrix.md](./verification-matrix.md): scenarios, commands, expected evidence, and what has actually been run on each platform.

## Limits and responsibilities

Vif does not require an email account for identity. The first owner is created with a username and password. Email is an optional profile field and login alias, and invites are copyable links. SMTP, Postmark, and Mailpit are optional. See [bootstrap.md](../bootstrap.md) and [providers.md](./providers.md).

Vif does not require a vendor account to run. Local log drivers, local storage, and sandbox adapters are the defaults. Real SMTP, S3/MinIO, Twilio, Postmark, Lightspeed, and Moneris enablement is optional and needs provider-specific review. The test suite and local defaults make no live vendor calls and use no card data.

Vif never stores card data. Card-present payments stay at the certified terminal boundary, and Vif stores provider references, masked metadata, and amounts only. See [payments.md](../payments.md) and [moneris.md](../moneris.md).

Vif does not print the legal Quebec bill. The certified POS/SRS issues legal bills and fiscal documents. Vif prints kitchen tickets and non-fiscal receipts, and rejects legal or fiscal document kinds with `422 legal_bill_not_supported`. See [printing.md](../printing.md) and the [certified POS fallback runbook](../runbooks/certified-pos-fallback.md).

Self-hosting gives you control of data residency and backups. It also makes you the operator and controller for your deployment. You are responsible for the PIA/DPA and subprocessor records, consent and retention settings, French-first UI, CASL controls, and Canadian data-residency decisions. See [compliance.md](../compliance.md), [pia.md](../pia.md), [dpa.md](../dpa.md), and [maison-orme.md](../maison-orme.md). This documentation is not legal advice.

## Related

- [Repository README](../../README.md) and [documentation index](../README.md)
- [First-run bootstrap and optional email](../bootstrap.md)
- [Runtime configuration and API contracts](../runtime-config.md)
- [Notifications and consent](../notifications.md)
- [Security hardening and threat model](../security.md)
- [Reliability, chaos, and restore drill](../reliability.md)
- [Venue Hub](../venue-hub.md) and [Printing](../printing.md)
- [CI/CD and environments](../ci-cd.md)
