import { expect, sql, test } from './fixtures';
import { memberSignIn, quiet } from './helpers';

test.beforeEach(async ({ page }) => {
  await quiet(page);
  await memberSignIn(page, '9446022871', '418203');
  await page.waitForURL(/\/m\/$/);
});

test('Home: greeting, streak, today\'s workout, membership and the latest event', async ({ page }) => {
  await expect(page.getByText('Hi, Aparna')).toBeVisible();
  await expect(page.getByText('day streak')).toBeVisible();
  await expect(page.getByRole('link', { name: /Leg day/ })).toBeVisible();
  await expect(page.getByText('days left')).toBeVisible();
  await expect(page.getByRole('link', { name: /10,000 Steps December/ })).toBeVisible();
  await expect(page.getByRole('list', { name: 'This week' }).getByRole('listitem')).toHaveCount(7);
});

test('Membership: card, payments with a receipt, renew and going away', async ({ page }) => {
  await page.goto('/m/membership/');
  await expect(page.getByText('IT-1001')).toBeVisible();
  const pays = page.getByRole('list', { name: 'Payments' });
  await expect(pays.getByRole('listitem').first()).toBeVisible();
  await pays.getByRole('button').first().click();
  const receipt = page.getByRole('dialog', { name: /Receipt IT\// });
  await expect(receipt.getByText('Aparna R.')).toBeVisible();
  await receipt.getByRole('button', { name: 'Close' }).click();

  await page.getByRole('button', { name: 'Renew' }).click();
  const renew = page.getByRole('dialog', { name: 'Renew' });
  await renew.getByRole('radio', { name: /Quarterly/ }).click();
  await renew.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByText('Renewal · Quarterly')).toBeVisible();
  await expect(page.getByText('Waiting for the desk')).toBeVisible();

  await page.getByRole('button', { name: 'Going away?' }).click();
  const fr = page.getByRole('dialog', { name: 'Going away?' });
  await fr.getByLabel('Days').fill('15');
  await fr.getByLabel('Reason').fill('Family trip');
  await fr.getByRole('button', { name: 'Ask to freeze' }).click();
  await expect(page.getByText(/Freeze · 15 days/)).toBeVisible();
  const [r] = await sql<{ n: number }>(`select count(*)::int as n from public.approvals a join public.members m on m.id = a.member_id
    where m.member_no = 'IT-1001' and a.status = 'open' and a.kind in ('renew', 'freeze')`);
  expect(r!.n).toBe(2);
});

test('a receipt number of another member shows nothing', async ({ page }) => {
  const [other] = await sql<{ no: string }>(`select p.receipt_no as no from public.payments p join public.members m on m.id = p.member_id
    where m.member_no <> 'IT-1001' limit 1`);
  await page.goto(`/m/membership/?receipt=${encodeURIComponent(other!.no)}`);
  await expect(page.getByRole('dialog', { name: /Receipt/ }).getByText("That receipt isn't yours")).toBeVisible();
});

test('My plan: the trainer\'s workout and diet, from Neethu', async ({ page }) => {
  await page.goto('/m/plan/');
  await expect(page.getByRole('heading', { name: '28 days · fat loss' })).toBeVisible();
  await expect(page.getByText(/From Neethu S\. · updated/)).toHaveCount(2); // workout + diet
  await expect(page.getByText('Leg day')).toBeVisible();
  await expect(page.getByText('Back squat')).toBeVisible();
  await expect(page.getByText('Oats with milk')).toBeVisible();
});
