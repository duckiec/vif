# Pluggable provider adapters (STEP-044)

**Step:** `STEP-044 — Pluggable provider adapters (SMTP, SMS, payments, POS, storage)` (M7).

Vif runs with zero external vendor accounts by default. Every external provider is an optional, environment-selected adapter behind a stable contract:

| Capability | Variable | Default | Supported values |
| --- | --- | --- | --- |
| Email | `MAIL_DRIVER` | `log` | `log`, `smtp`, `postmark` |
| SMS | `SMS_DRIVER` | `log` | `log`, `twilio` |
| Payments | `PAYMENT_DRIVER` | `sandbox` | `sandbox`, `moneris` |
| POS | `POS_DRIVER` | `sandbox` | `sandbox`, `lightspeed` |
| Storage | `STORAGE_DRIVER` | `local` | `local`, `s3` |

Legacy provider mode variables are still accepted and validated: `TWILIO_MODE`, `POSTMARK_MODE`, `MONERIS_MODE`, and `LIGHTSPEED_MODE` remain `sandbox`-only contract modes, and no live vendor calls are made in local runs or tests.

## Driver selection and validation

`resolveApiConfig()` / `resolveNotificationsConfig()` / `resolveIntegrationsConfig()` / `resolveStorageConfig()` in `apps/api/src/env.ts` validate drivers at startup and fail fast with clear errors:

- Unsupported driver values (for example `MAIL_DRIVER=pigeon`) are rejected with the allowed list.
- `MAIL_DRIVER=smtp` requires `SMTP_HOST` and a sender (`SMTP_FROM`, falling back to `SMTP_FROM_EMAIL`). `SMTP_PORT` must be an integer in `1..65535`; `SMTP_SECURE` must be a boolean (`true/false`, `1/0`, `yes/no`, `on/off`). `SMTP_USER` and `SMTP_PASS` must be provided together.
- `STORAGE_DRIVER=s3` requires `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, and `S3_SECRET_KEY`; `S3_REGION` defaults to `us-east-1`. The endpoint must be an `http(s)` URL without embedded credentials.
- Production checks reject short/placeholder provider secrets (`SMTP_PASS` when configured, `S3_SECRET_KEY` when S3 is selected) in addition to the existing auth, webhook, and integration encryption secrets.

Local-only defaults (no `.env`, no vendor accounts) boot with the API, notifications, uploads, and sandbox POS/payments:

```bash
MAIL_DRIVER=log
SMS_DRIVER=log
PAYMENT_DRIVER=sandbox
POS_DRIVER=sandbox
STORAGE_DRIVER=local
STORAGE_LOCAL_DIR=.vif-storage
```

## Email: log, SMTP, Postmark

- **`log`** (default): records delivery locally with `log_email_*` provider references. Log lines contain only channel/template/purpose/notification id metadata; recipients, subjects, and bodies are never printed.
- **`smtp`**: generic dependency-free SMTP client (`packages/integrations/src/smtp.ts`, Node builtins only). It connects plain or with implicit TLS (`SMTP_SECURE=true`), opportunistically upgrades with `STARTTLS` when advertised, authenticates with `AUTH PLAIN` or `AUTH LOGIN` when `SMTP_USER`/`SMTP_PASS` are set, and sends standard MIME headers (`From`, `To`, `Subject`, `Date`, `Message-ID`, `MIME-Version`, `Content-Type`). Error messages are sanitized (no credentials, recipients, subjects, or bodies).
- **`postmark`**: optional deterministic Postmark sandbox contract client (`PostmarkSandboxClient`) with `postmark_sbx_*` references; no live Postmark calls.

SMTP environment contract:

| Variable | Default | Notes |
| --- | --- | --- |
| `SMTP_HOST` | required for `smtp` | Mailpit/localhost capture or standard relay host. |
| `SMTP_PORT` | `587` (`465` when `SMTP_SECURE=true`) | Integer `1..65535`. Local Mailpit commonly uses `1025`. |
| `SMTP_SECURE` | `false` | `true` for implicit TLS; `false` negotiates plain/STARTTLS. |
| `SMTP_USER` / `SMTP_PASS` | empty | Optional AUTH PLAIN/LOGIN credentials; provide both or neither. |
| `SMTP_FROM` | fallback `SMTP_FROM_EMAIL` | Sender address or `Name <address>`. Temporary/test addresses are allowed. |

Localhost, `127.0.0.1`, and `::1` SMTP servers (Mailpit) work without TLS or authentication; loopback STARTTLS certificates are accepted for local capture. Notifications email sends use the selected driver through `NotificationsService`, keeping consent, rate limits, retries, DLQ alerts, delivery events, and webhooks intact.

## SMS: log and Twilio

- **`log`** (default): records delivery locally with `log_sms_*` references and safe metadata-only log lines (no phone numbers or bodies).
- **`twilio`**: optional deterministic Twilio sandbox contract client (`TwilioSandboxClient`, `twilio_sbx_*`); no live Twilio calls. `TWILIO_MODE` remains `sandbox`-only.

## Payments and POS

- **`PAYMENT_DRIVER=sandbox`** (default) and **`PAYMENT_DRIVER=moneris`**: Moneris remains on its deterministic sandbox contract client (`MonerisSandboxClient`); `MONERIS_MODE` remains `sandbox`-only and no live terminal/card calls occur.
- **`POS_DRIVER=sandbox`** (default) and **`POS_DRIVER=lightspeed`**: Lightspeed remains on its deterministic sandbox contract client (`LightspeedSandboxClient`); `LIGHTSPEED_MODE` remains `sandbox`-only and no live Lightspeed calls occur.

## Storage: local and S3/MinIO

Both adapters implement the same minimal API (`put`, `get`, `delete`, `list`) from `packages/integrations/src/storage.ts`:

- **`local`** (default): `LocalStorageAdapter` persists objects under `STORAGE_LOCAL_DIR` (default `.vif-storage`). Keys are relative POSIX-style paths; absolute paths, `..`/`.` segments, backslashes, NULs, and symlink escapes are rejected. Writes are atomic (unique temp file + fsync + rename), and `list()` supports prefix filtering and skips temp files/symlinks.
- **`s3`**: `S3StorageAdapter` supports S3-compatible services such as MinIO using path-style URLs and AWS Signature Version 4 signed with `node:crypto` and `fetch`. It implements `PUT` (with content type), `GET`, `DELETE`, and ListObjectsV2 (`list-type=2`, prefix, pagination). It is tested against a local fake HTTP server; no live S3/MinIO calls are made in tests.

S3 environment contract:

| Variable | Default | Notes |
| --- | --- | --- |
| `S3_ENDPOINT` | required for `s3` | `http(s)` endpoint, e.g. `http://localhost:9000`. Path-style base paths are preserved. |
| `S3_REGION` | `us-east-1` | SigV4 signing region. |
| `S3_BUCKET` | required for `s3` | Target bucket; the adapter is path-style (`/bucket/key`). |
| `S3_ACCESS_KEY` | required for `s3` | Access key id. |
| `S3_SECRET_KEY` | required for `s3` | Signing secret; production requires a strong value. Never logged or returned. |

