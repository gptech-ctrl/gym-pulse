import { expect, test } from './fixtures';
import { memberSignIn, quiet } from './helpers';

test.beforeEach(async ({ page }) => {
  await quiet(page);
  await memberSignIn(page, '9446022871', '418203');
  await page.waitForURL(/\/m\/$/);
});

test('today: tick a meal and count water; it survives a reload and shows on Home', async ({ page }) => {
  await page.goto('/m/diet/');
  const breakfast = page.getByRole('group', { name: 'Breakfast' });
  await expect(breakfast.getByText('Oats with milk')).toBeVisible();
  await breakfast.getByRole('checkbox', { name: 'Ate breakfast' }).check();
  await expect(breakfast.getByRole('checkbox', { name: 'Ate breakfast' })).toBeChecked();
  await page.getByRole('button', { name: 'Add a glass' }).click();
  await page.getByRole('button', { name: 'Add a glass' }).click();
  await page.getByRole('button', { name: 'Add a glass' }).click();
  await page.getByRole('button', { name: 'Remove a glass' }).click();
  await expect(page.getByTestId('water')).toHaveText('2');
  await page.reload();
  await expect(page.getByRole('group', { name: 'Breakfast' }).getByRole('checkbox', { name: 'Ate breakfast' })).toBeChecked();
  await expect(page.getByTestId('water')).toHaveText('2');
  await page.getByRole('navigation', { name: 'Tabs' }).getByRole('link', { name: 'Home' }).click();
  await expect(page.getByText('1/4')).toBeVisible();
  await expect(page.getByText('2 glasses of water')).toBeVisible();
});

test('my own diet: add and remove foods, saved', async ({ page }) => {
  await page.goto('/m/diet/');
  await page.getByRole('radio', { name: 'My own plan' }).click();
  const lunch = page.getByRole('group', { name: 'Lunch' });
  await lunch.getByLabel('Add food to lunch').fill('Brown rice');
  await lunch.getByRole('button', { name: 'Add', exact: true }).click();
  await lunch.getByLabel('Add food to lunch').fill('Fish curry');
  await lunch.getByRole('button', { name: 'Add', exact: true }).click();
  await lunch.getByRole('button', { name: 'Remove Brown rice' }).click();
  await page.getByRole('button', { name: 'Save diet' }).click();
  await expect(page.getByText('Diet saved')).toBeVisible();
  await page.reload();
  await page.getByRole('radio', { name: 'My own plan' }).click();
  await expect(page.getByRole('group', { name: 'Lunch' }).getByText('Fish curry')).toBeVisible();
  await expect(page.getByRole('group', { name: 'Lunch' }).getByText('Brown rice')).toHaveCount(0);
});
