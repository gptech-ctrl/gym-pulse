import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '../e2e/fixtures';

// Every page of the built site, opened by the person who uses it: nothing it loads is missing, and no plain link
// leaves the site's path (GitHub Pages serves this repository under /<repo>/; a link to /m/… there is a 404).
const base = (baseURL: string | undefined) => new URL(baseURL ?? 'http://localhost/').pathname.replace(/\/$/, '');

function pages(app: string): string[] {
  const out: string[] = [];
  const walk = (dir: string, rel: string) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full, `${rel}${name}/`);
      else if (name === 'index.html') out.push(rel);
    }
  };
  walk(join('out', app), `${app}/`);
  return out.filter((p) => !/\/(signin|reset|forgot|offline|choose)\//.test(p)).sort();
}

async function check(page: Page, b: string, paths: string[]) {
  const problems: string[] = [];
  const site = new URL(page.url()).origin;
  page.on('response', (r) => { if (r.status() === 404 && r.url().startsWith(site)) problems.push(`404 ${new URL(r.url()).pathname}`); });
  for (const p of paths) {
    await page.goto(p);
    await page.waitForLoadState('networkidle');
    const hrefs = await page.locator('a[href^="/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')!));
    for (const h of hrefs) if (b && !h.startsWith(`${b}/`)) problems.push(`${p}: link ${h}`);
  }
  expect([...new Set(problems)]).toEqual([]);
}

const signIn = async (page: Page, app: 't' | 'admin', id: string) => {
  await page.goto(`${app}/signin/?gym=irontemple`);
  await page.getByLabel('Mobile number').fill(id);
  await page.getByLabel('Password', { exact: true }).fill('GymPulse@2026');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
};

test.describe.configure({ timeout: 180_000 });

test('gym admin pages', async ({ page, baseURL }) => {
  await signIn(page, 'admin', '9847000001');
  await page.waitForURL(/\/admin\/choose\//);
  await page.getByRole('button', { name: /All branches/ }).click();
  await page.waitForURL(/\/admin\/(\?.*)?$/);
  await check(page, base(baseURL), pages('admin'));
});

test('trainer pages', async ({ page, baseURL }) => {
  await signIn(page, 't', '9048077351');
  await page.waitForURL(/\/t\/(today\/)?(\?.*)?$/);
  await check(page, base(baseURL), pages('t'));
});

test('member pages', async ({ page, baseURL }) => {
  await page.goto('m/signin/?gym=irontemple');
  await page.getByLabel('Mobile number').fill('9446022871');
  await page.getByLabel('Gym code').fill('418203');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL(/\/m\/(\?.*)?$/);
  await check(page, base(baseURL), pages('m'));
});

test('signed-out pages (sign-in, reset, register, HQ, legal)', async ({ page, baseURL }) => {
  await check(page, base(baseURL), ['m/signin/?gym=irontemple', 't/signin/?gym=irontemple', 'admin/signin/?gym=irontemple', 'admin/forgot/?gym=irontemple', 'register/', 'signin/', 'privacy/', 'terms/', 'hq/signin/', 'hq/offline/']);
});
