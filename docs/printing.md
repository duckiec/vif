# Printing

**Step:** `STEP-021`.

The Venue Hub prints **kitchen tickets** and **non-fiscal service receipts** using
ESC/POS profiles for Epson and Star printers. Printing is durable and LAN-first:
jobs are stored in SQLite before delivery, retried with exponential backoff,
surfaced as alerts/status, and fall back to the KDS when a printer is unavailable.

> **No legal bill template.** Vif never prints a legal Quebec bill or fiscal
> invoice during the pilot. `PRINT_DOCUMENT_KINDS` contains only `kitchen_ticket`
> and `non_fiscal_receipt`; legal/fiscal document kinds are rejected by the domain
> (`LegalBillNotSupportedError`) and the hub API (`422 legal_bill_not_supported`).
> The certified SRS emits the official fiscal document.

## ESC/POS templates and vendor profiles

`@vif/domain/printing` (`packages/domain/src/printing.ts`) is browser-safe and owns
document rendering, vendor profiles, CP858 text encoding, and the test emulator.

| Command | Epson | Star |
| --- | --- | --- |
| Init | `ESC @` (`1B 40`) | `ESC @` (`1B 40`) |
| Code page | `ESC t 19` (CP858) | `ESC t 19` (CP858) |
| Align | `ESC a 0/1/2` | `ESC a 0/1/2` |
| Bold | `ESC E 0/1` | `ESC E 0/1` |
| Large heading | `GS ! 0x11/0x00` | `ESC W 1/0` |
| Beep (kitchen ticket) | `ESC B 3 2` | `BEL` (`0x07`) |
| Cut | `GS V B 0` (partial cut with feed) | `ESC d 3` (feed + cut) |
| Feed | `ESC d n` | LF lines |

Text is encoded in CP858/CP850 high bytes so French accents (`é è ê à â ç ô î û ë ï ü`,
`É È À Ç`, `œ → oe`, `€`, guillemets) print correctly on both families; unsupported
glyphs fall back to ASCII accents. The emulator decodes bytes back into readable
lines and tracks alignment/bold/large/cut/beep commands for assertions.

### Kitchen ticket

Rendered from a KDS-ticket-shaped input (`POST /print/kitchen-tickets` or
`POST /print/documents` with `documentKind: "kitchen_ticket"`):

- Title, station (localized), table label, covers, course, server/guest, fired time.
- Prominent **guest allergy banner** with localized allergen names and severity
  (`mild`/`moderate`/`severe`), plus per-item allergen lines and localized item names.
- Seat markers, modifiers (`+` lines), notes (`>> Note: …`) with configurable wrapping
  (80 mm → up to 48 columns, 58 mm → 32 columns; printer `columns` overrides).
- `reprint: true` prints a `RÉIMPRESSION` / `REPRINT` marker; repeated requests with
  the same `idempotencyKey` dedupe to the original job.

### Non-fiscal receipt

Rendered from `POST /print/receipts` or `POST /print/documents` with
`documentKind: "non_fiscal_receipt"`:

- Localized title `Reçu de service — non fiscal` / `Service receipt — non-fiscal`,
  venue, table/order/server/time, item lines with prices, subtotal, optional tip,
  total, and a non-fiscal notice (`Document non fiscal…` / `Non-fiscal document…`).
- No tax/fiscal invoice lines, no fiscal invoice numbers, and no wording styled as
  a legal bill. Currency uses deterministic CAD formatting (`28,00 $` / `$28.00`).

FR/EN copy lives in the `@vif/i18n` `printing.*` namespace (with station, course,
allergen, and severity labels reused from `kds.*`), keeping catalog parity and zero
hard-coded JSX copy.

## Station routing

Stations route to printers in this order:

1. `HUB_PRINTER_ROUTES` / API `printerId` explicit override (highest priority).
2. Ticket `stationPrinterId` or printer `stationPrinterId`, then seed mappings:
   `garde-manger → printer-cold`, `chaud → printer-hot`, `grill → printer-grill`,
   `patisserie → printer-pastry`, `bar → printer-bar`, `pass → printer-pass`.
