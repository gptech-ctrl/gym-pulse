import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT ?? 3100);

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 45_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${PORT}`, trace: 'off' },
  projects: [
    { name: 'phone', use: { ...devices['iPhone 15'], browserName: 'chromium', viewport: { width: 393, height: 852 } } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
  ],
  // The app must be built with `pnpm build:e2e` (points it at the stand-in).
  webServer: [
    {
      // Builds the seed template, then serves; each test clones it (tests/e2e/fixtures.ts).
      command: 'bash scripts/db-reset.sh gympulse_e2e_tpl && node scripts/standin/server.ts',
      url: 'http://127.0.0.1:54321/standin/health',
      env: { STANDIN_DB: 'gympulse_e2e', STANDIN_TEMPLATE: 'gympulse_e2e_tpl', STANDIN_SITE_URL: `http://localhost:${PORT}` },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: `pnpm start -p ${PORT}`,
      url: `http://localhost:${PORT}/m/manifest.webmanifest`,
      reuseExistingServer: true,
      timeout: 60_000,
    },
  ],
});
