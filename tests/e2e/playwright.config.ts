import { defineConfig, devices } from '@playwright/test';

/**
 * E2E and acceptance tests against a running stack (TEST_STRATEGY.md §5.4).
 * Each test title starts with its Kiwi id, e.g. "TC-E2E-PAT-001 …", so Allure, JUnit XML and
 * Kiwi all show the same identifier.
 *
 *   THERAPLY_WEB_URL  front end   (default http://localhost:4200 — demo stack)
 *   THERAPLY_API_URL  API, for setup through REST (default http://localhost:8080)
 */
export default defineConfig({
  testDir: './specs',
  outputDir: './rapports/artefacts',
  fullyParallel: false,
  // One shared stack and one demo clock: specs must not run side by side.
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 90_000,
  reporter: [
    ['list'],
    ['junit', { outputFile: 'rapports/junit.xml' }],
    ['html', { outputFolder: 'rapports/html', open: 'never' }],
    ['allure-playwright', { resultsDir: 'rapports/allure-results' }],
  ],
  use: {
    baseURL: process.env.THERAPLY_WEB_URL ?? 'http://localhost:4200',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
