# Reports v2 (STEP-025)

**Step:** `STEP-025 - Reports v2` · **Scope:** sales, turns, RevPASH, voids/comps, 86 impact, menu engineering, server performance, waitlist/no-shows, discounts, tax summary, tips, and CSV export.

Reports v2 completes the manager reporting surface described in `DESIGN.md` §9.15 and `PLAN.md` §6.9. The existing STEP-013 dashboard v1 (`GET /v1/venues/:venueId/reports/summary` and `/dashboard`) is unchanged and remains the single-service "morning-after account"; v2 adds multi-day, range-based reports on the same data and formulas.

## No migration

No schema change is required: reports read the existing `table_session`, `order`, `order_item`, `order_item_modifier`, `check`, `payment`, `discount`, `void_log`, `item_86`, `reservation`, `waitlist_entry`, `floor`, `table`, `menu_item`, `category`, and `app_user` tables (63 tables through migration `0013_moneris_integration.sql`). Signed report exports are stateless HMAC-SHA-256 tokens derived from the API JWT secret with a domain-separated key (`vif-report-export-v1`); nothing is stored in the database, so no token table or data retention change was needed. All SQL queries are sequential on the request transaction client, never `Promise.all` on one `pg` client.

## API

All authenticated routes require the `view_reports` permission and venue access under tenant RLS. `POST .../export` additionally requires `export_reports` (host is read-only and gets `403`, owner/manager/accountant can export, server/bartender/kitchen are denied). Cross-tenant venue ids return `403`; every report query is tenant-scoped through `DatabaseService.withAppContext({ tenantId })`.

| Method | Route                                           | Purpose                                                   |
| ------ | ----------------------------------------------- | --------------------------------------------------------- |
| GET    | `/v1/venues/:venueId/reports/summary`           | Existing dashboard v1 single-service summary (JSON/CSV)   |
| GET    | `/v1/venues/:venueId/reports/:report`           | Range report JSON (`report` is one of the 12 ids below)   |
| POST   | `/v1/venues/:venueId/reports/:report/export`    | Creates a signed 15-minute CSV export URL                 |
| GET    | `/v1/reports/exports/:token`                    | Public session-free signed CSV download (HMAC + expiry)   |

`report` ids: `sales`, `revpash`, `turns`, `sales-mix`, `menu-engineering`, `voids`, `discounts`, `server-performance`, `waitlist`, `86-impact`, `tax`, `tips`.

### Query parameters

- `from`, `to`: inclusive venue-local service dates (`YYYY-MM-DD`). When both are omitted the API resolves the latest service day with closed tables and returns the previous 28 days (`REPORT_RANGE_DEFAULT_DAYS`, `defaulted: true`); when one date is provided the other defaults to it. Ranges are limited to 366 days and reject reversed or invalid dates (`422 validation`); unknown reports return `404`.
- `service`: `all` (default), `dinner`, or `brunch`.
- Service days are always **04:00 → 04:00 in the venue timezone** (`America/Toronto` for Maison Orme). DST weeks are handled by `serviceDayBounds`/`reportWindow` from `@vif/domain` (23-hour spring-forward day, 25-hour fall-back day) and service filtering uses local time-of-day minutes, so no hour is lost or duplicated.

### Response envelope (`ReportDocumentDto`)

Every report returns the same envelope: `report`, localized `title`/`definition` (`fr`/`en`), `venue` (id, name, timezone, currency), `range` (`from`, `to`, `days`, `defaulted`), `service`, `generatedAt`, `boundaryHour: 4`, `smallSample`, `empty`, `kpis[]` (each with key, localized label, raw value, unit, localized definition, formula, optional basis), `charts[]` (kind `bar|hbar|funnel|quadrant`, localized title/subtitle/aria summary, points, and a table fallback), `sections[]` (additional tables with totals), `recommendations[]`, and `matrix` (menu engineering categories/items or `null`). Tables carry localized column labels and cells; totals rows are explicit. `empty` is true when the period has no relevant data, and the UI renders an empty state while keeping the report definition, venue, range, and generated-at visible.

### CSV exports

`POST /v1/venues/:venueId/reports/:report/export` with `{ "from", "to", "service" }` returns:

