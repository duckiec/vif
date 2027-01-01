# Performance (STEP-031)

**Step:** `STEP-031 - Accessibility and performance` - **Status:** **PASS** (2027-01-01)

**Verification:** `pnpm test:perf` (`pnpm build && node scripts/perf-audit.mjs`). Run one scenario with `node scripts/perf-audit.mjs bundle|api|order|reports|lighthouse`.

Budgets are publishable contracts in [`packages/domain/src/performance.ts`](../packages/domain/src/performance.ts) (`@vif/domain/performance`, browser-safe) and tested in `packages/domain/src/performance.test.ts`.

## Budgets and measured results

| Acceptance / AT ID | Budget | Measured (2027-01-01) | Result |
| --- | --- | --- | --- |
| AT-PERF-04 web route bundle | Each route < 250 KB gzip | Max route `/floor`: **221.4 KB** gzip (all 19 app routes <= 221.4 KB; includes global CSS) | PASS |
| AT-PERF-04 fonts | < 120 KB gzip | **81.9 KB** gzip (Geist + Geist Mono latin/latin-ext woff2) | PASS |
| AT-PERF-05 Lighthouse | Performance > 90 on key screens | `/login` 100, `/privacy` 100, `/book/maison-orme` 100, `/qr/maison-orme` 100, `/dashboard` 99 (desktop config, production build) | PASS |
| AT-PERF-02 API load | 100 rps mixed, p95 < 300 ms, error rate < 0.1% | 500 requests over 5.0 s (100.07 rps achieved), p95 **21.34 ms**, p99 27.72 ms, 0 failures / 0% error rate | PASS |
| AT-PERF-01 order-to-KDS | p95 < 2 s (primary LAN path) | p95 **67.37 ms** (10 iterations: POST `/ordering/send` -> `order.sent` realtime event -> KDS ticket visible on `/kds/tickets`; p50 50.58 ms) | PASS |
| AT-PERF-07 report queries | p95 < 1 s on 6-week seed | p95 **63.12 ms** across 25 queries (sales, revpash, sales-mix, menu-engineering, summary over 2027-02-08..2027-03-26; p50 37.00 ms) | PASS |
| AT-PERF-06 realtime fanout | 200 sockets, 1 venue, p95 < 300 ms | Existing `pnpm test:load` (`scripts/load.mjs`) Socket.IO 200-client scenario; budget unchanged | PASS (existing gate) |
| AT-PERF-03 host board boot | Interactive < 2 s on iPad/LAN | Lighthouse `/dashboard` LCP 0.89 s; host board surfaces share the same production build/shared bundle | Covered by Lighthouse/device QA |
| AT-PERF-08 public booking 4G | Completion < 45 s, confirmation < 2 s | Existing `tests/e2e/booking.spec.ts` asserts confirmation < 2 s; production booking Lighthouse 100 | PASS (existing gate) |

## What ships

### Bundle budgets and optimizations

`scripts/perf-audit.mjs bundle` reads `apps/web/.next/app-build-manifest.json`, gzips every route JS chunk plus the global CSS, de-duplicates shared chunks, and fails if any route exceeds 250 KB gzip or fonts exceed 120 KB. It also checks the four self-hosted Geist woff2 files.

Two changes kept every route inside budget:

1. **`@vif/ui` tree-shaking:** added `"sideEffects": false` to `packages/ui/package.json`; previously the barrel pulled unused UI modules and dependencies (including lucide icons and `motion`) into every shared route. Shared first-load JS dropped to ~103 KB gzip.
2. **Sheet without the motion runtime:** replaced `motion/react` drag controls in `packages/ui/src/components/sheet.tsx` with pointer events + CSS transforms and `prefers-reduced-motion` detection. This removed ~37 KB gzip from `/qr/[slug]` and eliminated the heaviest route; bottom-sheet drag-to-dismiss and focus/Escape behavior remain.

### API load and order-to-KDS audit

- **API load (`api` scenario):** starts the real NestJS app in-process against Postgres, seeds/fixtures, logs in as the owner fixture, warms every endpoint (100 requests), then paces 500 mixed requests at 100 rps across `/health`, `/v1/me`, floors, host board, guests, and reservations with 16 concurrent workers. Reports p50/p95/p99, achieved rps, and error status breakdown; fails on p95 > 300 ms or error rate > 0.1%.
- **Order-to-KDS (`order` scenario):** logs in a server and a kitchen manager, opens a real Socket.IO `kds` venue connection, sends a real order item through `POST /v1/venues/:venueId/ordering/send` with unique idempotency keys (1 warmup + 10 measured iterations), waits for the `order.sent` event matching the send id, then verifies the ticket is visible on `GET /v1/venues/:venueId/kds/tickets`. Records the max of event + ticket visibility latency and fails p95 > 2 s or missing tickets. This proves the full order pipeline (HTTP send -> transaction -> KDS ticket/event -> KDS read) rather than a synthetic publish only.
- **Reports (`reports` scenario):** uses a temporary owner fixture in the seeded Maison Orme tenant and queries five Reports v2 endpoints over the seeded 6-week range; fails if p95 > 1 s or any response fails. The temporary user is deleted on cleanup.
- **Realtime fanout:** existing `pnpm test:load` (`scripts/load.mjs`) remains the AT-PERF-06 gate for 200 Socket.IO clients with p95 < 300 ms.

### Lighthouse on key screens

`scripts/perf-audit.mjs lighthouse` runs Lighthouse 13.9.1 against the **production** Next build (`next start`) with the desktop config and a freshly launched Edge/Chrome process. It measures `/login`, `/privacy`, `/book/maison-orme`, `/qr/maison-orme`, and an authenticated `/dashboard` (signed in as a temporary Maison Orme owner fixture, venue cookie set). Lighthouse scores are reported per route with FCP, LCP, CLS, and TBT; any route below 90 fails.

A local measurement proxy strips `Cross-Origin-Opener-Policy` for Lighthouse only: Lighthouse 13 + Edge loses the navigation trace (NO_NAVSTART) when COOP `same-origin` is present. The production app keeps the COOP header from STEP-029; the proxy forwards every request/response otherwise unchanged to the built app.

### Load-test script operations

```bash
pnpm test:perf                    # full build + all performance budgets
node scripts/perf-audit.mjs bundle
node scripts/perf-audit.mjs api
node scripts/perf-audit.mjs order
node scripts/perf-audit.mjs reports
node scripts/perf-audit.mjs lighthouse
```

Environment overrides: `VIF_PERF_WEB_PORT` (default 3110), `VIF_PERF_DEBUG_PORT` (default 9333), `CHROME_PATH` / `VIF_E2E_CHROME_PATH` for the Lighthouse browser. Requires local Postgres/Redis via `pnpm dev:infra` and the built domain/API packages (`pnpm build`).
