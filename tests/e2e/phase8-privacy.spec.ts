import { readFile } from 'node:fs/promises';
import { expect, sql, test } from './fixtures';
import { deskIn, memberSignIn, ownerIn, quiet } from './helpers';

test.beforeEach(async ({ page }) => quiet(page));

async function openAparna(page: import('@playwright/test').Page) {
  await page.goto('/admin/members/');
  await page.getByLabel('Search members').fill('Aparna');
  await page.getByText('Aparna R.').filter({ visible: true }).first().click();
  return page.getByRole('dialog', { name: 'Aparna R.' });
}

test('owner downloads a member’s data, then deletes it on request; payments stay; she can no longer sign in', async ({ page, browser }) => {
  await ownerIn(page);
  const panel = await openAparna(page);
  const [download] = await Promise.all([page.waitForEvent('download'), panel.getByRole('button', { name: 'Download data (JSON)' }).click()]);
  expect(download.suggestedFilename()).toBe('IT-1001-data.json');
  const data = JSON.parse(await readFile((await download.path())!, 'utf8'));
  expect(data.profile).toMatchObject({ member_no: 'IT-1001', name: 'Aparna R.' });
  expect(data.payments.length).toBeGreaterThan(0);

  const paysBefore = (await sql<{ n: number }>(`select count(*)::int n from payments y join members m on m.id = y.member_id where m.member_no = 'IT-1001'`))[0]!.n;
  await panel.getByRole('button', { name: 'Delete personal data' }).click();
  const confirm = page.getByRole('dialog', { name: /Delete Aparna R\.’?'?s personal data\?/ });
  await confirm.getByLabel('Gym admin PIN').fill('0000');
  await confirm.getByRole('button', { name: 'Delete personal data' }).click();
  await expect(confirm.getByText('That PIN is not right.')).toBeVisible();
  await confirm.getByLabel('Gym admin PIN').fill('2468');
  await confirm.getByRole('button', { name: 'Delete personal data' }).click();
  await expect(page.getByText('Personal data deleted')).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Deleted member' })).toBeVisible();

  const [m] = await sql<{ name: string; pays: number }>(
    `select m.name, (select count(*)::int from payments y where y.member_id = m.id) pays from members m where m.member_no = 'IT-1001'`);
  expect(m).toEqual({ name: 'Deleted member', pays: paysBefore });

  const ctx = await browser.newContext();
  const member = await ctx.newPage();
  await quiet(member);
  await memberSignIn(member, '9446022871', '418203');
  await expect(member.getByText("That code doesn't match. Check with the front desk.")).toBeVisible();
  await ctx.close();
});

test('front desk sees no Privacy section', async ({ page }) => {
  await deskIn(page);
  const panel = await openAparna(page);
  await expect(panel.getByRole('button', { name: 'Edit', exact: true })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Download data (JSON)' })).toHaveCount(0);
});
