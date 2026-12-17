import { expect, test } from './fixtures';
import { quiet, trainerIn } from './helpers';

test.beforeEach(async ({ page }) => quiet(page));

test('trainer gets Today · Members · Plans · Events · Profile, fixed at the bottom', async ({ page }) => {
  await trainerIn(page);
  const nav = page.getByRole('navigation', { name: 'Tabs' });
  await expect(nav.getByRole('link')).toHaveText(['Today', 'Members', 'Plans', 'Events', 'Profile']);
  await expect(nav.getByRole('link', { name: 'Today' })).toHaveAttribute('aria-current', 'page');
  expect(await nav.evaluate((el) => getComputedStyle(el).position)).toBe('fixed');
});

test('housekeeping gets the reduced view: Today · Issues · Inbox · Profile', async ({ page }) => {
  await trainerIn(page, '8113090457');
  const nav = page.getByRole('navigation', { name: 'Tabs' });
  await expect(nav.getByRole('link')).toHaveText(['Today', 'Issues', 'Inbox', 'Profile']);
});
