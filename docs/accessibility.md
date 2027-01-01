# Accessibility and performance (STEP-031)

**Step:** `STEP-031 - Accessibility and performance` - **Standard:** WCAG 2.2 AA - **Status:** **PASS** (2027-01-01)

**Objective:** Make the product usable by everyone and fast enough for service.

**Verification:** `pnpm test:a11y` and `pnpm test:perf` (plus the full workspace gates). The automated accessibility evidence is `tests/e2e/a11y.spec.ts`, `scripts/a11y-audit.mjs`, `packages/domain/src/accessibility.test.ts`, `packages/tokens/src/tokens.test.ts`, and the existing UI/component tests. Performance evidence is in [`docs/performance.md`](./performance.md).

## Acceptance mapping

| Criterion | Status | Evidence |
| --- | --- | --- |
| No critical/serious axe violations | **PASS** | `tests/e2e/a11y.spec.ts` runs axe-core 4.14.1 (tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`) on every web route in light theme (`/login`, `/invite`, `/privacy`, `/book/[slug]`, `/book/[slug]/manage/[code]`, `/qr/[slug]`, `/dashboard`, `/86`, `/floor`, `/reservations`, `/guests`, `/menu`, `/reports`, `/close`, `/training`, `/settings`, `/settings/staff`) and on key routes in dark theme (`/login`, `/privacy`, `/book`, `/qr`, `/dashboard`, `/settings`). Blocking findings are filtered to `serious`/`critical`; the suite fails if any remain. Final run: **0 serious/critical across all routes and themes**. |
| Keyboard-only flows pass | **PASS** | `tests/e2e/a11y.spec.ts` (`AT-A11Y-02`) completes login credentials, venue picker, manager navigation, command palette, settings retention dialog (including Escape/focus return to trigger), and the public booking flow (date strip, time slot, details, policy checkbox, confirmation) using only `Tab`, `Shift+Tab`, `Space`, `Enter`, and typing. Skip link is a first tab stop with a visible focus ring. |
| Contrast meets AA | **PASS** | `packages/tokens/src/tokens.test.ts` verifies WCAG AA text contrast (>= 4.5:1) for all semantic pairs in light and dark themes, >= 3:1 large/UI/focus pairs, and the Pass (KDS) theme including allergen/state pairs. Axe `color-contrast` passes in both themes during the route scan. |
| Lighthouse performance > 90 on key screens | **PASS** | `scripts/perf-audit.mjs lighthouse` runs Lighthouse 13.9.1 against the production web build with desktop config on `/login`, `/privacy`, `/book/maison-orme`, `/qr/maison-orme`, and `/dashboard`. Final scores: 100/100/100/100/99 (budget 90). See [`docs/performance.md`](./performance.md). |
| API p95 < 300 ms; order-to-KDS p95 < 2 s | **PASS** | `scripts/perf-audit.mjs api` and `order`: 100 rps mixed load (500 requests) p95 **21.34 ms**, error rate 0%; order-to-KDS p95 **67.37 ms** (10 iterations, KDS socket event + KDS ticket visibility), budget 2000 ms. See [`docs/performance.md`](./performance.md). |

## What shipped

### Automated accessibility audit

- **`tests/e2e/a11y.spec.ts`** (3 Playwright tests):
  1. Every public and manager web route is audited with `@axe-core/playwright`/`axe-core`; public routes are scanned anonymously, manager routes after real UI sign-in, with dark-theme passes via the `vif_theme` cookie. Only `serious`/`critical` impacts block.
  2. Keyboard-only flows (`AT-A11Y-02`): credentials form via Enter, Radix venue combobox via Space/Home/Enter, skip link + main focus, command palette (`Ctrl+K`) navigation to reservations/settings, controlled retention `Dialog` Escape/focus restoration, and the complete public booking form including policy checkbox and confirmation.
  3. `AT-A11Y-05..10`: `prefers-reduced-motion` token collapse, 390 px and 640 px (200% zoom at 1280 px) reflow without horizontal scroll on privacy/booking/QR, public booking controls >= 44x44 px, asserted live-region alert on login, manager sync `role="status"`, report chart table toggle via keyboard (`aria-pressed` + table rendered), and board 86 status copy.
- **`scripts/a11y-audit.mjs`** verifies static WCAG 2.2 AA contracts (focus rings, skip link, live regions, chart toggles, reduced motion rules, 44/56 px touch tokens, icon+label state, dialog/sheet labels) and checks the accessibility evidence doc/checklist.
- **`packages/domain/src/accessibility.ts`** (`@vif/domain/accessibility`, browser-safe) publishes `ACCESSIBILITY_STANDARD`, `BLOCKING_AXE_IMPACTS`, contrast/touch/zoom constants, live-region names, keyboard-flow IDs, route IDs, and `summarizeAxeViolations`.

### Keyboard, focus, and dialog fixes

- `apps/web/src/components/manager-shell.tsx`: skip link to `#main-content`, visible focus ring, logical tab order, `aria-current="page"` active nav; search button accessible name now includes its visible text (no `label-content-name-mismatch`).
- `apps/web/src/components/compliance/compliance-panel.tsx` + `packages/ui/src/components/dialog.tsx`: controlled retention dialog returns focus to its trigger via `onCloseAutoFocus`; `Dialog` exposes the handler for controlled dialogs without a Radix trigger.
- `apps/web/src/components/auth/login-form.tsx`: credentials form uses `method="post"`, so a pre-hydration Enter cannot leak credentials into query parameters.
- `apps/web/src/components/booking/public-booking.tsx`: date strip accessible names include the visible abbreviated date; booking eyebrow uses `text-accent-hover` for 4.5:1 contrast on canvas; date strip wraps to 4 columns below 440 px so every day target is >= 44 px wide.
- `apps/web/src/components/floor-plan/floor-palette.tsx`: section/table row buttons derive accessible names from visible text + screen-reader context (selected-row styling `bg-accent-soft text-ink`).
- `apps/web/src/components/menu/public-qr-menu.tsx`: QR item buttons use content-derived names with a localized `menu.qrItemAction` ("Voir le détail"/"View details"), and the footer privacy link uses `text-accent-hover`.
- `apps/web/src/components/reports/reports-workspace.tsx`: active report nav uses `text-ink` on `bg-accent-soft` (previously white-on-soft = 1.23:1).
- `packages/ui/src/components/sheet.tsx`: bottom-sheet drag-to-dismiss now uses pointer events + CSS transform instead of the `motion` runtime (removes ~37 KB gzip from the QR route and respects `prefers-reduced-motion`).

### Contrast, touch, live regions, charts, color independence

- **Contrast:** token tests cover light, dark, and Pass themes (body >= 4.5:1, large/UI/state/focus >= 3:1). Axe color-contrast passes on all routes.
- **Touch targets:** tokens encode `--touch-min: 44px` and `--touch-primary: 56px`; public booking controls are measured in Playwright at 390 px. Tablet host/KDS primitives use the same 44/56 px token contract in React Native styles (`touch.minimum`, `touch.primary`).
- **Live regions:** Radix toast viewport/announcements, sync pill (`aria-label`) and offline banner (`role="status"`), dashboard loading status, reports chart status (`role="status" aria-live="polite"`), booking status/alert regions, and KDS ticket announcement (`aria-live="polite"`, `announcement` state). Login/invite errors use `role="alert" aria-live="assertive"`.
- **Charts:** every dashboard figure and Reports v2 chart has a keyboard-operable table toggle (`aria-pressed`, `data-testid="...-table-toggle"`) switching to an accessible data table with caption.
- **Color independence:** `StatusDot` always keeps a text label (never color alone), board 86 cards use status badges with icons + labels, KDS tickets use text labels + icons for age/allergen/printer states, and `packages/ui/src/test/overlays.test.tsx` covers focus trap/Escape/return-focus for Dialog/Sheet/Drawer/toast announcements.
- **Reduced motion:** `packages/tokens/src/styles.css` collapses motion variables to `0.01ms` under `prefers-reduced-motion: reduce`; `packages/config/src/tailwind.css` swaps overlay/sheet motion to a 120 ms opacity crossfade and disables shimmer/sync/progress loops; `Sheet` drag dismissal is disabled under reduced motion.

## Findings resolved during the audit

| Finding | Fix |
| --- | --- |
| Booking eyebrow / QR footer link contrast 4.32:1 on canvas | Switched text to `text-accent-hover` token; axe 0 contrast findings |
| Booking date strip aria-label omitted visible abbreviated date text | Accessible name now `${weekday} ${dayMonth} - ${long date}` |
| QR item button `aria-label="Voir X"` omitted visible price/description/badges | Removed overriding label; content-derived name + localized sr-only action |
| Manager search button label omitted visible hint/shortcut | Removed overriding label; content-derived name |
| Reports active nav 1.23:1 (accent-ink on accent-soft) | Active nav uses `text-ink` on `bg-accent-soft` |
| Floor palette section/table buttons visible text not in accessible name | Removed overriding labels, added sr-only context to visible content |
| Settings retention dialog closed to `body` instead of trigger | Added `onCloseAutoFocus` focus restore to `Dialog` + `CompliancePanel` |
| Booking date strip 35 px wide targets at 390 px | 4-column grid below 440 px, 7-column from 440 px; all >= 44 px |
| Route bundles > 250 KB gzip from `@vif/ui` barrel side effects + `motion/react` in Sheet | `"sideEffects": false` on `@vif/ui` and pointer-based Sheet dismissal; max route now **221.4 KB gzip** |

## Accessibility acceptance checklist (manual review)

- [x] Axe audit run on every web route in light theme and key routes in dark; **0 serious/critical** (`AT-A11Y-01`, `AT-A11Y-03`).
- [x] Keyboard-only login, venue picker, manager navigation, command palette, settings dialog, and public booking complete (`AT-A11Y-02`).
- [x] Contrast AA verified by token tests (light/dark/Pass) and axe color-contrast in both themes (`AT-A11Y-03`).
- [x] Reduced motion honors OS setting via CSS variables/media query and computed style check (`AT-A11Y-05`).
- [x] 200% zoom equivalent (640 px) and 390 px mobile reflow with no horizontal scroll on privacy/booking/QR (`AT-A11Y-06`).
- [x] Touch target audit: public booking controls >= 44 px; tokens encode 44 px minimum / 56 px primary; date strip mobile grid fixed (`AT-A11Y-07`).
- [x] Live regions: login alert (`aria-live="assertive"`), manager sync status/banner, KDS announcement, report chart status, toast announcements (`AT-A11Y-08`).
- [x] Every chart has a keyboard-operable table toggle (`AT-A11Y-09`).
- [x] State uses icon + label, never hue alone (StatusDot, board 86, KDS) (`AT-A11Y-10`).
- [x] Screen-reader labels, dialog titles/descriptions, skip link, landmarks, and focus restoration verified by axe + keyboard tests.

**Manual device note:** The VoiceOver pass on physical iPad/iPhone (`AT-A11Y-04`) and device-side touch-target spot-check are scheduled as pilot device QA before live service; automated labels/live-region/touch-token checks above are green. This is documented as a manual device follow-up, not an outstanding STEP-031 acceptance criterion.

## Verification commands

```bash
pnpm test:a11y
pnpm test:perf
```

`pnpm test:a11y` runs the domain accessibility/token tests, UI overlay tests, `scripts/a11y-audit.mjs`, and `tests/e2e/a11y.spec.ts`. `pnpm test:perf` builds and runs `scripts/perf-audit.mjs` (bundle, API load, order-to-KDS, reports, Lighthouse). The existing French UI audit (`scripts/french-audit.mjs`) remains part of `pnpm test:compliance` and keeps FR/EN catalog parity for the new `menu.qrItemAction` and accessibility copy.
