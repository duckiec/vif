# Vif - Release, Versioning, and Supply-Chain Policy

> **Status:** Implemented in `STEP-047`. This document is the release/versioning policy and operator reference for the GHCR release pipeline and supply-chain CI. It complements [`docs/ci-cd.md`](./ci-cd.md), [`docs/security.md`](./security.md), and [`CHANGELOG.md`](../CHANGELOG.md).

---

## 1. Versioning and tag policy

Vif follows [Semantic Versioning 2.0.0](https://semver.org/) for release tags and container images.

- **Tag format:** annotated git tags on `main` use `vX.Y.Z` (for example `v0.1.0`), with no leading zeroes and no pre-release suffixes. The release workflow rejects any tag that does not match `^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$`.
- **MAJOR (`X`)**: incompatible API, database, or operational changes. Pre-1.0 releases (`0.y.z`) follow the same tag format; `0.y.0` may still contain breaking changes while the public contract stabilises.
- **MINOR (`Y`)**: backwards-compatible features, new optional configuration, or new capabilities.
- **PATCH (`Z`)**: backwards-compatible bug, security, documentation, or packaging fixes.
- **Immutability:** a published version tag and its `X.Y.Z` images are immutable. Never delete or move a release tag to fix a problem; publish a new patch and document the issue in the changelog.
- **Changelog:** every release adds a `## [X.Y.Z] - YYYY-MM-DD` section to [`CHANGELOG.md`](../CHANGELOG.md) following Keep a Changelog. The release workflow extracts that section for the GitHub release notes and falls back to a generated `git log` summary if the section is missing.
- **Source of truth:** the git tag drives the runtime version. The workflow passes `VIF_VERSION` (`X.Y.Z`, without the `v` prefix), `VIF_RELEASE` (`vX.Y.Z`), and `GITHUB_SHA` (full commit SHA) into the image builds, OCI labels, and smoke checks. Package manifest `version` fields do not replace the release tag.

---

## 2. Release workflow and images

`.github/workflows/release.yml` runs on every pushed `v*` tag. It is serialised per tag (`concurrency: release-${{ github.ref }}`, `cancel-in-progress: false`) so a release cannot be cancelled halfway through publishing images or creating the GitHub release.

| Job | Purpose |
| --- | --- |
| `prepare` | Validates the `vX.Y.Z` tag, extracts/generates release notes, and uploads the notes artifact. |
| `lint` | Required gate: `pnpm lint`. |
| `typecheck` | Required gate: `pnpm typecheck`. |
| `test` | Required gate: `pnpm test` (unit/invariant suite). |
| `test-db` | Required gate: `pnpm test:db` against Postgres 16.16 and Redis 7.4.12 service containers. |
| `security` | Required gate: `pnpm test:security` plus full-history `pnpm test:history` on a full checkout. |
| `docs` | Required gate: `pnpm test:docs` (relative documentation links). |
| `publish` | Matrix build/push of the four multi-arch images after all gates and `prepare` succeed. |
| `release` | Downloads notes/SBOM/provenance assets, writes `SHA256SUMS`, and creates the GitHub release. |

The publish job only starts after every required gate passes (`needs: [lint, typecheck, test, test-db, security, docs, prepare]`). The release job only starts after all four publish matrix legs complete (`needs: [prepare, publish]`).

### Published images

All images are built from the repository root build context with the production Dockerfiles under `apps/*/Dockerfile` and pushed to GitHub Container Registry:

| Component | Image | Dockerfile | Build context |
| --- | --- | --- | --- |
| API | `ghcr.io/duckiec/vif-api` | `apps/api/Dockerfile` | `.` |
| Web | `ghcr.io/duckiec/vif-web` | `apps/web/Dockerfile` | `.` |
| KDS | `ghcr.io/duckiec/vif-kds` | `apps/kds/Dockerfile` | `.` |
| Hub | `ghcr.io/duckiec/vif-hub` | `apps/hub/Dockerfile` | `.` |

Each image is published for **`linux/amd64` and `linux/arm64`** using QEMU and Buildx, and receives these tags from `docker/metadata-action`:

| Tag | Example for `v1.4.2` | Meaning |
| --- | --- | --- |
| `X.Y.Z` | `1.4.2` | Exact immutable release. **Use this (or a digest) for production/self-host pinning.** |
| `X.Y` | `1.4` | Latest release in the minor line; moves on patch releases. |
| `X` | `1` | Latest release in the major line; moves on minor/patch releases. |
| `latest` | `latest` | Latest stable `vX.Y.Z` release. Convenience only; never use in production or compose pinning. |

OCI labels include `org.opencontainers.image.source` (`https://github.com/duckiec/vif`), `org.opencontainers.image.revision` (`GITHUB_SHA`), `org.opencontainers.image.version` (`VIF_VERSION`), `org.opencontainers.image.title`, and `org.opencontainers.image.description`. The build args `VIF_VERSION`, `VIF_RELEASE`, and `GITHUB_SHA` are injected into every image so API logs, `/v1/meta`, Sentry release metadata, web instrumentation, and hub config report the release version.

No custom release secrets or personal access tokens are required: the workflow uses the automatic `GITHUB_TOKEN` with job-scoped `permissions` (`contents: read`, `packages: write`, `id-token: write`, `attestations: write` for publish; `contents: write` for creating the GitHub release).

---

## 3. Supply-chain artifacts and verification

The release job attaches verifiable supply-chain material for each image:

- **Buildx attestations:** `docker/build-push-action` runs with `sbom: true` and `provenance: mode=max`, attaching SBOM and provenance attestations to the pushed image index.
- **GitHub provenance attestation:** `actions/attest-build-provenance@v2` records an OCI-backed SLSA build provenance attestation for each image digest (requires `id-token: write`, `attestations: write`, and `packages: write`).
- **SPDX SBOM assets:** `anchore/sbom-action` (Syft) generates an SPDX JSON SBOM for each digest; the flattened assets `vif-api.spdx.json`, `vif-web.spdx.json`, `vif-kds.spdx.json`, and `vif-hub.spdx.json` are attached to the GitHub release.
- **Provenance records:** `vif-<component>-provenance.txt` lists the image, digest, version, release tag, revision, platforms, and verification command.
- **Checksums:** `SHA256SUMS` covers every attached SBOM and provenance file (run `sha256sum -c SHA256SUMS` after downloading the release assets into one directory).
- **Release notes:** `release-notes.md` contains the changelog section (or generated git-log fallback) plus image names and verification commands.

Verification commands (replace the version/digest as needed):

```bash
# Inspect the multi-arch index and platform digests
docker buildx imagetools inspect ghcr.io/duckiec/vif-api:0.1.0

# Verify GitHub build provenance for the tag (or append @sha256:<digest>)
gh attestation verify oci://ghcr.io/duckiec/vif-api:0.1.0 --repo duckiec/vif

# Inspect the OCI provenance/SBOM attestations attached by Buildx
docker buildx imagetools inspect ghcr.io/duckiec/vif-api:0.1.0 --format '{{ json .Provenance }}'
docker buildx imagetools inspect ghcr.io/duckiec/vif-api:0.1.0 --format '{{ json .SBOM }}'

# Download and verify the release assets
gh release download v0.1.0 --repo duckiec/vif --pattern '*.spdx.json' --pattern '*.txt' --pattern 'SHA256SUMS'
sha256sum -c SHA256SUMS

# Pin by digest in production/self-host configuration
docker pull ghcr.io/duckiec/vif-api@sha256:<digest>
```

---

## 4. Supply-chain CI on pull requests and main

Every pull request and push to `main` runs the existing quality gates (`lint`, `typecheck`, `unit`, `integration`, `e2e`, `visual`, `build`) plus the following supply-chain checks:

| Check | Workflow/job | What it proves |
| --- | --- | --- |
| Docker builds | `.github/workflows/ci.yml` → `docker-build` | Each `apps/{api,web,kds,hub}/Dockerfile` builds on `linux/amd64` with Buildx (no push, GHA cache, same build args/labels as release). |
| Self-host Compose smoke | `ci.yml` → `compose-smoke` | Builds local images tagged `ghcr.io/duckiec/vif-*:ci`, creates an ephemeral `deploy/selfhost/.env` from `deploy/selfhost/.env.example` with freshly generated secrets (`scripts/ci/selfhost-env.mjs`), verifies `docker compose -f deploy/selfhost/compose.yml config`, starts the default profile stack (no S3/MinIO, mail, hub, or observability profiles), waits for the one-shot `migrate` job and API `/readyz`, checks web `/login` (French), KDS on `VIF_KDS_PORT` (default `8082`), and public booking/QR routes (`/book/maison-orme`, `/qr/maison-orme`) on `VIF_HTTP_PORT` (default `8080`), then tears down volumes. |
| Migration/upgrade path | `ci.yml` → `migration-upgrade` | Deploys the previous published release tag image from GHCR when available, then switches `VIF_VERSION` to the current build and re-runs `migrate`; otherwise exercises the same migration/upgrade path on a fresh stack. Verifies idempotent migrations (`docker compose run --rm migrate`), schema table counts do not regress, and the API/web/KDS stay healthy on the existing volume. |
| Secrets scan | `ci.yml` → `secret-scan` | `gitleaks/gitleaks-action` over the full git history plus the repository's own full-history scan (`pnpm test:history`, which uses the shared `SECRET_SCAN_RULES`). |
| Dependency review | `ci.yml` → `dependency-review` | `actions/dependency-review-action` on pull requests, failing on high-severity vulnerable dependency changes. |
| CodeQL | `.github/workflows/codeql.yml` | CodeQL `javascript-typescript` analysis with `security-extended` queries on PRs, `main` pushes, and a weekly schedule; uploads SARIF with `security-events: write`. |
| Dependabot | `.github/dependabot.yml` | Weekly update PRs for the pnpm/npm workspace (`npm` ecosystem at `/`), `github-actions`, and Docker bases/compose files (`/`, `/apps/{api,web,kds,hub}`, `/deploy/selfhost`, `/infra/docker`). |

The Compose smoke environment uses the documented defaults: `VIF_HTTP_PORT=8080`, `VIF_KDS_PORT=8082`, and local drivers `MAIL_DRIVER=log`, `SMS_DRIVER=log`, `PAYMENT_DRIVER=sandbox`, `POS_DRIVER=sandbox`, `STORAGE_DRIVER=local`. Generated secrets exist only on the ephemeral CI runner and `.env` is removed during teardown; no credentials are committed or printed.

All workflow `uses:` references are pinned to stable major versions (matching the existing workflows); Dependabot proposes upgrades so pins stay current. Workflows never contain plaintext credentials: only `${{ secrets.* }}` references and ephemeral `GITHUB_TOKEN` permissions are used.

---

## 5. Repository settings, secrets, and permissions

| Setting | Requirement |
| --- | --- |
| GitHub Actions | Enabled for the repository. Workflow default token permissions can stay read-only; jobs request the scoped permissions they need. |
| GHCR packages | The four `ghcr.io/duckiec/vif-*` packages must be linked to the repository and publicly visible for open-source self-hosting. The first release creates them with the workflow's `packages: write` `GITHUB_TOKEN` permission. |
| Branch/tag protection | Protect `main`; restrict who can push `v*` tags (or add a tag protection rule for `v*`). Mark the CI gates as required checks (see below). |
| Required status checks | Existing: `lint`, `typecheck`, `unit`, `integration`, `e2e`, `visual`, `build`. Add release/supply-chain checks as they become required: `docs`, `secret-scan`, `dependency-review` (PR only), `docker-build`, `compose-smoke`, `migration-upgrade`, and the CodeQL analysis check. |
| GitHub secrets | `GITHUB_TOKEN` is automatic and sufficient for release publishing, attestations, dependency review, and CodeQL. `GITLEAKS_LICENSE` is optional for individual public repositories and required by `gitleaks/gitleaks-action` for organization-owned repositories. Existing cloud-only secrets (`FLY_API_TOKEN`) remain only for the optional Fly.io deploy workflows. |
| Dependabot | Enable Dependabot alerts and security updates; dependency review and Dependabot both require the dependency graph. |
| Code scanning | CodeQL advanced workflow requires code scanning to be available for the repository (public repositories or GitHub Advanced Security). |
| Environments | The release workflow does not require a GitHub environment; tag protection is the approval control. The optional Fly.io `production` environment with reviewers remains configured in `.github/workflows/deploy-production.yml`. |

No release workflow secret should be stored in the repository, `deploy/selfhost/.env.example`, or workflow YAML. Compose smoke secrets are generated at runtime by `scripts/ci/selfhost-env.mjs`.

---

## 6. Rollback and image pinning

- **Pin production/self-host installs** to an exact immutable version tag or digest in `deploy/selfhost/.env` (or the setup-generated environment), for example `VIF_VERSION=0.1.0` for the `X.Y.Z` images. Never deploy `latest`, `X`, or `X.Y` tags to production.
- **Do not retag or delete** published `X.Y.Z` images. The floating aliases (`X.Y`, `X`, `latest`) are convenience tags only; a previous exact version remains pullable.
- **Rollback to a previous image** (code-only rollback): set `VIF_VERSION` (or image digests) to the previous release, pull the pinned images, recreate the application services, and verify `/readyz`, `/login`, and KDS. Do not run an older image against a database that has already applied newer forward migrations without restoring the matching backup; migrations are forward-only.
- **Database rollback:** take a backup before every upgrade. If a release contains an incompatible migration, restore the pre-upgrade database backup along with the previous image tag. Test restores with the backup/restore tooling before relying on them.
- **Security fixes:** release a new patch version rather than mutating an existing tag; document the fixed advisory and rotation requirements in the changelog.

---

## 7. Migrations, upgrades, and demo-seed policy

- **Migrations before traffic:** `deploy/selfhost/compose.yml` runs a one-shot `migrate` service before the API starts (the API waits for successful migration completion). The Fly.io cloud reference uses its `release_command` for the same purpose. CI verifies the Compose path end to end.
- **Upgrade procedure:** back up Postgres and volumes, pin the target `VIF_VERSION=X.Y.Z`, pull the pinned images, let the one-shot `migrate` service complete, wait for API `/readyz`/web `/login`/KDS, and confirm data survived on the named volumes. `ci.yml` (`migration-upgrade`) exercises the same path from the previous published tag when available and re-runs migrations idempotently on an existing volume.
- **No automatic demo seed in production:** `deploy/selfhost/compose.yml` must never run `pnpm db:seed:demo`, `pnpm db:reset:demo`, `--demo`, or `VIF_SEED_DEMO=1`/`true`. The production stack starts with migrations only; first-run operator/venue creation uses the first-run bootstrap flow described in [`docs/bootstrap.md`](./bootstrap.md), and demo/Maison Orme fixtures remain strictly opt-in outside production. CI enforces this with a Compose guard step and writes `VIF_SEED_DEMO=0` into the ephemeral smoke `.env`.
- **Rollback policy:** see section 6; database restores must match the previous backup, and forward fixes are preferred once production data has been written.

---

## 8. Release checklist

1. Merge the release changes to `main` with all required CI and supply-chain checks green.
2. Move the relevant [`CHANGELOG.md`](../CHANGELOG.md) entries under `## [X.Y.Z] - YYYY-MM-DD` and merge that changelog update.
3. Create and push an annotated tag: `git tag -a vX.Y.Z -m "Vif vX.Y.Z" && git push origin vX.Y.Z`.
4. Watch `.github/workflows/release.yml` complete all gates, publish all four multi-arch images, and create the GitHub release with notes, SBOMs, provenance records, and `SHA256SUMS`.
5. Verify at least one published image: `gh attestation verify oci://ghcr.io/duckiec/vif-api:X.Y.Z --repo duckiec/vif` and `docker buildx imagetools inspect ghcr.io/duckiec/vif-api:X.Y.Z`.
6. Run the published-image Compose smoke with the exact pinned tag (fresh volume -> migrate -> `/readyz`, `/login`, KDS, public booking/QR), or rely on the release/CI evidence for the same commit.
7. Announce the release with the pinned version and upgrade/rollback notes; keep `latest` out of production configuration.
