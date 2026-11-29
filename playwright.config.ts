import { defineConfig } from '@playwright/test';

/** The gate replay: Chromium only, as the jury runs it, against the built `dist/` (see tests/gate). */
export default defineConfig({
  testDir: 'tests/gate',
  outputDir: 'test-results',
  fullyParallel: true,
  workers: 4,
  retries: 0,
  forbidOnly: true,
  reporter: 'list',
  timeout: 180_000,
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
