---
name: Vif
description: Calm, French-first restaurant operating system for live full-service service — Service Clair.
colors:
  canvas: "#f4f1ea"
  canvas-deep: "#ebe6db"
  surface: "#fcfaf5"
  surface-raised: "#ffffff"
  surface-sunken: "#ede8de"
  ink: "#191711"
  ink-2: "#5c564a"
  ink-3: "#8c8577"
  ink-inverse: "#fbf8f1"
  line: "#e3ddd0"
  line-strong: "#cfc7b6"
  accent: "#c9431b"
  accent-hover: "#a83512"
  accent-press: "#8e2b0d"
  accent-soft: "#f7e3da"
  accent-ink: "#ffffff"
  moss: "#2e6b4f"
  moss-soft: "#e2efe7"
  amber: "#9a5b00"
  amber-soft: "#f7ebd5"
  indigo: "#3346a8"
  indigo-soft: "#e6e9f8"
  violet: "#6b3fa0"
  violet-soft: "#efe7f7"
  red: "#b3261e"
  red-soft: "#f8e3e0"
  stone: "#6e6759"
  stone-soft: "#ece8df"
typography:
  display:
    fontFamily: "Geist, Inter, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "4rem"
    fontWeight: 600
    lineHeight: "4rem"
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Geist, Inter, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 600
    lineHeight: "2.125rem"
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Geist, Inter, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 600
    lineHeight: "1.875rem"
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Geist, Inter, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: "1.5rem"
    letterSpacing: "0"
  label:
    fontFamily: "Geist, Inter, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: "1rem"
    letterSpacing: "0.01em"
  mono:
    fontFamily: "Geist Mono, SFMono-Regular, Consolas, monospace"
    fontSize: "0.8125rem"
    fontWeight: 500
    lineHeight: "1.25rem"
    letterSpacing: "0"
rounded:
  xs: "4px"
  sm: "8px"
  md: "10px"
  lg: "14px"
  xl: "18px"
  "2xl": "24px"
  full: "999px"
spacing:
  space-0: "0px"
  space-1: "2px"
  space-2: "4px"
  space-3: "6px"
  space-4: "8px"
  space-5: "12px"
  space-6: "16px"
  space-7: "20px"
  space-8: "24px"
  space-9: "32px"
  space-10: "40px"
  space-11: "48px"
  space-12: "64px"
  space-13: "80px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.accent-ink}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.accent-hover}"
  button-primary-active:
    backgroundColor: "{colors.accent-press}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "44px"
  button-secondary-hover:
    backgroundColor: "{colors.surface-raised}"
  button-danger:
    backgroundColor: "{colors.red}"
    textColor: "{colors.ink-inverse}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "44px"
  input:
    backgroundColor: "{colors.surface-sunken}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "44px"
  input-placeholder:
    textColor: "{colors.ink-2}"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "24px"
  card-interactive:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "24px"
  badge-status:
    backgroundColor: "{colors.moss-soft}"
    textColor: "{colors.moss}"
    rounded: "{rounded.full}"
    padding: "0 8px"
    height: "24px"
  segmented-control:
    backgroundColor: "{colors.surface-sunken}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "4px"
    height: "52px"
  dialog:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.ink}"
    rounded: "{rounded.2xl}"
    padding: "24px"
---

# Design System: Vif

## Overview

**Creative North Star: "Service Clair"**

Vif is used in a loud, hurried dining room, by people standing under warm light and holding a tablet at an angle. Service Clair makes the screen feel like a well-set table: warm bone paper, warm-black ink, hairline rules, one ember accent, and numbers that line up. Surfaces feel printed, not plastic; chrome recedes so the room, the ticket, and the check dominate. The visual world is locked for the MVP and changes only through the governance in §13.

The system refuses the generic admin dashboard, the dark gamer POS, the fintech terminal, the colorful startup toy, and the airport kiosk. Structure comes from 1 px hairlines and tonal surfaces rather than floating cards. State is never color alone: every status pairs a semantic tone with an icon and a label in the active locale. The interface is French-first (`fr-CA`), survives +30% string growth without truncating critical labels, and keeps a next action in every empty, loading, error, offline, and permission state.

**Key Characteristics:**

- Warm bone canvas, warm-black ink, and one ember accent; no pure black or pure white page backgrounds.
- 1 px hairlines and tonal contrast carry structure; shadows are reserved for floating layers and dialogs.
- Geist and Geist Mono are self-hosted; an 11-step scale runs from 11 px to 64 px, with tabular numerals for timers, prices, covers, and percentages.
- 44 px minimum touch targets, 56 px primary targets on host and KDS, and French-first copy that fits without truncation.
- Three themes: light, Soir dark, and dark-only Pass for KDS; theme choice never flashes on first paint.
- Calm, purposeful motion: opacity and transform only, 120–320 ms, replaced by a 120 ms opacity crossfade under reduced motion.
- Browser surfaces — selection, caret, scrollbars, focus rings, underlines, and tabular figures — come from tokens, never browser defaults.

## Colors

Service Clair pairs a warm neutral paper scale with one ember accent. Moss, amber, indigo, violet, red, and stone are functional state colors only; light, Soir dark, and Pass themes share the same semantic roles.

### Primary

- **Ember** (`accent`, `accent-hover`, `accent-press`, `accent-soft`, `accent-ink`): the only brand accent. Fills the single primary action per view region, live and active emphasis, and focus rings. `accent-soft` tints selected rows with `ink` text; `accent-hover` is the text-safe ember on `accent-soft`.

### Secondary

- **Moss** (`moss`, `moss-soft`): success, available, paid, online, and positive deltas.
- **Amber** (`amber`, `amber-soft`): warnings, aging tickets, allergens, and ordering.
- **Indigo** (`indigo`, `indigo-soft`): reserved and informational states.
- **Violet** (`violet`, `violet-soft`): coursed and special service states.
- **Red** (`red`, `red-soft`): danger, blocked, conflicts, declines, and errors.
- **Stone** (`stone`, `stone-soft`): dirty, neutral, offline, and quiet states.

### Neutral

- **Paper** (`canvas`, `canvas-deep`, `surface`, `surface-raised`, `surface-sunken`): page, recessed, panel, popover, and input grounds. Pure `#000` and `#FFF` page grounds are forbidden.
- **Ink** (`ink`, `ink-2`, `ink-3`, `ink-inverse`): primary text, secondary text, disabled/decorative only, and text on dark fills.
- **Hairlines** (`line`, `line-strong`): dividers, card borders, input borders, and selected outlines.
- **Scrim**: modal overlays only; dark and light themes define their own opacity.

### Named Rules

**The One Ember Rule.** Ember marks the one primary action or live emphasis in a region; everything else is neutral or functional state. A screen never introduces a second brand accent.

**The Ink Floor Rule.** Placeholders, group labels, helper text, metadata, and essential 13–15 px labels use `ink-2` (≥ 4.5:1 on canvas, surface, and sunken grounds). `ink-3` is reserved for disabled or decorative elements and large non-essential text.

**The Calm Signal Rule.** Functional color never travels alone. Every status, table state, sync state, and payment state pairs its tone with an icon and a label in the active locale.

## Typography

**Display / Body / Label Fonts:** Geist variable (self-hosted woff2, latin and latin-ext, with metric-adjusted fallback), paired with Geist Mono for codes, shortcuts, and MFA digits. Geist gives the interface a precise, contemporary, quietly warm voice without the editorial-serif costume common to hospitality brands.

### Hierarchy

- **Display** (600, 64/64 px, -0.03em): public display and the auth lockup only; never an in-app page title.
- **Headline** (600, 28/34 px, -0.02em): KPI values, host party names, and payment amounts (up to 48 px in payment flows).
- **Title** (600, 22/30 px, -0.01em): page titles, section headers, and KDS table numbers (32 px in tickets).
- **Body** (400, 15/24 px, 0 tracking, 65–75ch measure): default UI body, forms, and tables. Dense web tables may use 13 px; tablet and iPhone body never drops below 15 px.
- **Label** (500, 12/16 px, +0.01em): metadata, timers, chart ticks, and helper text. The 11 px `2xs` step is reserved for compact overlines, table-state labels, and dense metadata.
- **Mono** (500, 13/20 px): codes, keyboard shortcuts, MFA digits, and other literal strings — never body copy as a technical costume.

### Named Rules

**The Tabular Service Rule.** Every timer, price, cover count, percentage, and duration uses tabular, slashed-zero numerals so digits do not shift while service moves.

**The French-First Fit Rule.** French is written by a human, laid out first, and tested at +30% string length. Critical labels wrap or reflow; they are never truncated.

**The Quiet Heading Rule.** Headings balance their lines and stay within the 11-step scale; tracking never drops below -0.04em. Kickers or eyebrows above headings are not used.

## Layout

The 4 pt grid governs every spacing value. Manager web uses a 56 px topbar, a 240 px sidebar (64 px icon rail at 1024–1279 px, drawer below 1024 px), a sticky 64 px page header, and content up to 1440 px with a 12-column grid, 24 px gutter, and 32 px page padding. Host iPad starts at 1194×834 landscape with a 64 px topbar, 72 px room ribbon, 280 px left rail, fluid floor canvas, 320 px context rail, and a 72 px bottom action bar only when something is selected. Server iPhone is designed at 390×844 first. KDS uses a 56 px header, a 3/2/1-column ticket grid at 1194/1024/744 px, and a 64 px all-day bar.

Breakpoints are `sm` 390, `md` 744, `lg` 1024, `xl` 1194, `2xl` 1366, with manager desktop targeted at 1280–1920. Density is per surface: comfortable (56 px rows, 15 px body, 16 px padding) for host, server, and public; compact (44 px rows, 13 px body, 12 px padding) for manager tables and reports; pass (22 px items, 16 px padding) for KDS. The same spacing rhythm applies throughout, with more space above a heading than below it.

### Named Rules

**The Room-First Rule.** The floor plan, ticket, or check owns the remaining space; navigation, toolbars, and rails collapse before content shrinks. Quiet chrome is the default.

**The 44-Point Rule.** Every touch target is at least 44×44 pt with 8 px separation; host and KDS primary targets are 56 px. Keyboard paths, visible focus, and logical focus order are mandatory on web.

## Elevation & Depth

Depth is tonal first. Recessed areas step down to `canvas-deep` or `surface-sunken`, panels step up to `surface`, and popovers step up to `surface-raised`; a 1 px hairline separates each layer. Content surfaces — cards, panels, tables, tickets — have no shadow at rest. Elevation appears only when a layer floats above the page or receives focus.

**Shadow Vocabulary**

- `elev-0` (`none` + 1 px `line`): cards, panels, tickets, and non-floating surfaces.
- `elev-1` (`0 1px 2px rgba(25,23,17,.06)`): sticky headers and segmented thumbs.
- `elev-2` (`0 8px 24px -12px rgba(25,23,17,.24), 0 1px 2px rgba(25,23,17,.06)`): popovers, floating bars, and toasts.
- `elev-3` (`0 24px 64px -24px rgba(25,23,17,.32), 0 1px 2px rgba(25,23,17,.06)`): dialogs and the command palette.
- `focus` (`0 0 0 2px var(--surface), 0 0 0 4px var(--accent)`): keyboard focus ring; `focus-ink` swaps the outer ring to `ink` on accent fills.

In dark and Pass themes, shadows use deeper black with softer spread and rely more on `line-strong` for separation. Hovering an interactive card or table tile uses `line-strong` and `surface-raised`, not a new shadow.

### Named Rules

**The Hairline Rule.** If a content surface casts a shadow, it is an overlay, not a card. Cards do not float, and cards never nest inside cards.

## Shapes

Corners are soft rectangles with precise hairlines: 4 px for badges, tags, and checkboxes; 8 px for chips and segmented thumbs; 10 px for buttons, inputs, and segmented tracks; 14 px for cards, table tiles, and tickets; 18 px for sheets; 24 px for dialogs and the command palette; full radius only for avatars, state dots, count badges, and status pills. Nested radii follow outer minus padding, never below 8 px. Circles and pills are never used as a default container shape.

State on a tile, ticket, card, or banner is expressed through the complete boundary: a full 1 px state-toned border, a tonal fill, and a leading icon with label. A colored strip down one side of a rounded box is never used.

### Named Rules

**The No One-Sided Rail Rule.** Never draw state as a colored bar, inset shadow, or pseudo-element down one side of a rounded tile, card, banner, or ticket. Use a full border, tint, leading icon, and label so state reads from every angle and survives high contrast and color-blind viewing.

## Components

Components are built in `packages/ui` for web, composed from shared tokens on tablet, and specified screen by screen in §7 and §9. Every control ships default, hover, focus-visible, active, disabled, loading where relevant, error where relevant, and empty states.

**Buttons and IconButton.** Primary fills `accent` with `accent-ink`; secondary uses `surface` with a `line-strong` hairline; ghost is transparent; danger fills `red`; link uses underlined ember text. Sizes step 36/44/52/56 px with 12–24 px horizontal padding. Press scales to 0.98, loading swaps the leading icon for a spinner without changing width, and one primary action appears per view region. IconButton is at least 44×44 px (56 px for host/KDS primary controls), requires an accessible label, reveals a tooltip after 400 ms on web, and uses `accent-soft` with an accent icon when active.

