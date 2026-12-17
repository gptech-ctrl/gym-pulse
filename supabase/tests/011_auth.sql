-- Sign-in decision functions (called only by Edge Functions with the service role).
begin;
select plan(60);

create temp table r (k text primary key, v jsonb) on commit drop;
grant all on r to service_role;
create function pg_temp.si(p_phone text, p_code text, p_dev text, p_ip text default '10.0.0.1') returns jsonb language sql as $$
  select public.auth_member_signin('irontemple', p_phone, p_code, p_dev, 'Test phone', p_ip::inet)
$$;

-- Access: only the service role.
select tests.as_anon();
select throws_ok($$select public.auth_member_signin('irontemple','9446022871','418203','d1','x','10.0.0.1')$$, '42501', null, 'anon cannot call auth_member_signin');
select tests.reset_role();
select tests.as_user(tests.member_uid('IT-1001'));
select throws_ok($$select public.auth_member_signin('irontemple','9446022871','418203','d1','x','10.0.0.1')$$, '42501', null, 'signed-in users cannot call it');
select throws_ok($$select public.auth_staff_lookup('irontemple','9447011223','10.0.0.1')$$, '42501', null, 'signed-in users cannot look up staff');
select tests.reset_role();

select tests.as_service();
-- Aparna has one seeded device; devices_per_code = 2.
insert into r values ('ok', pg_temp.si('+91 94460 22871', '418203', 'd1'));
select is((select v->>'ok' from r where k = 'ok'), 'true', 'right code signs in');
select is((select v->>'member_id' from r where k = 'ok'), tests.member_id('IT-1001')::text, 'returns the member');
select ok((select v ? 'first_time' and v ? 'also_staff' and v ? 'user_id' from r where k = 'ok'), 'returns first_time, also_staff, user_id');
select is(pg_temp.si('9446022871', '000000', 'd1'), '{"error":"wrong_code"}'::jsonb, 'wrong code → wrong_code');
select is(pg_temp.si('9000000001', '418203', 'd1'), '{"error":"wrong_code"}'::jsonb, 'unknown phone → the same answer');
select is(pg_temp.si('1234567890', '418203', 'd1'), '{"error":"wrong_code"}'::jsonb, 'invalid phone → wrong_code, not an exception');
select is(public.auth_request_code('irontemple', '12345', null, '10.0.0.2'), '{"error":"invalid"}'::jsonb, 'invalid phone on code request → invalid');
select is(public.auth_staff_lookup('irontemple', 'not-a-phone', '10.0.0.3'), '{"error":"unknown"}'::jsonb, 'junk identifier → unknown');
select is(public.auth_member_signin('nosuchgym', '9446022871', '418203', 'd1', 'x', '10.0.0.1'), '{"error":"no_gym"}'::jsonb, 'unknown gym');
select is(pg_temp.si('9446022871', '418203', 'd1')->>'ok', 'true', 'registered device signs in again');

-- Device limit.
insert into r values ('d3', pg_temp.si('9446022871', '418203', 'd3'));
select is((select v->>'error' from r where k = 'd3'), 'device_limit', '3rd phone → device_limit');
select is((select v->>'limit' from r where k = 'd3'), '2', 'reports the limit');
select is(pg_temp.si('9446022871', '418203', 'd3')->>'error', 'device_limit', 'still blocked on retry');
select is((select count(*)::int from public.approvals where kind = 'device' and status = 'open' and member_id = tests.member_id('IT-1001')), 1, 'one open device approval, not one per attempt');
select ok(exists (select 1 from public.notifications where title = 'Sign-in alert: 3rd phone tried for Aparna R.'), 'desk notified');
select tests.reset_role();
update public.member_devices set revoked_at = now() where member_id = tests.member_id('IT-1001') and device_id = 'd1';
select tests.as_service();
select is(pg_temp.si('9446022871', '418203', 'd3')->>'ok', 'true', 'after a device is revoked the new phone gets in');
select is(pg_temp.si('9446022871', '418203', 'd1')->>'error', 'device_limit', 'a revoked device counts as new');
select tests.reset_role();

-- Approval allows one extra device.
select tests.as_user(tests.staff_uid('Anand'));
select lives_ok($$select public.decide_approval((select id from public.approvals where kind='device' and status='open' and member_id=tests.member_id('IT-1001') limit 1), true, null)$$, 'owner approves device');
select tests.reset_role();
select tests.as_service();
select is(pg_temp.si('9446022871', '418203', 'd3')->>'ok', 'true', 'approved device signs in');

-- Expired (inactive) member with a valid code (seeded: 551199).
select tests.reset_role();
select tests.as_service();
insert into r values ('exp', pg_temp.si('9745022981', '551199', 'dx'));
select is((select v->>'error' from r where k = 'exp'), 'expired', 'inactive member → expired');
select ok((select v ? 'ends_on' and v ? 'gym_phone' from r where k = 'exp'), 'expired carries ends_on and gym phone');

