import { defineConfig, devices } from '@playwright/test';

// The GitHub Pages build (pnpm build:pages, pointed at the stand-in) served as plain files, under the same
// /<repo>/ path GitHub Pages uses for a repository not named <owner>.github.io.
// Build first: NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<stand-in anon> PAGES_BASE_PATH=/gym-pulse pnpm build:pages
// STATIC_BASE must match the PAGES_BASE_PATH of that build ('' for a site at the top of its address).
const PORT = Number(process.env.STATIC_PORT ?? 3200);
const BASE = (process.env.STATIC_BASE ?? '/gym-pulse').replace(/\/+$/, '');
const ROOT = '.static-serve';
const serve = BASE
  ? `rm -rf ${ROOT} && mkdir -p ${ROOT}${BASE.slice(0, BASE.lastIndexOf('/'))} && ln -s "$PWD/out" ${ROOT}${BASE} && python3 -m http.server ${PORT} --bind 127.0.0.1 --directory ${ROOT}`
  : `python3 -m http.server ${PORT} --bind 127.0.0.1 --directory out`;

export default defineConfig({
  testDir: 'tests/e2e-static',
  timeout: 45_000,
  workers: 1,
  reporter: [['list']],
  // Trailing slash: tests use relative paths ('m/…'), so they work with or without a base.
  use: { baseURL: `http://localhost:${PORT}${BASE}/`, trace: 'off' },
  projects: [{ name: 'phone', use: { ...devices['iPhone 15'], browserName: 'chromium', viewport: { width: 393, height: 852 } } }],
  webServer: [
    {
      command: 'bash scripts/db-reset.sh gympulse_e2e_tpl && node scripts/standin/server.ts',
      url: 'http://127.0.0.1:54321/standin/health',
      env: { STANDIN_DB: 'gympulse_e2e', STANDIN_TEMPLATE: 'gympulse_e2e_tpl', STANDIN_SITE_URL: `http://localhost:${PORT}${BASE}` },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    { command: serve, url: `http://localhost:${PORT}${BASE}/m/`, reuseExistingServer: false, timeout: 30_000 },
  ],
});
