# Security hardening (STEP-029)

**Step:** `STEP-029 - Security hardening` · **Scope:** RBAC matrix, audit coverage, rate limits, secrets, CSP/CORS, dependency scan, threat model, pen-test checklist.

STEP-029 closes the obvious security gaps before real guest data enters the pilot. No schema migration is required (67 tables through `0015`; 66 `public` tables plus the Drizzle migrations table): the work hardens the API request pipeline, Next.js response headers, environment validation, dependency tree, tests, and operational documentation.

**Verification:** `pnpm audit` and `pnpm test:security` (also run in full `pnpm test`, `pnpm test:db`, `pnpm lint`, `pnpm typecheck`, `pnpm build`).

## Controls implemented

### RBAC matrix and authorization

- `@vif/domain` `rbac.ts` remains the single source of truth for 8 roles × 39 permission actions (allow/deny/read/approval/own/bar). Every protected controller uses `AuthGuard`; every venue route resolves `PolicyService.assertVenueAccess` before reading or mutating data, and `PolicyService.assert` evaluates the matrix server-side (never trusting UI hints or token claims).
- Denials return RFC 7807 `403 forbidden` and append `rbac.denied` to the tenant audit log (including `action`, `roles`, and venue/tenant context).
- Sessions are rehydrated from Postgres on every request (`SessionService.resolveActor`), so role changes, revocations, and membership changes take effect immediately.
- `tests/integration/security.test.mjs` sweeps all venue-scoped GET endpoints for anonymous `401` and cross-tenant `403` with no data leakage, then exercises representative matrix cells across owner, manager, host, server, kitchen, and accountant roles. `packages/domain/src/rbac.test.ts` proves matrix shape and boundaries.

### Audit coverage and append-only history

- `appendAudit` writes inside the caller's RLS transaction with actor, venue, IP, device, trace id, and before/after snapshots (no secrets/PII).
- Privileged actions catalogued in `@vif/domain/security` (`PRIVILEGED_AUDIT_ACTIONS`): auth login/logout/MFA enable, first-run bootstrap and offline password reset, staff invites/acceptance/role changes, venue updates, RBAC denials, manager approvals/PIN failures, floor/menu publish, guest merge/export/anonymize, check close/reopen/comp/discount, close completion/reopen, refunds, training reset, integration connect/disconnect, and sync conflict resolution. Offline CLI reset/password events never include passwords or one-time credentials.
- Existing service tests assert domain-specific audit rows; `tests/integration/security.test.mjs` verifies `auth.login`, `auth.logout`, `venue.updated`, and `rbac.denied` rows with actor/trace, that passwords never appear in audit JSON, and that `vif_app` has only `INSERT`/`SELECT` on `audit_event` (no `UPDATE`/`DELETE`; `tests/integration/rls.test.mjs` also attempts and expects `42501`).
- Smoke contracts in `tests/smoke.test.ts` verify every privileged action literal remains present in API services and that the append-only/security modules stay wired.

### Rate limits (AT-AUTH-13, BR-R-12)

Fixed-window per-IP minute limits live in `@vif/domain/security` (`evaluateRateLimit`, `SECURITY_RATE_LIMITS`) and are enforced by `apps/api/src/security/rate-limit.ts`:

| Surface | Default limit | Notes |
| --- | --- | --- |
| Global API per IP (`onRequest`) | 1,000/min | Every non-health route; `429` RFC 7807 with `Retry-After` and `X-RateLimit-*` |
| Auth (`login`, `mfa/verify`, `invites/*`) | 100/min | Layered on top of global; account lockout remains 5 failures/15 min (423) with generic errors |
| Public booking create (`POST /v1/public/venues/:slug/reservations`) | 60/min | Stricter than auth/global; existing public controller limiter |
| Public booking reads / availability / menu | 600/min | Public controllers use the same shared policy constants |
| Public booking manage / cancel | 180 / 60/min | Public capability-token endpoints |
| Public capability exports (`/v1/public/guests/exports/*`, `/v1/reports/exports/*`) | 60/min | Additional bucket in the global hook |

