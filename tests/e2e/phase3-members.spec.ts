import { expect, test } from './fixtures';
import { deskIn, ownerIn, quiet } from './helpers';

test.beforeEach(async ({ page }) => quiet(page));

test('owner adds a member, finds them, and gives an app code', async ({ page }) => {
  await ownerIn(page, /Iron Temple Fitness/);
  await page.goto('/admin/members/');
  await page.getByRole('button', { name: 'Add member' }).click();
  const form = page.getByRole('dialog', { name: 'Add member' });
  await form.getByLabel('Full name').fill('Test Member');
  await form.getByLabel('Mobile number').fill('9000000001');
  await form.getByRole('radio', { name: 'Female' }).click();
  await form.getByRole('checkbox', { name: 'Knee pain' }).click();
  await form.getByRole('button', { name: 'Add member' }).click();

  const panel = page.getByRole('dialog', { name: 'Test Member' });
  await expect(panel).toBeVisible();
  await expect(panel.getByText('No code yet')).toBeVisible();
  await panel.getByRole('button', { name: 'Give code' }).click();
  await expect(panel.getByTestId('new-code')).toHaveText(/^\d{6}$/);
  await expect(panel.getByRole('link', { name: 'Send on WhatsApp' })).toHaveAttribute('href', /^https:\/\/wa\.me\/919000000001\?text=/);
  await page.keyboard.press('Escape');

  await page.getByLabel('Search members').fill('Test Mem');
  await expect(page.getByText('1 member', { exact: true })).toBeVisible();
});

test('front desk freezes a membership for 10 days', async ({ page }) => {
  await deskIn(page);
  await page.goto('/admin/members/');
  await page.getByLabel('Search members').fill('Aparna');
  await page.getByText('Aparna R.').filter({ visible: true }).first().click();
  const panel = page.getByRole('dialog', { name: 'Aparna R.' });
  await panel.getByRole('button', { name: 'Freeze' }).click();
  const f = page.getByRole('dialog', { name: 'Freeze Aparna R.' });
  await f.getByLabel('Days').fill('3');
  await f.getByRole('button', { name: 'Freeze' }).click();
  await expect(f.getByText('A freeze is 7 to 30 days. Enter a whole number in that range.')).toBeVisible();
  await f.getByLabel('Days').fill('10');
  await f.getByRole('button', { name: 'Freeze' }).click();
  await expect(page.getByText('Membership frozen')).toBeVisible();
  await expect(panel.getByText(/^Frozen /)).toBeVisible();
});

test('status chip "Fee due" narrows the list', async ({ page }) => {
  await ownerIn(page);
  await page.goto('/admin/members/');
  const total = Number((await page.getByText(/^\d+ members?$/).textContent())!.split(' ')[0]);
  await page.getByRole('radiogroup', { name: 'Status' }).getByRole('radio', { name: 'Fee due' }).click();
  await expect(async () => {
    const n = Number((await page.getByText(/^\d+ members?$/).textContent())!.split(' ')[0]);
    expect(n).toBeLessThan(total);
  }).toPass();
});
