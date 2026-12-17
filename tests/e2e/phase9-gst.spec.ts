import { readFile } from 'node:fs/promises';
import { expect, sql, test } from './fixtures';
import { ownerIn, quiet, staffSignIn } from './helpers';

test.beforeEach(async ({ page }) => {
  await quiet(page);
  await sql(`insert into plans (gym_id, name, kind, price_paise, duration_months, sort) select id, 'GST Monthly', 'membership', 180000, 1, 9 from gyms where slug = 'irontemple'`);
});

async function turnOnGst(page: import('./fixtures').Page) {
  await page.goto('/admin/settings/?tab=tax');
  const tab = page.getByRole('tabpanel', { name: 'Tax (GST)' });
  await tab.getByRole('switch', { name: 'Charge GST' }).click();
  await tab.getByLabel('GSTIN').fill('27AAPFU0939F1ZW');
  await expect(tab.getByText('Check the GSTIN — it’s 15 characters and the last-but-one is Z')).toBeVisible();
  await tab.getByLabel('GSTIN').fill('27AAPFU0939F1ZV');
  await expect(tab.getByText('Check the GSTIN — it’s 15 characters and the last-but-one is Z')).toHaveCount(0);
  await tab.getByLabel('Legal name').fill('Iron Temple Fitness LLP');
  await tab.getByLabel('Invoice address').fill('Kadavanthra, Kochi 682020');
  await tab.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved')).toBeVisible();
  return tab;
}

async function collectFor(page: import('./fixtures').Page, name: string, plan = 'GST Monthly · ₹1,800') {
  await page.goto('/admin/collect/');
  await page.getByRole('button', { name: 'Choose member' }).click();
  const pick = page.getByRole('dialog', { name: 'Choose member' });
  await pick.getByLabel('Search members').fill(name);
  await pick.getByRole('button', { name: new RegExp(name) }).click();
  const newPlan = page.getByRole('radio', { name: 'New plan' });
  if (await newPlan.isVisible()) await newPlan.click();
  await page.getByLabel('Plan').selectOption({ label: plan });
  await page.getByRole('radio', { name: 'Cash' }).click();
}

test('owner turns GST on; a receipt becomes a tax invoice', async ({ page }) => {
  await ownerIn(page);
  await turnOnGst(page);
  await collectFor(page, 'Kiran Das');
  await expect(page.getByText('Prices include GST 18%')).toBeVisible();
  await page.getByRole('button', { name: 'Collect ₹1,800' }).click();
  await page.waitForURL(/\/admin\/receipt\/\?no=/);
  await expect(page.getByRole('heading', { name: 'Tax invoice' })).toBeVisible();
  await expect(page.getByText('GSTIN 27AAPFU0939F1ZV')).toBeVisible();
  await expect(page.getByText('SAC 999723')).toBeVisible();
  await expect(page.getByText('Taxable value')).toBeVisible();
  await expect(page.getByText('₹1,525.42')).toBeVisible();
  await expect(page.getByText('CGST 9%')).toBeVisible();
  await expect(page.getByText('SGST 9%')).toBeVisible();
  await expect(page.getByText('₹137.29')).toHaveCount(2);
});

test('GST added on top: Collect shows the tax line and collects ₹2,124; the GST summary adds up and exports', async ({ page }) => {
  await ownerIn(page);
  const tab = await turnOnGst(page);
  await tab.getByRole('switch', { name: 'Plan prices include GST' }).click();
  await tab.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved')).toBeVisible();

  await collectFor(page, 'Joel Mathew');
  await expect(page.getByText('Plan ₹1,800 + GST 18% ₹324 = ₹2,124')).toBeVisible();
  await page.getByRole('button', { name: 'Collect ₹2,124' }).click();
  await page.waitForURL(/\/admin\/receipt\/\?no=/);
  await expect(page.getByText('Paid ₹2,124')).toBeVisible();
  await expect(page.getByText('CGST 9%')).toBeVisible();
  await expect(page.getByText('₹162.00')).toHaveCount(2);

  await page.goto('/admin/reports/');
  await page.getByRole('navigation', { name: 'Reports' }).getByRole('button', { name: 'GST summary', exact: true }).click();
  const table = page.getByRole('table', { name: 'GST summary table' });
  await expect(table).toContainText('₹1,800');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  const csv = (await readFile((await (await download).path())!, 'utf8')).replace(/^﻿/, '');
  expect(csv.split('\r\n')[0]).toBe('Month,Type,Taxable value (₹),CGST (₹),SGST (₹),Total (₹)');
  expect(csv).toContain('1800');
});

test('GST on top with paise: the amount due is shown and collected to the paisa', async ({ page }) => {
  await sql(`insert into plans (gym_id, name, kind, price_paise, duration_months, sort) select id, 'GST Quarterly', 'membership', 399900, 3, 9 from gyms where slug = 'irontemple'`);
  await ownerIn(page);
  const tab = await turnOnGst(page);
  await tab.getByRole('switch', { name: 'Plan prices include GST' }).click();
  await tab.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved')).toBeVisible();
  await collectFor(page, 'Joel Mathew', 'GST Quarterly · ₹3,999');
  await expect(page.getByText('Plan ₹3,999 + GST 18% ₹719.82 = ₹4,718.82')).toBeVisible();
  await page.getByRole('button', { name: 'Collect ₹4,718.82' }).click();
  await page.waitForURL(/\/admin\/receipt\/\?no=/);
  await expect(page.getByText('Paid ₹4,718.82')).toBeVisible();
});

test('with GST off a receipt has no tax lines; a manager has no Tax tab', async ({ page }) => {
  await ownerIn(page);
  await collectFor(page, 'Kiran Das');
  await page.getByRole('button', { name: 'Collect ₹1,800' }).click();
  await page.waitForURL(/\/admin\/receipt\/\?no=/);
  await expect(page.getByText('Paid ₹1,800')).toBeVisible();
  await expect(page.getByText(/GSTIN|CGST|Taxable value/)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Tax invoice' })).toHaveCount(0);

  await page.context().clearCookies();
  await page.evaluate(() => localStorage.clear());
  await staffSignIn(page, 'admin', 'divya@irontemple.in');
  await page.waitForURL(/\/admin\/$/);
  await page.goto('/admin/settings/');
  await expect(page.getByRole('tab', { name: 'Tax (GST)' })).toHaveCount(0);
});
