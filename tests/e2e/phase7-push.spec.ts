import { webcrypto } from 'node:crypto';
import { expect, sql, STANDIN, test, type Page } from './fixtures';
import { memberSignIn, onShift, quiet, trainerIn } from './helpers';

test.beforeEach(async ({ page }) => quiet(page));
// The phone project emulates an iPhone, where Safari tabs have no Web Push; subscribe tests run as Android Chrome / desktop.
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36';

type Pushed = { id: string; bytes: number; encoding: string; authorization: string; ttl: string };

/** Headless Chromium has no push service: hand the app a real-looking subscription that points at the stand-in. */
async function fakePushService(page: Page, id: string) {
  const kp = await webcrypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const p256dh = Buffer.from(await webcrypto.subtle.exportKey('raw', kp.publicKey)).toString('base64url');
  const auth = Buffer.from(webcrypto.getRandomValues(new Uint8Array(16))).toString('base64url');
  const endpoint = `${STANDIN}/standin/push/${id}`;
  await page.addInitScript(({ endpoint, p256dh, auth }) => {
    let granted = false;
    Object.defineProperty(Notification, 'permission', { get: () => (granted ? 'granted' : 'default') });
    Notification.requestPermission = async () => { granted = true; return 'granted'; };
    let sub: PushSubscription | null = null;
    const make = () => ({ endpoint, toJSON: () => ({ endpoint, keys: { p256dh, auth } }), unsubscribe: async () => { sub = null; return true; } }) as unknown as PushSubscription;
    PushManager.prototype.subscribe = async () => (sub = make());
    PushManager.prototype.getSubscription = async () => sub;
  }, { endpoint, p256dh, auth });
  return endpoint;
}

async function runSendPush() {
  const service = (await (await fetch(`${STANDIN}/standin/keys`)).json()).service as string;
  const r = await fetch(`${STANDIN}/functions/v1/send-push`, { method: 'POST', headers: { Authorization: `Bearer ${service}`, 'content-type': 'application/json' }, body: '{}' });
  return r.json();
}
const received = async (id: string): Promise<Pushed[]> => (await fetch(`${STANDIN}/standin/push/${id}`)).json();
const notifyAparna = (title: string) =>
  sql(`select public.notify(m.user_id, m.gym_id, 'member', 'fees', $1, 'Thanks!', '/m/membership/') from members m where m.member_no = 'IT-1001'`, [title]);

test.describe(() => {
  test.use({ userAgent: ANDROID });
  test('member turns push on; a fee message arrives encrypted; switching Fee reminders off stops the push but not the inbox', async ({ page }) => {
  const id = `aparna-${Date.now()}`;
  const endpoint = await fakePushService(page, id);
  await memberSignIn(page, '9446022871', '418203');
  await page.waitForURL(/\/m\/$/);
  await page.getByRole('navigation', { name: 'Tabs' }).getByRole('link', { name: 'Profile' }).click();
  await page.getByRole('switch', { name: 'Push notifications' }).click();
  await expect(page.getByRole('switch', { name: 'Push notifications' })).toBeChecked();
  const [row] = await sql<{ app: string }>(`select app from push_subscriptions where endpoint = $1`, [endpoint]);
  expect(row?.app).toBe('member');

  await notifyAparna('Payment received');
  expect(await runSendPush()).toMatchObject({ ok: true, sent: 1 });
  const got = await received(id);
  expect(got).toHaveLength(1);
  expect(got[0]).toMatchObject({ encoding: 'aes128gcm', ttl: '86400' });
  expect(got[0]!.authorization).toMatch(/^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]+$/);

  await page.getByRole('switch', { name: 'Fee reminders' }).click();
  await expect(page.getByRole('switch', { name: 'Fee reminders' })).not.toBeChecked();
  await notifyAparna('Your plan ends in 7 days');
  await runSendPush();
  expect(await received(id)).toHaveLength(1);
  const [n] = await sql<{ c: number }>(`select count(*)::int c from notifications n join members m on m.user_id = n.user_id where m.member_no = 'IT-1001' and n.title = 'Your plan ends in 7 days'`);
  expect(n!.c).toBe(1);

  await page.getByRole('switch', { name: 'Push notifications' }).click();
  await expect(page.getByRole('switch', { name: 'Push notifications' })).not.toBeChecked();
  expect(await sql(`select 1 from push_subscriptions where endpoint = $1`, [endpoint])).toHaveLength(0);
});
});

