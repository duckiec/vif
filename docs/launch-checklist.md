# v0.1.0 launch checklist

**Step:** `STEP-049 — v0.1.0 public launch and optional cloud reference` (M7)
**Use:** Complete this checklist on the exact launch commit before creating the `v0.1.0` tag. Keep evidence (commit hash, command output, links to settings/sign-off) with the release record.

> **Status legend**
> - `[x]` **Repository-ready** — the artifact exists in this repository snapshot and is covered by a local command/test. Re-run every command on the final launch commit; an old check does not certify a new commit.
> - `[ ]` **Open / not verified** — either the item is pending integration, or it is a **human / GitHub-admin / legal action** that automation cannot complete. Writing an item in this file never marks it done.
>
> **Snapshot (2027-01-02, after integrating `STEP-044`..`STEP-049` and live local verification):** repository artifacts for providers, self-host Compose kit/CLI, GHCR release workflow, self-host docs, and v0.1.0 launch notes are integrated and covered by local checks. `STEP-044`/`045`/`046`/`048` are `DONE`; `STEP-047` (live GHCR/CI run) and `STEP-049` (public tag/release) remain `REHEARSAL` items. Live Windows 11 + WSL 2 Docker verification (localhost, local/LAN HTTP) passed for fresh build/up, migrate-before-API, health/meta/login/KDS/public booking/QR, optional hub profile, username bootstrap/login/invite, backup/restore, `doctor`, `hub-token`, and `upgrade --dry-run`; see [`docs/selfhost/verification-matrix.md`](./selfhost/verification-matrix.md). Not yet verified: published GHCR multi-arch images, real `v0.1.0` tag/GitHub Actions run, live upgrade from a prior published tag, native Linux/macOS, HTTPS/ACME domain mode, and second-device LAN. All repository visibility, GitHub settings, label/discussion setup, release tag, optional demo hosting, and legal counsel items require a human owner. Do not launch with any blocking item unchecked.

## 1. Repository-ready baseline (license, community, docs, templates)

- [x] **License file and terms:** [`LICENSE`](../LICENSE) contains the `MIT NON-AI License` with the training/dataset restrictions, and `README.md`, `SUPPORT.md`, `SECURITY.md`, `CONTRIBUTING.md`, and `GOVERNANCE.md` describe it as source-available and **not OSI-approved open source**. Re-check with `node scripts/prelaunch-check.mjs`.
- [x] **Package license metadata:** root `package.json` and all 14 workspace manifests (`apps/*/package.json`, `packages/*/package.json`) declare `"license": "SEE LICENSE IN LICENSE"`; root has repository/homepage/bugs metadata. Checked by `scripts/prelaunch-check.mjs` and `tests/prelaunch-check.test.ts`.
- [x] **Community and security files:** [`README.md`](../README.md), [`CONTRIBUTING.md`](../CONTRIBUTING.md), [`CODE_OF_CONDUCT.md`](../CODE_OF_CONDUCT.md), [`SECURITY.md`](../SECURITY.md), [`SUPPORT.md`](../SUPPORT.md), [`GOVERNANCE.md`](../GOVERNANCE.md), [`CHANGELOG.md`](../CHANGELOG.md), and [`docs/README.md`](./README.md) exist and cover public/internal boundaries and fictional-data labeling.
- [x] **GitHub templates:** `.github/ISSUE_TEMPLATE/config.yml`, `bug_report.yml`, `feature_request.yml`, and `.github/pull_request_template.md` exist; issue forms reference the `bug`, `enhancement`, and `triage` labels that must be created before opening public issues.
- [x] **Launch docs:** [`docs/release-notes-v0.1.0.md`](./release-notes-v0.1.0.md), this checklist, [`docs/cloud-reference.md`](./cloud-reference.md), and [`docs/roadmap.md`](./roadmap.md) exist with honest limitations (license, fictional opt-in demo, certified POS/legal-bill boundary, sandbox vendors, optional cloud).
- [x] **Self-host/release artifacts:** `deploy/selfhost/` Compose kit and images, `scripts/selfhost/` (`pnpm selfhost:*`) CLI, provider drivers (`docs/providers.md`), GHCR release workflow/CI supply-chain checks (`docs/release.md`), and `docs/selfhost/` documentation set exist and are covered by unit/static tests (`tests/selfhost-cli.test.ts`, `tests/selfhost-compose.test.ts`, `tests/release-workflows.test.ts`, `tests/prelaunch-check.test.ts`). Live CI/image/public-release runs remain unchecked below.
- [x] **Existing repository checks:** `scripts/docs-link-check.mjs` (`pnpm test:docs`), `scripts/history-secret-scan.mjs` (`pnpm test:history`), `scripts/security-scan.mjs`, and `scripts/prelaunch-check.mjs` exist and are documented. Final PASS evidence is still required in §3.
- [x] **Issue/PR hygiene:** no real guest/staff/vendor data, card data, or private pilot contacts are included; Maison Orme is clearly labeled fictional in `README.md`, `docs/maison-orme.md`, and seed/demo docs.
- [ ] **Legal counsel review (blocking, human/legal):** counsel has reviewed the adopted `MIT NON-AI License`, contribution terms (including DCO sign-off), privacy/DPA/PIA templates, and public-facing license wording before the repository becomes public. Record the reviewer, date, scope, and any required changes. This was explicitly pending in `STEP-041` and is not satisfied by tests.
- [ ] **License display on GitHub (human/GitHub admin):** confirm the repository license page/badge is presented accurately (GitHub may show "Other" or a custom license rather than an OSI license), and that no page or release post describes Vif as OSI-approved open source.

