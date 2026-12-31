import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  workers: 1,
  timeout: 90_000,
  use: { baseURL: 'http://localhost:4173/Buzzkill/' },
  // Runs against the built site, so a wrong base path fails here. Run `npm run build` first.
  webServer: { command: 'npm run preview', url: 'http://localhost:4173/Buzzkill/', reuseExistingServer: false },
});
