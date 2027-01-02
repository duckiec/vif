# Post-v0.1.0 feedback and roadmap

**Status:** Living document, applies after the `v0.1.0` public release (see [`docs/release-notes-v0.1.0.md`](./release-notes-v0.1.0.md) and [`docs/launch-checklist.md`](./launch-checklist.md)). [`PLAN.md`](../PLAN.md) remains the source of truth for milestones, step status, and recorded decisions; this page explains how community feedback turns into roadmap changes.

## Where feedback goes

| Need | Channel |
| --- | --- |
| Reproducible bug | GitHub **Bug report** issue form (`.github/ISSUE_TEMPLATE/bug_report.yml`; labels `bug`, `triage`) |
| Feature / improvement proposal | GitHub **Feature request** issue form (`.github/ISSUE_TEMPLATE/feature_request.yml`; labels `enhancement`, `triage`) |
| Usage/design question, ideas, show-and-tell | GitHub **Discussions** (when enabled: Q&A, Ideas, Show and tell, Announcements) |
| Security vulnerability | Private GitHub Security Advisory per [`SECURITY.md`](../SECURITY.md): **never** a public issue |
| Conduct concern | Process in [`CODE_OF_CONDUCT.md`](../CODE_OF_CONDUCT.md) |
| Licensing or AI-use permission question | Repository maintainers via the public channel described in [`SUPPORT.md`](../SUPPORT.md); never post secrets or private data; not a code PR |
| Live venue emergency | Your venue's own escalation/runbook and support provider: not GitHub issues (see [`SUPPORT.md`](../SUPPORT.md)) |

Before opening an issue, search existing issues/discussions and read [`README.md`](../README.md), [`docs/README.md`](./README.md), and [`SUPPORT.md`](../SUPPORT.md). Include version/tag/commit, environment (OS, Node, pnpm, Docker/WSL, self-host vs optional cloud), what you expected, minimal reproduction steps, and redacted logs/command output. Never paste secrets, tokens, cookies, card data, or real guest/staff PII; use synthetic or fictional data such as Maison Orme.

## Triage and how proposals become roadmap work

1. **Triage:** maintainers apply `triage` and route with labels from the launch taxonomy (`bug`, `enhancement`, `documentation`, `self-host`, `deployment`, `dependencies`, `question`, `needs-repro`, `needs-info`, `good first issue`, `help wanted`). Duplicate or out-of-scope issues are closed with a pointer to the relevant doc/decision. Support is best effort with no SLA ([`SUPPORT.md`](../SUPPORT.md)).
2. **Proposal quality:** a strong feature request describes the restaurant or self-hoster problem, proposed behavior, alternatives, and constraints: French-first (`fr-CA`/`en-CA`), tenant/RLS/RBAC, accessibility, performance, offline/hub behavior, no card data/legal bills, no AI in the critical order/payment/fiscal path, and compatibility with the [`MIT NON-AI License`](../LICENSE). The feature request form asks for these.
3. **Roadmap decision:** routine fixes and docs proceed by lazy consensus; security, data-model/migration, licensing, release-gate, governance, and architecture/product scope changes require explicit maintainer approval per [`GOVERNANCE.md`](../GOVERNANCE.md). Changes outside the current plan require a `PLAN.md` update and decision-log entry first; accepted work gets a GitHub issue/milestone and a `STEP-*`/`PM-*` identifier where appropriate.
4. **Implementation:** follow [`CONTRIBUTING.md`](../CONTRIBUTING.md) (focused branch/PR, tests, docs, French parity, required CI gates). Post-MVP items remain out of the MVP until a recorded planning decision approves them.

## Roadmap after `v0.1.0`

