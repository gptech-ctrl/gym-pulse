import { type Page } from './fixtures';

/** Our form errors (Next's route announcer is also role=alert). */
export const alert = (page: Page) => page.locator('[role="alert"]:not(#__next-route-announcer__)');

const SNOOZE = (app: string) => `gp-install-snooze-${app}`;
/** Snooze the install prompt so it doesn't cover the page. */
export async function quiet(page: Page, apps = ['member', 'trainer', 'admin']) {
  await page.addInitScript((keys) => keys.forEach((k) => localStorage.setItem(k, String(Date.now() + 864e6))), apps.map(SNOOZE));
}

export async function memberSignIn(page: Page, phone: string, code: string) {
  await page.goto('/m/signin/');
  await page.getByLabel('Mobile number').fill(phone);
  await page.getByLabel('Gym code').fill(code);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

export async function staffSignIn(page: Page, app: 't' | 'admin', identifier: string, password = 'GymPulse@2026') {
  await page.goto(`/${app}/signin/`);
  if (identifier.includes('@')) await page.getByRole('radio', { name: 'Email' }).click();
  await page.getByLabel(identifier.includes('@') ? 'Email' : 'Mobile number').fill(identifier);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

/** Owner Anand into the portal with "All branches" (or a named branch). */
export async function ownerIn(page: Page, branch: RegExp | string = /All branches/) {
  await staffSignIn(page, 'admin', '9847000001');
  await page.waitForURL(/\/admin\/choose\/$/);
  await page.getByRole('button', { name: branch }).click();
  await page.waitForURL(/\/admin\/$/);
}

/** Front desk Reshma: sets her own password on first sign-in, then lands on the dashboard. */
export async function deskIn(page: Page) {
  await staffSignIn(page, 'admin', 'reshma@irontemple.in');
  await page.waitForURL(/\/admin\/reset\/\?first=1$/);
  await page.getByLabel('New password').fill('Reshma#2026');
  await page.getByLabel('Repeat password').fill('Reshma#2026');
  await page.getByRole('button', { name: 'Save password' }).click();
  await page.waitForURL(/\/admin\/$/);
}

export const isPhone = (page: Page) => (page.viewportSize()?.width ?? 1280) < 900;

/** Go to a portal page through the sidebar (the drawer on phones). */
export async function navTo(page: Page, label: string) {
  if (isPhone(page)) await page.getByRole('button', { name: 'Open menu' }).click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: label, exact: true }).click();
}

/** Staff into the trainer app by phone: Neethu (trainer) by default, Manoj (housekeeping) is 8113090457. */
export async function trainerIn(page: Page, phone = '9048077351') {
  await staffSignIn(page, 't', phone);
  await page.waitForURL(/\/t\/$/);
}

/** Staff member already checked in at Iron Temple Fitness with the opening checklist set aside, so /t/ opens on Today. */
export async function onShift(page: Page, staff: string, sqlFn: (q: string, p?: unknown[]) => Promise<{ id: string }[]>) {
  const [s] = await sqlFn(`insert into public.staff_shifts (staff_id, branch_id) select id, '20000000-0000-0000-0000-000000000001' from public.staff where name = $1 returning id`, [staff]);
  await page.addInitScript((id) => localStorage.setItem(`gp-shift-ready:${id}`, '1'), s!.id);
}
