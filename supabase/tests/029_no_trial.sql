-- Phase 9, updated in update 1.1: a gym that signs up starts on a free trial (pending is gone); only GymPulse moves it.
begin;
select plan(16);

create function pg_temp.gym() returns uuid language sql as $$ select id from gyms where slug = 'irontemple' $$;

select is((select status from gyms where slug = 'irontemple'), 'active', 'the demo gym is active');
update gyms set trial_ends_at = now() - interval '1 day' where slug = 'irontemple';
select is(public.gym_access(pg_temp.gym()), 'ok', 'an active gym is open whatever an old trial date says');

-- Sign-up makes a trial gym.
insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at)
values ('90000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner@flexzone.in', now());
select tests.as_service();
select lives_ok($$ select public.auth_register_gym(
  '{"gym_name":"Flex Zone Fitness","slug":"flexzone","city":"Thrissur","owner_name":"Riya Thomas","phone":"9847011122","email":"owner@flexzone.in"}',
  '90000000-0000-0000-0000-000000000009') $$, 'register');
select tests.reset_role();
select is((select status_v2::text from gyms where slug = 'flexzone'), 'trial', 'a new gym starts on a free trial');
select is(public.gym_access((select id from gyms where slug = 'flexzone')), 'ok', 'a trial gym is open');
select tests.as_anon();
select is(public.get_gym_public('flexzone')->>'access', 'ok', 'the apps are told it is open');
select ok(not (public.get_gym_public('flexzone') ? 'trial_days_left'), 'no trial countdown any more');
select tests.reset_role();

-- Trial gym: the owner and the staff sign in and work.
select tests.as_user('90000000-0000-0000-0000-000000000009');
select is(public.my_app_session('admin', 'flexzone')->>'gym_status', 'trial', 'owner session: on trial, live');
select is(public.my_app_session('admin', 'flexzone')->>'paused', 'false', 'not paused');
select ok(not (public.my_app_session('admin', 'flexzone') ? 'trial_days_left'), 'no trial days in the session');
select tests.reset_role();
insert into staff (gym_id, name, phone, role, status) select id, 'Tara T.', '+919847099991', 'front_desk', 'active' from gyms where slug = 'flexzone';
select tests.as_service();
select is(public.auth_staff_access((select id from staff where phone = '+919847011122')), null, 'the owner may sign in to a trial gym');
select is(public.auth_staff_access((select id from staff where name = 'Tara T.')), null, 'so may other staff');

-- GymPulse switches gyms with set_gym_status (service only).
select is(public.set_gym_status('flexzone', 'active')->>'status', 'active', 'activate after the sale');
select is((select count(*) from activity_log a join gyms g on g.id = a.gym_id where g.slug = 'flexzone' and a.action = 'gym.status'), 1::bigint, 'logged');
select throws_ok($$ select public.set_gym_status('flexzone', 'bogus') $$, '22023', 'bad_status', 'only pending, active or paused');
select tests.reset_role();
select tests.as_user(tests.staff_uid('Anand'));
select throws_ok($$ select public.set_gym_status('irontemple', 'paused') $$, '42501', null, 'a gym owner cannot change it');
select tests.reset_role();

select * from finish();
rollback;
