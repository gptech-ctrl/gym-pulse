import { readFile } from 'node:fs/promises';
import { expect, sql, test } from './fixtures';
import { ownerIn, quiet } from './helpers';
import { formatINR } from '../../lib/money';

test.beforeEach(async ({ page }) => quiet(page));

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==', 'base64');

test('expenses: add one with a bill photo → list, category total and profit update', async ({ page }) => {
  await ownerIn(page);
  await page.goto('/admin/expenses/');
  const before = await sql<{ total: string; coll: string }>(`select coalesce(sum(amount_paise), 0) as total,
     (select coalesce(sum(amount_paise), 0) from public.payments where voided_at is null and date_trunc('month', received_on) = date_trunc('month', public.gym_today(gym_id))) as coll
     from public.expenses where date_trunc('month', spent_on) = date_trunc('month', current_date)`);
  await page.getByRole('button', { name: 'Add expense' }).click();
  const form = page.getByRole('dialog', { name: 'Add expense' });
  await form.getByLabel('Category').selectOption('Electricity');
  await form.getByLabel('Amount in ₹').fill('4,250');
  await form.getByLabel('Note').fill('KSEB bill, Dec');
  await form.getByLabel('Bill photo (optional)').setInputFiles({ name: 'bill.png', mimeType: 'image/png', buffer: png });
  await form.getByRole('button', { name: 'Add expense' }).click();
  await expect(form).toBeHidden();

  const row = page.getByRole('list', { name: 'Expenses' }).getByRole('listitem').filter({ hasText: 'KSEB bill, Dec' });
  await expect(row).toContainText('Electricity · ₹4,250');
  await expect(row.getByRole('link', { name: 'Bill' })).toHaveAttribute('href', /^blob:/);
  await expect(page.getByRole('list', { name: 'Totals by category' })).toContainText('Electricity');
  const [e] = await sql<{ receipt_path: string }>(`select receipt_path from public.expenses where note = 'KSEB bill, Dec'`);
  expect(e!.receipt_path).toMatch(/^[0-9a-f-]{36}\/expenses\/[0-9a-f-]{36}\.(webp|jpg)$/);
  const profit = Number(before[0]!.coll) - Number(before[0]!.total) - 425000;
  // Same formatter as the page: an amount with paise shows two digits (₹1,28,673.50).
  await expect(page.getByText(formatINR(profit), { exact: true })).toBeVisible();

  page.once('dialog', (d) => d.accept());
  await row.getByRole('button', { name: 'Delete Electricity ₹4,250' }).click();
  await expect(row).toHaveCount(0);
});

test('reports: collections this month with KPIs, a chart and Export CSV; other reports load', async ({ page }) => {
  await ownerIn(page);
  await page.goto('/admin/reports/');
  const nav = page.getByRole('navigation', { name: 'Reports' });
  await nav.getByRole('button', { name: 'Collections', exact: true }).click();
  await expect(page.getByRole('figure', { name: 'Collected by method' })).toBeVisible();
  await expect(page.getByRole('table', { name: 'Collections table' }).getByRole('row').nth(1)).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  const file = await (await download).path();
  const csv = (await readFile(file!, 'utf8')).replace(/^﻿/, '');
  expect(csv.split('\r\n')[0]).toContain('Amount (₹)');
  expect(csv.split('\r\n').length).toBeGreaterThan(1);

  for (const name of ['Dues', 'Leads & conversion', 'Trainers', 'Retention', 'Expenses & profit', 'Peak hours', 'Absentees', 'Checklists']) {
    await nav.getByRole('button', { name, exact: true }).click();
    await expect(page.getByRole('region', { name: `${name} report` })).toBeVisible();
  }
  await nav.getByRole('button', { name: 'Trainers', exact: true }).click();
  await page.getByRole('radio', { name: 'This year' }).click();
  await expect(page.getByRole('table', { name: 'Trainers table' })).toContainText('Neethu S.');
});

test('activity: search and filter the log', async ({ page }) => {
  await ownerIn(page);
  await page.goto('/admin/leads/');
  await page.getByRole('button', { name: 'Add enquiry' }).click();
  const form = page.getByRole('dialog', { name: 'Add enquiry' });
  await form.getByLabel('Name').fill('Gopika Nair');
  await form.getByLabel('Mobile number').fill('9000077099');
  await form.getByRole('button', { name: 'Add enquiry' }).click();
  await expect(form).toBeHidden();

  await page.goto('/admin/activity/');
  await page.getByLabel('Search activity').fill('Gopika');
  const log = page.getByRole('list', { name: 'Activity log' });
  await expect(log.getByRole('listitem')).toHaveCount(1);
  await expect(log).toContainText('Anand (owner) added an enquiry · Gopika Nair');
  await page.getByLabel('Search activity').fill('');
  await page.getByLabel('Action').selectOption({ label: 'added an enquiry' });
  await expect(log.getByRole('listitem').first()).toContainText('added an enquiry');
});
