import { expect, sql, STANDIN, test } from './fixtures';
import { memberSignIn, ownerIn, quiet, trainerIn } from './helpers';

test.beforeEach(async ({ page }) => quiet(page));

// Update 1.1 in the gym apps: status banners, paused pages, plan limits, Help, GymPulse announcements, names, IDs.
// Status changes on the demo gym stay to trial / overdue / read-only (the web server caches gym branding, and
// those don't change it); a disabled gym is always a freshly registered one.
const setStatus = (s: string, slug = 'irontemple') => sql(`update gyms set status_v2 = $1::gym_status where slug = $2`, [s, slug]);

async function newGym(slug: string, email: string, password: string) {
  const r = await fetch(`${STANDIN}/functions/v1/register-gym`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ gym_name: 'Status Test Gym', slug, city: 'Kochi', owner_name: 'Pia Thomas', phone: '9847022255', email, password }),
  });
  expect(r.status).toBe(200);
}

test('trial: the portal says when the free trial ends', async ({ page }) => {
  await setStatus('trial');
  await sql(`update gym_subscriptions set trial_ends_on = date '2027-01-05' where gym_id = (select id from gyms where slug = 'irontemple')`);
  await ownerIn(page);
  await expect(page.getByRole('status').getByText('Free trial · ends 5 Jan 2027')).toBeVisible();
});

test('overdue: an orange banner with Pay now, which opens the subscription', async ({ page }) => {
  await setStatus('overdue');
  await ownerIn(page);
  const banner = page.getByRole('status').filter({ hasText: /Payment overdue/ });
  await expect(banner).toBeVisible();
  await banner.getByRole('link', { name: 'Pay now' }).click();
  await page.waitForURL(/\/admin\/billing\/$/);
  await expect(page.getByRole('heading', { name: 'Subscription' })).toBeVisible();
  await expect(page.getByText(/· yearly/).first()).toBeVisible();
});

test('read-only: a banner, and Collect refuses with a clear message and keeps the amount typed', async ({ page }) => {
  await ownerIn(page);
  await setStatus('read_only');
  await page.goto('/admin/collect/');
  await expect(page.getByRole('status').getByText(/Read-only/)).toBeVisible();
  await page.getByRole('button', { name: 'Choose member' }).click();
  const pick = page.getByRole('dialog', { name: 'Choose member' });
  await pick.getByLabel('Search members').fill('Joel Mathew');
  await pick.getByRole('button', { name: /Joel Mathew/ }).click();
  const newPlan = page.getByRole('radio', { name: 'New plan' });
  if (await newPlan.isVisible()) await newPlan.click();
  await page.getByLabel('Plan').selectOption({ index: 1 });
  await page.getByRole('radio', { name: 'Cash' }).click();
  await page.getByLabel('Amount received (₹)').fill('1234');
  await page.getByRole('button', { name: /^Collect / }).click();
  await expect(page.getByText(/read-only until the subscription is paid/).first()).toBeVisible();
  await expect(page.getByLabel('Amount received (₹)')).toHaveValue('1234');
});

test('disabled: the gym admin sees Account paused with the support phone; members and trainers see App paused', async ({ page }, info) => {
  const slug = `dis${info.project.name}${Date.now().toString(36)}`; // unique: the fetch cache outlives a test run
  await newGym(slug, `pia@${slug}.in`, 'Distest#2026');
  // Disabled before any page loads it (the web server caches gym branding for a few minutes).
  await sql(`update platform_settings set support_phone = '+91 98470 00999' where id = 1`);
  await setStatus('disabled', slug);
  await page.goto(`/admin/signin/?gym=${slug}`);
  await page.getByRole('radio', { name: 'Email' }).click();
  await page.getByLabel('Email').fill(`pia@${slug}.in`);
  await page.getByLabel('Password', { exact: true }).fill('Distest#2026');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL(/\/admin\/$/);
  await page.goto('/admin/members/');
  await expect(page.getByRole('heading', { name: 'Account paused' })).toBeVisible();
  await expect(page.getByRole('link', { name: /98470 00999/ }).first()).toBeVisible();

  await page.goto(`/m/?gym=${slug}`);
  await expect(page.getByRole('heading', { name: 'App paused' })).toBeVisible();
  await page.goto(`/t/signin/?gym=${slug}`);
  await expect(page.getByRole('heading', { name: 'App paused' })).toBeVisible();
});

