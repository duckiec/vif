# Contributing to Vif

Thanks for helping improve Vif. Vif is a French-first restaurant operating system for Quebec full-service restaurants. The fictional pilot venue (Maison Orme) is our fixed test bed. Do not replace it with real guest, staff, or vendor data.

## Ground rules

- **French first.** Critical UI and service flows must ship in `fr-CA` with `en-CA` parity.
- **Never commit secrets, card data, or real guest/staff PII.** Use `.env.example` placeholders, local-only defaults, and synthetic data.
- **No legal Quebec bill from Vif during the pilot.** The certified POS/SRS issues legal bills; Vif prints non-fiscal receipts only.
- **No cross-tenant access.** New queries must respect tenant/venue scoping, RBAC, and forced Postgres RLS.
- **No AI in the critical order/payment/fiscal path.** Heuristics and explanations only where the plan allows.
- **Tests are required** for behaviour changes, migrations, and security-sensitive paths. Performance, accessibility, compliance, and security gates remain release gates.
- **License compatibility.** By contributing, you agree your contribution is licensed under the repository's [MIT NON-AI License](./LICENSE). Do not submit third-party code or assets unless their license is compatible with that license and you have the right to submit them. Do not submit material you know is intended to train or improve AI models in violation of the license.

## Development setup

Prerequisites: Node `>=22`, pnpm `9.15.9`, and Docker (on Windows, Docker inside WSL).

```bash
pnpm install
pnpm dev:infra
pnpm db:reset:demo           # explicit opt-in fictional Maison Orme demo seed
pnpm --filter api dev        # terminal 1
pnpm --filter web dev        # terminal 2
pnpm --filter tablet web     # terminal 3
pnpm --filter kds dev        # terminal 4
```

`pnpm db:reset:demo` prints local-only credentials once; owner `elise@maison-orme.example` requires the printed TOTP secret. The demo seed is strictly opt-in: plain `pnpm db:reset`/`pnpm db:seed` only apply the safe baseline and never load fictional data automatically. For a real first run use `pnpm db:reset` then `pnpm bootstrap --tenant ... --venue ... --owner ... --username ...` (email optional, no SMTP needed), and `pnpm admin reset-password --identifier <username-or-email>` for offline recovery. See [`docs/bootstrap.md`](./docs/bootstrap.md), [`README.md`](./README.md), and [`docs/README.md`](./docs/README.md).

## Making a change

1. Open or find an issue describing the problem/feature; for security issues follow [`SECURITY.md`](./SECURITY.md) instead.
2. Create a focused branch from `main`.
3. Make the smallest complete change with tests and docs updates.
4. Run relevant checks:
   ```bash
   pnpm lint
   pnpm typecheck
   pnpm test
   pnpm test:db            # DB/API changes
   pnpm test:e2e           # UI/flow changes
   pnpm test:docs
   pnpm test:history
   ```
5. Open a pull request using the template. Describe what changed, why, tests run, and any migration/compliance/a11y impact.

Prefer small PRs that keep the existing style (TypeScript strict, Biome, shared domain contracts, FR/EN catalog parity, no hard-coded JSX copy in shell code). Schema changes require a migration; never rewrite an already-applied migration.

## Commit style

Use short imperative subjects with a type prefix such as `feat:`, `fix:`, `docs:`, `test:`, or `chore:` (e.g. `feat: add self-host compose profile`). Sign off commits (`git commit -s`) to certify the Developer Certificate of Origin when practical. Do not commit generated artifacts, `.env` files, credentials, or local databases.

## Review and conduct

- Be constructive and specific; review behaviour, safety, and tests before style nits.
- Follow [`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md).
- Maintainers use lazy consensus for routine changes and explicit approval for security, licensing, data-model, or release-gate changes; see [`GOVERNANCE.md`](./GOVERNANCE.md).
- Licensing/AI-use permission questions are handled through [`SUPPORT.md`](./SUPPORT.md), not in a code PR.

## Documentation

- Update relevant docs in `docs/` when behaviour or configuration changes.
- Follow the [documentation style guide](./docs/writing-style.md).
- Keep the fictional-data labels on Maison Orme material.
- Check relative links with `pnpm test:docs` and the release basics with `pnpm prelaunch:check`.