-- Rate limits: 5 failures per phone per 15 min; window slides.
select pg_temp.si('9961044102', '111111', 'dz') from generate_series(1, 5);
select is(pg_temp.si('9961044102', '734055', 'dz'), '{"error":"rate_limited"}'::jsonb, '6th attempt refused even with the right code');
select tests.reset_role();
update public.signin_attempts set created_at = now() - interval '16 minutes' where phone = '+919961044102';
select tests.as_service();
select is(pg_temp.si('9961044102', '734055', 'dz')->>'ok', 'true', 'old failures fall out of the window');
-- 15 failures per phone per day lock the phone until tomorrow (or a new code).
select tests.reset_role();
insert into public.signin_attempts (gym_id, phone, ip, ok, reason, created_at)
select '10000000-0000-0000-0000-000000000001', '+919961044102', '10.7.7.7', false, 'wrong_code', now() - interval '2 hours' from generate_series(1, 15);
select tests.as_service();
select is(pg_temp.si('9961044102', '734055', 'dz'), '{"error":"rate_limited"}'::jsonb, '15 failures in a day lock the phone');
-- Gym-wide: 300 failures in an hour → attack mode, every sign-in waits.
select tests.reset_role();
insert into public.signin_attempts (gym_id, phone, ip, ok, reason)
select '10000000-0000-0000-0000-000000000001', '+9180000' || lpad(i::text, 5, '0'), ('10.8.' || (i / 250) || '.' || (i % 250))::inet, false, 'wrong_code' from generate_series(1, 300) i;
select tests.as_service();
select is(pg_temp.si('9020088341', '903114', 'dk', '10.5.5.5'), '{"error":"rate_limited"}'::jsonb, 'gym-wide failure ceiling');
select tests.reset_role();
delete from public.signin_attempts where phone like '+9180000%';
select tests.as_service();
-- 30 failures per IP per hour across phones.
select pg_temp.si('90000000' || lpad(i::text, 2, '0'), '111111', 'dy', '10.9.9.9') from generate_series(1, 30) i;
select is(pg_temp.si('9446022871', '418203', 'd3', '10.9.9.9'), '{"error":"rate_limited"}'::jsonb, 'IP limit applies across phones');

-- Code requests.
select is(public.auth_request_code('irontemple', '9020088341', null, '10.0.0.2'), '{"ok":true}'::jsonb, 'request for a known phone');
select is(public.auth_request_code('irontemple', '9020088341', null, '10.0.0.2'), '{"ok":true}'::jsonb, 'repeat request gives the same answer');
select is(public.auth_request_code('irontemple', '9111111111', 'Stranger', '10.0.0.2'), '{"ok":true}'::jsonb, 'unknown phone gets the same answer');
select tests.reset_role();
select is((select count(*)::int from public.code_requests where phone = '+919020088341' and status = 'open'), 1, 'one open request per phone');
select ok(exists (select 1 from public.notifications n join public.staff s on s.user_id = n.user_id where s.name = 'Reshma K.' and n.category = 'codes'), 'staff with codes notified');

-- Staff lookup.
select tests.as_service();
select is(public.auth_staff_lookup('irontemple', '+91 94470 11223', '10.0.0.3')->>'staff_id', (select id::text from public.staff where name = 'Reshma K.'), 'staff by phone');
select is(public.auth_staff_lookup('irontemple', 'RESHMA@IronTemple.in', '10.0.0.3')->>'email', 'reshma@irontemple.in', 'staff by email, any case');
select is(public.auth_staff_lookup('irontemple', '9000000000', '10.0.0.3'), '{"error":"unknown"}'::jsonb, 'unknown identifier');
select tests.reset_role();
update public.staff set status = 'disabled' where name = 'Manoj';
select tests.as_service();
select is(public.auth_staff_lookup('irontemple', (select phone from public.staff where name = 'Manoj'), '10.0.0.3')->>'disabled', 'true',
  'disabled is reported only alongside ok (the Edge Function reveals it after the password check)');
select is((public.auth_staff_contexts(tests.staff_uid('Anand'))->0)->>'role', 'owner', 'contexts list the owner role');

-- Staff creation (by Edge Function on behalf of an actor).
select throws_ok(format('select public.auth_create_staff(%L, %L, null, %L)', tests.staff_uid('Reshma K.'), '10000000-0000-0000-0000-000000000001',
  '{"name":"X","phone":"9000000077","role":"trainer","branch_ids":[]}'), '42501', null, 'staff without the staff permission cannot add staff');
select ok(public.auth_create_staff(tests.staff_uid('Anand'), '10000000-0000-0000-0000-000000000001', null,
  '{"name":"New Coach","phone":"9000000077","role":"trainer","branch_ids":["20000000-0000-0000-0000-000000000001"],"must_change_password":true}') is not null, 'owner adds staff');
