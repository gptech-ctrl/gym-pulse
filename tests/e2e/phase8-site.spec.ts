import { expect, test } from './fixtures';
import { memberSignIn, quiet } from './helpers';

test.beforeEach(async ({ page }) => quiet(page));

test('privacy policy and terms are linked from the site, every sign-in page and the member profile', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Privacy policy' }).click();
  await expect(page.getByRole('heading', { name: 'Privacy policy' })).toBeVisible();
  await expect(page.getByText(/Digital Personal Data Protection Act, 2023/)).toBeVisible();
  await page.getByRole('link', { name: 'Terms' }).first().click();
  await expect(page.getByRole('heading', { name: 'Terms', exact: true })).toBeVisible();

  for (const path of ['/admin/signin/', '/t/signin/', '/m/signin/']) {
    await page.goto(path);
    await expect(page.getByRole('link', { name: 'Privacy policy' })).toHaveAttribute('href', '/privacy/');
    await expect(page.getByRole('link', { name: 'Terms' })).toHaveAttribute('href', '/terms/');
  }

  await memberSignIn(page, '9446022871', '418203');
  await page.waitForURL(/\/m\/$/);
  await page.goto('/m/profile/');
  await expect(page.getByRole('link', { name: 'Privacy policy' })).toBeVisible();
  await expect(page.getByText('Ask the gym for a copy of your data or to delete it.')).toBeVisible();
});

test('health check answers ok when the database is reachable', async ({ request }) => {
  const r = await request.get('/healthz/');
  expect(r.status()).toBe(200);
  expect(await r.json()).toEqual({ ok: true, db: true });
  expect(r.headers()['cache-control']).toBe('no-store');
});

test('signing out clears what was saved for this member on the phone (BUILD-SPEC §18)', async ({ page }) => {
  await memberSignIn(page, '9446022871', '418203');
  await page.waitForURL(/\/m\/$/);
  await expect(page.getByRole('link', { name: /Check in/ }).first()).toBeVisible();
  const saved = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('gp-cache:member:')).length);
  await expect.poll(saved).toBeGreaterThan(0);
  await page.goto('/m/profile/');
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await page.waitForURL(/\/m\/signin\/$/);
  await page.waitForLoadState('load');
  await expect.poll(saved).toBe(0);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('gp-session-member'))).toBeNull();
});

test('home page Sign in: one sign-in for every gym opens the chosen gym\'s app sign-in', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in' }).first().click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await page.getByRole('radio', { name: /Gym admin/ }).check();
  await page.getByLabel('Gym code or link').fill('irontemple');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.waitForURL(/\/admin\/signin\/\?gym=irontemple$/);
});
