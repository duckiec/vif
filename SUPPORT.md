# Support

Vif is a pre-1.0 source-available project. Community support is best effort and provided through the public repository; there is no guaranteed SLA and no requirement to use email or any paid service.

## Before opening an issue

- Read [`README.md`](./README.md), [`docs/README.md`](./docs/README.md), and the relevant docs in [`docs/`](./docs/).
- For local setup: check `pnpm dev:infra`, `pnpm db:reset` (safe baseline) or `pnpm db:reset:demo` (opt-in fictional demo data), `pnpm bootstrap` / `pnpm admin reset-password` ([`docs/bootstrap.md`](./docs/bootstrap.md)), and the API `/health` endpoint.
- For pilot/runbook questions: see [`docs/runbooks/README.md`](./docs/runbooks/README.md) and [`docs/support-runbook.md`](./docs/support-runbook.md).
- For self-host packaging status: see M7 in [`PLAN.md`](./PLAN.md) (Compose/self-host commands land under `STEP-041`..`STEP-049`).

## Where to get help

| Need | Where |
| --- | --- |
| Bug report | Open a GitHub issue using the **Bug report** form |
| Feature request | Open a GitHub issue using the **Feature request** form |
| Usage/design question | Open a GitHub Discussion if enabled, or a bug/feature issue if not |
| Security vulnerability | Follow [`SECURITY.md`](./SECURITY.md) - **never** in a public issue |
| Conduct concern | Follow [`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md) |
| Licensing or AI-use permission | Open a licensing inquiry through the repository maintainers' public contact channel; do not post secrets or private data |
| Pilot operations | Use the fictional contacts in [`docs/runbooks/on-call.md`](./docs/runbooks/on-call.md) as templates; real contacts belong in the private pilot contact sheet |

## What to include

- version/commit/tag and environment (OS, Node, pnpm, Docker/WSL, local vs self-host);
- what you expected and what happened;
- minimal reproduction steps, logs or command output with **secrets, tokens, card data, and guest/staff PII removed**;
- which surface is affected (API, web, tablet, KDS, hub, deployment).

## Service expectations

This is a community project: maintainers may close stale or duplicate issues, and support is not guaranteed. For operational emergencies at a real venue, follow the venue's own escalation/runbook and contact your own support provider; do not rely on GitHub issues for live service emergencies.

## License and AI use

See [`LICENSE`](./LICENSE) and [`README.md`](./README.md). The project uses the **MIT NON-AI License** (source-available, not OSI-approved open source). Requests for AI use or separate terms should go through the maintainers; do not assume permission from an open issue or silence.
