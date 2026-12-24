import { defineConfig } from "@playwright/test";

// Local runs use installed Edge; CI installs Chromium and sets VIF_E2E_BROWSER=default.
const e2eChannel = process.env.VIF_E2E_BROWSER ?? "msedge";

export default defineConfig({
  testDir: "./tests/e2e",
  // Specs share deterministic auth fixtures and mutate the same local database.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:3000",
    ...(e2eChannel === "default" ? {} : { channel: e2eChannel }),
    trace: "on-first-retry",
  },
  webServer: [
    {
      // Non-watch tsx entry for Playwright's piped stdin (tsx watch waits on piped input).
      command: "pnpm --filter api serve",
      url: "http://127.0.0.1:3001/health",
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: "pnpm --filter web dev",
      url: "http://localhost:3000/login",
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
    {
      command: "pnpm --filter tablet web",
      url: "http://localhost:8081",
      reuseExistingServer: !process.env.CI,
      timeout: 240_000,
      env: {
        CI: "1",
        EXPO_NO_TELEMETRY: "1",
        EXPO_PUBLIC_API_URL: "http://127.0.0.1:3001",
      },
    },
    {
      command: "pnpm --filter kds dev",
      url: "http://localhost:5174",
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      env: {
        CI: "1",
        VITE_API_URL: "http://127.0.0.1:3001",
      },
    },
  ],
});
