-- Security audit (December 2026): signed-in users write only through the permission-checked functions,
-- an owner cannot reach another gym's members, and a sign-in spray cannot lock real people out.
begin;
select plan(16);

select set_config('t.g', (select id::text from gyms where slug = 'irontemple'), false);
select set_config('t.aparna', tests.member_id('IT-1001')::text, false);
select set_config('t.akhil', (select id::text from staff where name = 'Akhil R.'), false);

-- ---------- No direct table writes for signed-in users ----------
select is((select count(*)::int from information_schema.role_table_grants where table_schema = 'public'
           and grantee in ('anon', 'authenticated') and privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')), 0,
  'no public table or view can be written directly by anon or signed-in users');

select tests.as_user(tests.staff_uid('Akhil R.'));
select throws_ok($$ insert into pt_sessions (gym_id, trainer_id, member_id, starts_at, status)
  values (current_setting('t.g')::uuid, current_setting('t.akhil')::uuid, current_setting('t.aparna')::uuid, now(), 'done') $$,
  '42501', null, 'a trainer cannot insert PT sessions directly');
select throws_ok($$ update pt_sessions set status = 'done' where trainer_id = current_setting('t.akhil')::uuid $$,
  '42501', null, 'a trainer cannot change PT session status directly');
select tests.reset_role();

select tests.as_user(tests.staff_uid('Anand'));
select throws_ok($$ update gyms set status = 'active' where id = current_setting('t.g')::uuid $$, '42501', null,
  'the owner cannot change the gym''s billing status directly');
select throws_ok($$ update gyms set owner_pin_hash = null where id = current_setting('t.g')::uuid $$, '42501', null,
  'the owner cannot reset the PIN without the old one');
select throws_ok($$ delete from payments $$, '42501', null, 'the owner cannot delete payments directly');
select tests.reset_role();

select tests.as_user(tests.member_uid('IT-1001'));
select throws_ok($$ insert into workout_plans (gym_id, member_id, author, name)
  values (current_setting('t.g')::uuid, current_setting('t.aparna')::uuid, 'member', 'x') $$, '42501', null,
  'a member writes plans only through the app functions');
select tests.reset_role();

-- ---------- Another gym's owner cannot write plans for this gym's members ----------
insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at)
values ('90000000-0000-0000-0000-000000000035', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner@otherfit.in', now());
select tests.as_service();
select lives_ok($$ select public.auth_register_gym(
  '{"gym_name":"Other Fit","slug":"otherfit","city":"Kochi","owner_name":"Sam Other","phone":"9847033355","email":"owner@otherfit.in"}',
  '90000000-0000-0000-0000-000000000035') $$, 'a second gym signs up');
select lives_ok($$ select public.set_gym_status('otherfit', 'active') $$, 'and is activated');
select tests.reset_role();
select set_config('t.g2', (select id::text from gyms where slug = 'otherfit'), false);
select tests.as_user('90000000-0000-0000-0000-000000000035');
select ok(not public.can_write_plan(current_setting('t.g2')::uuid, current_setting('t.aparna')::uuid, 'trainer'),
  'another gym''s owner may not write a plan for this gym''s member');
select ok(public.can_write_plan(current_setting('t.g2')::uuid, null, 'trainer'), 'but may write a template in their own gym');
select tests.reset_role();
select tests.as_user(tests.staff_uid('Anand'));
select ok(public.can_write_plan(current_setting('t.g')::uuid, current_setting('t.aparna')::uuid, 'trainer'),
  'this gym''s owner still writes plans for their own member');
select tests.reset_role();

-- ---------- A sign-in spray does not lock out real people ----------
insert into public.signin_attempts (gym_id, phone, ip, ok, reason)
select current_setting('t.g')::uuid, '+9180000' || lpad(i::text, 5, '0'), ('10.8.' || (i / 250) || '.' || (i % 250))::inet, false, 'wrong_code'
from generate_series(1, 300) i;
select tests.as_service();
select is(public.auth_member_signin('irontemple', '9446022871', '418203', 'seed-device-1-IT-1001', 'Phone', '10.5.5.6')->>'ok', 'true',
  'during a spray a member still signs in from their own registered phone');
select is(public.auth_member_signin('irontemple', '9446022871', '418203', 'brand-new-device', 'Phone', '10.5.5.7')->>'error', 'rate_limited',
  'a new device still waits while the gym is under attack');
select is(public.auth_staff_lookup('irontemple', '9847000001', '10.5.5.8')->>'ok', 'true',
  'during a spray the owner can still reach the password step');

-- ---------- A staff row given the owner's email does not capture the owner's sign-in ----------
select tests.reset_role();
update staff set email = 'anand@irontemple.in' where name = 'Divya Nair';
update staff set staff_no = 'A-000' where name = 'Divya Nair'; -- her row now comes first in the gym's index order
select tests.as_service();
select is(public.auth_staff_lookup('irontemple', 'anand@irontemple.in', '10.6.6.6')->>'user_id', tests.staff_uid('Anand')::text,
  'the sign-in email of the account wins over a copied contact email');

select * from finish();
rollback;
