import { expect, sql, test } from './fixtures';
import { memberSignIn, onShift, ownerIn, quiet, trainerIn } from './helpers';

// Neethu works Mon–Sat 06:00–09:00 at Kadavanthra; Aparna (IT-1001, Neethu's client) has 3 PT sessions left.
async function setup() {
  await sql(`insert into trainer_hours (gym_id, trainer_id, branch_id, weekday, starts, ends, slot_minutes)
    select s.gym_id, s.id, b.id, d, '06:00', '09:00', 60 from staff s, branches b, generate_series(1, 6) d where s.name = 'Neethu S.' and b.code = 'KDV'`);
  await sql(`update memberships set pt_sessions_total = 3, pt_sessions_used = 0 where member_id = (select id from members where member_no = 'IT-1001')`);
}
const seedSession = (when: string) => sql(`insert into pt_sessions (gym_id, trainer_id, member_id, membership_id, branch_id, starts_at, status)
  select m.gym_id, s.id, m.id, ms.id, m.branch_id, now() + interval '${when}', 'scheduled'
  from members m join memberships ms on ms.member_id = m.id, staff s where m.member_no = 'IT-1001' and s.name = 'Neethu S.'`);
const aparna = async (page: import('@playwright/test').Page) => {
  await memberSignIn(page, '9446022871', '418203');
  await page.waitForURL(/\/m\/$/);
};
const gymDay = async (offset: number) =>
  (await sql<{ d: string }>(`select (public.gym_today(id) + ${offset})::text as d from gyms where slug = 'irontemple'`))[0]!.d;

test.beforeEach(async ({ page }) => { await quiet(page); await setup(); });

test.describe('on a phone set to New York time', () => {
  test.use({ timezoneId: 'America/New_York' });

  test('member books a slot from Home; times are gym time', async ({ page }) => {
    await aparna(page);
    await page.getByRole('link', { name: /PT sessions.*3 left/ }).click();
    await page.waitForURL(/\/m\/pt\/$/);
    await expect(page.getByText('3 PT sessions left')).toBeVisible();
    const slots = page.getByRole('group', { name: 'Free slots' });
    await expect(slots.getByRole('button').first()).toHaveText(/^(6|7|8):00 am$/);
    await slots.getByRole('button').first().click();
    const sheet = page.getByRole('dialog', { name: 'Book this session?' });
    await expect(sheet.getByText(/^Book \w{3} \d{1,2} \w{3}, (6|7|8):00 am with Neethu S\.\?$/)).toBeVisible();
    await sheet.getByRole('button', { name: 'Book' }).click();
    await expect(page.getByText('Booked')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Upcoming' }).getByRole('listitem')).toHaveCount(1);
    await expect(page.getByText('2 PT sessions left')).toBeVisible();
    const [row] = await sql<{ status: string; source: string }>(`select status, source from pt_sessions where source = 'slot'`);
    expect(row).toEqual({ status: 'scheduled', source: 'slot' });
    await page.goto('/m/');
    await expect(page.getByRole('link', { name: /PT sessions.*2 left/ })).toBeVisible();
  });
});

test('member asks for another time; the trainer accepts; a second is declined with a note', async ({ page, browser }) => {
  await aparna(page);
  await page.goto('/m/pt/');
  const ask = page.getByRole('form', { name: 'Request another time' });
  await ask.getByLabel('Date').fill(await gymDay(1));
  await ask.getByLabel('Time').fill('17:00');
  await ask.getByLabel('Note for the trainer').fill('After work');
  await ask.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByText('Request sent')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Requests' }).getByText('Waiting')).toBeVisible();
  await ask.getByLabel('Date').fill(await gymDay(1));
  await ask.getByLabel('Time').fill('19:00');
  await ask.getByLabel('Note for the trainer').fill('');
  await ask.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByRole('list', { name: 'Requests' }).getByText('Waiting')).toHaveCount(2);

  const t = await (await browser.newContext()).newPage();
  await quiet(t);
  await onShift(t, 'Neethu S.', sql);
  await trainerIn(t);
  const reqs = t.getByRole('list', { name: 'PT requests' });
  await expect(reqs.getByRole('listitem')).toHaveCount(2);
  await reqs.getByRole('listitem').filter({ hasText: '5:00 pm' }).getByRole('button', { name: 'Accept' }).click();
  await expect(t.getByText('Request accepted')).toBeVisible();
  await reqs.getByRole('listitem').filter({ hasText: '7:00 pm' }).getByRole('button', { name: 'Decline' }).click();
  const dec = t.getByRole('dialog', { name: 'Decline request' });
  await dec.getByLabel('Note for the member').fill('Full that evening');
  await dec.getByRole('button', { name: 'Decline' }).click();
  await expect(reqs.getByRole('listitem')).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole('list', { name: 'Upcoming' }).getByText('5:00 pm')).toBeVisible();
  const r = page.getByRole('list', { name: 'Requests' });
  await expect(r.getByText('Declined')).toBeVisible();
  await expect(r.getByText('Full that evening')).toBeVisible();
});

