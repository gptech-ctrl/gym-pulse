import { asMember, expect, sql, test, type Browser, type Page } from './fixtures';
import { alert, memberSignIn, ownerIn, quiet } from './helpers';

test.beforeEach(async ({ page }) => quiet(page));

async function freshPage(browser: Browser): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 } });
  const p = await ctx.newPage();
  await quiet(p);
  return p;
}

test('flow 1: ask the gym → verify → generate → member signs in', async ({ page, browser }) => {
  const [m] = await sql<{ phone: string; name: string }>(`
    select m.phone, m.name from public.members m join public.member_status_v s on s.member_id = m.id
    where m.branch_id = '20000000-0000-0000-0000-000000000001' and s.status = 'active'
      and not exists (select 1 from public.member_codes c where c.member_id = m.id and c.revoked_at is null)
    order by m.member_no limit 1`);
  const ten = m!.phone.slice(-10);
  const member = await freshPage(browser);
  await member.goto('/m/signin/');
  await member.getByRole('button', { name: "Don't have a code? Ask the gym" }).click();
  await member.getByRole('dialog').getByLabel('Mobile number').fill(ten);
  await member.getByRole('dialog').getByRole('button', { name: 'Send request' }).click();
  await expect(member.getByText('Request sent — the gym will share your code')).toBeVisible();

  await ownerIn(page);
  await page.goto('/admin/codes/');
  const req = page.getByRole('list', { name: 'Code requests' }).getByRole('listitem').filter({ hasText: m!.name });
  await req.getByRole('button', { name: 'Verified by call' }).click();
  await req.getByRole('button', { name: 'Generate code' }).click();
  const code = (await req.getByTestId('new-code').textContent())!;
  expect(code).toMatch(/^\d{6}$/);
  await expect(req.getByRole('link', { name: 'Share on WhatsApp' })).toHaveAttribute('href', new RegExp(`wa\\.me/91${ten}\\?text=`));

  await memberSignIn(member, ten, code);
  await expect(member).toHaveURL(/\/m\/(welcome\/)?$/);
});

test('flow 2: 3rd phone → alert → It\'s fine; next alert → Reset code → old code fails', async ({ page, browser }) => {
  const a = await freshPage(browser);
  await memberSignIn(a, '9446022871', '418203'); // phone 2 (one is seeded)
  await expect(a).toHaveURL(/\/m\/$/);
  const b = await freshPage(browser);
  await memberSignIn(b, '9446022871', '418203');
  await expect(b.getByText("This code is already used on 2 phones. We've told the gym.")).toBeVisible();

  await ownerIn(page);
  await page.goto('/admin/codes/');
  await expect(page.getByText('3rd phone tried for Aparna R.')).toBeVisible();
  await page.getByRole('button', { name: "It's fine" }).click();
  await expect(page.getByText('Phone allowed')).toBeVisible();
  await memberSignIn(b, '9446022871', '418203');
  await expect(b).toHaveURL(/\/m\/$/);

  const c = await freshPage(browser);
  await memberSignIn(c, '9446022871', '418203');
  await expect(c.getByText(/already used on 2 phones/)).toBeVisible();
  await page.reload();
  await expect(page.getByText('4th phone tried for Aparna R.')).toBeVisible();
  await page.getByRole('button', { name: 'Reset code' }).click();
  await expect(page.getByTestId('new-code')).toHaveText(/^\d{6}$/);

  const d = await freshPage(browser);
  await memberSignIn(d, '9446022871', '418203');
  await expect(d.getByText(/^That code doesn't match\. Check with the front desk\./)).toBeVisible();
});

test('flow 3: renewal request → Approvals → Collect fee → member told, valid till moves', async ({ page }) => {
  const [before] = await sql<{ ends_on: string }>(`select ends_on::text from public.member_status_v where member_id = (select id from public.members where member_no = 'IT-1001')`);
  await asMember('IT-1001', `select public.request_renewal((select id from public.plans where name = 'Monthly'))`);

  await ownerIn(page);
  await page.goto('/admin/approvals/');
  const item = page.getByRole('list', { name: 'Approvals' }).getByRole('listitem').filter({ hasText: 'Aparna R.' });
  await expect(item.getByText(/Wants to renew Monthly/)).toBeVisible();
  await item.getByRole('link', { name: 'Collect fee' }).click();
  await expect(page.getByLabel('Plan')).toHaveValue(/.+/);
  await page.getByRole('button', { name: 'Collect ₹1,500' }).click();
  await expect(page.getByText('Paid ₹1,500')).toBeVisible();

  const [after] = await sql<{ ends_on: string; renew: string; note: string }>(`
    select s.ends_on::text,
      (select status::text from public.approvals a where a.member_id = s.member_id and a.kind = 'renew' order by created_at desc limit 1) as renew,
      (select title from public.notifications n where n.user_id = (select user_id from public.members where id = s.member_id) order by created_at desc limit 1) as note
    from public.member_status_v s where s.member_id = (select id from public.members where member_no = 'IT-1001')`);
  expect(after!.ends_on > before!.ends_on).toBe(true);
  expect(after!.renew).toBe('approved');
  expect(after!.note).toMatch(/^Payment received/);
});

test('flow 4: freeze 15 days → owner approves → end date +15, member told', async ({ page }) => {
  const [before] = await sql<{ ends_on: string }>(`select ends_on::text from public.member_status_v where member_id = (select id from public.members where member_no = 'IT-1001')`);
  await asMember('IT-1001', `select public.request_freeze(public.gym_today(public.my_member_gym()) + 1, public.gym_today(public.my_member_gym()) + 15, 'Travel')`);

  await ownerIn(page);
  await page.goto('/admin/approvals/');
  const item = page.getByRole('list', { name: 'Approvals' }).getByRole('listitem').filter({ hasText: 'Aparna R.' });
  await expect(item.getByText(/\(15 days\)/)).toBeVisible();
  await item.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByRole('status').filter({ hasText: /^Approved\./ })).toBeVisible();

  const [after] = await sql<{ moved: number; note: string }>(`
    select (s.ends_on - $1::date) as moved,
      (select title from public.notifications n where n.user_id = (select user_id from public.members where id = s.member_id) order by created_at desc limit 1) as note
    from public.member_status_v s where s.member_id = (select id from public.members where member_no = 'IT-1001')`, [before!.ends_on]);
  expect(after!.moved).toBe(15);
  expect(after!.note).toBe('Freeze approved');
});
