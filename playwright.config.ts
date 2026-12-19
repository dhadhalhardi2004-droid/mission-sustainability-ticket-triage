import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "*.spec.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 45_000,
  expect: { timeout: 8_000 },
  reporter: "list",
  outputDir: "test-results/e2e",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://127.0.0.1:3300",
    browserName: "chromium",
    headless: true,
    launchOptions: { executablePath: process.env.E2E_CHROME_EXECUTABLE },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
});
