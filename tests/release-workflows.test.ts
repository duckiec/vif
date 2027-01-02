import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";

const root = fileURLToPath(new URL("..", import.meta.url));

/** Builds a GitHub Actions expression without triggering template-string lints. */
function gh(expression: string): string {
  return "$" + "{{ " + expression + " }}";
}

/** Builds a shell variable reference such as ${component} without interpolation. */
function shell(name: string): string {
  return "$" + "{" + name + "}";
}

function read(relativePath: string): string {
  return readFileSync(join(root, relativePath), "utf8");
}

interface WorkflowStep {
  name?: string;
  id?: string;
  if?: string;
  uses?: string;
  run?: string;
  with?: Record<string, unknown>;
  env?: Record<string, string>;
}

interface WorkflowJob {
  name?: string;
  needs?: string[] | string;
  if?: string;
  permissions?: Record<string, string> | string;
  strategy?: {
    matrix?: {
      include?: Array<Record<string, unknown>>;
      language?: string[];
    };
  };
  services?: Record<string, unknown>;
  env?: Record<string, string>;
  steps?: WorkflowStep[];
}

interface Workflow {
  name?: string;
  on?: unknown;
  permissions?: Record<string, string> | string;
  concurrency?: { group?: string; "cancel-in-progress"?: boolean };
  env?: Record<string, string>;
  jobs: Record<string, WorkflowJob>;
}

const workflowFiles = [
  ".github/workflows/ci.yml",
  ".github/workflows/release.yml",
  ".github/workflows/codeql.yml",
  ".github/workflows/preview.yml",
  ".github/workflows/deploy-production.yml",
] as const;

function parseWorkflow(relativePath: string): Workflow {
  return parseYaml(read(relativePath)) as Workflow;
}

function requireJob(workflow: Workflow, jobId: string): WorkflowJob {
  const job = workflow.jobs[jobId];
  if (!job) {
    throw new Error(`Missing workflow job: ${jobId}`);
  }
  return job;
}

function needsList(job: WorkflowJob): string[] {
  if (Array.isArray(job.needs)) {
    return job.needs;
  }
  return job.needs ? [job.needs] : [];
}

function jobRuns(job: WorkflowJob): string {
  return (job.steps ?? [])
    .map((step) => step.run ?? "")
    .filter((value) => value.length > 0)
    .join("\n");
}

function jobStepsByUses(job: WorkflowJob, prefix: string): WorkflowStep[] {
  return (job.steps ?? []).filter((step) => (step.uses ?? "").startsWith(prefix));
}

function allSteps(workflow: Workflow): WorkflowStep[] {
  return Object.values(workflow.jobs).flatMap((job) => job.steps ?? []);
}

function jobPermissions(job: WorkflowJob): Record<string, string> {
  return typeof job.permissions === "object" && job.permissions !== null ? job.permissions : {};
}

