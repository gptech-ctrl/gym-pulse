begin;
select plan(34);

-- get_gym_public: anon, branding only
select tests.as_anon();
select is(
  (select array_agg(k order by k) from jsonb_object_keys(public.get_gym_public('irontemple')) k),
  array['access','devices_per_code','gym_status','logo_path','member_color','member_theme','name','phone','short_name','slug','status','support_phone','tagline','timezone','trainer_color','trainer_theme','weekly_off','whatsapp'],
  'get_gym_public returns only branding keys');
select is(public.get_gym_public('nosuchgym'), null, 'unknown gym → null');
select throws_ok($$select public.issue_member_code(tests.member_id('IT-1001'))$$, '42501', null, 'anon cannot issue codes');
select tests.reset_role();

-- issue_member_code
select tests.as_user(tests.staff_uid('Reshma K.'));
create temp table t_code on commit drop as select public.issue_member_code(tests.member_id('IT-1001')) as code;
select tests.reset_role();
select matches((select code from t_code), '^\d{6}$', 'code is 6 digits');
select is((select count(*)::int from public.member_codes c where c.member_id = tests.member_id('IT-1001') and c.revoked_at is null), 1, 'exactly one live code');
select ok((select c.code_hash = extensions.crypt((select code from t_code), c.code_hash) from public.member_codes c where c.member_id = tests.member_id('IT-1001') and c.revoked_at is null), 'stored as bcrypt hash of the code');
select is((select c.last2 from public.member_codes c where c.member_id = tests.member_id('IT-1001') and c.revoked_at is null), right((select code from t_code), 2), 'last2 kept for display');
select ok((select count(*) from public.member_codes c where c.member_id = tests.member_id('IT-1001') and c.revoked_at is not null and c.code_hash = extensions.crypt('418203', c.code_hash)) = 1, 'old code revoked');
select ok(exists (select 1 from public.activity_log where action = 'code.issued' and entity_id = tests.member_id('IT-1001')), 'code issue logged');

select tests.as_user(tests.staff_uid('Akhil R.'));
select throws_ok($$select public.issue_member_code(tests.member_id('IT-1031'))$$, '42501', null, 'trainer without codes perm refused');
select tests.reset_role();
select tests.as_user(tests.staff_uid('Divya Nair'));
select throws_ok($$select public.issue_member_code(tests.member_id('IT-1001'))$$, '42501', null, 'staff of another branch refused');
select tests.reset_role();

-- reset_member_devices
select tests.as_user(tests.staff_uid('Reshma K.'));
select lives_ok($$select public.reset_member_devices(tests.member_id('IT-1044'))$$, 'reset devices');
select tests.reset_role();
select is((select count(*)::int from public.member_devices where member_id = tests.member_id('IT-1044') and revoked_at is null), 0, 'all phones signed out');

-- collect_payment: renewal of an active member starts the day after ends_on
create temp table t_before on commit drop as select ends_on from public.member_status_v where member_id = tests.member_id('IT-1056');
select tests.as_user(tests.staff_uid('Reshma K.'));
create temp table t_pay on commit drop as
  select public.collect_payment(tests.member_id('IT-1056'), (select id from public.plans where name = 'Quarterly'), '{}', 399900, 'upi', 'UPI123', public.gym_today('10000000-0000-0000-0000-000000000001'), false, null, null) as r;
select tests.reset_role();
select is((select (r->>'ends_on')::date from t_pay), ((select ends_on from t_before) + interval '3 months')::date, 'renewal continues from the current end date');
select matches((select r->>'receipt_no' from t_pay), '^IT/\d\d-\d\d/\d{6}$', 'receipt number format IT/26-27/000123');
select is((select status from public.member_status_v where member_id = tests.member_id('IT-1056')), 'active', 'paid in full → active');
select ok(exists (select 1 from public.notifications n where n.user_id = tests.member_uid('IT-1056') and n.category = 'fees' and n.title like 'Payment received%'), 'member notified of payment');

-- inactive member restarts today; part payment leaves fee due
select tests.as_user(tests.staff_uid('Reshma K.'));
create temp table t_pay2 on commit drop as
  select public.collect_payment(tests.member_id('IT-0962'), (select id from public.plans where name = 'Monthly'), '{}', 50000, 'cash', null, public.gym_today('10000000-0000-0000-0000-000000000001'), true, null, null) as r;
select tests.reset_role();
select is((select starts_on from public.memberships where id = (select (r->>'membership_id')::uuid from t_pay2)), public.gym_today('10000000-0000-0000-0000-000000000001'), 'inactive member restarts today');
select is((select status from public.member_status_v where member_id = tests.member_id('IT-0962')), 'fee_due', 'part payment → fee due');
select is((select balance_paise from public.member_status_v where member_id = tests.member_id('IT-0962')), 100000, 'balance = 1,500 − 500');

