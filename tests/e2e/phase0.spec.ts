import { expect, test, type Page } from './fixtures';

const APPS = [
  { path: 'm', kind: 'member', name: 'Iron Temple Fitness', color: '#16181D', signin: /Welcome to/ },
  { path: 't', kind: 'trainer', name: 'Iron Temple Coach', color: '#7C5CFF', signin: 'Trainer & staff sign in' },
  { path: 'admin', kind: 'admin', name: 'Iron Temple Admin', color: '#16181D', signin: 'Sign in' },
] as const;

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return errors;
}

test.describe('/dev/ui', () => {
  for (const theme of ['light', 'dark'] as const) {
    test(`renders every component in ${theme}`, async ({ page }, info) => {
      const errors = collectErrors(page);
      await page.addInitScript((t) => localStorage.setItem('gp-theme-site', t), theme);
      await page.goto('/dev/ui');
      await expect(page.getByRole('heading', { name: 'GymPulse UI kit' })).toBeVisible();
      await expect(page.locator('html')).toHaveClass(theme === 'dark' ? /dark/ : /^(?!.*\bdark\b).*$/);
      for (const label of ['Buttons', 'Tags', 'Inputs', 'Charts', 'Table', 'States']) await expect(page.getByText(label, { exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Open sheet' }).click();
      await expect(page.getByRole('dialog', { name: 'Install the app' })).toBeVisible();
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: 'Show toast' }).click();
      await expect(page.getByRole('status')).toContainText('Payment received');
      await page.screenshot({ path: `test-results/dev-ui-${theme}-${info.project.name}.png`, fullPage: true });
      expect(errors).toEqual([]);
    });
  }

  test('theme switch toggles html.dark and persists', async ({ page }) => {
    await page.goto('/dev/ui');
    await page.getByRole('radio', { name: 'Dark' }).click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.reload();
    await expect(page.locator('html')).toHaveClass(/dark/);
  });
});

test.describe('PWA per app', () => {
  test('three manifests with distinct id and scope', async ({ request }) => {
    const ids = new Set<string>();
    for (const a of APPS) {
      const res = await request.get(`/${a.path}/manifest.webmanifest`);
      expect(res.status()).toBe(200);
      expect(res.headers()['content-type']).toContain('application/manifest+json');
      const m = await res.json();
      expect(m.scope).toBe(`/${a.path}/`);
      expect(m.start_url).toBe(`/${a.path}/?source=pwa`);
      expect(m.name).toBe(a.name);
      expect(m.theme_color).toBe(a.color);
      expect(m.display).toBe('standalone');
      ids.add(m.id);
      for (const icon of m.icons) {
        const img = await request.get(icon.src);
        expect(img.status(), icon.src).toBe(200);
        expect(img.headers()['content-type']).toBe('image/png');
      }
    }
    expect(ids.size).toBe(3);
  });

  for (const a of APPS) {
    test(`/${a.path}: links its manifest, registers a worker for its scope, offline page works`, async ({ page, context }) => {
      await page.addInitScript((k) => localStorage.setItem(k, String(Date.now() + 864e6)), `gp-install-snooze-${a.kind}`);
      await page.goto(`/${a.path}/`); // signed out → the guard sends you to sign-in (full navigation)
      await page.waitForURL(`**/${a.path}/signin/`);
      await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', `/${a.path}/manifest.webmanifest`);
      await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
      const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
      expect(new URL(scope).pathname).toBe(`/${a.path}/`);
      await page.reload(); // now controlled by the worker
      await page.waitForFunction(() => !!navigator.serviceWorker.controller);
      await page.goto(`/${a.path}/`); // the app root and sign-in, both fetched online as documents → cached
      await page.waitForURL(`**/${a.path}/signin/`);
      await expect(page.getByRole('heading', { name: a.signin })).toBeVisible();
      await context.setOffline(true);
      await page.goto(`/${a.path}/never-visited-page/`);
      await expect(page.getByRole('heading', { name: 'You’re offline' })).toBeVisible();
      // A page visited online still opens offline (signed out, the app root sends you to sign-in)
      await page.goto(`/${a.path}/signin/`);
      await expect(page.getByRole('heading', { name: a.signin })).toBeVisible();
      // Launch from the home-screen icon: start_url carries ?source=pwa (I-3)
      await page.goto(`/${a.path}/?source=pwa`);
      await expect(page.getByRole('heading', { name: a.signin })).toBeVisible();
      await context.setOffline(false);
      // Sign-out clears cached pages (I-1)
      const left = await page.evaluate(async () => {
        const reg = await navigator.serviceWorker.ready;
        await new Promise<void>((resolve) => {
          const ch = new MessageChannel();
          ch.port1.onmessage = () => resolve();
          reg.active!.postMessage({ type: 'CLEAR_USER_CACHES' }, [ch.port2]);
        });
        return (await caches.keys()).filter((k) => k.startsWith('pages-'));
      });
      expect(left).toEqual([]);
    });
  }

  test('install sheet shows on first open and "Continue in browser" hides it', async ({ page }) => {
    await page.goto('/m');
    const sheet = page.getByRole('dialog', { name: /Install Iron Temple Fitness/ });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('radio', { name: 'Android' })).toBeVisible();
    await expect(sheet.getByRole('radio', { name: 'iPhone' })).toBeVisible();
    await expect(sheet.getByRole('radio', { name: 'Computer' })).toBeVisible();
    await sheet.getByRole('button', { name: 'Continue in browser' }).click();
    await expect(sheet).toBeHidden();
    await page.reload();
    await page.waitForTimeout(1200);
    await expect(sheet).toBeHidden();
    // Snooze is per app: the portal still offers install
    await page.goto('/admin');
    await expect(page.getByRole('dialog', { name: /Install Iron Temple Admin/ })).toBeVisible();
    // and the Install app row reopens it
    await page.goto('/m');
    await page.getByRole('button', { name: 'Install app' }).click();
    await expect(sheet).toBeVisible();
  });
});