describe("STEP-047 GHCR release workflow", () => {
  const releaseText = read(".github/workflows/release.yml");
  const release = parseWorkflow(".github/workflows/release.yml");

  it("runs on v* tags only, serialised, with required verification gates", () => {
    const triggers = release.on as {
      push?: { tags?: string[] };
      pull_request?: unknown;
    };
    expect(triggers.push?.tags).toContain("v*");
    expect(triggers.pull_request).toBeUndefined();
    expect(release.concurrency?.group).toContain("release-");
    expect(release.concurrency?.["cancel-in-progress"]).toBe(false);

    const gates: Record<string, string> = {
      lint: "pnpm lint",
      typecheck: "pnpm typecheck",
      test: "pnpm test",
      "test-db": "pnpm test:db",
      security: "pnpm test:security",
      docs: "pnpm test:docs",
    };
    const publish = requireJob(release, "publish");
    const publishNeeds = needsList(publish);
    for (const [jobId, command] of Object.entries(gates)) {
      const job = requireJob(release, jobId);
      expect(jobRuns(job), jobId).toContain(command);
      expect(JSON.stringify(job.steps ?? []), jobId).toContain("actions/checkout@v4");
      expect(JSON.stringify(job.steps ?? []), jobId).toContain("pnpm/action-setup@v4");
      expect(JSON.stringify(job.steps ?? []), jobId).toContain("actions/setup-node@v4");
      if (jobId !== "docs") {
        expect(jobRuns(job), jobId).toContain("pnpm install --frozen-lockfile");
      }
      expect(publishNeeds, jobId).toContain(jobId);
    }
    expect(publishNeeds).toContain("prepare");

    for (const serviceJob of ["test-db", "security"]) {
      const services = requireJob(release, serviceJob).services ?? {};
      expect(Object.keys(services), serviceJob).toEqual(
        expect.arrayContaining(["postgres", "redis"]),
      );
      const serialized = JSON.stringify(services);
      expect(serialized, serviceJob).toContain("postgres:16.16-alpine");
      expect(serialized, serviceJob).toContain("redis:7.4.12-alpine");
      expect(requireJob(release, serviceJob).env?.DATABASE_URL).toContain("postgresql://");
      expect(requireJob(release, serviceJob).env?.REDIS_URL).toContain("redis://");
    }

    const security = requireJob(release, "security");
    expect(jobRuns(security)).toContain("pnpm test:history");
    expect(JSON.stringify(security.steps ?? [])).toContain("fetch-depth");
  });

  it("validates vX.Y.Z tags and extracts changelog release notes with a fallback", () => {
    const prepare = requireJob(release, "prepare");
    const runs = jobRuns(prepare);
    expect(runs).toContain("VIF_TAG");
    expect(runs).toContain("^v(0|[1-9]\\d*)\\.(0|[1-9]\\d*)\\.(0|[1-9]\\d*)$");
    expect(runs).toContain("CHANGELOG.md");
    expect(runs).toContain("release-notes/release-notes.md");
    expect(runs).toContain("git");
    expect(runs).toContain("ghcr.io/duckiec/vif-api");
    expect(runs).toContain("gh attestation verify");
    expect(JSON.stringify(prepare.steps ?? [])).toContain("actions/upload-artifact@v4");
  });

  it("publishes four multi-arch GHCR images with semver + latest tags and OCI labels", () => {
    const publish = requireJob(release, "publish");
    expect(jobPermissions(publish)).toMatchObject({
      contents: "read",
      packages: "write",
      "id-token": "write",
      attestations: "write",
    });

    const matrixEntries = publish.strategy?.matrix?.include ?? [];
    const expectedImages: Array<[string, string]> = [
      ["ghcr.io/duckiec/vif-api", "apps/api/Dockerfile"],
      ["ghcr.io/duckiec/vif-web", "apps/web/Dockerfile"],
      ["ghcr.io/duckiec/vif-kds", "apps/kds/Dockerfile"],
      ["ghcr.io/duckiec/vif-hub", "apps/hub/Dockerfile"],
    ];
    expect(matrixEntries).toHaveLength(4);
    for (const [image, dockerfile] of expectedImages) {
      expect(matrixEntries).toContainEqual(expect.objectContaining({ image, dockerfile }));
      expect(releaseText).toContain(image);
      expect(releaseText).toContain(dockerfile);
    }

    expect(publish.env?.VIF_VERSION).toContain("prepare.outputs.version");
    expect(publish.env?.VIF_RELEASE).toContain("github.ref_name");
    expect(publish.env?.GITHUB_SHA).toContain("github.sha");

    const qemu = jobStepsByUses(publish, "docker/setup-qemu-action@")[0];
    const buildx = jobStepsByUses(publish, "docker/setup-buildx-action@")[0];
    const login = jobStepsByUses(publish, "docker/login-action@")[0];
    const metadata = jobStepsByUses(publish, "docker/metadata-action@")[0];
    const build = jobStepsByUses(publish, "docker/build-push-action@")[0];
    expect(qemu?.uses).toBe("docker/setup-qemu-action@v3");
    expect(buildx?.uses).toBe("docker/setup-buildx-action@v3");
    expect(login?.uses).toBe("docker/login-action@v3");
    expect(login?.with?.registry).toBe("ghcr.io");
    expect(login?.with?.username).toBe(gh("github.actor"));
    expect(login?.with?.password).toBe(gh("secrets.GITHUB_TOKEN"));
    expect(metadata?.uses).toBe("docker/metadata-action@v5");
    expect(build?.uses).toBe("docker/build-push-action@v6");

    const metadataTags = String(metadata?.with?.tags ?? "");
    expect(metadataTags).toContain("type=semver,pattern={{version}}");
    expect(metadataTags).toContain("type=semver,pattern={{major}}.{{minor}}");
    expect(metadataTags).toContain("type=semver,pattern={{major}}");
    expect(metadataTags).toContain("type=raw,value=latest");
    const metadataLabels = String(metadata?.with?.labels ?? "");
    expect(metadataLabels).toContain(
      "org.opencontainers.image.source=https://github.com/duckiec/vif",
    );
    expect(metadataLabels).toContain(`org.opencontainers.image.revision=${gh("github.sha")}`);
    expect(metadataLabels).toContain("org.opencontainers.image.version=");
    expect(metadata?.with?.images).toBe(gh("matrix.image"));

    expect(build?.with?.context).toBe(".");
    expect(build?.with?.file).toBe(gh("matrix.dockerfile"));
    expect(String(build?.with?.platforms ?? "")).toContain("linux/amd64");
    expect(String(build?.with?.platforms ?? "")).toContain("linux/arm64");
    expect(build?.with?.push).toBe(true);
    expect(build?.with?.sbom).toBe(true);
    expect(build?.with?.provenance).toBe("mode=max");
    const buildArgs = String(build?.with?.["build-args"] ?? "");
    expect(buildArgs).toContain(`VIF_VERSION=${gh("needs.prepare.outputs.version")}`);
    expect(buildArgs).toContain(`VIF_RELEASE=${gh("github.ref_name")}`);
    expect(buildArgs).toContain(`GITHUB_SHA=${gh("github.sha")}`);
    expect(buildArgs).not.toMatch(/latest/i);
  });

  it("generates SBOMs, provenance attestations, and attaches them to the GitHub release", () => {
    const publish = requireJob(release, "publish");
    const attest = jobStepsByUses(publish, "actions/attest-build-provenance@")[0];
    expect(attest?.uses).toBe("actions/attest-build-provenance@v2");
    expect(attest?.with?.["subject-name"]).toBe(gh("matrix.image"));
    expect(attest?.with?.["subject-digest"]).toBe(gh("steps.build.outputs.digest"));
    expect(attest?.with?.["push-to-registry"]).toBe(true);

    const sbom = jobStepsByUses(publish, "anchore/sbom-action@")[0];
    expect(sbom?.uses).toBe("anchore/sbom-action@v0");
    expect(String(sbom?.with?.image)).toContain("steps.build.outputs.digest");
    expect(sbom?.with?.format).toBe("spdx-json");
    expect(String(sbom?.with?.["output-file"])).toContain("sbom/");

    const publishRuns = jobRuns(publish);
    expect(publishRuns).toContain("provenance/");
    expect(publishRuns).toContain(`digest=${gh("steps.build.outputs.digest")}`);
    expect(publishRuns).toContain("verify=gh attestation verify oci://");
    expect(JSON.stringify(publish.steps ?? [])).toContain("actions/upload-artifact@v4");

    const releaseJob = requireJob(release, "release");
    expect(needsList(releaseJob)).toEqual(expect.arrayContaining(["prepare", "publish"]));
    expect(jobPermissions(releaseJob)).toMatchObject({ contents: "write" });
    const downloadSteps = jobStepsByUses(releaseJob, "actions/download-artifact@");
    expect(downloadSteps).toHaveLength(2);
    const assetsDownload = downloadSteps.find((step) => step.with?.pattern === "release-assets-*");
    expect(assetsDownload?.with?.["merge-multiple"]).toBe(true);
    const notesDownload = downloadSteps.find((step) => step.with?.name === "release-notes");
    expect(notesDownload).toBeDefined();

    const releaseRuns = jobRuns(releaseJob);
    expect(releaseRuns).toContain("sha256sum");
    expect(releaseRuns).toContain("SHA256SUMS");
    expect(releaseRuns).toContain(`vif-${shell("component")}.spdx.json`);
    const ghRelease = jobStepsByUses(releaseJob, "softprops/action-gh-release@")[0];
    expect(ghRelease?.uses).toBe("softprops/action-gh-release@v2");
    expect(ghRelease?.with?.tag_name).toBe(gh("github.ref_name"));
    expect(ghRelease?.with?.body_path).toBe("release-notes/release-notes.md");
    const files = String(ghRelease?.with?.files ?? "");
    expect(files).toContain("release-files/*.spdx.json");
    expect(files).toContain("release-files/*-provenance.txt");
    expect(files).toContain("release-files/SHA256SUMS");
    expect(ghRelease?.with?.draft).toBe(false);
    expect(ghRelease?.with?.prerelease).toBe(false);
  });
});