3. A printer whose `station` matches the canonical KDS station.
4. The hub's fallback/default printer (`HUB_PRINTER_ID`, or first configured printer).
5. Otherwise the ticket is not queued and the response sets
   `fallback: { mode: "kds", reason: "no_printer_for_station" }`.

If the routed printer is disabled/offline (`connection: "disabled"` or `online: false`),
the job is still queued for retry **and** the response/event indicates KDS fallback
(`print.fallback`, `fallback.mode: "kds"`, `reason: "printer_offline"`). The KDS keeps
showing the ticket on screen.

### Printer configuration (`HUB_PRINTERS`)

Set `HUB_PRINTERS` to a JSON array (overriding the STEP-020 single-printer
`HUB_PRINTER_MODE`/`HUB_PRINTER_ID`/`HUB_PRINTER_NAME` defaults):

```json
[
  {
    "id": "printer-hot",
    "name": "Chaud",
    "vendor": "epson",
    "model": "TM-T88VI",
    "connection": "tcp",
    "host": "192.168.1.21",
    "port": 9100,
    "station": "chaud",
    "stationPrinterId": "printer-hot",
    "paperWidthMm": 80,
    "columns": 42
  },
  {
    "id": "printer-cold",
    "name": "Garde-manger",
    "vendor": "star",
    "model": "TSP650II",
    "connection": "tcp",
    "host": "192.168.1.22",
    "port": 9100,
    "station": "garde-manger",
    "stationPrinterId": "printer-cold",
    "paperWidthMm": 80,
    "columns": 48
  },
  {
    "id": "printer-bar",
    "name": "Bar",
    "vendor": "star",
    "connection": "emulator",
    "station": "bar",
    "paperWidthMm": 58,
    "columns": 32
  }
]
```

Fields: `id` (required, unique), `name`, `vendor` (`epson`/`star`, default `epson`),
`connection` (`tcp`/`emulator`/`sandbox`/`disabled`, default `emulator`), `host`
(required for `tcp`), `port` (default `9100`), `station`, `stationPrinterId`,
`paperWidthMm` (`58`/`80`), `columns` (defaults 32 for 58 mm, 48 for 80 mm), `online`
(default true unless disabled), `model`. Invalid JSON, duplicate ids, missing TCP host,
or unknown vendors fail startup with a clear message.

Optional `HUB_PRINTER_ROUTES` maps a station (or mapped printer id) to a printer id,
e.g. `{"grill":"printer-hot"}`. `HUB_PRINT_LOCALE` defaults to `fr-CA` and
`HUB_PRINT_TIMEZONE` defaults to `America/Toronto`.

## Transports and test emulator

- **`TcpPrinterTransport`** (`connection: "tcp"`): opens a raw TCP connection to the
  printer's port (default 9100), writes the vendor-specific ESC/POS bytes, and resolves
  after the write callback; failures surface as `printer_unreachable` /
  `printer_timeout` and go through retry/DLQ.
- **`EmulatorPrinterTransport`** (`connection: "emulator"`): the test emulator. It
  decodes the ESC/POS bytes with `emulateEscPos`, writes `<spool>/<jobId>.escpos` and
  a decoded `<spool>/<jobId>.txt`, and stores the decoded text, cuts, beeps, and bold
  lines in the job response. Use it for local verification without hardware.
- **`SandboxFilePrinterTransport`** (`connection: "sandbox"`, default for the legacy
  STEP-020 printer): writes a readable text spool for raw jobs and `.escpos` + decoded
  `.txt` for structured kitchen/receipt documents.
- **`DisabledPrinterTransport`** (`connection: "disabled"`): always offline; useful for
  offline-printer drills and KDS fallback tests.

## Hub API

