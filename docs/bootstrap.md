# First-run bootstrap and optional email identity (STEP-043)

**Step:** `STEP-043 — First-run bootstrap and optional email identity` (M7).

Vif can be initialized and operated with **no SMTP server, no external identity provider, and no demo data**. The first owner is created by a CLI with a username and password; email is optional everywhere it is needed for login, staff, and invitations.

## Database migration (`0018_auth_bootstrap.sql`)

- `app_user.username` is nullable, unique, lowercase, 3-32 chars (`[a-z0-9][a-z0-9._-]*`); `app_user.email` is now nullable and keeps its unique index.
- `app_user` requires at least one identity (`email` or `username`) via a check constraint. Existing email-only users migrate unchanged with `username = null`.
- `invite.email` is nullable; `invite.username` is added with the same format check and a partial index-friendly `(tenant_id, username)` index. Existing invites keep their email and continue to work.
- No email-verification gate exists on accounts or invitations.

## Bootstrap command

```bash
pnpm bootstrap \
  --tenant "Bistro Exemple" \
  --venue "Salle Principale" \
  --owner "Propriétaire Exemple" \
  --username proprietaire
```

`pnpm bootstrap` (`packages/db/src/bootstrap-cli.ts`):

1. Runs pending migrations (safe on a fresh database).
2. Refuses to run when any tenant already exists, so it cannot overwrite or add demo data to an initialized database.
3. Creates the first tenant, venue (CAD, Quebec default tax profile, `America/Toronto` default timezone), owner account, and tenant-wide `owner` membership in one transaction, with an `auth.bootstrap` audit event (no password).
4. Generates a 24-character one-time password and prints the credentials once. Pass `--password` (or `VIF_BOOTSTRAP_PASSWORD`) to choose your own; supplied passwords are not echoed.

Email is optional: pass `--email`/`VIF_BOOTSTRAP_EMAIL` or omit it. All required fields can also come from `VIF_BOOTSTRAP_TENANT_NAME`, `VIF_BOOTSTRAP_VENUE_NAME`, `VIF_BOOTSTRAP_OWNER_NAME`, and `VIF_BOOTSTRAP_USERNAME` (useful for unattended setup); when run interactively, missing values are prompted.

## Login

`POST /v1/auth/login` accepts either identity:

```json
{ "username": "proprietaire", "password": "..." }
{ "email": "owner@example.ca", "password": "..." }
```

`GET /v1/me` and login/session responses expose `user.username` and `user.email` (either may be `null`). Usernames are normalized to lowercase. The web manager login, KDS sign-in, and tablet host sign-in all use a single “username or email” field: values containing `@` are sent as `email`, everything else as `username`. Existing email logins and scripts sending `{ "email", "password" }` remain compatible.

## Staff and copyable invites

- Staff creation/invites can target an **email**, a **username**, or both. At least one identity is required.
- `POST /v1/tenants/{tenantId}/invites` returns `{ id, email, username, name, role, venueId, expiresAt, token, invitePath: "/invite/<token>" }`. Staff copy that link into any channel they already use; **Vif sends no email automatically** in this step (SMTP delivery is optional in `STEP-044`).
- `GET /v1/auth/invites/{token}` previews the invite (email and/or username, role, venue, tenant).
- `POST /v1/auth/invites/accept` requires identity fields matching what the invite reserved. An email-only invite is accepted with the matching email (existing behavior); a username-only invite is accepted with the matching username; an email-only invite may optionally set a username at acceptance, and a username-only invite may optionally add an email.
- `GET /v1/tenants/{tenantId}/staff` exposes both `email` and `username`; the staff console shows whichever identifiers exist and lets owners/managers create username-only or email-optional invites.

## Admin recovery (no email needed)

```bash
pnpm admin reset-password --identifier proprietaire
pnpm admin reset-password --identifier proprietaire --reset-mfa
pnpm admin reset-password --identifier owner@example.ca --password 'New-Pass-2026!'
```

`pnpm admin reset-password` (`packages/db/src/admin-cli.ts`):

- finds the account by username or email;
- generates a new 24-character password (or accepts `--password`), stores only its Argon2id hash;
- clears `failed_login_attempts` and `locked_until`;
- revokes every active session for the user;
- optionally disables MFA and clears the TOTP secret (`--reset-mfa`);
- writes an `auth.password_reset` audit event (`{ via: "cli", sessionsRevoked, mfaReset }`, never the password);
- prints the generated password once.

## Demo seed is strictly opt-in

The fictional Maison Orme/Bistro Test dataset is opt-in and never runs automatically in production. It is no longer part of the default seed path.

| Command | Result |
| --- | --- |
| `pnpm db:seed` / `pnpm db:reset` | Safe baseline only (`local.baseline` seed marker); no fictional tenants, users, menus, or credentials. |
| `pnpm db:seed:demo` / `pnpm db:reset:demo` | Explicit opt-in to `auth.fixtures`, `feature.flags`, and `maison-orme.dataset` (prints local-only demo credentials once). |
| `pnpm --filter @vif/db seed --demo` / `VIF_SEED_DEMO=1` | Same explicit opt-in for scripted local use. Never set in production. |

The default batch list contains only `local.baseline` regardless of `NODE_ENV`; `--demo`/`VIF_SEED_DEMO` is the only path that includes fictional data. Existing demo-based scripts, E2E fixtures, and pilot tooling explicitly request `demoSeedBatches`.

## Verification

```bash
pnpm test:db   # includes tests/integration/bootstrap.test.mjs (fresh DB bootstrap + username login + admin recovery + migration from email-only users) and demo-seed opt-in assertions
```