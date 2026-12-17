import { expect, sql, test } from './fixtures';
import { onShift, quiet, trainerIn } from './helpers';

const idOf = async (no: string) => (await sql<{ id: string }>(`select id from public.members where member_no = $1`, [no]))[0]!.id;

test.beforeEach(async ({ page }) => quiet(page));

test('Members: assigned by default, search and filters; detail shows profile, health and allowed actions', async ({ page }) => {
  await onShift(page, 'Neethu S.', sql);
  await trainerIn(page);
  await page.getByRole('navigation', { name: 'Tabs' }).getByRole('link', { name: 'Members' }).click();
  await expect(page.getByRole('radio', { name: 'Assigned' })).toHaveAttribute('aria-checked', 'true');
  const list = page.getByRole('list', { name: 'Members' });
  await expect(list.getByRole('link', { name: /Aparna R\./ })).toBeVisible();
  await expect(list.getByRole('link', { name: /Kiran Das/ })).toHaveCount(0); // Vishnu's member

  await page.getByRole('radio', { name: 'All gym' }).click();
  await page.getByLabel('Search members').fill('Kiran');
  await expect(list.getByRole('link')).toHaveCount(1);
  await expect(list.getByRole('link', { name: /Kiran Das/ })).toBeVisible();

  await page.getByLabel('Search members').fill('');
  await page.getByRole('radio', { name: 'Assigned' }).click();
  await list.getByRole('link', { name: /Aparna R\./ }).click();
  await expect(page.getByRole('heading', { name: 'Aparna R.' })).toBeVisible();
  await expect(page.getByText('Knee pain')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Edit workout' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'App code' })).toBeVisible();
  await expect(page.getByRole('link', { name: '₹ Collect fee' })).toHaveCount(0);
});

test('a trainer with only the workouts permission sees only assigned members', async ({ page }) => {
  await trainerIn(page, '9744028816'); // Akhil, PowerHouse
  await page.goto('/t/members/');
  await page.getByRole('radio', { name: 'All gym' }).click();
  await page.getByLabel('Search members').fill('Aparna');
  await expect(page.getByText('Nothing matches “Aparna”')).toBeVisible();
  await page.goto(`/t/member/?id=${await idOf('IT-1001')}`);
  await expect(page.getByText("Your account can't open this page")).toBeVisible();
});
