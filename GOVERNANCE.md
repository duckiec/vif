# Governance

Vif is a community-maintained, pre-1.0 project. This document explains how decisions are made while the repository is opening up for self-hosting.

## Roles

- **Contributors** open issues, propose changes, review each other's work, and help with docs/testing.
- **Maintainers** are repository administrators and active committers trusted to merge changes, manage releases, and enforce the Code of Conduct. Maintainers are listed by GitHub repository permissions/contributor history.
- **Security responders** are maintainers who triage private reports under [`SECURITY.md`](./SECURITY.md).
- **Pilot operators** run the fictional Maison Orme rehearsal or a self-hosted deployment; operational procedures live in `docs/runbooks/`.

## Decision making

- **Routine changes** use lazy consensus: a focused PR with passing checks and no unresolved maintainer objection is merged by a maintainer.
- **Security, data-model/migration, licensing, release-gate, and governance changes** require explicit maintainer approval.
- **Architecture/product changes** must update `PLAN.md` and the decision log; changes that add scope outside the roadmap require a plan update first.
- **License changes** require maintainer consensus and explicit user/owner approval; the current license is the adopted `MIT NON-AI License` in [`LICENSE`](./LICENSE).
- **AI-use permission requests** are reviewed by maintainers according to the license and recorded in writing; silence is not permission.
- **Code of Conduct enforcement** is handled by maintainers using the guidelines in [`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md).

## Releases

- Releases use semantic versioning tags (`vMAJOR.MINOR.PATCH`); the first public release is planned as `v0.1.0` under `STEP-049`.
- A release requires passing CI gates (lint, typecheck, tests, integration, E2E, visual, build) and the release checklist in `PLAN.md` M7.
- Release notes come from `CHANGELOG.md`; artifacts and checksums/SBOMs are produced by the release workflow (STEP-047).
- Pre-1.0 releases may include breaking changes; breaking changes must be called out in the changelog.

## Roadmap and planning

- [`PLAN.md`](./PLAN.md) is the source of truth for milestones, step status, and decisions.
- [`docs/README.md`](./docs/README.md) describes the public documentation boundary.
- Feature proposals should describe the user problem, scope, test/verification approach, and whether they are MVP or post-MVP.

## Amendment

Changes to this document follow the same lazy-consensus process with maintainer approval; material changes should be noted in `CHANGELOG.md`.
