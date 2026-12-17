import { expect, sql, test } from './fixtures';
import { memberSignIn, ownerIn, quiet, trainerIn } from './helpers';

test.beforeEach(async ({ page }) => quiet(page));

test('flow 9: member reports → owner assigns to Manoj → Manoj sees it → fixed → member told', async ({ page, browser }) => {
  test.slow();
  const member = await (await browser.newContext()).newPage();
  await quiet(member);
  await memberSignIn(member, '9446022871', '418203');
  await member.waitForURL(/\/m\/$/);
  await member.goto('/m/feedback/');
  await member.getByRole('radio', { name: 'Equipment' }).click();
  await member.getByLabel('What happened?').fill('Cable machine pin is bent');
  await member.getByRole('button', { name: 'Send report' }).click();
  await expect(member.getByRole('list', { name: 'My reports' }).getByRole('listitem').first()).toContainText('Open');

  await ownerIn(page);
  await page.goto('/admin/feedback/');
  const issue = page.getByRole('list', { name: 'Issues' }).getByRole('listitem').filter({ hasText: 'Cable machine pin is bent' });
  await expect(issue.getByText('Open')).toBeVisible();
  await issue.getByLabel('Assign "Cable machine pin is bent"').selectOption({ label: 'Manoj · Housekeeping' });
  await expect(issue.getByText('With Manoj')).toBeVisible();

  const manoj = await (await browser.newContext()).newPage();
  await quiet(manoj);
  await trainerIn(manoj, '8113090457');
  await manoj.goto('/t/issues/');
  await expect(manoj.getByText('Cable machine pin is bent')).toBeVisible();

  await issue.getByRole('button', { name: 'Mark fixed' }).click();
  await expect(issue.getByText('Fixed')).toBeVisible();
  await member.goto('/m/inbox/');
  await expect(member.getByRole('list', { name: 'Notifications' })).toContainText('Fixed: Cable machine pin is bent');
});

test('ratings: average shown and the owner replies; the member sees the reply', async ({ page }) => {
  await ownerIn(page);
  await page.goto('/admin/feedback/');
  await page.getByRole('radio', { name: 'Ratings' }).click();
  await expect(page.getByText(/^Average of \d+ ratings?$/)).toBeVisible();
  const list = page.getByRole('list', { name: 'Ratings' });
  const who = await list.getByRole('listitem').first().locator('b').innerText();
  const card = list.getByRole('listitem').filter({ hasText: who });
  await card.getByRole('button', { name: 'Reply' }).click();
  await card.getByLabel('Reply').fill('Thank you — see you tomorrow!');
  await card.getByRole('button', { name: 'Send reply' }).click();
  // the reply box's own text also matches until it closes, so wait for the saved reply block
  await expect(card.getByText('Your reply')).toBeVisible();
  await expect(card.getByText('Thank you — see you tomorrow!')).toBeVisible();
  const [r] = await sql<{ n: number }>(`select count(*)::int n from public.ratings where reply = 'Thank you — see you tomorrow!'`);
  expect(r!.n).toBe(1);
});

test('flow 8: owner creates and publishes a paid event → member applies → paid + approved → "You\'re in"', async ({ page, browser }) => {
  test.slow();
  await ownerIn(page);
  await page.goto('/admin/events/');
  await page.getByRole('button', { name: 'New event' }).click();
  const form = page.getByRole('dialog', { name: 'New event' });
  await form.getByLabel('Event name').fill('Bench Press Open');
  const d = new Date(Date.now() + 10 * 864e5);
  await form.getByLabel('Date').fill(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  await form.getByLabel('Type').selectOption('Strength competition');
  await form.getByLabel('Fee in ₹ (0 for free)').fill('250');
  await form.getByLabel('Categories').fill('Men, Women');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==', 'base64');
  await form.getByLabel('Cover photo').setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: png });
  await expect(form.getByRole('img', { name: 'Cover' })).toBeVisible();
  await form.getByRole('button', { name: 'Save event' }).click();
  const card = page.getByRole('list', { name: 'Events' }).getByRole('listitem').filter({ hasText: 'Bench Press Open' });
  await expect(card.getByText('Draft')).toBeVisible();
  const [c] = await sql<{ cover_path: string }>(`select cover_path from public.events where name = 'Bench Press Open'`);
  expect(c!.cover_path).toMatch(/^[0-9a-f-]{36}\/events\/[0-9a-f-]{36}\.(webp|jpg)$/);
  await card.getByRole('button', { name: 'Publish Bench Press Open' }).click();
  await expect(card.getByText('Published')).toBeVisible();

  const member = await (await browser.newContext()).newPage();
  await quiet(member);
  await memberSignIn(member, '9446022871', '418203');
  await member.waitForURL(/\/m\/$/);
  await member.goto('/m/events/');
  const ev = member.getByRole('article', { name: 'Bench Press Open' });
  await ev.getByRole('button', { name: 'Apply' }).click();
  const dlg = member.getByRole('dialog', { name: 'Apply · Bench Press Open' });
  await dlg.getByRole('radio', { name: 'Women' }).check();
  await dlg.getByRole('button', { name: 'Apply' }).click();
  await expect(ev).toContainText('Applied · waiting');

  await page.reload();
  const regs = page.getByRole('list', { name: 'Registrations for Bench Press Open' });
  await regs.getByRole('button', { name: 'Aparna R. paid' }).click();
  await expect(regs.getByText('Paid ✓')).toBeVisible();
  await regs.getByRole('button', { name: 'Approve Aparna R.' }).click();
  await expect(regs.getByText('Approved ✓')).toBeVisible();

  await member.reload();
  await expect(member.getByRole('article', { name: 'Bench Press Open' })).toContainText("You're in");
});
