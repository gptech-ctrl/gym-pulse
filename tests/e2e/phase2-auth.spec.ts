import { expect, test, type Browser, type Page } from './fixtures';

import { alert, memberSignIn, quiet, staffSignIn } from './helpers';

async function freshPage(browser: Browser) {
  const ctx = await browser.newContext({ baseURL: test.info().project.use.baseURL, viewport: test.info().project.use.viewport });
  const page = await ctx.newPage();
  await quiet(page);
  return page;
}

test.describe('member sign-in', () => {
  test.beforeEach(async ({ page }) => quiet(page));

  test('app pages need a session', async ({ page }) => {
    await page.goto('/m/');
    await expect(page).toHaveURL(/\/m\/signin\/$/);
    await expect(page.getByRole('heading', { name: /Welcome to/ })).toBeVisible();
  });

  test('code sign-in opens Home with the member name; sign out returns to sign-in', async ({ page }) => {
    await memberSignIn(page, '94460 22871', '418203');
    await expect(page).toHaveURL(/\/m\/$/);
    await expect(page.getByText('Hi, Aparna')).toBeVisible();
    await page.getByRole('navigation', { name: 'Tabs' }).getByRole('link', { name: 'Profile' }).click();
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(page).toHaveURL(/\/m\/signin\/$/);
    await page.goto('/m/');
    await expect(page).toHaveURL(/\/m\/signin\/$/);
  });

  test('wrong code', async ({ page }) => {
    await memberSignIn(page, '9446022871', '000000');
    await expect(page.getByText(/^That code doesn't match\. Check with the front desk\. Codes are 6 digits/)).toBeVisible();
  });

  test('expired plan', async ({ page }) => {
    await memberSignIn(page, '9745022981', '551199');
    await expect(page.getByText(/Your plan ended on \d+ \w+\. Renew at the desk to use the app again\./)).toBeVisible();
  });

  test('3rd phone is blocked and can ask for a reset', async ({ page, browser }) => {
    await memberSignIn(page, '9446022871', '418203'); // phone 2 (one is seeded)
    await expect(page).toHaveURL(/\/m\/$/);
    const third = await freshPage(browser);
    await memberSignIn(third, '9446022871', '418203');
    await expect(third.getByText("This code is already used on 2 phones. We've told the gym.")).toBeVisible();
    await third.getByRole('button', { name: 'Ask to reset my phones' }).click();
    await expect(third.getByText('Request sent — the gym will share your code')).toBeVisible();
  });

  test('ask the gym for a code', async ({ page }) => {
    await page.goto('/m/signin/');
    await page.getByRole('button', { name: "Don't have a code? Ask the gym" }).click();
    const sheet = page.getByRole('dialog');
    await sheet.getByLabel('Mobile number').fill('9000000001');
    await sheet.getByRole('button', { name: 'Send request' }).click();
    await expect(sheet.getByText('Request sent — the gym will share your code')).toBeVisible();
  });

  test('member who is also staff chooses where to go', async ({ page }) => {
    await memberSignIn(page, '9048077351', '246810');
    await expect(page.getByRole('button', { name: /Open as member/ })).toBeVisible();
    await page.getByRole('link', { name: /Open trainer app/ }).click();
    await expect(page).toHaveURL(/\/t\/signin\/\?phone=/);
    await expect(page.getByLabel('Mobile number')).toHaveValue(/9048077351/);
  });
});

test.describe('staff sign-in', () => {
  test.beforeEach(async ({ page }) => quiet(page));

  test('owner by phone → choose branch scope → portal', async ({ page }) => {
    await staffSignIn(page, 'admin', '98470 00001');
    await expect(page).toHaveURL(/\/admin\/choose\/$/);
    await page.getByRole('button', { name: /All branches/ }).click();
    await expect(page).toHaveURL(/\/admin\/$/);
    await expect(page.getByText('Anand')).toBeVisible();
  });

  test('owner by email', async ({ page }) => {
    await staffSignIn(page, 'admin', 'anand@irontemple.in');
    await expect(page).toHaveURL(/\/admin\/choose\/$/);
  });

  test('trainer by phone lands in the trainer app', async ({ page }) => {
    await staffSignIn(page, 't', '9048077351');
    await expect(page).toHaveURL(/\/t\/$/);
    await expect(page.getByText('Good to see you, Neethu')).toBeVisible();
  });

  test('wrong password', async ({ page }) => {
    await staffSignIn(page, 'admin', '9847000001', 'nope');
    await expect(page.getByText(/^That number or email and password don't match\. Check the password, or use "Forgot password\?" below\./)).toBeVisible();
  });

  test('first sign-in with a temporary password must set a new one', async ({ page }) => {
    await staffSignIn(page, 'admin', 'reshma@irontemple.in');
    await expect(page).toHaveURL(/\/admin\/reset\/\?first=1$/);
    await page.goto('/admin/');
    await expect(page).toHaveURL(/\/admin\/reset\/\?first=1$/);
    await page.getByLabel('New password').fill('12345678');
    await page.getByLabel('Repeat password').fill('12345678');
    await page.getByRole('button', { name: 'Save password' }).click();
    await expect(page.getByText('Use at least 8 characters, not only numbers.')).toBeVisible();
    await page.getByLabel('New password').fill('Reshma#2026');
    await page.getByLabel('Repeat password').fill('Reshma#2026');
    await page.getByRole('button', { name: 'Save password' }).click();
    await expect(page).toHaveURL(/\/admin\/$/);
    await expect(page.getByText('Hello, Reshma')).toBeVisible();
  });

  test('trainer has no portal access', async ({ page }) => {
    await staffSignIn(page, 'admin', '9048077351');
    await expect(page.getByRole('heading', { name: "This account doesn't have portal access" })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Open the trainer app' })).toHaveAttribute('href', '/t/');
  });

  test('forgot password: email sends a link, phone-only is told to ask the gym admin', async ({ page }) => {
    await page.goto('/t/signin/');
    await page.getByRole('link', { name: 'Forgot password?' }).click();
    await expect(page).toHaveURL(/\/t\/forgot\/$/);
    await page.getByLabel('Email').fill('9895044210');
    await page.getByRole('button', { name: 'Send reset link' }).click();
    await expect(page.getByText(/Ask the gym admin to reset it/).first()).toBeVisible();
    await page.getByLabel('Email').fill('neethu@irontemple.in');
    await page.getByRole('button', { name: 'Send reset link' }).click();
    await expect(page.getByText('If that email has an account, a reset link is on its way.')).toBeVisible();
  });

  test('member and staff sessions are separate', async ({ page }) => {
    await memberSignIn(page, '9446022871', '418203');
    await expect(page).toHaveURL(/\/m\/$/);
    await page.goto('/t/');
    await expect(page).toHaveURL(/\/t\/signin\/$/);
  });
});