- Environment overrides: `SECURITY_RATE_LIMIT_PER_MINUTE`, `SECURITY_AUTH_RATE_LIMIT_PER_MINUTE`, `SECURITY_PUBLIC_EXPORT_RATE_LIMIT_PER_MINUTE`.
- `FixedWindowRateLimiter` is bounded (20,000 buckets), sweeps expired keys, and is shared by `PublicRateLimiterService`; the global hook must run after observability so `429` responses include `x-trace-id` and access logs. `/health`, `/healthz`, and `/readyz` are exempt so orchestrators/probes never get rate-limited.
- `tests/integration/security.test.mjs` sends the 1,001st request from one IP and asserts `429` + `Retry-After` while a second IP stays unaffected; it also exhausts the auth, public-booking-create, and public-export buckets and asserts RFC 7807 bodies + headers.
- Operational note: buckets are in-process per API instance. Horizontal scaling should move the same keys to Redis (deferred with the edge limiter in STEP-032/035); limits are conservative per instance until then.

### CSP and CORS

- **API headers** (`apiSecurityHeaders` in `@vif/domain/security`): `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, `Cross-Origin-Opener-Policy: same-origin`, `X-Permitted-Cross-Domain-Policies: none`, plus `Strict-Transport-Security: max-age=63072000; includeSubDomains` only in production. Applied by `registerSecurityHeaders` before routing/auth so errors and rate-limited responses carry them; manual SSE `raw.writeHead` handlers (floors, host-board, menus) spread the same headers and `corsHeadersForOrigin`.
- **Next.js web headers** (`apps/web/src/lib/security-headers.ts`, wired in `apps/web/next.config.ts` `headers()` for all routes): `Content-Security-Policy` with `default-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`, `script-src 'self' 'unsafe-inline'` (`'unsafe-eval'` and local WebSocket origins only outside production), `style-src 'self' 'unsafe-inline'` (Next/Tailwind runtime styles), `img-src 'self' data: blob:`, `font-src 'self' data:`, `worker-src 'self' blob:`, `manifest-src 'self'`, `connect-src 'self'` plus explicit `NEXT_PUBLIC_API_URL` (and its ws/wss origin) and the `NEXT_PUBLIC_SENTRY_DSN` origin. `upgrade-insecure-requests` is production-only. `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, COOP, `X-DNS-Prefetch-Control: off`, production HSTS, and `poweredByHeader: false` are set. Next's App Router requires inline hydration scripts, so `'unsafe-inline'` remains for scripts/styles; nonce/hash tightening is tracked as a residual risk below.
- **CORS** (`apps/api/src/cors.ts`): explicit allow-list from `VIF_CORS_ORIGINS`; origins are normalized (`scheme://host[:port]`, lower-cased, no trailing path/query/credentials), wildcard `*` and malformed origins throw at startup, production rejects any non-https origin, and localhost/127.0.0.1 is allowed only outside production. Allowed preflights return `204` with `Access-Control-Allow-Origin` echoed, `Access-Control-Allow-Credentials: true`, `Vary: Origin`, methods/headers/expose/max-age; disallowed origins get no CORS headers and preflight `403`. The same allow-list guards Socket.IO (`RealtimeService`).
- Web and API unit tests (`security.test.ts`, `security-headers.test.ts`) assert the CSP/header/CORS matrices; integration tests assert live headers, preflight `204`/`403`, and absence of `Access-Control-Allow-Origin` for unknown origins.

### Secrets and dependency hygiene

