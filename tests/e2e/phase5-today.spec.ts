import { expect, sql, test } from './fixtures';
import { onShift, quiet, trainerIn } from './helpers';

test.beforeEach(async ({ page }) => quiet(page));

test('Today: KPIs, quick actions by permission, code requests, PT timeline, members to call', async ({ page }) => {
  await onShift(page, 'Neethu S.', sql);
  await trainerIn(page);
  await expect(page.getByRole('heading', { name: 'Hi, Neethu' })).toBeVisible();
  await expect(page.getByText('PT today')).toBeVisible();
  await expect(page.getByRole('link', { name: '+ Add member' })).toBeVisible();
  await expect(page.getByRole('link', { name: '₹ Collect fee' })).toHaveCount(0); // Neethu has no collect permission
  await expect(page.getByRole('link', { name: /App code requests/ })).toHaveAttribute('href', '/t/codes/');

  const pt = page.getByRole('list', { name: 'PT sessions' }).getByRole('listitem');
  await expect(pt).toHaveCount(3);
  await expect(pt.nth(0)).toContainText('Aparna R.');
  await expect(pt.nth(0)).toContainText('Done');
  await expect(pt.nth(1)).toContainText('Anjali V.');
  await page.getByRole('button', { name: 'Anjali V. came' }).click();
  await expect(pt.nth(1).getByText('Done', { exact: true })).toBeVisible();
  // The row turns Done at once; the write follows, so wait for it.
  await expect.poll(async () => (await sql<{ status: string }>(`select p.status from public.pt_sessions p join public.members m on m.id = p.member_id
    where m.member_no = 'IT-1120' and (p.starts_at at time zone 'Asia/Kolkata')::date = public.gym_today(p.gym_id)`))[0]).toEqual({ status: 'done' });

  const calls = page.getByRole('list', { name: 'Members to call' }).getByRole('listitem');
  const first = calls.first();
  const name = (await first.locator('.font-bold').first().textContent())!;
  await expect(first.getByRole('link', { name: `WhatsApp ${name}` })).toHaveAttribute('href', /^https:\/\/wa\.me\/91\d{10}$/);
  await first.getByRole('checkbox', { name: `Called ${name}` }).check();
  await expect(page.getByRole('checkbox', { name: `Called ${name}` })).toBeChecked();
  await expect.poll(async () => (await sql<{ n: number }>(`select count(*)::int as n from public.member_calls c join public.members m on m.id = c.member_id where m.name = $1`, [name]))[0]).toEqual({ n: 1 });
});

test('a trainer with the collect permission gets "₹ Collect fee"', async ({ page }) => {
  await onShift(page, 'Vishnu M.', sql);
  await trainerIn(page, '9895044210');
  await expect(page.getByRole('link', { name: '₹ Collect fee' })).toHaveAttribute('href', '/t/collect/');
});