describe("STEP-047 supply-chain CI", () => {
  const ci = parseWorkflow(".github/workflows/ci.yml");
  const ciTriggers = ci.on as {
    pull_request?: unknown;
    push?: { branches?: string[] };
  };

  it("keeps existing gates and adds docs, secret scan, and PR dependency review", () => {
    expect(ciTriggers.pull_request).toBeDefined();
    expect(ciTriggers.push?.branches).toContain("main");

    const docs = requireJob(ci, "docs");
    expect(jobRuns(docs)).toContain("pnpm test:docs");

    const secretScan = requireJob(ci, "secret-scan");
    const gitleaks = jobStepsByUses(secretScan, "gitleaks/gitleaks-action@")[0];
    expect(gitleaks?.uses).toBe("gitleaks/gitleaks-action@v2");
    expect(gitleaks?.env?.GITHUB_TOKEN).toBe(gh("secrets.GITHUB_TOKEN"));
    expect(gitleaks?.env?.GITLEAKS_LICENSE).toBe(gh("secrets.GITLEAKS_LICENSE"));
    expect(JSON.stringify(secretScan.steps ?? [])).toContain("fetch-depth");
    expect(jobRuns(secretScan)).toContain("pnpm test:history");

    const dependencyReview = requireJob(ci, "dependency-review");
    expect(dependencyReview.if).toContain("pull_request");
    const reviewStep = jobStepsByUses(dependencyReview, "actions/dependency-review-action@")[0];
    expect(reviewStep?.uses).toBe("actions/dependency-review-action@v4");
    expect(reviewStep?.with?.["fail-on-severity"]).toBe("high");
  });

  it("builds all four Dockerfiles and runs a fresh self-host Compose smoke with default profiles", () => {
    const dockerBuild = requireJob(ci, "docker-build");
    const matrixEntries = dockerBuild.strategy?.matrix?.include ?? [];
    for (const [name, dockerfile] of [
      ["api", "apps/api/Dockerfile"],
      ["web", "apps/web/Dockerfile"],
      ["kds", "apps/kds/Dockerfile"],
      ["hub", "apps/hub/Dockerfile"],
    ]) {
      expect(matrixEntries).toContainEqual(expect.objectContaining({ name, dockerfile }));
    }
    const dockerStep = jobStepsByUses(dockerBuild, "docker/build-push-action@")[0];
    expect(dockerStep?.uses).toBe("docker/build-push-action@v6");
    expect(dockerStep?.with?.push).toBe(false);
    expect(String(dockerStep?.with?.["build-args"] ?? "")).toContain("VIF_VERSION=ci");
    expect(String(dockerStep?.with?.["build-args"] ?? "")).toContain("GITHUB_SHA=");

    const smoke = requireJob(ci, "compose-smoke");
    expect(needsList(smoke)).toContain("docker-build");
    expect(smoke.env?.VIF_HTTP_PORT).toBe("8080");
    expect(smoke.env?.VIF_KDS_PORT).toBe("8082");
    const smokeRuns = jobRuns(smoke);
    expect(smokeRuns).toContain("scripts/ci/selfhost-env.mjs");
    expect(smokeRuns).toContain("deploy/selfhost/compose.yml");
    expect(smokeRuns).toContain("docker compose");
    expect(smokeRuns).toContain("config >/dev/null");
    expect(smokeRuns).toContain("up -d");
    expect(smokeRuns).toContain("down -v --remove-orphans");
    expect(smokeRuns).toContain("/readyz");
    expect(smokeRuns).toContain("/login");
    expect(smokeRuns).toContain("/book/maison-orme");
    expect(smokeRuns).toContain("/qr/maison-orme");
    expect(smokeRuns).toContain("VIF_KDS_PORT");
    expect(smokeRuns).toContain(`apps/${shell("component")}/Dockerfile`);
    expect(smokeRuns).toContain(`ghcr.io/duckiec/vif-${shell("component")}`);
    expect(smokeRuns).toContain("db:seed:demo");
    expect(smokeRuns).toContain("VIF_SEED_DEMO");
    expect(smokeRuns).toContain("hub|minio");
    expect(smokeRuns).toContain("rm -f deploy/selfhost/.env");

    const prepareEnvScript = read("scripts/ci/selfhost-env.mjs");
    for (const contract of [
      "deploy/selfhost/.env.example",
      "deploy/selfhost/.env",
      "randomBytes(32)",
      "AUTH_JWT_SECRET",
      "INTEGRATION_ENCRYPTION_KEY",
      "LIGHTSPEED_WEBHOOK_SECRET",
      "MONERIS_WEBHOOK_SECRET",
      "TWILIO_WEBHOOK_SECRET",
      "POSTMARK_WEBHOOK_SECRET",
      "POSTGRES_PASSWORD",
      "DATABASE_URL",
      "VIF_VERSION",
      "VIF_RELEASE",
      'VIF_HTTP_PORT: "8080"',
      'VIF_KDS_PORT: "8082"',
      'MAIL_DRIVER: "log"',
      'SMS_DRIVER: "log"',
      'PAYMENT_DRIVER: "sandbox"',
      'POS_DRIVER: "sandbox"',
      'STORAGE_DRIVER: "local"',
      'VIF_SEED_DEMO: "0"',
    ]) {
      expect(prepareEnvScript, contract).toContain(contract);
    }
  });

  it("exercises the migration/upgrade path against an existing volume", () => {
    const upgrade = requireJob(ci, "migration-upgrade");
    expect(needsList(upgrade)).toContain("docker-build");
    const runs = jobRuns(upgrade);
    expect(runs).toContain("scripts/ci/selfhost-env.mjs");
    expect(runs).toContain("git tag --list 'v*'");
    expect(runs).toContain("docker buildx imagetools inspect");
    expect(runs).toContain("sed -i");
    expect(runs).toContain("run --rm migrate");
    expect(runs).toContain("--force-recreate");
    expect(runs).toContain("table_count");
    expect(runs).toContain("/readyz");
    expect(runs).toContain("down -v --remove-orphans");
    expect(runs).toContain("rm -f deploy/selfhost/.env");
  });

  it("runs CodeQL for TypeScript/JavaScript and configures Dependabot for all ecosystems", () => {
    const codeqlText = read(".github/workflows/codeql.yml");
    const codeql = parseWorkflow(".github/workflows/codeql.yml");
    const triggers = codeql.on as {
      push?: { branches?: string[] };
      pull_request?: unknown;
      schedule?: Array<{ cron?: string }>;
    };
    expect(triggers.push?.branches).toContain("main");
    expect(triggers.pull_request).toBeDefined();
    expect(triggers.schedule?.[0]?.cron).toBeTruthy();

    const analyze = requireJob(codeql, "analyze");
    expect(jobPermissions(analyze)).toMatchObject({
      actions: "read",
      contents: "read",
      "security-events": "write",
    });
    expect(analyze.strategy?.matrix?.language).toContain("javascript-typescript");
    const init = jobStepsByUses(analyze, "github/codeql-action/init@")[0];
    const finish = jobStepsByUses(analyze, "github/codeql-action/analyze@")[0];
    expect(init?.uses).toBe("github/codeql-action/init@v3");
    expect(init?.with?.languages).toBe(gh("matrix.language"));
    expect(init?.with?.queries).toBe("security-extended");
    expect(finish?.uses).toBe("github/codeql-action/analyze@v3");
    expect(codeqlText).toContain("javascript-typescript");

    const dependabot = parseYaml(read(".github/dependabot.yml")) as {
      version: number;
      updates: Array<{
        "package-ecosystem": string;
        directory: string;
        schedule?: { interval?: string };
      }>;
    };
    expect(dependabot.version).toBe(2);
    const ecosystems = new Set(dependabot.updates.map((entry) => entry["package-ecosystem"]));
    expect(ecosystems).toEqual(new Set(["npm", "github-actions", "docker"]));
    for (const entry of dependabot.updates) {
      expect(entry.schedule?.interval).toBe("weekly");
    }
    expect(dependabot.updates).toContainEqual(
      expect.objectContaining({ "package-ecosystem": "npm", directory: "/" }),
    );
    expect(dependabot.updates).toContainEqual(
      expect.objectContaining({ "package-ecosystem": "github-actions", directory: "/" }),
    );
    const dockerDirectories = dependabot.updates
      .filter((entry) => entry["package-ecosystem"] === "docker")
      .map((entry) => entry.directory);
    for (const directory of [
      "/",
      "/apps/api",
      "/apps/web",
      "/apps/kds",
      "/apps/hub",
      "/deploy/selfhost",
      "/infra/docker",
    ]) {
      expect(dockerDirectories, directory).toContain(directory);
    }
  });

  it("pins actions to tags/SHAs, avoids plaintext secrets, and keeps the release gate list intact", () => {
    for (const file of workflowFiles) {
      const workflow = parseWorkflow(file);
      for (const step of allSteps(workflow)) {
        if (!step.uses) {
          continue;
        }
        expect(step.uses, `${file} ${step.uses}`).toMatch(
          /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_./-]+@(?:v\d+|[a-f0-9]{40})$/,
        );
        expect(step.uses, `${file} ${step.uses}`).not.toMatch(/@(?:main|master|latest)$/);
      }
    }

    const plaintextSecretPatterns: Array<[string, RegExp]> = [
      ["GitHub token", /gh[pousr]_[A-Za-z0-9]{20,}/],
      ["GitHub fine-grained PAT", /github_pat_[A-Za-z0-9_]{20,}/],
      ["AWS access key", /AKIA[0-9A-Z]{16}/],
      ["private key block", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
      ["Slack token", /xox[baprs]-[A-Za-z0-9-]{10,}/],
      ["Stripe live key", /sk_live_[A-Za-z0-9]{10,}/],
    ];
    for (const file of workflowFiles) {
      const source = read(file);
      for (const [label, pattern] of plaintextSecretPatterns) {
        expect(source, `${file} contains ${label}`).not.toMatch(pattern);
      }
    }
    expect(read(".github/workflows/release.yml")).not.toContain("secrets.FLY_API_TOKEN");
    expect(read(".github/workflows/codeql.yml")).not.toContain("secrets.");
  });
});

