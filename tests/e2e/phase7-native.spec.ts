import { expect, sql, test, type Page } from './fixtures';
import { memberSignIn, ownerIn, quiet } from './helpers';

/** Record what the app asks of badge / wake lock / share APIs (headless Chromium has none of them working). */
async function stubNative(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __calls: { api: string; arg: unknown }[] };
    w.__calls = [];
    const nav = navigator as unknown as Record<string, unknown>;
    nav.setAppBadge = async (n?: number) => { w.__calls.push({ api: 'badge', arg: n }); };
    nav.clearAppBadge = async () => { w.__calls.push({ api: 'badge', arg: 0 }); };
    nav.share = async (d: unknown) => { w.__calls.push({ api: 'share', arg: d }); };
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async (t: string) => {
      w.__calls.push({ api: 'wakeLock', arg: t });
      return { released: false, release: async () => { w.__calls.push({ api: 'release', arg: null }); } };
    } } });
  });
}
const calls = (page: Page, api: string) => page.evaluate((a) => (window as unknown as { __calls: { api: string; arg: unknown }[] }).__calls.filter((c) => c.api === a).map((c) => c.arg), api);

test.beforeEach(async ({ page }) => { await quiet(page); await stubNative(page); });

test('member app: the icon badge shows the unread inbox count; the workout keeps the screen on', async ({ page }) => {
  await sql(`update notifications n set read_at = now() from members m where m.user_id = n.user_id and m.member_no = 'IT-1001' and n.app = 'member'`);
  await sql(`select public.notify(m.user_id, m.gym_id, 'member', 'gym', t, null, '/m/') from members m, (values ('One'), ('Two')) v(t) where m.member_no = 'IT-1001'`);
  await memberSignIn(page, '9446022871', '418203');
  await page.waitForURL(/\/m\/$/);
  await expect.poll(async () => (await calls(page, 'badge')).at(-1)).toBe(2);

  await page.getByRole('navigation', { name: 'Tabs' }).getByRole('link', { name: 'Workout' }).click();
  await expect.poll(() => calls(page, 'wakeLock')).toEqual(['screen']);
  await page.getByRole('navigation', { name: 'Tabs' }).getByRole('link', { name: 'Diet' }).click();
  await expect.poll(async () => (await calls(page, 'release')).length).toBe(1);
});

test('portal: Share… hands the member app link to the phone’s share sheet', async ({ page }) => {
  await ownerIn(page);
  await page.goto('/admin/settings/?tab=apps');
  await page.getByRole('button', { name: 'Share…' }).click();
  const [d] = (await calls(page, 'share')) as { title: string; url: string }[];
  expect(d!.title).toBe('Iron Temple Fitness');
  expect(d!.url).toMatch(/\/m\/\?gym=irontemple$/);
});
