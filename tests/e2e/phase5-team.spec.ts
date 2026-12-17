import { asMember, expect, sql, test } from './fixtures';
import { alert, ownerIn, quiet, trainerIn } from './helpers';

test.beforeEach(async ({ page }) => quiet(page));

const iso = (offset: number) => { const d = new Date(Date.now() + 5.5 * 3600e3 + offset * 86400e3); return d.toISOString().slice(0, 10); };

test('flow 5: trainer requests leave with cover → owner approves → trainer and cover told, PT flagged', async ({ page, browser }) => {
  await trainerIn(page);
  await page.goto('/t/profile/');
  await page.getByLabel('From').fill(iso(1));
  await page.getByLabel('To').fill(iso(3));
  await page.getByLabel('Reason').fill('Family function');
  await page.getByLabel('Cover trainer').selectOption({ label: 'Vishnu M.' });
  await page.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Leave request sent' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'My leave' })).toContainText('Waiting');

  // Overlapping dates are refused with a clear message.
  await page.getByLabel('From').fill(iso(2));
  await page.getByLabel('To').fill(iso(2));
  await page.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByText('You already asked for leave on some of these days.')).toBeVisible();

  const ctx = await browser.newContext();
  const owner = await ctx.newPage();
  await quiet(owner);
  await ownerIn(owner);
  await owner.goto('/admin/approvals/');
  const item = owner.getByRole('list', { name: 'Approvals' }).getByRole('listitem').filter({ hasText: 'Neethu S.' });
  await item.getByRole('button', { name: 'Approve' }).click();
  await expect(owner.getByRole('status').filter({ hasText: /^Approved\./ })).toBeVisible();
  await ctx.close();

  await page.reload();
  await expect(page.getByRole('list', { name: 'My leave' })).toContainText('Approved');
  const [cover] = await sql<{ n: number }>(`select count(*)::int as n from public.notifications n join public.staff s on s.user_id = n.user_id where s.name = 'Vishnu M.' and n.title = 'You''re covering for Neethu S.'`);
  expect(cover).toEqual({ n: 1 });
  const [pt] = await sql<{ flagged: boolean }>(`select bool_and(flagged_leave) as flagged from public.pt_sessions p join public.staff s on s.id = p.trainer_id
    where s.name = 'Neethu S.' and p.status = 'scheduled' and (p.starts_at at time zone 'Asia/Kolkata')::date between $1::date and $2::date`, [iso(1), iso(3)]);
  expect(pt).toEqual({ flagged: true });
  await page.goto('/t/inbox/');
  await expect(page.getByRole('list', { name: 'Notifications' })).toContainText('Leave approved');
  await page.getByRole('button', { name: 'Mark all read' }).click();
  await expect(page.getByRole('button', { name: 'Mark all read' })).toHaveCount(0);
});

test('profile: shown to members, taking clients switch, earnings coming soon', async ({ page }) => {
  await trainerIn(page);
  await page.goto('/t/profile/');
  await page.getByLabel('Languages').fill('Malayalam, English, Hindi');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();
  await page.getByRole('switch', { name: 'Taking new PT clients' }).click();
  await expect(page.getByText('Coming soon')).toBeVisible();
  await expect.poll(async () => (await sql<{ l: string; t: boolean }>(`select languages as l, taking_clients as t from public.staff where name = 'Neethu S.'`))[0])
    .toEqual({ l: 'Malayalam, English, Hindi', t: false });
});

test('events: trainer creates a paid event, a member applies, trainer marks paid and approves → "You\'re in"', async ({ page }) => {
  await trainerIn(page);
  await page.goto('/t/events/');
  await page.getByRole('button', { name: '+ New event' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Event name').fill('Kettlebell clinic');
  await sheet.getByLabel('Starts').fill(iso(5));
  await sheet.getByLabel('Fee in ₹ (0 for free)').fill('200');
  await sheet.getByRole('button', { name: 'Save event' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Kettlebell clinic', { exact: true })).toBeVisible();

  const [e] = await sql<{ id: string }>(`select id from public.events where name = 'Kettlebell clinic'`);
  await asMember('IT-1001', `select public.apply_event($1, null)`, [e!.id]);
  await page.reload();
  await page.getByRole('button', { name: 'Aparna R. paid' }).click();
  await expect(page.getByRole('list', { name: 'Registrations for Kettlebell clinic' })).toContainText('Paid');
  await page.getByRole('button', { name: 'Approve Aparna R.' }).click();
  await expect(page.getByRole('list', { name: 'Registrations for Kettlebell clinic' })).toContainText('Approved');
  const [n] = await sql<{ n: number }>(`select count(*)::int as n from public.notifications n join public.members m on m.user_id = n.user_id
    where m.member_no = 'IT-1001' and n.title = 'You''re in · Kettlebell clinic'`);
  expect(n).toEqual({ n: 1 });
});

test('housekeeping: Issues lists what is assigned to me; mark fixed', async ({ page }) => {
  await sql(`insert into public.issues (gym_id, branch_id, area, text, assigned_to)
    select g.id, '20000000-0000-0000-0000-000000000001', 'cleanliness', 'Washroom 2 tap leaking', s.id from public.gyms g, public.staff s where g.slug = 'irontemple' and s.name = 'Manoj'`);
  await trainerIn(page, '8113090457');
  await page.getByRole('navigation', { name: 'Tabs' }).getByRole('link', { name: 'Issues' }).click();
  const item = page.getByRole('list', { name: 'Issues' }).getByRole('listitem').filter({ hasText: 'Washroom 2 tap leaking' });
  await expect(item.getByText('Assigned to me')).toBeVisible();
  await item.getByRole('button', { name: 'Mark fixed: Washroom 2 tap leaking' }).click();
  await expect(page.getByText('Washroom 2 tap leaking')).toHaveCount(0);
  const [i] = await sql<{ status: string }>(`select status from public.issues where text = 'Washroom 2 tap leaking'`);
  expect(i).toEqual({ status: 'fixed' });
});