## `/v1/meta` capability reporting

`GET /v1/meta` reports the selected driver names under `capabilities.adapters` and never exposes credentials, tokens, or secrets:

```json
{
  "capabilities": {
    "adapters": {
      "pos": "sandbox",
      "payments": "sandbox",
      "sms": "log",
      "email": "log",
      "storage": "local"
    }
  }
}
```

Selecting `POS_DRIVER=lightspeed`, `PAYMENT_DRIVER=moneris`, `SMS_DRIVER=twilio`, `MAIL_DRIVER=smtp`, or `STORAGE_DRIVER=s3` reports those driver names instead.

## UI not-configured states

The manager `/settings` notifications panel reads `drivers` from the venue notification status and shows the active SMS/email drivers plus a clear local-mode note when a local `log` driver is active (no provider account required). Provider cards show a local badge/local-mode explanation instead of implying a missing external account, while non-log drivers display an explicit "provider not configured" hint until connected. FR/EN catalog keys keep parity. Lightspeed and Moneris panels retain their sandbox badges and disconnected/empty states; no screen fails when no vendor account exists.

## Tests and verification

- `apps/api/src/env.test.ts`: driver defaults, overrides, unsupported values, SMTP/S3 validation, legacy sandbox modes, and production secret checks.
- `apps/api/src/meta/meta.service.test.ts`: adapter capability reporting and no-secret guarantees.
- `packages/integrations/src/smtp.test.ts`: fake `node:net` SMTP server verifying envelope, `DATA`, headers, dot-stuffing, AUTH PLAIN/LOGIN, rejection, and unreachable-server handling.
- `packages/integrations/src/log-providers.test.ts`: local log drivers emit PII-free metadata and stable local references.
- `packages/integrations/src/storage.test.ts`: local persistence/traversal protection and S3 SigV4/path-style operations against a local fake HTTP server.
- `tests/integration/runtime-contracts.test.mjs`: `/v1/meta` default adapters (`pos: sandbox`, `payments: sandbox`, `sms: log`, `email: log`, `storage: local`).

```bash
pnpm test
pnpm lint
pnpm typecheck
```
