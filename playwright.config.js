import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  workers: process.env.CI ? 2 : 3,
  fullyParallel: true,
  timeout: 240_000,
  use: { baseURL: 'http://localhost:4173/Buzzkill/', actionTimeout: 15_000, launchOptions: { args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] } },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } },
  ],
  // Runs against the built site, so a wrong base path fails here. Run `npm run build` first.
  webServer: [
    { command: 'npm run preview', url: 'http://localhost:4173/Buzzkill/', reuseExistingServer: false },
    { command: 'npx peerjs --port 9100 --host 127.0.0.1', url: 'http://127.0.0.1:9100/', reuseExistingServer: false }, // matchmaking for online tests
  ],
});
