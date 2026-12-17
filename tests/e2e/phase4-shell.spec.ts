import { expect, sql, test } from './fixtures';
import { memberSignIn, quiet } from './helpers';

test.beforeEach(async ({ page }) => quiet(page));

/** Today must be an open day for check-in tests, whatever the calendar says. */
async function openToday() {
  await sql(`update public.gyms set weekly_off = '{}' where slug = 'irontemple'`);
  await sql(`delete from public.holidays where day = public.gym_today((select id from public.gyms where slug = 'irontemple'))`);
}

test('first sign-in: "Is this right?" → onboarding → Home', async ({ page }) => {
  await sql(`update public.members set onboarded_at = null where member_no = 'IT-1001'`);
  await memberSignIn(page, '9446022871', '418203');
  await page.waitForURL(/\/m\/welcome\/$/);
  await expect(page.getByRole('heading', { name: 'Is this right?' })).toBeVisible();
  await expect(page.getByLabel('Full name')).toHaveValue('Aparna R.');
  await page.getByRole('button', { name: 'Looks right' }).click();
  await expect(page.getByText('Step 1 of 5')).toBeVisible();
  await page.getByRole('radio', { name: /Lose fat/ }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('radio', { name: /Beginner/ }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Continue' }).click(); // health: keep what the desk entered
  await page.getByRole('button', { name: 'Continue' }).click(); // routine
  await page.getByRole('button', { name: 'Continue' }).click(); // reminders
  await expect(page.getByText('All done')).toBeVisible();
  await page.getByRole('button', { name: 'Open my gym' }).click();
  await page.waitForURL(/\/m\/$/);
  await expect(page.getByText('Hi, Aparna')).toBeVisible();
  const [row] = await sql<{ onboarded: boolean; goal: string }>(`select onboarded_at is not null as onboarded, goal from public.members where member_no = 'IT-1001'`);
  expect(row).toEqual({ onboarded: true, goal: 'Lose fat' });
});

test('a returning member lands on Home; the bottom nav stays put while scrolling', async ({ page }) => {
  await memberSignIn(page, '9446022871', '418203');
  await page.waitForURL(/\/m\/$/);
  const nav = page.getByRole('navigation', { name: 'Tabs' });
  await expect(nav.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
  const before = await nav.boundingBox();
  await page.mouse.wheel(0, 2000);
  await page.waitForTimeout(200);
  const after = await nav.boundingBox();
  expect(after!.y).toBe(before!.y);
  expect(before!.y + before!.height).toBeLessThanOrEqual(page.viewportSize()!.height + 1);
  await nav.getByRole('link', { name: 'Workout' }).click();
  await page.waitForURL(/\/m\/workout\/$/);
  await expect(nav.getByRole('link', { name: 'Workout' })).toHaveAttribute('aria-current', 'page');
});

test('QR check-in: success with streak, then "already", and a bad code', async ({ page }) => {
  await openToday();
  const [br] = await sql<{ token: string }>(`select checkin_token as token from public.branches where id = '20000000-0000-0000-0000-000000000001'`);
  await memberSignIn(page, '9446022871', '418203');
  await page.waitForURL(/\/m\/$/);
  await page.goto(`/m/checkin/?t=${br!.token}`);
  await expect(page.getByRole('heading', { name: "You're checked in" })).toBeVisible();
  await expect(page.getByText(/day streak/)).toBeVisible();
  await page.goto(`/m/checkin/?t=${br!.token}`);
  await expect(page.getByRole('heading', { name: 'Already checked in today' })).toBeVisible();
  await page.goto('/m/checkin/?t=nope');
  await expect(page.getByRole('heading', { name: "That QR code isn't from your gym" })).toBeVisible();
  const [cnt] = await sql<{ n: number }>(`select count(*)::int as n from public.checkins c join public.members m on m.id = c.member_id
    where m.member_no = 'IT-1001' and c.day = public.gym_today(m.gym_id)`);
  expect(cnt!.n).toBe(1);
});

test('check-in on a closed day explains why', async ({ page }) => {
  await sql(`update public.gyms set weekly_off = array[0,1,2,3,4,5,6] where slug = 'irontemple'`);
  const [br] = await sql<{ token: string }>(`select checkin_token as token from public.branches where id = '20000000-0000-0000-0000-000000000001'`);
  await memberSignIn(page, '9446022871', '418203');
  await page.waitForURL(/\/m\/$/);
  await page.goto(`/m/checkin/?t=${br!.token}`);
  await expect(page.getByRole('heading', { name: 'The gym is closed today' })).toBeVisible();
});
