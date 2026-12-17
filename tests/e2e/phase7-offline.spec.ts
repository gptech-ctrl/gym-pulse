import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { expect, sql, test, type Page } from './fixtures';
import { memberSignIn, onShift, ownerIn, quiet, trainerIn } from './helpers';

// §10.5 offline audit, on top of phase3-shell / phase4-offline / phase5-offline.
const OFFLINE = /^You're offline — showing what was last loaded/;

async function controlled(page: Page) {
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
}
async function visit(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
}

test.beforeEach(async ({ page }) => quiet(page));

test('member: membership card, progress and inbox open offline; check-in says it needs a connection', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'phone', 'phone app');
  await memberSignIn(page, '9446022871', '418203');
  await page.waitForURL(/\/m\/$/);
  await controlled(page);
  for (const p of ['/m/membership/', '/m/progress/', '/m/inbox/', '/m/checkin/']) await visit(page, p);
  await context.setOffline(true);
  await page.goto('/m/membership/');
  await expect(page.getByText(OFFLINE)).toBeVisible();
  await expect(page.getByText('IT-1001').first()).toBeVisible();
  await page.goto('/m/progress/');
  await expect(page.getByText(OFFLINE)).toBeVisible();
  await page.goto('/m/inbox/');
  await expect(page.getByText(OFFLINE)).toBeVisible();
  await page.goto('/m/checkin/?t=abc');
  await expect(page.getByText('Check-in didn’t work').or(page.getByText(/connection|offline/i)).first()).toBeVisible();
  await context.setOffline(false);
});

test('trainer: my members and inbox open offline', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'phone', 'phone app');
  await onShift(page, 'Vishnu M.', sql as never);
  await trainerIn(page, '9895044210');
  await controlled(page);
  for (const p of ['/t/members/', '/t/inbox/']) await visit(page, p);
  await context.setOffline(true);
  await page.goto('/t/members/');
  await expect(page.getByText(OFFLINE)).toBeVisible();
  await page.goto('/t/inbox/');
  await expect(page.getByText(OFFLINE)).toBeVisible();
  await context.setOffline(false);
});

test('portal offline: the member list is read-only and says when it was loaded', async ({ page, context }) => {
  await ownerIn(page);
  await controlled(page);
  await visit(page, '/admin/members/');
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText(/^You're offline — showing what was last loaded at \d{1,2}:\d{2}/)).toBeVisible();
  await context.setOffline(false);
});

test('Background Sync: a set queued on a bad connection is sent when the worker gets its sync event, without waiting for the 30 s retry', async ({ baseURL }, info) => {
  test.skip(info.project.name !== 'phone', 'phone app');
  // Background Sync needs full Chromium (not the headless shell) and a real profile (not an incognito-style context).
  const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'gp-sync-')), { channel: 'chromium', baseURL, viewport: { width: 393, height: 852 }, permissions: ['background-sync'] });
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    await quiet(page);
    const cdp = await context.newCDPSession(page);
    const regs = new Map<string, string>();
    cdp.on('ServiceWorker.workerRegistrationUpdated', (e: { registrations: { registrationId: string; scopeURL: string }[] }) => {
      for (const r of e.registrations) regs.set(r.scopeURL, r.registrationId);
    });
    await cdp.send('ServiceWorker.enable');
    await memberSignIn(page, '9446022871', '418203');
    await page.waitForURL(/\/m\/$/);
    await controlled(page);
    await visit(page, '/m/workout/');
    // The connection is "up" but the server can't be reached: the set is queued and a sync is registered.
    await page.route('**/rest/v1/rpc/save_sets*', (r) => r.abort());
    await page.getByRole('group', { name: 'Back squat' }).getByRole('button', { name: 'Mark set 1 done' }).click();
    await expect(page.getByText('Saved on this phone')).toBeVisible();
    // Registered while "online", Chromium fires the sync at once — while the server is still unreachable — so the
    // set stays queued. Give that first attempt a moment to fail before the server comes back.
    await page.waitForTimeout(1500);
    await page.unroute('**/rest/v1/rpc/save_sets*');
    const origin = new URL(page.url()).origin;
    await cdp.send('ServiceWorker.dispatchSyncEvent', { origin, registrationId: regs.get(`${origin}/m/`)!, tag: 'outbox', lastChance: false });
    await expect.poll(async () => (await sql<{ n: number }>(
      `select count(*)::int n from set_logs s join workout_logs l on l.id = s.log_id join members m on m.id = l.member_id
        where m.member_no = 'IT-1001' and l.day = gym_today(m.gym_id) and s.exercise_name = 'Back squat' and s.set_no = 1`))[0]!.n, { timeout: 10_000 }).toBe(1);
    await expect(page.getByText('Saved on this phone')).toHaveCount(0);
  } finally {
    await context.close();
  }
});
