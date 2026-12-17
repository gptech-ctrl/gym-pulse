import { defineConfig, devices } from '@playwright/test';

// The GitHub Pages build (pnpm build:pages, pointed at the stand-in) served as plain files.
// Build first: NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<stand-in anon> pnpm build:pages
const PORT = Number(process.env.STATIC_PORT ?? 3200);

export default defineConfig({
  testDir: 'tests/e2e-static',
  timeout: 45_000,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${PORT}`, trace: 'off' },
  projects: [{ name: 'phone', use: { ...devices['iPhone 15'], browserName: 'chromium', viewport: { width: 393, height: 852 } } }],
  webServer: [
    {
      command: 'bash scripts/db-reset.sh gympulse_e2e_tpl && node scripts/standin/server.ts',
      url: 'http://127.0.0.1:54321/standin/health',
      env: { STANDIN_DB: 'gympulse_e2e', STANDIN_TEMPLATE: 'gympulse_e2e_tpl', STANDIN_SITE_URL: `http://localhost:${PORT}` },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    { command: `python3 -m http.server ${PORT} --bind 127.0.0.1 --directory out`, url: `http://localhost:${PORT}/m/`, reuseExistingServer: false, timeout: 30_000 },
  ],
});
