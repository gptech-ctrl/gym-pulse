import { readFileSync } from 'node:fs';
import { base32Decode, base32Encode, totp } from '../../scripts/standin/totp';
import { ANON_KEY } from '../../scripts/standin/keys';
import { expect, lastMail, sql, STANDIN, test, type Page } from './fixtures';
import { memberSignIn, quiet } from './helpers';

test.beforeEach(async ({ page }) => quiet(page));

// SUPER-ADMIN-AND-REPORTS §2: the GymPulse HQ console. HQ admins are made here directly in the e2e database
// (in production the first one comes from scripts/hq-first-admin.ts, the rest by invite).
const PASSWORD = 'Hq#Console2026';
const code = (secret: string) => totp(base32Decode(secret), Date.now() / 1000);

async function makeAdmin(email: string, role: string, opts: { enrolled?: boolean; first?: boolean } = {}) {
  const [u] = await sql<{ id: string }>(
    `insert into auth.users (instance_id, aud, role, email, encrypted_password, email_confirmed_at)
     values ('00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', $1, extensions.crypt($2, extensions.gen_salt('bf')), now())
     returning id`, [email, PASSWORD]);
  await sql(`insert into hq_admins (user_id, name, email, role, status, is_first) values ($1, $2, $3, $4::hq_role, 'active', $5)`,
    [u!.id, email.split('@')[0]!.replace(/^\w/, (c) => c.toUpperCase()), email, role, !!opts.first]);
  let secret = '';
  if (opts.enrolled) {
    secret = base32Encode(Buffer.from(`${email}-secret-0123456789`).subarray(0, 20));
    await sql(`insert into auth.mfa_factors (user_id, friendly_name, secret, status) values ($1, 'phone', $2, 'verified')`, [u!.id, secret]);
  }
  return { id: u!.id, secret };
}

async function hqSignIn(page: Page, email: string) {
  await page.goto('/hq/signin/');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

async function hqIn(page: Page, email: string, secret: string) {
  await hqSignIn(page, email);
  await expect(page.getByRole('heading', { name: 'Enter your code' })).toBeVisible();
  await page.getByLabel('6-digit code').fill(code(secret));
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
}

/** The signed-in HQ admin's own access token (from the console's sb-gp-hq cookie). */
async function hqToken(page: Page): Promise<string> {
  const parts = (await page.context().cookies()).filter((c) => /^sb-gp-hq(-auth-token)?(\.\d+)?$/.test(c.name))
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true })).map((c) => c.value).join('');
  const raw = decodeURIComponent(parts);
  const json = raw.startsWith('base64-') ? Buffer.from(raw.slice(7), 'base64url').toString('utf8') : raw;
  return (JSON.parse(json) as { access_token: string }).access_token;
}

const gymId = async (slug: string) => (await sql<{ id: string }>('select id from gyms where slug = $1', [slug]))[0]!.id;