| Method + path | Purpose |
| --- | --- |
| `POST /v1/venues/:venueId/print/kitchen-tickets` | Render, route, and queue a kitchen ticket (202 new / 200 duplicate) |
| `POST /v1/venues/:venueId/print/receipts` | Render, enqueue, and queue a non-fiscal receipt |
| `POST /v1/venues/:venueId/print/documents` | Unified endpoint requiring `documentKind: "kitchen_ticket" \| "non_fiscal_receipt"`; rejects legal/invoice/facture kinds with `422 legal_bill_not_supported` |
| `POST /v1/venues/:venueId/print/jobs` | Legacy raw line job (`idempotencyKey?`, `printerId?`, `station?`, `title`, `lines[]`, `metadata?`) |
| `GET /v1/venues/:venueId/print/status` | Aggregated spooler health, per-printer health (vendor/mode/online/queue/failed/DLQ), active `alerts`, and station `routes` |
| `GET /v1/venues/:venueId/print/printers` | Printers with per-printer `health` |
| `GET /v1/venues/:venueId/print/alerts` | Active alerts derived from failed/DLQ jobs and offline printers |
| `GET /v1/venues/:venueId/print/jobs?status=&printerId=&limit=` | Inspect jobs (`documentKind`, `printerVendor`, ESC/POS base64, attempts, response) |
| `GET /v1/venues/:venueId/print/jobs/:id`, `POST .../print/jobs/:id/retry` | Job detail and manual retry for failed/DLQ jobs |

Document responses include `kind`, `duplicate`, `printerId`, `job`, `document`
(`plainText`, `lines`, `columns`, `locale`, `allergyAlert`, `reprint`), `route`
(source/fallback), `fallback` (when applicable), and `escposBytes`. `Idempotency-Key`
reuse with a different body returns `409 idempotency_conflict`.

### Events and alerts

The hub publishes WebSocket/event-log channel `print` events:
`print.job.queued|printed|failed|dlq|retried`, `print.alert` (severity `warning` or
`critical`, codes `print_job_failed`, `print_job_dlq`, `printer_offline`), and
`print.fallback` (`mode: "kds"`, reason `printer_offline`, `print_failed`,
`print_dlq`, `no_printer_for_station`).

Failed jobs retry with the shared policy: 1 s, 2 s, 4 s, 8 s, 16 s (max
`HUB_SYNC_MAX_ATTEMPTS`, default 6), then move to `dlq` (`dead_lettered_at` set) with a
`critical` alert and an error log (`[hub-print] print job moved to DLQ`). Manual retry
resets attempts and requeues. Interrupted `printing` jobs are recovered on startup as
`hub_restart_interrupted`. Printer health degrades on failures/offline printers, and
`GET /health` reports `checks.printer` (status, vendor, counts, `alertCount`) and
degrades overall accordingly.

## KDS fallback and printer status visibility

The KDS (`apps/kds`) polls the LAN hub at `VITE_HUB_URL` (default
`http://hub.local:4000`) via `GET /v1/venues/:venueId/print/status` every 10 s and on
refresh/online events. When the hub reports degraded/offline printers or alerts:

- The header shows `kds-printer-status` with a Printer icon, status label
  (`Imprimantes prêtes` / `Impression en retard` / `Imprimante hors ligne`), and an
  alert count (`kds-printer-alert-count`).
- A `kds-printer-strip` (`role="status"`) appears above the ticket grid with the
  fallback copy (`Impression indisponible — billets à l'écran`) and alert chips per
  printer/station (`kds-printer-alert-<id>`).
- Tickets remain visible and bumpable on the KDS while printing is unavailable
  (fallback path); the status hides again when the hub clears alerts and printers are
  healthy. If the hub is unreachable, KDS continues cloud/offline behavior unchanged.

## Verification

```bash
pnpm test:print
pnpm --filter hub test -- printer
```

`pnpm test:print` builds the workspace and runs `packages/domain/src/printing.test.ts`
(legal-bill rejection, FR/EN allergen-aware templates, Epson/Star ESC/POS + emulator),
`packages/i18n/src/i18n.test.ts`, `apps/hub/src/printer.test.ts` (config, station
routing, emulator and raw-TCP Epson/Star printing, retry/alerts/DLQ/KDS fallback,
legal-bill rejection, non-fiscal receipts, printer status), `apps/hub/src/print-spooler.test.ts`,
and `apps/kds/src/features/kds/printers.test.ts` (hub printer status parsing + fallback).

Hardware note: profile bytes target Epson ESC/POS and Star Line Mode printers over raw
TCP 9100. Verify cut/beep/codepage settings on the actual Epson/Star models during
pilot hardware setup (see PLAN pilot checklist). No card data, fiscal invoice numbers,
or legal bill wording is printed by the hub.
