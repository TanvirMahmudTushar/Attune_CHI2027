import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end + accessibility tests. They need the Attune API running with the demo clock:
 *   cd backend && ATTUNE_SIMULATED_NOW=2026-04-14T10:45:00+02:00 uv run attune serve
 * Uses the installed Google Chrome (no browser download).
 */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: process.env.ATTUNE_APP ?? "http://localhost:3000",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"], channel: "chrome" } },
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel: "chrome", viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    command: "npm run dev",
    url: "http://localhost:3000",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
