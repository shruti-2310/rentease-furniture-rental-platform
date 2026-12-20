import { defineConfig } from "@playwright/test";

/**
 * Browser end-to-end tests for the seven workflows (see docs/TESTING.md).
 *
 * The API runs with the in-memory database, demo seed data and E2E_TEST_HOOKS=true
 * (time-travel helpers so deliveries and pickups can be completed today).
 * The web app runs from a production build: run `npm run build` first.
 * Locally, already-running servers are reused; start the API with E2E_TEST_HOOKS=true.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 180_000,
  expect: { timeout: 20_000 },
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  use: {
    baseURL: "http://localhost:3000",
    channel: process.env.PW_CHANNEL ?? "chrome",
    viewport: { width: 1280, height: 900 },
    actionTimeout: 20_000,
    navigationTimeout: 60_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: [
    {
      command: "npx tsx server.ts",
      cwd: "../backend",
      url: "http://localhost:5000/api/v1/health",
      env: { E2E_TEST_HOOKS: "true", SEED_DEMO: "true", MONGODB_URI: "" },
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
    {
      command: "npm run start -- -p 3000",
      url: "http://localhost:3000/login",
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
