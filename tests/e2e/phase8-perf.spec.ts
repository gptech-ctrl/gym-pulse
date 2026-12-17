import { expect, test, type Page } from './fixtures';
import { memberSignIn, quiet } from './helpers';

// BUILD-SPEC §17 Phase 8: LCP < 2.5 s on a mid-range phone over 4G. Emulated: 1.6 Mbps down / 750 kbps up,
// 150 ms RTT, CPU 4× slower. First visit (no cache), production build.
test.skip(({ browserName, isMobile }) => browserName !== 'chromium' || !isMobile, 'CDP throttling, phone project only');

async function throttle(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  return cdp;
}

async function lcp(page: Page): Promise<number> {
  return page.evaluate(() => new Promise<number>((resolve) => {
    let last = 0;
    new PerformanceObserver((list) => { for (const e of list.getEntries()) last = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
    setTimeout(() => resolve(last), 1500);
  }));
}

test('member sign-in page: LCP under 2.5 s on throttled 4G', async ({ page }) => {
  await quiet(page);
  await throttle(page);
  await page.goto('/m/signin/', { waitUntil: 'load' });
  const ms = await lcp(page);
  console.log(`LCP /m/signin/: ${Math.round(ms)} ms`);
  expect(ms).toBeGreaterThan(0);
  expect(ms).toBeLessThan(2500);
});

test('member home after sign-in: LCP under 2.5 s on throttled 4G', async ({ page }) => {
  await quiet(page);
  await memberSignIn(page, '9446022871', '418203');
  await page.waitForURL(/\/m\/$/);
  // A returning member opening the app: same session, cold page load.
  await throttle(page);
  await page.goto('/m/', { waitUntil: 'load' });
  await page.getByRole('link', { name: /Check in/ }).first().waitFor();
  const ms = await lcp(page);
  console.log(`LCP /m/: ${Math.round(ms)} ms`);
  expect(ms).toBeGreaterThan(0);
  expect(ms).toBeLessThan(2500);
});

// A cheap phone on a bad connection: Chrome's "Slow 3G" (2 s round trip, 400 kbps both ways) and CPU 6× slower.
async function slow3g(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 2000, downloadThroughput: (400 * 1024) / 8, uploadThroughput: (400 * 1024) / 8 });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  return cdp;
}

test('slow 3G + cheap phone: the sign-in form is on screen in under 8 s on a first visit', async ({ page }) => {
  test.setTimeout(90_000);
  await quiet(page);
  await slow3g(page);
  const t0 = Date.now();
  await page.goto('/m/signin/', { waitUntil: 'commit' });
  await page.getByRole('heading', { name: /Welcome to/ }).waitFor({ timeout: 60_000 });
  const shown = Date.now() - t0;
  const ms = await lcp(page);
  console.log(`slow 3G /m/signin/: heading after ${shown} ms, LCP ${Math.round(ms)} ms`);
  expect(ms).toBeGreaterThan(0);
  expect(ms).toBeLessThan(8000);
});

test('slow 3G + cheap phone: a returning member sees Home take shape (skeleton, then data) without a blank screen', async ({ page }) => {
  test.setTimeout(120_000);
  await quiet(page);
  await memberSignIn(page, '9446022871', '418203');
  await page.waitForURL(/\/m\/$/);
  await slow3g(page);
  const t0 = Date.now();
  await page.goto('/m/', { waitUntil: 'commit' });
  await page.locator('[aria-busy="true"], [data-skeleton]').first().or(page.getByRole('link', { name: /Check in/ }).first()).waitFor({ timeout: 60_000 });
  const firstShape = Date.now() - t0;
  await page.getByRole('link', { name: /Check in/ }).first().waitFor({ timeout: 90_000 });
  const ready = Date.now() - t0;
  console.log(`slow 3G /m/: first shape after ${firstShape} ms, ready after ${ready} ms`);
  expect(firstShape).toBeLessThan(10_000);
  expect(ready).toBeLessThan(20_000);
});
