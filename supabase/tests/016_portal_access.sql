-- App codes and approvals (flows 1–4, portal side).
begin;
select plan(20);

create temp table d (k text primary key, v jsonb) on commit drop;
grant all on d to authenticated;

-- Aparna (IT-1001, code 418203): fill her phones up to the limit, then a new phone is blocked.
select tests.reset_role();
update public.member_devices set revoked_at = now() where member_id = tests.member_id('IT-1001');
select is((public.auth_member_signin('irontemple', '9446022871', '418203', 'dev-a', 'Phone A', null))->>'ok', 'true', 'phone 1 signs in');
select is((public.auth_member_signin('irontemple', '9446022871', '418203', 'dev-b', 'Phone B', null))->>'ok', 'true', 'phone 2 signs in');
select is((public.auth_member_signin('irontemple', '9446022871', '418203', 'dev-c', 'Phone C', null))->>'error', 'device_limit', 'phone 3 is blocked');
select is((select count(*)::int from public.approvals where member_id = tests.member_id('IT-1001') and kind = 'device' and status = 'open'), 1, 'phone 3 raised a sign-in alert');

select tests.as_user(tests.staff_uid('Reshma K.'));
insert into d values ('codes', public.portal_codes(null));
select ok((select jsonb_array_length(v->'alerts') >= 1 and v ? 'requests' and v ? 'rules' and v ? 'log' from d where k = 'codes'), 'codes page: alerts, requests, rules, log');
select ok((select v::text not like '%code_hash%' and v::text not like '%$2a$%' from d where k = 'codes'), 'codes page never exposes code hashes');
select lives_ok($$ select public.decide_approval((select id from public.approvals where member_id = tests.member_id('IT-1001') and kind = 'device' and status = 'open'), true, 'It''s fine') $$,
                'front desk: It''s fine');
select tests.reset_role();
select is((public.auth_member_signin('irontemple', '9446022871', '418203', 'dev-c', 'Phone C', null))->>'ok', 'true', 'phone 3 now signs in');
select is((public.auth_member_signin('irontemple', '9446022871', '418203', 'dev-c', 'Phone C', null))->>'ok', 'true', 'phone 3 again: still allowed');
select is((public.auth_member_signin('irontemple', '9446022871', '418203', 'dev-d', 'Phone D', null))->>'error', 'device_limit', 'phone 4 is blocked');

-- Reset code from a fresh alert: the old code stops working, phones are signed out.
select tests.as_user(tests.staff_uid('Reshma K.'));
insert into d values ('reset', to_jsonb(public.device_alert_reset((select id from public.approvals where member_id = tests.member_id('IT-1001') and kind = 'device' and status = 'open'))));
select ok((select v #>> '{}' ~ '^\d{6}$' from d where k = 'reset'), 'Reset code returns a new 6-digit code');
select tests.reset_role();
select is((public.auth_member_signin('irontemple', '9446022871', '418203', 'dev-a', 'Phone A', null))->>'error', 'wrong_code', 'the old code fails');
select is((select count(*)::int from public.member_devices where member_id = tests.member_id('IT-1001') and revoked_at is null), 0, 'all phones signed out');

-- Code requests need `codes`.
select public.auth_request_code('irontemple', '9745022981', 'Joel', null);
select tests.as_user(tests.staff_uid('Akhil R.'));
select throws_ok($$ select public.code_request_handle((select id from public.code_requests where phone = '+919745022981' and status = 'open'), 'verified') $$, '42501', null, 'code requests need codes');
select tests.reset_role();
select tests.as_user(tests.staff_uid('Reshma K.'));
select lives_ok($$ select public.code_request_handle((select id from public.code_requests where phone = '+919745022981' and status = 'open'), 'verified') $$, 'front desk verifies by call');
select throws_ok($$ select public.set_code_rules('{"devices_per_code": 3}') $$, '42501', null, 'front desk cannot change code rules');
select tests.reset_role();
select tests.as_user(tests.staff_uid('Anand'));
select throws_ok($$ select public.set_code_rules('{"devices_per_code": 4}') $$, '22023', null, 'phones per code is 1 to 3');

-- Flow 3: renewal request → collect closes it and tells the member.
select tests.reset_role();
select tests.as_user(tests.member_uid('IT-1001'));
select public.request_renewal((select id from public.plans where name = 'Monthly'));
select tests.reset_role();
select tests.as_user(tests.staff_uid('Reshma K.'));
insert into d values ('appr', public.portal_approvals(null));
select ok((select bool_or(x->>'kind' = 'renew' and x->>'plan_id' is not null) from d, jsonb_array_elements(v->'items') x where k = 'appr'), 'approvals list shows the renewal with its plan');
select public.collect_payment(tests.member_id('IT-1001'), (select id from public.plans where name = 'Monthly'), '{}', 150000, 'cash', null,
                              public.gym_today(public.my_staff_gym()), false, null, null);
select tests.reset_role();
select ok((select status = 'approved' from public.approvals where member_id = tests.member_id('IT-1001') and kind = 'renew' order by created_at desc limit 1)
          and exists (select 1 from public.notifications where user_id = tests.member_uid('IT-1001') and title like 'Payment received%'),
          'collecting closes the renewal and notifies the member');

-- Flow 4: freeze request → approve → end date out by 15 days, member notified.
insert into d select 'ends', to_jsonb(ends_on) from public.member_status_v where member_id = tests.member_id('IT-1001');
select tests.as_user(tests.member_uid('IT-1001'));
select public.request_freeze(public.gym_today(public.my_member_gym()) + 1, public.gym_today(public.my_member_gym()) + 15, 'Travel');
select tests.reset_role();
select tests.as_user(tests.staff_uid('Reshma K.'));
select public.decide_approval((select id from public.approvals where member_id = tests.member_id('IT-1001') and kind = 'freeze' and status = 'open'), true, null);
select tests.reset_role();
select ok((select ends_on = (select (v #>> '{}')::date + 15 from d where k = 'ends') from public.member_status_v where member_id = tests.member_id('IT-1001'))
          and exists (select 1 from public.notifications where user_id = tests.member_uid('IT-1001') and title = 'Freeze approved'),
          'freeze approved: end date +15 days, member notified');

select * from finish();
rollback;
