import { expect, test } from '../e2e/fixtures';

// Paths are relative ('m/…', no leading slash) so they resolve under the site's base (/gym-pulse/ by default).
const base = (baseURL: string | undefined) => new URL(baseURL ?? 'http://localhost/').pathname.replace(/\/$/, '');

// One static site, every gym: the page picks its gym from ?gym= and remembers it on the phone.
test('the link picks the gym and the phone remembers it', async ({ page }) => {
  await page.goto('m/?gym=IronTemple');
  await expect(page.getByText(/Iron Temple/).first()).toBeVisible();
  await page.goto('m/');
  await expect(page.getByText(/Iron Temple/).first()).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('gp-gym'))).toBe('irontemple');
});

test('an unknown gym in the link shows gym not found, never another gym', async ({ page }) => {
  await page.goto('m/?gym=irontemple');
  await expect(page.getByText(/Iron Temple/).first()).toBeVisible();
  await page.goto('m/?gym=nope');
  await expect(page.getByText('This gym isn’t on GymPulse')).toBeVisible();
  await expect(page.getByText(/Iron Temple/)).toHaveCount(0);
});

test('no gym anywhere: gym not found', async ({ page }) => {
  await page.goto('admin/');
  await expect(page.getByText('This gym isn’t on GymPulse')).toBeVisible();
});

test('staff sign in on the static site', async ({ page, baseURL }) => {
  await page.goto('t/signin/?gym=irontemple');
  await page.getByLabel('Mobile number').fill('9048077351');
  await page.getByLabel('Password', { exact: true }).fill('GymPulse@2026');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL(new RegExp(`^[^?]*${base(baseURL)}/t/(today/)?$`));
  await expect(page.getByText(/Neethu/).first()).toBeVisible();
});

// ---- Served under /<repo>/ (GitHub Pages for a repository not named <owner>.github.io)

test('every file the sign-in page asks for is found (scripts, styles, icons, manifest)', async ({ page }) => {
  const missing: string[] = [];
  page.on('response', (r) => { if (r.status() === 404 && new URL(r.url()).port === new URL(page.url() || r.url()).port) missing.push(r.url()); });
  await page.goto('m/signin/?gym=irontemple');
  await expect(page.getByRole('button', { name: /Send|Sign in|Continue/ }).first()).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(missing).toEqual([]);
});

test('plain links and redirects stay inside the site', async ({ page, baseURL }) => {
  const b = base(baseURL);
  await page.goto('m/signin/?gym=irontemple');
  const toStaff = page.getByRole('link', { name: /Trainer or staff\? Sign in with a password/ });
  await expect(toStaff).toHaveAttribute('href', `${b}/t/signin/`);
  await expect(page.getByRole('link', { name: 'Privacy policy' }).first()).toHaveAttribute('href', `${b}/privacy/`);
  await toStaff.click();
  await page.waitForURL(new RegExp(`${b}/t/signin/$`));
  await expect(page.getByLabel('Mobile number')).toBeVisible();

  // Signed out on an app page: off to that app's sign-in, with a way back that the app understands.
  await page.goto('t/members/');
  await page.waitForURL(/\/t\/signin\//);
  const u = new URL(page.url());
  expect(u.pathname).toBe(`${b}/t/signin/`);
  expect(u.searchParams.get('next')).toBe('/t/members/');
});

test('after sign-in, the page asked for opens', async ({ page, baseURL }) => {
  await page.goto('t/members/?gym=irontemple');
  await page.waitForURL(/\/t\/signin\//);
  await page.getByLabel('Mobile number').fill('9048077351');
  await page.getByLabel('Password', { exact: true }).fill('GymPulse@2026');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL(new RegExp(`^[^?]*${base(baseURL)}/t/members/(\\?.*)?$`));
});

test('installable: manifest and offline worker belong to the app under the site path', async ({ page, baseURL }) => {
  const b = base(baseURL);
  await page.goto('m/signin/?gym=irontemple');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(href).toBe(`${b}/m/manifest.webmanifest`);
  const m = (await (await page.request.get(new URL(href!, page.url()).href)).json()) as { start_url: string; scope: string; icons: { src: string }[]; shortcuts: { url: string }[] };
  expect(m.start_url).toBe(`${b}/m/?source=pwa`);
  expect(m.scope).toBe(`${b}/m/`);
  for (const i of m.icons) expect((await page.request.get(new URL(i.src, page.url()).href)).status(), i.src).toBe(200);
  for (const s of m.shortcuts) expect(s.url.startsWith(`${b}/m/`), s.url).toBe(true);
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  expect(new URL(scope).pathname).toBe(`${b}/m/`);
});

test('register shows the gym\'s real address on the shared site (no subdomains on GitHub Pages)', async ({ page, baseURL }) => {
  await page.goto('register/');
  await expect(page.getByText(new RegExp(`Members open it as .*${base(baseURL)}/m/\\?gym=yourgym`))).toBeVisible();
  await page.getByLabel('Web address').fill('flexzone');
  await expect(page.getByText(new RegExp(`${base(baseURL)}/m/\\?gym=flexzone is free`))).toBeVisible();
  await expect(page.getByText(/\.github\.io is free|yourgym\./)).toHaveCount(0);
});

test('home page has no demo button unless a demo gym is set; "gym not found" leads back to this site', async ({ page, baseURL }) => {
  const b = base(baseURL);
  await page.goto('');
  await expect(page.getByRole('link', { name: 'Register your gym' }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'See the demo gym' })).toHaveCount(0); // this build names no demo gym
  await page.goto('m/?gym=nope');
  await expect(page.getByText('This gym isn’t on GymPulse')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Go to GymPulse' })).toHaveAttribute('href', `${b}/`);
  await expect(page.getByRole('link', { name: 'Register your gym' })).toHaveAttribute('href', `${b}/register/`);
});

test('home page explains GymPulse and leads to register, sign in and contact', async ({ page, baseURL }) => {
  const b = base(baseURL);
  await page.goto('');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  for (const name of ['Three apps, one gym', 'Features', 'Why gyms choose GymPulse', 'How it works', 'Contact us']) {
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  }
  await expect(page.getByRole('link', { name: 'Register your gym' }).first()).toHaveAttribute('href', `${b}/register/`);
  await expect(page.getByRole('link', { name: 'Sign in' }).first()).toHaveAttribute('href', `${b}/signin/`);
  await expect(page.getByRole('link', { name: 'support@gympulse.app' })).toHaveAttribute('href', 'mailto:support@gympulse.app');
});

test('common sign-in: pick who you are and your gym, then that gym\'s sign-in opens', async ({ page, baseURL }) => {
  const b = base(baseURL);
  await page.goto('signin/');
  await page.getByRole('radio', { name: /Trainer/ }).check();
  await page.getByLabel('Gym code or link').fill('IronTemple');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.waitForURL(new RegExp(`${b}/t/signin/\\?gym=irontemple$`));
  await expect(page.getByLabel('Mobile number')).toBeVisible();
  // The phone remembers the gym: next time the code is already filled in.
  await page.goto('signin/');
  await expect(page.getByLabel('Gym code or link')).toHaveValue('irontemple');
});

test('common sign-in: an unknown gym says so and stays on the page', async ({ page, baseURL }) => {
  const b = base(baseURL);
  await page.goto('signin/');
  await page.getByLabel('Gym code or link').fill('nosuchgym');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'No gym with the code “nosuchgym”' })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe(`${b}/signin/`);
});
