import { expect, sql, test } from './fixtures';
import { memberSignIn, quiet } from './helpers';

test.beforeEach(async ({ page }) => {
  await quiet(page);
  await memberSignIn(page, '9446022871', '418203');
  await page.waitForURL(/\/m\/$/);
});

test('progress: log today\'s weight and waist; it shows in the weight list and the DB', async ({ page }) => {
  await page.goto('/m/progress/');
  await page.getByLabel("Today's weight, kg").fill('61.8');
  await page.getByLabel('Waist, cm').fill('74');
  await page.getByRole('button', { name: 'Log' }).click();
  await expect(page.getByText('Saved')).toBeVisible();
  const weights = page.getByRole('list', { name: 'Recent weights' });
  await expect(weights.getByRole('listitem').first()).toContainText('61.8 kg');
  await expect(page.getByRole('figure', { name: 'Weight trend' })).toBeVisible();
  const [r] = await sql<{ weight_kg: string; waist_cm: string }>(
    `select b.weight_kg, b.waist_cm from body_metrics b join members m on m.id = b.member_id
      where m.member_no = 'IT-1001' and b.day = gym_today(m.gym_id)`);
  expect(Number(r!.weight_kg)).toBe(61.8);
  expect(Number(r!.waist_cm)).toBe(74);
  await page.reload();
  await expect(page.getByRole('list', { name: 'Recent weights' }).getByRole('listitem').first()).toContainText('61.8 kg');
});

test('progress: a weight out of range is refused', async ({ page }) => {
  await page.goto('/m/progress/');
  await page.getByLabel("Today's weight, kg").fill('900');
  await page.getByRole('button', { name: 'Log' }).click();
  await expect(page.getByText(/number looks wrong/)).toBeVisible(); // under the weight field
  await expect(page.getByLabel("Today's weight, kg")).toHaveValue('900'); // what was typed is kept
});

test('progress: calendar shades closed days and marks visits; previous month', async ({ page }) => {
  await page.goto('/m/progress/');
  const cal = page.getByRole('grid', { name: /December 2026/ });
  await expect(cal).toBeVisible();
  await expect(cal.getByLabel('6 Dec: gym closed')).toBeVisible(); // a Sunday
  await expect(cal.locator('[data-state="in"]').first()).toBeVisible();
  await page.getByRole('button', { name: 'Previous month' }).click();
  await expect(page.getByRole('grid', { name: /November 2026/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next month' })).toBeEnabled();
});

test('lifts: body map marks muscles trained in the last 7 days; PRs; a lift chart', async ({ page }) => {
  await page.goto('/m/lifts/');
  const front = page.getByRole('img', { name: 'Front of body' });
  await expect(front.locator('[data-muscle="shoulders"]')).toHaveAttribute('data-level', 'lot');
  await expect(front.locator('[data-muscle="quads"]').first()).toHaveAttribute('data-level', 'some');
  await expect(page.getByRole('img', { name: 'Back of body' }).locator('[data-muscle="hamstrings"]').first()).toHaveAttribute('data-level', 'some');
  const prs = page.getByRole('list', { name: 'Personal records' });
  await expect(prs.getByRole('listitem').filter({ hasText: 'Back squat' })).toContainText('65 kg');
  await page.getByLabel('Lift').selectOption('Back squat');
  await expect(page.getByRole('figure', { name: 'Back squat best set' })).toBeVisible();
});

test('lifts: finishing a leg workout fills the quads', async ({ page }) => {
  await page.goto('/m/workout/');
  const squat = page.getByRole('group', { name: 'Back squat' });
  for (const n of [1, 2, 3]) await squat.getByRole('button', { name: `Mark set ${n} done` }).click();
  const press = page.getByRole('group', { name: 'Leg press' });
  for (const n of [1, 2, 3]) await press.getByRole('button', { name: `Mark set ${n} done` }).click();
  await page.getByRole('button', { name: 'Finish workout' }).click();
  await expect(page.getByRole('dialog', { name: 'Workout done' })).toBeVisible();
  await page.goto('/m/lifts/');
  await expect(page.getByRole('img', { name: 'Front of body' }).locator('[data-muscle="quads"]').first()).toHaveAttribute('data-level', 'lot');
});
