# Runtime configuration and API contracts (STEP-042)

**Step:** `STEP-042 — Runtime configuration and API contracts` (M7).

Vif's runtime edges are configuration-driven so a local, LAN, or self-hosted deployment can set its own URLs, reverse proxy, cookies, and origins without changing code. All defaults work locally with no `.env`; `.env.example` is the complete reference.

## Public URLs and CORS

| Variable | Default | Notes |
| --- | --- | --- |
| `VIF_PUBLIC_WEB_URL` | `http://localhost:3000` | Public manager web origin. **Required in production** (`VIF_ENV=production`), must be `https://` origin without path/query/hash/credentials. |
| `VIF_PUBLIC_API_URL` | `http://127.0.0.1:${API_PORT}` | Public API origin returned by `/v1/meta` and used by clients. **Required in production**, `https://` origin only. |
| `VIF_PUBLIC_KDS_URL` | `http://localhost:5174` (prod: web origin) | Optional public KDS origin; used for CORS derivation and `/v1/meta`. Must be an origin (no path). |
| `VIF_CORS_ORIGINS` | blank | Comma-separated allow-list (`scheme://host[:port]`). If blank, derived from `VIF_PUBLIC_WEB_URL` + `VIF_PUBLIC_KDS_URL`. Wildcards, paths, credentials, and non-HTTPS origins in production are rejected at startup. |
| `VIF_TRUST_PROXY` | `false` | Set `true` (or `1`/`yes`/`on`) only when running behind a trusted Caddy/NGINX/Traefik/Fly proxy that sets `X-Forwarded-*`. Enables Fastify `trustProxy` so `request.ip` and rate limits use the forwarded client IP. |
| `VIF_ALLOW_INSECURE_HTTP` | `false` | **Self-host local/LAN HTTP opt-in.** When `true`, production mode accepts `http://` public URLs/CORS origins and web responses omit `upgrade-insecure-requests`/HSTS so the Compose stack works without a domain/TLS. Set `false` for HTTPS/domain or internet-facing deployments. |

Client/server URL variables:

| Surface | Variable(s) | Notes |
| --- | --- | --- |
| Next.js server proxy | `VIF_API_URL` (alias `API_URL`, fallback `VIF_PUBLIC_API_URL`) | Server-side route handlers call the API directly; browser traffic uses same-origin `/api/*` proxies. |
| Next.js browser CSP/realtime | `NEXT_PUBLIC_API_URL` (or build-time `VIF_PUBLIC_API_URL`) | `next.config.ts` maps `VIF_PUBLIC_API_URL` to `NEXT_PUBLIC_API_URL` and adds the API/WS origin to CSP `connect-src`. |
| Expo tablet | `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_HUB_URL` | Defaults to `http://127.0.0.1:3001`; hub discovery defaults to `http://hub.local:4000`. |
| KDS (Vite build) | `VITE_API_URL` / `VITE_PUBLIC_API_URL`, `VITE_HUB_URL` / `VITE_PUBLIC_HUB_URL` | Defaults to API fallback and `http://hub.local:4000`. |
| Venue Hub | `HUB_CLOUD_API_URL` (fallback `VIF_PUBLIC_API_URL`), `HUB_SYNC_TOKEN` | Hub is LAN-only when `HUB_SYNC_TOKEN` is blank. |

## Provider adapters

Provider driver selection (`MAIL_DRIVER`, `SMS_DRIVER`, `PAYMENT_DRIVER`, `POS_DRIVER`, `STORAGE_DRIVER`), SMTP/S3 environment contracts, local no-account defaults, validation rules, `/v1/meta` capability reporting, and UI not-configured states are documented in `docs/providers.md`. Local defaults are `MAIL_DRIVER=log`, `SMS_DRIVER=log`, `PAYMENT_DRIVER=sandbox`, `POS_DRIVER=sandbox`, `STORAGE_DRIVER=local` with `STORAGE_LOCAL_DIR=.vif-storage`.