## 2. Repository visibility, GitHub settings, topics, discussions, labels (human/GitHub admin)

Complete these in the GitHub settings UI (or with `gh`, with placeholders replaced); keep evidence in the release record.

- [ ] **Repository visibility:** change to public only after §1 legal review, §3 scans, and §4 CI/release candidate checks pass. Do not make the repository public early to test workflows.
- [ ] **Repository profile:** description matches the README (`Vif — French-first restaurant OS for Quebec full-service restaurants`), homepage points to the repository README/docs, and the default branch is `main` with a clean working tree.
- [ ] **Topics:** add a useful, honest topic set, for example: `restaurant`, `restaurant-management`, `restaurant-os`, `pos`, `kitchen-display`, `reservations`, `quebec`, `fr-ca`, `self-hosted`, `docker-compose`, `nextjs`, `nestjs`, `postgresql`, `source-available`. Avoid implying OSI open source if the license is not OSI-approved.
- [ ] **Issues:** enabled; blank issues stay disabled via `.github/ISSUE_TEMPLATE/config.yml`; the contact links (docs, private vulnerability report, support/licensing) resolve correctly on the public repo.
- [ ] **Issue label taxonomy:** create labels before enabling public issue forms. Minimum required by the templates: `bug`, `enhancement`, `triage`. Suggested complete set:
  - `bug` (e.g. `d73a4a`) — reproducible defect
  - `enhancement` (e.g. `a2eeef`) — feature/improvement request
  - `triage` (e.g. `fbca04`) — needs maintainer triage (auto-applied by issue forms)
  - `documentation` (e.g. `0075ca`) — docs and examples
  - `self-host` (e.g. `5319e7`) — Compose kit, CLI, setup, backup/restore/upgrade
  - `deployment` (e.g. `1d76db`) — optional cloud/proxy/TLS/deployment reference
  - `dependencies` (e.g. `0366d6`) — dependency updates and advisories
  - `question` (e.g. `d876e3`) — usage/design questions
  - `good first issue` (e.g. `7057ff`) — suitable for new contributors
  - `help wanted` (e.g. `008672`) — maintainers welcome community help
  - `needs-repro` / `needs-info` — cannot reproduce / missing details
  - Keep `security` out of routine public triage for vulnerabilities; security reports must go through private advisories in [`SECURITY.md`](../SECURITY.md).