- **v0.1.x (launch hardening and self-host reliability):** fix launch-blocking bugs, docs gaps, accessibility/performance regressions, security advisories, Docker Compose/backup/restore/upgrade issues, and optional cloud-reference corrections reported by real self-hosters. Keep provider defaults local/sandbox and the certified POS/legal-bill boundary unchanged.
- **Pilot learning gate:** the real Maison Orme pilot execution and Gate A/B/C decisions remain open human/on-site work (rehearsal evidence in this repository uses fictional data; see [`docs/scale-decision.md`](./scale-decision.md) and [`docs/post-mvp-backlog.md`](./post-mvp-backlog.md)). Launch feedback does not automatically check pilot gates or approve scale spending.
- **First post-MVP feature: `PM-01` inventory counts, par levels, and recipe-level depletion.** This item is prioritized first in [`docs/post-mvp-backlog.md`](./post-mvp-backlog.md) (score 7; objective: weekly count sheets by storage area, theoretical usage from sales via existing ingredient recipes, variance report, par alerts, manager-only approval with audit, FR/EN accessible UI; estimate ~2 weeks; dependencies: menu costing, ingredient recipes, post-pilot Gate C decision). It starts only after real pilot learnings are reviewed and the planning decision records approval.
- **Later candidates (gated, not commitments):** `PM-06` Native Quebec SRS certification (gated on Gate C/budget and external certification partner), `PM-02` supplier ordering/invoices, `PM-07` multi-location rollup, then `PM-03` loyalty/gift cards, `PM-04` delivery marketplace, `PM-05` advisory AI copilot (never in the critical path; privacy review required), `PM-08` enterprise SSO/webhooks, `PM-09` payroll/labor, and `PM-10` two-way waitlist SMS/deposits. Dependencies and scores are in [`docs/post-mvp-backlog.md`](./post-mvp-backlog.md); new community proposals are evaluated against that table and the constraints above, then the backlog/PLAN are updated if accepted.
- **Not planned by default:** live card processing inside Vif, Vif-issued legal Quebec bills without a certified SRS decision, AI in ordering/payments/fiscal paths, or weakening the license's AI-training restrictions. Requests in these areas need explicit governance/legal review, not just a feature PR.

## Release cadence and version policy

- **Versioning:** semantic versioning tags `vMAJOR.MINOR.PATCH` per [`GOVERNANCE.md`](../GOVERNANCE.md); pre-1.0 releases may contain breaking changes, which must be called out in [`CHANGELOG.md`](../CHANGELOG.md). Keep a changelog entry and upgrade/migration notes for every release. `v0.1.0` is the first public release.
- **Cadence:** no fixed calendar promise. Maintainers cut patch releases for important bug/security fixes and minor releases when meaningful, tested changes land; security fixes target the latest published release tag and `main` (see supported versions in [`SECURITY.md`](../SECURITY.md)). Every release requires the repository CI gates (lint, typecheck, unit, integration, E2E, visual, build plus security/docs/release checks), the launch/checklist gates relevant to the change, and a clean changelog.
- **Release process:** tags trigger the release workflow (`STEP-047`) to publish multi-arch GHCR images (`linux/amd64`, `linux/arm64`) with semver + `latest`, SBOM/provenance, and GitHub release notes derived from `CHANGELOG.md` and release notes; image tags are pinned for production. Use [`docs/launch-checklist.md`](./launch-checklist.md) as the template for launch-level releases and `docs/cloud-reference.md` for optional cloud upgrades/rollback. Self-host operators should back up before upgrading; migrations are forward-only.
- **Licensing questions:** Vif remains under the source-available `MIT NON-AI License` (not OSI-approved) unless a maintainer-approved governance and owner decision changes it (`GOVERNANCE.md`). Questions or separate permission requests go through [`SUPPORT.md`](../SUPPORT.md), are answered in writing, and silence is not permission. Legal counsel review status is tracked in [`docs/launch-checklist.md`](./launch-checklist.md).

## Keeping this page current

After each release or planning review, maintainers update this page, [`docs/post-mvp-backlog.md`](./post-mvp-backlog.md), [`PLAN.md`](../PLAN.md) (status/decision log), and [`CHANGELOG.md`](../CHANGELOG.md) together. Community-facing summaries should link to the canonical docs rather than duplicate status tables.