test('member cancels 3 hours ahead and gets the session back; 1 hour ahead is too late', async ({ page }) => {
  await seedSession('3 hours');
  await seedSession('1 hour');
  await aparna(page);
  await page.goto('/m/pt/');
  await expect(page.getByText('1 PT session left')).toBeVisible();
  const up = page.getByRole('list', { name: 'Upcoming' });
  await expect(up.getByText('Too late to cancel online — call the gym')).toBeVisible();
  await up.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByText('Session cancelled')).toBeVisible();
  await expect(page.getByText('2 PT sessions left')).toBeVisible();
});

test('trainer adds Monday evening hours; the member sees those slots', async ({ page, browser }) => {
  const t = await (await browser.newContext()).newPage();
  await quiet(t);
  await trainerIn(t);
  await t.goto('/t/profile/');
  const hours = t.getByRole('region', { name: 'PT hours' });
  await expect(hours.getByRole('listitem')).toHaveCount(6);
  await hours.getByRole('button', { name: 'Add hours' }).click();
  const last = hours.getByRole('listitem').last();
  await last.getByLabel('Day').selectOption({ label: 'Monday' });
  await last.getByLabel('From').fill('17:00');
  await last.getByLabel('To').fill('19:00');
  await hours.getByRole('button', { name: 'Save hours' }).click();
  await expect(t.getByText('PT hours saved')).toBeVisible();

  const d = (await sql<{ d: string }>(`select to_char(x, 'Dy FMDD Mon') as d from (select public.gym_today(id) + 1 + ((8 - extract(dow from public.gym_today(id) + 1)::int) % 7) as x from gyms where slug = 'irontemple') y`))[0]!.d;
  await aparna(page);
  await page.goto('/m/pt/');
  await page.getByRole('button', { name: d }).click();
  const slots = page.getByRole('group', { name: 'Free slots' });
  await expect(slots.getByRole('button', { name: '5:00 pm' })).toBeVisible();
  await expect(slots.getByRole('button', { name: '6:00 pm' })).toBeVisible();
});

test('owner sees the PT balance in the member panel and adds sessions', async ({ page }) => {
  await ownerIn(page);
  await page.goto('/admin/members/');
  await page.getByLabel('Search members').fill('Aparna');
  await page.getByText('Aparna R.').filter({ visible: true }).first().click();
  const panel = page.getByRole('dialog', { name: 'Aparna R.' });
  const pt = panel.getByRole('region', { name: 'PT sessions' });
  await expect(pt.getByText('3 left of 3')).toBeVisible();
  await pt.getByRole('button', { name: 'Add sessions' }).click();
  const f = page.getByRole('dialog', { name: 'Add PT sessions' });
  await f.getByLabel('Sessions to add').fill('2');
  await f.getByRole('button', { name: 'Save' }).click();
  await expect(pt.getByText('5 left of 5')).toBeVisible();
});

test('with no sessions left the member is told instead of seeing slots', async ({ page }) => {
  await sql(`update memberships set pt_sessions_total = 0 where member_id = (select id from members where member_no = 'IT-1001')`);
  await aparna(page);
  await page.goto('/m/pt/');
  await expect(page.getByText('No PT sessions left. Ask at the desk to add a PT pack.')).toBeVisible();
  await expect(page.getByRole('group', { name: 'Free slots' })).toHaveCount(0);
});