test('a plan limit reached: Add member shows the upgrade prompt with the plans on sale', async ({ page }) => {
  // Starter allows 300 members; the demo gym has more, so any new member is over the limit.
  await sql(`update gym_subscriptions set plan_id = (select id from platform_plans where name = 'Starter') where gym_id = (select id from gyms where slug = 'irontemple')`);
  await sql(`update gyms set limit_overrides = '{}' where slug = 'irontemple'`);
  await ownerIn(page, /Iron Temple Fitness/);
  await page.goto('/admin/members/');
  await page.getByRole('button', { name: 'Add member' }).click();
  const form = page.getByRole('dialog', { name: 'Add member' });
  await form.getByLabel('Full name').fill('Over Limit');
  await form.getByLabel('Mobile number').fill('9000000077');
  await form.getByRole('radio', { name: 'Female' }).click();
  await form.getByRole('button', { name: 'Add member' }).click();
  const prompt = page.getByRole('region', { name: 'Upgrade your plan' });
  await expect(prompt.getByText(/You've reached your plan's limit of [\d,]+ members/)).toBeVisible();
  await expect(prompt.getByText('Pro')).toBeVisible();
  await expect(form.getByLabel('Full name')).toHaveValue('Over Limit');
});

test('a switched-off feature is hidden from the menu', async ({ page }) => {
  await sql(`update gyms set feature_overrides = coalesce(feature_overrides, '{}') || '{"leads": false}' where slug = 'irontemple'`);
  await ownerIn(page);
  if ((page.viewportSize()?.width ?? 1280) < 900) await page.getByRole('button', { name: 'Open menu' }).click();
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link', { name: 'Members', exact: true })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Leads', exact: true })).toHaveCount(0);
});

test('Settings → Help raises a ticket that shows in the list', async ({ page }) => {
  await ownerIn(page);
  await page.goto('/admin/settings/?tab=help');
  const tab = page.getByRole('tabpanel');
  await tab.getByLabel('Subject').fill('Receipt prints blank');
  await tab.getByLabel('What happened').fill('The receipt page prints an empty page on the desk printer.');
  await tab.getByRole('button', { name: 'Send to GymPulse' }).click();
  await expect(tab.getByText(/Ticket T-\d+ sent/)).toBeVisible();
  await expect(tab.getByRole('listitem').filter({ hasText: 'Receipt prints blank' })).toBeVisible();
});

test('a GymPulse announcement shows as a banner; dismissed, it stays dismissed', async ({ page }) => {
  await sql(`insert into hq_announcements (title, body, audience, sent_at) values ('New reports are here', 'Open Reports to see them.', 'all', now())`);
  await ownerIn(page);
  const banner = page.getByRole('region', { name: 'GymPulse announcement' });
  await expect(banner.getByText('New reports are here')).toBeVisible();
  await banner.getByRole('button', { name: 'Dismiss' }).click();
  await expect(banner).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('Collected today').or(page.getByRole('heading', { name: 'Dashboard' })).first()).toBeVisible();
  await expect(page.getByText('New reports are here')).toHaveCount(0);
});

test('nobody is called Owner in the portal or on sign-in', async ({ page }) => {
  await page.goto('/admin/signin/');
  await expect(page.getByText(/\bOwner\b/)).toHaveCount(0);
  await ownerIn(page);
  await page.goto('/admin/staff/');
  await expect(page.getByText(/Gym admin/).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText(/\bOwner\b/)).toHaveCount(0);
  await page.goto('/admin/settings/?tab=security');
  await expect(page.getByText(/\bOwner\b/)).toHaveCount(0);
});

test('IDs: member ID on the member card and receipt; trainer ID on the staff list and the member’s trainer card', async ({ page }) => {
  await memberSignIn(page, '9446022871', '418203');
  await page.waitForURL(/\/m\/$/);
  await page.goto('/m/membership/');
  await expect(page.getByText('IT-1001').first()).toBeVisible();
  await page.goto('/m/profile/');
  await expect(page.getByText(/Neethu S\.\s*· KDV-T-002/)).toBeVisible();

  await ownerIn(page);
  await page.goto('/admin/staff/');
  await expect(page.getByText(/KDV-T-002/).filter({ visible: true }).first()).toBeVisible();
  const [rc] = await sql<{ receipt_no: string }>(`select receipt_no from payments p join members m on m.id = p.member_id where m.member_no = 'IT-1001' order by p.created_at desc limit 1`);
  await page.goto(`/admin/receipt/?no=${encodeURIComponent(rc!.receipt_no)}`);
  await expect(page.getByText('IT-1001').first()).toBeVisible();
});

test('a trainer of a read-only gym keeps working in the trainer app', async ({ page }) => {
  await setStatus('read_only');
  await trainerIn(page);
  await expect(page.getByRole('heading', { name: 'App paused' })).toHaveCount(0);
});