```json
{
  "export": {
    "report": "menu-engineering",
    "filename": "vif-report-ven_maison_orme-menu-engineering-2027-02-08-2027-03-21-all.csv",
    "token": "<signed token>",
    "url": "/v1/reports/exports/<signed token>",
    "expiresAt": "2026-12-30T22:15:00.000Z",
    "expiresInSeconds": 900
  }
}
```

- The token is `base64url(payload).base64url(HMAC-SHA-256(payload))` over `{ typ: "report_export", tid, vid, report, from, to, service, iat, exp }`, valid for exactly **900 seconds (15 minutes)** (`REPORT_EXPORT_TTL_SECONDS`).
- `GET /v1/reports/exports/:token` verifies signature, shape, report id, and expiry; tampered, malformed, cross-secret, or expired links return the same generic `404 not_found` (`Export link not found or expired.`). It needs no session cookie so the browser can download via the web proxy `/api/reports/exports/:token`, and it responds with `text/csv; charset=utf-8`, `content-disposition: attachment`, `cache-control: no-store`, and `x-export-expires-at`.
- The export is generated by the same report builder as the JSON response, so columns and totals match the screen. The signed token carries only opaque ids, report id, dates, service, and timestamps — no guest, staff, or card PII. Server names and void/comps actors appear only where operationally required (server performance and accountability reports). Menu engineering CSV columns include `class`, `cm`, `cm_percent`, `popularity`, `popularity_threshold`, `qty`, `revenue`, and `margin`.

## Report catalog and formulas (`PLAN.md` §6.9)

All reports use the venue timezone and 04:00 service boundary (BR-RP-01), exclude tax from revenue, use net sales = check subtotal − discounts/comps, and expose the same bilingual definitions/formulas shown in the UI.

| Report               | Definition / formula summary                                                                                                                                                                                                                                                                                                                                                         |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `sales`              | Closed-table net sales (`subtotal − discounts`), check average = `net sales ÷ covers`, GST/QST/tax, tips (excluded from net sales), and collections by payment method. Daily rows are zero-filled for every service date in range.                                                                                                                                                |
| `revpash`            | `RevPASH = net sales ÷ (available seats × hours open)` (BR-RP-02). Available seats come from the latest published floor per name with closed patios excluded (May 1–Oct 15); unpublished draft floors/sections are excluded. Multi-day totals divide total net sales by summed seat-hours.                                                                                      |
| `turns`              | `Turn time = session closed − session opened` (BR-RP-03), averaged over closed tables, with party-size breakdown (sessions, covers, average minutes, share) and the four fixed 30-minute histogram buckets. Open tables are excluded.                                                                                                                                             |
| `sales-mix`          | Gross item sales by category = `Σ qty × (item price + modifier deltas)`, voided items excluded and comps/discounts not deducted; top 5 categories + `Autres`.                                                                                                                                                                                                                      |
| `menu-engineering`   | Contribution margin `price − cost` and popularity `qty sold` with **per-category thresholds** (BR-RP-04): popular if `qty ≥ 70%` of the category average quantity, high margin if unit margin ≥ category average unit margin. Star = popular + high margin, Plowhorse = popular + low margin, Puzzle = low popularity + high margin, Dog = low popularity + low margin. Fewer than 4 weeks (`days < 28`): `smallSample: true`, matrix still computed, `recommendations: []`, no recommendation badges. |
| `voids`              | Voids (`void_log` joined to `order_item` value `qty × (price + modifiers)`), comps, and discounts (`discount`) grouped by type, actor, reason, and approver; comps reduce net sales without removing the item from quantities sold. Seeded totals: 247 voids + 95 comps + 38 discounts = **380**.                                                                                 |
| `discounts`          | Comps and discounts only (133 seeded: 95 comps + 38 discounts = `$1,259.50`), grouped by type, reason, approver.                                                                                                                                                                                                                                                                   |
| `server-performance` | Closed tables, covers, net sales, check average (`net sales ÷ covers`), tips, weighted average turn time, voids, comps, discounts, and net-sales share by `table_session.server_id` (unassigned grouped explicitly).                                                                                                                                                              |
| `waitlist`           | No-show rate = no-shows ÷ expected reservations (completed + seated + no-shows + confirmed; cancellations excluded). Waitlist conversion = seated parties ÷ entries created in range; funnel stages clamped monotonic; average actual wait from recorded wait or seated − created.                                                                                                 |
| `86-impact`          | Item-level 86 events started in range; downtime to restore; estimated lost units = `(qty sold in range ÷ hours open) × downtime hours`, valued at item price and unit margin. Breakdown by item and reason.                                                                                                                                                                   |
| `tax`                | GST 5% and QST 9.975% separated on the taxable base `subtotal − discounts`; tips and service charges shown as non-taxable and **never included in the taxable base**. Rate table plus daily rows.                                                                                                                                                                                |
| `tips`               | Approved payment tips by provider (cash vs card), tip rate = `tips ÷ net sales`, average tip per payment, cash/card split. Tips remain excluded from the taxable base.                                                                                                                                                                                                              |

