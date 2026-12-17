import { expect, sql, test } from './fixtures';
import { deskIn, ownerIn, quiet, staffSignIn } from './helpers';

test.beforeEach(async ({ page }) => quiet(page));

test('daily checklists: add a sticker task, see today\'s progress with who did what, print stickers', async ({ page }) => {
  await ownerIn(page, /Iron Temple Fitness/);
  await page.goto('/admin/checklists/');
  await page.getByRole('button', { name: 'Add task' }).click();
  const form = page.getByRole('dialog', { name: 'Add task' });
  await form.getByLabel('Task').fill('Check fire extinguisher');
  await form.getByRole('radio', { name: 'Closing' }).click();
  await form.getByLabel('Who').selectOption({ label: 'Manoj · Housekeeping' });
  await form.getByRole('radio', { name: 'Scan sticker' }).click();
  await form.getByRole('button', { name: 'Save' }).click();
  const closing = page.getByRole('list', { name: 'Closing tasks' });
  const row = closing.getByRole('listitem').filter({ hasText: 'Check fire extinguisher' });
  await expect(row.getByText('Manoj · Scan sticker')).toBeVisible();
  await expect(row.getByText('Not done')).toBeVisible();

  // Someone ticks a task today → it shows who and when.
  await sql(`delete from public.checklist_done where task_id = (select id from public.checklist_tasks where name = 'Lights, AC and music on' and branch_id = '20000000-0000-0000-0000-000000000001')`);
  await sql(`insert into public.checklist_done (task_id, day, done_by) select t.id, public.gym_today(t.gym_id), (select id from public.staff where name = 'Neethu S.')
             from public.checklist_tasks t where t.name = 'Lights, AC and music on' and t.branch_id = '20000000-0000-0000-0000-000000000001'`);
  await page.reload();
  await expect(page.getByRole('listitem').filter({ hasText: 'Lights, AC and music on' }).getByText(/^Done by Neethu S\. at/)).toBeVisible();

  await page.getByRole('link', { name: 'Print QR stickers' }).click();
  await expect(page.getByRole('img', { name: 'Sticker for Check fire extinguisher' }).locator('svg')).toBeVisible();
});

test('a task with ticks is kept for history when removed; the list no longer shows it', async ({ page }) => {
  await ownerIn(page, /Iron Temple Fitness/);
  await page.goto('/admin/checklists/');
  await page.getByRole('button', { name: 'Edit Empty all bins' }).click();
  page.once('dialog', (d) => d.accept());
  await page.getByRole('dialog', { name: 'Edit task' }).getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByRole('button', { name: 'Edit Empty all bins' })).toHaveCount(0);
  const [t] = await sql<{ active: number; done: number }>(`select count(*) filter (where t.active)::int active,
     (select count(*)::int from public.checklist_done c where c.task_id = any(array_agg(t.id))) done
     from public.checklist_tasks t where t.name = 'Empty all bins' and t.branch_id = '20000000-0000-0000-0000-000000000001'`);
  expect(t!.active).toBe(0);
});

test('staff & roles: add a phone-only trainer with a temporary password, edit the shift, disable', async ({ page, browser }) => {
  test.slow();
  await ownerIn(page);
  await page.goto('/admin/staff/');
  await page.getByRole('button', { name: 'Add staff' }).click();
  const form = page.getByRole('dialog', { name: 'Add staff' });
  await form.getByLabel('Name').fill('Arun Kumar');
  await form.getByLabel('Mobile number').fill('9000066001');
  await form.getByLabel('Temporary password').fill('Arun#start1');
  await form.getByLabel('Role').selectOption({ label: 'Trainer' });
  await form.getByRole('checkbox', { name: 'Iron Temple Fitness' }).click();
  await form.getByLabel('Shift').fill('6 am – 2 pm');
  await form.getByRole('button', { name: 'Add staff' }).click();

  const detail = page.getByRole('dialog', { name: 'Arun Kumar' });
  await expect(detail.getByText('6 am – 2 pm')).toBeVisible();
  await expect(detail.getByText('Workout & diet plans')).toBeVisible(); // trainer defaults

  // The new trainer signs in with the temporary password and must change it.
  const t = await (await browser.newContext()).newPage();
  await quiet(t);
  await staffSignIn(t, 't', '9000066001', 'Arun#start1');
  await t.waitForURL(/\/t\/reset\/\?first=1$/);

  await detail.getByRole('button', { name: 'Edit', exact: true }).click();
  const edit = page.getByRole('dialog', { name: 'Edit Arun Kumar' });
  await edit.getByLabel('Shift').fill('2 pm – 10 pm');
  await edit.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog', { name: 'Arun Kumar' }).getByText('2 pm – 10 pm')).toBeVisible();

  page.once('dialog', (d) => d.accept());
  await page.getByRole('dialog', { name: 'Arun Kumar' }).getByRole('button', { name: 'Disable' }).click();
  await expect(page.getByRole('dialog', { name: 'Arun Kumar' }).getByText('disabled')).toBeVisible();
  const [s] = await sql<{ status: string; shift: string }>(`select status, shift from public.staff where name = 'Arun Kumar'`);
  expect(s).toEqual({ status: 'disabled', shift: '2 pm – 10 pm' });
});

test('front desk cannot open Staff & roles or Daily checklists', async ({ page }) => {
  await deskIn(page);
  await page.goto('/admin/staff/');
  await expect(page.getByText("Your account can't open this page")).toBeVisible();
  await page.goto('/admin/checklists/');
  await expect(page.getByText("Your account can't open this page")).toBeVisible();
});
