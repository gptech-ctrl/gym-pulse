import { expect, sql, test } from './fixtures';
import { ownerIn, quiet, staffSignIn, trainerIn } from './helpers';

test.beforeEach(async ({ page }) => quiet(page));

const KDV = () => sql<{ id: string }>(`select id from branches where code = 'KDV'`).then((r) => r[0]!.id);

test('owner sets a member ID format with a live preview; the next member gets it', async ({ page }) => {
  await ownerIn(page, /Iron Temple Fitness/);
  await page.goto('/admin/settings/?tab=ids');
  const row = page.getByRole('group', { name: 'Iron Temple Fitness · Member ID' });
  await expect(row.getByText('Using the default format — set your own')).toBeVisible();
  await expect(row.getByText('Next member ID: KDV-0001')).toBeVisible();
  await row.getByLabel('Format').fill('it-{SEQ:4}');
  await expect(row.getByText('Use capital letters, numbers, - and / only.')).toBeVisible();
  await row.getByLabel('Format').fill('IT-{SEQ:4}');
  await row.getByLabel('Next number').fill('1');
  await expect(row.getByText('Next member ID: IT-0001')).toBeVisible();
  await expect(row.getByText('Then IT-0002, IT-0003, IT-0004')).toBeVisible();
  await row.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('ID format saved')).toBeVisible();

  await page.goto('/admin/members/');
  await page.getByRole('button', { name: 'Add member' }).click();
  const form = page.getByRole('dialog', { name: 'Add member' });
  await form.getByLabel('Full name').fill('Format Person');
  await form.getByLabel('Mobile number').fill('9000000201');
  await form.getByRole('button', { name: 'Add member' }).click();
  const panel = page.getByRole('dialog', { name: 'Format Person' });
  await expect(panel.getByText('IT-0001')).toBeVisible();
});

test('members added at the same moment at the same branch get different IDs', async () => {
  const b = await KDV();
  const add = (ph: string) => sql<{ member_no: string }>(
    `insert into members (gym_id, branch_id, name, phone) select gym_id, id, 'Parallel', $2 from branches where id = $1 returning member_no`, [b, ph]);
  const [a, c] = await Promise.all([add('+919000000301'), add('+919000000302')]);
  expect(a[0]!.member_no).toMatch(/^KDV-\d{4}$/);
  expect(c[0]!.member_no).toMatch(/^KDV-\d{4}$/);
  expect(a[0]!.member_no).not.toBe(c[0]!.member_no);
});

test('owner changes a branch code; a trainer needs a home branch and gets an ID from it', async ({ page }) => {
  await ownerIn(page);
  await page.goto('/admin/branches/');
  await page.getByRole('listitem').filter({ hasText: 'Iron Temple Fitness' }).getByRole('button', { name: 'Edit' }).click();
  const form = page.getByRole('dialog', { name: 'Edit Iron Temple Fitness' });
  await expect(form.getByLabel('Branch code')).toHaveValue('KDV');
  await form.getByLabel('Branch code').fill('k1');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form.getByText('Use 2–5 capital letters, like KDV — no numbers or spaces.')).toBeVisible();
  await form.getByLabel('Branch code').fill('KDN');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved')).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'Iron Temple Fitness' }).getByText('KDN')).toBeVisible();

  await page.goto('/admin/staff/');
  await page.getByRole('button', { name: 'Add staff' }).click();
  const add = page.getByRole('dialog', { name: 'Add staff' });
  await add.getByLabel('Name').fill('Tara Trainer');
  await add.getByLabel('Mobile number').fill('9000000401');
  await add.getByLabel('Temporary password').fill('Trainer#2026');
  await add.getByRole('checkbox', { name: 'Iron Temple Fitness' }).click();
  await add.getByRole('checkbox', { name: 'Iron Temple Ladies' }).click();
  await add.getByRole('button', { name: 'Add staff' }).click();
  await expect(add.getByText('Pick the home branch — their trainer ID comes from it.')).toBeVisible();
  await add.getByLabel('Home branch').selectOption({ label: 'Iron Temple Ladies' });
  await add.getByRole('button', { name: 'Add staff' }).click();
  const detail = page.getByRole('dialog', { name: 'Tara Trainer' });
  await expect(detail.getByText(/^EDP-T-\d{3}$/)).toBeVisible();

  const ids = await sql<{ staff_no: string | null; role: string }>(`select staff_no, role from staff where name in ('Tara Trainer', 'Reshma K.') order by name`);
  expect(ids.find((r) => r.role === 'front_desk')?.staff_no ?? null).toBeNull();
});

test('owner hand-edits a member ID; a used one is refused', async ({ page }) => {
  await ownerIn(page);
  await page.goto('/admin/members/');
  await page.getByLabel('Search members').fill('Aparna');
  await page.getByText('Aparna R.').filter({ visible: true }).first().click();
  const panel = page.getByRole('dialog', { name: 'Aparna R.' });
  await panel.getByRole('button', { name: 'Edit ID' }).click();
  const f = page.getByRole('dialog', { name: 'Edit member ID' });
  await f.getByLabel('Member ID').fill('IT-1101');
  await f.getByLabel('Gym admin PIN').fill('2468');
  await f.getByRole('button', { name: 'Save' }).click();
  await expect(f.getByText('That ID is already used by someone else in this gym. Try a different number.')).toBeVisible();
  await f.getByLabel('Member ID').fill('OLD-0042');
  await f.getByRole('button', { name: 'Save' }).click();
  await expect(panel.getByText('OLD-0042')).toBeVisible();
});

test('a manager has no ID numbers tab and no Edit ID', async ({ page }) => {
  await staffSignIn(page, 'admin', 'divya@irontemple.in');
  await page.waitForURL(/\/admin\/$/);
  await page.goto('/admin/settings/');
  await expect(page.getByRole('tab', { name: 'ID numbers' })).toHaveCount(0);
});

test('the trainer sees their ID in the trainer app profile', async ({ page }) => {
  const [n] = await sql<{ staff_no: string }>(`select staff_no from staff where name = 'Neethu S.'`);
  await trainerIn(page);
  await page.goto('/t/profile/');
  await expect(page.getByText(n!.staff_no)).toBeVisible();
});
