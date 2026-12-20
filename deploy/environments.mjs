/**
 * Deployment environments for Vif (PLAN §3.11). Hosting target is Fly.io in
 * Toronto (`yyz`); preview apps are ephemeral per-PR Fly apps backed by an
 * ephemeral database branch configured through Fly secrets.
 */
export const environments = {
  preview: {
    name: "preview",
    region: "yyz",
    apiConfig: "infra/fly/api.staging.toml",
    webConfig: "infra/fly/web.staging.toml",
    local: { apiPort: 3101, webPort: 3100 },
  },
  staging: {
    name: "staging",
    region: "yyz",
    apiApp: "vif-api-staging",
    webApp: "vif-web-staging",
    apiUrl: "https://staging.api.vif.app",
    webUrl: "https://staging.app.vif.app",
    apiConfig: "infra/fly/api.staging.toml",
    webConfig: "infra/fly/web.staging.toml",
    local: { apiPort: 3101, webPort: 3100 },
  },
  production: {
    name: "production",
    region: "yyz",
    apiApp: "vif-api-production",
    webApp: "vif-web-production",
    apiUrl: "https://api.vif.app",
    webUrl: "https://app.vif.app",
    apiConfig: "infra/fly/api.production.toml",
    webConfig: "infra/fly/web.production.toml",
  },
};

export const requiredStatusChecks = [
  "lint",
  "typecheck",
  "unit",
  "integration",
  "e2e",
  "visual",
  "build",
];

export function previewApps(prNumber) {
  return {
    apiApp: `vif-api-pr-${prNumber}`,
    webApp: `vif-web-pr-${prNumber}`,
    apiUrl: `https://vif-api-pr-${prNumber}.fly.dev`,
    webUrl: `https://vif-web-pr-${prNumber}.fly.dev`,
  };
}