**Inputs, Select, and Combobox.** Labels sit above controls; placeholders are examples, never labels, and use `ink-2` for ≥ 4.5:1 contrast. Controls sit on `surface-sunken` with a `line` hairline and 10 px radius, rise to `line-strong` on hover, and show a 2 px ember ring on focus. Errors pair a `red` border with a `circle-alert` icon and a 13 px message linked through `aria-describedby`; errors appear on blur or submit, never on the first keystroke. Select and Combobox share the trigger anatomy; group labels use `ink-2`, options highlight with `surface-sunken`, and the selected option shows a check.

**Tabs and SegmentedControl.** Underline tabs use a 2 px ember underline for page navigation; pill tabs and segmented controls use a `surface-sunken` track with a `surface-raised` thumb plus `elev-1` for in-panel filters. Segmented controls use equal-width segments with 44 px minimum height at default and large sizes, wrap labels onto a second line instead of truncating, and move selection with arrow keys. Tabs and segmented items keep visible focus and support arrow, Home, and End keys.

**Badges, Avatars, and Status.** Status badges pair a functional soft tone, a 14 px icon, and text at 24 px height (28 px on iPad), with full-radius pills. Allergen badges use `amber-soft` and a `triangle-alert` icon; tags use `surface-sunken` with `ink-2`; count badges are 20 px circles with tabular numerals. Avatars use deterministic initials from a fixed six-tone neutral palette, never photos; staff role rings use a semantic tone. SyncPill and StatusDot always keep a text label in the accessibility tree, even when the visual label is hidden; syncing pulses opacity for 1.2 s and stops under reduced motion.

**Card and KPI Stat.** Cards use `surface`, a 1 px `line` border, 14 px radius, and 20–24 px padding, with no shadow at rest; interactive cards lift tonally to `surface-raised` with a `line-strong` border and never gain elevation. KPI Stat shows a `text-xs` label in `ink-2`, a 28 px tabular value, an arrowed signed delta in moss, red, or stone, an unambiguous comparison line, and makes the whole card a drill-down target when clickable. It carries no sparkline; real trends use the chart primitives with axes, labels, and a table view.

**Overlays and Toast.** Popovers use `surface-raised`, 14 px radius, `elev-2`, and a 120 ms fade plus 4 px rise. Sheets rise from the bottom or slide from the right with a 36×4 px grabber, 56 px header, sticky footer, and safe-area padding. Dialogs center at 480 or 560 px with 24 px radius and `elev-3`; destructive dialogs state the consequence, put cancel before the destructive action, and require a manager PIN or TOTP when policy demands. Toast sits bottom-center on web and top on iPad, max 420 px wide, with success/error/offline icons; errors never auto-dismiss, at most three stack visibly, and every close target is 44×44 px.

**Command Palette and Data Table.** The command palette opens at 560 px wide near 15 vh, groups Actions, Navigation, Guests, and Menu items, remembers recent commands, runs with Enter, and keeps locked actions visible with a lock icon and label rather than hiding them. DataTable uses a sticky 40 px header, 44/52 px rows, right-aligned tabular numerics, sortable header buttons, a 44 px selection hit area, a bulk-action bar, a column/density popover, cursor-based “Afficher plus” pagination, in-body empty and loading states, and full keyboard row navigation. Manager global search opens the same command surface for page navigation.

**Empty, Loading, and Error States.** EmptyState centers a 64 px tonal circle with a 28 px icon — Lucide on web/KDS, outlined Ionicons on tablet until RN parity (48 px when compact), an 18 px title, a short body, one primary action, and at most one secondary action. Skeletons match the final layout with `surface-sunken` blocks and a transform-only shimmer that becomes static under reduced motion. Toasts and alerts pair icons with plain-language French recovery copy; errors explain what happened and what to do next, never blame the user, and never auto-retry payments.

**Service Signature Components.** TableTile, RoomRibbon, GuestHeader, CheckSummary, TipSelector, PaymentStatus, and TicketCard are the product-specific objects of Service Clair, specified in §7.15–§7.25. They are drawn as objects rather than forms: table labels stay visible, cover dots cap at eight, timers and money stay tabular, allergies keep an amber icon banner, tip presets have no default, and KDS tickets use 22 px items, 32 px table numbers, an unmissable allergen banner, and a 56 px bump target. State tints, borders, and labels come from §4.4 and the theme tokens.

### Named Rules

**The No Dead-End Rule.** Every empty, loading, error, offline, and permission state offers a next action or an honest explanation of why none exists now. A control that looks interactive always works.

**The Earned-Ink Rule.** No decorative sparklines, fake load bars, placeholder charts, or ornament masquerading as data. Every pixel of data visualization is backed by real values, labeled, and paired with a table view where it carries meaning.

## Do's and Don'ts

### Do:

- **Do** use only `packages/tokens` CSS variables or Tailwind token utilities; add a reviewed token or component here before introducing a new visual value.
- **Do** keep one ember primary action per view region, labelled with a French verb in sentence case.
- **Do** pair every state tone with an icon and label, and set timers, prices, covers, percentages, and durations in tabular numerals.
- **Do** use `ink-2` for placeholders, group labels, helper text, and metadata, and verify ≥ 4.5:1 body and placeholder contrast in every theme.
- **Do** let content surfaces rest on hairlines and tonal contrast, reserving `elev-2` and `elev-3` for floating layers and dialogs.
- **Do** preserve 44×44 pt targets, visible keyboard focus, logical DOM order, French-first copy that survives +30% growth, and a next action in every empty, loading, error, offline, and permission state.
- **Do** style selection, caret, scrollbars, focus rings, underlines, and balanced headings from tokens, and honor reduced motion with a 120 ms opacity crossfade.
- **Do** express tile, ticket, and banner state with a full state-toned border, tint, leading icon, and label.

### Don't:

- **Don't** use pure black or white page backgrounds, a second brand accent, decorative gradients, glass, blur for decoration, or stock imagery.
- **Don't** truncate critical labels, use emoji or Unicode glyphs as icons, use system display faces, or set body copy in all caps.
- **Don't** put shadows on content cards, nest cards inside cards, or draw a colored bar down one side of a rounded tile, card, banner, or ticket.
- **Don't** use `ink-3` for essential text, placeholders, metadata, or helper copy.
- **Don't** ship decorative sparklines, fake progress or load bars, or charts without axes, labels, and an accessible table view.
- **Don't** use AI theater, chat bubbles in the service path, or legal-bill styling; confirm destructive actions and never auto-retry payments.
- **Don't** use decorative or auto-playing motion, bounce, parallax, confetti, flashing, or layout-property animation.
- **Don't** hard-code colors, ad-hoc font sizes, pixel shadows, or literal copy in shell JSX; add a token, component, or catalog key first.

---

# Vif — Design System & Interface Specification

> **Design language:** _Service Clair_ — warm paper, sharp ink, one ember accent, hairline structure.
> **Status:** Locked for MVP. Amended 2026-12-19 with the Impeccable canonical overview above and the craft-floor rules in this contract; changes require a decision-log entry in `PLAN.md`.
> **Applies to:** manager web, host iPad, server iPhone/iPad, KDS, public booking, QR menu, transactional email/SMS.
> **Implementation owner:** `STEP-003` (tokens + primitives), `STEP-004` (shells), then every UI step.

This file is a contract, not inspiration. If a screen cannot be built from the tokens and components defined here, the screen is wrong — or this file gets a reviewed amendment first. The canonical sections above are the machine-readable summary; sections 0–14 below remain the detailed implementation contract and keep their stable section numbers for cross-references across `PLAN.md`, `README.md`, and the codebase.

---

## 0. How this file is used

1. Read this file before any UI step.
2. Build only with tokens from §4 and components from §7.
3. Every screen must pass the screen checklist in §8.12 and the design QA in §12.
4. No hex values, pixel shadows, or ad-hoc font sizes inside components. Tokens only.
5. When a new pattern is genuinely needed, add it here first, then implement it.

**Related files:** `PLAN.md` (scope, steps), `docs/maison-orme.md` (pilot content), `docs/acceptance-tests.md` (behavioral tests).

---

## 1. Design thesis

Vif is used in a loud room, in a hurry, by people wearing aprons, standing under warm light, holding a tablet at an angle. The interface must feel like a well-set table: quiet, precise, warm, and obviously cared for.

**Service Clair** is built on four ideas:

| Idea                          | Expression                                                                                     |
| ----------------------------- | ---------------------------------------------------------------------------------------------- |
| **Paper, not glass**          | Warm bone canvas, ink typography, hairline rules. Surfaces feel printed, not plastic.          |
| **One ember**                 | A single saturated accent marks action and life. Everything else is neutral or functional.     |
| **The room is the interface** | Floor plan, tickets, and checks are drawn as objects, not forms. State is visible at a glance. |
| **Quiet chrome**              | Navigation, toolbars, and status recede. Content and timing dominate.                          |

**What it must never feel like:** a generic admin dashboard, a dark gamer POS, a fintech terminal, a colorful startup toy, or an airport kiosk.

**Reference quality bar:** Linear's restraint, Apple's typographic confidence, a Michelin-starred menu's calm, a Swiss train timetable's legibility.

---

## 2. Brand personality

| Attribute | Yes                                          | No                              |
| --------- | -------------------------------------------- | ------------------------------- |
| Tone      | Calm, precise, hospitable                    | Chatty, cute, corporate         |
| Voice     | Short verbs, French-first                    | Exclamation marks, jargon       |
| Color     | Warm neutrals + ember                        | Rainbow dashboards              |
| Shape     | Soft rectangles, precise hairlines           | Pills everywhere, heavy shadows |
| Motion    | Purposeful, under 240 ms                     | Bounce, parallax, confetti      |
| Density   | Comfortable by default, compact for managers | Cramped tables, tiny text       |
| Images    | Venue photography only, or none              | Stock photos, 3D blobs, emoji   |

**Brand words:** clair, vif, précis, chaleureux, rapide.
**Product name:** Vif. **Tagline (FR):** _Le service, en clair._ **Tagline (EN):** _Service, made clear._

---

## 3. Non-negotiable design laws

1. **Warm neutrals only.** No pure `#000` or `#FFF` as a page background. Canvas is bone; ink is warm black.
2. **One accent.** Ember is the only brand color. Functional colors (moss, amber, indigo, violet, red, stone) are reserved for state and data.
3. **Hairlines, not boxes.** Structure comes from 1 px lines and tonal surfaces. Cards do not float on shadows.
4. **Numbers are tabular.** Every timer, price, cover count, and percentage uses `font-variant-numeric: tabular-nums`.
5. **State is never color alone.** Every status has an icon and a French label.
6. **44 pt minimum.** Every touch target is at least 44×44 pt; host and KDS primary targets are 56 pt.
7. **French first.** `fr-CA` is the default locale. Layouts must survive +30% string length without truncating critical labels.
8. **No dead ends.** Every empty, loading, error, offline, and permission state has a next action.
9. **Motion explains, never entertains.** Animate opacity and transform only. Respect reduced motion.
10. **No legal bill styling.** Vif never renders a document that looks like a Quebec fiscal bill. Payment confirmations are clearly marked _non-fiscal_ and point to the certified POS.
11. **No AI theater.** Predictions show a range, a reason, and an override. No chat bubbles in the service path.
12. **Dark mode is a first-class theme.** KDS is dark-only. Host and server can switch; manager web defaults to system.
13. **No stock imagery.** Public pages use venue-supplied photography or typography. Never generic food photos.
14. **No emoji in product UI.** Icons only.
15. **Every destructive action is confirmed or undoable within 5 seconds.**
16. **No one-sided state rails.** Rounded tiles, cards, banners, and tickets express state with a full state-toned border, tint, leading icon, and label — never a colored bar down one side.
17. **Browser surfaces belong to the theme.** Selection, caret, scrollbars, focus rings, underlines, and tabular numerals come from tokens, never browser defaults.
18. **Charts earn their ink.** No decorative sparklines, fake load bars, or placeholder charts. Data visualization uses real values, labels, and a table view.

---

## 4. Design tokens

Tokens are the only source of visual truth. Names are stable; values may evolve with review.

### 4.1 Color — light theme (default: host, server, manager day)