`smallSample` is computed for every range (`days < 28`); the UI shows the small-sample warning on menu engineering and withholds recommendations there (AT-REP-05).

## Web workspace (`/reports`)

`apps/web/src/app/(manager)/reports/page.tsx` replaces the placeholder with a server-rendered initial report and the `ReportsWorkspace` client component:

- **Layout (DESIGN §9.15):** sticky header with title/subtitle and single primary export action, filter bar (`Du`/`Au` date inputs, service segmented control), 240 px report navigation (`lg:w-60`) on desktop that becomes a horizontal scrollable tab strip on small screens, and the report sheet.
- **Definitions visible:** each sheet shows the report definition, venue, date range with day count and service, generated-at timestamp in the venue timezone, and 04:00 boundary note. Each KPI has a 44 px info trigger with a tooltip carrying its definition and formula (AT-REP-11).
- **Charts accessible (AT-REP-12):** every chart lives in a labelled `<figure>` (`aria-labelledby`/`aria-describedby`), has a localized `ariaSummary` (also visible below the graphic), and a table-view toggle (`aria-pressed`). Vertical bars, horizontal bars, and the waitlist funnel use direct labels and values, not hue alone. The menu engineering matrix uses four distinct SVG shapes (circle/square/triangle/diamond) plus a labelled legend, category selector, per-category threshold lines, and a table toggle over the full matrix; its aria summary is per category.
- **Menu engineering:** category selector (defaults to highest-revenue category), quadrant chart + shape legend, per-category summary, class table, thresholds-by-category table, and deterministic recommendations grouped by action (`Protéger`, `Réviser`, `Promouvoir`, `Retirer`). Under 4 weeks the amber `Échantillon insuffisant` callout replaces recommendations.
- **Export:** the header button calls `POST /api/venues/:venueId/reports/:report/export` with the displayed range/service, then downloads via the same-origin `/api/reports/exports/:token` proxy and announces the 15-minute expiry. Without `export_reports`, a locked control with a tooltip explains why (host role); export is disabled offline or while no report is loaded.
- **States:** delayed (>300 ms) skeleton, error panel with retry, offline read-only banner (filters/export disabled, auto-refresh on reconnect), empty state, forbidden (`403`) permission panel, and role-denied page panel. Reports keep the URL in sync (`?report=&from=&to=&service=`) and support reload-free report switching; invalid ranges (`from > to`) are blocked client-side with a `role="alert"` message.
- **FR/EN:** all UI copy lives in the `reports.*` catalogs with exact key parity; report titles, definitions, KPI labels, column labels, table cells, chart summaries, and recommendations are returned bilingually by the API. No hard-coded JSX copy (smoke-tested).
- **Theme/accessibility:** uses `@vif/ui` `Button`, `Input`, `SegmentedControl`, `Tooltip`, token colors/hairlines, 44 px targets, visible focus rings, and no horizontal page overflow at 390/1024/1440 px.

Next proxies: `/api/venues/[venueId]/reports/[report]` (GET JSON), `/api/venues/[venueId]/reports/[report]/export` (POST signed URL), `/api/reports/exports/[token]` (GET signed CSV). The STEP-013 `/reports/summary` proxy remains.

## Acceptance coverage (AT-REP-01..13)