- `validateProductionSecret` (domain) rejects empty, `<32` char, placeholder (`change-me`, `local-only`, `replace-me`, etc.) and low-variety secrets. `apps/api/src/env.ts` applies it in production to `AUTH_JWT_SECRET`, `INTEGRATION_ENCRYPTION_KEY`, and all four webhook secrets (`LIGHTSPEED`, `MONERIS`, `TWILIO`, `POSTMARK`); local sandbox defaults still work only when `NODE_ENV !== production`. Integration/notification modes remain `sandbox` only; card data stays rejected/stripped.
- `scripts/security-scan.mjs` scans all tracked + unignored files for private key blocks, AWS access keys, GitHub tokens/PATs, Slack tokens, Stripe live keys, and Google API keys, and fails if `.env*` (other than `.env.example`), `*.pem`, or `*.key` files are tracked. Run via `node scripts/security-scan.mjs` after build.
- `scripts/history-secret-scan.mjs` (`pnpm test:history`) scans every git commit's added lines with the same `SECRET_SCAN_RULES` and all historical paths for forbidden `.env*`/`.pem`/`.key` files, so a secret removed from the working tree but still in history is caught before the repository becomes public. `scripts/docs-link-check.mjs` (`pnpm test:docs`) checks relative Markdown links across the public docs set.
- Root `package.json` `pnpm.overrides` pins patched transitive versions (`postcss 8.5.35`, `node-forge 1.7.0`, `glob 15.0.21`, `minimatch 11.0.33`, `@isaacs/nonrecursive-glob-match 1.1.15`, `esbuild 0.28.2`) resolved from previous audit findings in Next's nested PostCSS, Expo's CLI, and Sentry's bundler plugins. `pnpm audit` currently reports **0 vulnerabilities** (no high/critical); `test:security` runs `pnpm audit --audit-level=high` as a gate. No live vendor calls, no real card data, no secrets in the repository.
- `LOG_LEVEL`/pino redaction and `scrubSensitive` continue to strip passwords, tokens, cookies, authorization headers, secrets, and card fields from logs, spans, and Sentry events (existing tests cover; webhooks verify HMAC-SHA256 signatures in constant time).

## Threat model

### Scope, assets, and actors

- **Assets:** tenant/venue data (reservations, guests, allergies/notes, staff, floors, menus, checks, payments, reports, audit), credentials/sessions/MFA secrets, webhook signing secrets, integration tokens, table/guest exports, audit history, availability and system integrity.
- **Actors:** anonymous public guest (booking, QR menu, capability downloads), authenticated staff (owner, manager, host, server, bartender, kitchen_manager, kitchen, accountant), tenant admins, integration webhook senders (Lightspeed, Moneris, Twilio, Postmark), venue hub/tablet/KDS devices, operators/deployers, and external attackers.
- **Trust boundaries:** browser/web (Next server proxies session cookie) ↔ cloud API; tablet/KDS/hub ↔ cloud API; API ↔ Postgres (forced RLS as `vif_app`); API ↔ Redis/Socket.IO; API ↔ external vendors (sandbox contract fakes only); hub ↔ LAN printers; CI/deploy ↔ secrets/runtime.

### Threats and mitigations

