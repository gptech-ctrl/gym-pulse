import { expect, sql, test } from './fixtures';
import { memberSignIn, quiet } from './helpers';

test.beforeEach(async ({ page }) => {
  await quiet(page);
  await memberSignIn(page, '9446022871', '418203');
  await page.waitForURL(/\/m\/$/);
  await page.getByRole('navigation', { name: 'Tabs' }).getByRole('link', { name: 'Profile' }).click();
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible();
});

const me = async () => (await sql<{ name: string; emergency_contact: string; height_cm: string; notify: Record<string, boolean>; theme: string }>(
  `select name, emergency_contact, height_cm, notify, theme from members where member_no = 'IT-1001'`))[0]!;

test('edit details and emergency contact; saved', async ({ page }) => {
  await expect(page.getByText('IT-1001')).toBeVisible();
  await page.getByLabel('Full name').fill('Aparna Menon K');
  await page.getByLabel('Emergency contact').fill('Rajan · 9446000111');
  await page.getByLabel('Height (cm)').fill('163');
  await page.getByRole('button', { name: 'Save details' }).click();
  await expect(page.getByText('Details saved')).toBeVisible();
  const r = await me();
  expect(r.name).toBe('Aparna Menon K');
  expect(r.emergency_contact).toBe('Rajan · 9446000111');
  expect(Number(r.height_cm)).toBe(163);
});

test('a name that is too short is refused', async ({ page }) => {
  await page.getByLabel('Full name').fill('A');
  await page.getByRole('button', { name: 'Save details' }).click();
  await expect(page.getByText('Enter your full name — at least 2 letters.')).toBeVisible();
  await expect(page.getByLabel('Full name')).toHaveAttribute('aria-invalid', 'true');
});

test('notify switches persist', async ({ page }) => {
  const offers = page.getByRole('switch', { name: 'Gym news and offers' });
  const before = (await offers.getAttribute('aria-checked')) === 'true';
  await offers.click();
  await expect(offers).toHaveAttribute('aria-checked', String(!before));
  await expect.poll(async () => (await me()).notify.gym).toBe(!before);
  await page.reload();
  await expect(page.getByRole('switch', { name: 'Gym news and offers' })).toHaveAttribute('aria-checked', String(!before));
});

test('theme Dark applies and is kept', async ({ page }) => {
  await page.getByRole('radio', { name: 'Dark' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect.poll(async () => (await me()).theme).toBe('dark');
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/dark/);
});

test('devices list shows this phone; sign out goes to sign-in', async ({ page }) => {
  const devices = page.getByRole('list', { name: 'Signed-in phones' });
  await expect(devices.getByRole('listitem').filter({ hasText: 'This phone' })).toHaveCount(1);
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await page.waitForURL(/\/m\/signin\/$/);
});