describe("STEP-047 release policy documentation", () => {
  const policy = read("docs/release.md");

  it("documents semver tags, image tags, multi-arch builds, and verification commands", () => {
    for (const contract of [
      "vX.Y.Z",
      "Semantic Versioning",
      "ghcr.io/duckiec/vif-api",
      "ghcr.io/duckiec/vif-web",
      "ghcr.io/duckiec/vif-kds",
      "ghcr.io/duckiec/vif-hub",
      "apps/api/Dockerfile",
      "apps/web/Dockerfile",
      "apps/kds/Dockerfile",
      "apps/hub/Dockerfile",
      "linux/amd64",
      "linux/arm64",
      "latest",
      "SBOM",
      "provenance",
      "gh attestation verify",
      "docker buildx imagetools inspect",
      "VIF_VERSION",
      "VIF_RELEASE",
      "GITHUB_SHA",
    ]) {
      expect(policy, contract).toContain(contract);
    }
  });

  it("documents rollback, migrations, no demo seed, and required GitHub settings/secrets", () => {
    for (const contract of [
      "Rollback",
      "pin",
      "migration",
      "VIF_SEED_DEMO",
      "db:seed:demo",
      "VIF_HTTP_PORT=8080",
      "VIF_KDS_PORT=8082",
      "MAIL_DRIVER=log",
      "STORAGE_DRIVER=local",
      "GITHUB_TOKEN",
      "GITLEAKS_LICENSE",
      "packages: write",
      "id-token: write",
      "attestations: write",
      "security-events: write",
      "Dependabot",
      "CodeQL",
      "compose-smoke",
      "migration-upgrade",
      "deploy/selfhost/compose.yml",
      "CHANGELOG.md",
    ]) {
      expect(policy, contract).toContain(contract);
    }
  });
});
