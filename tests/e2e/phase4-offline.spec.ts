import { expect, sql, test } from './fixtures';
import { memberSignIn, quiet } from './helpers';

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'the installed member app is a phone app');
  await quiet(page);
  await memberSignIn(page, '9446022871', '418203');
  await page.waitForURL(/\/m\/$/);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
});

const OFFLINE = /^You're offline — showing what was last loaded/;

test('after one load, Home, Workout and Diet open offline with what they last showed', async ({ page, context }) => {
  for (const path of ['/m/', '/m/workout/', '/m/diet/']) {
    await page.goto(path);
    await expect(page.getByRole('navigation', { name: 'Tabs' })).toBeVisible();
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  }
  await expect(page.getByText('Oats with milk')).toBeVisible();
  await context.setOffline(true);
  await page.goto('/m/');
  await expect(page.getByText(OFFLINE)).toBeVisible();
  await expect(page.getByText('Hi, Aparna')).toBeVisible();
  await page.goto('/m/workout/');
  await expect(page.getByText(OFFLINE)).toBeVisible();
  await expect(page.getByRole('group', { name: 'Back squat' })).toBeVisible();
  await page.goto('/m/diet/');
  await expect(page.getByText(OFFLINE)).toBeVisible();
  await expect(page.getByText('Oats with milk')).toBeVisible();
  await context.setOffline(false);
});

const squatSet1 = () => sql<{ n: string; done: boolean }>(
  `select count(*) n, bool_and(s.done) done from set_logs s join workout_logs l on l.id = s.log_id join members m on m.id = l.member_id
    where m.member_no = 'IT-1001' and l.day = gym_today(m.gym_id) and s.exercise_name = 'Back squat' and s.set_no = 1`);

test('a set ticked offline is kept through a reload and saved once when back online', async ({ page, context }) => {
  await page.goto('/m/workout/');
  const squat = page.getByRole('group', { name: 'Back squat' });
  await expect(squat).toBeVisible();
  await context.setOffline(true);
  await squat.getByRole('button', { name: 'Mark set 1 done' }).click();
  await expect(squat.getByRole('button', { name: 'Set 1 done' })).toBeVisible();
  await expect(page.getByText('Saved on this phone')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('group', { name: 'Back squat' }).getByRole('button', { name: 'Set 1 done' })).toBeVisible();
  expect(Number((await squatSet1())[0]!.n)).toBe(0);

  await context.setOffline(false);
  await expect.poll(async () => Number((await squatSet1())[0]!.n)).toBe(1);
  await expect(page.getByText('Saved on this phone')).toHaveCount(0);
  await page.reload(); // a second sync on load must not add another row
  await expect(page.getByRole('group', { name: 'Back squat' }).getByRole('button', { name: 'Set 1 done' })).toBeVisible();
  const [r] = await squatSet1();
  expect(Number(r!.n)).toBe(1);
  expect(r!.done).toBe(true);
});

test('a meal ticked offline reaches the server when back online', async ({ page, context }) => {
  await page.goto('/m/diet/');
  await expect(page.getByText('Oats with milk')).toBeVisible();
  await context.setOffline(true);
  await page.getByRole('checkbox', { name: 'Ate lunch' }).check();
  await page.getByRole('button', { name: 'Add a glass' }).click();
  await context.setOffline(false);
  await expect.poll(async () => (await sql<{ n: string }>(
    `select count(*) n from meal_logs t join members m on m.id = t.member_id where m.member_no = 'IT-1001' and t.meal = 'lunch' and t.done`))[0]!.n).toBe('1');
});

test('a page cached yesterday and opened offline today shows the old day and does not log to it', async ({ page, context }) => {
  await page.goto('/m/diet/');
  await expect(page.getByText('Oats with milk')).toBeVisible();
  // Make the saved answer look like it was loaded yesterday (moving the browser clock would also expire the sign-in).
  await page.evaluate(() => {
    for (const k of Object.keys(localStorage)) {
      if (!k.includes(':member_diet:')) continue;
      const v = JSON.parse(localStorage.getItem(k)!) as { today: string };
      const d = new Date(`${v.today}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - 1);
      localStorage.setItem(k, JSON.stringify({ ...v, today: d.toISOString().slice(0, 10) }));
    }
  });
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText(/Connect to the internet to tick today's meals/)).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Ate lunch' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Add a glass' })).toBeDisabled();
  await context.setOffline(false);
});
