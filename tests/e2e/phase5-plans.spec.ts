import { expect, sql, test } from './fixtures';
import { memberSignIn, onShift, quiet, trainerIn } from './helpers';

test.beforeEach(async ({ page }) => quiet(page));

test('flow 6: trainer builds a plan from a template and sends it; the member sees it and gets "New plan from Neethu"', async ({ page, browser }) => {
  await onShift(page, 'Neethu S.', sql);
  await trainerIn(page);
  await page.getByRole('navigation', { name: 'Tabs' }).getByRole('link', { name: 'Plans' }).click();
  await page.getByRole('link', { name: 'Workout for Aparna R.' }).click();
  await expect(page.getByText('Knee pain')).toBeVisible(); // health notes while building
  await page.getByLabel('Replace with a template').selectOption({ label: 'Beginner full body · 3 days · 3 days' });
  await page.getByLabel('Plan name').fill('Aparna · fat loss block');
  await expect(page.getByRole('group', { name: /^Day 1:/ })).toBeVisible();
  const day1 = page.getByRole('group', { name: /^Day 1:/ });
  await day1.getByLabel(/^Add exercise to/).fill('Farmer carry');
  await day1.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(day1.getByText(/\d+\. Farmer carry/)).toBeVisible();
  await page.getByRole('button', { name: 'Send to member' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Sent to Aparna' })).toBeVisible();
  await expect(page).toHaveURL(/\/t\/member\/\?id=/);
  await expect(page.getByText('Aparna · fat loss block')).toBeVisible();

  const ctx = await browser.newContext();
  const m = await ctx.newPage();
  await quiet(m);
  await memberSignIn(m, '9446022871', '418203');
  await m.waitForURL(/\/m\/$/);
  await m.goto('/m/plan/');
  await expect(m.getByText('Aparna · fat loss block')).toBeVisible();
  await expect(m.getByText('Farmer carry').first()).toBeVisible();
  await m.goto('/m/inbox/');
  await expect(m.getByRole('list', { name: 'Notifications' })).toContainText('New plan from Neethu S.');
  await ctx.close();
});

test('diet: meals one per line, sent to the member', async ({ page }) => {
  await onShift(page, 'Neethu S.', sql);
  await trainerIn(page);
  await page.goto('/t/plans/');
  await page.getByRole('link', { name: 'Diet for Aparna R.' }).click();
  await page.getByLabel('Diet name').fill('1,600 kcal · vegetarian');
  await page.getByLabel('Calories a day (optional)').fill('1600');
  await page.getByLabel('Breakfast').fill('Oats with milk\nBanana');
  await page.getByRole('button', { name: 'Send to member' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Sent to Aparna' })).toBeVisible();
  const [d] = await sql<{ items: string[] }>(`select x.items from public.diet_meals x join public.diet_plans p on p.id = x.plan_id join public.members m on m.id = p.member_id
    where m.member_no = 'IT-1001' and p.author = 'trainer' and p.name = '1,600 kcal · vegetarian' and x.meal = 'breakfast'`);
  expect(d).toEqual({ items: ['Oats with milk', 'Banana'] });
});

test('templates: create one and it is listed', async ({ page }) => {
  await trainerIn(page);
  await page.goto('/t/plans/template/');
  await page.getByLabel('Template name').fill('Push pull legs');
  await page.getByLabel('New day').fill('Push');
  await page.getByRole('button', { name: 'Add day' }).click();
  await page.getByLabel('Add exercise to Push').fill('Bench press');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: 'Save template' }).click();
  await expect(page).toHaveURL(/\/t\/plans\/$/);
  await expect(page.getByRole('list', { name: 'Templates' })).toContainText('Push pull legs');
});
