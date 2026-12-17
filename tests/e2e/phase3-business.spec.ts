import { expect, test } from './fixtures';
import { ownerIn, quiet } from './helpers';

test.beforeEach(async ({ page }) => quiet(page));

test('owner changes the Monthly price → Collect fee shows it', async ({ page }) => {
  await ownerIn(page);
  await page.goto('/admin/plans/');
  await page.getByRole('list', { name: 'Memberships' }).getByRole('listitem').filter({ hasText: 'Monthly' }).getByRole('button', { name: 'Edit' }).click();
  const form = page.getByRole('dialog', { name: 'Edit Monthly' });
  await form.getByLabel('Price (₹)').fill('1600');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByTestId('price-Monthly')).toHaveText('₹1,600');

  await page.goto('/admin/collect/');
  await page.getByRole('button', { name: 'Choose member' }).click();
  await page.getByRole('dialog', { name: 'Choose member' }).getByLabel('Search members').fill('Kiran Das');
  await page.getByRole('dialog', { name: 'Choose member' }).getByRole('button', { name: /Kiran Das/ }).click();
  const newPlan = page.getByRole('radio', { name: 'New plan' });
  if (await newPlan.isVisible()) await newPlan.click();
  await expect(page.getByLabel('Plan').locator('option', { hasText: 'Monthly · ₹1,600' })).toHaveCount(1);
});

test('hide an add-on, switch an offer on', async ({ page }) => {
  await ownerIn(page);
  await page.goto('/admin/plans/');
  await page.getByRole('switch', { name: 'Show Locker' }).click();
  await expect(page.getByRole('list', { name: 'Add-ons' }).getByRole('listitem').filter({ hasText: 'Locker' })).toContainText('Hidden');
  await page.getByRole('list', { name: 'Offers' }).getByRole('switch', { name: 'Students 15%' }).click();
  await expect(page.getByRole('list', { name: 'Offers' }).getByRole('switch', { name: 'Students 15%' })).toHaveAttribute('aria-checked', 'true');
});

test('owner adds a branch', async ({ page }) => {
  await ownerIn(page);
  await page.goto('/admin/branches/');
  await page.getByRole('button', { name: 'Add branch' }).click();
  const form = page.getByRole('dialog', { name: 'Add branch' });
  await form.getByLabel('Name').fill('Iron Temple Kaloor');
  await form.getByLabel('Area').fill('Kaloor');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('list', { name: 'Branches' }).getByText('Iron Temple Kaloor')).toBeVisible();
});
