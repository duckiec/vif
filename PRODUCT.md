# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Independent full-service restaurants in Greater Montreal (60–150 seats, 1–3 locations) are the beachhead. The buyer is the owner/operator, the champion is the host or assistant manager, and the daily users are hosts, servers, bartenders, kitchen staff, and managers running live dinner service.

Scope confirmed for setup: one shared product record covering the manager web app, the tablet app, and the kitchen display (KDS) together.

## Product Purpose

Vif is the operating layer for full-service restaurants: floor plan and table states, reservations and waitlist, guest profiles and allergies, ordering by seat and course, kitchen display, split checks and payments, 86ing, and the reports that show covers, turns, revenue per available seat-hour (RevPASH), and food cost. It exists to make a busy service calm and fast in one French-first system.

During the pilot, Vif sits on top of a certified Quebec POS/SRS for legal billing; after certification it becomes the full system of record. Pilot success is measured against Maison Orme targets such as turn time 105 → 95 minutes, no-show rate 12% → 7%, waitlist conversion 18% → 24%, and 86 propagation 15 minutes → 2 minutes, with zero lost orders.

## Positioning

A single calm system for the host stand, the floor, the kitchen, and the manager's desk, built for Quebec: French-first language (Bill 96), GST/QST, and WEB-SRM fiscal rules, offline-capable service when the WAN dies, and one source of truth per object (floor state, menu, orders, payments, fiscal documents). Predictions must be explainable and overridable.

## Operating Context

Live service in a loud, fast room. Hosts read the room and seat parties, servers take orders on tablet/phone, the kitchen works the KDS by station, and managers run reservations, menu, reports, and settings on the web. The ten most common tasks — seat, order, fire, split, pay, 86, close — must stay fast, including offline.

## Capabilities and Constraints

MVP scope: floor plan, table states, turns, sections, transfers and merges; reservations, waitlist, guest profiles, allergies and VIP notes; handheld ordering by seat and course with modifiers sent to the kitchen; KDS by station with bump/recall and expo; split checks by seat, item, or amount with partial payments; 86ing with propagation; payments via the certified SRS and Moneris with readback and reconciliation; reports for covers, turns, RevPASH, check average, sales mix, voids/comps, no-shows, and waitlist conversion; French/English, role-based access, audit log, and offline mode.

Durable constraints:

- Multi-tenant SaaS: tenant isolation with row-level security; no cross-tenant data access.
- French-first: `fr-CA` is the default locale, `en-CA` secondary; no English-only critical UI in Quebec.
- No card data in Vif systems; no legal Quebec bill issued from Vif during the pilot.
- No AI in the critical order path; estimation and menu-engineering aids show their reasoning and allow override.
- No UI outside the locked `DESIGN.md` tokens and components.
- Explicitly out of scope for the MVP: guest QR ordering (QR menu and allergen sheet only), delivery marketplaces, inventory/purchasing beyond menu costing, loyalty/gift cards, own fiscal billing/SRS, dynamic pricing, payroll/scheduling.

## Brand Commitments

The product is named Vif — Restaurant OS. Its voice is calm, quiet, and fast: "calm software for a loud room." The visual system is already established and locked in `DESIGN.md` (Service Clair) and stays there; this file records product truth, not visual rules.

## Evidence on Hand

- `PLAN.md` — master plan: product, architecture, data model, API, implementation steps, and decisions.
- `DESIGN.md` — locked visual system (Service Clair): canonical Impeccable frontmatter and summary, then detailed tokens, typography, components, and screen specifications; `.impeccable/design.json` is the machine-readable sidecar.
- `README.md` — repository status and how the plan is executed step by step.
- `docs/maison-orme.md` — the fictional pilot venue, menu, staff, and baseline data.
- `docs/acceptance-tests.md` — role matrix and testable acceptance criteria.

Maison Orme is entirely fictional: every person, price, metric, address, and integration assumption in the pilot material is invented for requirements and testing and must be verified in reality before launch. Do not fabricate real customer evidence, testimonials, or vendor/fiscal claims from it.

## Product Principles

1. Calm software for a loud room.
2. One source of truth per object.
3. French-first, not French-last.
4. Offline is a feature: service continues when the WAN dies, with a calm status indicator rather than blocking errors.
5. No dead ends: every empty, error, and loading state offers a next action.

## Accessibility & Inclusion

WCAG 2.2 AA is the target. Minimum touch target 44×44 pt, contrast of 4.5:1 for body text and 3:1 for large text and UI boundaries, visible focus, logical tab order, screen-reader labels, and reduced motion respected. Table state is never conveyed by color alone, and French text must fit without truncating critical labels.