- [ ] **Discussions:** enable GitHub Discussions with a small category set (Announcements, Q&A, Ideas, Show and tell; optionally Polls), add a welcome/roadmap post, and pin it. `SUPPORT.md` already routes usage/design questions to Discussions if enabled; update it if category names are referenced later.
- [ ] **Security settings:** enable private vulnerability reporting / Security Advisories, confirm `SECURITY.md` is linked and `/.github/ISSUE_TEMPLATE/config.yml` points to the advisories form, enable secret scanning and push protection (public repository), enable Dependabot alerts and security updates, and configure CodeQL/code scanning as wired in `STEP-047`. Confirm no security policy blocks private reports.
- [ ] **Branch protection / ruleset on `main`:** require pull requests and reviews, dismiss stale approvals, require status checks `lint`, `typecheck`, `unit`, `integration`, `e2e`, `visual`, `build` (as in `deploy/environments.mjs`), plus any new required checks from `STEP-047` (security/secret scans, docs/history checks, Docker/Compose smoke). Block force pushes and branch deletion; decide admin enforcement explicitly.
- [ ] **Actions settings and environments:** default `GITHUB_TOKEN` permissions read-only (workflows declare their permissions), restrict unused actions, configure `staging`, `preview`, and `production` environments if using the optional cloud reference, and add required reviewers to `production`. Configure repository secrets (`FLY_API_TOKEN` only if deploying the optional Fly reference; `NEXT_PUBLIC_SENTRY_DSN` optional) through GitHub settings, never in files.
- [ ] **Legacy Fly deploy workflows decision:** `ci.yml` (`deploy-staging`), `deploy-production.yml`, and `preview.yml` deploy to Fly.io when their secrets/environments exist. Either configure `FLY_API_TOKEN`/environments for a hosted reference instance or guard/disable those jobs so the public repository does not show failing deploys or attempt deploys on forks. Required PR checks must not depend on optional deploy jobs.
- [ ] **Release creation / tag (human owner, only after all blocking boxes are checked):**
  ```bash
  git switch main && git pull --ff-only
  git tag -s v0.1.0 -m "Vif v0.1.0"
  git push origin v0.1.0
  gh release view v0.1.0
  ```
  Tagging is a human release decision; agents must not create or push the `v0.1.0` tag. The tag triggers the `STEP-047` release workflow to publish GHCR images, SBOM/provenance, and GitHub release notes from `CHANGELOG.md` + `docs/release-notes-v0.1.0.md`. Verify the release page, notes, and assets before announcing.
- [ ] **Post-publish repository settings:** confirm GHCR package visibility matches the intent (public images for self-hosters), the README quickstart/self-host links resolve on the public default branch, and no draft/duplicate release or tag exists.

## 3. Secrets, history, and data hygiene (blocking)

- [x] **Full history secret scan:** `pnpm test:history` passes on the final integrated history (all commits, including `STEP-044`..`STEP-049`; 0 findings, no forbidden `.env*`/`*.pem`/`*.key` in history). Evidence (2027-01-02, pre-release integration commit): PASS, 92 commits, 1182 historical paths, 405,641 added lines scanned, 0 findings. Re-run on the final launch commit before tagging.
- [x] **Working tree secret scan:** `pnpm build && node scripts/security-scan.mjs` passes (0 findings); `pnpm test:security` passes (security tests + secrets scan + `pnpm audit --audit-level=high` with 0 high/critical vulnerabilities). Evidence (2027-01-02): 0 secrets across 1065 files; 28 unit + 5 integration security tests PASS; `pnpm audit` 0 vulnerabilities. Re-run on the final launch commit.
- [x] **Manual Git/GitHub sweep:** no committed `.env`, keys, tokens, local databases/backups, private pilot contact sheet, real guest/staff PII, unredacted logs, or card data. `.gitignore`/`.gitattributes`/`.dockerignore` still exclude local artifacts. No live vendor secrets in `infra/fly/*.toml`, `.github/workflows/*`, docs, or examples; only placeholders such as `FLY_API_TOKEN` set via secrets. Evidence: `deploy/selfhost/.env` and local `backups/` are gitignored (`/backups/` added to `.gitignore`) and local test artifacts were removed before commit.
- [ ] **If anything is found:** revoke/rotate the credential before any public visibility change; removing it from the tip is not enough if it remains in history. Record incident handling per [`SECURITY.md`](../SECURITY.md).
- [x] **Fictional-data labels:** random/GitHub-visible docs and release notes state that Maison Orme and the demo dataset are fictional and that the demo seed is opt-in (`pnpm db:reset:demo`/`pnpm db:seed:demo` only; default seed never includes demo data). Verify `node scripts/prelaunch-check.mjs` checks the default seed and docs. Evidence (2027-01-02): `pnpm prelaunch:check` PASS 6/6 (`demo-seed-opt-in`, `license-and-claims`, `package-license-metadata`, `docs-links`, `launch-docs`, `required-files`).

