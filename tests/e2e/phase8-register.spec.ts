import { expect, sql, test } from './fixtures';
import { quiet } from './helpers';

test.beforeEach(async ({ page }) => quiet(page));

test('register a gym: address check, the gym opens on a trial, the owner signs in to the new portal', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: /Register your gym/ }).first().click();
  await expect(page.getByRole('heading', { name: 'Register your gym' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Tell us about your gym' })).toBeVisible();

  await page.getByLabel('Gym name').fill('Iron Temple');
  await expect(page.getByText(/^irontemple\..+ is taken/)).toBeVisible();
  await page.getByLabel('Gym name').fill('Flex Zone');
  await expect(page.getByLabel('Web address')).toHaveValue('flexzone');
  await expect(page.getByText(/^flexzone\..+ is free$/)).toBeVisible();

  await page.getByLabel('City or area').fill('Thrissur');
  await page.getByRole('radio', { name: '2', exact: true }).click(); // branches
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page.getByRole('heading', { name: 'Your owner account' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Enter your name — at least 2 letters.')).toBeVisible();
  await page.getByLabel('Your name').fill('Riya Thomas');
  await page.getByLabel('Mobile number').fill('9847011122');
  await page.getByLabel('Email').fill('riya@flexzone.in');
  await page.getByLabel('Password', { exact: true }).fill('Flexzone#2026');
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page.getByRole('heading', { name: 'Choose a plan' })).toBeVisible();
  await expect(page.getByRole('radio', { name: /Growth.*Best fit/ })).toBeVisible(); // 2 branches → Growth
  await page.getByRole('radio', { name: /^Starter/ }).click();
  await expect(page.getByText(/You said 2 branches; Starter allows 1/)).toBeVisible();
  await page.getByRole('radio', { name: /^Growth/ }).click();
  await page.getByRole('radio', { name: 'Monthly' }).click();
  await page.getByRole('button', { name: 'Create my gym' }).click();
  await expect(page.getByText('Please agree to the terms and privacy policy.')).toBeVisible();
  await page.getByLabel(/I agree to the terms/).check();
  await page.getByRole('button', { name: 'Create my gym' }).click();

  await expect(page.getByRole('heading', { name: 'Flex Zone is ready!' })).toBeVisible();
  await expect(page.getByText(/flexzone/).first()).toBeVisible();
  const [g] = await sql<{ status: string; plans: number; subs: number }>(
    `select g.status_v2::text as status, (select count(*)::int from plans p where p.gym_id = g.id) as plans,
            (select count(*)::int from gym_subscriptions s where s.gym_id = g.id) as subs from gyms g where g.slug = 'flexzone'`);
  expect(g).toEqual({ status: 'trial', plans: 4, subs: 1 });
  const [sub] = await sql<{ plan: string; cycle: string }>(`select p.name as plan, s.cycle from gym_subscriptions s join platform_plans p on p.id = s.plan_id join gyms g on g.id = s.gym_id where g.slug = 'flexzone'`);
  expect(sub).toEqual({ plan: 'Growth', cycle: 'monthly' });

  await page.getByRole('link', { name: 'Open gym admin portal' }).click();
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
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Your name').fill('Anand');
  await page.getByLabel('Mobile number').fill('9847000001');
  await page.getByLabel('Email').fill('anand@irontemple.in');
  await page.getByLabel('Password', { exact: true }).fill('Another#2026');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel(/I agree to the terms/).check();
  await page.getByRole('button', { name: 'Create my gym' }).click();
  // back on the owner step, with the email marked
  await expect(page.getByRole('heading', { name: 'Your owner account' })).toBeVisible();
  await expect(page.getByText(/already has a GymPulse account/)).toBeVisible();
  expect(await sql(`select 1 from gyms where slug = 'secondgym'`)).toHaveLength(0);
});

test('a plan picked on the home page is already chosen on the plan step', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('region', { name: 'Pricing' }).getByRole('radio', { name: 'Monthly' }).click();
  await page.getByRole('article', { name: 'Pro' }).getByRole('link', { name: 'Start free trial' }).click();
  await expect(page.getByRole('heading', { name: 'Tell us about your gym' })).toBeVisible();
  await page.getByLabel('Gym name').fill('Peak Fitness');
  await page.getByLabel('City or area').fill('Kochi');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Your name').fill('Meera');
  await page.getByLabel('Mobile number').fill('9847011133');
  await page.getByLabel('Email').fill('meera@peak.in');
  await page.getByLabel('Password', { exact: true }).fill('Peakfit#2026');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('radio', { name: /^Pro/ })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('radio', { name: 'Monthly' })).toHaveAttribute('aria-checked', 'true');
});

test('sign-ups switched off in HQ: the register page says so and points to Contact', async ({ page }) => {
  await sql(`update platform_settings set allow_signups = false where id = 1`);
  try {
    await page.goto('/register/');
    await expect(page.getByRole('heading', { name: 'Sign-ups are paused for a short while' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Contact us' })).toHaveAttribute('href', '/#contact');
  } finally {
    await sql(`update platform_settings set allow_signups = true where id = 1`);
  }
});
