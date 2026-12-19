import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: [
      "tests/**/*.test.ts",
      "packages/*/src/**/*.test.ts",
      "packages/*/src/**/*.test.tsx",
      "apps/*/src/**/*.test.ts",
      "apps/*/src/**/*.test.tsx",
    ],
    exclude: ["tests/e2e/**", "tests/integration/**", "**/node_modules/**", "**/dist/**"],
    setupFiles: ["./packages/ui/src/test/setup.ts"],
  },
});