## 4. CI, release gates, GHCR images, and fresh-install verification

- [ ] **Required CI gates on the launch commit:** `lint`, `typecheck`, `unit` (`pnpm test`), `integration` (`pnpm test:db`), `e2e`, `visual`, and `build` are green (existing `ci.yml` checks), plus the `STEP-047` additions: `release.yml` on `v*` tags, CodeQL, secret scanning, dependency review, Dependabot, Docker build + Compose smoke, and history/docs/prelaunch checks. If `test:docs`/`test:history`/`prelaunch-check` are wired as PR checks, confirm they are green and required.
- [x] **Contract and docs checks:** `pnpm api:generate` produces no diff (`docs/openapi.json`, `packages/api-client/src/index.ts`), `pnpm test:docs` passes, `node scripts/prelaunch-check.mjs` passes, and `pnpm test:compliance` passes if not already covered by the full gate. Evidence (2027-01-02, final local gate run): `api:generate` 148 paths / 165 operations with no diff; `test:docs` 131 files / 791 links PASS; `prelaunch-check` 6/6 PASS; `test:compliance` 28 unit + 4 integration + PIA/DPA/French audits PASS (2888 FR/EN keys in parity). Re-run on the final launch commit.
- [x] **Version and changelog release prep (coordinator/repository edit):** bumped root and all 14 workspace manifests to `0.1.0`, `/v1/meta` reports `0.1.0`, added the `## [0.1.0] - 2027-01-01` section in [`CHANGELOG.md`](../CHANGELOG.md), and recorded `STEP-041`..`STEP-046`/`STEP-048` `DONE` with `STEP-047`/`STEP-049` `REHEARSAL` (human/live sign-offs pending) in [`PLAN.md`](../PLAN.md)/README.
- [ ] **GHCR multi-arch images:** release workflow publishes `ghcr.io/<owner>/vif-api:v0.1.0`, `ghcr.io/<owner>/vif-web:v0.1.0`, `ghcr.io/<owner>/vif-kds:v0.1.0`, and `ghcr.io/<owner>/vif-hub:v0.1.0` for `linux/amd64` and `linux/arm64` (plus `latest`), with SBOM, provenance/attestation, and release notes. Verify the published manifests/digests and that the images are non-root, healthchecked, and pulled by a pinned `v0.1.0` tag in `deploy/selfhost/compose.yml` (never `latest` for production instructions). Do not hardcode a personal owner or pilot domain in docs/compose; use `<owner>` placeholders or generated config.
- [ ] **Fresh-clone + Compose quickstart (clean machine, no pre-existing `.env`/volumes):** (local Windows 11 + WSL 2 Dockerhost run on 2027-01-02 PASS for build/up, migrate-before-API, health/meta/login/KDS/public booking/QR, optional hub, bootstrap/login/invite, backup/restore, doctor, hub-token, upgrade `--dry-run` — see [`docs/selfhost/verification-matrix.md`](./selfhost/verification-matrix.md); public clean-clone, published GHCR images, native Linux/macOS, HTTPS/ACME, and second LAN device checks remain open.)
  - clone the public repository on a fresh machine and run `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm test`;
  - follow `docs/selfhost/README.md` and `deploy/selfhost/compose.yml` (from `STEP-045`/`STEP-048`): generate config with the self-host CLI/setup (`pnpm selfhost:init --bootstrap`), confirm the one-shot migration job completes **before** the API starts, `GET /readyz` returns healthy, web `/login` loads, KDS is reachable, and public booking/QR pages work;
  - confirm the default stack needs no S3, SMTP, hub, Fly.io, or external vendor account; optional profiles (MinIO, Mailpit/SMTP, hub, observability) can be enabled separately;
  - verify Caddy local/LAN HTTP mode and HTTPS domain mode, WebSocket `/socket.io`, SSE, secure cookies, CORS/proxy headers (`VIF_TRUST_PROXY` only behind the proxy), and no hardcoded production hostnames;
  - verify data persists in named volumes across restarts, production Compose never runs the demo seed, and demo data is only reachable through an explicit demo command/profile;
  - run the `STEP-046` `doctor`, `backup`, `restore` into a fresh volume, and `upgrade` checks (record row counts/hashes and rollback evidence; first release upgrade can use a release-candidate tag).