| ID | Boundary / threat (STRIDE) | Likelihood / impact | Mitigations | Residual / owner |
| --- | --- | --- | --- | --- |
| T-01 | Broken object-level authorization on `/v1/venues/:venueId/*` (EoP/Info) | Med / High | AuthGuard + `PolicyService.assertVenueAccess` before data access; cross-tenant sweep in security integration; RLS as second layer | Shared service-role code paths audited in review; tests in CI |
| T-02 | Cross-tenant reads/writes via ID or missing WHERE (Info/Tamper) | Med / High | Forced RLS policies on every tenant table; `vif_app` non-owner runtime role; transaction-local app context; `rls.test.mjs` + cross-tenant API sweep | DB superuser/ops access is trusted; secrets/DB network isolation |
| T-03 | Credential stuffing/brute force on login/MFA/invite (Spoofing/DoS) | High / High | Argon2id hashes, 5-failure/15-min account lockout (423), generic errors/no enumeration, constant-time dummy verification, global + auth per-IP limits (`429` + `Retry-After`), MFA TOTP for owners | Per-instance limiter needs Redis at scale; MFA rollout policy owned by ops |
| T-04 | Session theft/replay/XSS in manager web (Spoofing) | Med / High | HttpOnly/SameSite=Lax/Secure-in-prod cookie; server-side session row checked every request; React escaping; API + web CSP blocks objects/frames/external scripts/unknown connect origins; redacted logs/Sentry | Next hydration requires `'unsafe-inline'` scripts; nonce-based CSP tracked for post-pilot |
| T-05 | CSRF on cookie-authenticated mutations (Tamper) | Low / Med | SameSite=Lax cookie + JSON-only APIs + strict CORS allow-list; Next proxies same-origin | Cross-site form POST cannot read responses; explicit Origin/CSRF token check remains future hardening |
| T-06 | Public booking/menu/export abuse, spam reservations, credential probing (DoS) | Med / Med | Stricter public creation 60/min, public export 60/min, public reads/menu 600/min; `429` + `Retry-After`; global 1,000/min cap; capability-token downloads short-lived/hashed | No CAPTCHA on public booking; monitor via alerts/logs in STEP-033 |
| T-07 | SQL/NoSQL injection, path/parameter injection (Tamper) | Low / High | Zod schemas on all inputs; parameterized `pg` queries; max route param length 1024; no raw SQL interpolation; injection tests on login/guest search | Query review part of pen test |
| T-08 | Mass assignment / tenant override in body (Tamper/EoP) | Med / High | Zod whitelists strip unknown keys; tenant/actor always derived from session/path; security + auth tests send `tenantId`/`id` override | None known |
| T-09 | Webhook forgery/replay/content spoofing (Spoofing/Tamper) | Med / High | HMAC-SHA256 constant-time signature verification; invalid signature `401` + rejected audit; append-only event dedupe table; encryptions at rest for provider tokens | Vendor secret rotation runbook in STEP-034 |
| T-10 | Secret leakage in repo, env, logs, or API responses (Info) | Med / High | Production secret validation (length/variety/placeholders), env allow-list, secrets scan in `test:security`, pino redaction + `scrubSensitive`, providers return only config booleans/vault refs, `.env`/keys gitignored and scanner-enforced | Human secret handling and secret manager rollout owned by ops |
| T-11 | SSRF via integration URLs/webhooks (Info/EoP) | Low / High | Integrations are deterministic sandbox contract fakes with no outbound network calls; connect schemas accept fixed fields only; no user-supplied fetch targets; sandbox modes enforced in env (`*_MODE=sandbox` only) | Live vendor enablement requires allow-list/egress review |
| T-12 | Supply-chain / vulnerable dependencies (Tamper) | Med / High | Exact pinned direct versions, `pnpm-lock.yaml`, `pnpm.overrides` for patched transitive packages, `pnpm audit --audit-level=high` gate, no new deps in STEP-029 | New advisories need scheduled re-audit; Dependabot/renovate optional |
| T-13 | DoS via request bursts/oversized payloads (DoS) | Med / Med | Layered fixed-window rate limits, bounded limiter map, Fastify body limits, max route param length, auth lockout, health exempt for orchestrator | Edge/CDN/WAF DDoS protection belongs to hosting |
| T-14 | PII leaking into logs/audit/Sentry/traces (Info) | Med / High | Sensitive-key redaction, webhook/audit payloads exclude secrets, Sentry `dataCollection` disables user info/cookies/headers/bodies/query params, guest export/anonymize lifecycle, audit JSON PII-free assertions | Retention jobs and PIA complete in STEP-030 |
| T-15 | Card data entering Vif (Info/Compliance) | Low / Critical | No card fields in schema/DB; Zod rejects/strips PAN/CVV/expiry/track; Moneris sandbox only; masked sandbox last4; non-fiscal receipts | Real payment enablement requires PCI/SAQ scope review |
| T-16 | Stolen tablet/KDS/hub device or offline replay (Spoofing/Tamper) | Med / High | Server-side session revocation, role reload per request, scoped RLS, idempotency keys, conflict review, signed hub sync token (not committed) | Device MDM/kiosk mode and remote wipe owned by ops |
| T-17 | Misconfigured CORS/CSP/headers in deployment (Info) | Med / Med | Secure defaults in code, disallowed wildcard/http-origin startup failure in production, CORS preflight reject, Next header config, tests for both allowed/denied cases | Reverse-proxy/CDN config must not loosen headers; deploy checklist |
| T-18 | Privilege escalation via role/invite abuse (EoP) | Med / High | Owner-only owner grants, manager cannot assign owner, last-owner protection, single-use hashed invite tokens + expiry + email binding, `rbac.denied` audits, role reload per request | Owner account MFA required by policy; ops verifies |
| T-19 | Audit tampering or silent privileged action (Tamper/Repudiation) | Low / High | Append-only `audit_event` grants (INSERT/SELECT only), RLS, privileged action catalog + smoke contracts, per-service audit tests, trace id correlation, denial audits | DB owner retains superuser access; external log sink future |
| T-20 | Insecure production configuration/secrets (Misconfig) | Med / High | `NODE_ENV=production` rejects missing/placeholder/short secrets, requires HTTPS CORS origins, secure cookies, HSTS, disables observability test route; local defaults never valid in production | Deployment/secrets-manager enforcement owned by ops |

