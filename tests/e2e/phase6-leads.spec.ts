import { expect, sql, test } from './fixtures';
import { ownerIn, quiet } from './helpers';

test.beforeEach(async ({ page }) => quiet(page));

test('flow 7: lead New → Contacted → Trial → Joined → Make member (prefilled) → collect → code', async ({ page }) => {
  await ownerIn(page);
  await page.goto('/admin/leads/');
  await page.getByRole('button', { name: 'Add enquiry' }).click();
  const form = page.getByRole('dialog', { name: 'Add enquiry' });
  await form.getByLabel('Name').fill('Lakshmi Varma');
  await form.getByLabel('Mobile number').fill('9000077001');
  await form.getByLabel('Source').selectOption('Instagram');
  await form.getByLabel('Goal').fill('Fat loss');
  await form.getByRole('radio', { name: 'Female' }).click();
  await form.getByRole('radio', { name: 'Hot' }).click();
  await form.getByLabel('Branch').selectOption({ label: 'Iron Temple Fitness' });
  await form.getByRole('button', { name: 'Add enquiry' }).click();
  await expect(form).toBeHidden();

  const card = (col: string) => page.getByRole('region', { name: col }).locator('div').filter({ hasText: 'Lakshmi Varma' }).first();
  await expect(card('New')).toBeVisible();
  await expect(card('New').getByText('Hot')).toBeVisible();
  await card('New').getByRole('button', { name: 'Move to Contacted' }).click();
  await card('Contacted').getByRole('button', { name: 'Move to Trial' }).click();
  await card('Trial').getByRole('button', { name: 'Move to Joined' }).click();
  await card('Joined').getByRole('button', { name: 'Make member' }).click();

  const add = page.getByRole('dialog', { name: 'Add member' });
  await expect(add.getByLabel('Full name')).toHaveValue('Lakshmi Varma');
  await expect(add.getByLabel('Mobile number')).toHaveValue('9000077001');
  await expect(add.getByLabel('Goal')).toHaveValue('Fat loss');
  await add.getByLabel('Plan').selectOption({ label: 'Monthly · ₹1,500' });
  await add.getByRole('button', { name: 'Add member' }).click();

  await page.waitForURL(/\/admin\/collect\/\?member=/);
  await page.getByRole('radio', { name: 'UPI' }).click();
  await page.getByRole('button', { name: 'Collect ₹1,500' }).click();
  await page.waitForURL(/\/admin\/receipt\/\?no=/);
  await expect(page.getByText('Paid ₹1,500')).toBeVisible();

  const [row] = await sql<{ stage: string; member_id: string | null; status: string }>(`select l.stage, l.member_id, st.status from public.leads l
     left join public.member_status_v st on st.member_id = l.member_id where l.name = 'Lakshmi Varma'`);
  expect(row).toMatchObject({ stage: 'joined', status: 'active' });

  // The Joined card now links to the member, where the app code is given.
  await page.goto('/admin/leads/');
  await card('Joined').getByRole('link', { name: /^Member KDV-\d{4}$/ }).click();
  const panel = page.getByRole('dialog', { name: 'Lakshmi Varma' });
  await panel.getByRole('button', { name: 'Give code' }).click();
  await expect(page.getByText(/^\d{6}$/).first()).toBeVisible();
});

test('a lost lead keeps its reason and can be reopened', async ({ page }) => {
  await ownerIn(page);
  await page.goto('/admin/leads/');
  const card = (col: string) => page.getByRole('region', { name: col }).locator('div').filter({ hasText: 'Rinu P.' }).first();
  page.once('dialog', (d) => d.accept('Joined another gym'));
  await card('Contacted').getByRole('button', { name: 'Lost' }).click();
  await expect(card('Lost').getByText('Lost: Joined another gym')).toBeVisible();
  await card('Lost').getByRole('button', { name: 'Reopen' }).click();
  await expect(card('Contacted')).toBeVisible();
});

test('retention: at-risk lists, assign to a trainer, automations switch persists', async ({ page }) => {
  await ownerIn(page);
  await page.goto('/admin/retention/');
  await page.getByRole('radio', { name: /Expiring this week/ }).click();
  const list = page.getByRole('list', { name: 'Expiring this week' });
  const kiran = list.getByRole('listitem').filter({ hasText: 'Kiran Das' });
  await expect(kiran.getByRole('link', { name: 'Call Kiran Das' })).toHaveAttribute('href', /^tel:\+91/);
  await expect(kiran.getByRole('link', { name: 'WhatsApp Kiran Das' })).toHaveAttribute('href', /wa\.me\/91\d{10}\?text=/);
  await kiran.getByLabel('Assign Kiran Das to a trainer').selectOption({ label: 'Neethu S.' });
  await expect(kiran.getByText('Trainer: Neethu S.')).toBeVisible();

  const review = page.getByRole('switch', { name: 'Review request' });
  await expect(review).not.toBeChecked();
  await review.click();
  await expect(review).toBeChecked();
  await page.reload();
  await expect(page.getByRole('switch', { name: 'Review request' })).toBeChecked();
  const [g] = await sql<{ review: string }>(`select automations->>'review' as review from public.gyms limit 1`);
  expect(g!.review).toBe('true');
});
