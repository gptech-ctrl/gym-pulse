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

test('home page: every section of the design, in order, with Register and Sign in', async ({ page, baseURL }) => {
  const b = base(baseURL);
  await page.goto('');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Run your gym\.\s*Keep your members\./);
  const h2 = await page.getByRole('heading', { level: 2 }).allTextContents();
  expect(h2.map((t) => t.trim())).toEqual([
    'From registers and reminders to one simple app', 'Everyone gets the app they need', 'Everything a gym runs on', 'Live in one day',
    'Renewals that happen on their own', 'What changes in your gym', 'Simple plans. 14 days free.', 'Questions gym owners ask', 'Talk to a real person',
    'Your gym, on autopilot.',
  ]);
  // Section links (shown on wide screens, as in the design; phones scroll).
  const links = await page.locator('nav[aria-label="Sections"] a').evaluateAll((as) => as.map((a) => [a.textContent, a.getAttribute('href')]));
  expect(links).toEqual([['Features', '#features'], ['How it works', '#how'], ['Benefits', '#benefits'], ['Pricing', '#pricing'], ['FAQ', '#faq'], ['Contact', '#contact']]);
  for (const id of ['features', 'how', 'benefits', 'pricing', 'faq', 'contact']) await expect(page.locator(`section#${id}`)).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'Register your gym' }).first()).toHaveAttribute('href', `${b}/register/`);
  await expect(page.getByRole('link', { name: 'Sign in', exact: true }).first()).toHaveAttribute('href', `${b}/signin/`);
  await expect(page.locator('#features article')).toHaveCount(12);
});

test('home page: plans and prices come live from the database, with a monthly/yearly switch', async ({ page, baseURL }) => {
  const b = base(baseURL);
  await page.goto('#pricing');
  const cards = page.getByRole('region', { name: 'Pricing' }).getByRole('article');
  await expect(cards).toHaveCount(3);
  await expect(cards.nth(0)).toContainText('Starter');
  await expect(cards.nth(0)).toContainText('₹9,990');
  await expect(cards.nth(0)).toContainText('₹833 a month, billed yearly');
  await page.getByRole('radio', { name: 'Monthly' }).click();
  await expect(cards.nth(0)).toContainText('₹999');
  await expect(cards.nth(0).getByRole('link', { name: 'Start free trial' })).toHaveAttribute('href', new RegExp(`^${b}/register/\\?plan=[0-9a-f-]{36}&cycle=monthly$`));
});

test('home page: the three apps switch with tabs; the theme switch flips light and dark', async ({ page }) => {
  await page.goto('');
  await expect(page.getByText('Dashboard for one branch or all branches')).toBeVisible();
  await page.getByRole('radio', { name: 'Trainer' }).click();
  await expect(page.getByText('Build and send workout and diet plans')).toBeVisible();
  const dark = () => page.evaluate(() => document.documentElement.classList.contains('dark'));
  const before = await dark();
  await page.getByRole('button', { name: /Switch to (dark|light) theme/ }).click();
  expect(await dark()).toBe(!before);
  await page.reload();
  expect(await dark()).toBe(!before);
});

test('home page: contact details and the message form', async ({ page }) => {
  await page.goto('#contact');
  const c = page.getByRole('region', { name: 'Talk to a real person' });
  await expect(c.getByRole('link', { name: 'support@gympulse.app' })).toHaveAttribute('href', 'mailto:support@gympulse.app');
  await c.getByRole('button', { name: 'Send message' }).click();
  await expect(c.getByRole('alert')).toContainText('Add your name, a 10-digit mobile and a message');
  await c.getByLabel('Your name').fill('Ravi Kumar');
  await c.getByLabel('Mobile').fill('98765 43210');
  await c.getByLabel('How can we help?').fill('A demo for my two branches, please.');
  await c.getByRole('radio', { name: 'Call' }).check();
  await c.getByRole('button', { name: 'Send message' }).click();
  await expect(c.getByText('Thanks, Ravi!')).toBeVisible();
  await expect(c.getByText(/reach you on Call soon|call you soon/)).toBeVisible();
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