| Token              | Value     | Use                                                   |
| ------------------ | --------- | ----------------------------------------------------- |
| `--canvas`         | `#F4F1EA` | App background                                        |
| `--canvas-deep`    | `#EBE6DB` | Recessed areas, canvas behind floor plan              |
| `--surface`        | `#FCFAF5` | Panels, cards, sheets                                 |
| `--surface-raised` | `#FFFFFF` | Popovers, dialogs, hovered rows                       |
| `--surface-sunken` | `#EDE8DE` | Inputs, wells, segmented track                        |
| `--ink`            | `#191711` | Primary text, icons                                   |
| `--ink-2`          | `#5C564A` | Secondary text, metadata                              |
| `--ink-3`          | `#8C8577` | Disabled, decorative only — never essential body text |
| `--ink-inverse`    | `#FBF8F1` | Text on ink/accent fills                              |
| `--line`           | `#E3DDD0` | Hairline borders, dividers                            |
| `--line-strong`    | `#CFC7B6` | Input borders, selected outlines                      |
| `--accent`         | `#C9431B` | Primary action, live/active emphasis                  |
| `--accent-hover`   | `#A83512` | Hover                                                 |
| `--accent-press`   | `#8E2B0D` | Pressed                                               |
| `--accent-soft`    | `#F7E3DA` | Accent tint backgrounds, selected rows                |
| `--accent-ink`     | `#FFFFFF` | Text on accent                                        |
| `--moss`           | `#2E6B4F` | Success, available, paid                              |
| `--moss-soft`      | `#E2EFE7` | Success tint                                          |
| `--amber`          | `#9A5B00` | Warning, aging, ordering                              |
| `--amber-soft`     | `#F7EBD5` | Warning tint                                          |
| `--indigo`         | `#3346A8` | Reserved, informational                               |
| `--indigo-soft`    | `#E6E9F8` | Info tint                                             |
| `--violet`         | `#6B3FA0` | Coursed, special states                               |
| `--violet-soft`    | `#EFE7F7` | Violet tint                                           |
| `--red`            | `#B3261E` | Danger, blocked, overdue                              |
| `--red-soft`       | `#F8E3E0` | Danger tint                                           |
| `--stone`          | `#6E6759` | Dirty, cleaning, neutral state                        |
| `--stone-soft`     | `#ECE8DF` | Stone tint                                            |

**Contrast rules**

- `--ink` on `--canvas` / `--surface`: ≥ 13:1.
- `--ink-2` on `--canvas`: ≥ 6:1.
- `--ink-3` only for disabled/decorative elements or non-essential text ≥ 18 px; never for essential 13–15 px labels, metadata, helper text, group labels, or placeholders.
- Placeholders, group labels, metadata, and helper text use `--ink-2`: ≥ 4.5:1 on `canvas`, `surface`, and `surface-sunken` in both light and dark themes.
- White text on `--accent`: ≥ 4.5:1 (validated at `#C9431B`). Text-safe ember on `--accent-soft` is `--accent-hover` (≥ 4.5:1); raw `--accent` on `--accent-soft` is reserved for icons and graphics (≥ 3:1).
- Focus ring: 2 px `--accent` + 2 px offset, or 2 px `--ink` on accent fills.

### 4.2 Color — dark theme ("Soir": server after 8 pm, manager dark, optional host)

| Token              | Value     | Use                             |
| ------------------ | --------- | ------------------------------- |
| `--canvas`         | `#0F0E0B` | App background                  |
| `--canvas-deep`    | `#090806` | Recessed                        |
| `--surface`        | `#171511` | Panels                          |
| `--surface-raised` | `#1F1C17` | Popovers, dialogs               |
| `--surface-sunken` | `#0B0A08` | Inputs, wells                   |
| `--ink`            | `#F3EEE2` | Primary text                    |
| `--ink-2`          | `#BDB5A5` | Secondary                       |
| `--ink-3`          | `#837C6E` | Disabled/decorative             |
| `--ink-inverse`    | `#141109` | Text on bright fills            |
| `--line`           | `#2A2620` | Hairlines                       |
| `--line-strong`    | `#3B362D` | Input borders                   |
| `--accent`         | `#FF6A3D` | Primary action, live            |
| `--accent-hover`   | `#FF815C` | Hover                           |
| `--accent-press`   | `#E5542A` | Pressed                         |
| `--accent-soft`    | `#2A1812` | Tint                            |
| `--accent-ink`     | `#1A0B05` | Text on accent (dark-on-bright) |
| `--moss`           | `#7FB894` | Success                         |
| `--moss-soft`      | `#16241C` | Tint                            |
| `--amber`          | `#E0A33E` | Warning                         |
| `--amber-soft`     | `#2A2113` | Tint                            |
| `--indigo`         | `#8E9BEA` | Info                            |
| `--indigo-soft`    | `#181B2C` | Tint                            |
| `--violet`         | `#B493E0` | Special                         |
| `--violet-soft`    | `#221A2C` | Tint                            |
| `--red`            | `#FF6B5E` | Danger                          |
| `--red-soft`       | `#2C1512` | Tint                            |
| `--stone`          | `#A79F8F` | Neutral state                   |
| `--stone-soft`     | `#211E18` | Tint                            |

### 4.3 Color — KDS "Pass" theme (dark only)

| Token                 | Value     | Use                   |
| --------------------- | --------- | --------------------- |
| `--pass-bg`           | `#0A0A09` | Canvas                |
| `--pass-surface`      | `#131311` | Ticket                |
| `--pass-raised`       | `#1A1A17` | Ticket hover/selected |
| `--pass-line`         | `#2A2A25` | Ticket border         |
| `--pass-ink`          | `#F5F2E9` | Primary               |
| `--pass-ink-2`        | `#A8A296` | Secondary             |
| `--pass-fresh`        | `#3E4A3F` | Ticket rest border, < 8 min |
| `--pass-warning`      | `#E0A33E` | Ticket border + age label, 8–14 min |
| `--pass-critical`     | `#FF5C4D` | Ticket border + age label, ≥ 15 min |
| `--pass-allergen-bg`  | `#FFE08A` | Allergen banner       |
| `--pass-allergen-ink` | `#3A2A00` | Allergen text         |
| `--pass-bump`         | `#2E6B4F` | Bump action           |

### 4.4 Table state mapping

Color is never the only signal. Each state has: rail color, icon, French label, English label.

| State       | Token  | Icon (Lucide)    | FR            | EN        |
| ----------- | ------ | ---------------- | ------------- | --------- |
| `available` | moss   | `circle-check`   | Libre         | Available |
| `reserved`  | indigo | `calendar-check` | Réservée      | Reserved  |
| `seated`    | accent | `users`          | Installée     | Seated    |
| `ordering`  | amber  | `notebook-pen`   | Commande      | Ordering  |
| `coursed`   | violet | `utensils`       | En service    | Coursed   |
| `bill`      | amber  | `receipt`        | Addition      | Bill      |
| `paid`      | moss   | `badge-check`    | Payée         | Paid      |
| `dirty`     | stone  | `sparkles`       | À débarrasser | Dirty     |
| `cleaning`  | stone  | `spray-can`      | Nettoyage     | Cleaning  |
| `blocked`   | red    | `ban`            | Bloquée       | Blocked   |

**Tile treatment:** full 1.5 px state-toned border and 6% state-tint background; state label in `text-2xs`; icon 14 px. Never draw a colored rail down one side. Seated/ordering/coursed tiles use a live timer. `paid` tiles fade to 60% after 60 seconds. `blocked` uses a 45° hatch pattern at 6% opacity inside the full border.

### 4.5 Typography

**Families**

```css
--font-sans: "Geist", "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
--font-mono: "Geist Mono", "SFMono-Regular", Consolas, monospace;
```

- Self-host Geist variable (woff2), latin + latin-ext for French accents.
- No serif, no display script, no all-caps body.
- Fallback must not shift layout: `size-adjust` on fallback face.

**Scale** (px / line-height / tracking)

| Token       | Size | Line | Tracking | Weight | Use                                        |
| ----------- | ---: | ---: | -------: | -----: | ------------------------------------------ |
| `text-2xs`  |   11 |   16 |   0.02em |    500 | Table state labels, overlines, chart ticks |
| `text-xs`   |   12 |   16 |   0.01em |    500 | Metadata, timers in tiles, helper text     |
| `text-sm`   |   13 |   20 |        0 |    500 | Dense tables, secondary buttons            |
| `text-base` |   15 |   24 |        0 |    400 | Default UI body                            |
| `text-md`   |   16 |   24 |        0 |    500 | Inputs, list titles                        |
| `text-lg`   |   18 |   26 |  -0.01em |    500 | Section titles, sheet headers              |
| `text-xl`   |   22 |   30 |  -0.01em |    600 | Page titles                                |
| `text-2xl`  |   28 |   34 |  -0.02em |    600 | KPI values, host party names               |
| `text-3xl`  |   36 |   40 |  -0.02em |    600 | Check total, KDS table number              |
| `text-4xl`  |   48 |   52 |  -0.03em |    600 | Public hero, payment amount                |
| `text-5xl`  |   64 |   64 |  -0.03em |    600 | Public display only                        |

**Rules**

- Body never below 13 px on web, 15 px on iPad/iPhone.
- KDS item text 22 px; modifiers 18 px; table number 32 px.
- Numbers: `font-variant-numeric: tabular-nums slashed-zero` for timers, prices, counts.
- Money format: `Intl.NumberFormat('fr-CA', { style:'currency', currency:'CAD' })` → `24,00 $`.
- Negative money uses a true minus sign `−`, not hyphen.
- French typography: narrow no-break space before `: ; ! ?`, inside guillemets `« … »`, and before `%`. Enforced by i18n formatters, not manual strings.
- No text truncation on critical labels. Use two-line wrap + `line-clamp` only on descriptions.

### 4.6 Spacing and sizing

4 pt grid.

| Token      |  px |
| ---------- | --: |
| `space-0`  |   0 |
| `space-1`  |   2 |
| `space-2`  |   4 |
| `space-3`  |   6 |
| `space-4`  |   8 |
| `space-5`  |  12 |
| `space-6`  |  16 |
| `space-7`  |  20 |
| `space-8`  |  24 |
| `space-9`  |  32 |
| `space-10` |  40 |
| `space-11` |  48 |
| `space-12` |  64 |
| `space-13` |  80 |

**Control heights:** `sm` 36, `md` 44, `lg` 52, `xl` 56 (host/KDS primary).
**Touch targets:** minimum 44×44; icon-only 44×44; KDS bump 56+.

### 4.7 Radius

| Token         |  px | Use                                |
| ------------- | --: | ---------------------------------- |
| `radius-xs`   |   4 | Badges, tags                       |
| `radius-sm`   |   8 | Chips, small inputs                |
| `radius-md`   |  10 | Buttons, inputs, segmented control |
| `radius-lg`   |  14 | Cards, table tiles, tickets        |
| `radius-xl`   |  18 | Sheets, panels                     |
| `radius-2xl`  |  24 | Dialogs, command palette           |
| `radius-full` | 999 | Avatars, dots, pills               |

No mixed radii inside one component. Nested radius = outer − padding (min 8).

### 4.8 Elevation

| Token    | Value                                                                | Use                             |
| -------- | -------------------------------------------------------------------- | ------------------------------- |
| `elev-0` | `none` + 1 px `--line`                                               | Cards, panels, tickets          |
| `elev-1` | `0 1px 2px rgba(25,23,17,.06)`                                       | Sticky headers, segmented thumb |
| `elev-2` | `0 8px 24px -12px rgba(25,23,17,.24), 0 1px 2px rgba(25,23,17,.06)`  | Popovers, floating bars, toasts |
| `elev-3` | `0 24px 64px -24px rgba(25,23,17,.32), 0 1px 2px rgba(25,23,17,.06)` | Dialogs, command palette        |
| `focus`  | `0 0 0 2px var(--surface), 0 0 0 4px var(--accent)`                  | Keyboard focus                  |

Dark theme shadows use `rgba(0,0,0,.6)` and rely more on `--line-strong`.

**Rule:** if a card has a shadow, it is an overlay, not a card. Content surfaces use hairline + tonal contrast.

### 4.9 Motion

| Token            | Value                                        | Use                                |
| ---------------- | -------------------------------------------- | ---------------------------------- |
| `motion-instant` | 0 ms                                         | State color changes during service |
| `motion-fast`    | 120 ms                                       | Hover, press, check                |
| `motion-base`    | 180 ms                                       | Fade, slide small, toast           |
| `motion-slow`    | 240 ms                                       | Sheet, dialog, panel               |
| `motion-enter`   | 320 ms                                       | Page transition, command palette   |
| `motion-reduced` | 120 ms                                       | Opacity crossfade under reduced motion |
| `ease-standard`  | `cubic-bezier(.2,.8,.2,1)`                   | Default                            |
| `ease-enter`     | `cubic-bezier(0,.7,.2,1)`                    | Entering                           |
| `ease-exit`      | `cubic-bezier(.4,0,1,1)`                     | Exiting                            |
| `spring-sheet`   | `{ damping: 26, stiffness: 320, mass: 0.9 }` | RN bottom sheet                    |

**Rules**

- Animate `opacity` and `transform` only. Never animate `width`, `height`, `top`, `left` (use FLIP for layout).
- New KDS ticket: 180 ms slide-in + 1 sound; no flashing.
- Reduced motion: durations collapse to 0.01 ms, movement is replaced with a 120 ms (`motion-reduced`) opacity crossfade for overlays, dialogs, drawers, sheets, popovers, and toasts, looping/decorative motion stops, and indeterminate progress keeps a static partial indicator.
- Haptics (iPad/iPhone): light on seat/transfer, success on payment, warning on 86, error on failed send.
- No confetti, no bounce on data, no looping animation except a 1.2 s pulse on the sync dot while syncing (respect reduced motion).

### 4.10 Iconography

