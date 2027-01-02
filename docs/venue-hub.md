# Venue Hub

**Step:** `STEP-020`.

The **Venue Hub** is the on-site appliance for Vif: a Node.js + Fastify service that runs on a
Mac mini (or a Linux mini PC) and keeps tablets, KDS, printers, and sync alive on the restaurant
LAN while the WAN is down. It is the local authority during an outage and drains its durable
outbox to the cloud API when the WAN returns.

```
Tablets / KDS ──HTTP + WebSocket (LAN)──▶ Venue Hub (Fastify :4000)
Manager web ────HTTP discovery──────────▶  ├─ SQLite (node:sqlite, WAL)
                                           ├─ mDNS _vif-hub._tcp.local + hub.local
                                           ├─ print spooler (durable SQLite queue)
                                           └─ sync agent ──HTTPS──▶ Cloud API /sync/push
```

## Quick start

```bash
pnpm --filter hub build
pnpm --filter hub start
curl http://127.0.0.1:4000/health
```

On a Mac mini with Bonjour, `http://hub.local:4000/health` resolves directly. On a dev machine
without `hub.local` in DNS, test the hostname and `Host` handling with:

```bash
curl --resolve hub.local:4000:127.0.0.1 http://hub.local:4000/health
```

The hub loads `HUB_ENV_FILE` when set, otherwise the repo-root `.env` if present. Defaults are
LAN-friendly: port `4000`, venue `ven_maison_orme`, mDNS enabled, sandbox print spooler, and
no cloud sync token (LAN-only mode until `HUB_SYNC_TOKEN` is set).

## Health endpoint

`GET /health` returns HTTP 200 while the local database is up (503 only if SQLite is down) and
reports:

- `status`: `ok` or `degraded` (disk low/error, printer offline/degraded, sync DLQ/auth error, sync lag > 60 s, DB down)
- `service: "vif-hub"`, `version`, `release`, `environment`, `venueId`, `instanceName`, `port`
- `uptimeSeconds`, `timestamp`, `serverTime`, `syncLagMs` (age of the oldest pending outbox row)
- `checks.database`: SQLite `status`, `latencyMs`, `schemaVersion`, `sizeBytes`
- `checks.disk`: free/total bytes, `usedPercent`, `minFreeBytes`, `status` (`ok`/`low`/`error`)
- `checks.printer`: `status` (`ok`/`degraded`/`offline`), `mode`, queue depth, queued/printed/failed/DLQ counts, `lastError`
- `checks.sync`: `status` (`unconfigured`/`starting`/`ok`/`offline`/`degraded`), `configured`, `wanOnline`, `pendingCount`, `failedCount`, `dlqCount`, `openConflicts`, `lastAttemptAt`, `lastSuccessAt`, `lastError`, `nextAttemptAt`, `lagMs`, `cloudApiUrl`
- `checks.discovery`: mDNS enabled/active, service type, host, port, last error
- `checks.realtime`: WebSocket connections and venue subscribers

Example fields match AT-SYNC-10 (DB, disk, printer, sync lag, version).

## Configuration

Set these in `.env` for local development or in the installer-managed env file (`/usr/local/etc/vif-hub/hub.env` on macOS, `/etc/vif-hub/hub.env` on Linux; mode `0600`).

