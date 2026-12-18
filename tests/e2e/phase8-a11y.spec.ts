import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from './fixtures';
import { memberSignIn, ownerIn, quiet, trainerIn } from './helpers';

// WCAG 2.1 AA on the key screens, light and dark (BUILD-SPEC §17 Phase 8, §18). Serious and critical only fail.
test.describe.configure({ mode: 'parallel' });

async function setTheme(page: Page, theme: 'light' | 'dark') {
  await page.addInitScript((t) => {
    for (const app of ['member', 'trainer', 'admin', 'site']) localStorage.setItem(`gp-theme-${app}`, t);
  }, theme);
  await page.emulateMedia({ colorScheme: theme });
}

async function audit(page: Page, label: string) {
  await page.waitForLoadState('networkidle');
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  const report = bad.map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
  expect(report, `${label}: ${report.join('\n')}`).toEqual([]);
}

for (const theme of ['light', 'dark'] as const) {
  test.describe(theme, () => {
    test.beforeEach(async ({ page }) => {
      await quiet(page);
      await setTheme(page, theme);
    });

    test(`public pages (${theme})`, async ({ page }) => {
      for (const path of ['/', '/register/', '/signin/', '/privacy/', '/m/signin/', '/t/signin/', '/admin/signin/']) {
        await page.goto(path);
        await audit(page, path);
      }
    });

    test(`member app (${theme})`, async ({ page }) => {
      await memberSignIn(page, '9446022871', '418203');
      await page.waitForURL(/\/m\/$/);
      for (const path of ['/m/', '/m/membership/', '/m/profile/', '/m/pt/']) {
        await page.goto(path);
        await audit(page, path);
      }
    });

    test(`trainer app (${theme})`, async ({ page }) => {
      await trainerIn(page);
      await audit(page, '/t/');
    });

    test(`owner portal (${theme})`, async ({ page }) => {
      await ownerIn(page);
      for (const path of ['/admin/', '/admin/members/', '/admin/settings/?tab=ids', '/admin/settings/?tab=tax']) {
        await page.goto(path);
        await audit(page, path);
      }
    });
  });
}

test('keyboard: Tab reaches the sign-in button and focus is visible', async ({ page }) => {
  await quiet(page);
  await page.goto('/admin/signin/');
  await page.getByLabel('Mobile number').fill('9847000001');
  await page.getByLabel('Password', { exact: true }).fill('x');
  const button = page.getByRole('button', { name: 'Sign in', exact: true });
  for (let i = 0; i < 6 && !(await button.evaluate((b) => b === document.activeElement)); i++) await page.keyboard.press('Tab');
  await expect(button).toBeFocused();
  const outline = await button.evaluate((b) => { const s = getComputedStyle(b); return { style: s.outlineStyle, width: parseFloat(s.outlineWidth), shadow: s.boxShadow }; });
  expect(outline.style !== 'none' && outline.width > 0 || outline.shadow !== 'none').toBe(true);
});
