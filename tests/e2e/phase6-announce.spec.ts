import { expect, sql, test } from './fixtures';
import { memberSignIn, ownerIn, quiet } from './helpers';

test.beforeEach(async ({ page }) => quiet(page));

test('send now: template, audience, reach in the sent list', async ({ page }) => {
  await ownerIn(page);
  await page.goto('/admin/announcements/');
  await page.getByRole('group', { name: 'Templates' }).getByRole('button', { name: 'Timing change' }).click();
  await expect(page.getByLabel('Title')).toHaveValue('New gym timings');
  await page.getByLabel('Title').fill('Ladies batch moves to 6 am');
  await page.getByLabel('Message').fill('From Monday the ladies batch starts at 6 am.');
  await page.getByLabel('Send to').selectOption({ label: 'Women' });
  await page.getByRole('button', { name: 'Send now' }).last().click();
  const item = page.getByRole('list', { name: 'Announcements' }).getByRole('listitem').filter({ hasText: 'Ladies batch moves to 6 am' });
  await expect(item.getByText(/^Reached \d+$/)).toBeVisible();
  const [a] = await sql<{ reach: number }>(`select reach from public.announcements where title = 'Ladies batch moves to 6 am'`);
  expect(a!.reach).toBeGreaterThan(0);
});

test('flow 12: scheduled for tomorrow 7 am → the job sends it → member inbox', async ({ page, browser }) => {
  await ownerIn(page);
  await page.goto('/admin/announcements/');
  await page.getByLabel('Title').fill('Holiday on Friday');
  await page.getByLabel('Message').fill('The gym is closed on Friday for the festival.');
  await page.getByRole('radio', { name: 'Schedule' }).click();
  await expect(page.getByLabel('Send at')).toHaveValue(/T07:00$/);
  await page.getByRole('button', { name: 'Schedule' }).last().click();
  const item = page.getByRole('list', { name: 'Announcements' }).getByRole('listitem').filter({ hasText: 'Holiday on Friday' });
  await expect(item.getByText('Scheduled')).toBeVisible();
  const [a] = await sql<{ sent_at: string | null; hours: number }>(`select sent_at, extract(epoch from send_at - now()) / 3600 as hours from public.announcements where title = 'Holiday on Friday'`);
  expect(a!.sent_at).toBeNull();
  expect(Number(a!.hours)).toBeGreaterThan(0);

  // Tomorrow 7 am arrives: the 5-minute job runs.
  await sql(`update public.announcements set send_at = now() - interval '1 minute' where title = 'Holiday on Friday'`);
  const [{ n }] = (await sql<{ n: number }>(`select public.send_due_announcements() as n`)) as [{ n: number }];
  expect(n).toBe(1);
  await page.reload();
  await expect(item.getByText(/^Reached \d+$/)).toBeVisible();

  const member = await (await browser.newContext()).newPage();
  await quiet(member);
  await memberSignIn(member, '9446022871', '418203');
  await member.waitForURL(/\/m\/$/);
  await member.goto('/m/inbox/');
  await expect(member.getByRole('list', { name: 'Notifications' })).toContainText('Holiday on Friday');
});

test('a scheduled announcement can be cancelled before it goes', async ({ page }) => {
  await ownerIn(page);
  await page.goto('/admin/announcements/');
  await page.getByLabel('Title').fill('Maybe later');
  await page.getByLabel('Message').fill('This one gets cancelled.');
  await page.getByRole('radio', { name: 'Schedule' }).click();
  await page.getByRole('button', { name: 'Schedule' }).last().click();
  const item = page.getByRole('list', { name: 'Announcements' }).getByRole('listitem').filter({ hasText: 'Maybe later' });
  page.once('dialog', (d) => d.accept());
  await item.getByRole('button', { name: 'Cancel' }).click();
  await expect(item).toHaveCount(0);
});

test('flow 10: plan ends → grace reminder → day 8 inactive blocks sign-in → payment restores the same code', async ({ page, browser }) => {
  test.slow();
  const ms = `(select current_membership_id from public.member_status_v where member_id = (select id from public.members where member_no = 'IT-1001'))`;
  // Day 1 after the plan ends.
  await sql(`update public.memberships set ends_on = public.gym_today(gym_id) - 1 where id = ${ms}`);
  await sql(`select public.refresh_statuses()`);
  const member = await (await browser.newContext()).newPage();
  await quiet(member);
  await memberSignIn(member, '9446022871', '418203');
  await member.waitForURL(/\/m\/$/);
  await member.goto('/m/inbox/');
  await expect(member.getByRole('list', { name: 'Notifications' })).toContainText('Your plan has ended');

  // Day 8: inactive. The job signs her out; signing in shows the renew message.
  await sql(`update public.memberships set ends_on = public.gym_today(gym_id) - 8 where id = ${ms}`);
  await sql(`select public.refresh_statuses()`);
  const [{ n }] = (await sql<{ n: number }>(`select count(*)::int as n from auth.sessions where user_id = (select user_id from public.members where member_no = 'IT-1001')`)) as [{ n: number }];
  expect(n).toBe(0);
  // Same phone as before (a new phone would hit the two-phone limit).
  const again = member;
  await memberSignIn(again, '9446022871', '418203');
  await expect(again.getByRole('heading', { name: 'Membership ended' })).toBeVisible();
  await expect(again.getByText(/Renew at the desk to use the app again/)).toBeVisible();

  // The desk collects a renewal; the same code works again.
  await ownerIn(page);
  await page.goto('/admin/collect/');
  await page.getByRole('button', { name: 'Choose member' }).click();
  await page.getByRole('dialog', { name: 'Choose member' }).getByLabel('Search members').fill('Aparna');
  await page.getByRole('dialog', { name: 'Choose member' }).getByRole('button', { name: /Aparna R\./ }).click();
  const newPlan = page.getByRole('radio', { name: 'New plan' });
  if (await newPlan.isVisible()) await newPlan.click();
  await page.getByLabel('Plan').selectOption({ label: 'Monthly · ₹1,500' });
  await page.getByRole('radio', { name: 'Cash' }).click();
  await page.getByRole('button', { name: 'Collect ₹1,500' }).click();
  await page.waitForURL(/\/admin\/receipt\/\?no=/);

  await memberSignIn(again, '9446022871', '418203');
  await expect(again.getByRole('heading', { name: 'Membership ended' })).toHaveCount(0);
  await again.waitForURL(/\/m\/$/);
});
