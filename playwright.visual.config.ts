import { defineConfig } from "@playwright/test";

const port = Number(process.env.VIF_STORYBOOK_PORT ?? 6007);
const baseURL = `http://127.0.0.1:${port}`;
// Local runs use installed Edge; CI installs Chromium and sets VIF_VISUAL_BROWSER=default.
const channel = process.env.VIF_VISUAL_BROWSER ?? "msedge";
const channelOption = channel === "default" ? {} : { channel };

const themes = [
  { name: "light", colorScheme: "light" as const },
  { name: "dark", colorScheme: "dark" as const },
];

const scales = [
  { name: "1x", deviceScaleFactor: 1 },
  { name: "2x", deviceScaleFactor: 2 },
];

export default defineConfig({
  testDir: "./tests/visual",
  snapshotPathTemplate: "{testDir}/__screenshots__/{projectName}/{arg}{ext}",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  webServer: {
    command: "node scripts/serve-storybook.mjs",
    url: `${baseURL}/index.json`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
  expect: {
    toHaveScreenshot: {
      maxDiffPixelRatio: 0.001,
      threshold: 0.2,
      animations: "disabled",
      caret: "hide",
      scale: "device",
    },
  },
  use: {
    baseURL,
    ...channelOption,
    viewport: { width: 1280, height: 900 },
    trace: "on-first-retry",
  },
  projects: themes.flatMap((theme) =>
    scales.map((scale) => ({
      name: `${theme.name}-${scale.name}`,
      use: {
        colorScheme: theme.colorScheme,
        deviceScaleFactor: scale.deviceScaleFactor,
      },
      metadata: { theme: theme.name },
    })),
  ),
});