| Variable | Default | Purpose |
| --- | --- | --- |
| `HUB_HOST` / `HUB_PORT` | `0.0.0.0` / `4000` | LAN bind address and HTTP/WS port |
| `HUB_DATA_DIR` | `.hub-data` | SQLite database + spool directory root |
| `HUB_DB_PATH` / `HUB_SPOOL_DIR` | `<data>/hub.sqlite` / `<data>/spool` | Optional overrides |
| `HUB_VENUE_ID` / `HUB_VENUE_NAME` | `ven_maison_orme` / `Maison Orme` | Single venue served by this hub |
| `HUB_INSTANCE_NAME` / `HUB_INSTANCE_ID` | `Vif Hub Maison Orme` / `hub_<venueId>` | mDNS instance + discovery identity |
| `HUB_DEVICE_ID` | `hub:<instanceId>` | Device id sent to the cloud sync API |
| `HUB_CLOUD_API_URL` | `http://127.0.0.1:3001` | Cloud API base URL |
| `HUB_SYNC_TOKEN` | blank | Bearer token for `/sync/push`; blank = LAN-only. Never commit or log it. |
| `HUB_SYNC_INTERVAL_MS` / `HUB_SYNC_BATCH_SIZE` / `HUB_SYNC_TIMEOUT_MS` | `5000` / `50` / `8000` | Sync agent polling, batch size (max 100), request timeout |
| `HUB_SYNC_MAX_ATTEMPTS` | `6` | Per-entry failures before DLQ |
| `HUB_SYNC_LAG_WARN_MS` | `60000` | Pending age that marks health degraded |
| `HUB_MDNS_ENABLED` / `HUB_MDNS_HOST` | `1` / `hub.local` | mDNS advertisement and discovery hostname |
| `HUB_PRINTER_MODE` / `HUB_PRINTER_ID` / `HUB_PRINTER_NAME` | `sandbox` / `default` / `Pass` | Single-printer default when `HUB_PRINTERS` is unset (`sandbox` writes files, `disabled` simulates an offline printer) |
| `HUB_PRINTERS` / `HUB_PRINTER_ROUTES` | blank / `{}` | JSON array of Epson/Star TCP, emulator, sandbox, or disabled printers and optional station → printer route overrides (see [`docs/printing.md`](./printing.md)) |
| `HUB_PRINT_LOCALE` / `HUB_PRINT_TIMEZONE` | `fr-CA` / `America/Toronto` | Default kitchen ticket/receipt language and timezone formatting |
| `HUB_PRINT_INTERVAL_MS` | `2000` | Print spooler poll interval |
| `HUB_LOG_LEVEL` / `HUB_LOG_FILE` | `info` / blank | Pino level and optional JSON-lines log file (stdout is always structured JSON) |
| `HUB_EVENT_RETENTION` | `5000` | Per-venue WebSocket replay events retained in SQLite |
| `HUB_MIN_FREE_MB` | `256` | Disk free-space threshold before health degrades |
| `HUB_WS_HEARTBEAT_MS` | `15000` | WebSocket ping interval |
| `HUB_ENV_FILE` | blank | Env file loaded by `main.ts`/installer service before reading config |

## Installer (Mac mini / Linux)

The installer renders and writes the service unit and env template, then runs the right
`launchctl` or `systemctl` commands. Review the output first with `--print`; `--apply` must run as
root.

### macOS Mac mini (launchd)

1. Install Node 22 and pnpm, clone Vif, then build: `pnpm install --frozen-lockfile && pnpm build`.
2. Create a dedicated service user (recommended, e.g. `vifhub`) and own the data/log dirs:

   ```bash
   sudo sysadminctl -addUser vifhub -shell /usr/bin/false
   sudo mkdir -p /usr/local/var/lib/vif-hub /usr/local/var/log/vif-hub /usr/local/etc/vif-hub
   sudo chown -R vifhub /usr/local/var/lib/vif-hub /usr/local/var/log/vif-hub
   sudo chmod 700 /usr/local/var/lib/vif-hub
   ```

3. Preview and write the env file. Set `HUB_SYNC_TOKEN` to a cloud device/service token; keep
   the file `0600` and never commit it:

   ```bash
   node apps/hub/dist/install-cli.js --platform launchd --user vifhub --print
   sudo install -d -m 700 -o vifhub -g vifhub /usr/local/etc/vif-hub
   sudo install -m 600 -o vifhub -g vifhub /dev/null /usr/local/etc/vif-hub/hub.env
   sudo -u vifhub ${EDITOR:-vi} /usr/local/etc/vif-hub/hub.env   # paste HUB_* values from --print template
   ```

