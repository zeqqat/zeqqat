import { defineConfig, devices } from "@playwright/test";
import { CLOUD_BASE_URL, E2E_BASE_URL, STORAGE_STATE } from "./tests/e2e/constants";

export default defineConfig({
  testDir: "tests/e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["html", { open: "never" }], ["list"], ["github"]] : "list",
  use: {
    baseURL: E2E_BASE_URL,
    storageState: STORAGE_STATE,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      // Starts its own Postgres and test user; see tests/e2e/server.ts.
      command: "pnpm exec tsx tests/e2e/server.ts",
      url: `${E2E_BASE_URL}/api/health`,
      reuseExistingServer: false,
      timeout: 180_000,
      stdout: "pipe",
    },
    // zeqqat.com's edition, open to new accounts, from the production build.
    ...(process.env.CI || process.env.E2E_CLOUD
      ? [{ command: "pnpm exec tsx tests/e2e/cloud-server.ts", url: `${CLOUD_BASE_URL}/api/health`, reuseExistingServer: false, timeout: 180_000, stdout: "pipe" as const }]
      : []),
  ],
});
