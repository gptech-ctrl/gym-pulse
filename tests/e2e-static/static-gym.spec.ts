import { expect, test } from '../e2e/fixtures';

// One static site, every gym: the page picks its gym from ?gym= and remembers it on the phone.
test('the link picks the gym and the phone remembers it', async ({ page }) => {
  await page.goto('/m/?gym=IronTemple');
  await expect(page.getByText(/Iron Temple/).first()).toBeVisible();
  await page.goto('/m/');
  await expect(page.getByText(/Iron Temple/).first()).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('gp-gym'))).toBe('irontemple');
});

test('an unknown gym in the link shows gym not found, never another gym', async ({ page }) => {
  await page.goto('/m/?gym=irontemple');
  await expect(page.getByText(/Iron Temple/).first()).toBeVisible();
  await page.goto('/m/?gym=nope');
  await expect(page.getByText('This gym isn’t on GymPulse')).toBeVisible();
  await expect(page.getByText(/Iron Temple/)).toHaveCount(0);
});

test('no gym anywhere: gym not found', async ({ page }) => {
  await page.goto('/admin/');
  await expect(page.getByText('This gym isn’t on GymPulse')).toBeVisible();
});

test('staff sign in on the static site', async ({ page }) => {
  await page.goto('/t/signin/?gym=irontemple');
  await page.getByLabel('Mobile number').fill('9048077351');
  await page.getByLabel('Password', { exact: true }).fill('GymPulse@2026');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL(/\/t\/(today\/)?$/);
  await expect(page.getByText(/Neethu/).first()).toBeVisible();
});