- [x] **Optional cloud reference sanity:** `node scripts/deploy.mjs staging --dry-run` and `production --dry-run` print the expected `flyctl` commands/health checks without needing secrets; `infra/fly/*.toml` remain template/reference-safe (replace pilot app names/domains in your own deployment; see [`docs/cloud-reference.md`](./cloud-reference.md)). Self-hosting is verified independently and does not require Fly.io. Evidence (2027-01-02): both dry-runs printed `flyctl deploy --remote-only` commands/config paths and health checks with no secrets.

## 5. Optional demo instance (decide explicitly)

- [ ] **Decision recorded:** either "no hosted demo instance for v0.1.0" (mark N/A) or an owner, URL placeholder/domain, budget, and reset schedule are recorded. A hosted demo is optional and not a launch prerequisite for self-hosting.
- [ ] **If hosted:** deploy from the `v0.1.0` images using the fictional demo seed only (`pnpm db:reset:demo` or the documented demo profile), label every page/repo link as a fictional Maison Orme demo, reset data on a schedule, keep all providers in local/log/sandbox mode (no real email/SMS/charges), never reuse local-only credentials from `.env.example`, set strong secrets through the host's secret store, restrict/reset access safely, and monitor cost/usage. Never set `VIF_SEED_DEMO=1` in the default production stack.

## 6. Post-launch feedback path and roadmap

- [ ] **Feedback channels live:** issue forms work with labels, Discussions categories are active, [`SUPPORT.md`](../SUPPORT.md) and [`SECURITY.md`](../SECURITY.md) links resolve, and [`docs/roadmap.md`](./roadmap.md) is linked from the launch/release notes.
- [ ] **Triage owner/cadence:** a maintainer is assigned for issue/discussion triage and security advisory monitoring; labels (`triage`, `bug`, `enhancement`, `needs-repro`, `good first issue`, `help wanted`, `self-host`, `deployment`, `documentation`, `dependencies`, `question`) are ready. No response-time SLA is promised beyond [`SUPPORT.md`](../SUPPORT.md) and [`SECURITY.md`](../SECURITY.md).
- [ ] **Post-release review scheduled:** review feedback at ~1 week and ~30 days after launch, update `CHANGELOG.md`/`PLAN.md`/`docs/roadmap.md` and `docs/post-mvp-backlog.md`, and confirm the next post-MVP step (`PM-01` inventory counts/par levels/recipe depletion) waits for real pilot learnings/Gate C rather than starting automatically.
- [ ] **Announcement accuracy:** public posts describe the license as source-available MIT NON-AI (not OSI-approved), call out the fictional opt-in demo, the certified POS/legal-bill boundary, sandbox vendors, and optional cloud; no unverified legal, fiscal, PCI, or accessibility claims.

## 7. Sign-off (human owners)

Record evidence beside each signature; do not mark human/GitHub-admin items complete from automation alone.

| Area | Owner | Evidence (commit/tag/URL/date) | Status |
| --- | --- | --- | --- |
| Repository artifacts, docs links, prelaunch check | Maintainer / release owner | Launch commit + `prelaunch-check` / `test:docs` output | `[ ]` |
| Secrets/history/security scans | Security responder | `test:security` / `test:history` output | `[ ]` |
| License and contribution terms review | Legal counsel + maintainer | Written review record | `[ ]` |
| GitHub visibility/settings/labels/Discussions/security | Repository admin | Settings evidence | `[ ]` |
| CI gates + GHCR multi-arch release workflow | Maintainer / release owner | CI runs + release/tag evidence | `[ ]` |
| Fresh-clone + Compose backup/restore/upgrade verification | Self-host verifier | Commands/results, environment details | `[ ]` |
| Optional demo instance (or explicit N/A) | Maintainer | Decision record | `[ ]` |
| Post-launch feedback/roadmap published | Maintainer | Discussion/issue/roadmap links | `[ ]` |

**Do not publish the `v0.1.0` release, tag, or public repository until every blocking item above is checked with evidence.**