select tests.as_user(tests.staff_uid('Neethu S.'));
select throws_ok($$select public.collect_payment(tests.member_id('IT-1001'), (select id from public.plans where name = 'Monthly'), '{}', 150000, 'cash', null, current_date, false, null, null)$$, '42501', null, 'trainer without collect refused');
select tests.reset_role();
select tests.as_user(tests.staff_uid('Reshma K.'));
select throws_ok($$select public.collect_payment(tests.member_id('IT-1001'), (select id from public.plans where name = 'Monthly'), '{}', 150000, 'cash', null, current_date + 5, false, null, null)$$, '22023', null, 'future received date refused');
select throws_ok($$select public.collect_payment(tests.member_id('IT-1001'), (select id from public.plans where name = 'Monthly'), '{}', 0, 'cash', null, current_date, false, null, null)$$, '22023', null, 'zero amount refused');
select tests.reset_role();

-- void_payment: owner with PIN
select tests.as_user(tests.staff_uid('Reshma K.'));
select throws_ok(format($$select public.void_payment(%L, 'mistake', '2468')$$, (select id from public.payments where receipt_no = (select r->>'receipt_no' from t_pay2))), '42501', null, 'front desk cannot void');
select tests.reset_role();
select tests.as_user(tests.staff_uid('Anand'));
select is(public.void_payment((select id from public.payments where receipt_no = (select r->>'receipt_no' from t_pay2)), 'mistake', '0000')->>'error', 'wrong_pin', 'wrong owner PIN refused');
select lives_ok(format($$select public.void_payment(%L, 'mistake', '2468')$$, (select id from public.payments where receipt_no = (select r->>'receipt_no' from t_pay2))), 'owner voids with PIN');
select tests.reset_role();

-- check-ins
update public.gyms set weekly_off = '{}' where slug = 'irontemple';
delete from public.holidays where day = public.gym_today('10000000-0000-0000-0000-000000000001');
delete from public.checkins where member_id = tests.member_id('IT-1015') and day = public.gym_today('10000000-0000-0000-0000-000000000001');
select tests.as_user(tests.member_uid('IT-1015'));
select lives_ok($$select public.check_in_qr((select checkin_token from public.branches where name = 'Iron Temple Fitness'))$$, 'member checks in with branch QR');
select lives_ok($$select public.check_in_qr((select checkin_token from public.branches where name = 'Iron Temple Fitness'))$$, 'second scan same day is harmless');
select tests.reset_role();
select is((select count(*)::int from public.checkins where member_id = tests.member_id('IT-1015') and day = public.gym_today('10000000-0000-0000-0000-000000000001')), 1, 'one check-in per day');
update public.gyms set weekly_off = array[extract(dow from public.gym_today('10000000-0000-0000-0000-000000000001'))::int] where slug = 'irontemple';
delete from public.checkins where member_id = tests.member_id('IT-1015') and day = public.gym_today('10000000-0000-0000-0000-000000000001');
select tests.as_user(tests.member_uid('IT-1015'));
select throws_ok($$select public.check_in_qr((select checkin_token from public.branches where name = 'Iron Temple Fitness'))$$, 'P0001', 'gym_closed', 'closed day refused');
select tests.reset_role();
update public.gyms set weekly_off = '{}' where slug = 'irontemple';
select tests.as_user(tests.member_uid('IT-0962'));
select throws_ok($$select public.check_in_qr('not-a-token')$$, 'P0001', 'bad_token', 'unknown token refused');
select tests.reset_role();

-- freeze request → approve → frozen, end date extended
create temp table t_end on commit drop as select ends_on from public.member_status_v where member_id = tests.member_id('IT-1001');
select tests.as_user(tests.member_uid('IT-1001'));
create temp table t_ap on commit drop as select public.request_freeze(public.gym_today(public.my_member_gym()), public.gym_today(public.my_member_gym()) + 14, 'Travelling') as id;
select tests.reset_role();
select tests.as_user(tests.staff_uid('Anand'));
select lives_ok($$select public.decide_approval((select id from t_ap), true, 'Have a good trip')$$, 'owner approves freeze');
select tests.reset_role();
select is((select status from public.member_status_v where member_id = tests.member_id('IT-1001')), 'frozen', 'member is frozen');
select is((select ends_on from public.member_status_v where member_id = tests.member_id('IT-1001')), (select ends_on + 15 from t_end), 'end date pushed by the 15 frozen days');

select * from finish();
rollback;