test.describe('PWA robustness', () => {
  test('offline page is styled even when nothing but the precache is available (I-2)', async ({ page, context }) => {
    await page.addInitScript(() => localStorage.setItem('gp-install-snooze-member', String(Date.now() + 864e6)));
    await page.goto('/m/signin/');
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    // No reload: the worker never saw this page's CSS
    await context.setOffline(true);
    await page.goto('/m/somewhere-new/');
    const h = page.getByRole('heading', { name: 'You’re offline' });
    await expect(h).toBeVisible();
    expect(await h.evaluate((el) => getComputedStyle(el).fontSize)).toBe('40px');
    expect(await h.evaluate((el) => getComputedStyle(el.closest('main')!).textAlign)).toBe('center');
    await context.setOffline(false);
  });

  test('status bar uses the gym app colour (I-6)', async ({ page }) => {
    await page.goto('/t/');
    await expect(page.locator('meta[name="theme-color"]').first()).toHaveAttribute('content', '#7C5CFF');
  });

  test('auto theme follows a system change on a page without the switch (I-5)', async ({ browser }) => {
    const ctx = await browser.newContext({ colorScheme: 'light' });
    const page = await ctx.newPage();
    await page.goto('/admin/offline/');
    await expect(page.locator('html')).not.toHaveClass(/dark/);
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(page.locator('html')).toHaveClass(/dark/);
    await ctx.close();
  });

  test('install sheet stays hidden after the app was installed (I-4)', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('gp-installed-member', '1'));
    await page.goto('/m/');
    await page.waitForTimeout(1300);
    await expect(page.getByRole('dialog', { name: /Install/ })).toBeHidden();
  });

  test('update toast can be dismissed (I-7)', async ({ page }) => {
    await page.goto('/dev/ui/');
    await page.getByRole('button', { name: 'Update toast' }).click();
    await expect(page.getByRole('status')).toContainText('New version ready');
    await page.getByRole('button', { name: 'Dismiss' }).click();
    await expect(page.getByRole('status')).toHaveCount(0);
  });

  test('interactive controls are at least 44px tall (I-8)', async ({ page }) => {
    await page.goto('/dev/ui/');
    const small = await page.evaluate(() =>
      [...document.querySelectorAll('main button, main [role="switch"], main [role="radio"]')]
        .map((el) => ({ t: (el as HTMLElement).innerText || el.getAttribute('aria-label') || el.tagName, h: el.getBoundingClientRect().height }))
        .filter((x) => x.h > 0 && x.h < 44),
    );
    expect(small).toEqual([]);
  });
});

test.describe('theme and tenant', () => {
  test('auto theme follows a dark system on first paint', async ({ browser }) => {
    const ctx = await browser.newContext({ colorScheme: 'dark' });
    const page = await ctx.newPage();
    await page.goto('/admin');
    await expect(page.locator('html')).toHaveClass(/dark/);
    await ctx.close();
  });

  test('trainer app defaults to the gym trainer theme (dark)', async ({ browser }) => {
    const ctx = await browser.newContext({ colorScheme: 'light' });
    const page = await ctx.newPage();
    await page.goto('/t');
    await expect(page.locator('html')).toHaveClass(/dark/);
    await ctx.close();
  });

  test('unknown gym shows a friendly page', async ({ page }) => {
    await page.goto('/m?gym=nosuchgym');
    await expect(page.getByText('This gym isn’t on GymPulse')).toBeVisible();
    const res = await page.request.get('/m/manifest.webmanifest?gym=nosuchgym');
    expect(res.status()).toBe(404);
  });
});
