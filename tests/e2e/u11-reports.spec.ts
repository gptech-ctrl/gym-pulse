import { readFile } from 'node:fs/promises';
import { expect, sql, test, type Page } from './fixtures';
import { ownerIn, quiet } from './helpers';

test.beforeEach(async ({ page }) => quiet(page));

// SUPER-ADMIN-AND-REPORTS §4: the rebuilt Reports page.
const kpi = (page: Page, label: string) => page.getByRole('group', { name: label, exact: true }).locator('[data-kpi]');
const open = async (page: Page, name: string) => {
  await page.getByRole('navigation', { name: 'Reports' }).getByRole('button', { name, exact: true }).click();
  await expect(page.getByRole('region', { name: `${name} report` })).toBeVisible();
};
const num = (s: string | null) => Number((s ?? '').replace(/[₹,%\s]/g, ''));

test('attendance: daily, weekly and monthly each show KPIs, one chart and a table', async ({ page }) => {
  await ownerIn(page);
  await page.goto('/admin/reports/');
  await open(page, 'Daily attendance');
  await expect(page.getByLabel('Day')).toBeVisible();
  await expect(kpi(page, 'Check-ins')).not.toHaveText('');
  await expect(page.getByRole('figure', { name: 'Check-ins by hour' })).toBeVisible();
  const daily = num(await kpi(page, 'Check-ins').textContent());
  expect(daily).toBeGreaterThan(0);
  await expect(page.getByText(`${daily} rows`)).toBeVisible();

  await open(page, 'Weekly attendance');
  await expect(page.getByRole('radiogroup', { name: 'Week' })).toBeVisible();
  await expect(page.getByRole('figure', { name: 'Check-ins by day' })).toBeVisible();
  await expect(page.getByRole('table', { name: 'Weekly attendance table' }).getByRole('row')).toHaveCount(8);
  await page.getByRole('radio', { name: 'Last week' }).click();
  await expect(kpi(page, 'Daily average')).toBeVisible();

  await open(page, 'Monthly attendance');
  await expect(page.getByLabel('Month', { exact: true }).and(page.locator('input[type=month]'))).toBeVisible();
  await expect(kpi(page, 'Regulars (3+ a week)')).toBeVisible();
  await expect(page.getByRole('figure', { name: 'Check-ins by day of month' })).toBeVisible();
  await expect(page.getByRole('table', { name: 'Monthly attendance table' })).toContainText('IT-');
});

test('exports: CSV, Excel (.xlsx) and a print view with the gym name and period', async ({ page }) => {
  await ownerIn(page);
  await page.goto('/admin/reports/');
  await open(page, 'Daily attendance');
  let dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  const csv = (await readFile((await (await dl).path())!, 'utf8')).replace(/^\uFEFF/, '');
  expect(csv.split('\r\n')[0]).toBe('Time,Member ID,Name,Branch,How');

  dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Excel' }).click();
  const x = await dl;
  expect(x.suggestedFilename()).toMatch(/^iron-temple.*-attendance_daily-.*\.xlsx$/);
  const bytes = await readFile((await x.path())!);
  expect(bytes.subarray(0, 2).toString()).toBe('PK');
  expect(bytes.includes(Buffer.from('xl/worksheets/sheet1.xml'))).toBe(true);

  await page.evaluate(() => { (window as unknown as { printed: boolean }).printed = false; window.print = () => { (window as unknown as { printed: boolean }).printed = true; }; });
  await page.getByRole('button', { name: 'PDF' }).click();
  expect(await page.evaluate(() => (window as unknown as { printed: boolean }).printed)).toBe(true);
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('heading', { name: /Iron Temple.* · Daily attendance/ })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Reports' })).toBeHidden();
  await page.emulateMedia({ media: 'screen' });
});

test('new joins: the KPI tiles equal the table (count and paid total)', async ({ page }) => {
  await ownerIn(page);
  await page.goto('/admin/reports/');
  await open(page, 'New joins');
  await page.getByRole('radio', { name: 'This year' }).click();
  const n = num(await kpi(page, 'New members').textContent());
  expect(n).toBeGreaterThan(0);
  await expect(page.getByText(new RegExp(`^${n} rows?`))).toBeVisible();
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  const lines = (await readFile((await (await dl).path())!, 'utf8')).replace(/^\uFEFF/, '').trim().split('\r\n');
  expect(lines.length - 1).toBe(n);
  const paidAt = lines[0]!.split(',').indexOf('Paid (₹)');
  const sum = lines.slice(1).reduce((a, l) => a + Number(l.split(',')[paidAt] || 0), 0);
  expect(Math.round(sum * 100)).toBe(Math.round(num(await kpi(page, 'Joining revenue').textContent()) * 100));
});

test('Email me saves a schedule for this report; Stop emails removes it', async ({ page }) => {
  await ownerIn(page);
  await page.goto('/admin/reports/');
  await open(page, 'Weekly attendance');
  await page.getByRole('button', { name: 'Email me' }).click();
  const dlg = page.getByRole('dialog', { name: 'Email Weekly attendance' });
  await expect(dlg.getByText('every Monday morning')).toBeVisible();
  await dlg.getByLabel('Also send to (optional)').fill('accounts@irontemple.in');
  await dlg.getByRole('button', { name: 'Email me' }).click();
  await expect(page.getByText('Weekly attendance will be emailed every Monday morning')).toBeVisible();
  expect(await sql(`select report, frequency, emails from report_schedules`)).toEqual([{ report: 'attendance_weekly', frequency: 'weekly', emails: ['accounts@irontemple.in'] }]);

  await page.getByRole('button', { name: 'Email me' }).click();
  await dlg.getByRole('button', { name: 'Stop emails' }).click();
  await expect(page.getByText('Weekly attendance emails stopped')).toBeVisible();
  expect(await sql(`select 1 from report_schedules`)).toHaveLength(0);
});

test('branch filter: one branch shows fewer check-ins than all branches', async ({ page }) => {
  await ownerIn(page);
  await page.goto('/admin/reports/');
  await open(page, 'Daily attendance');
  const all = num(await kpi(page, 'Check-ins').textContent());
  await page.getByRole('radio', { name: 'Iron Temple Ladies' }).click();
  await expect(kpi(page, 'Check-ins')).not.toHaveText(String(all));
  const one = num(await kpi(page, 'Check-ins').textContent());
  expect(one).toBeLessThan(all);
  await expect(page.getByRole('table', { name: 'Daily attendance table' })).not.toContainText('PowerHouse');
});
