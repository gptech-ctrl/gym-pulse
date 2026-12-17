import { expect, lastMail, sql, test } from './fixtures';
import { ownerIn, quiet } from './helpers';

test.beforeEach(async ({ page }) => quiet(page));

test('add a holiday for tomorrow → it is listed', async ({ page }) => {
  const [{ d }] = (await sql<{ d: string }>(`select (public.gym_today(id) + 1)::text as d from public.gyms where slug = 'irontemple'`)) as [{ d: string }];
  await sql(`delete from public.holidays where day = $1::date`, [d]);
  await ownerIn(page);
  await page.goto('/admin/settings/?tab=gym');
  await page.getByLabel('Date').fill(d);
  await page.getByLabel('Holiday name').fill('Test day off');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Holidays' }).getByText('Test day off')).toBeVisible();
});

test('member colour → the phone preview updates', async ({ page }) => {
  await ownerIn(page);
  await page.goto('/admin/settings/?tab=apps');
  await page.getByLabel('Member app colour', { exact: true }).fill('#FF5A1F');
  await expect(page.getByTestId('Member app preview').locator('[data-color]').first()).toHaveAttribute('data-color', '#ff5a1f');
  await page.getByRole('button', { name: 'Save app look' }).click();
  await expect(page.getByText(/Phones pick up the new look/)).toBeVisible();
  await expect(page.getByTestId('gym-link')).toHaveText(/\/m\/\?gym=irontemple$/);
});

test('change the owner PIN → voiding a payment asks for it', async ({ page }) => {
  await sql(`insert into public.payments (gym_id, branch_id, member_id, amount_paise, method, received_on, receipt_no)
             select m.gym_id, m.branch_id, m.id, 150000, 'cash', public.gym_today(m.gym_id), 'IT/T/000001' from public.members m where m.member_no = 'IT-1044'`);
  await ownerIn(page);
  await page.goto('/admin/settings/?tab=security');
  await page.getByLabel('Current PIN').fill('2468');
  await page.getByLabel('New PIN', { exact: true }).fill('1357');
  await page.getByLabel('Repeat new PIN').fill('1357');
  await page.getByRole('button', { name: 'Change PIN' }).click();
  await expect(page.getByText('PIN saved')).toBeVisible();

  await page.goto(`/admin/receipt/?no=${encodeURIComponent('IT/T/000001')}`);
  await page.getByRole('button', { name: 'Void payment' }).click();
  const dlg = page.getByRole('dialog', { name: 'Void IT/T/000001' });
  await dlg.getByLabel('Reason').fill('Entered twice');
  await dlg.getByLabel('Gym admin PIN').fill('2468');
  await dlg.getByRole('button', { name: 'Void payment' }).click();
  await expect(dlg.getByText('That PIN is not right.')).toBeVisible();
  await dlg.getByLabel('Gym admin PIN').fill('1357');
  await dlg.getByRole('button', { name: 'Void payment' }).click();
  await expect(page.getByText('Voided · Entered twice')).toBeVisible();
});

test('Users & access: send a staff login link; anyone can open My profile', async ({ page }) => {
  await ownerIn(page);
  await page.goto('/admin/settings/?tab=users');
  const row = page.getByRole('list', { name: 'Staff accounts' }).getByRole('listitem').filter({ hasText: 'Reshma K.' });
  await row.getByRole('button', { name: 'Send login link' }).click();
  await expect(page.getByText('Login link sent to reshma@irontemple.in')).toBeVisible();
  await expect.poll(async () => decodeURIComponent((await lastMail('reshma@irontemple.in'))?.link ?? '')).toContain('type=recovery&redirect_to=http://localhost:3100/admin/reset/');
  await page.goto('/admin/profile/');
  await expect(page.getByLabel('Your name')).toHaveValue('Anand');
});
