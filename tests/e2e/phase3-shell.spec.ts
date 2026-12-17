import { expect, test } from './fixtures';
import { deskIn, isPhone, navTo, ownerIn, quiet } from './helpers';

test.beforeEach(async ({ page }) => quiet(page));

test('owner sees the grouped sidebar (drawer on phones)', async ({ page }) => {
  await ownerIn(page);
  const nav = page.getByRole('navigation', { name: 'Main' });
  if (isPhone(page)) {
    await expect(nav).toBeHidden();
    await page.getByRole('button', { name: 'Open menu' }).click();
  }
  for (const g of ['DAILY', 'MEMBERS', 'TEAM', 'BUSINESS']) await expect(nav.getByText(g, { exact: true })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page');
  await expect(nav.getByRole('link', { name: 'Settings' })).toBeVisible();
});

test('branch chips: three branches and All branches', async ({ page }) => {
  await ownerIn(page);
  const chips = page.getByRole('radiogroup', { name: 'Branch' });
  for (const b of ['Iron Temple Fitness', 'Iron Temple Ladies', 'PowerHouse Gym', 'All branches']) await expect(chips.getByRole('radio', { name: b })).toBeVisible();
  await expect(chips.getByRole('radio', { name: 'All branches' })).toHaveAttribute('aria-checked', 'true');
  await chips.getByRole('radio', { name: 'PowerHouse Gym' }).click();
  await expect(chips.getByRole('radio', { name: 'PowerHouse Gym' })).toHaveAttribute('aria-checked', 'true');
  await page.reload();
  await expect(page.getByRole('radiogroup', { name: 'Branch' }).getByRole('radio', { name: 'PowerHouse Gym' })).toHaveAttribute('aria-checked', 'true');
});

test('front desk: reduced sidebar, and settings is refused', async ({ page }) => {
  await deskIn(page);
  if (isPhone(page)) await page.getByRole('button', { name: 'Open menu' }).click();
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link', { name: 'Collect fee' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Settings' })).toHaveCount(0);
  await expect(nav.getByRole('link', { name: 'Reports' })).toHaveCount(0);
  await page.goto('/admin/settings/');
  await expect(page.getByText("Your account can't open this page")).toBeVisible();
});

test('the sidebar opens a Phase 6 page', async ({ page }) => {
  await ownerIn(page);
  await navTo(page, 'Leads');
  await expect(page).toHaveURL(/\/admin\/leads\/$/);
  await expect(page.getByRole('heading', { name: 'Leads' })).toBeVisible();
});

test('installed portal offline: the dashboard reopens with what it last loaded', async ({ page, context }) => {
  await ownerIn(page);
  await expect(page.getByText('Check-ins today')).toBeVisible();
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload(); // controlled by the worker; the dashboard document and data are cached
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await expect(page.getByText('Check-ins today')).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText(/^You're offline — showing what was last loaded/)).toBeVisible();
  await expect(page.getByText('Check-ins today')).toBeVisible();
  await context.setOffline(false);
});