select throws_ok(format('select public.auth_create_staff(%L, %L, null, %L)', tests.staff_uid('Anand'), '10000000-0000-0000-0000-000000000001',
  '{"name":"Dup","phone":"9000000077","role":"trainer","branch_ids":[]}'), 'P0001', 'phone_exists', 'duplicate staff phone refused');
select tests.reset_role();

-- Staff account helpers used by staff-invite / staff-reset.
select tests.as_service();
select is((public.auth_staff_account(tests.staff_uid('Anand'), '10000000-0000-0000-0000-000000000001', (select id from public.staff where name = 'Reshma K.')))->>'email',
  'reshma@irontemple.in', 'owner gets a staff account for reset');
select throws_ok(format('select public.auth_staff_account(%L, %L, %L)', tests.staff_uid('Divya Nair'), '10000000-0000-0000-0000-000000000001', (select id from public.staff where name = 'Anand')),
  '42501', null, 'manager cannot reset the owner');
select lives_ok(format('select public.auth_link_staff_user(%L, %L)', (select id from public.staff where name = 'New Coach'), tests.staff_uid('Manoj')), 'link runs');
select lives_ok(format('select public.auth_revoke_sessions(%L)', tests.staff_uid('Reshma K.')), 'revoke sessions runs');
select tests.reset_role();
select is((select user_id from public.staff where name = 'New Coach'), null, 'link refuses a user already used by another staff row');
-- my_password_changed only clears the flag once the password really changed (vs. the temp-password snapshot).
update public.staff set must_change_password = true, status = 'invited' where name = 'Reshma K.';
update auth.users set encrypted_password = 'temp-hash' where id = tests.staff_uid('Reshma K.');
select tests.as_service();
select lives_ok(format('select public.auth_mark_must_change(%L, true)', (select id from public.staff where name = 'Reshma K.')), 'snapshot temp password');
select tests.reset_role();
select tests.as_user(tests.staff_uid('Reshma K.'));
select is(public.my_password_changed(), false, 'unchanged password → refused');
select tests.reset_role();
select is((select must_change_password from public.staff where name = 'Reshma K.'), true, 'flag stays until the password changes');
update auth.users set encrypted_password = 'new-hash' where id = tests.staff_uid('Reshma K.');
select tests.as_user(tests.staff_uid('Reshma K.'));
select is(public.my_password_changed(), true, 'changed password → accepted');
select tests.reset_role();
select is((select must_change_password::text || '/' || status::text from public.staff where name = 'Reshma K.'), 'false/active', 'flag cleared; invited staff become active');

-- Orphan clean-up after a failed invite.
select tests.as_service();
select lives_ok(format('select public.auth_delete_staff_row(%L)', (select id from public.staff where name = 'Dup' limit 1)), 'delete runs for missing row');
select tests.reset_role();
insert into public.staff (gym_id, name, phone, role, home_branch_id) values ('10000000-0000-0000-0000-000000000001', 'Orphan', '+919000000088', 'trainer', (select id from public.branches where code = 'KDV'));
select tests.as_service();
select lives_ok(format('select public.auth_delete_staff_row(%L)', (select id from public.staff where name = 'Orphan')), 'delete orphan');
select lives_ok(format('select public.auth_delete_staff_row(%L)', (select id from public.staff where name = 'Anand')), 'delete of a linked staff row is a no-op');
select tests.reset_role();
select is((select count(*)::int from public.staff where name in ('Orphan', 'Anand')), 1, 'only the unlinked row is removed');

-- Password verification hook (direct GoTrue password grants hit the same limits).
select tests.as_user(tests.staff_uid('Divya Nair'));
select throws_ok($$select public.hook_password_verification_attempt('{}')$$, '42501', null, 'users cannot call the hook');
select tests.reset_role();
create temp table hk (k text, v jsonb) on commit drop;
create temp table hu on commit drop as select tests.staff_uid('Divya Nair') as divya, tests.staff_uid('Manoj') as manoj;
grant all on hk, hu to supabase_auth_admin;
set local role supabase_auth_admin;
insert into hk select 'valid', public.hook_password_verification_attempt(jsonb_build_object('user_id', (select divya from hu), 'valid', true));
select public.hook_password_verification_attempt(jsonb_build_object('user_id', (select divya from hu), 'valid', false)) from generate_series(1, 5);
insert into hk select 'sixth', public.hook_password_verification_attempt(jsonb_build_object('user_id', (select divya from hu), 'valid', true));
insert into hk select 'disabled', public.hook_password_verification_attempt(jsonb_build_object('user_id', (select manoj from hu), 'valid', true));
reset role;
select is((select v->>'decision' from hk where k = 'valid'), 'continue', 'valid password continues');
select is((select v->>'decision' from hk where k = 'sixth'), 'reject', '6th attempt after 5 failures is rejected even when valid');
select is((select v->>'decision' from hk where k = 'disabled'), 'reject', 'disabled staff rejected');

select * from finish();
rollback;