4. Install and start the launch daemon:

   ```bash
   sudo node apps/hub/dist/install-cli.js --platform launchd --user vifhub --apply
   ```

   The plist is written to `/Library/LaunchDaemons/com.vif.hub.plist` with `RunAtLoad=true`
   (starts at boot) and `KeepAlive=true` (restarts after crashes/exits), runs as the requested
   user, and captures stdout/stderr to `/usr/local/var/log/vif-hub/hub.out.log` and
   `hub.err.log`. When `--user` is set, `--apply` chowns the data/log dirs and env file to that
   user and sets the env file to `0600`. The installer then runs `launchctl bootstrap system ...`,
   `launchctl enable`, and `launchctl kickstart -k`.

5. Verify and reboot-test (AT-SYNC-07):

   ```bash
   sudo launchctl print system/com.vif.hub | head -40
   curl --resolve hub.local:4000:127.0.0.1 http://hub.local:4000/health
   tail -f /usr/local/var/log/vif-hub/hub.out.log
   sudo reboot
   # after reboot
   curl http://hub.local:4000/health
   ```

   `launchd` starts `com.vif.hub` automatically after the reboot and tablets/KDS reconnect to
   `hub.local:4000` (mDNS) or the discovery endpoint. If port 4000 is firewalled on the Mac,
   allow Node/port 4000 on the venue LAN.

6. Uninstall: `node apps/hub/dist/install-cli.js --platform launchd --print` prints the
   `launchctl bootout` and `rm` commands, and removes nothing automatically.

### Linux mini PC (systemd)

1. Build as above, create the service user/directories, and write `/etc/vif-hub/hub.env`
   (`0600`, owned by `vif-hub`; `--apply --user vif-hub` chowns the env file and data/log dirs)
   with `HUB_SYNC_TOKEN`.
2. Preview, then install:

   ```bash
   node apps/hub/dist/install-cli.js --platform systemd --user vif-hub --print
   sudo node apps/hub/dist/install-cli.js --platform systemd --user vif-hub --apply
   ```

   Writes `/etc/systemd/system/vif-hub.service` with `Restart=always`, `RestartSec=5`,
   `WantedBy=multi-user.target`, `NoNewPrivileges=true`, `ProtectSystem=full`, and
   `ReadWritePaths` for the data/log dirs; then runs `systemctl daemon-reload`,
   `systemctl enable --now vif-hub.service`, and shows status.

3. Logs: `journalctl -u vif-hub -f` (stdout/stderr go to the journal with
   `SyslogIdentifier=vif-hub`).
4. Reboot-test: `sudo reboot`, then `systemctl status vif-hub.service` and
   `curl http://hub.local:4000/health`.

The generated unit/environment templates contain no token values; add your token only to the
protected env file. See `pnpm --filter hub test -- installer` for the rendered `RunAtLoad`,
`KeepAlive`, `Restart=always`, and `WantedBy=multi-user.target` assertions.

## LAN discovery (tablets, KDS, manager web)

- **mDNS/Bonjour**: the hub advertises DNS-SD service `_vif-hub._tcp.local` with instance
  `HUB_INSTANCE_NAME` (default `Vif Hub Maison Orme`), SRV target `hub.local`, port 4000, and
  TXT records `venueId`, `venueName`, `version`, `release`, `protocol=1`, `health=/health`,
  `discovery=/.well-known/vif-hub`, `ws=/ws`. On macOS/iOS, `hub.local` resolves natively via
  Bonjour; Linux clients need Avahi, Windows dev machines can use `curl --resolve`.
- **HTTP discovery**: `GET /.well-known/vif-hub` (alias `GET /discover`) returns JSON with
  `service: "vif-hub"`, `protocolVersion`, `venueId`, `venueName`, `host`, `port`, `httpUrl`,
  `wsUrl`, `healthUrl`, `discoveryUrl`, `mDNS` metadata, capabilities, and endpoint paths.
