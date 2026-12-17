-- Collect fee: options, part payment and balance, receipts, today's list.
begin;
select plan(13);

create temp table d (k text primary key, v jsonb) on commit drop;
grant all on d to authenticated;
create temp table ids (k text primary key, id uuid) on commit drop;
grant all on ids to authenticated;
insert into ids select 'kiran', id from public.members where member_no = 'IT-1044';
insert into ids select 'monthly', id from public.plans where name = 'Monthly';

select tests.reset_role();
select tests.as_user(tests.staff_uid('Reshma K.'));
insert into d values ('opt', public.portal_collect_options((select id from ids where k = 'kiran')));
select ok((select v->'member'->>'name' = 'Kiran Das' and jsonb_array_length(v->'plans') > 0 and v ? 'addons' and v ? 'offers' and v ? 'balance_paise' from d where k = 'opt'),
          'options: member, plans, add-ons, offers, balance');
select ok((select bool_and(x->>'kind' = 'addon') from d, jsonb_array_elements(v->'addons') x where k = 'opt'), 'add-ons are add-on plans');

-- Settle whatever Kiran already owes so the numbers below are exact.
insert into d select 'owed', to_jsonb(coalesce(balance_paise, 0)) from public.member_status_v where member_id = (select id from ids where k = 'kiran');
select lives_ok($$ select case when (select (v #>> '{}')::int from d where k = 'owed') > 0
  then public.pay_balance((select id from ids where k = 'kiran'), (select (v #>> '{}')::int from d where k = 'owed'), 'cash', null, public.gym_today(public.my_staff_gym())) end $$,
  'pay_balance settles an existing balance');

insert into d values ('p1', public.collect_payment((select id from ids where k = 'kiran'), (select id from ids where k = 'monthly'), '{}', 100000, 'cash', null,
                                                   public.gym_today(public.my_staff_gym()), true, null, null));
select is((select (v->>'balance_paise')::int from d where k = 'p1'), 50000, 'part payment of ₹1,000 on ₹1,500 leaves ₹500');
select throws_ok($$ select public.pay_balance((select id from ids where k = 'kiran'), 60000, 'upi', 'x', public.gym_today(public.my_staff_gym())) $$,
                 '22023', null, 'cannot pay more than the balance');
select throws_ok($$ select public.pay_balance((select id from ids where k = 'kiran'), 10000, 'upi', null, public.gym_today(public.my_staff_gym()) + 1) $$,
                 '22023', null, 'no future received-on date');
insert into d values ('p2', public.pay_balance((select id from ids where k = 'kiran'), 50000, 'upi', 'UPI123', public.gym_today(public.my_staff_gym())));
select is((select (v->>'balance_paise')::int from d where k = 'p2'), 0, 'second payment clears the balance');
select ok((select v->>'receipt_no' from d where k = 'p2') > (select v->>'receipt_no' from d where k = 'p1'), 'receipt numbers increase');

insert into d select 'r2', public.portal_receipt(p.id) from public.payments p where p.receipt_no = (select v->>'receipt_no' from d where k = 'p2');
select ok((select (v->>'amount_paise')::int = 50000 and (v->>'balance_paise')::int = 0 and v->>'method' = 'upi' and v->>'reference' = 'UPI123'
                  and v->>'collected_by' = 'Reshma K.' and v->>'member_name' = 'Kiran Das' and v->>'plan' = 'Monthly' from d where k = 'r2'), 'receipt fields');

insert into d values ('today', public.portal_payments_today(null));
select ok((select count(*) = 2 from d, jsonb_array_elements(v->'rows') x where k = 'today' and x->>'receipt_no' in
          ((select v->>'receipt_no' from d where k = 'p1'), (select v->>'receipt_no' from d where k = 'p2'))), 'today''s list shows both payments');
select ok((select (v->>'total_paise')::int >= 150000 from d where k = 'today'), 'today''s total');

select tests.reset_role();
select tests.as_user(tests.staff_uid('Akhil R.'));
select throws_ok($$ select public.portal_collect_options((select id from ids where k = 'kiran')) $$, '42501', null, 'trainer without collect refused');
select throws_ok($$ select public.portal_receipt((select id from public.payments limit 1)) $$, '42501', null, 'trainer cannot read receipts');

select * from finish();
rollback;
