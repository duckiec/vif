# Product

<!-- impeccable:product-schema 1 -->

## Platform

ios

## Users

The tablet app serves two roles during live dinner service at independent full-service restaurants in Greater Montreal: hosts working the host stand on an iPad, and servers taking orders and handling checks on an iPad mini or iPhone. The pilot venue is the fictional Maison Orme; the launch target is iPad-first (10.9-inch host, mini for servers) with iPhone support.

## Product Purpose

The tablet app is the floor-side surface of Vif: the host board shows every table's state, covers, server, elapsed time, reservations, and waitlist, and lets hosts seat, transfer, merge, and manage the room. The server surface handles assigned tables, ordering by seat and course, checks, splits, and payment hand-off. Success is a calm, fast service with zero lost orders and flows a trained server completes in seconds.

## Positioning

A calm, French-first, offline-capable native companion to the manager web app and KDS. It talks to the Venue Hub on the local network during a WAN outage, keeps French-first labels readable at 1.5 m on the host stand, and uses the shared Service Clair tokens instead of a separate tablet design language.

## Operating Context

Live service in a loud, fast room: hosts read the room at a glance from the host stand and seat parties from reservation rows; servers move between tables with a tablet or phone, often in a Wi-Fi dead zone, and need large touch targets, high contrast, and quick order entry. Devices stay signed in for a service and recover cleanly from brief network drops.

## Capabilities and Constraints

- Stack: Expo (React Native) with Expo Router; Hôte and Serveur tabs live in `apps/tablet/src/app`.
- Styling uses `@vif/tokens` constants and React Native primitives directly; `@vif/ui` stays web-only until React peer versions align.
- French-first (`fr-CA` default, `en-CA` toggle) via shared `@vif/i18n` catalogs; device locale, theme, and preferences persist through AsyncStorage.
- Host and server surfaces must meet 44 pt touch targets, remain legible at 1.5 m on the host board, never rely on color alone, and ship loading, empty, error, offline, and permission states.
- No card data in Vif systems; no legal Quebec bill from Vif during the pilot; no AI in the critical order path.
- Offline writes queue through the Venue Hub and reconcile with idempotency keys; server-authoritative domains (reservations, payments, fiscal documents) follow server truth.
- Expo 58 pins React 19.3.0 while `@vif/ui` peers React 19.3.1, so the tablet keeps its own primitives and one React copy.

## Brand Commitments

Vif - Restaurant OS: "calm software for a loud room." The locked Service Clair visual system in the root `DESIGN.md` governs color, type, spacing, motion, and component anatomy; this file records tablet product truth, not visual rules.

## Evidence on Hand

- `PLAN.md` - master plan, data model, API, and step definitions (tablet steps in M1/M2).
- `DESIGN.md` - locked Service Clair visual system and screen specifications 9.2 (Host board) and 9.7 (Server ordering).
- `docs/maison-orme.md` - fictional pilot venue: staff roles, table list, service patterns, seed spec.
- `docs/acceptance-tests.md` - floor/host/ordering acceptance tests (`AT-FLOOR-*`, `AT-ORD-*`).
- `apps/tablet/src` - current Expo Router shells, providers, and token-based components.
- `packages/i18n` and `packages/tokens` - shared catalogs, formatters, and token constants.

## Accessibility & Inclusion

44 pt minimum touch targets; host-board readability at 1.5 m (≥ 13/12 px labels at 100% zoom); state always paired with icon or text, never color alone; screen-reader labels on interactive controls; reduced-motion support; French-first UI with English toggle; labels fit at 130% text size.
