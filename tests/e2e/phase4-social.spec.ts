import { expect, sql, test } from './fixtures';
import { memberSignIn, quiet } from './helpers';

test.beforeEach(async ({ page }) => {
  await quiet(page);
  await memberSignIn(page, '9446022871', '418203');
  await page.waitForURL(/\/m\/$/);
});

async function seedInbox() {
  await sql(`insert into notifications (gym_id, user_id, app, category, title, body)
    select m.gym_id, m.user_id, 'member', x.cat, x.title, 'Body text' from members m,
      (values ('gym', 'Gym closed on Christmas'), ('trainer', 'New plan from Neethu'), ('fees', 'Fee due on 23 Dec')) x(cat, title)
    where m.member_no = 'IT-1001'`);
}

test('inbox: filter chips and mark all read clear the bell', async ({ page }) => {
  await seedInbox();
  await page.reload();
  await expect(page.getByRole('link', { name: 'Inbox, 3 unread' })).toBeVisible();
  await page.getByRole('link', { name: 'Inbox, 3 unread' }).click();
  await expect(page.getByRole('heading', { name: 'Inbox' })).toBeVisible();
  const list = page.getByRole('list', { name: 'Notifications' });
  await expect(list.getByRole('listitem')).toHaveCount(3);
  await page.getByRole('radio', { name: 'Trainer' }).click();
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await expect(list).toContainText('New plan from Neethu');
  await page.getByRole('radio', { name: 'Offers' }).click();
  await expect(page.getByText('No offers messages')).toBeVisible();
  await page.getByRole('button', { name: 'Show all' }).click();
  await page.getByRole('button', { name: 'Mark all read' }).click();
  await expect(page.getByRole('button', { name: 'Mark all read' })).toBeDisabled();
  await page.getByRole('navigation', { name: 'Tabs' }).getByRole('link', { name: 'Home' }).click();
  await expect(page.getByRole('link', { name: 'Inbox', exact: true })).toBeVisible();
});

test('events: apply with a category shows waiting; a free event is in straight away; leaderboard', async ({ page }) => {
  await page.goto('/m/events/');
  const deadlift = page.getByRole('article', { name: 'Deadlift Day' });
  await expect(deadlift).toContainText('₹300');
  await deadlift.getByRole('button', { name: 'Apply' }).click();
  const dlg = page.getByRole('dialog', { name: 'Apply · Deadlift Day' });
  const first = dlg.getByRole('radio').first();
  const cat = (await first.getAttribute('value'))!;
  await first.check();
  await dlg.getByRole('button', { name: 'Apply' }).click();
  await expect(deadlift).toContainText('Applied · waiting');
  await expect(deadlift).toContainText(cat);
  const steps = page.getByRole('article', { name: '10,000 Steps December' });
  await steps.getByRole('button', { name: 'Apply' }).click();
  await page.getByRole('dialog', { name: 'Apply · 10,000 Steps December' }).getByRole('button', { name: 'Apply' }).click();
  await expect(steps).toContainText("You're in");
  const [r] = await sql<{ n: string }>(`select count(*) n from event_registrations r join members m on m.id = r.member_id where m.member_no = 'IT-1001'`);
  expect(Number(r!.n)).toBe(2);
  await expect(page.getByRole('list', { name: 'Leaderboard' })).toBeVisible();
});

test('feedback: report an issue → listed as Open and the desk is told; rate 5 stars', async ({ page }) => {
  await page.goto('/m/feedback/');
  await page.getByRole('radio', { name: 'Equipment' }).click();
  await page.getByLabel('What happened?').fill('Treadmill 3 belt is slipping');
  await page.getByRole('button', { name: 'Send report' }).click();
  const mine = page.getByRole('list', { name: 'My reports' });
  await expect(mine.getByRole('listitem').first()).toContainText('Treadmill 3 belt is slipping');
  await expect(mine.getByRole('listitem').first()).toContainText('Open');
  const [n] = await sql<{ n: string }>(`select count(*) n from notifications where app = 'admin' and title = 'New issue · Equipment'`);
  expect(Number(n!.n)).toBeGreaterThan(0);

  await page.getByRole('radio', { name: '5 stars' }).click();
  await page.getByLabel('Anything to add?').fill('Love the evening batch');
  await page.getByRole('button', { name: 'Send rating' }).click();
  await expect(page.getByText('Thanks for rating us')).toBeVisible();
  const [s] = await sql<{ stars: number }>(`select r.stars from ratings r join members m on m.id = r.member_id where m.member_no = 'IT-1001' order by r.created_at desc limit 1`);
  expect(s!.stars).toBe(5);
});