### Residual risks and follow-ups

- Rate-limit buckets are per API process; move to Redis for exact multi-instance enforcement (STEP-032/035).
- Manager-web CSP keeps `'unsafe-inline'` for Next's inline hydration scripts/styles; migrate to nonce/hash CSP with `strict-dynamic` after pilot and measure impact on static rendering and Sentry.
- No third-party pen test has been executed yet; the checklist below is the pre-engagement scope and the automated suites cover the repeatable checks. Schedule external test before STEP-035 shadow service.
- Live vendor credentials/modes and payment processing remain sandbox-only by design; enabling them requires provider-specific security review (PCI, webhook key rotation, egress allow-list).
- Dependency audit depends on registry availability; CI should run `pnpm audit --audit-level=high` and the secrets scanner on every PR (see `docs/ci-cd.md`).

## Pen-test checklist

Use this checklist for internal pre-ship review and the external engagement. Automated evidence is in `pnpm test:security`, `pnpm test:db`, and `pnpm test:security` integration; mark `M` for manual verification.

### Scope and setup

- [ ] Confirm target environment is staging/sandbox: `LIGHTSPEED_MODE=sandbox`, `MONERIS_MODE=sandbox`, `TWILIO_MODE=sandbox`, `POSTMARK_MODE=sandbox`, no production DB/credentials.
- [ ] Confirm `NODE_ENV=production` runtime rejects placeholder/short secrets and non-HTTPS CORS origins; verify `VIF_CORS_ORIGINS` contains only expected https origins.
- [ ] Record commit/build (`VIF_RELEASE`), test accounts per role, tenant B fixture, and test tenant isolation boundary.

### Authentication, session, and access control

- [ ] `PT-01` Anonymous calls to every `/v1/venues/*` and `/v1/tenants/*` route return `401` RFC 7807 with no stack/data leak (automated sweep).
- [ ] `PT-02` Tenant B owner token on every venue-scoped route returns `403`, no tenant A data in body, `rbac.denied` audited (automated sweep + manual ID variations incl. query/body overrides).
- [ ] `PT-03` Role matrix spot-checks: owner/manager/host/server/bartender/kitchen_manager/kitchen/accountant across audit, floor, menu, host board, checks, payments, close, reports, training reset; UI hides/locks denied actions.
- [ ] `PT-04` Login lockout after 5 bad passwords (423, generic message), unknown emails lock identically (no enumeration), MFA challenge is not a session, replayed/expired MFA challenge fails, logout revokes token + refresh/session reuse fails.
- [ ] `PT-05` Invite token single-use, expiry, email binding, hashed at rest; manager cannot grant/revoke owner; last owner cannot be demoted; role change takes effect on next request.
- [ ] `PT-06` Cookie flags (`HttpOnly`, `SameSite=Lax`, `Secure` in production); tampered/expired JWT returns `401` with no PII.

