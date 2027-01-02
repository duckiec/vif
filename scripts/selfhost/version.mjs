import {
  API_CONTRACT_VERSION,
  CLI_VERSION,
  COMPATIBLE_RELEASE,
  COMPOSE_PROJECT,
  DEFAULT_COMPOSE_FILE,
  DEFAULT_ENV_FILE,
  IMAGE_REPOSITORIES,
  IMAGE_TAG_TEMPLATE,
} from "./constants.mjs";

export function getVersionInfo() {
  return {
    cliVersion: CLI_VERSION,
    compatibleRelease: COMPATIBLE_RELEASE,
    composeProject: COMPOSE_PROJECT,
    composeFile: DEFAULT_COMPOSE_FILE,
    envFile: DEFAULT_ENV_FILE,
    imageTagTemplate: IMAGE_TAG_TEMPLATE,
    images: { ...IMAGE_REPOSITORIES },
    apiContractVersion: API_CONTRACT_VERSION,
  };
}

export function formatVersion(info = getVersionInfo()) {
  return [
    `Vif self-host CLI ${info.cliVersion}`,
    `Compatible Vif release: ${info.compatibleRelease}`,
    `Compose project: ${info.composeProject}`,
    `Compose file: ${info.composeFile}`,
    `Default env file: ${info.envFile}`,
    `Image tag: ${info.imageTagTemplate}`,
    `Images: ${Object.values(info.images).join(", ")}`,
    `API contract: ${info.apiContractVersion}`,
  ].join("\n");
}
