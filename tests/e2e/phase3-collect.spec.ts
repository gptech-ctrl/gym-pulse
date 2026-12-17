import { expect, test } from './fixtures';
import { alert, deskIn, quiet } from './helpers';

test.beforeEach(async ({ page }) => quiet(page));

async function pickKiran(page: import('./fixtures').Page) {
  await page.goto('/admin/collect/');
  await page.getByRole('button', { name: 'Choose member' }).click();
  await page.getByRole('dialog', { name: 'Choose member' }).getByLabel('Search members').fill('Kiran Das');
  await page.getByRole('dialog', { name: 'Choose member' }).getByRole('button', { name: /Kiran Das/ }).click();
  await expect(page.getByText('IT-1044', { exact: false }).first()).toBeVisible();
  const newPlan = page.getByRole('radio', { name: 'New plan' });
  if (await newPlan.isVisible()) await newPlan.click();
}

test('front desk collects Monthly in cash → receipt → today\'s list', async ({ page }) => {
  await deskIn(page);
  await pickKiran(page);
  await page.getByLabel('Plan').selectOption({ label: 'Monthly · ₹1,500' });
  await page.getByRole('radio', { name: 'Cash' }).click();
  await page.getByRole('button', { name: 'Collect ₹1,500' }).click();
  await page.waitForURL(/\/admin\/receipt\/\?no=/);
  await expect(page.getByText('Paid ₹1,500')).toBeVisible();
  await expect(page.getByTestId('receipt-no')).toHaveText(/^IT\/\d{2}-\d{2}\/\d{6}$/);
  const no = await page.getByTestId('receipt-no').textContent();
  await expect(page.getByRole('link', { name: 'Share on WhatsApp' })).toHaveAttribute('href', /wa\.me\/919020088341\?text=/);
  await page.getByRole('link', { name: 'Back to Collect fee' }).click();
  await expect(page.getByRole('list', { name: "Today's payments" }).getByText(no!)).toBeVisible();
});

test('part payment, then the balance', async ({ page }) => {
  await deskIn(page);
  await pickKiran(page);
  await page.getByLabel('Plan').selectOption({ label: 'Monthly · ₹1,500' });
  await page.getByLabel('Amount received (₹)').fill('1000');
  await expect(page.getByText('Part payment · ₹500 stays due')).toBeVisible();
  await page.getByRole('button', { name: 'Collect ₹1,000' }).click();
  await expect(page.getByText('Balance due ₹500')).toBeVisible();
  const firstReceipt = page.url();

  await pickKiran(page);
  await page.getByRole('radio', { name: /^Balance/ }).click();
  await page.getByRole('radio', { name: 'UPI' }).click();
  await page.getByLabel('Reference').fill('UPI-77');
  await page.getByRole('button', { name: 'Collect ₹500' }).click();
  await expect(page.getByText('Fully paid')).toBeVisible();

  // A reprint of the first receipt still shows what was due after that payment.
  await page.goto(firstReceipt);
  await expect(page.getByText('Balance due ₹500')).toBeVisible();
  await expect(page.getByText('Fully paid')).toHaveCount(0);
});

test('a new plan carries the balance still due', async ({ page }) => {
  await deskIn(page);
  await pickKiran(page);
  await page.getByLabel('Plan').selectOption({ label: 'Monthly · ₹1,500' });
  await page.getByLabel('Amount received (₹)').fill('1000');
  await page.getByRole('button', { name: 'Collect ₹1,000' }).click();
  await expect(page.getByText('Balance due ₹500')).toBeVisible();

  await page.goto('/admin/collect/');
  await page.getByRole('button', { name: 'Choose member' }).click();
  await page.getByRole('dialog', { name: 'Choose member' }).getByLabel('Search members').fill('Kiran Das');
  await page.getByRole('dialog', { name: 'Choose member' }).getByRole('button', { name: /Kiran Das/ }).click();
  await page.getByRole('radio', { name: 'New plan' }).click();
  await page.getByLabel('Plan').selectOption({ label: 'Monthly · ₹1,500' });
  await expect(page.getByText('Previous balance')).toBeVisible();
  await page.getByRole('button', { name: 'Collect ₹2,000' }).click();
  await page.waitForURL(/\/admin\/receipt\/\?no=/);
  await expect(page.getByText('Previous balance')).toBeVisible();
  await expect(page.getByText('Fully paid')).toBeVisible();
});

test('typing a grouped or half-typed amount never breaks the page', async ({ page }) => {
  await deskIn(page);
  await pickKiran(page);
  await page.getByLabel('Plan').selectOption({ label: 'Monthly · ₹1,500' });
  const amt = page.getByLabel('Amount received (₹)');
  await amt.fill('1,000');
  await expect(page.getByText('Part payment · ₹500 stays due')).toBeVisible();
  await amt.fill('1000.');
  await expect(page.getByRole('button', { name: 'Collect ₹1,000' })).toBeVisible();
  await amt.fill('abc');
  await page.getByRole('button', { name: /^Collect/ }).click();
  await expect(page.getByText('Enter the amount received in rupees, like 1500 — or leave it empty for the full amount.')).toBeVisible();
});

test('no future received-on dates', async ({ page }) => {
  await deskIn(page);
  await pickKiran(page);
  const d = page.getByLabel('Received on');
  const max = await d.getAttribute('max');
  const next = new Date(new Date(`${max}T00:00:00Z`).getTime() + 864e5).toISOString().slice(0, 10);
  await d.fill(next);
  await page.getByRole('button', { name: /^Collect/ }).click();
  expect(await d.evaluate((el: HTMLInputElement) => el.validity.rangeOverflow)).toBe(true);
  await expect(page).toHaveURL(/\/admin\/collect\//);
  await expect(alert(page)).toHaveCount(0);
});