- **Library:** Lucide, tree-shaken on web and KDS. Tablet uses Expo Ionicons through `@expo/vector-icons` until React Native primitive parity lands; icon size, weight, and meaning stay matched to the same set.
- **Stroke:** 1.75 px at 24 px; 1.5 px at 20 px (Ionicons outlined variants on tablet).
- **Sizes:** 14, 16, 20, 24, 28. No other sizes.
- **Color:** inherits text color. Functional icons use their state token.
- **Filled icons:** only active bottom-tab and selected segmented control.
- **Custom glyphs:** table shapes, chair marks, and the room ribbon are SVG components, not icons.
- **No icon-only destructive actions** without a tooltip/label.

### 4.11 Z-index

| Layer               |   z |
| ------------------- | --: |
| Base                |   0 |
| Sticky header       |  10 |
| Dropdown/popover    |  20 |
| Floating action bar |  30 |
| Sheet               |  40 |
| Dialog              |  50 |
| Command palette     |  60 |
| Toast               |  70 |
| Tooltip             |  80 |

### 4.12 Breakpoints and device targets

| Name  |     Width | Target                |
| ----- | --------: | --------------------- |
| `sm`  |       390 | iPhone 15/16 portrait |
| `md`  |       744 | iPad mini portrait    |
| `lg`  |      1024 | iPad 10.9 portrait    |
| `xl`  |      1194 | iPad Pro 11 landscape |
| `2xl` |      1366 | iPad Pro 13 landscape |
| `web` | 1280–1920 | Manager desktop       |

Host board is designed at **1194×834 landscape** first, then 1024×1366 portrait.
KDS is designed at **1194×834 landscape**, 2–3 columns.
Server is designed at **390×844** first, then iPad split view.

### 4.13 Browser surfaces

Browser defaults do not ship. Base styles in `@vif/config/tailwind.css` bind every surface to the active theme:

| Surface             | Token / rule                                                     |
| ------------------- | ---------------------------------------------------------------- |
| Text selection      | `accent-soft` background with `ink` text                         |
| Caret and accents   | `accent` via `caret-color` and `accent-color`                    |
| Scrollbars          | Thin, `line-strong` thumb on a transparent track                 |
| Focus fallback      | 2 px `accent` outline with 2 px offset for elements without `.vif-focus-ring` |
| Link underlines     | Offset from the text (`text-underline-offset`), never clipping descenders |
| Headings            | Balanced line wrapping (`text-wrap: balance`)                    |
| Numbers             | Tabular, slashed-zero figures for timers, prices, covers, and percentages |

---

## 5. Themes

| Theme   | Default on                                               | Toggle | Notes                    |
| ------- | -------------------------------------------------------- | ------ | ------------------------ |
| `light` | Host iPad, manager web (day), public pages               | Yes    | Warm paper               |
| `dark`  | Server app after 20:00 (scheduled), manager web (system) | Yes    | "Soir"                   |
| `pass`  | KDS                                                      | No     | Dark-only, high contrast |

**Theme rules**

- Theme is a user preference stored server-side; venue can set a default.
- Server app offers "Auto" (light before 20:00, dark after) — default.
- Host app defaults to light but offers dark for evening service.
- KDS ignores theme and always uses `pass`.
- Theme switch must not flash: apply `data-theme` before first paint (SSR cookie / RN AsyncStorage).
- Both light and dark must pass contrast and visual regression.

---

## 6. Layout system

### 6.1 Manager web

```
┌──────────────────────────────────────────────────────────────────┐
│ Topbar 56: breadcrumb · venue switcher · search ⌘K · sync · user │
├──────────┬───────────────────────────────────────────────────────┤
│ Sidebar  │ Page header 64: title · subtitle · actions            │
│ 240/64   ├───────────────────────────────────────────────────────┤
│          │ Content: max 1440, 12-col, 24 gutter, 32 padding      │
│          │                                                       │
└──────────┴───────────────────────────────────────────────────────┘
```

- Sidebar collapses to 64 px icon rail below 1280; drawer below 1024.
- Page header sticky; content scrolls under it with a hairline.
- No cards inside cards. Sections use `surface` panels with 1 px `line`.
- Tables: row height 52 comfortable / 44 compact; header 40; sticky header; zebra none; hover `surface-raised`.
- Command palette `⌘K` / `Ctrl+K` global.

### 6.2 Host iPad (landscape)

```
┌──────────────────────────────────────────────────────────────────────────┐
│ Topbar 64: Vif · service name · date · clock · sync pill · help · user   │
├──────────────────────────────────────────────────────────────────────────┤
│ Room ribbon 72: 17:00 ─────────●──────── 22:00 · covers · pacing       │
├───────────────┬──────────────────────────────────────┬───────────────────┤
│ Left rail 280 │ Floor canvas (fluid)                 │ Right rail 320    │
│ Tabs:         │  Floor tabs · zoom · legend          │ Context panel:    │
│ Réservations  │  Table tiles, sections, joins        │ selected party,   │
│ File d'attente│                                      │ quick actions,    │
│               │                                      │ guest card        │
├───────────────┴──────────────────────────────────────┴───────────────────┤
│ Bottom action bar 72 (only when selection): Seat · Assign · Transfer ·  │
│ Merge · Block · More                                                   │
└──────────────────────────────────────────────────────────────────────────┘
```

- Left rail tabs: **Réservations**, **File d'attente**. Counts as badges.
- Right rail collapses to 0 when nothing is selected; canvas expands.
- Bottom action bar appears with a 180 ms slide; primary action is always right-most and ember.
- Portrait: canvas full width; left rail becomes a bottom sheet; right rail a sheet.

### 6.3 Server iPhone

```
┌─────────────────────────────┐
│ Header 56: table · covers · │
│ timer · sync · back         │
├─────────────────────────────┤
│ Seat strip 56: 1 2 3 4 + ⋯ │
├─────────────────────────────┤
│ Search 44                   │
│ Category chips 40           │
│ Menu list (fluid)           │
│                             │
├─────────────────────────────┤
│ Cart bar 64: 3 items · 84 $ │
│ [ Voir la commande ]        │
└─────────────────────────────┘
│ Tab bar 64: Tables · Menu · Checks │
```

- One primary column. No horizontal scroll except category chips.
- Sticky cart bar always visible when cart non-empty.
- Item detail and modifiers use a full-height sheet, not a modal.

### 6.4 KDS

```
┌──────────────────────────────────────────────────────────────┐
│ Header 56: station · course filter · all-day · sound · time │
├──────────────────────────────────────────────────────────────┤
│ Ticket grid: 3 columns at 1194, 2 at 1024, 1 at 744         │
│ ┌────────────┐ ┌────────────┐ ┌────────────┐                │
│ │ Ticket     │ │ Ticket     │ │ Ticket     │                │
│ │ 22 px items│ │            │ │            │                │
│ └────────────┘ └────────────┘ └────────────┘                │
├──────────────────────────────────────────────────────────────┤
│ All-day bar 64: item counts · late count · connection       │
└──────────────────────────────────────────────────────────────┘
```

- No sidebar, no tabs, no scrolling for new tickets: newest enters at the left, grid reflows.
- Ticket minimum width 280; gap 16; padding 16.
- Expo mode: table-grouped grid with course columns.

### 6.5 Public booking and QR menu

- Max content width 640 for the booking form, 720 for the menu.
- Hero: venue photo (if provided) or typographic lockup on `--canvas` with a thin ember rule.
- French default; `FR | EN` toggle top-right, 44 pt.
- Booking is 3 steps: **Date & party → Time → Details**, with a persistent summary rail on desktop, stacked on mobile.
- No account required. Confirmation shows policy, address, and add-to-calendar.
- QR menu: category jump bar, allergen filter, item sheets, language toggle, no cart in pilot.

### 6.6 Density modes

| Mode        | Where                   | Row height | Body | Padding |
| ----------- | ----------------------- | ---------: | ---: | ------: |
| Comfortable | Host, server, public    |         56 |   15 |      16 |
| Compact     | Manager tables, reports |         44 |   13 |      12 |
| Pass        | KDS                     |          — |   22 |      16 |

Density is per-surface, not user-global, except manager web (user preference).

---

## 7. Components

Every component below lives in `packages/ui` (web) or `apps/tablet/src/components` (RN), with tokens shared from `packages/tokens`. Storybook is the reference implementation. Props marked **required** are contractual.

### 7.1 Button

**Anatomy:** container · optional leading icon · label · optional trailing icon · optional spinner.
**Variants:** `primary` (ember fill), `secondary` (surface + hairline), `ghost` (transparent), `danger` (red fill), `link`.
**Sizes:** `sm` 36, `md` 44, `lg` 52, `xl` 56. Horizontal padding 12/16/20/24.
**States:** rest, hover (darken 8%), press (scale 0.98 + darken 12%), focus (focus ring), disabled (40% opacity, no pointer), loading (spinner replaces leading icon, label stays, width locked).
**Rules**

- One primary button per view region.
- Label is a verb in sentence case: _Installer_, _Envoyer_, _Encaisser_.
- Never icon-only for destructive actions.
- Loading never changes width; min-width 96 for labels that swap.
- iPad: `xl` for the primary action in a bottom bar; `lg` elsewhere.

### 7.2 IconButton

44×44 minimum; 56×56 on host/KDS primary controls. Radius `md`. Tooltip on web after 400 ms; `accessibilityLabel` required on RN. Active state uses `accent-soft` background + `accent` icon.

### 7.3 Input / Field

**Anatomy:** label (13/500) · optional hint · control · optional error · optional counter.
**Control:** height 44 (web 40), `surface-sunken` background, 1 px `line`, radius `md`, padding 12. Focus: `line-strong` + 2 px accent ring. Error: `red` border + 13 px message with `circle-alert` icon.
**Rules**

- Label above, never placeholder-only.
- Placeholder is an example, not a label, and uses `ink-2` for ≥ 4.5:1 contrast in every theme (never `ink-3`).
- Errors appear on blur and on submit, never while typing the first character.
- Numeric fields use `inputMode="numeric"` and tabular numerals.
- French labels wrap; never truncate.

### 7.4 SearchField

Height 44, `search` icon, placeholder _Rechercher un plat, un invité…_, `⌘K` hint on web. Results appear in a popover (max 8) with grouped sections; arrow keys navigate; Enter selects; Esc closes. Debounce 150 ms. Empty result offers _Créer « … »_ when permitted.

### 7.5 Select / Combobox

Trigger matches Input. Menu: `surface-raised`, radius `lg`, elev-2, max height 320, 8 px padding, options 40 px. Group labels use `ink-2`. Selected option shows a check. Combobox filters locally; async search shows a spinner in the field. No native select on iPad.

### 7.6 Stepper (quantity)

44×44 minus/plus buttons, 40 px value in tabular numerals, hairline container, radius `md`. Long-press repeats after 400 ms. Min 1; max 99. Disabled at bounds. Haptic tick on change.

### 7.7 Switch / Checkbox / Radio

- Switch: 52×32 track, 28 px thumb, 180 ms; label to the left on web, right on iPad.
- Checkbox: 20×20, radius 4, 2 px check; 44 pt hit area.
- Radio: 20×20 circle; used only for mutually exclusive lists ≤ 5.
- All have visible focus and disabled states; never use color alone for checked.

### 7.8 SegmentedControl

Track `surface-sunken`, radius `md`, 4 px padding. Segment minimum height is 36 px (`sm`) or 44 px (`md`/`lg`), so the default and large track outer height is 52 px including padding. Selected thumb `surface-raised` + elev-1 + `ink` label; unselected `ink-2`. Equal widths. Labels wrap without truncation rather than clipping. Used for floor tabs, service/date toggles, tip presets, language. Max 4 segments visible; more becomes a Select.

### 7.9 Tabs

Underline style for page-level navigation (web); pill style for in-panel filters (iPad). Active: `ink` label + 2 px accent underline (web) or `surface-raised` pill (iPad). Counts as `text-xs` badges. Keyboard: arrow keys, Home/End.

### 7.10 Badge / Chip

| Type     | Style                                              | Use                         |
| -------- | -------------------------------------------------- | --------------------------- |
| Status   | 6% tint + state text + 14 px icon                  | Table states, sync, payment |
| Allergen | `amber-soft` bg, `amber` text, `triangle-alert` 14 | Guest and item allergens    |
| Tag      | `surface-sunken`, `ink-2`                          | VIP, terrace, birthday      |
| Count    | 20 px circle, `ink` on `surface-sunken`            | Tab and filter counts       |

Height 24 (28 on iPad). Radius `full` for status, `xs` for allergen. Never more than 3 chips in a row; overflow `+2`.

### 7.11 SyncPill

Top-right, always present.

- **Online:** 8 px moss dot + _En ligne_ (text hidden below 1024).
- **Syncing:** amber dot with 1.2 s opacity pulse + _Synchronisation_.
- **Offline:** stone dot + _Hors ligne_ + cloud-off icon.
- **Conflict:** red dot + _Conflit_ + count; tap opens conflict sheet.
  Never a modal. Offline is calm, not alarming. Tapping opens a popover with last sync time, pending count, and _Réessayer_.