### Input, injection, and business logic

- [ ] `PT-07` Mass assignment: add `tenantId`, `id`, `role`, `status`, `priceCents`, `venueId` to reservation/guest/venue/menu/payment payloads; unknown fields are stripped/ignored and server-derived values win (automated sample + manual).
- [ ] `PT-08` SQL/command injection payloads on login email, guest search `q`, reservation notes/search, public slug/code/token, report names/date filters; responses are 4xx/200-empty, never 500 or stack traces (automated sample).
- [ ] `PT-09` XSS/SSTI payloads in guest names/notes, menu names/descriptions, reservation notes, waitlist names; UI escapes and CSP blocks script execution/frames/objects (manual browser + CSP checks).
- [ ] `PT-10` Negative/overflow amounts, split totals, tip manipulation, duplicate sends/payments, idempotency replay/mismatch, approval PIN brute-force/expiry/single-use/reuse.
- [ ] `PT-11` SSRF/integration URLs: attempt `redirectUri`, webhook URLs, image URLs, and arbitrary host inputs; confirm sandbox contract fakes make no outbound requests and live modes are rejected.
- [ ] `PT-12` Webhook forgery: invalid/missing/replayed signatures on Lightspeed/Moneris/Twilio/Postmark endpoints return `401` and leave no state; valid callbacks dedupe and verify HMAC.

### Transport, headers, browser, and rate limits

- [ ] `PT-13` API security headers on JSON, problem+json, SSE, and rate-limited responses: strict API CSP (`default-src 'none'`, `frame-ancestors 'none'`), nosniff, frame deny, referrer no-referrer, permissions-policy, COOP, HSTS in production.
- [ ] `PT-14` Web headers on HTML/assets/route handlers: CSP with `default-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`, no `unsafe-eval` in production, `connect-src` only self + configured API/Sentry, HSTS in production, `poweredByHeader` absent.
- [ ] `PT-15` CORS: allowed origin gets exact `Access-Control-Allow-Origin` + credentials; unknown origin/malformed/null/wildcard and disallowed preflight get no ACAO (`403` preflight); production rejects http/localhost even if listed.
- [ ] `PT-16` Rate limits: 1,001 requests/min from one IP → `429` + `Retry-After` (global); auth 101/min → `429`; public booking create 61/min → `429`; public export 61/min → `429`; another IP unaffected; `/health` exempt; verify headers `X-RateLimit-*`.
- [ ] `PT-17` Public booking/cancel/manage brute force and capability token guessing return generic 404/429 without guest PII; public QR menu exposes no cost/private metadata.

### Audit, logging, secrets, and privacy

- [ ] `PT-18` Every privileged action from `PRIVILEGED_AUDIT_ACTIONS` produces an `audit_event` row with actor/venue/ip/device/trace/before/after; denied actions produce `rbac.denied`; audit is append-only (`vif_app` cannot UPDATE/DELETE) and tenant-scoped.
- [ ] `PT-19` Logs/Sentry/traces redact passwords, secrets, tokens, cookies, authorization headers, MFA secrets, and card fields; no PII in audit/log excerpts; test error route disabled in production.
- [ ] `PT-20` Secrets scan (`node scripts/security-scan.mjs` after build) finds 0 findings; no tracked `.env*`/`*.pem`/`*.key`; production env validation rejects placeholders/short/low-variety secrets.
- [ ] `PT-21` `pnpm audit` / `pnpm audit --audit-level=high` report no high/critical vulnerabilities; verify approved overrides remain necessary and no suspicious packages were added.
- [ ] `PT-22` Payment flows reject/strip PAN/CVV/expiry/track data in payloads and DB; receipts/audit/logs only show provider refs/masked sandbox last4; no real charges occur in sandbox.

### Platform, offline, and operations

