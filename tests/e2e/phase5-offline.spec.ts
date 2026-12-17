import { expect, sql, test } from './fixtures';
import { onShift, quiet, trainerIn } from './helpers';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGP4z8AARAwQCgAf7gP9i18U1AAAAABJRU5ErkJggg==', 'base64');

test.beforeEach(async ({ page }) => quiet(page));

test('housekeeping Today: my tasks inline; an offline photo tick syncs once, with its photo, when back online', async ({ page, context }) => {
  await sql(`delete from public.checklist_done`);
  await onShift(page, 'Manoj', sql);
  await trainerIn(page, '8113090457');
  const tasks = page.getByRole('list', { name: 'Tasks' });
  await expect(tasks.getByRole('listitem').filter({ hasText: 'Washrooms clean and stocked' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Issues to fix' })).toBeVisible();
  await expect(page.getByText('Members to call')).toHaveCount(0);
  // Open Issues once online so the phone has it (offline, only pages already opened work).
  await page.goto('/t/issues/');
  await page.goto('/t/');
  await expect(tasks).toBeVisible();

  await context.setOffline(true);
  const washrooms = tasks.getByRole('listitem').filter({ hasText: 'Washrooms clean and stocked' });
  await washrooms.getByLabel('Take photo').setInputFiles({ name: 'w.png', mimeType: 'image/png', buffer: PNG });
  await expect(washrooms.getByText('Waiting to sync')).toBeVisible();
  const bins = tasks.getByRole('listitem').filter({ hasText: 'Empty all bins' });
  await bins.getByRole('button', { name: 'Tick Empty all bins' }).click();
  await expect(bins.getByText('Waiting to sync')).toBeVisible();
  expect((await sql<{ n: number }>(`select count(*)::int as n from public.checklist_done`))[0]).toEqual({ n: 0 });
  await expect(page.getByRole('status').filter({ hasText: '2 ticks are waiting to sync.' })).toBeVisible();

  // Leaving the page and coming back offline keeps the waiting ticks.
  await page.getByRole('navigation', { name: 'Tabs' }).getByRole('link', { name: 'Issues' }).click();
  await expect(page.getByRole('heading', { name: 'Issues' })).toBeVisible();
  await page.getByRole('navigation', { name: 'Tabs' }).getByRole('link', { name: 'Today' }).click();
  await expect(washrooms.getByText('Waiting to sync')).toBeVisible();

  await context.setOffline(false);
  await expect.poll(async () => (await sql<{ n: number }>(`select count(*)::int as n from public.checklist_done`))[0]!.n, { timeout: 15000 }).toBe(2);
  const [w] = await sql<{ uploaded: boolean; by: string }>(`select exists (select 1 from storage.objects o where o.bucket_id = 'checklists' and o.name = cd.photo_path) as uploaded, s.name as by
    from public.checklist_done cd join public.checklist_tasks t on t.id = cd.task_id join public.staff s on s.id = cd.done_by where t.name = 'Washrooms clean and stocked'`);
  expect(w).toEqual({ uploaded: true, by: 'Manoj' });
  // The rows catch up on their own once the ticks are sent.
  await expect(washrooms.getByText(/^Done · Manoj/)).toBeVisible();
  await expect(bins.getByText(/^Done · Manoj/)).toBeVisible();
  await expect(page.getByText(/waiting to sync/)).toHaveCount(0);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('gp-outbox-trainer:') && localStorage.getItem(k)))).toEqual([]);
});

test('a checklist cached yesterday and opened offline today ticks for today, not yesterday', async ({ page, context }) => {
  await sql(`delete from public.checklist_done`);
  await onShift(page, 'Manoj', sql);
  await trainerIn(page, '8113090457');
  await page.goto('/t/'); // a full page load, so the phone keeps the page for offline
  await expect(page.getByRole('list', { name: 'Tasks' })).toBeVisible();
  // Make the saved answer look like yesterday's, with the washrooms already done then.
  await page.evaluate(() => {
    for (const k of Object.keys(localStorage)) {
      if (!k.includes(':trainer_home:')) continue;
      const v = JSON.parse(localStorage.getItem(k)!) as { today: string; tasks: { name: string; done: boolean; done_by: string | null }[] };
      const d = new Date(`${v.today}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - 1);
      v.tasks = v.tasks.map((t) => (t.name.startsWith('Washrooms') ? { ...t, done: true, done_by: 'Manoj' } : t));
      localStorage.setItem(k, JSON.stringify({ ...v, today: d.toISOString().slice(0, 10) }));
    }
  });
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText(/this checklist was last loaded on/)).toBeVisible();
  const bins = page.getByRole('list', { name: 'Tasks' }).getByRole('listitem').filter({ hasText: 'Empty all bins' });
  const washrooms = page.getByRole('list', { name: 'Tasks' }).getByRole('listitem').filter({ hasText: 'Washrooms clean and stocked' });
  await expect(washrooms.getByLabel('Take photo')).toBeVisible(); // yesterday's tick is not shown as done today
  await bins.getByRole('button', { name: 'Tick Empty all bins' }).click();
  await expect(bins.getByText('Waiting to sync')).toBeVisible();
  await context.setOffline(false);
  await expect.poll(async () => (await sql<{ today: boolean }>(`select cd.day = public.gym_today(t.gym_id) as today from public.checklist_done cd
    join public.checklist_tasks t on t.id = cd.task_id where t.name = 'Empty all bins'`))[0], { timeout: 15000 }).toEqual({ today: true });
});