### 7.12 Avatar

Initials, 28/32/40. Background derived from a fixed 6-color neutral palette (not random per render). Guest avatars use initials only — no photos in MVP. Staff avatar shows role ring color on host board.

### 7.13 Card / Panel

`surface`, 1 px `line`, radius `lg`, padding 20 (24 on web). No shadow at rest. Interactive cards or KPI drill-downs hover to `surface-raised` with a `line-strong` border and no elevation. Header: title 18/600 + optional action. Cards are for grouped content, not page layout. Max nesting depth 1.

### 7.14 KPI Stat

```
┌─────────────────────────────┐
│ Couverts            ↗ +12 % │  12/500 ink-2
│ 184                         │  28/34 600 tabular
│ vs mardi dernier            │  12/16 ink-2
└─────────────────────────────┘
```

- Label `text-xs` `ink-2`; value `text-2xl`; delta `text-xs` with arrow + moss/red/stone; comparison label explicit (_vs mardi dernier_, never ambiguous).
- Whole card tappable → drill-down.
- No sparkline in Stat. Real trends use the chart primitives (§7.32) with axes, labels, and a table view; a decorative line standing in for data is not shipped.

### 7.15 TableTile

**Sizes** (canvas units, scaled by zoom): S 96×72 (2-top), M 128×96 (4-top), L 160×120 (6–8 top). Minimum on-screen 72×56.
**Anatomy**

```
┌──────────────────────────┐
│ D04               ⏱ 42m │  label 13/600 · timer 12 tabular
│  ●●●●                    │  cover dots 6px, filled = seated
│  Camille · 4             │  server initials + covers
└──────────────────────────┘
```
**States:** all table states in §4.4; state = full 1.5 px state-toned border + 6% state tint + icon + label (no one-sided rail); selected = 2 px accent ring + 4 px offset; hover (web) = `surface-raised` + `line-strong` border, no elevation; conflict = red dashed ring + `triangle-alert`.
**Interactions**

- Tap: select + open context panel (right rail).
- Double-tap: seat/resume (host) or open order (server).
- Long-press: multi-select for merge.
- Drag: edit mode only; service mode disabled.
- Timer: starts at session open; turns amber at 80% of target, red at 100%.
  **Rules**
- Label always visible; never truncated.
- Cover dots max 8, then `8+`.
- Never use color as the only state signal.
- Disabled/blocked tiles are still tappable to explain why.

### 7.16 RoomRibbon

Horizontal 72 px band under the host topbar.

- Time axis from open − 30 min to close + 30 min.
- Now marker: 2 px ember line with a 8 px dot.
- Reservation blocks: 8 px tall rounded bars, width proportional to party duration, colored by section, with a 1 px gap; clusters collapse to `+6`.
- Pacing strip beneath: 12 px heat cells per 15 min, moss → amber → red.
- Tap a block: selects the reservation and opens the right rail.
- Scrolls horizontally with momentum; `now` stays pinned after first scroll.
- Empty state: _Aucune réservation pour ce service._ + _Ajouter_.

### 7.17 PartyRow (reservation / waitlist)

Height 64 (72 on iPad). Left: time or wait (tabular, 18/600), party size with `users` icon, guest name (16/500), tags/allergens. Right: status chip + chevron.

- Waitlist shows quoted range _25–35 min_ and elapsed wait; overdue > quoted max turns amber.
- Reservation shows source icon (web/phone/walk-in/Google) and table if assigned.
- Tap opens detail sheet; swipe left reveals _Installers_ (moss) and _Annuler_ (red) on iPad.
- No-show action lives in the detail sheet, not the row, to prevent accidents.

### 7.18 GuestHeader / GuestCard

GuestHeader appears above an order and in the host right rail:

```
┌──────────────────────────────────────────┐
│ (CT)  Camille Tremblay      ★ VIP  (4)  │
│       3 visites · dernière 12 nov.       │
│ ⚠ Allergie : crustacés · sévère          │
│ Note : « Toujours la table 12. »         │
└──────────────────────────────────────────┘
```

- Allergy banner always `amber-soft` with icon; severe allergy uses a full 1 px `amber` border on the banner (never a one-sided rail).
- VIP uses `star` icon + tag, never gold color alone.
- Notes clamp to 2 lines with _Tout voir_.
- Edit is a ghost icon button, permissioned.

### 7.19 MenuItemCard

Height 88 list row (grid card on iPad 2-col).

- Name FR primary, EN secondary only in bilingual mode (never both by default).
- Price right-aligned, tabular.
- Allergen dots (max 4) + `+n`; 86 state: 45° hatch, 50% opacity, _Épuisé_ badge, disabled add.
- Favorites show a small `star`; recent shows `history`.
- Tap opens item sheet; `+` quick-adds the default configuration to the current seat.
- Sold-out and unavailable states are distinct: 86 (kitchen) vs hidden (menu).

### 7.20 ModifierSheet

Full-height sheet (iPhone) / centered dialog 560 (iPad landscape).

- Header: item name, base price, qty stepper.
- Groups in order: required first, then optional. Group header shows _Requis · 1 au choix_ or _Optionnel · max 2_.
- Options: 48 px rows, checkbox/radio, price delta right (`+ 2,00 $`), allergen icon.
- Validation inline; _Ajouter_ disabled until required groups satisfied.
- Notes field: 2 rows, 120 chars, with quick chips (_Sans oignon_, _Bien cuit_, _Allergie_).
- Footer sticky: total + _Ajouter à la commande_.
- Never more than 2 taps to satisfy a required group.

### 7.21 OrderLine

Height 56. Seat chip (20 px, `1`), qty `×2`, name, modifiers as 13 px `ink-2` lines, price right. Status: `pending` (dashed underline), `sent` (solid), `fired` (amber dot), `bumped` (moss check). Swipe to void (manager only) with confirm. Tap to edit before fire; after fire, edit opens a void/replace flow.

### 7.22 CheckSummary

Right rail or bottom sheet.

- Subtotal, discounts, GST 5%, QST 9.975%, service charge (if any), total. Tips excluded from total until payment.
- Each line 15/400, total 22/600 with a 1 px rule above.
- Split indicator: _3 façons_ chip.
- Actions: _Diviser_, _Appliquer une remise_, _Encaisser_ (primary).
- Never label this a fiscal invoice. Footer microcopy: _La facture officielle est émise par le système certifié._

### 7.23 TipSelector

```
Pourboire
[ 15 % ] [ 18 % ] [ 20 % ] [ Autre ]
Calculé avant taxes · 12,60 $ sur 84,00 $
```

- Presets equal weight, **none preselected** (Quebec neutrality rule).
- `Autre` opens a numeric field with a custom amount and a live percentage.
- Basis label always visible: _Calculé avant taxes_.
- Never highlight a "recommended" option. Never use a default tip.
- Service charge, if configured, appears as its own line and is treated as a tip when mandatory.

### 7.24 PaymentStatus

States: `idle` → `sent` → `waiting` → `approved` / `declined` / `timeout` / `cancelled`.

- `sent`: _Envoyé au terminal_ + terminal name + spinner.
- `waiting`: _En attente du terminal…_ + elapsed + _Annuler_.
- `approved`: moss check, amount, last 4, auth code; _Continuer_.
- `declined`: red, reason in plain language, _Réessayer_ / _Autre méthode_.
- `timeout`: amber, _Vérifier le terminal avant de réessayer_ + _Vérifier le statut_.
- Never auto-retry a payment. Never show a spinner without a cancel path after 10 s.

### 7.25 TicketCard (KDS)

```
┌────────────────────────────────────┐
│ 12         4 couverts      04:12   │  table 32/600 · covers · timer
│ Camille · Entrée                   │  server · course 13 uppercase
│ ────────────────────────────────── │
│  2× Tartare de bœuf                │  22/600
│     sans œuf · allergie œuf        │  18/500 amber
│  1× Huîtres de l'Île               │
│ ────────────────────────────────── │
│  ⚠ Allergie : crustacés            │  allergen banner
│ [        Bumper        ]           │  56 px, moss
└────────────────────────────────────┘
```

- Age state: fresh at rest with `--pass-line` tag; warning at 8 min with full 1 px `--pass-warning` border + amber age label; critical at 15 min with full 1 px `--pass-critical` border + `triangle-alert` icon + red age label. Never a one-sided age rail.
- New ticket: slide in 180 ms, 1 chime; chime muted per device.
- Bump: entire card tappable + explicit 56 px button; 120 ms fade; 5 s undo toast.
- Recall: long-press card or swipe; reopens with audit.
- Allergen banner cannot be dismissed.
- No horizontal scroll; item names wrap to 2 lines.
- Max 12 tickets visible; older tickets collapse into a `+n` stack at the right.

### 7.26 EmptyState

64 px tonal circle with a 28 px Lucide icon, title 18/600, body 15 `ink-2` (max 2 lines), one primary action and one optional secondary. Examples:

- _Aucune réservation ce soir._ / _Ajouter une réservation_ / _Ouvrir la file d'attente_
- _Aucun conflit._ / (no action)
- _Rien à afficher pour cette période._ / _Changer la date_

### 7.27 Skeleton

`surface-sunken` blocks, radius matching final content, 1.4 s shimmer at 40% opacity, reduced motion → static. Never show a spinner where a skeleton can preserve layout. Max 3 skeleton variants per screen.

### 7.28 DataTable

- Sticky header 40, rows 44/52, right-aligned numerics, 1 px row divider.
- Sort: header button with `arrow-up-down`; active shows direction.
- Selection: 20 px checkbox column, bulk bar replaces header.
- Column visibility + density in a `⋯` menu.
- Pagination: _Afficher plus_ (cursor) rather than numbered pages.
- Empty state inside the table body, not outside.
- Keyboard: arrows move row focus, Enter opens, Space selects.

### 7.29 Toast

Bottom-center on web, top on iPad (below status bar), 8 px from safe area. Max width 420. Variants: default, success (moss icon), error (red), offline (stone). 5 s auto-dismiss; errors persist until dismissed. One action max (_Annuler_, _Réessayer_). Close control is at least 44×44 px. Never stack more than 3; collapse to _+2_.

### 7.30 Dialog / Sheet / Popover

| Surface     | Use                                       | Size                        | Motion                    |
| ----------- | ----------------------------------------- | --------------------------- | ------------------------- |
| Popover     | Menus, filters, sync detail               | auto, max 320               | 120 ms fade + 4 px rise   |
| Sheet       | Item detail, party detail, split, payment | 90% height, drag-to-dismiss | 320 ms spring             |
| Dialog      | Destructive confirm, manager approval     | 480/560 wide                | 240 ms scale .98→1 + fade |
| Full-screen | Modifier flow on iPhone, floor editor     | full                        | 320 ms slide              |

- Sheets have a 36×4 grabber, a 56 px header, sticky footer, and safe-area padding.
- Destructive dialogs: title, consequence, reason field (if required), cancel (secondary) left, destructive right.
- Focus trap; Esc closes; return focus to trigger.
- Never nest a dialog inside a sheet.

### 7.31 CommandPalette (web)

`⌘K` / `Ctrl+K`. 560 wide, top 15vh, radius `2xl`, elev-3.

- Input 52, grouped results (Actions, Navigation, Guests, Menu items), max 8 per group.
- Recent commands first; fuzzy match; arrow keys; Enter runs; Esc closes.
- Actions respect permissions and show a lock icon when unavailable.
- Core commands: _Installer une table_, _Ajouter une réservation_, _Créer un invité_, _Marquer 86_, _Ouvrir le rapport du jour_, _Basculer le thème_.

### 7.32 Chart primitives

- Palette: accent + `ink-2` + moss + indigo + violet + stone. Max 6 series; beyond that, group as _Autres_.
- Grid: horizontal hairlines only, 1 px `line`; no vertical grid.
- Axis labels `text-2xs` `ink-2`; no chart junk, no 3D, no gradients.
- Tooltip: `surface-raised`, radius `md`, elev-2, 12/16, tabular values.
- Bars: radius 4 top; gap 2; max width 32.
- Lines: 2 px, no smoothing beyond monotone; dots only on hover.
- Empty: _Pas encore de données_ with the date range.
- Accessibility: every chart has a table view toggle and an `aria-label` summary.
- Color-blind safe: always pair color with pattern or direct labels.

### 7.33 FloorCanvas objects

- **Table:** rounded rect (radius 8) or circle for rounds; 1 px `line-strong`; label centered; chair marks as 8×3 px rounded ticks outside the edge, one per seat, max 12 then `+n`.
- **Section:** dashed 1 px boundary, 8% tint, name label top-left 11/600 uppercase.
- **Join:** 2 px dashed `ink-3` connector with a 16 px `link` glyph at midpoint.
- **Wall/bar:** 6 px `ink` line with rounded caps.
- **Selection:** 2 px accent outline + 8 px handles; multi-select uses a dashed bounding box.
- **Grid:** 8 px dots at 4% ink; snap 8 px; guides appear within 4 px.
- Zoom: 50–200%, _Ajuster_ fits; canvas pans with two fingers; no page scroll.

---

## 8. Patterns and behavior

