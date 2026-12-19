import { expect, test } from "@playwright/test";

// STEP-005: auth, tenancy, and RBAC are covered end to end in auth.spec.ts.
test("playwright runner is wired", () => {
  expect(typeof process.version).toBe("string");
});