| ID        | Where verified                                                                                                                                                                                                                                                                                                                                                 |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AT-REP-01 | `tests/integration/reports-v2.test.mjs` — 6-week sales totals (covers, check average, net sales, tax, tips, discounts) equal summed closed checks in the 04:00 window; tax summary reconciles GST/QST/tips.                                                                                                                                                      |
| AT-REP-02 | Same test — turn report checks the closed−open formula and party-size distribution. Note: the generated Maison Orme seed's actual closed-session average is **95.2 min** (pilot target 95 in `docs/maison-orme.md`; party duration mix 2-top 80, 3–4 top 105, 5+ top 130). The 105 min figure in `docs/maison-orme.md` is the pre-Vif baseline; the report reports the truthful computed value, not a hard-coded target. |
| AT-REP-03 | `revpash` integration assertions: formula, 100 non-patio seats (closed terrace excluded), 228 open hours / 22,800 seat-hours over 6 weeks; May 4 fixture shows 124 seats in patio season. Unit test `computeRevPashFromSeatHoursCents`.                                                                                                                            |
| AT-REP-04 | Domain `buildMenuEngineering` unit test + integration seed assertions: Saumon/Poulet/Bœuf braisé = star, Burger = plowhorse, Tarte au sucre = dog; thresholds recalculated per category.                                                                                                                                                                         |
| AT-REP-05 | Integration 7-day menu-engineering request: `smallSample: true`, `recommendations: []`, item recommendations `null`; e2e amber callout and no recommendations section.                                                                                                                                                                                           |
| AT-REP-06 | Integration seeded waitlist report: no-show 12.4% (within ±0.5 pp of 12.0) and waitlist conversion 18.0%; 2,100 reservations, 2,032 expected, 252 no-shows, 1,260 entries, 227 seated.                                                                                                                                                                          |
| AT-REP-07 | Integration seeded voids: 380 total = 247 voids + 95 comps + 38 discounts; actor/reason/approver/detail tables each total 380. Discounts report totals 133 / $1,259.50.                                                                                                                                                                                         |
| AT-REP-08 | Integration export creation + tampered token + every report export; e2e download name, headers, `class/cm/popularity/qty/revenue` columns, row values, totals, 900 s expiry, and status announcement. Unit test `export-token.test.ts` covers 15-minute expiry/tamper/cross-secret.                                                                            |
| AT-REP-09 | Integration loops 8 rounds × 4 reports (`sales`, `menu-engineering`, `server-performance`, `86-impact`) over 6 weeks and asserts p95 < 1,000 ms per single venue.                                                                                                                                                                                                |
| AT-REP-10 | Domain DST unit tests (23-hour day) + integration 2027-03-13..15 sales/RevPASH: three service dates, no lost/duplicated day, 18 open hours, 1,800 seat-hours, totals equal checks across the DST boundary.                                                                                                                                                       |
| AT-REP-11 | API returns localized definition + formula on every KPI; e2e focuses KPI info triggers and asserts tooltip definitions/formulas (menu engineering item count and sales net sales).                                                                                                                                                                              |
| AT-REP-12 | E2E checks figure accessible name, aria summary, table toggle `aria-pressed`, quadrant distinct shapes + legend, category selector; smoke test asserts `ariaSummary`, table toggles, and shape markers.                                                                                                                                                         |
| AT-REP-13 | Integration tax summary asserts GST 5% and QST 9.975% separated, taxable base = subtotal − discounts, tips excluded; e2e sales/tax report definitions. Unit domain tests cover tax helper semantics.                                                                                                                                                            |

## Verification

```bash
pnpm test -- reports
pnpm test:integration -- reports-v2
pnpm test:e2e -- reports
```

Unit/domain/model tests: `packages/domain/src/reports.test.ts` (21 tests), `apps/web/src/features/reports/model.test.ts` (5 tests), `apps/api/src/reports/export-token.test.ts` (2 tests). Integration: `tests/integration/reports-v2.test.mjs` (10 tests covering all acceptance IDs, RBAC/validation, all 12 report builders, CSV signed exports, empty states, and p95). E2E: `tests/e2e/reports.spec.ts` (3 tests covering workspace/nav/filters/definitions/KPIs/tooltips/quadrant/table toggle/recommendations/signed download/small sample/empty/all reports, reflow 390/1024, range validation, error/retry, offline, host lock + server denial). Smoke contracts in `tests/smoke.test.ts` protect the files, routes, formulas, i18n keys, and no-hard-coded-copy rule.