### 8.1 Optimistic updates

- Mutations that affect the room (seat, transfer, state, 86) apply locally in < 16 ms, then reconcile.
- Show a 2 px ember progress line under the topbar while a mutation is in flight.
- On failure: revert with a 180 ms crossfade + error toast with _Réessayer_.
- Never block the UI on a network round trip during service.

### 8.2 Undo

- Undo window: 5 s for seating, transfer, merge, 86, void (pre-fire), item add.
- Toast: _Table installée · Annuler_.
- After 5 s, actions become audit events and require the normal reversal flow.
- Payments are never undoable via toast; they require refund/void flows.

### 8.3 Destructive confirmation

Required for: void after fire, comp, discount > 20%, close check with balance, delete floor/table, remove staff, refund, data export/delete, re-open closed check.

- Dialog states the object, the consequence, and who will see it.
- Reason required for void/comp/discount/refund; minimum 3 characters; presets available.
- Manager approval uses a 6-digit PIN or TOTP, never a shared password.

### 8.4 Offline behavior

- SyncPill is the only global indicator.
- Offline banner appears once, 40 px, `stone-soft`, dismissible; does not cover content.
- Actions queue locally and show a small `clock` icon until synced.
- Payment and fiscal actions are disabled offline with an explanation; the certified POS handles its own store-and-forward.
- KDS and printers continue via the venue hub.
- On reconnect: _Synchronisation…_ → _En ligne_ with pending count; conflicts open a sheet.

### 8.5 Errors

- Plain language, no codes in the primary message.
- Format: what happened + what to do. _Le terminal n'a pas répondu. Vérifiez l'écran du terminal, puis réessayez._
- Technical detail behind _Détails_ (trace ID, copy button).
- Never blame the user. Never say "invalid input".
- Payment errors always offer a safe next step and never auto-retry.

### 8.6 Permissions

- Hide unavailable actions, but explain locked ones with a lock icon + _Demander à un gérant_.
- Server cannot void after fire, comp, discount, re-open, or change tax settings.
- Host cannot void or discount.
- Kitchen can 86 and bump, not price.
- Manager approval is a modal with PIN, reason, and audit.
- RBAC matrix is authoritative in `docs/acceptance-tests.md`.

### 8.7 Loading

- < 300 ms: no indicator.
- 300 ms–2 s: skeleton matching final layout.
- > 2 s: skeleton + _Ça prend plus de temps que prévu…_ after 5 s.
- Never a full-screen spinner except app boot.
- Boot: centered Vif mark + 1 px progress line, max 3 s, then retry screen.

### 8.8 Search and filters

- Search is local-first, then server; results grouped and ranked.
- Filters appear as chips with counts; active filters always visible; _Tout effacer_.
- Filter state lives in the URL on web (shareable) and in memory on iPad.
- Empty filtered state offers _Effacer les filtres_.

### 8.9 Dates and times

- Venue timezone always; never device timezone for service data.
- Format: `mer. 14 déc.` / `17 h 30` in French; `Wed, Dec 14` / `5:30 pm` in English.
- Relative times: _dans 12 min_, _il y a 3 min_; absolute on tap.
- Service day boundary is configurable (default 04:00), not midnight.

### 8.10 Money and tax

- Integer cents in data; format at the edge.
- Tax lines always shown separately: GST 5%, QST 9.975%.
- Discounts apply before tax; tax recalculated on discounted amount.
- Split checks allocate tax by largest remainder so the sum equals the original to the cent.
- Tips are pre-tax and never included in the taxable base.
- No rounding hacks; display rounding only.

### 8.11 Microcopy rules

| Do                                                         | Don't                     |
| ---------------------------------------------------------- | ------------------------- |
| _Installer_                                                | _Soumettre_               |
| _Envoyer en cuisine_                                       | _Confirmer l'action_      |
| _Aucune table libre pour 4._                               | _Erreur 404_              |
| _Le terminal n'a pas répondu._                             | _Échec de la transaction_ |
| _Calculé avant taxes_                                      | _Tip included_            |
| _La facture officielle est émise par le système certifié._ | _Votre facture_           |

- Sentence case. No exclamation marks. No "please" in every sentence.
- French is written by a human, not machine-translated at runtime.
- English mirrors the French meaning, not word-for-word.

### 8.12 Screen checklist

Every screen must answer yes:

- [ ] Is the primary action obvious in 3 seconds?
- [ ] Does it work at 1024×768 and 390×844?
- [ ] Does it survive +30% French text?
- [ ] Are all states designed: loading, empty, error, offline, permission, success?
- [ ] Are all touch targets ≥ 44 pt?
- [ ] Is color never the only signal?
- [ ] Does it use only tokens and §7 components?
- [ ] Is there a keyboard path on web?
- [ ] Does reduced motion preserve meaning?
- [ ] Is there no legal-bill styling?
- [ ] Is the screen readable at 1.5 m (host) or 2 m (KDS)?

---

## 9. Screen specifications

Each screen below is a build contract. "Acceptance" items are testable and belong in `docs/acceptance-tests.md` under the matching area.

### 9.1 Auth — login, MFA, invite

**Purpose:** get a staff member into service in under 20 seconds.

**Layout:** split screen. Left 56%: venue photograph or a typographic lockup on `canvas` with a 1 px ember rule and the line _Le service, en clair._ Right 44%: form panel, max 400, vertically centered.

**Flow**

1. Email + password → 44 px fields, primary _Se connecter_.
2. MFA (if enabled): 6-digit code, 6 cells, auto-advance, paste supported, 30 s resend.
3. Venue picker if the user belongs to more than one; shows role per venue.
4. Invite acceptance: name, password, locale, MFA setup (optional at pilot).

**States:** invalid credentials (generic message, no account enumeration), locked after 5 attempts for 15 min, expired invite, offline (explain that sign-in requires a connection), loading (button spinner, width locked).

**Acceptance**

- [ ] Form usable at 390 wide.
- [ ] Password manager and paste work.
- [ ] Error announced to screen readers.
- [ ] French default; EN toggle persists.
- [ ] No branding that implies fiscal authority.

### 9.2 Host board

**Purpose:** run the room. See every table, every party, and the next four hours in one glance.

**Layout:** §6.2. Three panes, bottom action bar, room ribbon.

**Topbar**

- Left: Vif mark (24) + venue name + service name (_Dîner_).
- Center: date, `Aujourd'hui` chip, clock `19:42` (tabular).
- Right: SyncPill, help `?`, avatar menu.
- Height 64; `surface` with a 1 px bottom hairline; no shadow.

**Room ribbon:** §7.16. Collapsible to 40 px with a chevron.

**Left rail**

- Tabs: _Réservations (24)_ / _File d'attente (6)_.
- Search 40 px.
- Reservation list grouped by time: _17:00_, _17:30_… with sticky group headers.
- Waitlist sorted by longest wait, then party size; quoted range and elapsed.
- Footer: _Ajouter_ (primary, full width).

**Canvas**

- Floor tabs: _Salle · Terrasse · Bar · Privé_ (segmented, counts).
- Zoom: `− 100 % +` + _Ajuster_.
- Section filter chips: _A · B · C · D_ with server initials.
- Legend toggle (bottom-left), collapsible.
- Table tiles per §7.15; sections as dashed boundaries.
- Tap empty canvas: deselect.
- Pinch to zoom; two-finger pan; no accidental drag in service mode.
- Empty floor: _Aucune table publiée._ + _Ouvrir l'éditeur_ (manager only).

**Right rail (context)**

- Nothing selected: _Sélectionnez une table_ + today's snapshot (covers, turns, wait).
- Table selected: table label, seats, section, server, state, timer, current party, check total, actions.
- Party selected: guest card, reservation details, notes, allergy, actions.
- Actions: _Installer_ (primary), _Assigner un serveur_, _Transférer_, _Fusionner_, _Bloquer_, _Détails_.
- _Installer_ opens a sheet: covers stepper (default party size), guest search or _Sans réservation_, server select, table suggestion, _Installer_.

**Bottom action bar**

- Appears only with selection; 72 px; `surface-raised` + elev-2 + top hairline.
- Left: selection summary. Right: secondary actions + primary.
- Primary action changes by state: _Installer_, _Ouvrir la commande_, _Addition_, _Encaisser_, _Libérer_.

**States**

- Loading: 8 skeleton tiles + rail rows.
- Empty service: ribbon empty, canvas full, waitlist empty state.
- Offline: SyncPill stone; seating still works; a 40 px banner explains sync.
- Conflict: red dashed ring on the affected tile; tap opens resolution.
- Permission: host sees no discount/void actions.

**Acceptance**

- [ ] All 22 tables + patio visible at 1194×834 without scrolling.
- [ ] Tile label, state, covers, server, timer legible at 1.5 m (≥ 13/12 px at 100% zoom).
- [ ] Seating is 2 taps from a reservation row.
- [ ] State change appears on a second device in < 1 s LAN.
- [ ] No action requires a hover.
- [ ] French labels fit at 100% and 130% text size.

### 9.3 Reservation book (web + host)

**Purpose:** manage the book, pacing, and table assignment.

**Web layout:** page header + toolbar (date picker, service segmented, section filter, search, _Nouvelle réservation_). Main: timeline grid, 15-min rows, table columns grouped by section. Right: selected reservation detail 360.

**Timeline**

- Sticky time column 72; table header 48 with label + seats.
- Reservation block: 28 px tall, radius 6, section tint, guest name + party size, 1 px white gap.
- Overlap conflict: red hatch + icon.
- Now line: 2 px ember, full width.
- Drag to move (manager only), 15-min snap, confirm on drop.
- Click empty cell: create reservation prefilled with table + time.

**Host variant:** list-first, not grid. Same data; the grid is a web-only manager tool.

**Detail panel:** guest, party, time, duration, source, table, status, notes, allergy, history, actions (_Modifier_, _Installer_, _Annuler_, _No-show_).

**States:** closed day, fully booked, overbooked warning, waitlist suggestion when no table, offline (host can add local reservations; web requires connection).

**Acceptance**

- [ ] Double-booking impossible; conflict shown before save.
- [ ] Drag move preserves audit and notifies host devices.
- [ ] No-show requires confirmation and grace period.
- [ ] Date/service changes preserve filters where valid.
- [ ] Public bookings appear within 2 s.

### 9.4 Waitlist

**Purpose:** turn walk-aways into seats with honest quotes.

**Layout:** left rail tab on host; full page on web.
**Row:** §7.17. Quote shown as a range; a small `sparkles` icon marks a smart quote with a tooltip: _Basé sur 6 semaines de services comparables._
**Actions:** _Installer_ (primary), _Appeler_ (SMS), _Retirer_.
**Smart seat suggestion:** when a table frees, a banner appears: _Table 12 (4) libre · party de 3 en attente depuis 28 min_ + _Installer_.
**States:** empty (_Aucune attente. Profitez-en._), long wait (> 45 min shows _Offrir un verre ?_ suggestion — no automatic comp), guest left (remove with reason).
**Acceptance**

- [ ] Quote always a range, never a single number.
- [ ] Elapsed time updates every 30 s.
- [ ] Seating converts the entry atomically and records actual wait.
- [ ] SMS uses consent and locale.
- [ ] Waitlist conversion appears on dashboard.

### 9.5 Floor plan editor (web)

**Purpose:** design rooms that match reality, publish safely.

**Layout:** left palette 280, canvas fluid, right inspector 320, topbar 56 with _Brouillon_ / _Publier_.
**Palette:** rectangle, round, booth, bar seat, wall, section, label, join.
**Canvas:** §7.33; 8 px grid; snap; guides; rulers optional.
**Inspector:** label, seats, shape, size, rotation, section, joinable, accessibility flag, notes.
**Tools:** select, pan, undo/redo, zoom, fit, preview, version history.
**Publish flow:** validate → summary (_4 sections, 22 tables, 92 seats_) → confirm → immutable version → devices update within 5 s.
**Validation:** overlapping tables, duplicate labels, zero seats, table outside floor bounds, join to non-adjacent table, section without server.
**States:** unsaved changes (dot on _Brouillon_), publish blocked with a list of errors, live-service warning (_Le service est en cours. Publier affecte les iPads immédiatement._).
**Acceptance**

- [ ] Undo/redo 50 steps.
- [ ] Multi-select, align, distribute.
- [ ] Published version immutable; draft restorable.
- [ ] Live preview matches host board pixel-for-pixel at 100%.
- [ ] Keyboard: arrows nudge 1 px, Shift+arrows 8 px, Delete removes with confirm.

### 9.6 Guest CRM

**Purpose:** remember guests without being creepy.

**List:** search, filters (VIP, allergy, no-show, last visit, source), table with name, contact, visits, last visit, tags, consent. Row click → profile.
**Profile:** header (name, VIP, contact, locale, consent), allergy panel, notes, tags, visit timeline, reservations, spend summary, actions (_Réserver_, _Modifier_, _Fusionner_, _Exporter_, _Anonymiser_).
**Merge:** side-by-side, choose primary field per row, preview counts, confirm; audit event.
**Consent:** per channel (SMS/email) and purpose (transactional/marketing); toggle with date and source; withdrawal immediate.
**Privacy:** _Exporter mes données_ and _Anonymiser_ flows with confirmation and 30-day SLA copy.
**States:** duplicate detected on create (_Un invité similaire existe_ + _Fusionner_), no consent (marketing actions disabled), minor/no data.
**Acceptance**

