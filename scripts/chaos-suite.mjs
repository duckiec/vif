import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * STEP-032 chaos suite runner (`pnpm test:chaos`).
 *
 * Runs the original STEP-019 30-minute WAN outage drill plus the STEP-032
 * reliability scenarios in isolated child processes so each starts with a
 * clean database/api lifecycle. Pass scenario names after `--` to run a
 * subset, e.g. `pnpm test:chaos -- printer-failure terminal-failure`.
 */

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const allScenarios = [
  "wan-outage",
  "hub-restart",
  "printer-failure",
  "terminal-failure",
  "duplicate-order",
  "duplicate-payment",
  "error-budget",
];
const requested = process.argv.slice(2);
const scenarios = requested.length > 0 ? requested : allScenarios;
for (const scenario of scenarios) {
  if (!allScenarios.includes(scenario)) {
    console.error(
      `[chaos:suite] Unknown scenario "${scenario}". Supported: ${allScenarios.join(", ")}`,
    );
    process.exit(2);
  }
}

const startedAt = Date.now();
for (const scenario of scenarios) {
  const script = scenario === "wan-outage" ? "scripts/chaos.mjs" : "scripts/reliability-chaos.mjs";
  console.log(`[chaos:suite] ▶ ${scenario}`);
  const result = spawnSync(process.execPath, [script, scenario], {
    cwd: root,
    stdio: "inherit",
    env: process.env,
  });
  if (result.error) {
    console.error(`[chaos:suite] FAIL ${scenario}: ${result.error.message}`);
    process.exit(1);
  }
  if ((result.status ?? 1) !== 0) {
    console.error(`[chaos:suite] FAIL ${scenario} (exit ${result.status})`);
    process.exit(result.status ?? 1);
  }
  console.log(`[chaos:suite] ✔ ${scenario}`);
}
console.log(
  JSON.stringify(
    {
      suite: "chaos",
      result: "PASS",
      scenarios,
      elapsedMs: Date.now() - startedAt,
    },
    null,
    2,
  ),
);