## Session cookies

| Variable | Default | Notes |
| --- | --- | --- |
| `VIF_COOKIE_NAME` | `vif_session` | Letters/digits/underscore/hyphen, 1-64 chars. Set the same value for the API and the web build/runtime. |
| `VIF_COOKIE_DOMAIN` | host-only | Optional cookie domain such as `.example.com`; validated at startup. |
| `VIF_COOKIE_SECURE` | `true` when `NODE_ENV=production`, else `false` | Boolean (`true/false`, `1/0`, `yes/no`, `on/off`). Set `true` behind HTTPS proxies even outside production. |

Cookies are `HttpOnly; SameSite=Lax; Path=/`, include `Max-Age`, and add `Domain`/`Secure` per config. The web proxy forwards the API `Set-Cookie` unchanged; the logout fallback clears the same name/domain/secure attributes.

## Health, discovery, and API contract endpoints

| Endpoint | Auth | Behavior |
| --- | --- | --- |
| `GET /health` | public | Compatibility health check: Postgres + Redis dependency checks; `200` when ok, `503` degraded; `Cache-Control: no-store`; rate-limit exempt. |
| `GET /healthz` | public | Process liveness only (`{ status: "ok", service, timestamp, uptimeSeconds }`), always `200`, rate-limit exempt. |
| `GET /readyz` | public | Dependency readiness (Postgres + Redis; same report as `/health`), rate-limit exempt. |
| `GET /v1/meta` | public | Version (`0.1.0`), API contract version (`v1`), release/environment, capabilities (auth, health, realtime transport `/socket.io`, public booking/QR/observability/training), configured adapter driver names (POS/payments/SMS/email/storage, defaults `sandbox`/`sandbox`/`log`/`log`/`local`), public URLs, and docs links. Never exposes secrets or cookie values. |
| `GET /openapi.json` | public | OpenAPI 3 document generated from the Nest controllers. |
| `GET /docs` | public | Self-contained HTML API reference (no external CDN), listing every operation from the OpenAPI document. |

`@vif/api-client` is generated from `docs/openapi.json` (`pnpm api:generate` = build + export OpenAPI + generate client) and exposes `VIF_API_OPERATIONS`, `buildVifApiUrl`, `VifApiClient`, `createVifApiClient`, and `VifApiError`. Run `pnpm api:generate` after changing routes or client auth; `pnpm --filter @vif/api-client build` typechecks the output.

## Reverse proxy, CORS, WebSocket, and SSE notes

- Terminate TLS at the reverse proxy and forward the public host to the API and Next web server.
- Set `VIF_TRUST_PROXY=true` only when requests really come through that trusted proxy; otherwise clients could spoof `X-Forwarded-For` and evade per-IP limits/audit IPs.
- Forward WebSocket upgrades for `/socket.io` and disable response buffering for SSE streams (`/v1/venues/:venueId/floors/events`, `host-board/events`, `menus/events`).
- Allow the browser origins in `VIF_CORS_ORIGINS` or rely on the derived `VIF_PUBLIC_WEB_URL`/`VIF_PUBLIC_KDS_URL` origins. Socket.IO performs its own origin allow-list check using the same runtime origins and credentials.
- Keep `VIF_PUBLIC_WEB_URL`, `VIF_PUBLIC_API_URL`, and the web build-time `NEXT_PUBLIC_API_URL`/`VIF_PUBLIC_API_URL` aligned with the public proxy URLs so CSP, realtime, and cookies all point at the same origins.
- Never expose `/healthz`/`/readyz` dependencies outside the trusted proxy/network in production; they carry no secrets but reveal dependency state.

Example proxy checks (Caddy/nginx): forward `Host`, `X-Forwarded-For`, `X-Forwarded-Proto`, preserve `Upgrade`/`Connection` for `/socket.io`, and pass `Set-Cookie` unchanged.
