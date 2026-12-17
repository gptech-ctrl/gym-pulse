import { expect, sql, test } from './fixtures';
import { alert, quiet, trainerIn } from './helpers';

// A 2×2 PNG: enough for the camera input; the app shrinks it to a JPEG before upload.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGP4z8AARAwQCgAf7gP9i18U1AAAAABJRU5ErkJggg==', 'base64');
const token = async (name: string) =>
  (await sql<{ t: string }>(`select qr_token as t from public.checklist_tasks t join public.branches b on b.id = t.branch_id where t.name = $1 and b.name = 'Iron Temple Fitness'`, [name]))[0]!.t;

test.beforeEach(async ({ page }) => quiet(page));

test('flow 11: check in → opening checklist with QR and photo proof → start shift; the owner sees progress', async ({ page }) => {
  await sql(`delete from public.checklist_done`); // the seed has Vishnu's morning ticks for the dashboard
  await trainerIn(page);
  await expect(page.getByRole('heading', { name: 'Check in' })).toBeVisible();
  await page.getByRole('radio', { name: 'Iron Temple Fitness' }).click();
  await page.getByRole('button', { name: 'Check in' }).click();

  await expect(page.getByRole('heading', { name: 'Opening checklist' })).toBeVisible();
  const list = page.getByRole('list', { name: 'Tasks' });
  await expect(list.getByRole('listitem')).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Finish later (3 left)' })).toBeVisible();

  // QR task: the button opens the in-app scanner (explained before the camera); the sticker link ticks it.
  await list.getByRole('listitem').filter({ hasText: 'Lights, AC and music on' }).getByRole('button', { name: 'Scan sticker' }).click();
  await expect(page.getByRole('dialog')).toContainText('The camera is only used to read the code');
  await page.keyboard.press('Escape');

  await page.goto(`/t/checklist/?qr=${await token('Lights, AC and music on')}`);
  await expect(page.getByRole('status').filter({ hasText: 'Ticked · Lights, AC and music on' })).toBeVisible();
  await page.goto('/t/checklist/?qr=not-a-sticker');
  await expect(alert(page)).toContainText("That sticker isn't on this gym's checklist.");

  // Photo task: take a photo → uploaded, then ticked.
  await page.goto('/t/');
  const dumbbells = page.getByRole('list', { name: 'Tasks' }).getByRole('listitem').filter({ hasText: 'Dumbbells racked' });
  await dumbbells.getByLabel('Take photo').setInputFiles({ name: 'rack.png', mimeType: 'image/png', buffer: PNG });
  await expect(dumbbells.getByText(/^Done/)).toBeVisible();
  const [proof] = await sql<{ uploaded: boolean }>(`select exists (select 1 from storage.objects o where o.bucket_id = 'checklists' and o.name = cd.photo_path) as uploaded
    from public.checklist_done cd join public.checklist_tasks t on t.id = cd.task_id where t.name = 'Dumbbells racked'`);
  expect(proof).toEqual({ uploaded: true });

  await page.goto(`/t/checklist/?qr=${await token('Cables, pins and benches safe')}`);
  await expect(page.getByRole('status').filter({ hasText: 'Ticked · Cables, pins and benches safe' })).toBeVisible();
  await page.goto('/t/');
  await page.getByRole('button', { name: 'All set · start my shift' }).click();
  await expect(page.getByRole('heading', { name: 'Opening checklist' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Checklist · 3 of 4 tasks done/ })).toBeVisible();

  // What the owner's Daily checklists page (Phase 6) reads: today's ticks for the branch, with who and the photo.
  const done = await sql<{ name: string; by: string; photo: boolean }>(`select t.name, s.name as by, cd.photo_path is not null as photo from public.checklist_done cd
    join public.checklist_tasks t on t.id = cd.task_id join public.staff s on s.id = cd.done_by
    where cd.day = public.gym_today(t.gym_id) order by t.sort`);
  expect(done).toEqual([
    { name: 'Lights, AC and music on', by: 'Neethu S.', photo: false },
    { name: 'Cables, pins and benches safe', by: 'Neethu S.', photo: false },
    { name: 'Dumbbells racked', by: 'Neethu S.', photo: true },
  ]);
});

test("something's broken? report it from the checklist", async ({ page }) => {
  await trainerIn(page);
  await page.getByRole('radio', { name: 'Iron Temple Fitness' }).click();
  await page.getByRole('button', { name: 'Check in' }).click();
  await page.getByRole('button', { name: "Something's broken? Report it" }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('radio', { name: 'Equipment' }).click();
  await sheet.getByLabel('What is wrong?').fill('Treadmill 2 belt slipping');
  await sheet.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Thanks — the desk has been told.' })).toBeVisible();
  const [i] = await sql<{ area: string; by: string }>(`select i.area, s.name as by from public.issues i join public.staff s on s.id = i.reported_by_staff where i.text = 'Treadmill 2 belt slipping'`);
  expect(i).toEqual({ area: 'equipment', by: 'Neethu S.' });
});
