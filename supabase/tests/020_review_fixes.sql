-- Phase 3 review fixes: money notices, balances, receipts, freezes, owner PIN lockout, closing branches.
begin;
select plan(18);

create temp table d (k text primary key, v jsonb) on commit drop;
grant all on d to authenticated;
create temp table ids (k text primary key, id uuid) on commit drop;
grant all on ids to authenticated;
insert into ids select 'kiran', id from public.members where member_no = 'IT-1044';
insert into ids select 'monthly', id from public.plans where name = 'Monthly';
insert into ids select 'gym', id from public.gyms where slug = 'irontemple';

-- Rupee text in member notices keeps its decimals and Indian grouping.
select is(public.fmt_rupees(150050), '1,500.50', 'paise kept: 1,500.50');
select is(public.fmt_rupees(150000), '1,500', 'whole rupees: 1,500');
select is(public.fmt_rupees(12500000), '1,25,000', 'Indian grouping: 1,25,000');

select tests.reset_role();
select tests.as_user(tests.staff_uid('Reshma K.'));
-- Settle anything Kiran owes, then a part payment.
select lives_ok($$ select case when coalesce(s.balance_paise, 0) > 0
  then public.pay_balance(s.member_id, s.balance_paise, 'cash', null, public.gym_today(public.my_staff_gym())) end
  from public.member_status_v s where s.member_id = (select id from ids where k = 'kiran') $$, 'existing balance settled');
insert into d values ('p1', public.collect_payment((select id from ids where k = 'kiran'), (select id from ids where k = 'monthly'), '{}', 100000, 'cash', null,
                                                   public.gym_today(public.my_staff_gym()), true, null, null));
select throws_ok($$ select public.collect_payment((select id from ids where k = 'kiran'), (select id from ids where k = 'monthly'), '{}', 150000, 'cash', null,
                                                  public.gym_today(public.my_staff_gym()), false, null, null) $$,
                 '22023', 'amount_must_equal_total', 'a new plan''s total includes the ₹500 still due');
insert into d values ('p2', public.pay_balance((select id from ids where k = 'kiran'), 20000, 'upi', null, public.gym_today(public.my_staff_gym())));
select tests.reset_role(); -- notifications are private to their member
select ok(exists (select 1 from public.notifications n
           where n.user_id = (select user_id from public.members where id = (select id from ids where k = 'kiran'))
             and n.title = 'Payment received ₹200' and n.body like '% · balance ₹300'),
          'balance notice shows ₹200 paid, ₹300 left');
select tests.as_user(tests.staff_uid('Reshma K.'));
insert into d values ('p3', public.pay_balance((select id from ids where k = 'kiran'), 30000, 'upi', null, public.gym_today(public.my_staff_gym())));
-- Reprinting an earlier receipt shows the balance as it was after that payment.
select is((select (public.portal_receipt(null, (select v->>'receipt_no' from d where k = 'p1'))->>'balance_paise')::int), 50000, 'first receipt still says ₹500 due');
select is((select (public.portal_receipt(null, (select v->>'receipt_no' from d where k = 'p2'))->>'balance_paise')::int), 30000, 'second receipt says ₹300 due');
select is((select (public.portal_receipt(null, (select v->>'receipt_no' from d where k = 'p3'))->>'balance_paise')::int), 0, 'last receipt: fully paid');

-- Renewing while ₹500 is due: the new membership carries it; nothing is lost.
insert into d values ('p4', public.collect_payment((select id from ids where k = 'kiran'), (select id from ids where k = 'monthly'), '{}', 100000, 'cash', null,
                                                   public.gym_today(public.my_staff_gym()), true, null, null));
insert into d values ('p5', public.collect_payment((select id from ids where k = 'kiran'), (select id from ids where k = 'monthly'), '{}', 150000, 'cash', null,
                                                   public.gym_today(public.my_staff_gym()), true, null, null));
select is((select (v->>'balance_paise')::int from d where k = 'p5'), 50000, 'balance carried to the new plan: ₹1,500 + ₹500 − ₹1,500 paid = ₹500');
select ok((select ms.addons @> '[{"name":"Previous balance","price_paise":50000}]' from public.memberships ms where ms.id = (select (v->>'membership_id')::uuid from d where k = 'p5')),
          'new membership lists the previous balance');

-- One freeze at a time: a double-click must not double the extension.
select lives_ok($$ select public.staff_freeze((select id from ids where k = 'kiran'), public.gym_today(public.my_staff_gym()), 7) $$, 'desk freezes Kiran');
select throws_ok($$ select public.staff_freeze((select id from ids where k = 'kiran'), public.gym_today(public.my_staff_gym()), 7) $$,
                 '22023', 'already_frozen', 'a second overlapping freeze is refused');

-- Owner PIN: wrong tries are counted and lock the PIN for 15 minutes; a wrong PIN answers, it does not abort (so the count sticks).
select tests.reset_role();
select is(public.check_owner_pin((select id from ids where k = 'gym'), '2468'), 'ok', 'right PIN → ok');
select is((select public.check_owner_pin((select id from ids where k = 'gym'), '0000')), 'wrong_pin', 'wrong PIN → wrong_pin');
select public.check_owner_pin((select id from ids where k = 'gym'), x) from (values ('0001'), ('0002'), ('0003'), ('0004')) v(x);
select is(public.check_owner_pin((select id from ids where k = 'gym'), '2468'), 'pin_locked', 'after 5 wrong tries even the right PIN is locked');

-- PIN may be 4–6 digits.
select tests.as_user(tests.staff_uid('Anand'));
select lives_ok($$ select public.set_owner_pin('2468', '135790') $$, 'owner sets a 6-digit PIN');

-- A branch with current members can't be closed (they would vanish from every list).
select throws_ok($$ select public.set_branch_active(m.branch_id, false) from public.members m where m.member_no = 'IT-1044' $$,
                 '22023', 'branch_has_members', 'closing a branch that still has members is refused');

select * from finish();
rollback;