- [ ] Search < 300 ms for 10k guests.
- [ ] Allergy visible in profile, host rail, order header, KDS.
- [ ] Merge preserves visits, notes, tags, consent, reservations.
- [ ] Consent withdrawal stops marketing immediately.
- [ ] Export is structured JSON/CSV.

### 9.7 Server ordering

**Purpose:** take an accurate order in the fewest taps, by seat and course.

**Layout:** §6.3.
**Header:** table label + covers + timer; back; SyncPill; guest allergy chip if any.
**Seat strip:** `Tous · 1 · 2 · 3 · 4 · +` (horizontal scroll). Selected seat = ember fill. `Tous` means shared.
**Menu:** search, category chips, _Favoris_, _Récents_. Item rows per §7.19. 86 items disabled with _Épuisé_.
**Quick add:** `+` adds default configuration to current seat; long-press opens item sheet.
**Item sheet:** §7.20. Course selector: _Entrée · Plat · Dessert · Boisson_ (default by category). _Ajouter_.
**Cart bar:** item count + total + _Voir la commande_.
**Cart sheet:** grouped by course then seat; per-line edit/void; notes; _Envoyer en cuisine_ (primary) and _Garder_ (secondary). Send disabled if empty or any line invalid.
**Send:** optimistic; button becomes _Envoyé_ with check for 1.2 s; toast with _Annuler_ 5 s; KDS receives < 1 s LAN.
**Allergen warning:** if guest allergy intersects item allergens, a sheet appears before add: item, allergen, guest, _Confirmer avec l'invité_ checkbox, _Ajouter quand même_ (manager PIN for severe), _Choisir autre chose_.
**Offline:** cart persists locally; send queues; line shows clock icon; KDS via hub.
**Acceptance**

- [ ] Table → item → _Envoyer_ in 3 taps for a default item.
- [ ] Seat assignment never lost when switching seats.
- [ ] Modifier min/max enforced before add.
- [ ] Allergen confirmation required for matching allergens.
- [ ] Cart survives app backgrounding.
- [ ] Send is idempotent; no duplicate lines on retry.

### 9.8 Check and split

**Purpose:** split a check the way guests actually pay, without arithmetic.

**Layout:** right rail on iPad landscape; full sheet on iPhone.
**Header:** table, covers, _3 façons_, check number (non-fiscal), timer.
**Item list:** checkbox per line, qty, seat chip, price; shared items marked `shared`.
**Split modes (segmented):** _Par siège · Par article · Montants · Égal_.

- **Par siège:** columns per seat; drag items between seats; unassigned bucket.
- **Par article:** select lines → _Créer une addition_.
- **Montants:** numeric inputs per payer; remainder highlighted.
- **Égal:** number of ways stepper; per-person total; tax allocated to the cent.
  **Totals:** each split shows subtotal, tax, total; footer shows check total and a 0,00 $ difference indicator (moss check when balanced).
  **Actions:** _Ajouter une addition_, _Remettre à zéro_, _Encaisser_ per split or all.
  **Edge cases:** shared item allocation by seat count or custom weights; item moved after payment is blocked; merge with paid splits blocked with explanation.
  **Acceptance**
- [ ] Sum of splits equals check total to the cent.
- [ ] Tax allocation uses largest remainder.
- [ ] Drag-and-drop works with touch and mouse.
- [ ] Undo available for every split action.
- [ ] Split completion < 3 min for an 8-top in usability test.

### 9.9 Payment

**Purpose:** take payment safely, with Moneris, without ever touching card data.

**Layout:** sheet 560 wide (iPad), full screen (iPhone).
**Header:** amount due `84,00 $` 48/600, check reference, table.
**Tip:** §7.23. No default. Custom visible.
**Method:** _Terminal_ (default), _Espèces_, _Autre_ (V1: terminal/cash only).
**Terminal:** select paired terminal (if more than one), _Envoyer au terminal_.
**Status:** §7.24. Show terminal name, amount, tip, total.
**Approved:** moss check, auth code, last 4, _Continuer_. Then _Paiement enregistré. La facture officielle est émise par [POS]._
**Declined:** reason, _Réessayer_, _Changer de méthode_.
**Split tender:** remaining balance after each payment; method per tender; cash input with quick amounts.
**Close:** enabled only at zero balance; confirm; audit.
**States:** terminal offline (explain; offer standalone terminal fallback and manual reference), timeout (verify before retry), partial payment, refund (manager), receipt choice (email/SMS/print non-fiscal summary).
**Acceptance**

- [ ] No card number, expiry, or CVV field exists anywhere.
- [ ] No auto-retry after timeout.
- [ ] Tip presets pre-tax and none preselected.
- [ ] Split tender totals match to the cent.
- [ ] Confirmation never looks like a fiscal invoice.
- [ ] Payment result < 5 s on LAN (terminal-dependent).

### 9.10 KDS — line and expo

**Purpose:** cook and coordinate without paper.

**Line mode:** §6.4 + §7.25. Station name, course filter, sound toggle, connection dot, clock.
**Expo mode:** table-grouped columns by course; each table card lists all stations with per-station status; _Tout prêt_ fires the course; late tickets pinned left.
**All-day bar:** item counts, late count, _Rappel_. Decorative fake load bars are not shown; station load appears only when backed by real ticket data.
**Interactions:** tap card = bump; long-press = recall menu; swipe = recall; sound mute per device persisted.
**Alerts:** 8 min full amber border + amber age label; 15 min full red border + `triangle-alert` + one chime; no flashing, no one-sided rail.
**Offline:** hub badge _Hub_; tickets continue; cloud sync indicator separate.
**Acceptance**

- [ ] New ticket < 1 s LAN.
- [ ] Bump < 300 ms and undoable 5 s.
- [ ] Allergen banner always visible until bump.
- [ ] Readable at 2 m (22 px items, 32 px table).
- [ ] Works with greasy fingers: 56 px targets, no small icons.
- [ ] No scroll needed for the newest 6 tickets.

### 9.11 86 board

**Purpose:** stop selling what the kitchen cannot make, everywhere, fast.

**Layout:** grid of menu items by category, search, filter _Tous · Disponibles · Épuisés_.
**Item card:** name, category, price, station, current state; _Marquer épuisé_ or _Remettre_.
**86 sheet:** reason (presets: _Ingrédient manquant_, _Rupture_, _Qualité_, _Autre_), scope (_Article_ or _Ingrédient_ → affected items list), _Confirmer_.
**Propagation status:** per channel: Cuisine, Commandes, Menu QR, POS, Livraison (V1). Dots: pending/amber, done/moss, failed/red with _Réessayer_.
**Restore:** confirm + optional note; audit.
**Acceptance**

- [ ] 86 in 2 taps from the board.
- [ ] Propagation status visible and < 2 min.
- [ ] Existing orders unaffected.
- [ ] Ingredient-level 86 disables all dependent items.
- [ ] Offline 86 queues and reconciles.

### 9.12 Menu builder

**Purpose:** edit, translate, cost, and publish the menu.

**Layout:** left category tree 240, center item list, right editor 400.
**Editor sections:** identity (FR/EN name, description), pricing (price, cost, tax class), category, station, allergens (14 + custom), dietary tags, modifiers, availability (daypart/channel), image (optional, 4:3, < 200 KB), status.
**Allergen matrix:** grid of items × 14 allergens; click to toggle; warning if an item has no allergen data.
**Publish:** validation (FR/EN required, price > 0, tax class, station), preview, confirm, version, event.
**States:** unsaved changes, publish blocked with field links, 86 overlay (read-only), archived items.
**Acceptance**

- [ ] FR/EN required before publish; inline errors.
- [ ] Allergen matrix exportable/printable.
- [ ] Price/cost feed menu engineering.
- [ ] Publish propagates to POS/QR in < 60 s.
- [ ] Draft autosaves every 10 s.

### 9.13 Menu engineering

**Purpose:** show what makes money and what doesn't.

**Layout:** header + period selector + category filter; quadrant chart 640×480; item table below; insight cards right.
**Quadrant:** x = popularity % (items sold ÷ total items in category), y = contribution margin; threshold lines at 70% of expected popularity and average CM; quadrant labels _Étoiles_, _Chevaux de labour_, _Énigmes_, _Poids morts_; dot size = qty sold; hover tooltip; click filters table.
**Insight cards:** 3 max, plain language: _3 énigmes à pousser en suggestion._ / _2 poids morts représentent 8 % des ventes._ Each with _Voir_.
**Rules:** 4–12 normal weeks; exclude tax; per category; no recommendations without data sufficiency; show sample size.
**Acceptance**

- [ ] Formula matches `PLAN.md` §6.9.
- [ ] Chart has table view and aria summary.
- [ ] Small-sample warning below 4 weeks.
- [ ] Export CSV includes class, CM, popularity, qty, revenue.

### 9.14 Manager dashboard

**Purpose:** answer "how did service go?" in 10 seconds.

