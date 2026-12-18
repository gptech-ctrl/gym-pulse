import { expect, sql, test } from './fixtures';
import { quiet } from './helpers';

test.beforeEach(async ({ page }) => quiet(page));

test('register a gym: address check, the gym opens on a trial, the owner signs in to the new portal', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: /Register your gym/ }).first().click();
  await expect(page.getByRole('heading', { name: 'Register your gym' })).toBeVisible();

  await page.getByLabel('Gym name').fill('Iron Temple');
  await expect(page.getByText(/^irontemple\..+ is taken/)).toBeVisible();
  await page.getByLabel('Gym name').fill('Flex Zone');
  await expect(page.getByLabel('Web address')).toHaveValue('flexzone');
  await expect(page.getByText(/^flexzone\..+ is free$/)).toBeVisible();

  await page.getByLabel('City or area').fill('Thrissur');
  await page.getByLabel('Your name').fill('Riya Thomas');
  await page.getByLabel('Mobile number').fill('9847011122');
  await page.getByLabel('Email').fill('riya@flexzone.in');
  await page.getByLabel('Password', { exact: true }).fill('Flexzone#2026');
  await page.getByRole('button', { name: 'Create gym account' }).click();
  await expect(page.getByText('Please agree to the terms and privacy policy.')).toBeVisible();
  await page.getByLabel(/I agree to the terms/).check();
  await page.getByRole('button', { name: 'Create gym account' }).click();

  await expect(page.getByRole('heading', { name: 'Your gym account is ready' })).toBeVisible();
  const [g] = await sql<{ status: string; plans: number; subs: number }>(
    `select g.status_v2::text as status, (select count(*)::int from plans p where p.gym_id = g.id) as plans,
            (select count(*)::int from gym_subscriptions s where s.gym_id = g.id) as subs from gyms g where g.slug = 'flexzone'`);
  expect(g).toEqual({ status: 'trial', plans: 4, subs: 1 });

  await page.getByRole('link', { name: 'Open your portal' }).click();
  await page.waitForURL(/\/admin\/signin\/\?gym=flexzone$/);
  await page.getByRole('radio', { name: 'Email' }).click();
  await page.getByLabel('Email').fill('riya@flexzone.in');
  await page.getByLabel('Password', { exact: true }).fill('Flexzone#2026');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL(/\/admin\/$/);
  await expect(page.getByText('Flex Zone').filter({ visible: true }).first()).toBeVisible();
});

test('an email that already has an account is refused and nothing is created', async ({ page }) => {
  await page.goto('/admin/signin/');
  await page.getByRole('link', { name: /New gym\? Register your gym/ }).click();
  await page.getByLabel('Gym name').fill('Second Gym');
  await page.getByLabel('City or area').fill('Kochi');
  await page.getByLabel('Your name').fill('Anand');
  await page.getByLabel('Mobile number').fill('9847000001');
  await page.getByLabel('Email').fill('anand@irontemple.in');
  await page.getByLabel('Password', { exact: true }).fill('Another#2026');
  await page.getByLabel(/I agree to the terms/).check();
  await page.getByRole('button', { name: 'Create gym account' }).click();
  await expect(page.getByText(/already has a GymPulse account/)).toBeVisible();
  expect(await sql(`select 1 from gyms where slug = 'secondgym'`)).toHaveLength(0);
});