- **Tablet helper**: `apps/tablet/src/features/sync/hub-discovery.ts` exports
  `discoverHub()` which probes the explicit URL, `EXPO_PUBLIC_HUB_URL`, then
  `http://hub.local:4000/.well-known/vif-hub`, validates protocol version 1, and returns the
  resolved `wsUrl` for LAN realtime. This is the client side of "tablets discover it on LAN".

## Local HTTP and WebSocket API

All LAN routes are unauthenticated on the trusted venue LAN (never expose port 4000 to the WAN;
use a dedicated VLAN/firewall rule). CORS is enabled for browser clients. Errors use RFC 7807-style
JSON with `code`, `detail`, and optional field `errors`; venue-scoped routes return 404
`venue_not_found` for any venue other than `HUB_VENUE_ID`.

| Method + path | Purpose |
| --- | --- |
| `GET /health` | Health + version + checks (above) |
| `GET /.well-known/vif-hub`, `GET /discover`, `GET /` | Discovery document / service summary |
| `POST /v1/venues/:venueId/sync/push` | Accept local offline writes into the SQLite outbox (`{ deviceId?, entries[] }`); returns cloud-compatible per-entry results (`applied` for newly queued, `duplicate`, `conflict`, `rejected`, `blocked`). Server-authoritative domains (`payment`, `fiscal`, `reservation`) return `blocked` and are never queued. Payload hashes are verified. |
| `GET /v1/venues/:venueId/sync/status` | Local SyncPill-compatible status (`state`, counts, conflicts, capabilities, retry policy) plus `wanOnline`, `lastError`, `lagMs`, `authority: "local"` |
| `GET /v1/venues/:venueId/sync/outbox?status=&limit=` | Inspect local outbox rows (idempotency key, aggregate, payload hash, status, attempts) |
| `POST /v1/venues/:venueId/sync/retry` | Reset failed/rejected/DLQ rows (`{ idempotencyKey? }`) for manual retry |
| `POST /v1/venues/:venueId/sync/flush` | Run the sync agent immediately and return a summary + status |
| `GET /v1/venues/:venueId/sync/conflicts?status=open\|resolved\|all` | Local conflict log |
| `POST /v1/venues/:venueId/sync/conflicts/:id/resolve` | Resolve with `keep_remote` or `dismissed` and optional note |
| `POST /v1/venues/:venueId/events` | Persist + broadcast a LAN event (`{ channel, event, data?, idempotencyKey? }`) |
| `GET /v1/venues/:venueId/print/printers`, `GET .../print/status` | Registered printers and spooler health |
| `POST /v1/venues/:venueId/print/kitchen-tickets`, `POST .../print/receipts`, `POST .../print/documents` | Render FR/EN allergen-aware kitchen tickets or non-fiscal receipts, route stations to Epson/Star printers, and enqueue durable jobs; legal/fiscal bill kinds return `422 legal_bill_not_supported` (see [`docs/printing.md`](./printing.md)) |
| `POST /v1/venues/:venueId/print/jobs` | Enqueue a legacy raw line job (`idempotencyKey?`, `printerId?`, `station?`, `title`, `lines[]`, `metadata?`); duplicate key + body returns the same job (`duplicate: true`), different body returns 409 |
| `GET /v1/venues/:venueId/print/jobs?status=&printerId=&limit=`, `GET .../print/jobs/:id` | Inspect the spool (`documentKind`, `printerVendor`, attempts, emulator/TCP response) |
| `GET /v1/venues/:venueId/print/alerts` | Active failed/DLQ job and offline-printer alerts |
| `POST /v1/venues/:venueId/print/jobs/:id/retry` | Requeue failed/DLQ jobs |

### WebSocket `/ws`

Connect with `ws://hub.local:4000/ws` (or the LAN IP). On connect the hub sends:

```json
{ "type": "welcome", "service": "vif-hub", "protocolVersion": 1, "venueId": "ven_maison_orme", "connectionId": "ws_…", "serverTime": "…", "heartbeatMs": 15000 }
```

Subscribe with optional channel filters and replay cursor:

