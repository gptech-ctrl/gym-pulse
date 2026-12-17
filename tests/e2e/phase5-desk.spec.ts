import { expect, sql, test } from './fixtures';
import { onShift, quiet, trainerIn } from './helpers';

test.beforeEach(async ({ page }) => quiet(page));

test('trainer adds a member (members permission) and lands on the new member', async ({ page }) => {
  await trainerIn(page);
  await page.goto('/t/members/');
  await page.getByRole('link', { name: '+ Add' }).click();
  const form = page.getByRole('dialog', { name: 'Add member' });
  await form.getByLabel('Full name').fill('Sneha P.');
  await form.getByLabel('Mobile number').fill('9000012345');
  await form.getByRole('radio', { name: 'Female' }).click();
  await form.getByRole('button', { name: 'Add member' }).click();
  await expect(page).toHaveURL(/\/t\/member\/\?id=/);
  await expect(page.getByRole('heading', { name: 'Sneha P.' })).toBeVisible();
});

test('trainer with collect permission collects a fee → trainer receipt', async ({ page }) => {
  await onShift(page, 'Vishnu M.', sql);
  await trainerIn(page, '9895044210');
  await page.getByRole('link', { name: '₹ Collect fee' }).click();
  await page.getByRole('button', { name: 'Choose member' }).click();
  await page.getByRole('dialog', { name: 'Choose member' }).getByLabel('Search members').fill('Kiran Das');
  await page.getByRole('dialog', { name: 'Choose member' }).getByRole('button', { name: /Kiran Das/ }).click();
  const newPlan = page.getByRole('radio', { name: 'New plan' });
  if (await newPlan.isVisible()) await newPlan.click();
  await page.getByLabel('Plan').selectOption({ label: 'Monthly · ₹1,500' });
  await page.getByRole('radio', { name: 'UPI' }).click();
  await page.getByRole('button', { name: 'Collect ₹1,500' }).click();
  await page.waitForURL(/\/t\/receipt\/\?no=/);
  await expect(page.getByText('Paid ₹1,500')).toBeVisible();
  await expect(page.getByText('Vishnu M.')).toBeVisible(); // collected by
  await expect(page.getByRole('link', { name: 'Back to Collect fee' })).toHaveAttribute('href', '/t/collect/');
  await expect(page.getByRole('button', { name: 'Void payment' })).toHaveCount(0);
});

test('a trainer without collect permission is told so', async ({ page }) => {
  await trainerIn(page);
  await page.goto('/t/collect/');
  await expect(page.getByText("Your account can't open this page")).toBeVisible();
});

test('flow 1 in the trainer app: Today shows code requests → verify by call → generate', async ({ page }) => {
  const [m] = await sql<{ id: string; phone: string; name: string; gym: string }>(`select m.id, m.phone, m.name, m.gym_id as gym from public.members m
    where m.member_no = 'IT-1001'`);
  await sql(`insert into public.code_requests (gym_id, phone, member_id, status) values ($1, $2, $3, 'open')`, [m!.gym, m!.phone, m!.id]);
  await onShift(page, 'Neethu S.', sql);
  await trainerIn(page);
  await page.getByRole('link', { name: /App code requests/ }).click();
  const req = page.getByRole('list', { name: 'Code requests' }).getByRole('listitem').filter({ hasText: m!.name });
  await req.getByRole('button', { name: 'Verified by call' }).click();
  await req.getByRole('button', { name: 'Generate code' }).click();
  await expect(req.getByTestId('new-code')).toHaveText(/^\d{6}$/);
  await expect(req.getByRole('link', { name: 'Share on WhatsApp' })).toHaveAttribute('href', /wa\.me\/919446022871\?text=/);
});