- [ ] `PT-23` Socket.IO handshake rejects missing/invalid/revoked tokens and wrong venue; rooms are venue-scoped; replay/presence endpoints enforce venue access; CORS rejects unknown origins.
- [ ] `PT-24` Offline sync outbox/conflict resolution enforces server-authoritative guards, idempotency, and permission checks; stolen-device token revocation and role changes take effect next sync/request.
- [ ] `PT-25` Hub LAN endpoints (if in scope for the engagement) require configured token for cloud sync, bind/scope as documented in `docs/venue-hub.md`, and expose no secrets in logs/status.
- [ ] `PT-26` Database backup/restore and migration role separation verified (`vif_app` non-owner, forced RLS, no superuser app connection); audit/fiscal append-only grants intact after restore.
- [ ] `PT-27` Error responses never expose stack traces, SQL, file paths, or secrets; Sentry reports are scrubbed; 5xx paths page/log safely without PII.
- [ ] `PT-28` Staging deploy checklist: HTTPS/TLS, security headers not stripped by proxy, secure cookies, CORS/Sentry/API origins match, rate limits configured, secrets in platform secret store not `.env`.

## Acceptance mapping

| Criterion | Evidence |
| --- | --- |
| RBAC matrix passes | `packages/domain/src/rbac.test.ts` (matrix shape, role boundaries, read/approval/own/bar evaluation); `tests/integration/security.test.mjs` anonymous 401/cross-tenant 403 sweep across all venue-scoped GET routes plus role cell checks and denied audit rows; existing module integration suites exercise full per-action RBAC; smoke step-029 contracts. |
| Audit covers privileged actions | `PRIVILEGED_AUDIT_ACTIONS` catalog; smoke test asserts privileged action literals remain in API services; integration test asserts `auth.login`/`auth.logout`/`venue.updated`/`rbac.denied` rows with actor/ip/trace, no passwords, and `vif_app` grants only INSERT/SELECT on `audit_event`; `rls.test.mjs` denies UPDATE/DELETE; existing tests cover each domain action. |
| Rate limits on auth/public booking | Domain policy/`evaluateRateLimit` unit tests; API limiter unit tests; integration tests exhaust auth (101st), public booking create (61st), public export (61st), and global (1,001st) buckets asserting `429` + `Retry-After` + RFC 7807 and unaffected second IP; public controllers use shared policy constants. |
| CSP/CORS configured | Domain `security.test.ts` + web `security-headers.test.ts` + API `security.test.ts` unit tests; `next.config.ts` wires `resolveWebSecurityHeaders`; integration tests assert API CSP/security headers on health/errors/SSE/rate-limited responses, strict CORS allowed/denied/preflight, and production CORS/secret validation in `env.test.ts`. |
| No high/critical dependency vulnerabilities | Root `pnpm.overrides` patches transitive PostCSS/node-forge/glob/minimatch/@isaacs and esbuild; `pnpm audit`/`pnpm audit --audit-level=high` return 0 vulnerabilities; `test:security` includes the audit gate. |
| Threat model documented | This document: assets/actors/trust boundaries, 20-threat STRIDE table with mitigations/residuals, and 28-item pen-test checklist (PT-01..PT-28). |

## Verification and tests

```bash
pnpm audit
pnpm test:security
pnpm test -- packages/domain/src/security.test.ts packages/domain/src/rbac.test.ts apps/api/src/env.test.ts apps/api/src/security/security.test.ts apps/web/src/lib/security-headers.test.ts
pnpm test:integration -- security
node scripts/security-scan.mjs
pnpm test
pnpm test:db
pnpm lint
pnpm typecheck
pnpm build
```

- Unit: domain security 8 + domain rbac 4 + API env 3 + API security 3 + web security headers 2.
- Integration: `tests/integration/security.test.mjs` (5 tests: headers/CORS/preflight, auth/public/export limits, global 1,000/min burst, RBAC + cross-tenant sweep + denial audits, mass assignment/injection/webhook forgery/append-only audit/PII-free).
- Smoke: STEP-029 contracts in `tests/smoke.test.ts`.
- No new migration; no live vendor calls; no real card data.