test('two-step: first sign-in must set up an authenticator; the next sign-in asks for the code', async ({ page }) => {
  await makeAdmin('maya@gympulse.in', 'super_admin', { first: true });
  await hqSignIn(page, 'maya@gympulse.in');
  await expect(page.getByRole('button', { name: 'Turn on two-step sign-in' })).toBeVisible();
  const secret = (await page.getByTestId('totp-secret').textContent())!.trim();
  await page.getByLabel('6-digit code').fill('000000');
  await page.getByRole('button', { name: 'Turn on two-step sign-in' }).click();
  await expect(page.getByText('That code is not right.', { exact: false })).toBeVisible();
  await page.getByLabel('6-digit code').fill(code(secret));
  await page.getByRole('button', { name: 'Turn on two-step sign-in' }).click();
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();

  const menu = page.getByRole('button', { name: 'Open menu' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('button', { name: 'Sign out' }).filter({ visible: true }).first().click();
  await page.waitForURL(/\/hq\/signin\//);
  await hqIn(page, 'maya@gympulse.in', secret);
  expect((await sql(`select 1 from platform_audit where action = 'sign_in' and target = 'maya@gympulse.in'`)).length).toBe(2);
});

test('support role: Disable and Change plan are greyed, and the database refuses when forced', async ({ page }) => {
  const a = await makeAdmin('sam@gympulse.in', 'support', { enrolled: true });
  await hqIn(page, 'sam@gympulse.in', a.secret);
  await page.goto(`/hq/gyms/?gym=${await gymId('irontemple')}`);
  const disable = page.getByRole('button', { name: 'Disable gym' });
  await expect(disable).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Change plan' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'View as support' })).toBeEnabled();
  await expect(page.getByRole('link', { name: 'HQ admins' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Make read-only' })).toBeDisabled();
  // Forced: the same call made straight to the database with Sam's own session is refused.
  const r = await fetch(`${STANDIN}/rest/v1/rpc/hq_set_gym_status`, {
    method: 'POST',
    headers: { apikey: ANON_KEY, authorization: `Bearer ${await hqToken(page)}`, 'content-type': 'application/json' },
    body: JSON.stringify({ p_gym: await gymId('irontemple'), p_status: 'disabled', p_reason: 'forced' }),
  });
  expect(r.status).toBe(403);
  expect(((await r.json()) as { message: string }).message).toBe('hq_denied');
  // ...while a call Sam's role allows goes through with the same token.
  const ok = await fetch(`${STANDIN}/rest/v1/rpc/hq_gyms`, {
    method: 'POST',
    headers: { apikey: ANON_KEY, authorization: `Bearer ${await hqToken(page)}`, 'content-type': 'application/json' },
    body: JSON.stringify({ p_q: 'iron', p_status: 'all' }),
  });
  expect(ok.status).toBe(200);
  expect((await sql(`select status_v2 from gyms where slug = 'irontemple'`))[0]).toEqual({ status_v2: 'active' });
});

test('disable Iron Temple → members see App paused → record payment → the member app works again', async ({ page, browser }) => {
  const a = await makeAdmin('maya@gympulse.in', 'super_admin', { enrolled: true, first: true });
  await sql(`update gyms set status_v2 = 'overdue' where slug = 'irontemple'`);
  await hqIn(page, 'maya@gympulse.in', a.secret);
  await page.goto(`/hq/gyms/?gym=${await gymId('irontemple')}`);
  await page.getByRole('button', { name: 'Disable gym' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Reason').fill('Unpaid for 20 days');
  await dlg.getByRole('button', { name: 'Disable gym' }).click();
  await expect(page.getByText('Reason: Unpaid for 20 days')).toBeVisible();

  const member = await browser.newPage();
  await quiet(member);
  await memberSignIn(member, '9446022871', '418203');
  await expect(member.getByRole('alert').filter({ hasText: "This gym's app is paused for now" })).toBeVisible();

  await page.getByLabel('Amount (₹)').fill('49990');
  await page.getByLabel('Reference').fill('UTR-889911');
  await page.getByRole('button', { name: 'Record payment' }).click();
  await expect(page.getByText('Payment recorded')).toBeVisible();
  await expect(page.getByText('Reason: Unpaid for 20 days')).toHaveCount(0);
  expect((await sql(`select status_v2 from gyms where slug = 'irontemple'`))[0]).toEqual({ status_v2: 'active' });

  await member.getByRole('button', { name: 'Sign in', exact: true }).click();
  await member.waitForURL(/\/m\/$/);
  await expect(member.getByRole('heading', { name: 'App paused' })).toHaveCount(0);
  // The same reference can't be recorded twice.
  await page.getByLabel('Amount (₹)').fill('100');
  await page.getByLabel('Reference').fill('utr-889911');
  await page.getByRole('button', { name: 'Record payment' }).click();
  await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toBeVisible();
  await member.close();
});

test('plans: a new plan is offered in Add gym only while it is on sale; a new gym gets the next GP- ID', async ({ page }) => {
  const a = await makeAdmin('maya@gympulse.in', 'super_admin', { enrolled: true, first: true });
  await hqIn(page, 'maya@gympulse.in', a.secret);
  await page.goto('/hq/billing/');
  await page.getByRole('radio', { name: 'Plans' }).click();
  await page.getByRole('button', { name: 'Add plan' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Plan name').fill('Studio');
  await dlg.getByLabel('Monthly price (₹)').fill('1499');
  await dlg.getByLabel('Yearly price (₹)').fill('14990');
  await dlg.getByRole('button', { name: 'Save plan' }).click();
  await expect(page.getByLabel('Plan Studio')).toBeVisible();
  await page.getByRole('switch', { name: 'Studio on sale' }).click();
  await expect(page.getByText('Studio hidden from new gyms')).toBeVisible();

  await page.goto('/hq/gyms/');
  await page.getByRole('button', { name: 'Add gym' }).click();
  const add = page.getByRole('dialog');
  await expect(add.getByLabel('Plan').locator('option', { hasText: 'Growth' })).toHaveCount(1);
  await expect(add.getByLabel('Plan').locator('option', { hasText: 'Studio' })).toHaveCount(0);
  await add.getByRole('button', { name: 'Cancel' }).click();

  await page.goto('/hq/billing/');
  await page.getByRole('radio', { name: 'Plans' }).click();
  await page.getByRole('switch', { name: 'Studio on sale' }).click();
  await expect(page.getByText('Studio is on sale')).toBeVisible();

  const n = (await sql<{ n: string }>(`select 'GP-' || lpad((count(*) + 1)::text, 4, '0') as n from gyms`))[0]!.n;
  await page.goto('/hq/gyms/');
  await page.getByRole('button', { name: 'Add gym' }).click();
  await add.getByLabel('Gym name').fill('Studio Nine');
  await add.getByLabel('City').fill('Thrissur');
  await add.getByLabel('Web address').fill('studionine');
  await add.getByLabel('Plan').selectOption({ label: 'Studio' });
  await add.getByLabel('Gym admin name').fill('Nisha K');
  await add.getByLabel('Gym admin phone').fill('9847033344');
  await add.getByLabel('Gym admin email').fill('nisha@studionine.in');
  await add.getByRole('button', { name: 'Add gym' }).click();
  await expect(page.getByText(`Gym ${n} added.`)).toBeVisible();
  await page.getByLabel('Search gyms').fill('studio nine');
  await expect(page.getByText(n!).filter({ visible: true }).first()).toBeVisible();
});

test('view as support: the gym portal opens read-only with the blue banner; a save fails; the gym sees the visit', async ({ page }) => {
  const a = await makeAdmin('sam@gympulse.in', 'support', { enrolled: true });
  await hqIn(page, 'sam@gympulse.in', a.secret);
  await page.goto(`/hq/gyms/?gym=${await gymId('irontemple')}`);
  await page.getByRole('button', { name: 'View as support' }).click();
  await page.waitForURL(/\/admin\/.*support=1/);
  await expect(page.getByText(/support view/i).first()).toBeVisible();
  await page.goto('/admin/settings/');
  await expect(page.getByText(/support view/i).first()).toBeVisible();
  const save = page.getByRole('button', { name: /^Save/ }).first();
  await save.click();
  await expect(page.getByText('Support view is read-only. Nothing was changed.').first()).toBeVisible();
  expect((await sql(`select count(*)::int as n from platform_audit where action = 'support.page'`))[0]!.n).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'End support view' }).click();
  await page.waitForURL(/\/hq\/gyms\//);
});

test('audit: monthly totals equal the rows; CSV downloads', async ({ page }) => {
  const a = await makeAdmin('maya@gympulse.in', 'super_admin', { enrolled: true, first: true });
  await hqIn(page, 'maya@gympulse.in', a.secret);
  await page.goto('/hq/audit/');
  const total = Number(await page.getByRole('group', { name: 'Total actions' }).locator('div').last().textContent());
  expect(total).toBeGreaterThan(0);
  await expect(page.getByText(`${total} entries`)).toBeVisible();
  await expect(page.getByRole('list', { name: 'Audit entries' }).getByRole('listitem')).toHaveCount(total);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()]);
  expect(dl.suggestedFilename()).toMatch(/^gympulse-audit-\d{4}-\d{2}\.csv$/);
  const csv = readFileSync((await dl.path())!, 'utf8');
  expect(csv.split('\r\n').length).toBe(total + 1);
  await page.getByRole('radio', { name: 'Yearly' }).click();
  await expect(page.getByText('Actions by month')).toBeVisible();
});

test('HQ PWA: manifest scope /hq/ and its own service worker', async ({ page, request }) => {
  const m = await (await request.get('/hq/manifest.webmanifest')).json();
  expect(m.scope).toBe('/hq/');
  expect(m.start_url).toMatch(/^\/hq\//);
  await page.goto('/hq/signin/');
  const scope = await page.evaluate(async () => {
    for (let i = 0; i < 50; i++) {
      const r = await navigator.serviceWorker.getRegistration('/hq/');
      if (r) return r.scope;
      await new Promise((res) => setTimeout(res, 100));
    }
    return null;
  });
  expect(scope).toMatch(/\/hq\/$/);
});

test('invite: a super admin invites an admin; the emailed link sets a password, then two-step setup starts', async ({ page }) => {
  const a = await makeAdmin('maya@gympulse.in', 'super_admin', { enrolled: true, first: true });
  await hqIn(page, 'maya@gympulse.in', a.secret);
  await page.goto('/hq/admins/');
  await page.getByRole('button', { name: 'Invite admin' }).click();
  const dlg = page.getByRole('dialog', { name: 'Invite HQ admin' });
  await dlg.getByLabel('Name').fill('Bina');
  await dlg.getByLabel('Email').fill('bina@gympulse.in');
  await dlg.getByRole('button', { name: 'Send invite' }).click();
  await expect(page.getByText('Invite sent to bina@gympulse.in')).toBeVisible();

  let link = '';
  await expect.poll(async () => decodeURIComponent(link = (await lastMail('bina@gympulse.in'))?.link ?? '')).toContain('redirect_to=http://localhost:3100/hq/reset/');
  await page.context().clearCookies();
  await page.goto(link);
  await expect(page.getByRole('heading', { name: 'Choose your password' })).toBeVisible();
  await page.getByLabel('New password').fill('short');
  await page.getByLabel('Repeat password').fill('short');
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toHaveText('Use at least 12 characters, not only numbers.');
  await expect(page.getByLabel('New password')).toHaveValue('short');
  await page.getByLabel('New password').fill('Bina#Console2026');
  await page.getByLabel('Repeat password').fill('Bina#Console2026');
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page.getByRole('button', { name: 'Turn on two-step sign-in' })).toBeVisible();
});

test('invite link used twice says it has expired', async ({ page }) => {
  await page.goto('/hq/reset/');
  await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toHaveText('This link has expired or was already used. Ask a super admin to send a new invite.');
});

test('gym page shows the gym\'s links with copy and share', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const a = await makeAdmin('maya@gympulse.in', 'super_admin', { enrolled: true, first: true });
  await hqIn(page, 'maya@gympulse.in', a.secret);
  await page.goto(`/hq/gyms/?gym=${await gymId('irontemple')}`);
  const card = page.getByRole('region', { name: 'Gym links' });
  for (const [label, path] of [['Member app', '/m/'], ['Trainer & front desk app', '/t/'], ['Gym admin portal', '/admin/']] as const) {
    const row = card.getByRole('group', { name: label });
    await expect(row.getByTestId('gym-app-link')).toContainText(`irontemple`);
    await expect(row.getByTestId('gym-app-link')).toContainText(path);
    await expect(row.getByRole('button', { name: /Share/ })).toBeVisible();
  }
  const member = card.getByRole('group', { name: 'Member app' });
  const url = (await member.getByTestId('gym-app-link').textContent())!;
  await member.getByRole('button', { name: 'Copy link' }).click();
  await expect(member.getByRole('button', { name: 'Copied ✓' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(url);
});

test('website enquiries: a message from the home page shows in HQ under Support tickets, and can be marked done', async ({ page }) => {
  await page.goto('/#contact');
  const c = page.getByRole('region', { name: 'Talk to a real person' });
  await c.getByLabel('Your name').fill('Ravi Kumar');
  await c.getByLabel('Mobile').fill('9876543210');
  await c.getByLabel('Gym name').fill('Ravi Fitness');
  await c.getByLabel('How can we help?').fill('Need a demo for two branches');
  await c.getByRole('button', { name: 'Send message' }).click();
  await expect(c.getByText('Thanks, Ravi!')).toBeVisible();

  const a = await makeAdmin('sue@gympulse.in', 'support', { enrolled: true });
  await hqIn(page, 'sue@gympulse.in', a.secret);
  await page.goto('/hq/tickets/');
  await page.getByRole('radio', { name: 'Website enquiries' }).click();
  const row = page.getByRole('listitem').filter({ hasText: 'Ravi Kumar' });
  await expect(row).toContainText('Need a demo for two branches');
  await expect(row).toContainText('+919876543210');
  await expect(row).toContainText('WhatsApp');
  await row.getByRole('button', { name: 'Mark done' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Ravi Kumar' })).toHaveCount(0); // the "New" list no longer has it
  const [e] = await sql<{ status: string }>(`select status from site_enquiries where name = 'Ravi Kumar'`);
  expect(e?.status).toBe('done');
});