test.describe(() => {
  test.use({ userAgent: ANDROID });
  test('each switch matches what the gym sends: Gym news and offers off stops announcement pushes; signing out removes this phone', async ({ page }) => {
    const id = `switches-${Date.now()}`;
    const endpoint = await fakePushService(page, id);
    await memberSignIn(page, '9446022871', '418203');
    await page.waitForURL(/\/m\/$/);
    await page.getByRole('navigation', { name: 'Tabs' }).getByRole('link', { name: 'Profile' }).click();
    await page.getByRole('switch', { name: 'Push notifications' }).click();
    await expect(page.getByRole('switch', { name: 'Push notifications' })).toBeChecked();
    for (const name of ['Fee reminders', 'Gym news and offers', 'From my trainer', 'Events']) await expect(page.getByRole('switch', { name })).toBeVisible();
    await page.getByRole('switch', { name: 'Gym news and offers' }).click();
    await expect(page.getByRole('switch', { name: 'Gym news and offers' })).not.toBeChecked();
    await sql(`select public.notify(m.user_id, m.gym_id, 'member', 'gym', '20% off this week', null, '/m/') from members m where m.member_no = 'IT-1001'`);
    await runSendPush();
    expect(await received(id)).toHaveLength(0);

    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await page.waitForURL(/\/m\/signin\//);
    await expect.poll(async () => (await sql(`select 1 from push_subscriptions where endpoint = $1`, [endpoint])).length).toBe(0);
  });
});

test.describe(() => {
  test.use({ userAgent: ANDROID });
  test('a push service that says the subscription is gone removes it', async ({ page }) => {
  const id = `gone-${Date.now()}`;
  const endpoint = await fakePushService(page, id);
  await memberSignIn(page, '9446022871', '418203');
  await page.waitForURL(/\/m\/$/);
  await page.getByRole('navigation', { name: 'Tabs' }).getByRole('link', { name: 'Profile' }).click();
  await page.getByRole('switch', { name: 'Push notifications' }).click();
  await expect(page.getByRole('switch', { name: 'Push notifications' })).toBeChecked();
  await notifyAparna('Payment received');
  expect(await runSendPush()).toMatchObject({ gone: 1 });
  expect(await sql(`select 1 from push_subscriptions where endpoint = $1`, [endpoint])).toHaveLength(0);
});
});

test.describe(() => {
  test.use({ userAgent: ANDROID });
  test('staff first sign-in card asks once; "Turn on" subscribes the trainer app, and it does not come back', async ({ page }) => {
  const endpoint = await fakePushService(page, `vishnu-${Date.now()}`);
  await onShift(page, 'Vishnu M.', sql as never);
  await trainerIn(page, '9895044210');
  const card = page.getByRole('region', { name: 'Get alerts for code requests and approvals' });
  await card.getByRole('button', { name: 'Turn on' }).click();
  await expect(card).toHaveCount(0);
  await expect.poll(async () => (await sql<{ app: string }>(`select app from push_subscriptions where endpoint = $1`, [endpoint]))[0]?.app).toBe('trainer');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await expect(card).toHaveCount(0);
});
});

test('iPhone in Safari: the push row explains Home Screen install first', async ({ browser }) => {
  const ctx = await browser.newContext({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
    viewport: { width: 393, height: 852 },
  });
  const page = await ctx.newPage();
  await quiet(page);
  await trainerIn(page);
  await page.goto('/t/profile/');
  await expect(page.getByText('On iPhone, add this app to your Home Screen first')).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Push notifications' })).toHaveCount(0);
  await ctx.close();
});
