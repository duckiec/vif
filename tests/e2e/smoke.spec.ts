import { expect, test } from "@playwright/test";

// Playwright wiring smoke test. Browser-driven E2E arrives with the app shells (STEP-004).
test("playwright runner is wired", () => {
  expect(typeof process.version).toBe("string");
});
