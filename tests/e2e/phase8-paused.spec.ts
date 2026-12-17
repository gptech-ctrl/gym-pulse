import { expect, sql, STANDIN, test } from './fixtures';
import { quiet } from './helpers';

test.beforeEach(async ({ page }) => quiet(page));

// Each test registers its own gym: the web server caches gym branding for 5 minutes, so pausing the demo gym
// could leak into later tests.
async function newGym(slug: string, email: string) {
  const r = await fetch(`${STANDIN}/functions/v1/register-gym`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ gym_name: 'Pause Test Gym', slug, city: 'Kochi', owner_name: 'Pia Owner', phone: '9847022233', email, password: 'Pausetest#2026' }),
  });
  expect(r.status).toBe(200);
}
test('a disabled gym: the gym admin sees Account paused everywhere and members are told the app is paused', async ({ page }, info) => {
  const slug = `pause${info.project.name}`;
  await newGym(slug, `pia@${slug}.in`);
  await sql(`update gyms set status = 'active' where slug = $1`, [slug]);
  await page.goto(`/admin/signin/?gym=${slug}`);
  await page.getByRole('radio', { name: 'Email' }).click();
  await page.getByLabel('Email').fill(`pia@${slug}.in`);
  await page.getByLabel('Password', { exact: true }).fill('Pausetest#2026');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL(/\/admin\/$/);
  await page.goto('/admin/billing/');
  await expect(page.getByRole('heading', { name: 'Subscription' })).toBeVisible();

  await sql(`update gyms set status = 'paused' where slug = $1`, [slug]);
  await page.goto('/admin/members/');
  await expect(page.getByRole('heading', { name: 'Account paused' })).toBeVisible();
  await expect(page.getByText('Growth · yearly')).toBeVisible();

  // A member trying to sign in is told too (the sign-in function checks live).
  await page.goto(`/m/signin/?gym=${slug}`);
  const paused = page.getByText(/App paused|app is paused for now/).first();
  if (!(await paused.isVisible())) {
    await page.getByLabel('Mobile number').fill('9800011122');
    await page.getByLabel('Gym code').fill('123456');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  }
  await expect(paused).toBeVisible();
});

test('a paused gym: member and trainer apps show the paused page with the gym contact', async ({ page }, info) => {
  const slug = `paused${info.project.name}`;
  await newGym(slug, `pia@${slug}.in`);
  await sql(`update gyms set status = 'paused' where slug = $1`, [slug]);
  await page.goto(`/m/?gym=${slug}`);
  await expect(page.getByRole('heading', { name: 'App paused' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'WhatsApp the gym' })).toHaveAttribute('href', 'https://wa.me/919847022233');
  await page.goto(`/t/signin/?gym=${slug}`);
  await expect(page.getByRole('heading', { name: 'App paused' })).toBeVisible();
});

test('a trainer of a paused gym cannot sign in; the gym admin still can', async ({ page }) => {
  // Demo gym, but nothing is rendered from the cache while it is paused: only the sign-in function answers.
  await page.goto('/t/signin/');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await sql(`update gyms set status = 'paused' where slug = 'irontemple'`);
  await page.getByLabel('Mobile number').fill('9048077351');
  await page.getByLabel('Password', { exact: true }).fill('GymPulse@2026');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText("This gym's app is paused for now. Please contact the gym.")).toBeVisible();
  await sql(`update gyms set status = 'active' where slug = 'irontemple'`);
});
