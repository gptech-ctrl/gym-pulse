import { expect, test } from './fixtures';
import { deskIn, ownerIn, quiet } from './helpers';

test.beforeEach(async ({ page }) => quiet(page));

test('owner: money tiles, compare branches, period switch', async ({ page }) => {
  await ownerIn(page);
  await expect(page.getByText('Collected today')).toBeVisible();
  await expect(page.getByText('Collected today').locator('..')).toContainText('₹');
  await expect(page.getByText('Check-ins today')).toBeVisible();
  const table = page.getByRole('table', { name: 'Compare branches' });
  await expect(table).toBeVisible();
  await expect(table.getByRole('row')).toHaveCount(4); // header + 3 branches
  await page.getByRole('radiogroup', { name: 'Period' }).getByRole('radio', { name: 'Week' }).click();
  await expect(page.getByText('Check-ins this week')).toBeVisible();
  await page.getByRole('radiogroup', { name: 'Branch' }).getByRole('radio', { name: 'Iron Temple Fitness' }).click();
  await expect(table).toBeHidden();
  await expect(page.getByText('Check-ins this week')).toBeVisible();
});

test('front desk without reports: no money on the dashboard', async ({ page }) => {
  await deskIn(page);
  await expect(page.getByText('Check-ins today')).toBeVisible();
  await expect(page.getByText(/Collected/)).toHaveCount(0);
  await expect(page.getByText('Fees due')).toHaveCount(0);
});
