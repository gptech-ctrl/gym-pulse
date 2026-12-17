import { readdirSync } from 'node:fs';
import { expect, test, type Page } from './fixtures';
import { memberSignIn, ownerIn, quiet, trainerIn } from './helpers';

// Security hardening: response headers, a nonce-based Content Security Policy, nothing private served.

const PAGES = ['/', '/register/', '/privacy/', '/m/', '/t/', '/admin/'];

test('every page sends the security headers', async ({ request }) => {
  for (const path of PAGES) {
    const res = await request.get(path, { maxRedirects: 0 });
    const h = res.headers();
    expect(h['x-content-type-options'], path).toBe('nosniff');
    expect(h['x-frame-options'], path).toBe('DENY');
    expect(h['referrer-policy'], path).toBe('strict-origin-when-cross-origin');
    expect(h['strict-transport-security'], path).toMatch(/max-age=\d{8,}; includeSubDomains/);
    expect(h['cross-origin-opener-policy'], path).toBe('same-origin');
    expect(h['permissions-policy'], path).toContain('camera=(self)');
    expect(h['permissions-policy'], path).toContain('microphone=()');
    expect(h['permissions-policy'], path).toContain('geolocation=()');
    const csp = h['content-security-policy'] ?? '';
    for (const d of ["default-src 'self'", "object-src 'none'", "base-uri 'self'", "frame-ancestors 'none'", "form-action 'self'"]) expect(csp, `${path}: ${d}`).toContain(d);
    expect(csp, path).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]{16,}' 'strict-dynamic'/);
    expect(csp, `${path}: inline scripts need the nonce`).not.toMatch(/script-src[^;]*'unsafe-inline'/);
  }
});

test('the script nonce is new on every request', async ({ request }) => {
  const nonce = async () => /'nonce-([^']+)'/.exec((await request.get('/m/')).headers()['content-security-policy'] ?? '')?.[1];
  const [a, b] = [await nonce(), await nonce()];
  expect(a).toBeTruthy();
  expect(a).not.toBe(b);
});

test('the three apps ask search engines not to index them; the public site may be indexed', async ({ request }) => {
  for (const path of ['/m/', '/t/', '/admin/']) expect((await request.get(path)).headers()['x-robots-tag'], path).toBe('noindex, nofollow');
  expect((await request.get('/')).headers()['x-robots-tag']).toBeUndefined();
});

test('private files are never served', async ({ request }) => {
  for (const path of ['/.env', '/.env.local', '/.env.example', '/.git/config', '/.git/HEAD', '/package.json', '/pnpm-lock.yaml',
    '/next.config.ts', '/proxy.ts', '/tsconfig.json', '/supabase/seed.sql', '/supabase/migrations/', '/scripts/db-reset.sh', '/.next/BUILD_ID']) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
  const maps = readdirSync('.next/static', { recursive: true }).map(String).filter((f) => f.endsWith('.map'));
  expect(maps, 'no source maps in the browser bundle').toEqual([]);
});

/** Records every CSP violation the page reports. */
async function watchCsp(page: Page) {
  const seen: string[] = [];
  page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) seen.push(m.text()); });
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => console.error(`Content Security Policy violation: ${e.violatedDirective} ${e.blockedURI}`));
  });
  return seen;
}

test('member, trainer and owner screens run with no CSP violations', async ({ page }) => {
  await quiet(page);
  const seen = await watchCsp(page);
  await page.goto('/');
  await memberSignIn(page, '9446022871', '418203');
  await expect(page.getByRole('navigation')).toBeVisible();
  for (const p of ['/m/workout/', '/m/membership/', '/m/pt/']) { await page.goto(p); await page.waitForLoadState('networkidle'); }
  await ownerIn(page);
  for (const p of ['/admin/members/', '/admin/reports/', '/admin/settings/', '/admin/attendance/qr/']) { await page.goto(p); await page.waitForLoadState('networkidle'); }
  await trainerIn(page);
  await page.waitForLoadState('networkidle');
  expect(seen).toEqual([]);
});
