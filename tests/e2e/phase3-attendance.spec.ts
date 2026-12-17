import { expect, sql, test } from './fixtures';
import { deskIn, quiet } from './helpers';

test.beforeEach(async ({ page }) => {
  await quiet(page);
  // Keep today open and Aparna not yet checked in, whatever day the suite runs.
  await sql(`update public.gyms set weekly_off = '{}'`);
  await sql(`delete from public.holidays where day = public.gym_today(gym_id)`);
  await sql(`delete from public.checkins where member_id = (select id from public.members where member_no = 'IT-1001') and day = public.gym_today(gym_id)`);
});

test('front desk checks Aparna in at the desk → live list', async ({ page }) => {
  await deskIn(page);
  await page.goto('/admin/attendance/');
  const live = page.getByRole('list', { name: 'Checked in today' });
  await expect(live).toBeVisible();
  await expect(live.getByText('Aparna R.')).toHaveCount(0);
  await page.getByLabel('Find a member to check in').fill('Aparna');
  await page.getByRole('button', { name: 'Check in' }).first().click();
  await expect(page.getByText('Aparna R. checked in')).toBeVisible();
  const row = live.getByRole('listitem').filter({ hasText: 'Aparna R.' });
  await expect(row).toContainText('Desk');
  await expect(row).toContainText('by Reshma K.');
});

test('an expired member is refused at the desk', async ({ page }) => {
  await deskIn(page);
  await page.goto('/admin/attendance/');
  await page.getByLabel('Find a member to check in').fill('Joel');
  await page.getByRole('button', { name: 'Check in' }).first().click();
  await expect(page.getByText('Their plan has ended. Renew it before checking in.')).toBeVisible();
});

test('printable QR for her branch', async ({ page }) => {
  await deskIn(page);
  await page.goto('/admin/attendance/');
  await page.getByRole('link', { name: 'Print check-in QR' }).click();
  await expect(page.getByTestId('qr-branch')).toHaveText('Iron Temple Fitness');
  await expect(page.getByRole('img', { name: 'Check-in QR for Iron Temple Fitness' }).locator('svg')).toBeVisible();
});