**Layout:** header (date, service, compare, export), KPI row (4), charts row (2), alerts/insights row.
**KPI row:** covers, check average, turn time, RevPASH. Delta vs previous comparable service.
**Charts:** covers by hour (bar), turn distribution (histogram), sales mix (horizontal bars), waitlist funnel (funnel).
**Insights:** max 3, deterministic, with evidence link: _Les turns du samedi ont baissé de 8 min._
**States:** pre-service (no data yet: _Le service n'a pas encore commencé._), partial data, no comparison, offline read-only.
**Acceptance**

- [ ] Loads < 2 s with 6 weeks of data.
- [ ] Every number has a definition tooltip.
- [ ] Date range respects venue timezone and 04:00 boundary.
- [ ] Export works for every card.
- [ ] No AI-generated text without data evidence.

### 9.15 Reports

**Purpose:** operational and financial truth, exportable.

**Reports:** sales summary, turns, RevPASH, sales mix, menu engineering, voids/comps, discounts, server performance, waitlist/no-shows, 86 impact, tax summary, tips.
**Layout:** report nav 240, filters bar, content, export button.
**Rules:** every report has a definition, date range, venue, and generated-at timestamp; numbers reconcile to POS within 1%; CSV export signed URL 15 min.
**Acceptance**

- [ ] Every report exports.
- [ ] Definitions visible.
- [ ] Empty and error states.
- [ ] No PII in exports beyond operational need.

### 9.16 Settings

**Purpose:** configure the venue without a consultant.

**Sections:** venue profile, hours & services, floors, menu, staff & roles, taxes, tips & service charges, receipts (non-fiscal), integrations, notifications, billing, data & privacy, audit log, feature flags.
**Integration card:** logo/name, status dot, last sync, account, _Connecter_ / _Gérer_ / _Réessayer_, scopes explained.
**Danger zone:** export data, delete venue (typed confirmation), disconnect integrations.
**Acceptance**

- [ ] Every setting has help text and a safe default.
- [ ] Tax changes require manager + confirmation.
- [ ] Secrets never displayed after save.
- [ ] Audit log filters by actor/action/date.

### 9.17 Public booking

**Purpose:** let a guest book in 45 seconds, in French.

**Layout:** max 640; hero 240 (photo or typographic); 3-step flow; summary card; policy; confirmation.
**Step 1:** party size (segmented 1–8, _9+_ opens a note), date (7-day strip + calendar), service.
**Step 2:** time slots (grid 3-col, 48 px), unavailable struck through, _Aucune heure ? Rejoindre la liste d'attente_.
**Step 3:** first name, last name, phone, email, notes, allergen select, consent checkbox for reminders, policy acknowledgment.
**Confirmation:** reservation code, date/time, party, address, map link, add-to-calendar, modify/cancel link, _Au plaisir de vous recevoir._
**Rules:** French default; EN toggle; no account; rate-limited; bot protection; policy before confirm; no marketing opt-in pre-checked.
**Acceptance**

- [ ] Completes in < 45 s on 4G.
- [ ] Works at 390 wide.
- [ ] Double-booking prevented.
- [ ] Confirmation email/SMS in guest locale.
- [ ] Accessible form errors and focus management.

### 9.18 QR menu

**Purpose:** menu + allergens, fast, no app.

**Layout:** sticky header (venue, language), category jump bar, sections, item rows; item sheet with description, allergens, dietary tags, price.
**Rules:** no cart in pilot; no prices hidden; allergen filter prominent; disclaimer at top and item sheet; French first; < 150 KB initial; works offline after first load (service worker).
**Acceptance**

- [ ] Loads < 2 s on 4G.
- [ ] Allergen filter and sheet.
- [ ] 86 items marked _Épuisé_ within 2 min.
- [ ] No login, no cookies beyond analytics consent.

### 9.19 Transactional email and SMS

**Email**

- Max 600 wide; `canvas` background; `surface` card; 1 px `line`; Vif lockup; venue name; one primary button (ember); details table; footer with address, policy, unsubscribe (marketing only), privacy link.
- French default; plain-text alternative; dark-mode safe colors; no images required to understand.
- Subject: _Votre réservation chez Maison Orme — sam. 14 déc., 19 h 30_.

**SMS**

- Max 160 chars per segment; identify venue; include time and code; STOP instructions for marketing only; transactional messages concise.
- Example: _Maison Orme : réservation confirmée sam. 14 déc. à 19 h 30 pour 4. Code ORM-4821. Annuler : [lien]_.

**Rules:** consent per channel; locale; no emoji; no ALL CAPS; no misleading sender.

### 9.20 Training mode

- Persistent 40 px banner: `Mode formation — aucune donnée réelle` on `amber-soft`.
- Venue selector shows _Maison Orme — Formation_.
- All writes go to a training venue; reset button in settings.
- Guided tour: 5 steps (host, seat, order, KDS, pay), skippable, resumable.
- Training mode cannot send real SMS/email or take real payments.

---

## 10. Accessibility

**Target:** WCAG 2.2 AA.

| Requirement   | Implementation                                                       |
| ------------- | -------------------------------------------------------------------- |
| Contrast      | 4.5:1 body, 3:1 large/UI; tested in both themes                      |
| Touch         | ≥ 44×44 pt; 8 px spacing between targets                             |
| Keyboard      | Full web path; visible focus; logical order; no traps                |
| Screen reader | Labels on all controls; live regions for toasts, sync, ticket counts |
| Motion        | `prefers-reduced-motion` respected; no flashing                      |
| Text scaling  | 200% without loss of function; layouts reflow                        |
| Forms         | Labels, hints, errors tied via `aria-describedby`; error summary     |
| Color         | Never sole indicator; icons + text                                   |
| Language      | `lang="fr-CA"` / `lang="en-CA"`; mixed content marked                |
| Timeouts      | No forced timeout during service; session refresh silently           |
| Charts        | Table view + text summary                                            |
| KDS           | High contrast, 22 px minimum, sound + visual alerts                  |

**Testing:** axe automated on every route; manual keyboard pass; VoiceOver on iPad/iPhone for host, order, payment; TalkBack spot check; contrast script in CI.

---

## 11. Internationalization and content

- Default `fr-CA`; secondary `en-CA`.
- All strings in `packages/i18n`; no literals in components.
- ICU messages for plurals: `{count, plural, one {1 couvert} other {# couverts}}`.
- French typography via formatters: narrow no-break spaces, guillemets, `24,00 $`, `17 h 30`.
- Dates: `Intl.DateTimeFormat('fr-CA')`; never `MM/DD/YYYY` in French.
- Names and notes are user content: never translate, never truncate without expansion.
- Menu item names have FR and EN fields; only one shows at a time.
- Error messages are authored in both languages, not machine-translated.
- Pseudo-locale `fr-XL` (+30%) used in visual tests.
- No text baked into images.

**Glossary (FR → EN)**

| FR                 | EN                               |
| ------------------ | -------------------------------- |
| Couvert            | Cover                            |
| Installation       | Seating                          |
| File d'attente     | Waitlist                         |
| Addition           | Check / bill (non-fiscal in Vif) |
| Encaisser          | Take payment                     |
| Diviser            | Split                            |
| Épuisé (86)        | Sold out                         |
| Service            | Service                          |
| Gérant             | Manager                          |
| Serveur            | Server                           |
| Cuisine            | Kitchen                          |
| Pourboire          | Tip                              |
| Avant taxes        | Pre-tax                          |
| Facture officielle | Official (fiscal) bill           |

---

## 12. Design QA

### 12.1 Review gates

| Gate                | When                        | Owner              | Pass criteria                                              |
| ------------------- | --------------------------- | ------------------ | ---------------------------------------------------------- |
| Token review        | STEP-003                    | Design             | No hard-coded values; all tokens documented                |
| Component review    | STEP-003                    | Design + Eng       | All states + keyboard + RN parity                          |
| Screen review       | Each UI step                | Design             | §8.12 checklist                                            |
| French review       | STEP-030 and before go-live | Native FR reviewer | No truncation, correct typography, tone                    |
| Accessibility audit | STEP-031                    | QA                 | No critical/serious axe issues                             |
| Visual regression   | Every PR                    | CI                 | Chromatic/Storybook baseline within threshold              |
| Device pass         | STEP-035                    | QA                 | iPad 10.9, iPad Pro 11, iPhone 15, KDS 10.9, web 1280/1440 |

### 12.2 Test matrix

| Surface     | Sizes               | Themes            | Locales       |
| ----------- | ------------------- | ----------------- | ------------- |
| Manager web | 1280, 1440, 1920    | light, dark       | fr, en, fr-XL |
| Host iPad   | 1024×1366, 1194×834 | light, dark       | fr, en, fr-XL |
| Server      | 390×844, 744×1133   | light, dark, auto | fr, en, fr-XL |
| KDS         | 1024×768, 1194×834  | pass              | fr, en        |
| Public      | 390, 768, 1280      | light             | fr, en        |

### 12.3 Visual regression rules

- Baseline every component story and every screen at 1× and 2×.
- Disable animations and freeze time in snapshots.
- Mask dynamic data (timers, dates, avatars) with deterministic fixtures.
- Threshold: 0.1% pixel diff; intentional changes require design approval.
- Snapshot both themes for host, server, and manager.

### 12.4 Performance budgets (UI)

| Metric                       | Budget                        |
| ---------------------------- | ----------------------------- |
| Host board first interactive | < 2 s on iPad over LAN        |
| Table state fanout render    | < 100 ms                      |
| KDS new ticket render        | < 100 ms after event          |
| Server item search keystroke | < 50 ms                       |
| Web route JS                 | < 250 KB gzipped              |
| Font payload                 | < 120 KB total (2 files)      |
| Image                        | < 200 KB per menu image, lazy |
| Lighthouse performance       | > 90 key routes               |

---

## 13. Governance

- This file is versioned with the code. Changes require a PR with before/after screenshots and a `PLAN.md` decision-log entry when they alter scope or stack.
- New components require: anatomy, states, keyboard, RN behavior, accessibility notes, and a Storybook story.
- Deprecated components stay documented for one release, then are removed.
- The design system is owned by Design + Frontend; the pilot owner can veto changes that slow service.
- No one ships a screen that is not in §9 without adding it here first.

---

## 14. Appendix — token implementation

### 14.1 CSS variables

```css
:root,
[data-theme="light"] {
  --canvas: #f4f1ea;
  --canvas-deep: #ebe6db;
  --surface: #fcfaf5;
  --surface-raised: #ffffff;
  --surface-sunken: #ede8de;
  --ink: #191711;
  --ink-2: #5c564a;
  --ink-3: #8c8577;
  --ink-inverse: #fbf8f1;
  --line: #e3ddd0;
  --line-strong: #cfc7b6;
  --accent: #c9431b;
  --accent-hover: #a83512;
  --accent-press: #8e2b0d;
  --accent-soft: #f7e3da;
  --accent-ink: #ffffff;
  --moss: #2e6b4f;
  --moss-soft: #e2efe7;
  --amber: #9a5b00;
  --amber-soft: #f7ebd5;
  --indigo: #3346a8;
  --indigo-soft: #e6e9f8;
  --violet: #6b3fa0;
  --violet-soft: #efe7f7;
  --red: #b3261e;
  --red-soft: #f8e3e0;
  --stone: #6e6759;
  --stone-soft: #ece8df;
}

[data-theme="dark"] {
  --canvas: #0f0e0b;
  --canvas-deep: #090806;
  --surface: #171511;
  --surface-raised: #1f1c17;
  --surface-sunken: #0b0a08;
  --ink: #f3eee2;
  --ink-2: #bdb5a5;
  --ink-3: #837c6e;
  --ink-inverse: #141109;
  --line: #2a2620;
  --line-strong: #3b362d;
  --accent: #ff6a3d;
  --accent-hover: #ff815c;
  --accent-press: #e5542a;
  --accent-soft: #2a1812;
  --accent-ink: #1a0b05;
  --moss: #7fb894;
  --moss-soft: #16241c;
  --amber: #e0a33e;
  --amber-soft: #2a2113;
  --indigo: #8e9bea;
  --indigo-soft: #181b2c;
  --violet: #b493e0;
  --violet-soft: #221a2c;
  --red: #ff6b5e;
  --red-soft: #2c1512;
  --stone: #a79f8f;
  --stone-soft: #211e18;
}
```

### 14.2 Tailwind 4 theme mapping

```css
@theme {
  --color-canvas: var(--canvas);
  --color-surface: var(--surface);
  --color-surface-raised: var(--surface-raised);
  --color-surface-sunken: var(--surface-sunken);
  --color-ink: var(--ink);
  --color-ink-2: var(--ink-2);
  --color-ink-3: var(--ink-3);
  --color-line: var(--line);
  --color-line-strong: var(--line-strong);
  --color-accent: var(--accent);
  --color-accent-soft: var(--accent-soft);
  --color-moss: var(--moss);
  --color-amber: var(--amber);
  --color-indigo: var(--indigo);
  --color-violet: var(--violet);
  --color-red: var(--red);
  --color-stone: var(--stone);

  --font-sans: "Geist", "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  --font-mono: "Geist Mono", "SFMono-Regular", Consolas, monospace;

  --radius-md: 10px;
  --radius-lg: 14px;
  --radius-xl: 18px;
  --radius-2xl: 24px;

  --shadow-1: 0 1px 2px rgba(25,23,17,.06);
  --shadow-2: 0 8px 24px -12px rgba(25,23,17,.24), 0 1px 2px rgba(25,23,17,.06);
  --shadow-3: 0 24px 64px -24px rgba(25,23,17,.32), 0 1px 2px rgba(25,23,17,.06);
}
```

### 14.3 TypeScript token shape

```ts
export const tokens = {
  color: {
    canvas: "var(--canvas)",
    surface: "var(--surface)",
    ink: "var(--ink)",
    accent: "var(--accent)",
    // ...
  },
  space: { 1: 2, 2: 4, 3: 6, 4: 8, 5: 12, 6: 16, 7: 20, 8: 24, 9: 32, 10: 40, 11: 48, 12: 64 },
  radius: { xs: 4, sm: 8, md: 10, lg: 14, xl: 18, "2xl": 24, full: 999 },
  motion: { fast: 120, base: 180, slow: 240, enter: 320 },
} as const;
```

### 14.4 Component status board

The 27 required web primitives ship from `packages/ui`, each with a Storybook story and Vitest/axe coverage. Check a box only when the component is implemented, documented, and covered by a visual and accessibility test. Tablet composes React Native primitives from `@vif/tokens` constants; dedicated RN parity for shared composites lands with the later tablet UI steps.

| Component        | Web | RN  | Story | A11y test |
| ---------------- | --- | --- | ----- | --------- |
| Avatar           | ☑   | —   | ☑     | ☑         |
| Badge / Chip     | ☑   | —   | ☑     | ☑         |
| Button           | ☑   | —   | ☑     | ☑         |
| Card             | ☑   | —   | ☑     | ☑         |
| Checkbox         | ☑   | —   | ☑     | ☑         |
| Combobox         | ☑   | —   | ☑     | ☑         |
| CommandPalette   | ☑   | —   | ☑     | ☑         |
| DataTable        | ☑   | —   | ☑     | ☑         |
| Dialog           | ☑   | —   | ☑     | ☑         |
| Drawer           | ☑   | —   | ☑     | ☑         |
| EmptyState       | ☑   | —   | ☑     | ☑         |
| IconButton       | ☑   | —   | ☑     | ☑         |
| Input            | ☑   | —   | ☑     | ☑         |
| Popover          | ☑   | —   | ☑     | ☑         |
| Progress         | ☑   | —   | ☑     | ☑         |
| Radio            | ☑   | —   | ☑     | ☑         |
| SegmentedControl | ☑   | —   | ☑     | ☑         |
| Select           | ☑   | —   | ☑     | ☑         |
| Sheet            | ☑   | —   | ☑     | ☑         |
| Skeleton         | ☑   | —   | ☑     | ☑         |
| Stat             | ☑   | —   | ☑     | ☑         |
| StatusDot        | ☑   | —   | ☑     | ☑         |
| Switch           | ☑   | —   | ☑     | ☑         |
| Tabs             | ☑   | —   | ☑     | ☑         |
| Textarea         | ☑   | —   | ☑     | ☑         |
| Toast            | ☑   | —   | ☑     | ☑         |
| Tooltip          | ☑   | —   | ☑     | ☑         |

`FieldFrame` ships beside these as the shared field anatomy used by Input, Textarea, Select, Combobox, and Radio.

**Product composites** — SearchField, Stepper, SyncPill, KPI charts, TableTile, RoomRibbon, PartyRow, GuestHeader, MenuItemCard, ModifierSheet, OrderLine, CheckSummary, TipSelector, PaymentStatus, TicketCard, and FloorCanvas — are specified in §7 and implemented in their owning product steps. Host and KDS shells currently render only empty-state placeholders for RoomRibbon and the ticket grid; no decorative placeholder data ships.

---

_End of design specification. Tokens are law; screens are contracts; service is the test._