```json
{ "type": "subscribe", "venueId": "ven_maison_orme", "channels": ["orders", "sync"], "lastEventId": 42, "surface": "kds", "deviceId": "ipad-kds-1" }
```

The hub replies `{ "type": "subscribed", "replayed": N, ... }`, then replays persisted events with
`id > lastEventId` (`replay: true`) followed by live events:

```json
{ "type": "event", "id": 43, "venueId": "ven_maison_orme", "channel": "orders", "event": "order.fired", "data": { … }, "createdAt": "…" }
```

Messages: `{ "type": "ping", "t": 1 }` → `{ "type": "pong" }`; `{ "type": "unsubscribe" }`;
unknown/invalid messages return `{ "type": "error", "code": "…", "detail": "…" }`. Events are
persisted in SQLite (`hub_event`) with payload-hash idempotency keys and bounded retention,
heartbeats ping clients every `HUB_WS_HEARTBEAT_MS`, and hub restarts preserve missed-event replay.

## Sync agent and WAN outages

- Every accepted LAN write is committed to `local_sync_outbox` before any upload attempt.
- While the WAN is unreachable, the agent records `wanOnline: false` / `lastError: "wan_unreachable"`
  and **does not consume entry attempts**: the queue and print spool continue locally and service
  keeps running on LAN. Polling backs off globally (1 s → 60 s cap) and a `/health` probe detects
  restoration even with an empty queue.
- On restore/timer/`/sync/flush`, due entries are pushed in batches of
  `HUB_SYNC_BATCH_SIZE` to `${HUB_CLOUD_API_URL}/v1/venues/{venueId}/sync/push` with
  `Authorization: Bearer $HUB_SYNC_TOKEN` and `deviceId`.
- Cloud results map as: `applied`/`duplicate` → `synced`; `conflict` → `conflict` + local
  conflict row + `sync.conflict` WebSocket event; `blocked` → `blocked`; `rejected` → `rejected`;
  `failed` → entry backoff (`1s, 2s, 4s, 8s, 16s`; DLQ after `HUB_SYNC_MAX_ATTEMPTS`); `dlq` → DLQ.
- Cloud unreachable/5xx → global backoff, entries untouched. 401/403 → `cloud_auth_failed` and
  global backoff (fix `HUB_SYNC_TOKEN`); 400/422 batch → entries marked `rejected` for manual retry.
- `POST .../sync/retry` resets failed/rejected/DLQ rows; `POST .../sync/flush` forces an
  immediate attempt.
- **LTE backup (AT-SYNC-11, manual):** point the hub at the LTE router/gateway configuration (OS
  route failover or a router with dual-WAN). No code change is needed: the same agent resumes as
  soon as the cloud `/health`/push endpoint is reachable, within the configured backoff cap.

## Printing (STEP-021)

The hub prints FR/EN allergen-aware kitchen tickets and non-fiscal receipts with Epson/Star
ESC/POS profiles, station routing, raw TCP 9100 and emulator/sandbox transports, retry/DLQ
alerts, and KDS fallback. Jobs are stored in SQLite (`print_job`) with idempotency keys, payload
hashes, rendered ESC/POS bytes, and printer vendor/document kind. `connection: "emulator"`
writes `<jobId>.escpos` + decoded `<jobId>.txt` for test emulation; `connection: "tcp"` sends raw
ESC/POS to Epson/Star network printers. Failed jobs use exponential backoff/DLQ, raise
`print.alert`/`print.fallback` events, and recover interrupted `printing` rows as
`hub_restart_interrupted` after a crash. No legal bill template exists; legal/fiscal document
kinds are rejected (`422 legal_bill_not_supported`). Full contract, templates, printer JSON
configuration, station routing, API, and KDS fallback UI are in [`docs/printing.md`](./printing.md).

## Logs

- Structured JSON via pino (`level`, `time`, `service: "vif-hub"`, environment, release, version,
  venueId) to stdout; optional JSON-lines file via `HUB_LOG_FILE`; launchd redirects stdout/stderr
  to `/usr/local/var/log/vif-hub/hub.out.log`/`hub.err.log`; systemd uses the journal.
