import { expect, sql, test } from './fixtures';
import { memberSignIn, quiet } from './helpers';

test.beforeEach(async ({ page }) => {
  await quiet(page);
  await memberSignIn(page, '9446022871', '418203');
  await page.waitForURL(/\/m\/$/);
});

test('today: tick sets with ±2.5 kg, finish → volume and a PR', async ({ page }) => {
  await page.goto('/m/workout/');
  await expect(page.getByRole('heading', { name: 'Leg day' })).toBeVisible();
  const squat = page.getByRole('group', { name: 'Back squat' });
  await expect(squat.getByText('Last time: 60×10, 65×9, 65×8')).toBeVisible();
  await squat.getByRole('button', { name: 'Set 1: add 2.5 kg' }).click();
  await squat.getByRole('button', { name: 'Set 1: add 2.5 kg' }).click();
  await expect(squat.getByLabel('Set 1 weight')).toHaveText('65 kg');
  await squat.getByRole('button', { name: 'Mark set 1 done' }).click();
  await expect(squat.getByRole('button', { name: 'Set 1 done' })).toBeVisible();
  await squat.getByRole('button', { name: 'Set 2: add 2.5 kg' }).click();
  await squat.getByRole('button', { name: 'Mark set 2 done' }).click();
  await expect(squat.getByRole('button', { name: 'Set 2 done' })).toBeVisible();
  await page.getByRole('button', { name: 'Finish workout' }).click();
  const sum = page.getByRole('dialog', { name: 'Workout done' });
  await expect(sum.getByText('2 sets')).toBeVisible();
  await expect(sum.getByText('1,257.5 kg')).toBeVisible(); // 65×10 + 67.5×9 (reps default to last time)
  await expect(sum.getByText(/New best · Back squat 67.5 kg/)).toBeVisible();

  const [r] = await sql<{ n: number }>(`select count(*)::int as n from public.set_logs s join public.workout_logs l on l.id = s.log_id
    join public.members m on m.id = l.member_id where m.member_no = 'IT-1001' and l.day = public.gym_today(m.gym_id)`);
  expect(r!.n).toBe(2);
});

test('ticked sets survive a reload', async ({ page }) => {
  await page.goto('/m/workout/');
  const squat = page.getByRole('group', { name: 'Back squat' });
  await squat.getByRole('button', { name: 'Mark set 1 done' }).click();
  await expect(squat.getByRole('button', { name: 'Set 1 done' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('group', { name: 'Back squat' }).getByRole('button', { name: 'Set 1 done' })).toBeVisible();
});

test('my own plan: add a day and exercises, change sets, delete, saved', async ({ page }) => {
  await page.goto('/m/workout/');
  await page.getByRole('radio', { name: 'My own plan' }).click();
  await page.getByLabel('New day').fill('Arms');
  await page.getByRole('button', { name: 'Add day' }).click();
  const day = page.getByRole('group', { name: 'Day 1: Arms' });
  await day.getByLabel('Add exercise to Arms').fill('Hammer curl');
  await day.getByRole('button', { name: 'Add', exact: true }).click();
  await day.getByLabel('Add exercise to Arms').fill('Rope pushdown');
  await day.getByRole('button', { name: 'Add', exact: true }).click();
  await day.getByRole('button', { name: 'Hammer curl: more sets' }).click();
  await expect(day.getByText('4 sets')).toBeVisible();
  await day.getByRole('button', { name: 'Remove Rope pushdown' }).click();
  await page.getByRole('button', { name: 'Save plan' }).click();
  await expect(page.getByText('Plan saved')).toBeVisible();
  await page.reload();
  await page.getByRole('radio', { name: 'My own plan' }).click();
  const again = page.getByRole('group', { name: 'Day 1: Arms' });
  await expect(again.getByText('Hammer curl')).toBeVisible();
  await expect(again.getByText('4 sets')).toBeVisible();
  await expect(again.getByText('Rope pushdown')).toHaveCount(0);
});
