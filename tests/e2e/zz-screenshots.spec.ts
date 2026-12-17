import { expect, sql, test } from './fixtures';
import { memberSignIn, onShift, ownerIn, quiet, trainerIn } from './helpers';

// Makes the manifest screenshots (public/screenshots). Run on demand:
//   GP_SCREENSHOTS=1 npx playwright test zz-screenshots --project=desktop
test.skip(!process.env.GP_SCREENSHOTS, 'run with GP_SCREENSHOTS=1');

const sizes = [['narrow', { width: 393, height: 852 }, 2], ['wide', { width: 1280, height: 800 }, 1]] as const;

for (const [form, viewport, scale] of sizes) {
  test(`member ${form}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: scale });
    const page = await ctx.newPage();
    await quiet(page);
    await memberSignIn(page, '9446022871', '418203');
    await page.waitForURL(/\/m\/$/);
    await expect(page.getByText('IT-1001').or(page.getByRole('link', { name: /Inbox/ })).first()).toBeVisible();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `public/screenshots/m-${form}.png` });
    await ctx.close();
  });

  test(`trainer ${form}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: scale });
    const page = await ctx.newPage();
    await quiet(page);
    await page.addInitScript(() => localStorage.setItem('gp-push-asked-trainer', '1'));
    await onShift(page, 'Vishnu M.', sql as never);
    await trainerIn(page, '9895044210');
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `public/screenshots/t-${form}.png` });
    await ctx.close();
  });

  test(`admin ${form}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: scale });
    const page = await ctx.newPage();
    await quiet(page);
    await page.addInitScript(() => localStorage.setItem('gp-push-asked-admin', '1'));
    await ownerIn(page);
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
    await page.waitForTimeout(800);
    await page.screenshot({ path: `public/screenshots/admin-${form}.png` });
    await ctx.close();
  });
}