- Per-request logs include `reqId`, method, URL, status code, duration; unhandled 5xx errors log
  the error message/stack with `reqId`.
- Sensitive keys (`token`, `syncToken`, `authorization`, `password`, cookies, card fields) are
  redacted to `[redacted]`; request bodies/headers are never logged. Secrets stay in the env file.
- Key events: `[hub] configured`, `[hub] listening`, `[hub] workers started`, `[hub-sync] pushed
  outbox batch`, `[hub-sync] outbox entry moved to DLQ`, `[hub-sync] cloud unreachable; queue
  retained`, `[hub-print] job printed`, `[hub-ws] subscribed`.

## Backup and recovery

The hub database is a single SQLite file (`<HUB_DATA_DIR>/hub.sqlite`, WAL mode) plus the spool
directory. Stop the service (`sudo launchctl bootout system/com.vif.hub` or
`sudo systemctl stop vif-hub.service`) or use `sqlite3 hub.sqlite ".backup 'hub-backup.sqlite'"`
online, copy the file, and restore it with the service stopped (same env/paths, owner
`vifhub`/`vif-hub`). Pending outbox/print rows replay idempotently after restore.

## Security and constraints

- Hub LAN endpoints are trusted-network services: isolate the venue VLAN, allow only TCP 4000
  and mDNS UDP 5353 on LAN, and never forward port 4000 from the internet or expose it on guest
  Wi-Fi. Cloud auth tokens live only in the `0600` env file and are redacted from logs.
- No card data is accepted, stored, logged, or printed by the hub. Payments, fiscal documents,
  and reservations remain server-authoritative and are blocked from offline queueing.
- No AI in the order/print path; no legal Quebec bill is printed.

## Verification

```bash
pnpm --filter hub build
pnpm --filter hub test          # unit: config, discovery, installer, spooler, sync agent, routes, WS
pnpm --filter hub start         # then curl http://127.0.0.1:4000/health
curl --resolve hub.local:4000:127.0.0.1 http://hub.local:4000/health
pnpm test:db                    # includes tests/integration/hub.test.mjs against the real API
node apps/hub/dist/install-cli.js --platform launchd --print
node apps/hub/dist/install-cli.js --platform systemd --print
```

Automated tests cover AT-SYNC-01/02/04/06/08/10 and the hub restart/outbox persistence path.
Mac mini reboot (AT-SYNC-07) and LTE failover (AT-SYNC-11) are manual venue drills documented
above; the rendered launchd plist (`RunAtLoad`, `KeepAlive`) and systemd unit (`Restart=always`,
`WantedBy=multi-user.target`) are unit-tested.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| `hub.local` does not resolve | macOS: `scutil --get LocalHostName` (set to `hub` for `hub.local`); use `curl --resolve hub.local:4000:127.0.0.1 http://hub.local:4000/health`; confirm UDP 5353/mDNS not blocked |
| Health `degraded` with sync `offline` | Cloud unreachable or `HUB_SYNC_TOKEN` missing/invalid; `[hub-sync]` logs; `POST /v1/venues/<venue>/sync/flush` |
| Queue grows during outage | Expected; `/sync/status` shows `pendingCount` and `lagMs`; verify on restore with `/sync/flush` |
| Entries rejected | Inspect `GET .../sync/outbox?status=rejected` and fix payload/token, then `POST .../sync/retry` |
| DLQ grows | `GET .../sync/outbox?status=dlq`, logs `[hub-sync] outbox entry moved to DLQ`; fix cause then retry |
| Printer `offline`/jobs `failed` | `GET .../print/status` and `GET .../print/alerts`; check `HUB_PRINTERS`/`HUB_PRINTER_ROUTES`, printer power/network, and emulator output files; `POST .../print/jobs/:id/retry` |
| Service does not start after reboot | `launchctl print system/com.vif.hub` / `systemctl status vif-hub.service`; check env file permissions and `hub.err.log`/journal |
